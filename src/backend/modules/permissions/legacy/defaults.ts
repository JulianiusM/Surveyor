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
 * Owns active legacy audience-default reads and sparse updates for resource creation and settings.
 * The evaluator consumes persisted masks; creation consumers receive the existing initial defaults.
 * Form collectors decode the sole legacy bit catalogue, while reviewed versioned commands preserve
 * validated numeric masks and omitted audiences. DBAL performs persistence through the caller's
 * optional manager. These operations add no independent authorization, baseline comparison, transaction
 * or normalized-policy activation; callers retain those admission and commit responsibilities.
 */

import type {Audience, PermData, SaveOpts} from '../../../../types/server/PermissionTypes';
import type {EntityManager} from 'typeorm';
import type {CombEntityType, EntityType} from '../../../../types/shared/UtilityTypes';
import * as entityAdminService from '../../database/services/EntityAdminService';
import {getInitialPerms, PERM, toMaskFromBodyValue} from '../../lib/permissions';

/**
 * Read persisted legacy audience defaults for the exact subject using the optional manager.
 * Without an entityId return the established creation defaults, including Event's explicit exception.
 * This function selects no active audience and grants no authority from the returned configuration;
 * evaluation and guarded setting commands consume it under their own source/admission boundaries.
 */
export async function getDefaultPerms(entityType: CombEntityType, entityId?: string, manager?: EntityManager) {

    // Creation has no stored root yet. Existing-resource reads use persisted rows and the supplied manager.
    if (!entityId) return getInitialPerms(entityType);

    return await entityAdminService.getDefaultPerms(entityType, entityId, manager);
}

/**
 * Collect and persist a legacy audience-default patch from the caller's declared body/option contract.
 * Read fieldBase and selected audiences; form mode decodes named bits, while masks mode consumes already
 * validated integer masks without narrowing future bits. Omitted values stay unchanged unless clearMissing
 * requests zero. Delegate the sparse upsert to the supplied manager/DBAL; this collector provides no
 * independent actor authorization, generated request validation or new transaction boundary.
 */
export async function saveDefaultPermsFromBody(
    entityType: CombEntityType,
    entityId: string,
    body: any,
    opts: SaveOpts = {}
): Promise<void> {

    // The caller selects field naming and audience scope; absence of an option retains the legacy form contract.
    const fieldBase = opts.fieldBase ?? 'defaultPerms';
    const audiences: Audience[] = opts.audiences ?? ['guest', 'participant', 'authenticated', 'public'];

    // Form callers submit body[fieldBase][audience] as declared keys such as EDIT_META and EDIT_DESC.
    const src = (body?.[fieldBase]) ? body[fieldBase] : {};

    // Build the upsert payload; undefined means "leave as-is"
    const partial: PermData = {};

    for (const aud of audiences) {
        const raw = src?.[aud];

        // Versioned commands have already crossed their generated integer/mask
        // validator. Preserve all authored bits, including reserved future bits;
        // form collectors keep their existing key decoder and empty semantics.
        const mask = opts.inputFormat === 'masks' ? raw as number | undefined : toMaskFromBodyValue(raw, PERM);
        if (mask === undefined) {
            if (opts.clearMissing) partial[aud] = 0; // explicit clear if requested

            // else: untouched
        } else {
            partial[aud] = mask; // set to computed mask (can be 0 if user ticked none)
        }
    }

    // Persist (upsert per audience). updatePerms ignores undefined fields.
    // Locked controller commands retain their existing transaction; direct callers
    // omit the manager and use the DBAL's unchanged application-manager default.
    await entityAdminService.updatePerms(entityType, entityId, {
        guest: partial.guest,
        participant: partial.participant,
        authenticated: partial.authenticated,
        public: partial.public,
    }, opts.manager);
}

/**
 * Persist an admitted sparse legacy default patch and report differences from its reviewed baseline.
 * Reuse numeric-mask collection on the supplied manager, preserving omitted audiences and future bits.
 * Compare supplied audience entries with current only after persistence without loading a second baseline.
 * The caller owns generated input validation, token comparison, current authority and commit; changed
 * reports submitted value differences rather than proving a new persistent revision protocol.
 */
export async function saveReviewedEntityDefaults(type: EntityType, id: string, defaults: PermData,
    current: Record<Audience, number>, manager?: EntityManager) {

    // Omitted audiences stay untouched; the collector retains its exact numeric-mask
    // semantics and the caller's existing transaction, without another baseline read.
    await saveDefaultPermsFromBody(type, id, {defaultPerms: defaults}, {manager, inputFormat: 'masks'});

    // Report only submitted audience differences from the already reviewed baseline, including explicit zero.
    return {changed: Object.keys(defaults).some(audience => defaults[audience as keyof typeof defaults]
            !== current[audience as keyof typeof current])};
}
