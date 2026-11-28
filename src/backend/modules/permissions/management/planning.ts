/**
 * Qualifies one local Save against its held pre-change authority and prepares its exact final writes.
 * The same immutable effects feed consequence assessment and persistence. Canonical merging and
 * compilation happen once per actual changed/new policy; untouched raw frames retain their identity.
 */
import type {
    PermissionAdministrationContext, PermissionCell, PermissionHistoricalDecision,
    PermissionPolicyMutation, PermissionPolicyTarget, PermissionGroupMutation, PermissionCellParent,
    PreparedPolicyRecord, PermissionStoredGroup,
} from '../../../../types/server/PermissionTypes';
import type {
    PermissionLocalSaveDraft, PermissionPreparedLocalSave, PermissionPreparedPolicyEffect,
    PermissionPreparedGroupEffect,
} from '../../../../types/server/PermissionReviewTypes';
import {APIError} from '../../lib/errors';
import {sameUuid} from '../../../../common/lib/uuid';
import {requireFieldComparison} from '../../api/transport';
import {getPermissionPairs} from '../catalogue/catalogue';
import {compilePermissionPolicy} from '../evaluation/compilation';
import {samePermissionPair, samePermissionPolicyTarget} from '../evaluation/resolution';
import {mergePermissionPolicy, readCurrentPermissionDecisions} from './policies';
import {
    permissionGroupComparison, permissionGroupResponsibilityField, permissionPolicyComparison, positiveMaintenanceBasis,
    qualifiesPermissionInspection, qualifiesPermissionMaintenance, requirePermissionCellAuthority,
} from './administration';

/** Select actual sparse effects without treating omitted cells as submitted Inherit. */
function changedCells(current: readonly PermissionHistoricalDecision[], changes: readonly PermissionCell[]): readonly PermissionCell[] {
    return changes.filter(change => (current.find(cell => samePermissionPair(cell, change))?.value ?? 'inherit') !== change.value);
}

/** Freeze detached final vectors/cells before assessment may yield, without freezing a DBAL source object. */
function freezePrepared(value: PreparedPolicyRecord): PreparedPolicyRecord {
    return Object.freeze({canonical: Object.freeze({version: 1 as const,
        cells: Object.freeze(value.canonical.cells.map(cell => Object.freeze({...cell})))}),
    compiled: Object.freeze({layout: value.compiled.layout,
        allow: Object.freeze([...value.compiled.allow]), deny: Object.freeze([...value.compiled.deny])})});
}

/** Keep the private current Group baseline independent of the administration callback's containers. */
function freezeGroup(value: PermissionStoredGroup): PermissionStoredGroup {
    return Object.freeze({...value, memberProfileIds: Object.freeze([...value.memberProfileIds]),
        decisions: Object.freeze(value.decisions.map(cell => Object.freeze({...cell})))});
}

/** Detach targets/parent handles and final prepared values before a shared-plan continuation can await. */
function freezePolicy(effect: PermissionPreparedPolicyEffect): PermissionPreparedPolicyEffect {
    return effect.operation === 'remove' ? Object.freeze({...effect, target: Object.freeze({...effect.target})})
        : Object.freeze({...effect, target: Object.freeze({...effect.target}),
            parent: effect.parent ? Object.freeze({...effect.parent}) : null, prepared: freezePrepared(effect.prepared)});
}

/** Compile exact admitted sparse effects once for the shared assessment and write continuation. */
export function preparePermissionPolicyStore(context: Pick<PermissionAdministrationContext, 'resource' | 'session'>, target: PermissionPolicyTarget,
    current: readonly PermissionHistoricalDecision[], changes: readonly PermissionCell[], parent: PermissionCellParent | null): PermissionPreparedPolicyEffect {
    const type = context.resource.resourceType;
    const final = mergePermissionPolicy(type, {version: 1, cells: current}, changes);
    return {operation: 'store', target, parent, prepared: compilePermissionPolicy(type, final.cells),
        ...(!parent && target.kind === 'personal' ? {createdBy: context.session.auth?.user?.id} : {})};
}

/** Prepare the selected header/cells after its exact current-value and delegation checks. */
function planPolicy(context: PermissionAdministrationContext, mutation: PermissionPolicyMutation): PermissionPreparedPolicyEffect | null {
    const {resource, session, access, authority} = context;
    const target = mutation.target;
    if (mutation.entry && target.kind !== 'personal') throw new TypeError('Only personal entries support Add/Remove');
    const selected = target.kind === 'group' ? access.groups.find(group => sameUuid(group.id, target.groupId))
        : [...access.personal, ...access.audiences].find(policy => samePermissionPolicyTarget(policy.target, target));
    if (!selected && (target.kind === 'group' || target.kind === 'personal' && mutation.entry !== 'add')) {
        throw new APIError('Permission entry not found', {}, 404);
    }
    const current = selected?.decisions ?? [];
    const fields = mutation.entry === 'remove' ? [...new Set(getPermissionPairs(resource.resourceType).map(pair => pair.responsibility))]
        : [...new Set(mutation.changes.map(cell => cell.responsibility))];
    requireFieldComparison(mutation.editToken, permissionPolicyComparison(resource, session, target, current, !!selected), ['exists', ...fields]);
    if (mutation.entry && !positiveMaintenanceBasis(authority)) throw new APIError('Personal entry change not allowed', {}, 403);
    if (mutation.entry === 'remove') {
        if (target.kind !== 'personal') throw new TypeError('Only personal entries support Remove');
        if (mutation.changes.length) throw new TypeError('Remove cannot also edit the entry');
        requirePermissionCellAuthority(authority, readCurrentPermissionDecisions(resource.resourceType, current));
        return {operation: 'remove', target};
    }
    const changed = changedCells(current, mutation.changes);
    requirePermissionCellAuthority(authority, changed);
    if (selected && !changed.length || !selected && target.kind !== 'personal' && !changed.length) return null;
    const parent = selected ? target.kind === 'group' ? {kind: 'group' as const, id: target.groupId}
        : {kind: target.kind, id: (selected as typeof access.personal[number]).id} : null;
    return preparePermissionPolicyStore(context, target, current, mutation.changes, parent);
}

