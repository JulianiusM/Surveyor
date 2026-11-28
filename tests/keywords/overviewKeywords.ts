/** Exercise the mounted Overview owners with the original persisted fixture Session. */
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import type {ArchiveReference, PersonalVisibility} from '../../src/types/server/ArchiveTypes';
import type {ApiOperationMap, OverviewVisibilityResultContract} from '../../src/types/shared/ApiSchemas';
import type {ApiCommandPreparation} from '../../src/types/shared/ApiTypes';
import {readOverview} from '../../src/backend/controller/overview';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {setPermissionOverviewVisibility} from '../../src/backend/modules/overview/visibility';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {persistIntegrationPermissionSession} from './coreDomainKeywords';

/** Read exactly one generated region through its real Session-backed read owner. */
export async function readOverviewForProfile(query: ApiOperationMap['getOverview']['parameters']['query'], profile: Profile) {
    return readOverview(query, captureApiSessionAdmission(await persistIntegrationPermissionSession(profile)));
}

/** Save the intended private placement and call any supplied response preparation before commit. */
export async function saveOverviewVisibilityForProfile(reference: ArchiveReference, visibility: PersonalVisibility, profile: Profile,
    prepare?: ApiCommandPreparation<OverviewVisibilityResultContract>): Promise<OverviewVisibilityResultContract> {
    const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(profile));
    return setPermissionOverviewVisibility(reference, {visibility}, admission, prepare);
}

/** Seed ordinary Read independently of any particular Profile's discovery membership. */
export async function grantOverviewProfileRead(reference: ArchiveReference): Promise<void> {
    const resource = {resourceType: reference.type, resourceId: reference.id};
    await withLockedPermissionWrite(resource, [], manager =>
        writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'profile'},
            [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]));
}

/** Add the named Profile's readable Personal entry so it appears in managing Overview. */
export async function grantOverviewPersonalRead(reference: ArchiveReference, profile: Profile): Promise<void> {
    const resource = {resourceType: reference.type, resourceId: reference.id};
    await withLockedPermissionWrite(resource, [profile.id], manager =>
        writePermissionDecisions(manager, resource, {kind: 'personal', profileId: profile.id},
            [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]));
}
