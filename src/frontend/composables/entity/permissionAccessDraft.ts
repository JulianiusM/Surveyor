/** Adapts exact normalized Access cells to the existing metadata draft/review engine.
 * The server supplies catalogue, editability and comparisons; this owner only keeps component-local scalar
 * edits, preserves removed dirty entries and builds sparse cell-only Save input without calculating grants. */
import type {
    NormalizedPermissionAccessEditorContract, NormalizedPermissionCellSaveContract,
    NormalizedPermissionPolicyEntryContract, NormalizedPermissionPolicyTargetContract,
    NormalizedPermissionPolicyBaselineContract, NormalizedPermissionGroupEditorContract,
    NormalizedPermissionAccessSaveContract, NormalizedPermissionAccessSaveResultContract,
} from '../../../types/shared/ApiSchemas';
import type {
    PermissionAccessDraftSnapshot, PermissionAccessPolicyDraftState, PermissionAccessSubmittedValues,
    PermissionAccessGroupDraftState, PermissionAccessMaintenanceSubmitted,
    PermissionAccessEntryIntent, PermissionAccessGroupValues,
} from '../../../types/browser/FrontendPermissionTypes';

import {sameUuid, uuidKey} from '../../../common/lib/uuid';
import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';
import {MetadataDraft} from './metadataDraft';

/** Key one selected policy without merging audience, Profile and Group namespaces or UUID case aliases. */
export function permissionAccessTargetKey(target: NormalizedPermissionPolicyTargetContract): string {
    if (target.kind === 'audience') return JSON.stringify([target.kind, target.audience]);
    return JSON.stringify([target.kind, uuidKey(target.kind === 'personal' ? target.profileId : target.groupId)]);
}

/** Copy the known wire containers rather than retain a mutable caller projection or Vue readonly proxy. */
function copySnapshot(snapshot: NormalizedPermissionAccessEditorContract): NormalizedPermissionAccessEditorContract {
    return {...snapshot, resource: {...snapshot.resource}, pairs: snapshot.pairs.map(pair => ({...pair})),
        ...(snapshot.maintenance ? {maintenance: {...snapshot.maintenance}} : {}),
        policies: snapshot.policies.map(entry => ({...entry, baseline: {...entry.baseline,
            target: {...entry.baseline.target}, cells: entry.baseline.cells.map(cell => ({...cell}))}})),
        effective: snapshot.effective.map(pair => ({...pair,
            ...(pair.attribution ? {attribution: {...pair.attribution,
                ...(pair.attribution.sources ? {sources: pair.attribution.sources.map(source => ({...source}))} : {})}} : {})}))};
}

/** Expand absent local cells as scalar Inherit while keeping independently admitted editability separate. */
function metadata(snapshot: NormalizedPermissionAccessEditorContract,
    entry: NormalizedPermissionPolicyEntryContract): PermissionAccessDraftSnapshot {
    const cells = new Map(entry.baseline.cells.map(cell => [permissionPairKey(cell.capability, cell.responsibility), cell.value]));
    return {values: Object.fromEntries(snapshot.pairs.map(pair => {
        const key = permissionPairKey(pair.capability, pair.responsibility);
        return [key, cells.get(key) ?? 'inherit'];
    })), editableFields: snapshot.pairs.filter(pair => pair.editable).map(pair => permissionPairKey(pair.capability, pair.responsibility))};
}

/** Retain all selected-policy drafts across reversible selection and explicit current-value review.
 * MetadataDraft remains the sole conflict/confirmation engine. This adapter neither submits requests nor
 * treats a new catalogue, removed header or command acknowledgement as renewed server authority. */
export class PermissionAccessDrafts {
    snapshot: NormalizedPermissionAccessEditorContract;
    readonly rows: Record<string, PermissionAccessPolicyDraftState> = {};
    readonly entries: Record<string, PermissionAccessEntryIntent> = {};
    readonly groups: Record<string, PermissionAccessGroupDraftState> = {};
    private nextGroup = 0;

    constructor(snapshot: NormalizedPermissionAccessEditorContract) {
        this.snapshot = copySnapshot(snapshot);
        this.receive(snapshot);
    }

