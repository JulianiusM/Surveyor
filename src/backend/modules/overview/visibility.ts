/** Owns current private Overview placement under the normalized discovery and lifecycle rules. */
import type {ApiSessionAdmissionEvidence} from '../../../types/server/ApiServerTypes';
import type {ArchiveReference} from '../../../types/server/ArchiveTypes';
import type {PermissionRecipient} from '../../../types/server/PermissionTypes';
import type {OverviewVisibilityInputContract, OverviewVisibilityResultContract} from '../../../types/shared/ApiSchemas';
import type {ApiCommandPreparation} from '../../../types/shared/ApiTypes';
import type {EntityManager} from 'typeorm';
import {ApiProblem} from '../api/errors';
import {archiveKey, isHiddenInOverview} from '../archive/policy';
import {withLockedPermissionWrite} from '../database/services/EntityAdminService';
import {getArchiveSnapshot} from '../database/services/EntityLifecycleService';
import {isPermissionOverviewMember, setVisibility} from '../database/services/UserService';
import {requireLockedArchiveRoot} from '../entityArchival';
import {APIError} from '../lib/errors';
import {
    assertPermissionAdministrationControl, capturePermissionCommandAdmission, permissionAdministrationRecipient,
    permissionAuthorityAllows, withPermissionAuthority,
} from '../permissions/management/administration';
import {readPermissionSourceContext} from '../permissions/reading/reading';

/** Save only this controlled Profile's private preference after proving its current ordinary card membership. */
export function setPermissionOverviewVisibility(reference: ArchiveReference, input: OverviewVisibilityInputContract,
    admission: ApiSessionAdmissionEvidence, prepare?: ApiCommandPreparation<OverviewVisibilityResultContract>): Promise<OverviewVisibilityResultContract> {
    const {session, sessionEntry} = capturePermissionCommandAdmission(admission);
    const {visibility} = input;
    const resource = {resourceType: reference.type, resourceId: reference.id};
    const options = {session: sessionEntry};
    const recipient = permissionAdministrationRecipient(session);

    // Survey places its standalone cards by actual ownership or response.
    const saved = reference.type === 'survey'
        ? withLockedPermissionWrite(resource, [recipient.profileId!], async (manager, context) => {
            assertPermissionAdministrationControl(session, context.profileReferences);
            const root = requireLockedArchiveRoot(context);
            return saveCurrentPreference(manager, {type: 'survey', id: root.id}, recipient);
        }, options)
        : withPermissionAuthority(resource, session, [], async (manager, context) => {
            const root = requireLockedArchiveRoot(context.write);

            // The saved choice applies only to a currently discoverable ordinary card. A qualified
            // Access-only entry has no ordinary placement, even if it can edit permission policies.
            if (!permissionAuthorityAllows(context.authority, {capability: 'resource.read', responsibility: 'use'})) {
                throw new ApiProblem('FORBIDDEN');
            }
            return saveCurrentPreference(manager, {type: context.resource.resourceType, id: root.id}, context.recipient);
        }, options);
    return saved.catch(error => {

        // Only a raw lifecycle conflict needs the entity response. A stale Session keeps its identity-specific problem.
        if (error instanceof APIError && !(error instanceof ApiProblem) && error.status === 409) {
            throw new ApiProblem('ENTITY_CONTEXT_CHANGED');
        }
        throw error;
    });

    /** Persist the actual card member's private preference and prepare the reply on its locked transaction. */
    async function saveCurrentPreference(manager: EntityManager, target: ArchiveReference, recipient: PermissionRecipient): Promise<OverviewVisibilityResultContract> {
        const profileId = recipient.profileId!;
        if (!await isPermissionOverviewMember(manager, profileId, target)) {
            throw new ApiProblem(target.type === 'survey' ? 'OVERVIEW_MEMBERSHIP_LOST' : 'FORBIDDEN');
        }

        // Private parent archive facts cannot enter a successful placement receipt.
        const snapshot = (await getArchiveSnapshot([target], manager)).get(archiveKey(target));
        if (!snapshot) throw new ApiProblem('NOT_FOUND');
        let archived = snapshot.root.archivedAt !== null;
        if (!archived && snapshot.parent?.archivedAt) {
            try {
                await readPermissionSourceContext(manager, {resourceType: 'event', resourceId: snapshot.parent.id}, recipient);
                archived = true;
            } catch (error) {
                if (!(error instanceof APIError) || error.status !== 403) throw error;
            }
        }
        const result = {visibility, overviewHidden: isHiddenInOverview(archived, visibility), archived};
        await setVisibility(profileId, target, visibility, manager);
        prepare?.(result);
        return result;
    }
}
