/**
 * Presents normalized Access values and comparison baselines over the shared fresh Access snapshot.
 * The current actor must qualify before local policy values or named subjects are loaded. Group
 * membership has its own stricter qualification, and comparison tokens are evidence for later Save
 * rather than current write authority. This prepared presentation does not switch active routes.
 */

import type {EntityManager} from 'typeorm';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {NormalizedPermissionAccessEditorContract, NormalizedPermissionGroupEditorContract} from '../../../../types/shared/ApiSchemas';
import type {PermissionAccessReadContext, PermissionGroupEditBaseline, PermissionPolicyEditBaseline, PermissionPolicyTarget,
    PermissionResourceReference, PermissionResourceType, PermissionStoredPair, SessionLike} from '../../../../types/server/PermissionTypes';

import {isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {permissionPairKey} from '../../../../common/lib/permissionIdentifiers';
import {APIError} from '../../lib/errors';
import {getEventPermissionOperationPairs, getPermissionCapability, getPermissionPairs} from '../catalogue/catalogue';
import {PERMISSION_AUDIENCES} from '../catalogue/values';
import {samePermissionPolicyTarget} from '../evaluation/resolution';
import {capturePolicyTarget, permissionCellsAllowed, permissionGroupComparison, permissionPolicyComparison,
    positiveMaintenanceBasis, qualifiesPermissionMaintenance} from '../management/administration';
import {readCurrentPermissionDecisions} from '../management/policies';
import {readPermissionInspectionIdentities, presentPermissionAccessResults, withPermissionAccessRead} from './inspection';

const eventEditorKeys = new Set(getEventPermissionOperationPairs().map(pair => permissionPairKey(pair.capability, pair.responsibility)));

/** The Event editor presents its adopted operations while full stored cells still bind comparisons. */
function visibleEditorPairs<Pair extends PermissionStoredPair>(type: PermissionResourceType, values: readonly Pair[]): Pair[] {
    return type === 'event' ? values.filter(pair => eventEditorKeys.has(permissionPairKey(pair.capability, pair.responsibility))) : [...values];
}

/**
 * Read selected local editable values and responsibility comparisons through current administration admission.
 * Capture the target before waiting and read it with the rest of the admitted Access snapshot.
 * Inspection authority is required; a missing personal/audience header yields exists=false and empty cells,
 * while a missing Group is 404. Return active local values without inventing inherited edit values or authority.
 */
export function readPermissionPolicyEdit(resource: PermissionResourceReference, target: PermissionPolicyTarget,
    session: SessionLike | ApiSessionAdmissionEvidence): Promise<PermissionPolicyEditBaseline> {
    const captured = capturePolicyTarget(target);

    /**
     * Project one captured policy baseline after current inspection authority has been established.
     * Use the held snapshot to find the exact namespace/target, distinguish absent headers from absent
     * Groups, and return active cells plus comparisons over complete retained canonical decisions. The
     * manager is already held by the admission owner; this projection performs no separate read or write.
     */
    async function readBaseline(_manager: EntityManager, context: PermissionAccessReadContext): Promise<PermissionPolicyEditBaseline> {
        return policyEditBaseline(context, captured);
    }
    return withPermissionAccessRead(resource, session, readBaseline);
}

/** Project one local baseline from already admitted complete context, preserving empty/missing headers and responsibility comparisons. */
function policyEditBaseline(context: PermissionAccessReadContext, target: PermissionPolicyTarget): PermissionPolicyEditBaseline {
    const selected = target.kind === 'group' ? context.access.groups.find(group => sameUuid(group.id, target.groupId))
        : [...context.access.personal, ...context.access.audiences].find(policy => samePermissionPolicyTarget(policy.target, target));
    if (target.kind === 'group' && !selected) throw new APIError('Group not found', {}, 404);
    const decisions = selected?.decisions ?? [];

    // Active local values remain distinct from effective authority; retained cells stay in the comparison owner.
    return {target: {...target}, exists: !!selected, cells: readCurrentPermissionDecisions(context.resource.resourceType, decisions),
        editToken: permissionPolicyComparison(context.resource, context.session, target, decisions, !!selected)};
}

/** Prepare common normalized Access presentation on one current Session/Profile/root read snapshot.
 * AD inspection reveals local policies and independently qualified source labels. Per-cell controls
 * use the same current Use/delegation rule as Save; presentations and tokens never supply write authority. */
export function readPermissionAccessEditor(resource: PermissionResourceReference,
    session: SessionLike | ApiSessionAdmissionEvidence): Promise<NormalizedPermissionAccessEditorContract> {
    return withPermissionAccessRead(resource, session, async (manager, context) => {
        const profileIds = context.access.personal.map(policy => {
            if (policy.target.kind !== 'personal') throw new APIError('Permission source incomplete', {}, 503);
            return policy.target.profileId;
        });
        const names = await readPermissionInspectionIdentities(manager, profileIds);

        // Catalogue labels and editability are server presentation. Capability keys remain symbolic wire strings.
        const type = context.resource.resourceType;
        const editorPairs = type === 'event' ? getEventPermissionOperationPairs() : getPermissionPairs(type);
        const pairs = editorPairs.map(pair => ({...pair,
            label: getPermissionCapability(pair.capability).label,
            help: getPermissionCapability(pair.capability).help,
            editable: permissionCellsAllowed(context.authority, [pair])}));
        const policies: NormalizedPermissionAccessEditorContract['policies'] = [];
        const append = (target: PermissionPolicyTarget, name: string | null, memberCount: number | null) => {
            const baseline = policyEditBaseline(context, target);
            policies.push({baseline: {...baseline, cells: visibleEditorPairs(type, baseline.cells)}, name, memberCount});
        };

        // Missing audience rows display Inherit without creating a stored header. Existing personal identities remain exact.
        for (const audience of PERMISSION_AUDIENCES) append({kind: 'audience', audience}, null, null);
        for (const profileId of profileIds) append({kind: 'personal', profileId}, names.get(uuidKey(profileId))!.name, null);
        for (const group of context.access.groups) {
            append({kind: 'group', groupId: group.id}, group.name, new Set(group.memberProfileIds.map(uuidKey)).size);
        }
        return {resource: {...context.resource}, pairs, policies,
            maintenance: {personalEntries: positiveMaintenanceBasis(context.authority),
                createGroup: qualifiesPermissionMaintenance(context.authority, [])},
            effective: visibleEditorPairs(type, presentPermissionAccessResults(context))};
    });
}

/**
 * Read a complete Group maintenance baseline only after current carried-policy qualification.
 * Validate/capture groupId before waiting, admit the actor/resource on the fresh snapshot, then
 * require inspection and Use/delegation for all active carried decisions. Return detached member and
 * historical decision arrays with a whole-Group token; a count-only policy inspection cannot authorize this roster.
 */
export function readPermissionGroupEdit(resource: PermissionResourceReference, groupId: string,
    session: SessionLike | ApiSessionAdmissionEvidence): Promise<PermissionGroupEditBaseline> {
    if (!isUuidIdentity(groupId)) throw new TypeError('Group UUID is required');
    const selectedId = uuidKey(groupId);

    /**
     * Disclose one actual Group's complete direct roster only after maintenance qualification.
     * Resolve the captured Group ID in the local access facts, reject missing Groups, and require
     * both inspection and current active carried-decision authority. Return detached roster/retained cells
     * with the Group token; no upstream Group provenance or member lookup outside this snapshot is introduced.
     */
    async function readBaseline(_manager: EntityManager, context: PermissionAccessReadContext): Promise<PermissionGroupEditBaseline> {
        return groupEditBaseline(context, selectedId);
    }
    return withPermissionAccessRead(resource, session, readBaseline);
}

/** Share the actual carried-policy qualification and whole-Group baseline between private and browser consumers. */
function groupEditBaseline(context: PermissionAccessReadContext, groupId: string): PermissionGroupEditBaseline {
    const group = context.access.groups.find(candidate => sameUuid(candidate.id, groupId));
    if (!group) throw new APIError('Group not found', {}, 404);
    if (!qualifiesPermissionMaintenance(context.authority, readCurrentPermissionDecisions(context.resource.resourceType, group.decisions))) {
        throw new APIError('Group maintenance not allowed', {}, 403);
    }
    return {...group, memberProfileIds: [...group.memberProfileIds], decisions: group.decisions.map(cell => ({...cell})),
        editToken: permissionGroupComparison(context.resource, context.session, group)};
}

/** Read only this qualified Group's direct names on the same held manager; a count-only inventory is never an empty roster. */
export function readPermissionGroupEditor(resource: PermissionResourceReference, groupId: string,
    session: SessionLike | ApiSessionAdmissionEvidence): Promise<NormalizedPermissionGroupEditorContract> {
    if (!isUuidIdentity(groupId)) throw new TypeError('Group UUID is required');
    const selected = uuidKey(groupId);
    return withPermissionAccessRead(resource, session, async (manager, context) => {
        const baseline = groupEditBaseline(context, selected);
        const members = await readPermissionInspectionIdentities(manager, baseline.memberProfileIds);
        return {groupId: baseline.id, name: baseline.name, members: [...members.values()],
            cells: visibleEditorPairs(context.resource.resourceType, readCurrentPermissionDecisions(context.resource.resourceType, baseline.decisions)),
            editToken: baseline.editToken,
            policyEditToken: permissionPolicyComparison(context.resource, context.session, {kind: 'group', groupId: baseline.id}, baseline.decisions, true)};
    });
}