    /** Reconcile the complete same-resource inventory, keeping submitted uncertain removals until deliberate release. */
    receive(snapshot: NormalizedPermissionAccessEditorContract,
        uncertainEntries?: PermissionAccessMaintenanceSubmitted['entries']): boolean {
        if (snapshot.resource.resourceType !== this.snapshot.resource.resourceType
            || !sameUuid(snapshot.resource.resourceId, this.snapshot.resource.resourceId)) return false;
        const captured = copySnapshot(snapshot);
        const present = new Set<string>();
        for (const entry of captured.policies) {
            const key = permissionAccessTargetKey(entry.baseline.target);
            present.add(key);
            const current = this.rows[key];
            if (current) {
                current.present = true;
                current.entry = entry;
                current.draft.receiveIndependent(metadata(captured, entry), entry.baseline.editToken);
            } else {
                this.rows[key] = {entry, present: true, draft: new MetadataDraft(metadata(captured, entry), entry.baseline.editToken)};
            }
        }

        // A removed dirty header stays reviewable; saving it never implicitly regrants or creates that header.
        for (const [key, row] of Object.entries(this.rows)) {
            if (present.has(key)) continue;
            if (this.entries[key] === 'add' && !row.draft.awaitingAuthority) continue;

            // Absence fulfills a staged whole-header removal, including any superseded edits to its own cells.
            // An uncertain or confirmed submission still owns its settlement.
            if (this.entries[key] === 'remove') {
                if (uncertainEntries?.[key] === 'remove' || row.draft.awaitingAuthority) {
                    row.present = false;
                } else {
                    delete this.entries[key];
                    delete this.rows[key];
                }
                continue;
            }

            if (!row.draft.dirty && !row.draft.awaitingAuthority) delete this.rows[key];
            else row.present = false;
        }
        for (const group of Object.values(this.groups)) if (group.policy && !group.policy.awaitingAuthority) {
            group.policy.receiveIndependent({values: Object.fromEntries(captured.pairs.map(pair =>
                [permissionPairKey(pair.capability, pair.responsibility), 'inherit' as const])),
            editableFields: captured.pairs.filter(pair => pair.editable).map(pair => permissionPairKey(pair.capability, pair.responsibility))}, undefined);
        }
        for (const [key, group] of Object.entries(this.groups)) {
            if (group.baseline && !present.has(key)) this.withdrawGroup(group.baseline.groupId);
        }
        this.snapshot = captured;
        return true;
    }

    /** Build only actual changed scalar tuples under each reviewed token; no omitted field becomes Inherit. */
    submission(): NormalizedPermissionCellSaveContract {
        const policies: NormalizedPermissionCellSaveContract['policies'] = [];
        for (const row of Object.values(this.rows)) {
            if (!row.draft.dirty) continue;
            if (!row.present || row.draft.overlappingChanges || row.draft.awaitingAuthority) throw new Error('Permission draft needs current review');
            const patch = row.draft.patch;
            const changes = this.snapshot.pairs.flatMap(pair => {
                const value = patch[permissionPairKey(pair.capability, pair.responsibility)];
                return value === undefined ? [] : [{capability: pair.capability, responsibility: pair.responsibility, value}];
            });
            policies.push({target: {...row.entry.baseline.target}, changes, editToken: row.draft.etag});
        }
        return {policies};
    }

    /** Capture submitted local values before an asynchronous command can observe background reads or later edits. */
    capture(): PermissionAccessSubmittedValues {
        return Object.fromEntries(Object.entries(this.rows).filter(([, row]) => row.draft.dirty)
            .map(([key, row]) => [key, {...row.draft.values}]));
    }

    /** Confirm saved presentation without moving a comparison token; a subsequent actual read renews authority. */
    confirm(submitted: PermissionAccessSubmittedValues): void {
        for (const [key, values] of Object.entries(submitted)) {
            const row = this.rows[key];
            if (row) row.draft.confirm({...row.draft.baseline, values: {...values}});
        }
    }

    /** Requalify a selected personal draft from its actual baseline; an absent policy still needs a reviewed Add. */
    selectPersonal(baseline: NormalizedPermissionPolicyBaselineContract, name: string): string {
        if (baseline.target.kind !== 'personal') throw new Error('A personal selection is required');
        const key = permissionAccessTargetKey(baseline.target);
        const entry = {baseline, name, memberCount: null};
        const current = this.rows[key];
        if (current) {
            current.draft.receiveIndependent(metadata(this.snapshot, entry), baseline.editToken);
            current.entry = entry;
            current.present = true;
        } else this.rows[key] = {entry, present: true, draft: new MetadataDraft(metadata(this.snapshot, entry), baseline.editToken)};
        if (!baseline.exists) this.entries[key] = 'add';
        else if (this.entries[key] === 'add') delete this.entries[key];
        return key;
    }

    /** Deliberate whole-header removal is distinct from clearing cells, including an empty or Deny-only header. */
    removePersonal(key: string): void {
        const row = this.rows[key];
        if (row?.entry.baseline.target.kind !== 'personal') return;
        if (this.entries[key] === 'add') {
            delete this.entries[key];
            delete this.rows[key];
        } else this.entries[key] = 'remove';
    }

