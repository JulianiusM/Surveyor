/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/** Persist invoice pools, their financial rows and proof ownership records without deciding feature admission.
 * Feature callbacks retain business transitions and filesystem work; this owner supplies declared snapshots,
 * Event-before-pool locks and raw relation operations. Supplied managers retain commit ownership, while the
 * standalone wrappers open their stated transaction or advisory-lock connection. Stored aggregate refresh
 * reuses the shared money helpers and does not apply a new participant calculation. */

import type {ProofMaintenanceLockOperation, InvoicePoolLockAction, InvoicePoolDistribution, InvoicePoolSubmissionState, ProjectedInvoiceShare, InvoiceProofOperation, InvoiceFilePathRow, InvoiceFileIdentityRow, InvoiceNullableCountRow, InvoicePreparedOperation, InvoiceParticipantFactorRow, InvoiceSurchargeRow, InvoiceTakeoverRow, InvoicePendingTakeoverRow, InvoiceParticipantName} from '../../../../../types/server/InvoicePoolTypes';

import type {DatabaseTransactionEntry, DeferredDatabaseAction} from '../../../../../types/server/UtilTypes';
import type {ContributionSettlementPosition, GroupedFinanceContributionPosition, GroupedSettlementContributionPosition, GroupedSettlementSourceKey,
    SelectedContributionSettlementPool} from '../../../../../types/server/FinanceContributionTypes';
import type {OverviewSource} from '../../../../../types/server/OverviewTypes';
import type {ProfileContributionEventAnchor, ProfileContributionEventCandidate, ProfileContributionEventPlacement, ProfileContributionPageFilter} from '../../../../../types/server/ContributionTypes';
import {And, EntityManager, Equal, IsNull, LessThanOrEqual, MoreThan, Not, Raw, type DeepPartial, type ObjectLiteral, type SelectQueryBuilder} from 'typeorm';

import {formatAmount, invoiceCostTotals, toAmount} from '../../../../../common/lib/invoiceCosts';
import {canonicalUuid, isUuidIdentity, sameUuid} from '../../../../../common/lib/uuid';
import {generateUniqueId} from '../../../lib/identity/generation';

import {AppDataSource} from '../../dataSource';
import {Event} from '../../entities/event/Event';
import {EventInvoice} from '../../entities/event/EventInvoice';
import {EventInvoicePool} from '../../entities/event/EventInvoicePool';
import {EventInvoiceShare} from '../../entities/event/EventInvoiceShare';
import {EventInvoiceSurcharge} from '../../entities/event/EventInvoiceSurcharge';
import {EventPoolAssignment} from '../../entities/event/EventPoolAssignment';
import {EventPoolTakeover} from '../../entities/event/EventPoolTakeover';
import {EventRegistration} from '../../entities/event/EventRegistration';
import {Profile} from '../../entities/user/Profile';
import {InvoiceProofFile} from '../../entities/event/InvoiceProofFile';
import {PermissionStorageScopeError} from '../../errors';
import {overviewSearchPattern} from '../../utils/textComparison';
import {overviewRootHiddenCondition} from '../EntityLifecycleService';
import {contributionEventHeads, withOverviewSource} from '../QueryCompositionService';

import { getRegistrationsForEvent, lockEvent } from './EventService';

/** Load the pool and its relation collections from one repeatable-read database snapshot. */
async function loadPool(poolId: string, heldManager?: EntityManager) {

    /** Read relation collections separately without mixing their revisions or multiplying joined rows. */
    async function readSnapshot(manager: EntityManager) {

        // Separate queries keep large invoice/share collections from multiplying one another in a join.
        return manager.getRepository(EventInvoicePool).findOne({
            where: {id: poolId},
            relationLoadStrategy: "query",
            relations: {
                event: true,
                assignments: {registration: true},
                invoices: {registration: true, recordedByProfile: true},
                shares: {registration: true},
                takeovers: {payerRegistration: true, beneficiaryRegistration: true},
                surcharges: {registration: true},
            },
        });
    }

    // All relation queries see the same revision, settings, and saved shares until this read finishes.
    return heldManager ? readSnapshot(heldManager) : AppDataSource.transaction("REPEATABLE READ", readSnapshot);
}

/**
 * Own the transaction and root lock without interpreting missing rows or deciding business policy.
 * The named feature operation reads and writes through this module using the same manager.
 */
export async function withLockedPool<T>(
    poolId: string,
    operation: InvoicePoolLockAction<T>,
    eventId?: string,
    enterTransaction?: DatabaseTransactionEntry<T>,
): Promise<T> {

    /** Retain the root lock throughout the caller's checks and writes. */
    async function runLocked(manager: EntityManager): Promise<T> {

        // Management callers retain the Event fence before waiting for the pool.
        // Matching ACL/default writers use that same row until this commit;
        // the feature callback still owns absence, scope and grant decisions.
        const event = eventId ? await lockEvent(manager, eventId) : null;

        // Missing rows remain raw data: only the owning feature operation decides the context-specific error.
        const pool = await lockPool(manager, poolId);
        return operation(manager, pool, event);
    }

    // Commit or roll back the complete operation; never release the lock between its checks and persistence.
    return AppDataSource.transaction("READ COMMITTED", manager => enterTransaction
        ? enterTransaction(manager, () => runLocked(manager)) : runLocked(manager));
}

/** Hold one pool row for the supplied transaction; the feature interprets a missing root. */
async function lockPool(manager: EntityManager, poolId: string): Promise<EventInvoicePool | null> {
    return manager.getRepository(EventInvoicePool).findOne({
        where: {id: poolId}, lock: {mode: "pessimistic_write"},
    });
}

/** Persist the feature-selected pool state without opening a separate transaction or refreshing derived rows. */
export async function savePool(pool: EventInvoicePool, manager: EntityManager): Promise<void> {

    // This writer receives the feature's mutable pool, not Session or frozen snapshot state.
    // Only live relational UUIDs are canonicalized before TypeORM sees the row.
    pool.id = canonicalUuid(pool.id);
    if (pool.event) pool.event.id = canonicalUuid(pool.event.id);
    await manager.getRepository(EventInvoicePool).save(pool);
}

