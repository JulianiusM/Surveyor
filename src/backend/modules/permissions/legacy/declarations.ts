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
 * Owns the finite active legacy field and method permission declarations shared across transports.
 * Settings, creation metadata, feature operations and permission middleware use the same field-to-bit
 * tables, Event compound-method masks and preset projections. Property guards reject malformed,
 * unsupported or unauthorized keys before feature-specific value checks and persistence. These
 * declarations do not evaluate an actor or establish page/business eligibility; callers supply an
 * admitted legacy view, and Survey retains the actual-owner qualification in its property guard.
 */

import type {EntityPropertyPermissionEntry, PermType, PermView} from '../../../../types/server/PermissionTypes';
import type {EntityType} from '../../../../types/shared/UtilityTypes';
import type {EntityPropertyField} from '../../../../types/server/EntityTypes';
import type {EventMethod} from '../../../../types/server/EventTypes';
import {APIError} from '../../lib/errors';
import {getPermMeta, getPresets, PERM} from '../../lib/permissions';

// One closed field policy drives both renderer projection and request authorization.
// Feature controllers retain normalization and domain checks; arbitrary property bags are rejected.
const basicPropertyPermissions: Partial<Record<EntityPropertyField, PermType>> = {
    title: 'EDIT_TITLE', description: 'EDIT_DESC',
};

const eventPropertyPermissions: Partial<Record<EntityPropertyField, PermType>> = {
    ...basicPropertyPermissions,
    startDate: 'EDIT_META', endDate: 'EDIT_META', location: 'EDIT_META',
    bindingDeadline: 'EDIT_META', deadlineTz: 'EDIT_META',
    allowRegDateUpdatesAfterDeadline: 'EDIT_META', allowRegCancelationAfterDeadline: 'EDIT_META',
    maxParticipants: 'EDIT_CAPACITY', requireDietaryInfo: 'MANAGE_REQUIREMENTS',
    allowDietComment: 'MANAGE_REQUIREMENTS', allowRegDietUpdateAfterDeadline: 'MANAGE_REQUIREMENTS',
};

// These methods are already shared by feature operations. Keep their grant
// definitions in this permission owner so document/API commands use the same key
// while retaining each method's distinct admission checks.
const entityMethodPermissions = {
    editHeader: 'EDIT_META',
    changeEvent: 'EDIT_META',
    managePermissions: 'MANAGE_PERMISSIONS',
    duplicate: 'DATA_DUPLICATE',
} as const;

/**
 * Return the legacy bit key assigned to one declared shared entity method.
 * Read the private finite table for header editing, Event association, permission management or duplicate
 * without exposing mutable policy. Callers still own Profile/page/business admission and actual mask
 * evaluation; selecting one method key cannot grant another operation or a staged normalized responsibility.
 */
export function entityMethodPermission(method: keyof typeof entityMethodPermissions): PermType {
    return entityMethodPermissions[method];
}

/**
 * Project the sole legacy permission/preset definitions for creation and settings transport.
 * Return fresh key/bit and key/mask entries, intentionally omitting mechanically generated display labels.
 * No actor, saved grant or capability is evaluated; callers apply their existing visible wording and
 * command admission rather than interpreting metadata or preset names as authenticated roles.
 */
export function permissionDefinitions() {
    return {permissions: getPermMeta().map(({key, bit}) => ({key, bit})), presets: getPresets().map(({key, mask}) => ({key, mask}))};
}

/**
 * Select the private legacy field-to-bit policy for the declared root kind.
 * Event retains its complete field table, Activity adds its date fields to basic title/description,
 * and other kinds use the basic table. Return internal policy for local consumers only; Survey owner-only
 * enforcement is separately applied by the guard, and feature normalization/domain constraints remain outside this lookup.
 */
function propertyPermissions(type: EntityType): Partial<Record<EntityPropertyField, PermType>> {
    if (type === 'event') return eventPropertyPermissions;
    if (type === 'activity') return {...basicPropertyPermissions, startDate: 'EDIT_META', endDate: 'EDIT_META'};
    return basicPropertyPermissions;
}

/**
 * Read the declared legacy bit key for one finite resource field, returning undefined when unsupported.
 * Use the same private policy as edit admission and presentation so adapters do not duplicate field rules.
 * This scalar lookup neither exposes the mutable table nor evaluates an actor's rights; unsupported
 * keys must not be converted into an assumed editable property by the caller.
 */
