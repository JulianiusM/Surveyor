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

/**
 * Persists Activity recommendation rows and their explicit review-state changes.
 * Plan arguments are physical root keys already selected by callers; loaded endpoint relations are
 * checked for plan consistency. Feature owners retain recommendation validity, reconciliation, locking
 * and admission. Optional managers preserve their transaction; standalone replacement opens its own.
 */

import {ActivityRecommendationScopeError} from '../../errors';
import {EntityManager, In, Not, type Repository} from 'typeorm';
import type {RecommendationInput, RecommendationProfileReference, ActivityRecommendationProfileWriteScope} from '../../../../../types/server/ActivityTypes';
import {AppDataSource} from '../../dataSource';
import {ActivityAssignmentRecommendation} from '../../entities/activity/ActivityAssignmentRecommendation';
import {preparedRootReference} from '../EntityLifecycleService';

import {canonicalUuid, sameUuid} from '../../../../../common/lib/uuid';
import {generateUniqueId} from '../../../lib/identity/generation';


/** Validate only already-loaded references, preserving missing/nullable relation fallbacks. */
function assertRecommendationReferences(rows: readonly ActivityAssignmentRecommendation[]): void {
    for (const row of rows) {

        // Both endpoints belong to this recommendation's own plan, even when
        // a plural read deliberately includes other real sibling plans too.
        for (const [reference, slot] of [[row.itemId, row.item], [row.sourceItemId, row.sourceItem]] as const) {
            if (slot && (!sameUuid(reference, slot.id) || !sameUuid(row.entityId, slot.entityId))) {
                throw new ActivityRecommendationScopeError();
            }
        }
    }
}

/** Load one plan's saved review rows with endpoints and Profile, rejecting inconsistent loaded slot references.
 * Missing nullable relations retain their established fallback; no status selection or actor admission is added. */
export async function getRecommendations(planId: string, manager: EntityManager = AppDataSource.manager) {
    const rows = await manager.getRepository(ActivityAssignmentRecommendation).find({
        where: {entity: preparedRootReference(planId)}, relations: {item: true, sourceItem: true, profile: true},
    });
    assertRecommendationReferences(rows);
    return rows;
}

/** Discover only this exact plan's persisted recommendation Profile FK set before the caller takes root locks. */
export async function getRecommendationProfileIds(planId: string, scope: ActivityRecommendationProfileWriteScope,
    manager: EntityManager = AppDataSource.manager): Promise<string[]> {
    const entity = preparedRootReference(planId);
    const rows = await manager.getRepository(ActivityAssignmentRecommendation).createQueryBuilder('recommendation')
        .select('recommendation.profile_id', 'profileId').where(scope === 'retained-history'
            ? [{entity, status: 'APPLIED'}, {entity, status: 'REJECTED', manual: false}]
            : {entity, status: 'APPROVED', operation: Not('UNASSIGN')})
        .getRawMany<RecommendationProfileReference>();
    return rows.map(row => canonicalUuid(row.profileId));
}

/** Read sibling review rows in one query; the calling feature chooses which states reserve time. */
export async function getRecommendationsForPlans(planIds: string[], manager: EntityManager = AppDataSource.manager) {
    if (!planIds.length) return [];
    const rows = await manager.getRepository(ActivityAssignmentRecommendation).find({
        where: {entity: preparedRootReference(planIds)}, relations: {item: true, sourceItem: true, profile: true}, order: {id: 'ASC'},
    });
    assertRecommendationReferences(rows);
    return rows;
}

/** Delete precisely the selected generated rows; callers decide when invalidation is required. */
export async function invalidateGeneratedRecommendations(manager: EntityManager, planId: string): Promise<void> {
    await manager.getRepository(ActivityAssignmentRecommendation).delete({
        entity: preparedRootReference(planId), status: 'PENDING', manual: false,
    });
}

/** Save caller-selected rows with existing status/operation, boolean and nullable pairing defaults.
 * Preserve supplied row identities and the distinction between unknown and explicit pairing evidence;
 * an empty batch performs no save. The caller owns validated scope, history policy and transaction admission. */
export async function saveRecommendations(
    planId: string, recommendations: RecommendationInput[], manager: EntityManager = AppDataSource.manager,
): Promise<void> {

    // Capture canonical UUID roles before creating the ORM batch; opaque pairing
    // evidence and caller-owned objects remain untouched.
    planId = canonicalUuid(planId);
    const admitted = recommendations.map(canonicalRecommendation);
    const repo = manager.getRepository(ActivityAssignmentRecommendation);
    const generated: ActivityAssignmentRecommendation[] = [];
    const supplied: ActivityAssignmentRecommendation[] = [];
    for (const rec of admitted) {
        const row = createRecommendationEntity(repo, planId, rec);
        (rec.id === undefined ? generated : supplied).push(row);
    }
    if (!generated.length && !supplied.length) return;

    /** Keep generated INSERT and explicit-identity saves atomic on the caller's selected manager. */
    async function persistRows(held: EntityManager): Promise<void> {
        const repository = held.getRepository(ActivityAssignmentRecommendation);
        if (supplied.length) await repository.save(supplied);
        if (generated.length) await repository.insert(generated);
    }

    // Preserve save(array)'s implicit transaction without nesting another transaction in held work.
    if (manager.queryRunner?.isTransactionActive) await persistRows(manager);
    else await manager.transaction(persistRows);
}