/** Insert or update the supplied invoice values on the feature's manager and return its saved ORM row. */
export async function saveInvoice(values: DeepPartial<EventInvoice>, manager: EntityManager): Promise<EventInvoice> {
    const repo = manager.getRepository(EventInvoice);

    // Numeric invoice/registration identities remain numeric; the pool and optional
    // recorder are the only UUID roles in this caller-owned sparse value object.
    return repo.save(repo.create({...values,
        ...(values.pool?.id !== undefined ? {pool: {...values.pool, id: canonicalUuid(values.pool.id)}} : {}),
        ...(values.recordedByProfile?.id !== undefined
            ? {recordedByProfile: {...values.recordedByProfile, id: canonicalUuid(values.recordedByProfile.id)}} : {}),
    }));
}

/** Reserve already selected file ownership before the uploader writes bytes.
 * Duplicate identities retain their existing state rather than reopening deletion. */
export async function insertProofFile(values: DeepPartial<InvoiceProofFile>, manager: EntityManager = AppDataSource.manager): Promise<void> {

    // The feature supplies the identity/path/state; this boundary only persists the reservation.
    await manager.getRepository(InvoiceProofFile).createQueryBuilder().insert().values(values).orIgnore().execute();
}

/** Read one ownership record, optionally retaining its write fence on a caller transaction. */
export async function getProofFile(id: string, manager: EntityManager = AppDataSource.manager, lock = false): Promise<InvoiceProofFile | null> {
    return manager.getRepository(InvoiceProofFile).findOne({where: {id}, ...(lock ? {lock: {mode: 'pessimistic_write' as const}} : {})});
}

/** Retain the proof row fence while the supplied named feature operation chooses its transition. */
export async function withProofFileTransaction<Result>(id: string, operation: InvoiceProofOperation<Result>): Promise<Result> {

    // READ COMMITTED observes invoices attached before this fence was acquired; no
    // feature callback can accidentally query through an earlier repeatable snapshot.
    async function runLocked(manager: EntityManager): Promise<Result> {
        return operation(manager, await getProofFile(id, manager, true));
    }
    return AppDataSource.transaction('READ COMMITTED', runLocked);
}

/** Persist a feature-selected transition without deciding eligibility or touching files. */
export async function saveProofFile(row: InvoiceProofFile, manager: EntityManager): Promise<void> {
    await manager.getRepository(InvoiceProofFile).save(row);
}

/** Remove completed ownership evidence only after the feature confirms filesystem completion. */
export async function deleteProofFile(id: string, manager: EntityManager): Promise<void> {
    await manager.getRepository(InvoiceProofFile).delete(id);
}

/** Page raw ownership records without hydrating invoice graphs or losing retry state. */
export async function getProofFilesPage(afterId?: string, limit = 100,
    manager: EntityManager = AppDataSource.manager): Promise<InvoiceProofFile[]> {
    return manager.getRepository(InvoiceProofFile).find({
        where: afterId ? {id: MoreThan(afterId)} : undefined, order: {id: 'ASC'}, take: limit,
    });
}

/** Return every live stored spelling; the proof owner compares filesystem identities.
 * DISTINCT protects legacy shared paths without choosing one invoice as the owner. */
export async function getInvoiceProofReferences(manager: EntityManager = AppDataSource.manager): Promise<string[]> {

    // Read only the reference column so cleanup never needs sensitive original names or invoice amounts.
    const rows = await manager.getRepository(EventInvoice).createQueryBuilder('invoice')
        .select('invoice.proof_path', 'path').distinct(true)
        .where({proofPath: And(Not(IsNull()), Not(''))}).getRawMany<InvoiceFilePathRow>();
    return rows.map(row => row.path);
}

/** Protect the ordinary stored spelling without scanning the installation's proof inventory. */
export async function hasInvoiceProofReference(paths: readonly string[], manager: EntityManager = AppDataSource.manager): Promise<boolean> {
    if (!paths.length) return false;

    // The native existence operation retains the supplied manager. BINARY is
    // necessary because ordinary collation equality aliases distinct proof paths.
    return manager.getRepository(EventInvoice).existsBy({
        proofPath: Raw(alias => `BINARY ${alias} IN (:...paths)`, {paths}),
    });
}

/** Page legacy aliases only when an exact reference did not protect a cleanup candidate. */
export async function getInvoiceProofReferencePage(afterId: number, manager: EntityManager = AppDataSource.manager): Promise<InvoiceFileIdentityRow[]> {
    const rows = await manager.getRepository(EventInvoice).createQueryBuilder('invoice')
        .select('invoice.id', 'id').addSelect('invoice.proof_path', 'path')
        .where({id: MoreThan(afterId), proofPath: And(Not(IsNull()), Not(''))})
        .orderBy('invoice.id', 'ASC').limit(1000).getRawMany<InvoiceFileIdentityRow>();
    return rows.map(row => ({id: Number(row.id), path: row.path}));
}

/** Execute one fixed advisory-lock function through the held connection's builder.
 * The native dummy source supplies exactly one row without reading application
 * tables, including an empty ledger or schema. Values remain bound to this runner. */
async function proofMaintenanceScalar(manager: EntityManager, operation: ProofMaintenanceLockOperation, name: string) {

    // Every identifier/function is a closed constant. Only the lock name is
    // supplied data, and it remains bound rather than becoming query syntax.
    const expression = operation === 'acquire' ? 'GET_LOCK(:proofMaintenanceName, 0)' : 'RELEASE_LOCK(:proofMaintenanceName)';
    const row = await manager.createQueryBuilder().select(expression, 'value')
        .fromDummy().setParameter('proofMaintenanceName', name)
        .getRawOne<InvoiceNullableCountRow>();
    return row!.value;
}

/** Serialize offline maintenance commands on one held connection without moving
 * filesystem or manifest decisions into persistence. A busy lock returns null. */
export async function withProofMaintenanceLock<Result>(operation: DeferredDatabaseAction<Result>): Promise<InvoicePreparedOperation<Result> | null> {
    const runner = AppDataSource.createQueryRunner();
    await runner.connect();
    const name = `surveyor-proof-maintenance:${String(AppDataSource.options.database)}`.slice(0, 64);
    let acquired = false;
    try {

        // MariaDB advisory locks belong to the connection, so retain this runner
        // through the caller's filesystem work and release before returning it.
        acquired = Number(await proofMaintenanceScalar(runner.manager, 'acquire', name)) === 1;
        return acquired ? {result: await operation()} : null;
    } finally {
        try { if (acquired) await proofMaintenanceScalar(runner.manager, 'release', name); }
        finally { await runner.release(); }
    }
}

