/** Transform selected permission drafts using finite task recipes and explicit editable cells; no preview grants authority. */

import type {
    PermissionCapabilityId, PermissionLocalValue, PermissionPair, PermissionPairValidationOptions,
    PermissionResponsibility, PermissionResourceType, PermissionBulkResult, PermissionCell, PermissionPolicyDraft,
    PermissionPolicyPatch, PermissionPresetResult, PermissionTaskPreset, PermissionTaskPresetId,
} from '../../../types/PermissionTypes';

import {getPermissionPairs} from './catalogue';
import {assertPermissionPairs, samePermissionPair, samePermissionPolicyTarget} from './resolution';
import {PERMISSION_AUDIENCES, PERMISSION_RESPONSIBILITIES, PERMISSION_LOCAL_VALUES} from './values';
import {isEntityType, sameUuid} from '../lib/util';

const basicReading: readonly PermissionCapabilityId[] = ['resource.read', 'description.read'];
const draftPairValidationOptions: PermissionPairValidationOptions = {
    invalid: 'The permission cell does not apply to this resource.',
    repeated: 'The permission selection contains a repeated cell.',
    missingPairError: TypeError,
};

/** Preserve valid unusual draft combinations; reject only malformed scalar or duplicate cells. */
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
 * Return the complete declared Use-only task for its supported module. Fixed contents are
 * never filtered down to an actor's editable subset, and Event receives no inferred preset.
 */
export function getPermissionTaskPreset(resourceType: PermissionResourceType,
    id: PermissionTaskPresetId): PermissionTaskPreset {
    if (resourceType !== 'packing' && resourceType !== 'drivers' && resourceType !== 'activity') {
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
 * Prepare an entire fixed preset for one selected local policy. A missing editable declared
 * Use cell blocks the complete transformation; locked cells and other responsibilities stay
 * untouched. This preview does not grant authority or save a policy.
 */
export function preparePermissionTaskPreset(draft: PermissionPolicyDraft, id: PermissionTaskPresetId,
    editable: readonly PermissionPair[]): PermissionPresetResult {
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
 * Prepare direct Allow/Deny/Inherit across exactly the selected responsibility's editable
 * applicable cells of one policy. Excluded cells are reported separately; collapse state is
 * absent from this contract and cannot change scope. A later Save rechecks current authority.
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
 * Apply one already prepared local patch to its exact selected draft without replacing
 * unsubmitted cells. This is an in-memory transformation, not a persistence or authority API;
 * the draft target is an opaque selection key, not an ORM identity lookup.
 */
export function applyPermissionPolicyPatch(draft: PermissionPolicyDraft, patch: PermissionPolicyPatch): PermissionPolicyDraft {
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