/** Prepare Group identity/roster/policy as a single qualified effect, retaining absent fields. */
function planGroup(context: PermissionAdministrationContext, mutation: PermissionGroupMutation): PermissionPreparedGroupEffect {
    const {resource, session, authority, access} = context;
    if (mutation.operation === 'create') {
        if (!mutation.groupId) throw new TypeError('A server-issued prospective Group identity is required');
        const final = mergePermissionPolicy(resource.resourceType, {version: 1, cells: []}, mutation.changes);
        if (!qualifiesPermissionMaintenance(authority, readCurrentPermissionDecisions(resource.resourceType, final.cells))) {
            throw new APIError('Group maintenance not allowed', {}, 403);
        }
        return {operation: 'create', group: {id: mutation.groupId, name: mutation.name,
            memberProfileIds: mutation.members, decisions: final.cells}, prepared: compilePermissionPolicy(resource.resourceType, final.cells)};
    }
    const group = access.groups.find(candidate => sameUuid(candidate.id, mutation.groupId));
    if (!group) throw new APIError('Group not found', {}, 404);
    const maintenance = mutation.operation === 'delete' || mutation.name !== undefined || mutation.members !== undefined;
    const final = maintenance ? mergePermissionPolicy(resource.resourceType, {version: 1, cells: group.decisions}, mutation.changes ?? []) : null;
    if (maintenance) {
        const carried = [...readCurrentPermissionDecisions(resource.resourceType, group.decisions),
            ...readCurrentPermissionDecisions(resource.resourceType, final!.cells)];
        if (!qualifiesPermissionMaintenance(authority, carried)) throw new APIError('Group maintenance not allowed', {}, 403);

        // Deletion acts on the whole Group. An update compares only submitted metadata and complete touched policy blocks.
        const fields = mutation.operation === 'delete' ? ['groupId', 'name', 'members', 'policy']
            : ['groupId', ...(mutation.name !== undefined ? ['name'] : []), ...(mutation.members !== undefined ? ['members'] : []),
                ...new Set(mutation.changes?.map(cell => permissionGroupResponsibilityField(cell.responsibility)))];
        requireFieldComparison(mutation.editToken, permissionGroupComparison(resource, session, group), fields);
    }
    if (mutation.operation === 'delete') {
        if (mutation.name !== undefined || mutation.members !== undefined || mutation.changes?.length) throw new TypeError('Delete cannot also update a group');
        return {operation: 'delete', group};
    }
    let policy: PermissionPreparedPolicyEffect | null = null;
    if (mutation.changes?.length) {
        if (maintenance) {

            // Qualification used the current and proposed complete policies; compile only actual sparse changes.
            const changed = changedCells(group.decisions, mutation.changes);
            requirePermissionCellAuthority(authority, changed);
            if (changed.length) policy = {operation: 'store', target: {kind: 'group', groupId: group.id},
                parent: {kind: 'group', id: group.id}, prepared: compilePermissionPolicy(resource.resourceType, final!.cells)};
        } else policy = planPolicy(context, {target: {kind: 'group', groupId: group.id}, changes: mutation.changes, editToken: mutation.editToken});
    }
    return {operation: 'update', group,
        ...(mutation.name !== undefined && mutation.name !== group.name ? {name: mutation.name} : {}),
        ...(mutation.members !== undefined ? {members: mutation.members} : {}), ...(policy ? {policy} : {})};
}

/** Qualify every submitted local effect before persistence; proposed grants cannot authorize other effects. */
export function preparePermissionLocalSave(context: PermissionAdministrationContext, draft: PermissionLocalSaveDraft): PermissionPreparedLocalSave {
    if ((draft.policies.length || draft.groups.length) && !qualifiesPermissionInspection(context.authority)) {
        throw new APIError('Permission administration not allowed', {}, 403);
    }
    return Object.freeze({resource: Object.freeze({...context.resource}),
        policies: Object.freeze(draft.policies.flatMap(mutation => {
            const effect = planPolicy(context, mutation); return effect ? [freezePolicy(effect)] : [];
        })),
        groups: Object.freeze(draft.groups.map(mutation => {
            const effect = planGroup(context, mutation);
            const group = freezeGroup(effect.group);
            if (effect.operation === 'delete') return Object.freeze({...effect, group});
            if (effect.operation === 'create') return Object.freeze({...effect, group, prepared: freezePrepared(effect.prepared)});
            return Object.freeze({...effect, group,
                ...(effect.members ? {members: Object.freeze([...effect.members])} : {}),
                ...(effect.policy ? {policy: freezePolicy(effect.policy)} : {})});
        }))});
}