/** Persist an already selected share transition; settlement policy and aggregate refresh remain with the caller. */
export async function saveShare(share: EventInvoiceShare, manager: EntityManager): Promise<void> {
    if (share.pool) share.pool.id = canonicalUuid(share.pool.id);
    await manager.getRepository(EventInvoiceShare).save(share);
}

/** Load calculation/rollback records under the caller's root lock; repository details stay here. */
export async function getCalculationRows(manager: EntityManager, pool: EventInvoicePool) {

    // Every collection uses the supplied transaction manager, retaining the caller's locked view of inputs.
    const [assignments, surcharges, takeovers, registrations, invoices, shares] = await Promise.all([
        manager.getRepository(EventPoolAssignment).find({where: {pool: {id: pool.id}}, order: {id: "ASC"}}),
        manager.getRepository(EventInvoiceSurcharge).find({where: {pool: {id: pool.id}}, order: {id: "ASC"}}),
        manager.getRepository(EventPoolTakeover).find({where: {pool: {id: pool.id}}, order: {id: "ASC"}}),
        getRegistrationsForEvent(pool.eventId, manager),
        manager.getRepository(EventInvoice).findBy({pool: {id: pool.id}}),
        manager.getRepository(EventInvoiceShare).find({where: {pool: {id: pool.id}}, order: {id: "ASC"}}),
    ]);
    return {assignments, surcharges, takeovers, registrations, invoices, shares};
}

/** Return raw membership records; the corresponding feature operation decides whether they authorize an action. */
export async function getPoolMembership(manager: EntityManager, pool: EventInvoicePool, registrationId: number) {
    const registration = await manager.getRepository(EventRegistration).findOneBy({id: registrationId, event: {id: pool.eventId}});
    const assignment = await manager.getRepository(EventPoolAssignment).findOneBy({pool: {id: pool.id}, registration: {id: registrationId}});
    return {registration, assignment};
}

/** Read the selected financial actor with its ordinary contact projection. */
export async function getProfile(profileId: string, manager: EntityManager): Promise<Profile | null> {
    return manager.getRepository(Profile).findOne({where: {id: profileId}, relations: {user: true, guest: true}});
}

/** Replace a pool's controller-selected assignment rows on its existing transaction. */
export async function replaceAssignments(poolId: string, values: InvoiceParticipantFactorRow[], manager: EntityManager): Promise<void> {

    // Validate the UUID scope before DELETE, including an empty replacement set.
    poolId = canonicalUuid(poolId);

    // Delete the previous collection before materializing the replacement, including
    // the empty-input case; validation and factor policy remain with the caller.
    const repo = manager.getRepository(EventPoolAssignment);
    await repo.delete({pool: {id: poolId}});
    const rows = values.map(value => repo.create({
        pool: {id: poolId}, registration: {id: value.registrationId}, isExempt: value.isExempt, factor: value.factor,
    }));
    if (rows.length) await repo.save(rows);
}

/** Replace the admitted surcharge collection using the caller's transaction manager. */
export async function replaceSurcharges(poolId: string, values: InvoiceSurchargeRow[], manager: EntityManager): Promise<void> {

    // Empty replacement still deletes rows, so admission precedes every mutation.
    poolId = canonicalUuid(poolId);

    // Persist the already selected amounts in the existing decimal storage format;
    // this replacement performs no settlement calculation or independent commit.
    const repo = manager.getRepository(EventInvoiceSurcharge);
    await repo.delete({pool: {id: poolId}});
    const rows = values.map(value => repo.create({
        pool: {id: poolId}, registration: {id: value.registrationId},
        amount: formatAmount(value.amount), note: value.note, subtractFromPool: value.subtractFromPool,
    }));
    if (rows.length) await repo.save(rows);
}

/** Delete the caller-selected takeover rows on its transaction, doing nothing for an empty selection. */
export async function deleteTakeovers(ids: number[], manager: EntityManager): Promise<void> {
    if (ids.length) await manager.getRepository(EventPoolTakeover).delete(ids);
}

/** Insert the supplied payer/beneficiary relationships without replacing other rows. */
export async function insertTakeovers(poolId: string, values: InvoiceTakeoverRow[], manager: EntityManager): Promise<void> {

    // Translate admitted identifiers into ORM relations and avoid an empty save;
    // graph validity and payment policy have already been decided by the caller.
    const repo = manager.getRepository(EventPoolTakeover);
    const rows = values.map(value => repo.create({
        pool: {id: canonicalUuid(poolId)}, payerRegistration: {id: value.payerId}, beneficiaryRegistration: {id: value.beneficiaryId},
    }));
    if (rows.length) await repo.save(rows);
}

/** Replace one pool's takeover collection inside the supplied persistence unit. */
export async function replaceTakeovers(poolId: string, values: InvoicePendingTakeoverRow[], manager: EntityManager): Promise<void> {

    // Retain the admitted scope even when no replacement insertion follows DELETE.
    poolId = canonicalUuid(poolId);

    // Removal and shared insertion use the same manager; an empty collection clears
    // existing rows while leaving rollback/commit ownership with the caller.
    await manager.getRepository(EventPoolTakeover).delete({pool: {id: poolId}});
    const rows = values.map(value => ({payerId: value.payerRegistrationId, beneficiaryId: value.beneficiaryRegistrationId}));
    await insertTakeovers(poolId, rows, manager);
}

/** Insert the admitted participant adjustment using shared decimal formatting; return the saved row and generated ID. */
export async function saveSurcharge(poolId: string, registrationId: number, amount: number, note: string, subtractFromPool: boolean, manager: EntityManager) {
    const repo = manager.getRepository(EventInvoiceSurcharge);
    return repo.save(repo.create({pool: {id: canonicalUuid(poolId)}, registration: {id: registrationId}, amount: formatAmount(amount), note, subtractFromPool}));
}

/** Delete the caller-selected adjustment IDs on its transaction without recalculating saved shares. */
export async function deleteSurcharges(ids: number[], manager: EntityManager): Promise<void> {
    if (ids.length) await manager.getRepository(EventInvoiceSurcharge).delete(ids);
}

/** Read one adjustment only within its supplied pool; return null for the feature's absence decision. */
export async function getSurcharge(poolId: string, surchargeId: number, manager: EntityManager) {
    return manager.getRepository(EventInvoiceSurcharge).findOneBy({id: surchargeId, pool: {id: poolId}});
}