export function entityPropertyPermission(type: EntityType, field: EntityPropertyField): PermType | undefined {
    return propertyPermissions(type)[field];
}

/**
 * Return fresh field/legacy-bit tuples for the selected root's existing property policy.
 * Object.entries detaches the tuple collection from its private table; the readonly declaration does
 * not imply a runtime freeze. Consumers still evaluate rights and feature-specific constraints before
 * presenting or applying edits, with Survey owner qualification retained by the shared guard.
 */
export function entityPropertyFields(type: EntityType): readonly Readonly<EntityPropertyPermissionEntry>[] {
    return Object.entries(propertyPermissions(type)) as EntityPropertyPermissionEntry[];
}

/**
 * Reject malformed, unsupported or unauthorized legacy root property patches before feature persistence.
 * Require a nonarray object and check every own submitted key against the selected private policy.
 * Survey uses the caller-supplied actual-owner fact; other kinds require the exact subject bit through
 * permissions.has. Throw existing 400/403 diagnostics without validating values, consulting parent fallbacks
 * or writing data; feature normalization/business checks still follow this field-selection guard.
 */
export function assertEditableEntityFields(type: EntityType, body: unknown, permissions: PermView | null, owner = false): void {

    // Reject non-object payloads before selecting the root's private finite field policy.
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new APIError('Invalid property update.', {}, 400);
    const policy = propertyPermissions(type);

    // Every submitted key needs its declared bit; Survey deliberately substitutes actual ownership.
    // Values and cross-field business constraints remain the feature operation's next admission step.
    for (const field of Object.keys(body)) {
        if (!Object.hasOwn(policy, field)) throw new APIError('Unknown entity property.', {field}, 400);
        const allowed = type === 'survey' ? owner : permissions?.has(policy[field as EntityPropertyField]!);
        if (!allowed) throw new APIError('Not allowed to edit this property.', {field}, 403);
    }
}

/** One declaration selects method grants for permission middleware, v1 commands and
 * capabilities. This preserves the existing independent bits and the participant
 * export's combined requirement; profile/account/participant admission remains
 * with the document route or shared operation rather than being inferred here. */
const eventMethodPermissions: Record<EventMethod, readonly PermType[]> = {
    register: ['ACCESS_REGISTRATION'], admin: ['ACCESS_ADMIN'], participants: ['ACCESS_PARTICIPANTS'],
    manageRegistrations: ['MANAGE_REGISTRATIONS'], items: ['ACCESS_ITEMS'], manageAssignments: ['MANAGE_ASSIGNMENTS'],
    exportParticipants: ['DATA_EXPORT', 'ACCESS_PARTICIPANTS'],
    managePermissions: [entityMethodPermission('managePermissions')],
    editHeader: [entityMethodPermission('editHeader')], duplicate: [entityMethodPermission('duplicate')],
};

/**
 * Combine all declared legacy Event method bit keys into the middleware's required numeric mask.
 * Use the shared finite method table, preserving combined export/participant requirements and zero
 * as the reduction seed. Return a mask only; route/account/participant admission and effective mask
 * evaluation remain with their actual owners rather than being inferred from the declaration.
 */
export function eventMethodPermission(method: EventMethod): number {
    return eventMethodPermissions[method].reduce((mask, key) => mask | PERM[key], 0);
}

/**
 * Test every subject bit declared for the selected legacy Event method through the supplied view.
 * Use permissions.all without a parent fallback or substitution between method keys. Return a boolean
 * for admitted presentation/command consumers, leaving account/Profile/participant eligibility and current
 * source loading with their feature owners; a declaration alone grants no capability.
 */
export function mayPerformEventMethod(permissions: PermView, method: EventMethod): boolean {
    return permissions.all(...eventMethodPermissions[method]);
}

/**
 * Return the first necessary legacy bit for a selected Event method's discovery prefilter.
 * Keep the private method table hidden and preserve its declared ordering. A method may require more
 * than this one bit, so SQL candidate filtering cannot authorize disclosure/counting by itself; callers
 * must still apply the complete method rule and source-specific eligibility before returning results.
 */
export function eventMethodCandidatePermission(method: EventMethod): PermType {
    return eventMethodPermissions[method][0]!;
}
