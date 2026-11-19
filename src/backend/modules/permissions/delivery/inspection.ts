/**
 * Owns prepared inspection of normalized local Access policy, selected subjects and direct Group rosters.
 * Each captured resource/recipient is evaluated on a fresh held snapshot before broader local
 * policy or identity evidence is disclosed. The caller supplies the admitted actor identity;
 * these operations evaluate its management authority rather than authenticate a browser session.
 * Local values and effective results remain visible with upstream attribution limited, while
 * direct roster disclosure has its additional current maintenance requirements. No inspection
 * token, policy write or activation of the prepared path is introduced here.
 */

import type {EntityManager} from 'typeorm';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {NormalizedPermissionEffectivePairContract} from '../../../../types/shared/ApiSchemas';
import type {
    PermissionAccessReadAction,
    PermissionAccessReadContext,
    PermissionAccessStorage,
    PermissionAccessInspection,
    PermissionGroupMembersInspection,
    PermissionInspectionIdentity,
    PermissionInspectionRequest,
    PermissionInspectedPolicy,
    PermissionRecipientInspection,
    PermissionAudience,
    PermissionPairResult,
    PermissionResourceType,
    PermissionStoredPolicy,
    PermissionExplanation,
    PermissionRecipient,
    PermissionResourceReference,
    SessionLike
} from '../../../../types/server/PermissionTypes';

