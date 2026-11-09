/** Expose local policy values and qualified direct rosters while withholding private upstream attribution and tokens. */

import type {EntityManager} from 'typeorm';
import type {
    PermissionAccessInspection, PermissionGroupMembersInspection, PermissionInspectionIdentity,
    PermissionInspectionRequest, PermissionInspectedPolicy, PermissionRecipientInspection, PermissionAudience,
    PermissionPairResult, PermissionResourceType, PermissionStoredPolicy,
} from '../../../types/PermissionTypes';

import {APIError} from '../lib/apiError';
import {isUuidIdentity, sameUuid, uuidKey} from '../lib/util';
import {getProfilesByIds, getProfileReferences} from '../database/services/UserService';
import {readPermissionAccessOnManager} from '../database/services/EntityAdminService';
import {normalizePermissionResource} from '../database/services/PermissionStorageService';
import {withPermissionReadSnapshot} from '../database/services/PermissionReadSnapshotService';
import {PERMISSION_MAX_COMPILED_BYTES} from './compilation';
import {readStoredPermissionPairs} from './catalogue';
import {capturePermissionRecipient} from './resolution';
import {explainPermissionResult} from './evaluation';
import {loadPermissionAuthority, qualifiesPermissionInspection, qualifiesPermissionMaintenance} from './administration';
import {readCurrentPermissionDecisions} from './policies';
import {PERMISSION_AUDIENCES} from './values';

/** Capture only scope scalars before waiting for read admission; caller mutation cannot retarget inspection. */
function captureInspection(request: PermissionInspectionRequest): PermissionInspectionRequest {
    return Object.freeze({resource: Object.freeze(normalizePermissionResource(request.resource)),
        recipient: capturePermissionRecipient(request.recipient)});
}

/** Inspect local policy values using current management authority without requiring underlying business Use. */
function requireInspection(authority: readonly PermissionPairResult[]): void {
    if (!qualifiesPermissionInspection(authority)) throw new APIError('Permission inspection not allowed', {}, 403);
}

/** Copy one complete local policy without importing SQL identifiers or unrelated attribution. */
function localPolicy(type: PermissionResourceType, policy: PermissionStoredPolicy): PermissionInspectedPolicy {
    return {target: {...policy.target}, decisions: readCurrentPermissionDecisions(type, policy.decisions)};
}

/** Project every fixed audience, making missing rows explicit empty policies without inventing a stored header. */
function localAudiences(type: PermissionResourceType, policies: readonly PermissionStoredPolicy[]): readonly PermissionInspectedPolicy[] {
    const stored = new Map<PermissionAudience, PermissionStoredPolicy>();

    // Validate the complete stored scope before filling absent audiences with their actual Inherit state.
    for (const policy of policies) {
        if (policy.target.kind !== 'audience' || !PERMISSION_AUDIENCES.includes(policy.target.audience)
            || stored.has(policy.target.audience)) throw new APIError('Permission inspection source unavailable', {}, 503);
        stored.set(policy.target.audience, policy);
    }

    const result: PermissionInspectedPolicy[] = [];
    for (const audience of PERMISSION_AUDIENCES) {
        const policy = stored.get(audience);
        result.push(policy ? localPolicy(type, policy) : {target: {kind: 'audience', audience}, decisions: []});
    }
    return result;
}

/** Resolve only the exact admitted identities; missing or ambiguous stored names are incomplete evidence. */
async function identities(manager: EntityManager, ids: readonly string[]): Promise<ReadonlyMap<string, PermissionInspectionIdentity>> {
    if (ids.some(id => !isUuidIdentity(id))) throw new APIError('Permission inspection source unavailable', {}, 503);
    const requested = new Set(ids.map(uuidKey));
    const names = await getProfilesByIds([...requested], manager);
    const result = new Map<string, PermissionInspectionIdentity>();

    // Retained UUID aliases must not choose a convenient display row or quietly drop an admitted header.
    for (const profile of names) {
        const key = uuidKey(profile.id);
        if (!requested.has(key) || result.has(key)) throw new APIError('Permission inspection source unavailable', {}, 503);
        result.set(key, {id: profile.id, name: profile.name});
    }
    if (result.size !== requested.size) throw new APIError('Permission inspection source unavailable', {}, 503);
    return result;
}

/** Normalize source/read failure at the feature boundary while preserving deliberate admission rejections. */
function inspectionFailure(error: unknown): never {
    if (error instanceof APIError) throw error;
    throw new APIError('Permission inspection source unavailable', {}, 503, {cause: error});
}

/** Inspect all local policy values and exact Group totals under fresh management authority.
 * Internal roster evidence is used only for counts; private upstream provenance and tokens never leave this operation. */
