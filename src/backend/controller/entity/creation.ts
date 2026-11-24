/**
 * Adapts generated prepared creation inputs to the actual Event/Packing/Drivers/Activity writers and one atomic
 * normalized initializer. These exported entries activate no route or Settings path. Captured generation,
 * immutable machine fields and the caller's fallible result preparation remain inside the existing lifecycle.
 */

import type {ApiSessionAdmissionEvidence} from '../../../types/server/ApiServerTypes';
import type {GuestFlowCreateEntry} from '../../../types/server/GuestFlowTypes';
import type {PermissionCreationFileRequest, PermissionCreationPreparation, PermissionCreationResourceType, PermissionDuplicateFor}
    from '../../../types/server/PermissionCreationTypes';
import type {PermissionResourceReadSession, SessionLike} from '../../../types/server/PermissionTypes';
import type {EntityCreationResultContract, NormalizedPackingCreateInputContract, NormalizedDriversCreateInputContract,
    NormalizedActivityCreateInputContract, NormalizedEventCreateInputContract, NormalizedPermissionCreationContextContract,
    EntityAdministratorProfileOptionsContract} from '../../../types/shared/ApiSchemas';
import {contractValidator} from '../../modules/api/contracts';
import {safeFrontendReturn} from '../../../common/lib/frontendIdentity';
import {isUuidIdentity} from '../../../common/lib/uuid';
import {checkNewImage, removeImage} from '../../modules/lib/files/fileCommons';
import {readPermissionEventConnectionSelection} from '../../modules/event/reading/discovery';
import {createPermissionResource, permissionCreationContext} from '../../modules/permissions/management/creation';
import {readPermissionDuplicate} from '../../modules/permissions/delivery/duplicate';
import {searchPermissionCreationProfileCandidates} from '../../modules/permissions/management/candidates';
import {withPermissionOperationActorRead} from '../../modules/permissions/reading/reading';
import {getAccountPageEntry} from '../userController';
import * as packing from '../packingController';
import * as drivers from '../driversController';
import * as activity from '../activityController';
import * as events from '../eventController';

