/** Purpose-qualified Access candidate discovery through the existing account prefix population.
 * Header inspection alone never opens global discovery. Personal Add and Group maintenance retain their
 * own positive/carried-policy checks on the same held manager as the minimal account projection. */
import type {EntityAdministratorProfileOptionsContract, NormalizedPermissionCandidatePurposeContract} from '../../../../types/shared/ApiSchemas';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {PermissionCell, PermissionResourceReference, SessionLike} from '../../../../types/server/PermissionTypes';
import {APIError} from '../../lib/errors';
import {coerceLimit, SQL_ALLOW_LIST} from '../../lib/util';
import {isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {queryUserProfiles} from '../../database/services/UserService';
import {assertPermissionPairs} from '../evaluation/resolution';
import {mergePermissionPolicy, readCurrentPermissionDecisions} from './policies';
import {positiveMaintenanceBasis, qualifiesPermissionMaintenance} from './administration';
import {withPermissionAccessRead} from '../delivery/inspection';
import {withPermissionActorRead} from '../reading/reading';

/** Preserve the existing account-prefix grammar and finite result limit at both real Access and prebirth creation consumers. */
function candidateQuery(input: string, limit: number) {
    return {query: String(input || '').trim(), maximum: coerceLimit(limit, 10, 25)};
}

/**
 * Discover account choices for an admitted new-resource creator without inventing a containing root.
 * The actual controller preserves its host creation prerequisite. Fresh actor control and the full-account
 * branch qualify this existing bounded identity population; actual birth independently locks every selected
 * Profile reference. No guest directory, email output or prospective policy authority is introduced.
 */
export function searchPermissionCreationProfileCandidates(session: SessionLike | ApiSessionAdmissionEvidence, input: string,
    limit = 10): Promise<EntityAdministratorProfileOptionsContract> {
    const {query, maximum} = candidateQuery(input, limit);
    return withPermissionActorRead(session, async (manager, recipient) => {

        // Current account control supplies creation's identity basis; no missing root or proposed policy grants lookup authority.
        if (recipient.accountKind !== 'fullAccount' || recipient.profileId === null) {
            throw new APIError('An account is required for creation', {}, 403);
        }
        if (!query || !SQL_ALLOW_LIST.test(query)) return [];
        return (await queryUserProfiles(query, maximum, manager, 'permissionCandidate')).map(profile => ({...profile, isGuest: false}));
    });
}

/** Capture the exact search purpose before waiting and expose no contact data or globally discoverable guests. */
export function searchPermissionProfileCandidates(resource: PermissionResourceReference, session: SessionLike | ApiSessionAdmissionEvidence,
    purpose: NormalizedPermissionCandidatePurposeContract, input: string, limit = 10): Promise<EntityAdministratorProfileOptionsContract> {
    const {query, maximum} = candidateQuery(input, limit);
    if (purpose.kind === 'group' && purpose.groupId !== undefined && !isUuidIdentity(purpose.groupId)) {
        throw new TypeError('Group UUID is required');
    }
    const selected = purpose.kind === 'group' ? {kind: 'group' as const,
        groupId: purpose.groupId === undefined ? undefined : uuidKey(purpose.groupId),
        changes: purpose.changes.map(cell => ({...cell}))} : {kind: 'personalAdd' as const};
    if (selected.kind === 'group') assertPermissionPairs(resource.resourceType, selected.changes as PermissionCell[]);
    return withPermissionAccessRead(resource, session, async (manager, context) => {
        if (selected.kind === 'personalAdd') {
            if (!positiveMaintenanceBasis(context.authority)) throw new APIError('Personal entry change not allowed', {}, 403);
        } else {
            const group = selected.groupId === undefined ? undefined
                : context.access.groups.find(candidate => sameUuid(candidate.id, selected.groupId));

            // Qualify before returning any candidates, including an empty result for an unsupported prefix.
            if (selected.groupId !== undefined && !group) throw new APIError('Group maintenance not allowed', {}, 403);
            const current = group?.decisions ?? [];
            const proposed = mergePermissionPolicy(context.resource.resourceType, {version: 1, cells: current}, selected.changes as PermissionCell[]);
            const carried = [...readCurrentPermissionDecisions(context.resource.resourceType, current),
                ...readCurrentPermissionDecisions(context.resource.resourceType, proposed.cells)];
            if (!qualifiesPermissionMaintenance(context.authority, carried)) throw new APIError('Group maintenance not allowed', {}, 403);
        }
        if (!query || !SQL_ALLOW_LIST.test(query)) return [];
        const rows = await queryUserProfiles(query, maximum, manager, 'permissionCandidate');
        return rows.map(profile => ({...profile, isGuest: false}));
    });
}