/** Delete the selected adjustment within its pool after the caller's locked admission. */
export async function deleteSurcharge(poolId: string, surchargeId: number, manager: EntityManager): Promise<void> {
    await manager.getRepository(EventInvoiceSurcharge).delete({id: surchargeId, pool: {id: canonicalUuid(poolId)}});
}

/** Replace a feature-projected share collection within the caller's existing transaction. */
export async function replaceShares(poolId: string, values: ProjectedInvoiceShare[], manager: EntityManager): Promise<EventInvoiceShare[]> {

    // Admit the complete replacement scope before clearing any existing shares.
    poolId = canonicalUuid(poolId);
    const repo = manager.getRepository(EventInvoiceShare);

    // Projection and settlement carry-forward are already complete; this method only replaces their rows.
    await repo.delete({pool: {id: poolId}});
    const rows = values.map(value => repo.create({
        ...value, pool: {id: poolId}, registration: {id: value.registrationId}, note: value.note || null,
    }));
    if (rows.length) await repo.save(rows);

    // Reload generated identifiers for post-commit consumers without exposing repository objects.
    return repo.find({where: {pool: {id: poolId}}, order: {id: "ASC"}});
}

/** Select by the retention module's cutoff; file policy and scheduling stay outside DBAL. */
export async function getExpiredInvoices(cutoffDate: string): Promise<EventInvoice[]> {
    return AppDataSource.getRepository(EventInvoice).createQueryBuilder('invoice')
        .innerJoinAndSelect('invoice.pool', 'pool')
        .innerJoinAndSelect('pool.event', 'event')
        .where({pool: {event: {endDate: LessThanOrEqual(cutoffDate)}}}).getMany();
}

/** Remove the retention owner's selected invoice IDs; proof-file retirement remains a separate feature operation. */
export async function deleteInvoices(ids: number[], manager: EntityManager): Promise<void> {
    if (ids.length) await manager.getRepository(EventInvoice).delete(ids);
}

/** Lock event pools in a stable order shared with registration writes and invoice calculations. */
export async function lockEventPools(manager: EntityManager, eventId: string): Promise<EventInvoicePool[]> {

    // Stable ordering prevents two registration/calculation transactions from taking opposite root locks.
    const pools = await manager.getRepository(EventInvoicePool).find({
        where: {event: {id: eventId}}, order: {id: "ASC"},
    });
    const lockedPools: EventInvoicePool[] = [];
    for (const pool of pools) {
        const locked = await lockPool(manager, pool.id);
        if (locked) lockedPools.push(locked);
    }
    return lockedPools;
}

/** Describe the existing calculation invalidation on this pool without recalculating shares. */
export function eventPoolInvalidation(pool: EventInvoicePool) {
    return {calculationRevision: pool.calculationRevision + 1, needsRecalculation: pool.status === 'CLOSED'};
}

/** Invalidate cached calculation revisions after persisted registration or attendance inputs change. */
export async function invalidateEventPools(manager: EntityManager, eventId: string): Promise<void> {

    // These materialized revisions and totals describe persisted inputs; no share is recalculated here.
    const pools = await lockEventPools(manager, eventId);
    for (const pool of pools) {
        Object.assign(pool, eventPoolInvalidation(pool));
        await savePool(pool, manager);
        await refreshPoolTotals(manager, pool.id);
    }
}

/** Read only Event pool existence; no invoice, assignment, share or amount data is loaded. */
export async function hasEventPools(eventId: string, manager: EntityManager = AppDataSource.manager): Promise<boolean> {
    return manager.getRepository(EventInvoicePool).exists({where: {event: {id: eventId}}});
}

/** Load an event's invoice pools and their collections from one repeatable-read snapshot. */
export async function listPools(eventId: string, manager?: EntityManager) {

    /** Hydrate the existing list contract without multiplying independent child collections. */
    async function readSnapshot(manager: EntityManager) {

        // Query-loaded collections retain the creation ordering while avoiding a large multi-collection join.
        return manager.getRepository(EventInvoicePool).find({
            where: {event: {id: eventId}},
            relationLoadStrategy: "query",
            relations: {
                assignments: {registration: true},
                invoices: {registration: true, recordedByProfile: true},
                shares: {registration: true},
                takeovers: {payerRegistration: true, beneficiaryRegistration: true},
                surcharges: {registration: true},
            },
            order: {track: {createdAt: "ASC"}},
        });
    }

    // A containing finance read keeps every collection on its already held snapshot.
    // Standalone callers retain the same complete repeatable-read list lifetime.
    return manager ? readSnapshot(manager) : AppDataSource.transaction("REPEATABLE READ", readSnapshot);
}

/**
 * Read only current registration identities and display names for a held finance projection.
 * The feature selects actual payer/beneficiary counterparts; no contact, dietary or account relation
 * is loaded. A missing Profile remains null for source validation rather than a fabricated person.
 */
export async function getFinanceParticipantNames(eventId: string, manager: EntityManager,
    registrationIds?: readonly number[]): Promise<InvoiceParticipantName[]> {
    if (registrationIds && !registrationIds.length) return [];
    const query = manager.getRepository(EventRegistration).createQueryBuilder('registration')
        .leftJoin('registration.profile', 'profile').select('registration.id', 'id').addSelect('profile.name', 'name')
        .where({event: {id: canonicalUuid(eventId)}});
    if (registrationIds) query.andWhereInIds([...registrationIds]);
    return query.orderBy('registration.id', 'ASC').getRawMany<InvoiceParticipantName>();
}

/**
 * Read a seek window of the specified Profile's attributed invoices before mounting any pool
 * collections. Containment remains available for validation and proof stays an internal handle.
 */
export function readContributionInvoices(manager: EntityManager, profileId: string, eventId: string | undefined, after: number,
    limit: number, filter: ProfileContributionPageFilter, afterPool?: string, skipAfterPool = false): Promise<EventInvoice[]> {
    const query = contributionInvoiceScope(manager, profileId, eventId, filter);
    if (skipAfterPool) query.andWhere('(contributionPool.id IS NULL OR contributionPool.id > :afterPool)', {afterPool});
    else if (filter.groupBy && afterPool) query.andWhere('(contributionPool.id IS NULL OR contributionPool.id > :afterPool OR (contributionPool.id = :afterPool AND contributionInvoice.id > :contributionAfter))',
        {afterPool, contributionAfter: after});
    else query.andWhere('contributionInvoice.id > :contributionAfter', {contributionAfter: after});
    if (filter.groupBy) query.orderBy('contributionPool.id', 'ASC');
    return query.addOrderBy('contributionInvoice.id', 'ASC').limit(limit).getMany();
}