/** Validate the actual source-limited copied draft; generated DTOs contain no source policy or default-mask branch. */
export async function readPreparedDuplicate<Type extends PermissionCreationResourceType>(type: Type, id: string,
    session: PermissionResourceReadSession, destinationEventId?: unknown): Promise<PermissionDuplicateFor<Type>> {
    const draft = await readPermissionDuplicate(type, id, session, destinationEventId);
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

/** Prepare the same normalized creation entry for document and API callers. */
export async function readPreparedCreationEntry(type: PermissionCreationResourceType, admission: ApiSessionAdmissionEvidence,
    returnTo?: unknown, eventId?: unknown): Promise<GuestFlowCreateEntry<NormalizedPermissionCreationContextContract>> {
    const target = safeFrontendReturn(returnTo ?? `/${type}/create`);
    const entry = getAccountPageEntry(admission.identity, '/users/login', target);
    const contextual = type !== 'event' && eventId !== undefined;
    if (entry.kind !== 'render') return {entry, context: null, ...(contextual ? {selectedEvent: null} : {})};

    // Current Profile control and any selected Event are checked together before returning form data.
    return withPermissionOperationActorRead(admission, async (manager, recipient, session) => {
        const context = readPreparedCreationContext(type, session);
        const selectedEvent = contextual && isUuidIdentity(eventId)
            ? await readPermissionEventConnectionSelection(manager, recipient, eventId) : null;
        return {entry, context, ...(contextual ? {selectedEvent} : {})};
    });
}

/** Reuse the actual host's unchanged creation prerequisite, without a root lookup or hypothetical future permission. */
function requirePreparedCreation(type: PermissionCreationResourceType, session: SessionLike): void {
    if (type === 'packing') packing.requirePackingCreation(session);
    else if (type === 'drivers') drivers.requireDriversCreation(session);
    else if (type === 'event') events.requireEventCreation(session);
    else activity.readActivityCreateContext(session);
}

/** Return actual minimal account choices only after host creation admission and fresh current Profile control. */
export async function searchPreparedCreationProfiles(type: PermissionCreationResourceType, session: SessionLike | ApiSessionAdmissionEvidence,
    query: string): Promise<EntityAdministratorProfileOptionsContract> {
    requirePreparedCreation(type, 'sessionId' in session ? session.identity : session);
    const choices = await searchPermissionCreationProfileCandidates(session, query);
    if (!contractValidator('EntityAdministratorProfileOptions')(choices)) throw new Error('Invalid creation candidate response');
    return choices;
}

/** Release the provisional upload on a definite precommit refusal and retain its path if commit may have been sent. */
function createWithPermissionHeader(file: Express.Multer.File | undefined, request: PermissionCreationFileRequest,
    prepare: PermissionCreationPreparation): Promise<EntityCreationResultContract> {
    checkNewImage(file);
    const headerPath = file?.path;
    let readyToCommit = false;

    /** Response preparation is the final fallible callback before the actual transaction may commit. */
    async function prepareReceipt(result: EntityCreationResultContract): Promise<void> {
        await prepare(result);
        readyToCommit = true;
    }

    /** A missing receipt proves this call never reached the database commit boundary. */
    function refuse(error: unknown): never {
        if (headerPath && !readyToCommit) removeImage(headerPath);
        throw error;
    }

    try {
        return createPermissionResource({...request(headerPath), prepare: prepareReceipt}).catch(refuse);
    } catch (error) {
        return refuse(error);
    }
}

/** Create actual Packing rows and normalized settings together; reply preparation failure rolls back both. */
export function createPreparedPacking(body: NormalizedPackingCreateInputContract, file: Express.Multer.File | undefined,
    admission: ApiSessionAdmissionEvidence, prepare: PermissionCreationPreparation): Promise<EntityCreationResultContract> {
    return createWithPermissionHeader(file, headerImg => {

        // Validate the complete submitted list and permission settings before their shared transaction.
        if (!contractValidator('NormalizedPackingCreateInput')(body)) throw new TypeError('Invalid prepared Packing creation');
        const input = structuredClone(body);
        return {resourceType: 'packing', eventId: input.eventId, admission, settings: input.permissions,
            insert: (manager, id, ownerId, event) => packing.createEntity(ownerId,
                {...input, headerImg, eventId: event?.id ?? null}, manager, 'versioned', id)};
    }, prepare);
}

/** Create the actual empty Drivers list with the same finite destination defaults and precommit preparation. */
export function createPreparedDrivers(body: NormalizedDriversCreateInputContract, file: Express.Multer.File | undefined,
    admission: ApiSessionAdmissionEvidence, prepare: PermissionCreationPreparation): Promise<EntityCreationResultContract> {
    return createWithPermissionHeader(file, headerImg => {

        // Retain the native empty-list creation and bind its header to the admitted destination.
        if (!contractValidator('NormalizedDriversCreateInput')(body)) throw new TypeError('Invalid prepared Drivers creation');
        const input = structuredClone(body);
        return {resourceType: 'drivers', eventId: input.eventId, admission, settings: input.permissions,
            insert: (manager, id, ownerId, event) => drivers.createEntity(ownerId,
                {...input, description: input.description ?? undefined, headerImg, eventId: event?.id}, manager, id)};
    }, prepare);
}

/** Retain Activity's actual date/time/slot decoder and root/child writer while final settings share its held transaction. */
export function createPreparedActivity(body: NormalizedActivityCreateInputContract, file: Express.Multer.File | undefined,
    admission: ApiSessionAdmissionEvidence, prepare: PermissionCreationPreparation): Promise<EntityCreationResultContract> {
    return createWithPermissionHeader(file, headerImg => {

        // Native slot decoding must finish before creating the plan and applying submitted permissions.
        if (!contractValidator('NormalizedActivityCreateInput')(body)) throw new TypeError('Invalid prepared Activity creation');
        const input = structuredClone(body);
        const parsed = activity.prepareActivityCreationInput(input, input.eventId, headerImg);
        return {resourceType: 'activity', eventId: input.eventId, admission, settings: input.permissions,
            insert: (manager, id, ownerId, event) => activity.createEntity(ownerId,
                {...parsed, eventId: event?.id}, undefined, manager, id)};
    }, prepare);
}

/** Prepare the actual native Event inputs and stage the root and selected audience settings in one commit. */
export function createPreparedEvent(body: NormalizedEventCreateInputContract, file: Express.Multer.File | undefined,
    admission: ApiSessionAdmissionEvidence, prepare: PermissionCreationPreparation): Promise<EntityCreationResultContract> {
    return createWithPermissionHeader(file, headerImg => {

        // Keep native Event inputs distinct from the settings stored by the shared initializer.
        if (!contractValidator('NormalizedEventCreateInput')(body)) throw new TypeError('Invalid prepared Event creation');
        const {permissions, ...fields} = structuredClone(body);
        const parsed = events.prepareEventCreationInput(fields, headerImg);
        return {resourceType: 'event', eventId: null, admission, settings: permissions,
            insert: (manager, id, ownerId) => events.createEntity(ownerId, parsed, manager, id)};
    }, prepare);
}
