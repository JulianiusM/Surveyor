/**
 * Adapts generated prepared creation inputs to the actual Event/Packing/Drivers/Activity writers and one atomic
 * normalized initializer. These exported entries activate no route or Settings path. Captured generation,
 * immutable machine fields and the caller's fallible result preparation remain inside the existing lifecycle.
 */

import type {ApiSessionAdmissionEvidence} from '../../../types/server/ApiServerTypes';
import type {PermissionCreationPreparation, PermissionCreationResourceType, PermissionDuplicateFor} from '../../../types/server/PermissionCreationTypes';
import type {SessionLike} from '../../../types/server/PermissionTypes';
import type {EntityCreationResultContract, NormalizedPackingCreateInputContract, NormalizedDriversCreateInputContract,
    NormalizedActivityCreateInputContract, NormalizedEventCreateInputContract, NormalizedPermissionCreationContextContract,
    EntityAdministratorProfileOptionsContract} from '../../../types/shared/ApiSchemas';
import {contractValidator} from '../../modules/api/contracts';
import {checkNewImage} from '../../modules/lib/files/fileCommons';
import {createPermissionResource, permissionCreationContext} from '../../modules/permissions/management/creation';
import {readPermissionDuplicate} from '../../modules/permissions/delivery/duplicate';
import {searchPermissionCreationProfileCandidates} from '../../modules/permissions/management/candidates';
import * as packing from '../packingController';
import * as drivers from '../driversController';
import * as activity from '../activityController';
import * as events from '../eventController';

/** Validate the actual source-limited copied draft; generated DTOs contain no source policy or default-mask branch. */
export async function readPreparedDuplicate<Type extends PermissionCreationResourceType>(type: Type, id: string,
    session: SessionLike): Promise<PermissionDuplicateFor<Type>> {
    const draft = await readPermissionDuplicate(type, id, session);
    const valid = type === 'packing' ? contractValidator('NormalizedPackingDuplicate')(draft)
        : type === 'drivers' ? contractValidator('NormalizedDriversDuplicate')(draft)
            : type === 'activity' ? contractValidator('NormalizedActivityDuplicate')(draft)
                : contractValidator('NormalizedEventDuplicate')(draft);
    if (!valid) throw new Error('Invalid prepared Duplicate response');
    return draft;
}

/** Initial form admission retains actual account prerequisites; Duplicate may reuse the same public initializer separately. */
export function readPreparedCreationContext(type: PermissionCreationResourceType, session: SessionLike): NormalizedPermissionCreationContextContract {
    requirePreparedCreation(type, session);
    const context = permissionCreationContext(type);
    if (!contractValidator('NormalizedPermissionCreationContext')(context)) throw new Error('Invalid creation context');
    return context;
}

/** Reuse the actual host's unchanged creation prerequisite, without a root lookup or hypothetical future permission. */
function requirePreparedCreation(type: PermissionCreationResourceType, session: SessionLike): void {
    if (type === 'packing') packing.requirePackingCreation(session);
    else if (type === 'drivers') drivers.requireDriversCreation(session);
    else if (type === 'event') events.requireEventCreation(session);
    else activity.readActivityCreateContext(session);
}

/** Return actual minimal account choices only after host creation admission and fresh current Profile control. */
export async function searchPreparedCreationProfiles(type: PermissionCreationResourceType, session: SessionLike,
    query: string): Promise<EntityAdministratorProfileOptionsContract> {
    requirePreparedCreation(type, session);
    const choices = await searchPermissionCreationProfileCandidates(session, query);
    if (!contractValidator('EntityAdministratorProfileOptions')(choices)) throw new Error('Invalid creation candidate response');
    return choices;
}

/** Create actual Packing rows and normalized settings together; reply preparation failure rolls back both. */
export function createPreparedPacking(body: NormalizedPackingCreateInputContract, file: Express.Multer.File | undefined,
    admission: ApiSessionAdmissionEvidence, prepare: PermissionCreationPreparation): Promise<EntityCreationResultContract> {
    if (!contractValidator('NormalizedPackingCreateInput')(body)) throw new TypeError('Invalid prepared Packing creation');
    checkNewImage(file);
    const input = structuredClone(body);
    const headerImg = file?.path;
    return createPermissionResource({resourceType: 'packing', eventId: input.eventId, admission, settings: input.permissions, prepare,
        insert: (manager, id, ownerId, event) => packing.createEntity(ownerId,
            {...input, headerImg, eventId: event?.id ?? null}, manager, 'versioned', id)});
}

/** Create the actual empty Drivers list with the same finite destination defaults and precommit preparation. */
export function createPreparedDrivers(body: NormalizedDriversCreateInputContract, file: Express.Multer.File | undefined,
    admission: ApiSessionAdmissionEvidence, prepare: PermissionCreationPreparation): Promise<EntityCreationResultContract> {
    if (!contractValidator('NormalizedDriversCreateInput')(body)) throw new TypeError('Invalid prepared Drivers creation');
    checkNewImage(file);
    const input = structuredClone(body);
    const headerImg = file?.path;
    return createPermissionResource({resourceType: 'drivers', eventId: input.eventId, admission, settings: input.permissions, prepare,
        insert: (manager, id, ownerId, event) => drivers.createEntity(ownerId,
            {...input, description: input.description ?? undefined, headerImg, eventId: event?.id}, manager, id)});
}

/** Retain Activity's actual date/time/slot decoder and root/child writer while final settings share its held transaction. */
export function createPreparedActivity(body: NormalizedActivityCreateInputContract, file: Express.Multer.File | undefined,
    admission: ApiSessionAdmissionEvidence, prepare: PermissionCreationPreparation): Promise<EntityCreationResultContract> {
    if (!contractValidator('NormalizedActivityCreateInput')(body)) throw new TypeError('Invalid prepared Activity creation');
    checkNewImage(file);
    const input = structuredClone(body);
    const parsed = activity.prepareActivityCreationInput(input, input.eventId, file?.path);
    return createPermissionResource({resourceType: 'activity', eventId: input.eventId, admission, settings: input.permissions, prepare,
        insert: (manager, id, ownerId, event) => activity.createEntity(ownerId,
            {...parsed, eventId: event?.id}, undefined, manager, id)});
}

/** Prepare the actual native Event inputs and stage the root and selected audience settings in one commit. */
export function createPreparedEvent(body: NormalizedEventCreateInputContract, file: Express.Multer.File | undefined,
    admission: ApiSessionAdmissionEvidence, prepare: PermissionCreationPreparation): Promise<EntityCreationResultContract> {
    if (!contractValidator('NormalizedEventCreateInput')(body)) throw new TypeError('Invalid prepared Event creation');
    checkNewImage(file);
    const {permissions, ...fields} = structuredClone(body);
    const parsed = events.prepareEventCreationInput(fields, file?.path);

    // The shared composite owns fresh account/Profile admission and all normalized writes on the held Event manager.
    return createPermissionResource({resourceType: 'event', eventId: null, admission, settings: permissions, prepare,
        insert: (manager, id, ownerId) => events.createEntity(ownerId, parsed, manager, id)});
}