/** Replace a validated snapshot atomically; reuse the feature operation's transaction when supplied. */
export async function replaceRecommendations(
    planId: string, recommendations: RecommendationInput[], manager?: EntityManager,
): Promise<void> {

    // Capture and admit all UUID roles before deleting any existing recommendations.
    // The opaque swap-group token and numeric/business fields remain unchanged.
    planId = canonicalUuid(planId);
    const admitted = recommendations.map(canonicalRecommendation);

    /** Delete this plan's rows and insert the complete replacement on the same selected manager. */
    async function replaceRows(transaction: EntityManager): Promise<void> {
        const repository = transaction.getRepository(ActivityAssignmentRecommendation);
        await repository.delete({entity: {id: planId}});

        // Replacement IDs preserve the selected lineage, but every replacement is now an insertion.
        // A foreign-plan or repeated candidate must reject under the native primary-key constraint.
        const rows = admitted.map(rec => createRecommendationEntity(repository, planId, rec));
        if (rows.length) await repository.insert(rows);
    }
    if (manager?.queryRunner?.isTransactionActive) await replaceRows(manager);
    else if (manager) await manager.transaction(replaceRows);
    else await AppDataSource.transaction(replaceRows);
}

/**
 * Materialize the admitted recommendation fields and their established defaults in one place.
 * Allocate only omitted IDs through the shared generator. The calling operation chooses deliberate
 * save or create-only INSERT; this mapping never queries identity namespaces or reinterprets pairing tokens.
 */
function createRecommendationEntity(repository: Repository<ActivityAssignmentRecommendation>, planId: string,
    rec: ReturnType<typeof canonicalRecommendation>): ActivityAssignmentRecommendation {
    return repository.create({
        id: rec.id === undefined ? generateUniqueId() : rec.id,
        entity: {id: planId}, item: {id: rec.itemId}, profile: {id: rec.profileId},
        status: rec.status ?? 'PENDING', operation: rec.operation ?? 'ASSIGN',
        sourceItem: rec.sourceItemId ? {id: rec.sourceItemId} : null,
        manual: Boolean(rec.manual), hidden: Boolean(rec.hidden),
        pairingKnown: rec.swapGroup !== undefined || rec.operation !== 'REASSIGN', swapGroup: rec.swapGroup ?? null,
    });
}

/** Detach one supplied recommendation and admit only its actual UUID persistence roles. */
function canonicalRecommendation(rec: RecommendationInput) {

    // Detach only the finite input record and replace known UUID fields. Historical
    // or opaque values carried in its other fields retain their exact text.
    return {...rec, id: rec.id === undefined ? undefined : canonicalUuid(rec.id), itemId: canonicalUuid(rec.itemId),
        profileId: canonicalUuid(rec.profileId), sourceItemId: rec.sourceItemId ? canonicalUuid(rec.sourceItemId) : rec.sourceItemId};
}

/** Mark selected rows of this plan APPLIED and hidden on the supplied manager; an empty selection is a no-op. */
export async function markRecommendationsApplied(planId: string, ids: string[], manager: EntityManager = AppDataSource.manager): Promise<void> {
    if (!ids.length) return;
    await manager.getRepository(ActivityAssignmentRecommendation).update(
        {id: In(ids.map(canonicalUuid)), entity: preparedRootReference(planId)}, {status: 'APPLIED', hidden: true},
    );
}

/** Delete only the selected row identities belonging to this plan through the default manager. */
export async function deleteRecommendations(planId: string, ids: string[], manager: EntityManager = AppDataSource.manager): Promise<void> {
    if (!ids.length) return;
    await manager.getRepository(ActivityAssignmentRecommendation).delete({id: In(ids.map(canonicalUuid)), entity: preparedRootReference(planId)});
}

/** Record REJECTED for selected same-plan rows without changing their hidden/manual history fields. */
export async function markRecommendationsRejected(planId: string, ids: string[], manager: EntityManager = AppDataSource.manager): Promise<void> {
    if (!ids.length) return;
    await manager.getRepository(ActivityAssignmentRecommendation).update(
        {id: In(ids.map(canonicalUuid)), entity: preparedRootReference(planId)}, {status: 'REJECTED'},
    );
}
