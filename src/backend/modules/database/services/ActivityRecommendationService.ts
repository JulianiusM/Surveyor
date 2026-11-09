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

import {EntityManager, In} from 'typeorm';
import type {RecommendationInput} from '../../../../types/ActivityTypes';
import {AppDataSource} from '../dataSource';
import {ActivityAssignmentRecommendation} from '../entities/activity/ActivityAssignmentRecommendation';
import {preparedRootReference} from './EntityLifecycleService';

import {sameUuid} from '../../lib/util';

/** Loaded recommendation relations must describe this row's own plan before maintenance consumes them. */
class ActivityRecommendationScopeError extends Error {
    constructor() {
        super('Stored Activity recommendation references are inconsistent');
        this.name = 'ActivityRecommendationScopeError';
    }
}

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

/** DBAL-only recommendation reads/writes. Reconciliation and validity decisions belong to the feature.
 * All plan keys are actual physical keys already loaded or held by the caller. */
export async function getRecommendations(planId: string, manager: EntityManager = AppDataSource.manager) {
    const rows = await manager.getRepository(ActivityAssignmentRecommendation).find({
        where: {entity: preparedRootReference(planId)}, relations: {item: true, sourceItem: true, profile: true},
    });
    assertRecommendationReferences(rows);
    return rows;
}

/** Read sibling review rows in one query; the controller chooses which states reserve time. */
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

/** Save caller-selected rows without interpreting manual, reviewed, or rejection-memory policy. */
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

/** Replace a validated snapshot atomically; reuse the controller transaction when supplied. */
export async function replaceRecommendations(
    planId: string, recommendations: RecommendationInput[], manager?: EntityManager,
): Promise<void> {
    async function replaceRows(transaction: EntityManager): Promise<void> {
        await transaction.getRepository(ActivityAssignmentRecommendation).delete({entity: {id: planId}});
        await saveRecommendations(planId, recommendations, transaction);
    }
    if (manager) await replaceRows(manager);
    else await AppDataSource.transaction(replaceRows);
}

export async function markRecommendationsApplied(planId: string, ids: string[], manager: EntityManager = AppDataSource.manager): Promise<void> {
    if (!ids.length) return;
    await manager.getRepository(ActivityAssignmentRecommendation).update(
        {id: In(ids), entity: preparedRootReference(planId)}, {status: 'APPLIED', hidden: true},
    );
}

export async function deleteRecommendations(planId: string, ids: string[]): Promise<void> {
    if (!ids.length) return;
    await AppDataSource.getRepository(ActivityAssignmentRecommendation).delete({id: In(ids), entity: preparedRootReference(planId)});
}

export async function markRecommendationsRejected(planId: string, ids: string[]): Promise<void> {
    if (!ids.length) return;
    await AppDataSource.getRepository(ActivityAssignmentRecommendation).update(
        {id: In(ids), entity: preparedRootReference(planId)}, {status: 'REJECTED'},
    );
}
