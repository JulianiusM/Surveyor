/**
 * Keeps prepared new-resource audience and finite Event-inheritance input in the existing scalar MetadataDraft owner.
 * A new resource has no comparison token. Undefined starter values stay distinct from explicit Inherit; all displayed
 * settled values travel with creation while unresolved choices remain omitted. Later definitions never reset values.
 */

import type {NormalizedPermissionCreationContextContract, NormalizedPermissionCreationSettingsContract, NormalizedPermissionPairContract,
    PublicProfileReferenceContract} from '../../../types/shared/ApiSchemas';
import type {PermissionCreationAudienceDraft, PermissionCreationDraftSnapshot, PermissionCreationDraftValues,
    PermissionCreationPairSnapshot, PermissionCreationPairValues,
    PermissionCreationPersonalDraft, PermissionCreationGroupDraft} from '../../../types/browser/FrontendPermissionTypes';
import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';
import {MetadataDraft} from './metadataDraft';
import {permissionAccessTargetKey, memberSet, mergeMemberNames} from './permissionAccessDraft';
import {uuidKey} from '../../../common/lib/uuid';

/** Compare finite authored tuple sets independently of transport ordering or localized wording. */
function pairSet(pairs: readonly NormalizedPermissionPairContract[]): string {
    return pairs.map(pair => permissionPairKey(pair.capability, pair.responsibility)).sort().join('\n');
}

/** Copy the known generated context containers without retaining readonly query proxies or mutable caller arrays. */
function copyContext(context: NormalizedPermissionCreationContextContract): NormalizedPermissionCreationContextContract {
    return {...context, policies: context.policies.map(policy => ({target: {...policy.target}, cells: policy.cells.map(cell => ({...cell}))})),
        pairs: context.pairs.map(pair => ({...pair})), unresolved: context.unresolved.map(pair => ({...pair})),
        optionalPairs: context.optionalPairs.map(pair => ({...pair})), mandatoryPairs: context.mandatoryPairs.map(pair => ({...pair}))};
}

/** One initialized local draft is independent of later copy/default reads and contains no source resource policy. */
export class PermissionCreationDrafts {
    context: NormalizedPermissionCreationContextContract;
    readonly audiences: PermissionCreationAudienceDraft[];
    readonly optional: MetadataDraft<PermissionCreationPairValues, PermissionCreationPairSnapshot, undefined>;
    readonly personal: Record<string, PermissionCreationPersonalDraft> = {};
    readonly groups: Record<string, PermissionCreationGroupDraft> = {};
    private nextGroup = 0;
    available = true;

    constructor(context: NormalizedPermissionCreationContextContract) {
        this.context = copyContext(context);
        this.audiences = this.context.policies.map(policy => {

            // Only the selected audience initializer enters this prepared panel.
            // Existing personal/Group policies never become a creation source.
            if (policy.target.kind !== 'audience') throw new TypeError('Creation requires audience starter policies');
            const cells = new Map(policy.cells.map(cell => [permissionPairKey(cell.capability, cell.responsibility), cell.value]));
            const values: PermissionCreationDraftValues = Object.fromEntries(this.context.pairs.map(pair => {
                const key = permissionPairKey(pair.capability, pair.responsibility);
                return [key, cells.get(key)];
            }));
            const snapshot: PermissionCreationDraftSnapshot = {values, editableFields: Object.keys(values)};
            return {audience: policy.target.audience, draft: new MetadataDraft(snapshot, undefined)};
        });
        const values: PermissionCreationPairValues = Object.fromEntries(this.context.optionalPairs.map(pair =>
            [permissionPairKey(pair.capability, pair.responsibility), true]));
        this.optional = new MetadataDraft({values, editableFields: Object.keys(values)}, undefined);
    }

    /** Delegate actual scalar dirty comparison to the same draft owner used by metadata/Access editors. */
    get dirty(): boolean {
        return this.audiences.some(row => row.draft.dirty) || this.optional.dirty
            || Object.keys(this.personal).length > 0 || Object.keys(this.groups).length > 0;
    }

    /** Every explicit new Group needs its actual ordinary name before the single root submission is eligible. */
    get valid(): boolean { return Object.values(this.groups).every(group => !!group.draft.values.name.trim() && group.draft.values.name.length <= 255); }

