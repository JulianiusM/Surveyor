/**
 * Selects retained-own financial facts from the invoice owner's complete current pool graphs.
 * A controlled actual registration supplies the relationship, independently of ordinary Event entry.
 * Saved payer rows and applied beneficiary evidence survive membership/input changes; recorder attribution
 * alone supplies no own record. Existing accounting/coverage/presentation owners retain all calculations.
 * This reader sends no contacts, raw snapshot, other payer's balance, mutation authority or notice, and
 * returns proof identities only for the existing guarded own-proof reader.
 */

import type {EntityManager} from 'typeorm';
import type {NumericBase} from '../../database/entities/abstract/tracking';
import type {EventInvoice} from '../../database/entities/event/EventInvoice';
import type {EventRegistration} from '../../database/entities/event/EventRegistration';
import type {EventInvoicePool} from '../../database/entities/event/EventInvoicePool';
import type {ContributionSettlementPosition, EventRegistrationFinanceChange, EventRegistrationFinanceRecordChange, EventRegistrationFinanceReview,
    GroupedFinanceContributionCandidate, GroupedFinanceContributionPosition, PermissionContributionPool, PermissionFinanceContribution,
    RegistrationFinanceRemovalPredicate, SelectedFinanceContribution, SelectedFinanceContributionPage} from '../../../../types/server/FinanceContributionTypes';
import type {ParticipantRow} from '../../../../types/server/EventTypes';
import type {ProfileContributionPageFilter} from '../../../../types/server/ContributionTypes';
import type {NormalizedPermissionReviewContributionContentContract} from '../../../../types/shared/ApiSchemas';

