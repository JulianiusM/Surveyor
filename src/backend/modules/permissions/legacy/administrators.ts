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
 * Applies admitted active legacy Profile administrator-grant commands through the shared DBAL.
 * Document and versioned feature adapters reuse Profile existence checks, explicit add/update/removal
 * intent and reviewed grant comparison without duplicating mask writes. Activity's review-first order
 * and other adapters' Profile-first diagnostics remain explicit; zero and absent grants stay distinct.
 * Callers supply current resource/actor authority, comparison callbacks and transaction scope. This
 * owner neither coordinates normalized policy administration nor creates a new lock or commit boundary.
 */

import type {EntityAdministratorReviewOrder, EntityAdministratorGrantReviewer, EntityAdministratorCommand, EntityAdministratorOutcome, EntityAdministratorGrantReview, SessionLike} from '../../../../types/server/PermissionTypes';
import type {EntityManager} from 'typeorm';
import type {CombEntityType, EntityType} from '../../../../types/shared/UtilityTypes';
import {ApiProblem} from '../../api/errors';
import * as entityAdminService from '../../database/services/EntityAdminService';
import * as userService from '../../database/services/UserService';

/**
 * Apply one admitted legacy administrator mask command with its established Profile-first diagnostics.
 * Resolve the target Profile on the optional manager before invoking an optional current-grant reviewer.
 * Missing Profile or missing nonremove mask returns a finite outcome; otherwise dispatch explicit add,
 * update or removal through DBAL, preserving zero as a stored mask. The caller owns resource/actor
 * authority, comparisons and transaction scope; this is not normalized permission-policy administration.
 */
export async function applyEntityAdministrator(
    entityType: CombEntityType, entityId: string, profileId: string,
    command: EntityAdministratorCommand, manager?: EntityManager,
    reviewCurrentGrant?: EntityAdministratorGrantReviewer,
): Promise<EntityAdministratorOutcome> {

    // Both adapters retain profile-first diagnostics. The optional review callback
    // runs only after this evidence and inside the supplied caller transaction.
    const profile = await userService.getProfileById(profileId, manager);
    if (!profile) return 'profile-missing';

    const approved = await reviewCurrentGrant?.() ?? command;
    if (approved.kind !== 'remove' && approved.mask === undefined) return 'mask-required';

    // Persist normalized intent through the existing DBAL. Zero is a stored mask;
    // only an explicit remove command selects deletion.
    if (approved.kind === 'remove') {
        await entityAdminService.removeAdmin(entityType, entityId, profileId, manager);
    } else if (approved.kind === 'add') {
        await entityAdminService.addAdmin(entityType, entityId, profile.id, approved.mask!, approved.createdBy, manager);
    } else {
        await entityAdminService.updateAdminPerms(entityType, entityId, profileId, approved.mask!, manager);
    }
    return 'saved';
}

/**
 * Review and apply one legacy grant while preserving the caller's explicit diagnostic order.
 * Read/compare the existing grant through reviewCurrentGrant and select add/update/removal from presence
 * and null mask. Default Profile-first order and Activity's review-first order remain distinct. Translate
 * finite missing-Profile/mask outcomes into existing API problems and report mask difference, using the
 * optional manager without creating another authorization, lock or response-completion owner.
 */
export async function saveReviewedEntityAdministrator(type: EntityType, id: string, profileId: string,
    mask: number | null, session: SessionLike, reviewCurrentGrant: EntityAdministratorGrantReview,
    manager?: EntityManager, reviewOrder: EntityAdministratorReviewOrder = 'profile-first') {
    let previousMask: number | null = null;

    /**
     * Read the current legacy grant, invoke its caller-owned comparison and select the resulting finite command.
     * Capture previousMask for the eventual changed result and preserve row presence independently from
     * zero. A null proposed mask selects removal; otherwise choose add/update and retain existing User
     * attribution. This callback grants no authority and its enclosing adapter chooses whether Profile lookup precedes it.
     */
    async function reviewGrant(): Promise<EntityAdministratorCommand> {

        // Read and compare row presence separately from its numeric mask before selecting write intent.
        const current = await entityAdminService.getAdminGrant(type, id, profileId, manager);
        previousMask = current?.perms ?? null;
        reviewCurrentGrant(previousMask, Boolean(current));

        // Null removes the row; a numeric zero still creates or updates it with the existing actor attribution.
        return mask === null ? {kind: 'remove'}
            : {kind: current ? 'update' : 'add', mask, createdBy: session.profile?.userId};
    }

    // Activity retains its review-first direct path. Other callers still check the
    // profile before comparing a grant, with exactly the supplied optional manager.
    const initial: EntityAdministratorCommand = mask === null ? {kind: 'remove'}
        : {kind: 'add', mask, createdBy: session.profile?.userId};
    const outcome = reviewOrder === 'review-first'
        ? await applyEntityAdministrator(type, id, profileId, await reviewGrant(), manager)
        : await applyEntityAdministrator(type, id, profileId, initial, manager, reviewGrant);

    // Translate finite business outcomes without adding another Profile lookup or committing this transaction.
    if (outcome === 'profile-missing') throw new ApiProblem('NOT_FOUND');
    if (outcome === 'mask-required') throw new ApiProblem('VALIDATION_FAILED');

    return {changed: previousMask !== mask};
}