export async function inspectPermissionAccess(request: PermissionInspectionRequest): Promise<PermissionAccessInspection> {
    const captured = captureInspection(request);
    return withPermissionReadSnapshot(async manager => {

        // One held snapshot qualifies the viewer before it reads the broader local Access corpus.
        const authority = await loadPermissionAuthority(manager, captured.resource, captured.recipient);
        requireInspection(authority);
        const [access] = await readPermissionAccessOnManager(manager, [captured.resource], PERMISSION_MAX_COMPILED_BYTES);
        if (!access) throw new APIError('Permission inspection source unavailable', {}, 503);

        // List actual personal policy headers, including empty and guest entries; do not discover all effective recipients.
        const profileIds = access.personal.map(policy => {
            if (policy.target.kind !== 'personal') throw new APIError('Permission inspection source unavailable', {}, 503);
            return policy.target.profileId;
        });
        const names = await identities(manager, profileIds);
        const personal = access.personal.map(policy => {
            if (policy.target.kind !== 'personal') throw new APIError('Permission inspection source unavailable', {}, 503);
            return {target: {...policy.target}, name: names.get(uuidKey(policy.target.profileId))!.name,
                decisions: readCurrentPermissionDecisions(captured.resource.resourceType, policy.decisions)};
        });
        const groups = access.groups.map(group => ({id: group.id, name: group.name,
            decisions: readCurrentPermissionDecisions(captured.resource.resourceType, group.decisions),
            memberCount: new Set(group.memberProfileIds.map(uuidKey)).size}));

        // No disclosure callback is supplied: accurate effective values remain visible with attribution limited.
        const audiences = localAudiences(captured.resource.resourceType, access.audiences);
        return {resource: {...captured.resource}, audiences,
            personal, groups, acceptedPairs: readStoredPermissionPairs(captured.resource.resourceType, access.acceptedPairs),
            effective: authority.map(result => explainPermissionResult(result))};
    }).catch(inspectionFailure);
}

/** Inspect effective values only for an existing named local header, deriving the subject's actual account branch.
 * The actor qualifies independently for local inspection and never borrows the subject's authority. */
export async function inspectPermissionRecipient(request: PermissionInspectionRequest, profileId: string): Promise<PermissionRecipientInspection> {
    const captured = captureInspection(request);
    if (!isUuidIdentity(profileId)) throw new TypeError('A complete selected Profile identity is required');
    const selectedId = uuidKey(profileId);
    return withPermissionReadSnapshot(async manager => {

        // Qualify the actual actor before resolving a selected subject or disclosing header existence.
        requireInspection(await loadPermissionAuthority(manager, captured.resource, captured.recipient));
        const [access] = await readPermissionAccessOnManager(manager, [captured.resource], PERMISSION_MAX_COMPILED_BYTES);
        const header = access?.personal.find(policy => policy.target.kind === 'personal' && sameUuid(policy.target.profileId, selectedId));
        if (!header) throw new APIError('Permission entry not found', {}, 404);

        // Reading an existing header supplies no global guest lookup; fetch only that exact Profile's minimal owner facts/name.
        const [subject] = await getProfileReferences(manager, [selectedId]);
        if (!subject || (subject.userId === null) === (subject.guestId === null)) {
            throw new APIError('Permission inspection source unavailable', {}, 503);
        }
        const names = await identities(manager, [selectedId]);
        const authority = await loadPermissionAuthority(manager, captured.resource,
            {accountKind: subject.userId === null ? 'guest' : 'fullAccount', profileId: subject.id});
        return {...names.get(selectedId)!, effective: authority.map(result => explainPermissionResult(result))};
    }).catch(inspectionFailure);
}

/** Read a direct Group roster only with current Use and delegation for every carried decision, beyond policy inspection. */
export async function inspectPermissionGroupMembers(request: PermissionInspectionRequest, groupId: string): Promise<PermissionGroupMembersInspection> {
    const captured = captureInspection(request);
    if (!isUuidIdentity(groupId)) throw new TypeError('A complete selected Group identity is required');
    const selectedId = uuidKey(groupId);
    return withPermissionReadSnapshot(async manager => {

        // Policy inspection permits the inventory; complete current group-maintenance authority qualifies this roster.
        const authority = await loadPermissionAuthority(manager, captured.resource, captured.recipient);
        requireInspection(authority);
        const [access] = await readPermissionAccessOnManager(manager, [captured.resource], PERMISSION_MAX_COMPILED_BYTES);
        const group = access?.groups.find(candidate => sameUuid(candidate.id, selectedId));
        if (!group) throw new APIError('Permission Group not found', {}, 404);
        if (!qualifiesPermissionMaintenance(authority, readCurrentPermissionDecisions(captured.resource.resourceType, group.decisions))) {
            throw new APIError('Permission Group roster not allowed', {}, 403);
        }

        // Return one distinct logical Profile per direct membership, using the same minimal name projection as headers.
        const names = await identities(manager, group.memberProfileIds);
        return {groupId: group.id, members: [...names.values()]};
    }).catch(inspectionFailure);
}