import {isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {eventPoolInvalidation, getFinanceParticipantNames, getRegistrationDefaultPools, listPools,
    readContributionInvoices, readContributionSettlementDetails, readContributionSettlementPool, readExactContributionSettlementPool,
    readGroupedContributionSettlementKeys} from '../../database/services/event/EventInvoiceService';
import {getRegistrationsForEvent} from '../../database/services/event/EventService';
import {APIError} from '../../lib/errors';
import {invoiceAppliedTakeovers, invoiceHasAppliedTakeoverEvidence} from '../calculation/coverage';
import {financeFormatter, financeShareValues, projectFinanceInvoice, projectFinanceShare} from './financeReading';
import {formatInvoiceMoney, invoiceShareComponents, invoiceSettledShareNotice} from './presentation';

/** Compare registration finance effects without the invoice editor's pool revision counter.
 * Retain the revision in each source and public DTO. Financial fields and pool recalculation state still compare. */
export function registrationFinanceMaterial(record: PermissionFinanceContribution | NormalizedPermissionReviewContributionContentContract) {
    if (record.kind !== 'own-invoice') return record;
    const {revision: _revision, ...invoice} = record.invoice;
    return {...record, invoice};
}

/** Refuse incomplete physical relationships before selecting any output, rather than silently losing obligations. */
function source(valid: unknown): asserts valid {
    if (!valid) throw new APIError('Financial contribution source unavailable', {}, 503);
}

/** Check live pool/registration containment on every loaded collection; frozen evidence has its own numeric lifetime. */
function validatePool(pool: EventInvoicePool, eventId: string): void {
    source(isUuidIdentity(pool.id) && sameUuid(pool.eventId, eventId) && typeof pool.name === 'string');
    for (const row of [...pool.assignments, ...pool.shares, ...pool.surcharges]) {
        source(sameUuid(row.poolId, pool.id) && row.registration && row.registration.id === row.registrationId
            && sameUuid(row.registration.eventId, eventId));
    }
    for (const invoice of pool.invoices) {
        source(sameUuid(invoice.poolId, pool.id) && (invoice.registrationId == null || invoice.registration
            && invoice.registration.id === invoice.registrationId && sameUuid(invoice.registration.eventId, eventId)));
    }
    for (const takeover of pool.takeovers) {
        source(sameUuid(takeover.poolId, pool.id) && takeover.payerRegistration?.id === takeover.payerRegistrationId
            && takeover.beneficiaryRegistration?.id === takeover.beneficiaryRegistrationId
            && sameUuid(takeover.payerRegistration.eventId, eventId) && sameUuid(takeover.beneficiaryRegistration.eventId, eventId));
    }
}

/**
 * Compose this actual registration's invoices, participation and saved obligations on the caller's snapshot.
 * Closed pools read factors/adjustments/coverage from frozen evidence only. Missing old provenance remains
 * unknown; it never becomes an empty applied responsibility or a reconstruction from pending settings.
 */
export async function readPermissionFinanceContributions(manager: EntityManager, registration: EventRegistration,
    locale?: string): Promise<readonly PermissionFinanceContribution[]> {
    source(manager.queryRunner?.isTransactionActive && registration.event && sameUuid(registration.event.id, registration.eventId));
    const {eventId, id} = registration;
    const {pools, participants} = await readContributionGraph(manager, eventId);
    return projectFinancialContributions(eventId, id, pools, participants, locale);
}

/** Page exact attributed invoice rows and their current parent roots without selecting any pool collections. */
export async function readPermissionContributionInvoicePage(manager: EntityManager, profileId: string, eventId: string | undefined,
    after: number, limit: number, filter: ProfileContributionPageFilter, afterPool?: string): Promise<SelectedFinanceContributionPage<number>> {
    source(manager.queryRunner?.isTransactionActive);
    const invoices = await readContributionInvoices(manager, profileId, eventId, after, limit + 1, filter, afterPool);
    const records = invoices.slice(0, limit).map(invoice => selectedOwnInvoice(invoice, profileId));
    return {records, next: invoices.length > limit ? invoices[limit - 1]!.id : null};
}

/** Project only an invoice whose saved beneficiary, pool and Event match on the held snapshot. */
function selectedOwnInvoice(invoice: EventInvoice, profileId: string): SelectedFinanceContribution {
    const registration = invoice.registration;
    const pool = invoice.pool;
    source(registration?.event && registration.profile && sameUuid(registration.profile.id, profileId)
        && sameUuid(registration.profileId, profileId) && sameUuid(registration.event.id, registration.eventId)
        && pool?.event && sameUuid(pool.id, invoice.poolId) && sameUuid(pool.event.id, registration.eventId));
    return {event: registration.event, record: ownInvoice(registration.eventId, pool, invoice,
        [{id: registration.id, name: registration.profile.name}], registration.id)};
}

/**
 * Read one selected pool/registration and at most one window of its own shares. Reuse the actual
 * stored calculation and native counterpart selection with no Event-wide pool or participant read.
 */
export async function readPermissionContributionSettlementPage(manager: EntityManager, profileId: string, eventId: string | undefined,
    after: ContributionSettlementPosition | undefined, limit: number, filter: ProfileContributionPageFilter, locale?: string):
    Promise<SelectedFinanceContributionPage<ContributionSettlementPosition>> {
    source(manager.queryRunner?.isTransactionActive);
    const selected = await readContributionSettlementPool(manager, profileId, eventId, after, filter);
    if (!selected) return {records: [], next: null};
    const {pool, registration, hasLater} = selected;
    const afterShare = after?.registrationId === registration.id && sameUuid(after.poolId, pool.id) ? after.afterShare ?? 0 : 0;
    await readContributionSettlementDetails(manager, pool, registration, afterShare, limit + 1);
    validatePool(pool, registration.eventId);
    const hasShares = pool.shares.length > limit;
    pool.shares.splice(limit);
    const next = hasShares ? {poolId: pool.id, registrationId: registration.id, afterShare: pool.shares.at(-1)!.id}
        : hasLater ? {poolId: pool.id, registrationId: registration.id} : null;

    // An earlier page already covered this pool's participation. Do not synthesize a fallback
    // from an empty continuation window after a concurrent removal of its remaining own shares.
    if (afterShare && !pool.shares.length) return {records: [], next};
    return {records: await selectedSettlementRecords(manager, pool, registration, locale), next};
}

/** Materialize the selected own shares and only the finance relationships used in their existing display. */
async function selectedSettlementRecords(manager: EntityManager, pool: EventInvoicePool, registration: EventRegistration,
    locale?: string): Promise<SelectedFinanceContribution[]> {
    const counterparts = invoiceAppliedTakeovers(pool).flatMap(pair => pair.payerRegistrationId === registration.id ? [pair.beneficiaryRegistrationId]
        : pair.beneficiaryRegistrationId === registration.id ? [pair.payerRegistrationId] : []);
    const names = await getFinanceParticipantNames(registration.eventId, manager, [registration.id, ...new Set(counterparts)]);
    const participants = names.map(row => {
        source(Number.isSafeInteger(row.id) && typeof row.name === 'string');
        return {id: row.id, name: row.name};
    });
    source(registration.event);
    return projectFinancialContributions(registration.eventId, registration.id, [pool], participants, locale)
        .map(record => ({event: registration.event, record}));
}

/** Merge two bounded eligible streams so each pool's invoices and obligations stay together across pages. */
export async function readPermissionGroupedFinancePage(manager: EntityManager, profileId: string, eventId: string | undefined,
    after: GroupedFinanceContributionPosition | undefined, limit: number, filter: ProfileContributionPageFilter,
    locale?: string): Promise<SelectedFinanceContributionPage<GroupedFinanceContributionPosition>> {
    source(manager.queryRunner?.isTransactionActive);
    const invoices = await readContributionInvoices(manager, profileId, eventId, after?.kind === 'invoice' ? after.invoiceId : 0,
        limit + 1, filter, after?.poolId, after?.kind === 'settlement');
    const settlements = await readGroupedContributionSettlementKeys(manager, profileId, eventId, after, limit + 1, filter);
    const candidates: GroupedFinanceContributionCandidate[] = [...invoices.map(invoice => {
        source(isUuidIdentity(invoice.pool?.id) && Number.isSafeInteger(invoice.id) && invoice.id > 0);
        return {kind: 'invoice' as const, poolId: uuidKey(invoice.pool.id), invoiceId: invoice.id, invoice};
    }), ...settlements];
    candidates.sort(compareGroupedFinancePositions);

    const selected = candidates.slice(0, limit);
    const records: SelectedFinanceContribution[] = [];
    for (let index = 0; index < selected.length;) {
        const item = selected[index]!;
        if (item.kind === 'invoice') {
            records.push(selectedOwnInvoice(item.invoice, profileId));
            index++;
            continue;
        }

        // Contiguous shares use one exact pool/registration graph, not a participant or Event-wide load.
        const shareIds: number[] = [];
        for (; index < selected.length; index++) {
            const next = selected[index]!;
            if (next.kind !== 'settlement' || next.poolId !== item.poolId || next.registrationId !== item.registrationId) break;
            shareIds.push(next.shareId);
        }
        const {pool, registration} = await readExactContributionSettlementPool(manager, profileId, item.poolId, item.registrationId);
        await readContributionSettlementDetails(manager, pool, registration, Math.max(0, item.shareId - 1), shareIds.length);
        validatePool(pool, registration.eventId);
        if (item.shareId) source(pool.shares.length === shareIds.length && pool.shares.every((row, shareIndex) => row.id === shareIds[shareIndex]));
        else source(shareIds.length === 1 && pool.shares.length === 0);
        const projected = await selectedSettlementRecords(manager, pool, registration, locale);
        source(projected.length === shareIds.length);
        records.push(...projected);
    }

    const last = candidates.length > limit ? selected.at(-1) : undefined;
    const next = last?.kind === 'invoice' ? {kind: 'invoice' as const, poolId: last.poolId, invoiceId: last.invoiceId} : last ?? null;
    return {records, next};
}

/** Match native pool order, followed by invoices and that pool's registered responsibility keys. */
function compareGroupedFinancePositions(first: GroupedFinanceContributionPosition, second: GroupedFinanceContributionPosition): number {
    const pool = first.poolId.localeCompare(second.poolId);
    if (pool) return pool;
    if (first.kind === 'invoice' && second.kind === 'invoice') return first.invoiceId - second.invoiceId;
    if (first.kind === 'settlement' && second.kind === 'settlement') {
        return first.registrationId - second.registrationId || first.shareId - second.shareId;
    }
    return first.kind === 'invoice' ? -1 : 1;
}

/** Select the current pool label and status without rerunning its calculation. */
function contributionPool(pool: EventInvoicePool): PermissionContributionPool {
    return {id: pool.id, name: pool.name, description: pool.description ?? null, status: pool.status,
        needsRecalculation: Boolean(pool.needsRecalculation)};
}

/** Preserve actual beneficiary/recorder attribution and proof ownership without ordinary navigation. */
function ownInvoice(eventId: string, pool: EventInvoicePool, invoice: EventInvoice,
    participants: readonly Pick<ParticipantRow, 'id' | 'name'>[], registrationId: number,
    context = contributionPool(pool)): PermissionFinanceContribution {
    const {canRetract, canClose, participantEmail, proofUrl, ...presentation} = projectFinanceInvoice(
        eventId, pool, invoice, participants, 'participant', registrationId);
    return {kind: 'own-invoice', sourceId: invoice.id, registrationId, canRetract, canClose, pool: context, invoice: {...presentation,
        proof: invoice.proofPath ? {eventId, poolId: pool.id, invoiceId: invoice.id} : null}};
}

/** Read and validate the same complete graph for own delivery and registration before/proposed assessment. */
async function readContributionGraph(manager: EntityManager, eventId: string) {
    const [pools, names] = await Promise.all([listPools(eventId, manager), getFinanceParticipantNames(eventId, manager)]);
    for (const pool of pools) validatePool(pool, eventId);

    // Existing presentations use only the current counterpart identity and name from this graph.
    const participants = names.map(row => {
        source(Number.isSafeInteger(row.id) && typeof row.name === 'string');
        return {id: row.id, name: row.name};
    });
    return {pools, participants};
}

/** Compose finance-owned contributions from validated source rows. A pending new attendee can enroll in
 * a pool but has no numeric ID, saved invoice, share, surcharge, takeover or frozen calculation record. */
function projectFinancialContributions(eventId: string, registrationId: number | null, pools: readonly EventInvoicePool[],
    participants: readonly Pick<ParticipantRow, 'id' | 'name'>[], locale?: string,
    defaultEnrollments?: ReadonlySet<string>): readonly PermissionFinanceContribution[] {
    const text = financeFormatter(locale);
    const records: PermissionFinanceContribution[] = [];
    for (const pool of pools) {
        const context = contributionPool(pool);

        // Actual beneficiary attribution, not recorder identity, supplies surviving invoice access.
        const invoices = registrationId === null ? [] : pool.invoices.filter(row => row.registrationId === registrationId);
        for (const invoice of invoices) records.push(ownInvoice(eventId, pool, invoice, participants, registrationId!, context));
        const ownShares = pool.shares.filter(row => row.registrationId === registrationId);
        const closed = pool.status === 'CLOSED';
        const snapshot = closed ? pool.calculationSnapshot : null;
        const allocation = snapshot?.explanation?.contributions.find(row => registrationId !== null && row.registrationId === registrationId);
        const assignments = closed ? snapshot?.assignments ?? [] : pool.assignments;
        const assignment = assignments.find(row => registrationId !== null && row.registrationId === registrationId);
        const applied = invoiceAppliedTakeovers(pool);
        const covered = applied.find(row => row.beneficiaryRegistrationId === registrationId);
        const isPayer = applied.some(row => row.payerRegistrationId === registrationId);
        const adjustments = (closed ? snapshot?.surcharges ?? [] : pool.surcharges)
            .filter(row => row.registrationId === registrationId);
        const currentMember = !closed && (pool.assignAll || Boolean(assignment) || defaultEnrollments?.has(pool.id));
        if (!currentMember && !assignment && !allocation && !ownShares.length && !covered && !isPayer && !adjustments.length) continue;

        // Applied names use saved evidence first and the existing current-name fallback, never pending coverage.
        const payerName = covered ? snapshot?.explanation?.contributions.find(row => row.registrationId === covered.payerRegistrationId)?.name
            || participants.find(row => row.id === covered.payerRegistrationId)?.name
            || text('participant', {id: covered.payerRegistrationId}) : null;
        const membership = allocation || assignment || currentMember ? {basis: closed ? 'saved' as const : 'current' as const,
            factor: allocation?.factor ?? assignment?.factor ?? (currentMember ? 1 : null),
            isExempt: allocation?.isExempt ?? (assignment ? Boolean(assignment.isExempt) : currentMember ? false : null)} : null;
        const common = {kind: 'financial-participation' as const, pool: context, membership,
            allocation: allocation ? {amount: formatInvoiceMoney(allocation.baseShareAmount), factor: allocation.factor,
                isExempt: allocation.isExempt} : null,
            adjustments: adjustments.map(row => ({amount: formatInvoiceMoney(row.amount), note: row.note,
                subtractFromPool: Boolean(row.subtractFromPool)})), coverageKnown: invoiceHasAppliedTakeoverEvidence(pool),
            settledShareNotice: invoiceSettledShareNotice(pool, {registrationId: registrationId ?? undefined}, participants, 'participant', text),
            coveredBy: covered ? {registrationId: covered.payerRegistrationId, name: payerName!} : null};

        // Preserve every actual saved row, including corrective rows; a beneficiary sees no payer-wide balance.
        for (const share of ownShares) records.push({...common, sourceId: String(share.id), payer: {
            share: projectFinanceShare(pool, share, participants, 'participant', text),
            components: invoiceShareComponents(financeShareValues(share), snapshot?.explanation, snapshot?.surcharges, text)}});
        if (!ownShares.length) records.push({...common, sourceId: pool.id, payer: null});
    }
    return records;
}

/** Separate current rows by the explicitly removed registration FK, retaining only exact dependent row IDs. */
function partitionRegistrationRows<Row extends Pick<NumericBase, 'id'>>(rows: readonly Row[], removes: RegistrationFinanceRemovalPredicate<Row>) {
    const surviving: Row[] = [];
    const removed: number[] = [];
    for (const row of rows) {
        if (removes(row)) removed.push(row.id);
        else surviving.push(row);
    }
    return {surviving, removed};
}

/** Project what the registration FK cascades and the existing pool invalidation actually change.
 * Snapshot coverage and contributions remain frozen. Recorder-only invoices have a distinct Profile relation. */
function projectPoolChange(pool: EventInvoicePool, removed: ReadonlySet<number>, enrollDefault: boolean, changesPool: boolean) {

    /** These rows point at the deleted registration itself; recording a cost does not supply this relation. */
    function losesRegistration(row: Pick<EventInvoice, 'registrationId'>): boolean {
        return row.registrationId != null && removed.has(row.registrationId);
    }
    const assignments = partitionRegistrationRows(pool.assignments, losesRegistration);
    const invoices = partitionRegistrationRows(pool.invoices, losesRegistration);
    const shares = partitionRegistrationRows(pool.shares, losesRegistration);
    const surcharges = partitionRegistrationRows(pool.surcharges, losesRegistration);
    const takeovers = partitionRegistrationRows(pool.takeovers, row =>
        removed.has(row.payerRegistrationId) || removed.has(row.beneficiaryRegistrationId));

    // Copy only live relationship collections. Retaining the original saved snapshot preserves finance history.
    const proposed = changesPool ? {...pool, ...eventPoolInvalidation(pool), assignments: assignments.surviving,
        invoices: invoices.surviving, shares: shares.surviving, surcharges: surcharges.surviving, takeovers: takeovers.surviving} : pool;

    // A recalculation revision records unrelated input churn too. Compare this registration's actual
    // enrollment and cascade evidence while still projecting the current invalidation on the real pool.
    return {proposed, evidence: {poolId: pool.id, enrollDefault,
        removedAssignmentIds: assignments.removed, removedInvoiceIds: invoices.removed, removedShareIds: shares.removed,
        removedSurchargeIds: surcharges.removed, removedTakeoverIds: takeovers.removed}};
}

/** Assess exact Event registration finance changes read-only on the caller's held Event and pool locks.
 * The graph contains every actual registration so a survivor's cancelled payer/beneficiary connection is not lost.
 * This private result supplies comparison material. The common review independently qualifies all displayed output. */
export async function readEventRegistrationFinanceReview(manager: EntityManager, eventId: string,
    change: EventRegistrationFinanceChange, locale?: string): Promise<EventRegistrationFinanceReview> {
    source(manager.queryRunner?.isTransactionActive && isUuidIdentity(eventId));
    const {pools, participants} = await readContributionGraph(manager, eventId);
    const registrations = await getRegistrationsForEvent(eventId, manager);
    const byId = new Map(registrations.map(row => [row.id, row]));
    source(byId.size === registrations.length && participants.length === registrations.length);
    for (const participant of participants) {
        const registration = byId.get(participant.id);
        source(registration && sameUuid(registration.eventId, eventId) && isUuidIdentity(registration.profileId));
    }

    // Input is qualified by the Event owner. Refuse a missing/mismatched physical row instead of dropping its effect.
    const removed = new Set(change.kind === 'remove' ? change.registrationIds : []);
    for (const id of removed) source(byId.has(id));
    const defaults = new Set<string>();
    if (change.kind === 'save') {
        source(isUuidIdentity(change.profileId) && (change.registrationId === null
            ? !registrations.some(row => sameUuid(row.profileId, change.profileId))
            : sameUuid(byId.get(change.registrationId)?.profileId, change.profileId)));
        for (const pool of await getRegistrationDefaultPools(manager, eventId, change.registrationId ?? undefined)) {
            source(pools.some(row => sameUuid(row.id, pool.id)));
            defaults.add(pool.id);
        }
    }

    // All nonempty mutations invalidate existing pools. An absent own cancellation leaves them unchanged.
    const projectedPools = pools.map(pool => projectPoolChange(pool, removed, defaults.has(pool.id), change.kind === 'save' || removed.size > 0));
    const proposedPools = projectedPools.map(plan => plan.proposed);
    const proposedParticipants = participants.filter(row => !removed.has(row.id));
    const records: EventRegistrationFinanceRecordChange[] = registrations.map(row => ({profileId: row.profileId, registrationId: row.id,
        before: projectFinancialContributions(eventId, row.id, pools, participants, locale),
        proposed: removed.has(row.id) ? [] : projectFinancialContributions(eventId, row.id, proposedPools, proposedParticipants, locale,
            change.kind === 'save' && row.id === change.registrationId ? defaults : undefined)}));
    if (change.kind === 'save' && change.registrationId === null) records.push({profileId: change.profileId, registrationId: null,
        before: [], proposed: projectFinancialContributions(eventId, null, proposedPools, proposedParticipants, locale, defaults)});
    return {registrations: records, pools: projectedPools.map(plan => plan.evidence)};
}
