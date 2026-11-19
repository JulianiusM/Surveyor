/**
 * Owns pure local permission-draft transformations for prepared configuration workflows.
 * Finite Use-only task presets require their complete editable selection, while bulk changes
 * touch exactly one responsibility's editable applicable cells and report exclusions. Exact-scope
 * patch application preserves unsubmitted cells and editor Inherit values. A preview neither
 * grants authority nor writes storage; the eventual feature Save must recheck current authority.
 */

import type {
    PermissionCapabilityId,
    PermissionLocalValue,
    PermissionPair,
    PermissionPairValidationOptions,
    PermissionResponsibility,
    PermissionResourceType,
    PermissionBulkResult,
    PermissionCell,
    PermissionPolicyDraft,
    PermissionPolicyPatch,
    PermissionPresetResult,
    PermissionTaskPreset,
    PermissionTaskPresetId
} from '../../../../types/server/PermissionTypes';

import {getPermissionPairs} from './catalogue';
import {assertPermissionPairs, samePermissionPair, samePermissionPolicyTarget} from '../evaluation/resolution';
import {PERMISSION_AUDIENCES, PERMISSION_RESPONSIBILITIES, PERMISSION_LOCAL_VALUES} from './values';
import {isEntityType} from '../../../../common/lib/entityIdentity';
import {sameUuid} from '../../../../common/lib/uuid';

const basicReading: readonly PermissionCapabilityId[] = ['resource.read', 'description.read'];
const draftPairValidationOptions: PermissionPairValidationOptions = {
    invalid: 'The permission cell does not apply to this resource.',
    repeated: 'The permission selection contains a repeated cell.',
    missingPairError: TypeError,
};

/**
 * Validate one selected local policy draft before an in-memory transformation.
 * Require a known root type, optional nonempty resource key and a supported audience/personal/group
 * target, then reject duplicate/inapplicable pairs and invalid local values. Existing unusual
 * valid Allow/Deny/Inherit combinations remain intact. Errors do not mutate the draft, read an
 * actor or establish permission to save its selected resource/subject.
 */
function assertDraft(draft: PermissionPolicyDraft): void {

    // An empty draft still belongs to a finite root and exactly one selected local policy.
    // Check these before cell iteration so absence cannot hide unsupported scope.
    if (!isEntityType(draft.resourceType)) throw new RangeError('The permission resource type is invalid.');
    if (draft.resourceId !== undefined && (typeof draft.resourceId !== 'string' || !draft.resourceId.length)) {
        throw new RangeError('The selected permission resource identity is invalid.');
    }
    const target = draft.target;
    if (target.kind === 'audience') {
        if (!PERMISSION_AUDIENCES.includes(target.audience)) throw new RangeError('The permission audience is invalid.');
    } else if (target.kind === 'personal') {
        if (typeof target.profileId !== 'string' || !target.profileId.length) {
            throw new RangeError('The selected personal permission identity is invalid.');
        }
    } else if (target.kind === 'group') {
        if (typeof target.groupId !== 'string' || !target.groupId.length) {
            throw new RangeError('The selected permission group identity is invalid.');
        }
    } else {
        throw new RangeError('The selected local permission policy is invalid.');
    }

    // Valid unusual Allow/Deny/Inherit combinations remain intact. Only duplicate,
    // inapplicable or malformed scalar cells are rejected by this pure draft guard.
    assertPermissionPairs(draft.resourceType, draft.cells, draftPairValidationOptions);
    if (draft.cells.some(cell => !PERMISSION_LOCAL_VALUES.includes(cell.value))) {
        throw new RangeError('The local permission value is invalid.');
    }
}

/**
 * Return the complete finite Use-only task recipe for a supported host and preset ID.
 * Event consumes the shared reading, self-contribution and assignment coordination recipes.
 * Activity additionally reads shared text. Unsupported hosts or tasks throw RangeError.
 */
export function getPermissionTaskPreset(resourceType: PermissionResourceType,
    id: PermissionTaskPresetId): PermissionTaskPreset {
    if (resourceType !== 'packing' && resourceType !== 'drivers' && resourceType !== 'activity' && resourceType !== 'event') {
        throw new RangeError('Manual permission task presets are not defined for this resource.');
    }

    // Every task includes the same finite reading basis. Activity additionally reads shared text.
    const capabilities = [...basicReading];
    if (resourceType === 'activity') capabilities.push('activity.sharedText.read');
    switch (id) {
        case 'basic-reading': break;
        case 'self-contribution':
            capabilities.push(resourceType === 'activity' ? 'activity.assignments.own.manage' : 'self.contribute');
            break;
        case 'own-item-authoring':
            if (resourceType === 'event') throw new RangeError('Event has no own-item authoring preset.');
            capabilities.push('items.add', 'items.own.manage');
            break;
        case 'assignment-coordination':
            capabilities.push('participants.read', 'assignments.others.manage');
            break;
        default: throw new RangeError('The permission task preset is invalid.');
    }
    return {id, capabilities};
}