/** Reuse actual registration-attributed invoice eligibility before selecting a page or its Event headings. */
function contributionInvoiceScope(manager: EntityManager, profileId: string, eventId: string | undefined,
    filter: ProfileContributionPageFilter): SelectQueryBuilder<EventInvoice> {
    const query = manager.getRepository(EventInvoice).createQueryBuilder('contributionInvoice')
        .innerJoinAndSelect('contributionInvoice.registration', 'contributionRegistration')
        .leftJoin('contributionInvoice.pool', 'contributionPool')
        .addSelect(['contributionPool.id', 'contributionPool.name', 'contributionPool.description', 'contributionPool.status',
            'contributionPool.needsRecalculation', 'contributionPool.calculationRevision'])
        .leftJoin('contributionPool.event', 'invoiceEvent').addSelect('invoiceEvent.id')
        .leftJoinAndSelect('contributionRegistration.event', 'contributionEvent')
        .leftJoin('contributionEvent.owner', 'contributionOwner').addSelect(['contributionOwner.id', 'contributionOwner.name'])
        .leftJoin('contributionRegistration.profile', 'contributionProfile').addSelect(['contributionProfile.id', 'contributionProfile.name'])
        .leftJoin('contributionInvoice.recordedByProfile', 'contributionRecorder').addSelect(['contributionRecorder.id', 'contributionRecorder.name'])
        .where('contributionRegistration.profile_id = :contributionProfile', {contributionProfile: canonicalUuid(profileId)});
    if (eventId !== undefined) query.andWhere('contributionRegistration.event_id = :contributionEvent',
        {contributionEvent: canonicalUuid(eventId)});
    if (filter.archived === 'exclude') {
        const hidden = overviewRootHiddenCondition(query, profileId, 'event', 'contributionEvent');
        query.andWhere('(contributionPool.id IS NULL OR contributionEvent.id IS NULL OR invoiceEvent.id IS NULL'
            + ` OR invoiceEvent.id <> contributionEvent.id OR (${hidden}) = 0)`);
    }
    if (filter.q) query.andWhere("(contributionPool.id IS NULL OR contributionEvent.id IS NULL OR invoiceEvent.id IS NULL OR invoiceEvent.id <> contributionEvent.id"
        + " OR LOWER(CONVERT(contributionPool.name USING utf8mb4)) COLLATE utf8mb4_bin LIKE :contributionSearch ESCAPE '!'"
        + " OR LOWER(CONVERT(contributionEvent.title USING utf8mb4)) COLLATE utf8mb4_bin LIKE :contributionSearch ESCAPE '!')",
        {contributionSearch: overviewSearchPattern(filter.q)});
    if (filter.archived) constrainFinanceEventGrouping(query, filter.eventPlacement);
    return query;
}

/** Match the admitted actual registered Event, or take its exact complement in Other commitments. */
function constrainFinanceEventGrouping<T extends ObjectLiteral>(query: SelectQueryBuilder<T>, placement?: ProfileContributionEventPlacement): void {
    if (!placement) return;
    withOverviewSource(query, placement.source)
        .leftJoin('overview_parent_region', 'financeEventGroup', 'financeEventGroup.id = contributionRegistration.event_id');
    if (placement.eventId === null) query.andWhere('financeEventGroup.id IS NULL');
    else query.andWhere('financeEventGroup.id = :financeEventGroupId', {financeEventGroupId: canonicalUuid(placement.eventId)});
}

/** Select the first admitted Event headings from both actual own Finance source streams. */
export async function getFinanceContributionEventCandidates(manager: EntityManager, profileId: string, eventId: string | undefined,
    limit: number, filter: ProfileContributionPageFilter, placement: OverviewSource, at?: ProfileContributionEventAnchor):
    Promise<ProfileContributionEventCandidate[]> {
    const invoices = contributionInvoiceScope(manager, profileId, eventId, filter);
    const settlements = contributionSettlementScope(manager, profileId, eventId, filter);

    /** Count neither an unrelated pool nor a merely readable Event as a Finance source. */
    async function heads<T extends ObjectLiteral>(query: SelectQueryBuilder<T>): Promise<ProfileContributionEventCandidate[]> {
        withOverviewSource(query, placement)
            .innerJoin('overview_parent_region', 'admittedFinanceEvent', 'admittedFinanceEvent.id = contributionRegistration.event_id')
            .innerJoin(Event, 'financeEventHead', 'financeEventHead.id = admittedFinanceEvent.id');
        return contributionEventHeads(query, 'financeEventHead', limit, at).addSelect("'finance'", 'kind')
            .getRawMany<ProfileContributionEventCandidate>();
    }
    return [...await heads(invoices), ...await heads(settlements)];
}

/**
 * Seek one actual registered Event and pool before reading its saved inputs. A cursor with shares
 * left can revisit exactly that pool and registration. Otherwise the next pair is strictly later.
 */
export async function readContributionSettlementPool(manager: EntityManager, profileId: string, eventId: string | undefined,
    after: ContributionSettlementPosition | undefined, filter: ProfileContributionPageFilter): Promise<SelectedContributionSettlementPool | null> {
    const query = contributionSettlementScope(manager, profileId, eventId, filter)
        .select('contributionPool.id', 'poolId').addSelect('contributionRegistration.id', 'registrationId');
    if (after) {
        const relation = after.afterShare === undefined ? '>' : '>=';
        query.andWhere('(contributionPool.id > :afterPool OR (contributionPool.id = :afterPool AND contributionRegistration.id '
            + relation + ' :afterRegistration))', {afterPool: canonicalUuid(after.poolId), afterRegistration: after.registrationId});
    }
    const [selected, later] = await query.orderBy('contributionPool.id', 'ASC').addOrderBy('contributionRegistration.id', 'ASC')
        .limit(2).getRawMany<Pick<ContributionSettlementPosition, 'poolId' | 'registrationId'>>();
    if (!selected) return null;
    return {...await readExactContributionSettlementPool(manager, profileId, selected.poolId, Number(selected.registrationId)),
        hasLater: later !== undefined};
}