    /** New named policies begin with explicit local Inherit, not an audience recipe or a source resource's policy. */
    private emptyPolicy(): MetadataDraft<PermissionCreationDraftValues, PermissionCreationDraftSnapshot, undefined> {
        const values: PermissionCreationDraftValues = Object.fromEntries(this.context.pairs.map(pair =>
            [permissionPairKey(pair.capability, pair.responsibility), 'inherit' as const]));
        return new MetadataDraft({values, editableFields: Object.keys(values)}, undefined);
    }

    /** Select one admitted stable Profile once, retaining its unfinished local values across repeated selection. */
    addPersonal(profile: PublicProfileReferenceContract): string {
        const id = uuidKey(profile.id);
        const key = permissionAccessTargetKey({kind: 'personal', profileId: id});
        if (!this.personal[key]) this.personal[key] = {profile: {id, name: profile.name}, draft: this.emptyPolicy()};
        else this.personal[key]!.profile = {id, name: profile.name};
        return key;
    }

    /** Allocate a local presentation key only; actual Group identity remains exclusively backend-created. */
    addGroup(): string {
        const key = `new:${++this.nextGroup}`;
        this.groups[key] = {draft: new MetadataDraft({values: {name: '', members: '[]'}, editableFields: ['name', 'members']}, undefined),
            policy: this.emptyPolicy(), members: []};
        return key;
    }

    /** Store only an admitted direct Profile UUID set; names remain display and no Group nesting is introduced. */
    setGroupMember(key: string, member: PublicProfileReferenceContract, include: boolean): void {
        const group = this.groups[key];
        if (!group) return;
        const ids = new Set<string>(JSON.parse(group.draft.values.members));
        if (include) ids.add(uuidKey(member.id));
        else ids.delete(uuidKey(member.id));
        group.draft.values.members = memberSet([...ids]);
        group.members = mergeMemberNames(group.members, [member]);
    }

    /** Serialize the same exact local choices for audience, personal and new Group drafts; unresolved cells alone stay absent. */
    private cells(draft: PermissionCreationPersonalDraft['draft']): NormalizedPermissionCreationSettingsContract['policies'][number]['cells'] {
        return this.context.pairs.flatMap(pair => {
            const value = draft.values[permissionPairKey(pair.capability, pair.responsibility)];
            return value === undefined ? [] : [{capability: pair.capability, responsibility: pair.responsibility, value}];
        });
    }

    /** Renew wording only for the same finite tuple set; changed catalogue shape withholds submission without erasing entered values. */
    receive(context: NormalizedPermissionCreationContextContract): boolean {
        const targets = (value: NormalizedPermissionCreationContextContract) => value.policies
            .map(policy => permissionAccessTargetKey(policy.target)).sort().join('\n');
        this.available = context.resourceType === this.context.resourceType && pairSet(context.pairs) === pairSet(this.context.pairs)
            && pairSet(context.optionalPairs) === pairSet(this.context.optionalPairs)
            && pairSet(context.mandatoryPairs) === pairSet(this.context.mandatoryPairs)
            && pairSet(context.unresolved) === pairSet(this.context.unresolved) && targets(context) === targets(this.context);
        if (!this.available) return false;

        // Preserve initialized starters, unresolved metadata and machine values.
        // A locale/default refresh may replace wording but never the local draft.
        this.context = {...this.context, pairs: context.pairs.map(pair => ({...pair}))};
        return true;
    }

    /** Capture every settled displayed cell; standalone drafts retain local Event choices but submit no accepted pairs. */
    submission(eventId: string | null): NormalizedPermissionCreationSettingsContract {
        if (!this.available) throw new Error('Creation definitions changed');
        if (!this.valid) throw new Error('Creation Group name needs review');
        const policies: NormalizedPermissionCreationSettingsContract['policies'] = this.audiences.map(row => ({target: {kind: 'audience' as const, audience: row.audience},
            cells: this.cells(row.draft)}));
        for (const row of Object.values(this.personal)) policies.push({target: {kind: 'personal', profileId: row.profile.id},
            cells: this.cells(row.draft)});
        const groups = Object.values(this.groups).map(group => ({name: group.draft.values.name,
            members: JSON.parse(group.draft.values.members) as string[], cells: this.cells(group.policy)}));
        const optionalPairs = this.context.optionalPairs.filter(pair => this.optional.values[permissionPairKey(pair.capability, pair.responsibility)])
            .map(pair => ({...pair}));
        return {policies, groups, ...(eventId === null ? {} : {optionalPairs})};
    }
}