    /** Receive only an actually qualified roster, keeping names as presentation and membership as a UUID set. */
    receiveGroup(baseline: NormalizedPermissionGroupEditorContract): string {
        const key = permissionAccessTargetKey({kind: 'group', groupId: baseline.groupId});
        const row = this.rows[key];
        if (!row) throw new Error('Group policy is absent from the current Access inventory');
        const entry = {...row.entry, baseline: {target: {kind: 'group' as const, groupId: baseline.groupId},
            exists: true, cells: baseline.cells.map(cell => ({...cell})), editToken: baseline.policyEditToken}};
        row.draft.receiveIndependent(metadata(this.snapshot, entry), baseline.policyEditToken);
        row.entry = entry;
        const values = {name: baseline.name, members: memberSet(baseline.members.map(member => member.id))};
        const snapshot = {values, editableFields: ['name', 'members'] as (keyof PermissionAccessGroupValues)[]};
        const current = this.groups[key];
        if (current) {
            current.qualified = true;
            current.baseline = {...baseline, members: baseline.members.map(member => ({...member})), cells: baseline.cells.map(cell => ({...cell}))};
            current.draft.receiveIndependent(snapshot, baseline.editToken);
            current.members = mergeMemberNames(current.members, baseline.members);
        } else this.groups[key] = {baseline, qualified: true, draft: new MetadataDraft(snapshot, baseline.editToken),
            members: baseline.members.map(member => ({...member})), remove: false};
        return key;
    }

    /** A new Group has no stored UUID or comparison token; both name/members and policy use the existing unborn draft. */
    createGroup(): string {
        const key = `new:${++this.nextGroup}`;
        const values = Object.fromEntries(this.snapshot.pairs.map(pair => [permissionPairKey(pair.capability, pair.responsibility), 'inherit' as const]));
        this.groups[key] = {baseline: null, qualified: true,
            draft: new MetadataDraft({values: {name: '', members: '[]'}, editableFields: ['name', 'members']}, undefined),
            policy: new MetadataDraft({values, editableFields: this.snapshot.pairs.filter(pair => pair.editable)
                .map(pair => permissionPairKey(pair.capability, pair.responsibility))}, undefined), members: [], remove: false};
        return key;
    }

    /** Membership is the complete reviewed UUID set; typing a name never supplies a selected identity. */
    setMember(key: string, member: NormalizedPermissionGroupEditorContract['members'][number], include: boolean): void {
        const group = this.groups[key];
        if (!group) return;
        const ids = new Set<string>(JSON.parse(group.draft.values.members));
        if (include) ids.add(uuidKey(member.id));
        else ids.delete(uuidKey(member.id));
        group.draft.values.members = memberSet([...ids]);
        group.members = mergeMemberNames(group.members, [member]);
    }

    /** All deliberate header and Group intent participates in the same atomic sparse Save as the actual cell drafts. */
    maintenanceSubmission(): NormalizedPermissionAccessSaveContract {
        const cells = this.submission().policies;
        const policies: NormalizedPermissionAccessSaveContract['policies'] = cells
            .filter(policy => !this.entries[permissionAccessTargetKey(policy.target)]);
        for (const [key, entry] of Object.entries(this.entries)) {
            const row = this.rows[key];
            if (!row?.present || row.draft.overlappingChanges || row.draft.awaitingAuthority
                || row.entry.baseline.target.kind !== 'personal') throw new Error('Personal draft needs current review');
            policies.push({profileId: row.entry.baseline.target.profileId, entry, editToken: row.draft.etag,
                changes: entry === 'remove' ? [] : cells.find(policy => permissionAccessTargetKey(policy.target) === key)?.changes ?? []});
        }
        const groups: NormalizedPermissionAccessSaveContract['groups'] = [];
        for (const [key, group] of Object.entries(this.groups)) {
            if (!group.qualified && (group.draft.dirty || group.remove)) throw new Error('Group maintenance is unavailable');
            if (!group.baseline) {
                groups.push({operation: 'create', name: group.draft.values.name,
                    members: JSON.parse(group.draft.values.members), changes: this.snapshot.pairs.flatMap(pair => {
                        const value = group.policy!.values[permissionPairKey(pair.capability, pair.responsibility)];
                        return value === undefined || value === 'inherit' ? [] : [{capability: pair.capability, responsibility: pair.responsibility, value}];
                    })});
                continue;
            }
            if (!group.remove && !group.draft.dirty) continue;
            if (group.draft.awaitingAuthority || group.draft.overlappingChanges) throw new Error('Group draft needs current review');
            const index = policies.findIndex(policy => 'target' in policy && permissionAccessTargetKey(policy.target) === key);
            const policy = index < 0 ? undefined : policies.splice(index, 1)[0];
            if (group.remove) groups.push({operation: 'delete', groupId: group.baseline.groupId, editToken: group.draft.etag!});
            else groups.push({operation: 'update', groupId: group.baseline.groupId, editToken: group.draft.etag!,
                ...('name' in group.draft.patch ? {name: group.draft.values.name} : {}),
                ...('members' in group.draft.patch ? {members: JSON.parse(group.draft.values.members)} : {}),
                ...(policy ? {changes: policy.changes} : {})});
        }
        return {policies, groups};
    }

