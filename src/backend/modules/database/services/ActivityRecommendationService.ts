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

import {ActivityRecommendationScopeError} from '../errors';
import {EntityManager, In} from 'typeorm';
import type {RecommendationInput} from '../../../../types/server/ActivityTypes';
import {AppDataSource} from '../dataSource';
import {ActivityAssignmentRecommendation} from '../entities/activity/ActivityAssignmentRecommendation';
import {preparedRootReference} from './EntityLifecycleService';

import {sameUuid} from '../../lib/identity/uuid';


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
    const repo = manager.getRepository(ActivityAssignmentRecommendation);
    const rows = recommendations.map((rec) => repo.create({
        id: rec.id,
        entity: {id: planId}, item: {id: rec.itemId}, profile: {id: rec.profileId ?? ''},
        status: rec.status ?? 'PENDING', operation: rec.operation ?? 'ASSIGN',
        sourceItem: rec.sourceItemId ? {id: rec.sourceItemId} : null,
        manual: Boolean(rec.manual), hidden: Boolean(rec.hidden),
        pairingKnown: rec.swapGroup !== undefined || rec.operation !== 'REASSIGN', swapGroup: rec.swapGroup ?? null,
    }));
    if (rows.length) await repo.save(rows);
}

/** Replace a validated snapshot atomically; reuse the feature operation's transaction when supplied. */
export async function replaceRecommendations(
    planId: string, recommendations: RecommendationInput[], manager?: EntityManager,
): Promise<void> {

    /** Delete this plan's rows and save the replacement on the same selected manager. */
    async function replaceRows(transaction: EntityManager): Promise<void> {
        await transaction.getRepository(ActivityAssignmentRecommendation).delete({entity: {id: planId}});
        await saveRecommendations(planId, recommendations, transaction);
    }
    if (manager) await replaceRows(manager);
    else await AppDataSource.transaction(replaceRows);
}

/** Mark selected rows of this plan APPLIED and hidden on the supplied manager; an empty selection is a no-op. */
export async function markRecommendationsApplied(planId: string, ids: string[], manager: EntityManager = AppDataSource.manager): Promise<void> {
    if (!ids.length) return;
    await manager.getRepository(ActivityAssignmentRecommendation).update(
        {id: In(ids), entity: preparedRootReference(planId)}, {status: 'APPLIED', hidden: true},
    );
}

/** Delete only the selected row identities belonging to this plan through the default manager. */
export async function deleteRecommendations(planId: string, ids: string[]): Promise<void> {
    if (!ids.length) return;
    await AppDataSource.getRepository(ActivityAssignmentRecommendation).delete({id: In(ids), entity: preparedRootReference(planId)});
}

/** Record REJECTED for selected same-plan rows without changing their hidden/manual history fields. */
export async function markRecommendationsRejected(planId: string, ids: string[]): Promise<void> {
    if (!ids.length) return;
    await AppDataSource.getRepository(ActivityAssignmentRecommendation).update(
        {id: In(ids), entity: preparedRootReference(planId)}, {status: 'REJECTED'},
    );
}