/** Read only the exact candidate selected by the Finance pager and recheck its registration and Event binding. */
export async function readExactContributionSettlementPool(manager: EntityManager, profileId: string, poolId: string,
    registrationId: number): Promise<Pick<SelectedContributionSettlementPool, 'pool' | 'registration'>> {
    const pool = await manager.getRepository(EventInvoicePool).findOneBy({id: poolId});
    const registration = await manager.getRepository(EventRegistration).createQueryBuilder('registration')
        .leftJoinAndSelect('registration.event', 'event').leftJoin('event.owner', 'owner')
        .addSelect(['owner.id', 'owner.name']).where('registration.id = :selectedId AND registration.profile_id = :subject',
            {selectedId: registrationId, subject: canonicalUuid(profileId)}).getOne();
    if (!Number.isSafeInteger(registrationId) || !pool || !registration || !sameUuid(pool.eventId, registration.eventId)) {
        throw new PermissionStorageScopeError();
    }
    return {pool, registration};
}

/** Select the current Profile's bounded settlement keys for the shared root-first Finance stream. */
export async function readGroupedContributionSettlementKeys(manager: EntityManager, profileId: string, eventId: string | undefined,
    after: GroupedFinanceContributionPosition | undefined, limit: number, filter: ProfileContributionPageFilter):
    Promise<GroupedSettlementContributionPosition[]> {
    const share = 'COALESCE(selectedSettlementShare.id, 0)';
    const query = contributionSettlementScope(manager, profileId, eventId, filter)
        .leftJoin(EventInvoiceShare, 'selectedSettlementShare',
            'selectedSettlementShare.pool_id = contributionPool.id AND selectedSettlementShare.registration_id = contributionRegistration.id');
    if (after?.kind === 'invoice') query.andWhere('contributionPool.id >= :afterPool', {afterPool: after.poolId});
    else if (after) {
        query.andWhere(`(contributionPool.id > :afterPool OR (contributionPool.id = :afterPool AND `
            + `(contributionRegistration.id > :afterRegistration OR (contributionRegistration.id = :afterRegistration AND ${share} > :afterShare))))`,
        {afterPool: after.poolId, afterRegistration: after.registrationId, afterShare: after.shareId});
    }

    const keys = await query.select('contributionPool.id', 'poolId').addSelect('contributionRegistration.id', 'registrationId')
        .addSelect(share, 'shareId').orderBy('contributionPool.id', 'ASC').addOrderBy('contributionRegistration.id', 'ASC')
        .addOrderBy('shareId', 'ASC').limit(limit).getRawMany<GroupedSettlementSourceKey>();
    return keys.map(key => {
        const registrationId = Number(key.registrationId);
        const shareId = Number(key.shareId);
        if (!isUuidIdentity(key.poolId) || !Number.isSafeInteger(registrationId) || registrationId < 1
            || !Number.isSafeInteger(shareId) || shareId < 0) throw new PermissionStorageScopeError();
        return {kind: 'settlement', poolId: canonicalUuid(key.poolId), registrationId, shareId};
    });
}

/** Build the source-owned eligibility relation shared by legacy and grouped settlement seeks. */
function contributionSettlementScope(manager: EntityManager, profileId: string, eventId: string | undefined,
    filter: ProfileContributionPageFilter): SelectQueryBuilder<EventInvoicePool> {
    const query = manager.getRepository(EventInvoicePool).createQueryBuilder('contributionPool')
        .innerJoin(EventRegistration, 'contributionRegistration',
            'contributionRegistration.event_id = contributionPool.event_id AND contributionRegistration.profile_id = :contributionProfile',
            {contributionProfile: canonicalUuid(profileId)});
    constrainSettlementContributionScope(manager, query);
    if (filter.q || filter.archived === 'exclude') query.leftJoin('contributionPool.event', 'searchEvent');
    if (filter.archived === 'exclude') {
        const hidden = overviewRootHiddenCondition(query, profileId, 'event', 'searchEvent');
        query.andWhere(`(searchEvent.id IS NULL OR (${hidden}) = 0)`);
    }
    if (filter.q) query.andWhere("(searchEvent.id IS NULL"
        + " OR LOWER(CONVERT(contributionPool.name USING utf8mb4)) COLLATE utf8mb4_bin LIKE :contributionSearch ESCAPE '!'"
        + " OR LOWER(CONVERT(searchEvent.title USING utf8mb4)) COLLATE utf8mb4_bin LIKE :contributionSearch ESCAPE '!')",
        {contributionSearch: overviewSearchPattern(filter.q)});
    if (eventId !== undefined) query.andWhere('contributionPool.event_id = :contributionEvent', {contributionEvent: canonicalUuid(eventId)});
    if (filter.archived) constrainFinanceEventGrouping(query, filter.eventPlacement);
    return query;
}

/**
 * Limit seek candidates to registrations with actual relevant settlement facts. A private unrelated
 * pool cannot create an empty page or signal a later candidate. Closed pools follow saved JSON
 * evidence and any surviving share, while open pools follow the actual live source relationships.
 */
