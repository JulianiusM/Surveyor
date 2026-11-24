/** Owns current private Overview placement under the normalized discovery and lifecycle rules. */
import type {ApiSessionAdmissionEvidence} from '../../../types/server/ApiServerTypes';
import type {ArchiveReference} from '../../../types/server/ArchiveTypes';
import type {OverviewVisibilityInputContract, OverviewVisibilityResultContract} from '../../../types/shared/ApiSchemas';
import type {ApiCommandPreparation} from '../../../types/shared/ApiTypes';
import {ApiProblem} from '../api/errors';
import {archiveKey, isHiddenInOverview} from '../archive/policy';
import {getArchiveSnapshot} from '../database/services/EntityLifecycleService';
import {isPermissionOverviewMember, setVisibility} from '../database/services/UserService';
import {requireLockedArchiveRoot} from '../entityArchival';
import {APIError} from '../lib/errors';
import {
    capturePermissionCommandAdmission, permissionAuthorityAllows, withPermissionAuthority,
} from '../permissions/management/administration';
import {readPermissionSourceContext} from '../permissions/reading/reading';

/** Save only this controlled Profile's private preference after proving its current ordinary card membership. */
export function setPermissionOverviewVisibility(reference: ArchiveReference, input: OverviewVisibilityInputContract,
    admission: ApiSessionAdmissionEvidence, prepare?: ApiCommandPreparation<OverviewVisibilityResultContract>): Promise<OverviewVisibilityResultContract> {
    const {session, sessionEntry} = capturePermissionCommandAdmission(admission);
    const {visibility} = input;
    return withPermissionAuthority({resourceType: reference.type, resourceId: reference.id}, session, [],
        async function saveCurrentPreference(manager, context) {
            const profileId = context.recipient.profileId!;
            const root = requireLockedArchiveRoot(context.write);
            const target = {type: context.resource.resourceType, id: root.id};

            // The saved choice applies only to a currently discoverable ordinary card. A qualified
            // Access-only entry has no ordinary placement, even if it can edit permission policies.
            if (!permissionAuthorityAllows(context.authority, {capability: 'resource.read', responsibility: 'use'})
                || !await isPermissionOverviewMember(manager, profileId, target)) throw new ApiProblem('FORBIDDEN');

            // Private parent archive facts cannot enter a successful placement receipt.
            const snapshot = (await getArchiveSnapshot([target], manager)).get(archiveKey(target));
            if (!snapshot) throw new ApiProblem('NOT_FOUND');
            let archived = snapshot.root.archivedAt !== null;
            if (!archived && snapshot.parent?.archivedAt) {
                try {
                    await readPermissionSourceContext(manager, {resourceType: 'event', resourceId: snapshot.parent.id}, context.recipient);
                    archived = true;
                } catch (error) {
                    if (!(error instanceof APIError) || error.status !== 403) throw error;
                }
            }
            const result = {visibility, overviewHidden: isHiddenInOverview(archived, visibility), archived};
            await setVisibility(profileId, target, visibility, manager);
            prepare?.(result);
            return result;
        }, {session: sessionEntry}).catch(error => {
        if (error instanceof APIError && error.status === 409) throw new ApiProblem('ENTITY_CONTEXT_CHANGED');
        throw error;
    });
}