/**
 * Prepare one complete fixed task for a validated draft, task ID and explicit editable-pair set.
 * Validate draft/pair applicability, then report blocked with every unavailable requested Use
 * cell if any part is missing. Otherwise return a ready Allow patch for the exact selected policy.
 * Other responsibilities and locked cells remain untouched; this pure preview supplies neither
 * current actor authority nor persistence, which the eventual Save must establish separately.
 */
export function preparePermissionTaskPreset(draft: PermissionPolicyDraft, id: PermissionTaskPresetId,
    editable: readonly PermissionPair[]): PermissionPresetResult {

    // Admit every supplied selection before checking whether the actor's declared editable set covers the task.
    assertDraft(draft);
    assertPermissionPairs(draft.resourceType, editable, draftPairValidationOptions);
    const preset = getPermissionTaskPreset(draft.resourceType, id);
    const requested: PermissionPair[] = preset.capabilities.map(capability => ({capability, responsibility: 'use'}));
    assertPermissionPairs(draft.resourceType, requested, draftPairValidationOptions);

    // A fixed task remains understandable even for a partial manager: expose every unavailable
    // declared cell and return no partial patch which could silently redefine the task.
    const blocked = requested.filter(pair => !editable.some(allowed => samePermissionPair(allowed, pair)));
    if (blocked.length) return {status: 'blocked', blocked};
    const changes: PermissionCell[] = requested.map(pair => ({...pair, value: 'allow'}));
    return {status: 'ready', patch: {resourceType: draft.resourceType, resourceId: draft.resourceId,
        target: {...draft.target}, changes}};
}

/**
 * Prepare a local value across one responsibility's explicitly editable applicable pairs.
 * The supplied draft/editable set and responsibility/value are validated before enumeration.
 * Return an exact-scope patch plus excluded pairs; hidden/collapsed view state cannot change
 * the catalogue-based scope. No other responsibility changes, and a later Save must recheck
 * current authority rather than trusting this in-memory preview.
 */
export function preparePermissionBulkChange(draft: PermissionPolicyDraft, responsibility: PermissionResponsibility,
    value: PermissionLocalValue, editable: readonly PermissionPair[]): PermissionBulkResult {
    assertDraft(draft);
    assertPermissionPairs(draft.resourceType, editable, draftPairValidationOptions);
    if (!PERMISSION_RESPONSIBILITIES.includes(responsibility) || !PERMISSION_LOCAL_VALUES.includes(value)) {
        throw new RangeError('The bulk permission value or responsibility is invalid.');
    }
    const changes: PermissionCell[] = [];
    const excluded: PermissionPair[] = [];

    // Enumerate the complete applicable responsibility independently from what a view currently
    // renders. Only explicitly editable cells become changes; all others retain their values.
    for (const pair of getPermissionPairs(draft.resourceType)) {
        if (pair.responsibility !== responsibility) continue;
        if (editable.some(allowed => samePermissionPair(allowed, pair))) changes.push({...pair, value});
        else excluded.push(pair);
    }
    return {patch: {resourceType: draft.resourceType, resourceId: draft.resourceId,
        target: {...draft.target}, changes}, excluded};
}

/**
 * Apply a prepared patch to its exact selected draft without replacing unsubmitted cells.
 * Validate draft/pairs/values and require matching resource type, UUID-equivalent resource key
 * and policy target, otherwise throw RangeError. Existing cells keep their positions; new explicit
 * cells append and Inherit remains in the editor. Return a fresh draft/target/cell collection
 * without mutating inputs, resolving an ORM identity or authorizing/persisting the change.
 */
export function applyPermissionPolicyPatch(draft: PermissionPolicyDraft, patch: PermissionPolicyPatch): PermissionPolicyDraft {

    // A valid tuple still cannot cross the selected resource/subject boundary or introduce an invalid local value.
    assertDraft(draft);
    assertPermissionPairs(draft.resourceType, patch.changes, draftPairValidationOptions);
    if (draft.resourceType !== patch.resourceType || (draft.resourceId !== patch.resourceId && !sameUuid(draft.resourceId, patch.resourceId))
        || !samePermissionPolicyTarget(draft.target, patch.target)) {
        throw new RangeError('The permission patch belongs to another selected policy.');
    }
    if (patch.changes.some(cell => !PERMISSION_LOCAL_VALUES.includes(cell.value))) {
        throw new RangeError('The local permission value is invalid.');
    }

    // Replace only submitted tuples in their existing positions. New explicit cells append;
    // Inherit is retained in the editor rather than causing a header or unrelated cell reset.
    const cells: PermissionCell[] = [];
    for (const cell of draft.cells) {
        const replacement = patch.changes.find(change => samePermissionPair(change, cell));
        cells.push({...(replacement ?? cell)});
    }
    for (const change of patch.changes) {
        if (!draft.cells.some(cell => samePermissionPair(cell, change))) cells.push({...change});
    }
    return {resourceType: draft.resourceType, resourceId: draft.resourceId, target: {...draft.target}, cells};
}