function constrainSettlementContributionScope(manager: EntityManager, query: SelectQueryBuilder<EventInvoicePool>): void {
    const shares = manager.getRepository(EventInvoiceShare).createQueryBuilder('contributionShare').select('1')
        .where('contributionShare.pool_id = contributionPool.id AND contributionShare.registration_id = contributionRegistration.id');
    const assignments = manager.getRepository(EventPoolAssignment).createQueryBuilder('contributionAssignment').select('1')
        .where('contributionAssignment.pool_id = contributionPool.id AND contributionAssignment.registration_id = contributionRegistration.id');
    const adjustments = manager.getRepository(EventInvoiceSurcharge).createQueryBuilder('contributionAdjustment').select('1')
        .where('contributionAdjustment.pool_id = contributionPool.id AND contributionAdjustment.registration_id = contributionRegistration.id');
    const coverage = manager.getRepository(EventPoolTakeover).createQueryBuilder('contributionCoverage').select('1')
        .where('contributionCoverage.pool_id = contributionPool.id AND (contributionCoverage.payer_registration_id = contributionRegistration.id'
            + ' OR contributionCoverage.beneficiary_registration_id = contributionRegistration.id)');

    // JSON_CONTAINS applies actual numeric settlement identities without expanding or rewriting the snapshots.
    const frozenAssignments = "JSON_EXTRACT(contributionPool.calculation_snapshot, '$.assignments')";
    const frozenAdjustments = "JSON_EXTRACT(contributionPool.calculation_snapshot, '$.surcharges')";
    const frozenContributions = "JSON_EXTRACT(contributionPool.calculation_snapshot, '$.explanation.contributions')";
    const frozenCoverage = "JSON_EXTRACT(contributionPool.calculation_snapshot, '$.takeovers')";
    const participant = "JSON_OBJECT('registrationId', contributionRegistration.id)";
    const payer = "JSON_OBJECT('payerRegistrationId', contributionRegistration.id)";
    const beneficiary = "JSON_OBJECT('beneficiaryRegistrationId', contributionRegistration.id)";
    query.andWhere('(' + [
        'EXISTS (' + shares.getQuery() + ')',
        "(contributionPool.status <> 'CLOSED' AND (contributionPool.assign_all = 1 OR EXISTS (" + assignments.getQuery()
            + ') OR EXISTS (' + adjustments.getQuery() + ') OR EXISTS (' + coverage.getQuery() + ')))',
        "(contributionPool.status = 'CLOSED' AND (JSON_CONTAINS(" + frozenAssignments + ', ' + participant
            + ') OR JSON_CONTAINS(' + frozenAdjustments + ', ' + participant
            + ') OR JSON_CONTAINS(' + frozenContributions + ', ' + participant
            + ") OR CASE WHEN JSON_TYPE(" + frozenCoverage + ") = 'ARRAY' THEN JSON_CONTAINS(" + frozenCoverage + ', ' + payer
            + ') OR JSON_CONTAINS(' + frozenCoverage + ', ' + beneficiary
            + ') ELSE JSON_CONTAINS(' + frozenContributions + ', ' + payer + ') END))',
    ].join(' OR ') + ')');
}

/**
 * Hydrate only this registration's financial dependencies and one seek window of saved shares.
 * The closed pool's immutable calculation snapshot stays the finance owner's source of applied facts.
 */
export async function readContributionSettlementDetails(manager: EntityManager, pool: EventInvoicePool, registration: EventRegistration,
    afterShare: number, maximum: number): Promise<void> {
    const where = {pool: {id: pool.id}, registration: {id: registration.id}};
    pool.invoices = [];
    pool.shares = await manager.getRepository(EventInvoiceShare).find({
        where: {...where, id: MoreThan(afterShare)}, relations: {registration: true}, order: {id: 'ASC'}, take: maximum,
    });
    const closed = pool.status === 'CLOSED';
    pool.assignments = closed ? [] : await manager.getRepository(EventPoolAssignment).find({where, relations: {registration: true}});
    pool.surcharges = closed ? [] : await manager.getRepository(EventInvoiceSurcharge).find({where, relations: {registration: true}});
    pool.takeovers = closed ? [] : await manager.getRepository(EventPoolTakeover).find({
        where: [{pool: {id: pool.id}, payerRegistration: {id: registration.id}},
            {pool: {id: pool.id}, beneficiaryRegistration: {id: registration.id}}],
        relations: {payerRegistration: true, beneficiaryRegistration: true}, order: {id: 'ASC'},
    });
}

/** Persist validated pool settings and optional explicit assignments as one creation transaction. */
export async function createPool(
    eventId: string,
    name: string,
    description: string | undefined,
    distribution: InvoicePoolDistribution,
    isDefault: boolean,
    assignAll: boolean,
    subtractPersonalInvoices: boolean,
    registrationIds: number[] = [],
    sendCalculationEmails = true,
    roundUpShares = true,
    status: InvoicePoolSubmissionState = 'OPEN',
    manager?: EntityManager,
) {

    /** Insert the root before its explicit assignment rows; either both are saved or neither is. */
    async function persistCreation(manager: EntityManager) {
        const poolRepo = manager.getRepository(EventInvoicePool);
        const assignmentRepo = manager.getRepository(EventPoolAssignment);

        // Business validation and checkbox normalization have already happened in the request module.
        const pool = poolRepo.create({
            id: generateUniqueId(),
            event: {id: canonicalUuid(eventId)} as Event,
            name,
            description: description || null,
            distributionMethod: distribution,
            isDefault,
            assignAll,
            subtractPersonalInvoices,
            sendCalculationEmails,
            roundUpShares,

            // Persist the requested initial state in this transaction; organizer-only pools never need an OPEN interval.
            status,
            totalAmount: 0,
            openAmount: 0,
            outstandingAmount: 0,
            creditAmount: 0,
            additionalAmount: 0,
            surchargeOffsetAmount: 0,
            payableAmount: 0,
        });
        await poolRepo.insert(pool);
        const saved = pool;

        // Assign-all membership is dynamic; only explicitly selected membership needs stored assignment rows.
        if (!assignAll && registrationIds.length) {
            const rows = registrationIds.map((id) => assignmentRepo.create({
                pool: saved,
                registration: {id} as EventRegistration,
            }));
            await assignmentRepo.save(rows);
        }
        return saved.id;
    }

    // Standalone creation commits before returning; a supplied manager keeps commit
    // ownership with its caller after both root and assignment writes complete.
    return manager ? persistCreation(manager) : AppDataSource.transaction("READ COMMITTED", persistCreation);
}

/** Read pending takeover pairs with their registration relations in stable row order; applied evidence is separate. */
export async function getTakeovers(poolId: string, manager: EntityManager = AppDataSource.manager) {
    return manager.getRepository(EventPoolTakeover).find({
        where: {pool: {id: poolId}},
        relations: {payerRegistration: true, beneficiaryRegistration: true},
        order: {id: "ASC"},
    });
}

/** Rebuild persisted aggregate columns; the corresponding feature operation chooses when to refresh them. */
export async function recalcPoolTotals(poolId: string): Promise<void> {

    /** Refresh only a still-existing locked root; absence is intentionally an idempotent database no-op. */
    async function refreshLocked(manager: EntityManager, pool: EventInvoicePool | null): Promise<void> {
        if (pool) await refreshPoolTotals(manager, poolId);
    }
    await withLockedPool(poolId, refreshLocked);
}