import {APIError} from '../../lib/errors';
import {isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {getProfilesByIds, getProfileReferences} from '../../database/services/UserService';
import {readPermissionAccessOnManager} from '../../database/services/EntityAdminService';
import {resolveRootIdentityIds} from '../../database/services/EntityLifecycleService';
import {normalizePermissionResource} from '../../database/services/PermissionStorageService';
import {withPermissionReadSnapshot} from '../../database/services/permissionReads/reading';
import {PERMISSION_MAX_COMPILED_BYTES} from '../evaluation/compilation';
import {readStoredPermissionPairs} from '../catalogue/catalogue';
import {capturePermissionRecipient} from '../evaluation/resolution';
import {explainPermissionResult} from '../evaluation/evaluation';
import {loadPermissionAuthority, qualifiesPermissionInspection, qualifiesPermissionMaintenance,
    validatePermissionAccess} from '../management/administration';
import {readCurrentPermissionDecisions} from '../management/policies';
import {withPermissionActorRead} from '../reading/reading';
import {PERMISSION_AUDIENCES} from '../catalogue/values';

/**
 * Detach and freeze the request's exact normalized resource and captured recipient before snapshot admission waits.
 * Resource/recipient normalization rejects malformed scope instead of treating partial identity
 * as anonymous. This capture prevents later caller mutation from retargeting inspection; the
 * caller still owns authenticating the actor represented by that recipient.
 */
function captureInspection(request: PermissionInspectionRequest): PermissionInspectionRequest {

    // Both identities become detached immutable scalars before the read-snapshot queue can yield.
    return Object.freeze({resource: Object.freeze(normalizePermissionResource(request.resource)),
        recipient: capturePermissionRecipient(request.recipient)});
}

/**
 * Require current local inspection qualification from the supplied evaluated management results.
 * Inspection can be admitted independently of ordinary business Use. Failure throws APIError
 * 403 before broader Access policy or subject headers are disclosed; the predicate neither
 * changes policy nor authenticates a session on behalf of its caller.
 */
function requireInspection(authority: readonly PermissionPairResult[]): void {
    if (!qualifiesPermissionInspection(authority)) throw new APIError('Permission inspection not allowed', {}, 403);
}

/**
 * Load current Access values for an already captured and admitted exact recipient.
 * Resolve the actual root and require management before loading broader policy and membership facts.
 * The caller's existing snapshot protects all facts together without acquiring the Save lock sequence.
 */
async function readInspection(manager: EntityManager, resource: PermissionResourceReference, recipient: PermissionRecipient) {
    if (recipient.profileId === null) throw new APIError('Permission inspection not allowed', {}, 403);
    const [resourceId] = await resolveRootIdentityIds(manager, resource.resourceType, [resource.resourceId]);
    if (!resourceId) throw new APIError('Resource not found', {}, 404);
    const current = {...resource, resourceId};

    // Qualify the actor from actual effective authority before reading any other named policy or Group.
    const authority = await loadPermissionAuthority(manager, current, recipient);
    requireInspection(authority);
    const [access] = await readPermissionAccessOnManager(manager, [current], PERMISSION_MAX_COMPILED_BYTES);
    if (!access) throw new APIError('Permission inspection source unavailable', {}, 503);
    validatePermissionAccess(current, access);
    return {resource: current, recipient, authority, access};
}

/**
 * Run a prepared Access reader with current Session, Profile control and management on one fresh snapshot.
 * Recognized API evidence checks the exact stored generation before Profile/source reads. Only the
 * detached identity and currently qualified local corpus are supplied to the projection callback.
 */
export function withPermissionAccessRead<Result>(reference: PermissionResourceReference,
    session: SessionLike | ApiSessionAdmissionEvidence, action: PermissionAccessReadAction<Result>): Promise<Result> {
    const resource = normalizePermissionResource(reference);
    return withPermissionActorRead(session, async (manager, recipient, captured) => {
        const facts = await readInspection(manager, resource, recipient);
        return action(manager, {...facts, session: captured});
    }, 'snapshot').catch(inspectionFailure);
}

/**
 * Explain current effective outcomes with only separately admissible winning sources.
 * Local audience/owner and the actual selected subject's named entry identify no private third-party
 * relationship. A Group name may explain membership only when current Group maintenance authority qualifies that roster.
 * Any hidden or upstream co-winner limits the entire explanation for the pair.
 */
function explainAccessResults(results: readonly PermissionPairResult[], authority: readonly PermissionPairResult[],
    access: PermissionAccessStorage, subject: PermissionRecipient): PermissionExplanation[] {
    const candidateGroups = new Set<string>();
    for (const result of results) {
        for (const source of result.winners) {
            if (source.origin === 'local' && source.policy.kind === 'group') {
                candidateGroups.add(uuidKey(source.policy.groupId));
            }
        }
    }

    // Qualification applies only to local winning Groups referenced by these results.
    const rosterGroups = new Set(access.groups.filter(group => candidateGroups.has(uuidKey(group.id))
        && qualifiesPermissionMaintenance(authority, readCurrentPermissionDecisions(access.resource.resourceType, group.decisions)))
        .map(group => uuidKey(group.id)));
    return results.map(result => explainPermissionResult(result, source => {
        if (source.origin !== 'local' || !sameUuid(source.resource.resourceId, access.resource.resourceId)
            || source.resource.resourceType !== access.resource.resourceType) return false;
        if (source.policy.kind === 'personal') return sameUuid(source.policy.profileId, subject.profileId);
        if (source.policy.kind === 'group') return rosterGroups.has(uuidKey(source.policy.groupId));
        return true;
    }));
}

/**
 * Project approved explanations into minimal browser labels and explicit limited outcomes.
 * Never echo raw Profile, Group or resource identifiers. Group names come from the caller's
 * same fresh and independently qualified roster evidence; unresolved names limit attribution defensively.
 */
export function presentPermissionAccessResults(context: PermissionAccessReadContext,
    effective: readonly PermissionExplanation[] = explainAccessResults(context.authority, context.authority, context.access, context.recipient)):
    NormalizedPermissionEffectivePairContract[] {
    const groups = new Map(context.access.groups.map(group => [uuidKey(group.id), group.name]));
    return effective.map(pair => {
        const outcome = {capability: pair.capability, responsibility: pair.responsibility, value: pair.effectiveValue};
        if (pair.attribution.status === 'limited') return {...outcome, attribution: {status: 'limited'}};

        // Explanations already admit every winner. The wire projection uses labels, never raw source references.
        const sources: NonNullable<NonNullable<NormalizedPermissionEffectivePairContract['attribution']>['sources']> = [];
        for (const {policy} of pair.attribution.sources) {
            if (policy.kind === 'audience') sources.push({kind: 'audience', audience: policy.audience});
            else if (policy.kind === 'group') {
                const name = groups.get(uuidKey(policy.groupId));
                if (name === undefined) return {...outcome, attribution: {status: 'limited'}};
                sources.push({kind: 'group', name});
            } else sources.push({kind: policy.kind});
        }
        return {...outcome, attribution: {status: 'visible', ...(sources.length ? {sources} : {})}};
    });
}

/**
 * Project one stored local policy for the supplied resource type into an inspectable semantic value.
 * Clone its selected target and resolve current canonical decisions through the shared retained-
 * identity reader, preserving its malformed-evidence errors. SQL identifiers, unrelated provenance
 * and mutation tokens are excluded; the helper performs no persistence or effective evaluation.
 */
function localPolicy(type: PermissionResourceType, policy: PermissionStoredPolicy): PermissionInspectedPolicy {
    return {target: {...policy.target}, decisions: readCurrentPermissionDecisions(type, policy.decisions)};
}

/**
 * Project every fixed audience from the supplied complete local policy collection.
 * Reject nonaudience, unknown or duplicate rows with APIError 503 before filling gaps. A missing
 * audience becomes an explicit empty semantic policy in fixed audience order, without inventing
 * a stored header. Existing decisions pass through the current canonical reader for the host.
 */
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

/**
 * Resolve exact supplied Profile UUIDs into minimal inspectable names on the held manager.
 * Validate source IDs, deduplicate logical casing, then require exactly one returned row per
 * requested identity. Missing, extra or ambiguous rows throw APIError 503 instead of dropping
 * a header or choosing a convenient alias. Return an ID-keyed map without discovering other people.
 */
export async function readPermissionInspectionIdentities(manager: EntityManager, ids: readonly string[]): Promise<ReadonlyMap<string, PermissionInspectionIdentity>> {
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

/**
 * Translate an inspection infrastructure/source failure into the bounded feature error contract.
 * Existing APIError identities (including deliberate forbidden/not-found outcomes) are rethrown.
 * Other failures become APIError 503 with the trusted original cause retained, so malformed
 * storage never appears as an empty local policy or exposes raw database details as response data.
 */
function inspectionFailure(error: unknown): never {
    if (error instanceof APIError) throw error;
    throw new APIError('Permission inspection source unavailable', {}, 503, {cause: error});
}

/**
 * Inspect local Access values for the request's captured resource and caller-supplied admitted recipient.
 * One fresh snapshot qualifies current management authority before loading fixed audience values,
 * actual personal headers (including empty/guest entries), Group decisions/counts and accepted pairs.
 * Effective values retain limited attribution because no disclosure callback is supplied. Return
 * no private upstream source identity, editing token or policy write; failures use inspectionFailure.
 */
export async function inspectPermissionAccess(request: PermissionInspectionRequest): Promise<PermissionAccessInspection> {
    const captured = captureInspection(request);
    return withPermissionReadSnapshot(async manager => {

        // One held snapshot qualifies the viewer before it reads the broader local Access corpus.
        const context = await readInspection(manager, captured.resource, captured.recipient);
        const {resource, authority, access} = context;

        // List actual personal policy headers, including empty and guest entries; do not discover all effective recipients.
        const profileIds = access.personal.map(policy => {
            if (policy.target.kind !== 'personal') throw new APIError('Permission inspection source unavailable', {}, 503);
            return policy.target.profileId;
        });
        const names = await readPermissionInspectionIdentities(manager, profileIds);
        const personal = access.personal.map(policy => {
            if (policy.target.kind !== 'personal') throw new APIError('Permission inspection source unavailable', {}, 503);
            return {target: {...policy.target}, name: names.get(uuidKey(policy.target.profileId))!.name,
                decisions: readCurrentPermissionDecisions(captured.resource.resourceType, policy.decisions)};
        });
        const groups = access.groups.map(group => ({id: group.id, name: group.name,
            decisions: readCurrentPermissionDecisions(captured.resource.resourceType, group.decisions),
            memberCount: new Set(group.memberProfileIds.map(uuidKey)).size}));

        // Local and upstream winning-source disclosure is separately qualified against the admitted viewer.
        const audiences = localAudiences(resource.resourceType, access.audiences);
        return {resource, audiences, personal, groups, acceptedPairs: readStoredPermissionPairs(resource.resourceType, access.acceptedPairs),
            effective: explainAccessResults(authority, authority, access, captured.recipient)};
    }).catch(inspectionFailure);
}

/**
 * Inspect effective values for one existing named local header without borrowing that subject's authority.
 * Capture the actor/resource first and validate profileId as a complete UUID. On a fresh snapshot,
 * qualify the actor before header lookup, then derive the selected subject's actual account/guest
 * branch from minimal owner facts. A missing header is 404; inconsistent subject evidence is 503.
 * Return its minimal identity and attribution-limited explanation, with no global guest discovery.
 */
export async function inspectPermissionRecipient(request: PermissionInspectionRequest, profileId: string,
    heldManager?: EntityManager): Promise<PermissionRecipientInspection> {
    const captured = captureInspection(request);
    if (!isUuidIdentity(profileId)) throw new TypeError('A complete selected Profile identity is required');
    const selectedId = uuidKey(profileId);

    /** Resolve the exact existing header on the caller's current snapshot without borrowing its subject's authority. */
    async function readSelected(manager: EntityManager): Promise<PermissionRecipientInspection> {
        const context = await readInspection(manager, captured.resource, captured.recipient);
        return inspectSelectedPermissionRecipient(manager, context, selectedId);
    }
    return (heldManager ? readSelected(heldManager) : withPermissionReadSnapshot(readSelected)).catch(inspectionFailure);
}

/**
 * Inspect the exact saved personal header already admitted to the actor's current Access read.
 * Derive only its actual controller branch. Detached Profiles retain their headers and names
 * without fabricating an anonymous evaluation; impossible dual control is unavailable.
 */
export async function inspectSelectedPermissionRecipient(manager: EntityManager, context: Omit<PermissionAccessReadContext, 'session'>,
    profileId: string): Promise<PermissionRecipientInspection> {
    if (!isUuidIdentity(profileId)) throw new TypeError('A complete selected Profile identity is required');
    const selectedId = uuidKey(profileId);
    const {access, resource, authority} = context;
    const header = access.personal.find(policy => policy.target.kind === 'personal' && sameUuid(policy.target.profileId, selectedId));
    if (!header) throw new APIError('Permission entry not found', {}, 404);

    // Resolve only this selected header's exact Profile, never a global guest directory.
    const [subject] = await getProfileReferences(manager, [selectedId]);
    if (!subject || subject.userId !== null && subject.guestId !== null) {
        throw new APIError('Permission inspection source unavailable', {}, 503);
    }
    const names = await readPermissionInspectionIdentities(manager, [selectedId]);
    if (subject.userId === null && subject.guestId === null) {
        return {...names.get(selectedId)!, controlled: false, effective: []};
    }

    // Evaluate the actual selected subject while qualifying attribution from the viewer's own authority.
    const recipient = {accountKind: subject.userId === null ? 'guest' as const : 'fullAccount' as const, profileId: subject.id};
    const results = await loadPermissionAuthority(manager, resource, recipient);
    return {...names.get(selectedId)!, controlled: true, effective: explainAccessResults(results, authority, access, recipient)};
}

/**
 * Inspect one direct Group roster with current inspection and the stricter maintenance qualification.
 * Capture resource/actor and validate groupId before the held snapshot. After actor inspection,
 * require the Group to exist, then apply the shared positive maintenance basis plus Use/delegation
 * for every carried decision before resolving distinct member names. Missing Group is 404,
 * denied roster is 403 and inconsistent source evidence is 503; no membership or policy is changed.
 */
export async function inspectPermissionGroupMembers(request: PermissionInspectionRequest, groupId: string): Promise<PermissionGroupMembersInspection> {
    const captured = captureInspection(request);
    if (!isUuidIdentity(groupId)) throw new TypeError('A complete selected Group identity is required');
    const selectedId = uuidKey(groupId);
    return withPermissionReadSnapshot(async manager => {

        // Policy inspection permits the inventory; complete current group-maintenance authority qualifies this roster.
        const {resource, authority, access} = await readInspection(manager, captured.resource, captured.recipient);
        const group = access.groups.find(candidate => sameUuid(candidate.id, selectedId));
        if (!group) throw new APIError('Permission Group not found', {}, 404);
        if (!qualifiesPermissionMaintenance(authority, readCurrentPermissionDecisions(resource.resourceType, group.decisions))) {
            throw new APIError('Permission Group roster not allowed', {}, 403);
        }

        // Return one distinct logical Profile per direct membership, using the same minimal name projection as headers.
        const names = await readPermissionInspectionIdentities(manager, group.memberProfileIds);
        return {groupId: group.id, members: [...names.values()]};
    }).catch(inspectionFailure);
}