    /** Capture only submitted values before the command can yield; no response or background observer is a fresh baseline. */
    captureMaintenance(): PermissionAccessMaintenanceSubmitted {
        const policies = this.capture();
        for (const key of Object.keys(this.entries)) policies[key] = {...this.rows[key]!.draft.values};
        return {policies, entries: {...this.entries}, groups: Object.fromEntries(Object.entries(this.groups)
            .filter(([, group]) => !group.baseline || group.remove || group.draft.dirty)
            .map(([key, group]) => [key, {values: {...group.draft.values}, remove: group.remove, created: group.baseline === null,
                ...(group.policy ? {cells: {...group.policy.values}} : {})}]))};
    }

    /** Confirm actual presentation and withhold every old token until an actual postconfirmation reader supplies authority. */
    confirmMaintenance(submitted: PermissionAccessMaintenanceSubmitted): void {
        this.confirm(submitted.policies);
        for (const key of Object.keys(submitted.entries)) {
            const row = this.rows[key];
            if (row && !row.draft.awaitingAuthority) row.draft.confirm({...row.draft.baseline, values: {...submitted.policies[key]!}});
        }
        for (const [key, values] of Object.entries(submitted.groups)) {
            const group = this.groups[key];
            if (!group) continue;
            group.draft.confirm({...group.draft.baseline, values: {...values.values}});
            if (group.policy && values.cells) group.policy.confirm({...group.policy.baseline, values: {...values.cells}});
        }
    }

    /** Reconcile confirmed Add/Remove/create intents only against the actual later inventory and qualified Group reads. */
    completeMaintenanceRead(submitted: PermissionAccessMaintenanceSubmitted,
        result: NormalizedPermissionAccessSaveResultContract): void {
        const current = new Set(this.snapshot.policies.map(entry => permissionAccessTargetKey(entry.baseline.target)));
        const created = Object.entries(submitted.groups).filter(([, values]) => values.created);
        if (created.length !== result.createdGroupIds.length) throw new Error('Incomplete created Group response');
        for (const [key, entry] of Object.entries(submitted.entries)) {
            if (entry === 'remove' && !current.has(key)) delete this.rows[key];
            delete this.entries[key];
        }
        for (let index = 0; index < created.length; index++) {
            const [key] = created[index]!;
            if (current.has(permissionAccessTargetKey({kind: 'group', groupId: result.createdGroupIds[index]!}))) delete this.groups[key];
        }
        for (const [key, values] of Object.entries(submitted.groups)) {
            if (values.remove) delete this.groups[key];
        }
    }

    /** Withdraw roster authority after an actual forbidden read while preserving only still-unsaved local maintenance intent. */
    withdrawGroup(groupId: string): void {
        const key = permissionAccessTargetKey({kind: 'group', groupId});
        const group = this.groups[key];
        if (!group) return;
        if (group.draft.dirty || group.remove) group.qualified = false;
        else delete this.groups[key];
    }

    /** Deliberate unknown-outcome release never makes a submitted unborn Group repeatable or erases unrelated drafts. */
    releaseUncertain(submitted: PermissionAccessMaintenanceSubmitted): void {
        const current = new Set(this.snapshot.policies.map(entry => permissionAccessTargetKey(entry.baseline.target)));
        for (const [key, values] of Object.entries(submitted.groups)) if (values.created) delete this.groups[key];
        for (const [key, entry] of Object.entries(submitted.entries)) {
            if (this.entries[key] === entry) delete this.entries[key];
            if (!current.has(key)) delete this.rows[key];
        }
    }
}

/** UUID membership compares as a sorted logical set, independent of order, duplicates or case spelling. */
export function memberSet(ids: readonly string[]): string {
    return JSON.stringify([...new Set(ids.map(uuidKey))].sort());
}

/** Keep only already admitted names for current or locally selected members; no arbitrary text becomes a person. */
export function mergeMemberNames(current: NormalizedPermissionGroupEditorContract['members'],
    incoming: NormalizedPermissionGroupEditorContract['members']): NormalizedPermissionGroupEditorContract['members'] {
    const names = new Map(current.map(member => [uuidKey(member.id), {...member}]));
    for (const member of incoming) names.set(uuidKey(member.id), {...member});
    return [...names.values()];
}