/** Rebuild the pool's materialized aggregate columns from its persisted invoice, adjustment, and share rows. */
export async function refreshPoolTotals(manager: EntityManager, poolId: string) {
    const poolRepo = manager.getRepository(EventInvoicePool);
    const invoiceRepo = manager.getRepository(EventInvoice);
    const shareRepo = manager.getRepository(EventInvoiceShare);
    const surchargeRepo = manager.getRepository(EventInvoiceSurcharge);

    // Read all aggregate sources through the caller's manager so a transaction never mixes committed versions.
    const [invoices, shares, pool, surcharges] = await Promise.all([
        invoiceRepo.find({where: {pool: {id: poolId}}}),
        shareRepo.find({where: {pool: {id: poolId}}}),
        poolRepo.findOne({where: {id: poolId}}),
        surchargeRepo.find({where: {pool: {id: poolId}}}),
    ]);
    if (!pool) return;

    // Invoice totals retain accepted/closed costs and distinguish additional from redistributed adjustments.
    const {invoiceTotal, openAmount, extraAmount, subtractiveAmount} = invoiceCostTotals(invoices, surcharges);

    // Transfer totals include unsettled rows only. The legacy credit column stores a refund magnitude;
    // signed presentation is owned by the invoice presenter and never changes the saved share amount.
    const outstandingAmount = shares
        .filter((s) => !s.isPaid)
        .reduce((sum, s) => sum + Math.max(toAmount(s.shareAmount), 0), 0);
    const creditAmount = shares
        .filter((s) => !s.isPaid)
        .reduce((sum, s) => sum + Math.abs(Math.min(toAmount(s.shareAmount), 0)), 0);

    // Persist derived columns together; no lifecycle, authorization, or request-specific decision happens here.
    pool.invoiceAmount = toAmount(invoiceTotal);
    pool.additionalAmount = toAmount(extraAmount);
    pool.surchargeOffsetAmount = toAmount(subtractiveAmount);
    const payable = invoiceTotal - subtractiveAmount;
    pool.payableAmount = toAmount(payable);
    pool.openAmount = toAmount(openAmount);
    pool.outstandingAmount = toAmount(outstandingAmount);
    pool.creditAmount = toAmount(creditAmount);
    pool.totalAmount = pool.invoiceAmount + pool.additionalAmount;
    await poolRepo.save(pool);
}

/** Load the complete pool graph through the existing repeatable-read snapshot for feature-level ownership checks. */
export async function getPoolWithInvoices(poolId: string, manager?: EntityManager) {
    return loadPool(poolId, manager);
}

/** Return this pool's APPROVED invoice rows only, without choosing disclosure or advancing their status. */
export async function getApprovedInvoices(poolId: string) {
    return AppDataSource.getRepository(EventInvoice).find({where: {pool: {id: poolId}, status: "APPROVED"}});
}

/** Read a pool-scoped invoice with participant and recorder contacts for the caller's admission or notification. */
export async function getInvoiceWithRegistration(poolId: string, invoiceId: number, manager: EntityManager = AppDataSource.manager) {
    return manager.getRepository(EventInvoice).findOne({
        where: {id: invoiceId, pool: {id: poolId}},
        relations: {registration: {profile: {user: true, guest: true}}, recordedByProfile: {user: true, guest: true}},
    });
}

/** Read only the saved pool/Event association before an independently authorized invoice/proof projection. */
export async function getPoolInformationReferences(poolId: string, manager: EntityManager): Promise<Pick<EventInvoicePool, 'id' | 'eventId'>[]> {

    // This minimal canonical UUID lookup retains its existing bounded result and source-reference projection.
    // No financial values, collections or joined Event metadata enter the read.
    return manager.getRepository(EventInvoicePool).createQueryBuilder('pool')
        .select('pool.id', 'id').addSelect('pool.event_id', 'eventId')
        .where('pool.id = :informationPoolId', {informationPoolId: canonicalUuid(poolId)}).limit(2)
        .getRawMany<Pick<EventInvoicePool, 'id' | 'eventId'>>();
}

/** Read a pool-scoped saved share and payer contacts without interpreting balance or payment authority. */
export async function getShareWithRegistration(poolId: string, shareId: number, manager: EntityManager = AppDataSource.manager) {
    return manager.getRepository(EventInvoiceShare).findOne({
        where: {id: shareId, pool: {id: poolId}},
        relations: {registration: {profile: {user: true, guest: true}}},
    });
}

/** Select exactly the missing default-pool assignments for a registration save.
 * Before creation there is no registration key or existing assignment; callers retain the held pool snapshot. */
export async function getRegistrationDefaultPools(manager: EntityManager, eventId: string, registrationId?: number): Promise<EventInvoicePool[]> {
    const defaultPools = await manager.getRepository(EventInvoicePool).find({where: {isDefault: true, event: {id: eventId}}});
    if (!defaultPools.length || registrationId === undefined) return defaultPools;

    // A saved explicit assignment retains its existing factor and exemption. Only absent defaults are inserted.
    const assignments = await manager.getRepository(EventPoolAssignment).find({where: {registration: {id: registrationId}}});
    const existingPoolIds = new Set(assignments.map(assignment => assignment.poolId));
    return defaultPools.filter(pool => !existingPoolIds.has(pool.id));
}

/** Insert missing default enrollment in a single batch on the registration's existing write transaction.
 * Resolve the actual Event when the supplied registration carries only its numeric identity. */
export async function registerForDefaultPools(
    manager: EntityManager,
    reg: EventRegistration
): Promise<EventPoolAssignment[]> {
    const assignmentRepo = manager.getRepository(EventPoolAssignment);

    // Get eventId - load event relation only if needed
    let eventId: string;
    if (reg.event) {
        eventId = reg.event.id;
    } else {

        // Query just for the event relation
        const regWithEvent = await manager
            .createQueryBuilder(EventRegistration, 'reg')
            .select('reg.id')
            .leftJoinAndSelect('reg.event', 'event')
            .where({id: Equal(reg.id)})
            .getOne();

        if (!regWithEvent?.event) {
            return [];
        }
        eventId = regWithEvent.event.id;
    }

    // This read is also the registration preview's default enrollment owner. The database supplies
    // the ordinary default factor/exemption when the writer creates each missing assignment.
    const defaultPools = await getRegistrationDefaultPools(manager, eventId, reg.id);
    if (!defaultPools.length) return [];
    return assignmentRepo.save(defaultPools.map(pool => assignmentRepo.create({registration: reg, pool})));
}
