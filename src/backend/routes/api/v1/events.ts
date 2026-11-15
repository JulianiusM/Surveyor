
/** Compose generated Event JSON endpoints around shared guest, administration, header and archive transports.
 * Capture the actor and validate each declared operation before calling its controller. Protected baselines
 * retain their edit headers, metadata prepares its generated result before commit, and irreversible child deletion
 * prepares its invariant receipt before entry. Child URLs retain explicit Event/view scope without granting
 * child ownership or duplicating attendance, lifecycle or permission persistence rules. */

import type {EventMetadataContract} from '../../../../types/shared/ApiSchemas';
import type {EventChildType} from '../../../../types/server/EventTypes';
import type {EntityDetailView} from '../../../../types/server/GuestFlowTypes';
import {Router} from 'express';

import * as eventApi from '../../../controller/eventController';
import {createGuestFlowApiRouter, createGuestFlowGuestRouter} from '../../../middleware/guestFlowFactory';
import {eventFlow} from '../../eventFlow';
import {requireApiContext} from '../../../modules/api/session';
import {
    prepareValidatedJson, sendPreparedJson, sendValidatedJson, validateOperationRequest,
} from '../../../modules/api/transport';
import {asyncHandler} from '../../../modules/lib/transport/asyncHandler';
import {
    createEntityAdminApiRouter, createEntityArchiveApiRouter, createUserSearchApiRouter,
} from '../../../middleware/adminApiFactory';
import {createEntityHeaderUpdateRouter} from '../../../middleware/entityHeaderUpdateHandler';
import financeRouter from './finance';

const router = Router();

router.use('/:eventId/finance', financeRouter);
router.use(createGuestFlowApiRouter(eventFlow));

/** Prepare the invariant completion before entering an irreversible shared delete. */
router.delete('/:eventId/things-to-do/:entityType/:entityId', asyncHandler(async function deleteEventChild(req, res) {
    const actor = await requireApiContext(req, res, true);
    validateOperationRequest(req, 'deleteEventChild');
    const reply = prepareValidatedJson(req, 'deleteEventChild', 200, {changed: true});
    await eventApi.deleteEventChild(String(req.params.eventId), req.params.entityType as EventChildType,
        String(req.params.entityId), actor, req.query.view as EntityDetailView | undefined);
    sendPreparedJson(req, res, reply);
}));

/** Deliver only the actor's currently editable Event fields, retaining the baseline token as its edit header. */
router.get('/:eventId/metadata', asyncHandler(async function getEventMetadata(req, res) {
    const actor = await requireApiContext(req, res);
    validateOperationRequest(req, 'getEventMetadata');
    const result = await eventApi.readEventMetadata(String(req.params.eventId), actor);
    sendValidatedJson(req, res, 'getEventMetadata', 200, result, result.editToken);
}));

/** Validate the normalized sparse patch and prepare its response/edit header within the controller's locked write. */
router.patch('/:eventId/metadata', asyncHandler(async function updateEventMetadata(req, res) {
    const actor = await requireApiContext(req, res);
    validateOperationRequest(req, 'updateEventMetadata', eventApi.normalizeEventMetadataPatch);

    /** Capture the generated wire shape and edit header before its transaction commits. */
    function prepareMetadata(result: EventMetadataContract) {
        return {reply: prepareValidatedJson(req, 'updateEventMetadata', 200, result), etag: result.editToken};
    }
    const prepared = await eventApi.patchEventMetadata(String(req.params.eventId), req.body, req.get('If-Match'), actor, prepareMetadata);
    res.set('ETag', prepared.etag);
    sendPreparedJson(req, res, prepared.reply);
}));

/** Deliver admitted settings/actions for an existing Profile; the controller selects protected field/access families. */
router.get('/:eventId/settings', asyncHandler(async function getEventSettings(req, res) {
    const actor = await requireApiContext(req, res, true);
    validateOperationRequest(req, 'getEventSettings');
    const result = await eventApi.readEventSettings(String(req.params.eventId), actor);
    sendValidatedJson(req, res, 'getEventSettings', 200, result);
}));

/** Save the captured Profile's validated attendance through shared capacity/deadline/dietary and token-consumption rules. */
router.put('/:eventId/registration', asyncHandler(async function saveEventRegistration(req, res) {
    const actor = await requireApiContext(req, res, true);
    validateOperationRequest(req, 'saveEventRegistration');
    const result = await eventApi.saveEventRegistration(String(req.params.eventId), req.body, actor);
    sendValidatedJson(req, res, 'saveEventRegistration', 200, result);
}));

/** Cancel only the captured Profile's attendance through its separate post-deadline policy; no organizer authority is inferred. */
router.delete('/:eventId/registration', asyncHandler(async function cancelEventRegistration(req, res) {
    const actor = await requireApiContext(req, res, true);
    validateOperationRequest(req, 'cancelEventRegistration');
    const result = await eventApi.cancelEventRegistration(String(req.params.eventId), actor);
    sendValidatedJson(req, res, 'cancelEventRegistration', 200, result);
}));

/** Return the independently admitted participant/totals projection without borrowing Event page entry as information authority. */
router.get('/:eventId/participants', asyncHandler(async function getEventParticipants(req, res) {
    const actor = await requireApiContext(req, res);
    validateOperationRequest(req, 'getEventParticipants');
    const result = await eventApi.readEventParticipants(String(req.params.eventId), actor);
    sendValidatedJson(req, res, 'getEventParticipants', 200, result);
}));

/** Validate an organizer's Event-scoped attendance-date edit and delegate shared date-window admission/persistence. */
router.patch('/:eventId/registrations/:registrationId', asyncHandler(async function updateEventRegistrationDates(req, res) {
    const actor = await requireApiContext(req, res);
    validateOperationRequest(req, 'updateEventRegistrationDates');
    const result = await eventApi.editEventRegistration(String(req.params.eventId), String(req.params.registrationId), req.body, actor);
    sendValidatedJson(req, res, 'updateEventRegistrationDates', 200, result);
}));

/** Remove the named Event registration after independent management admission, retaining the controller's missing-row result. */
router.delete('/:eventId/registrations/:registrationId', asyncHandler(async function removeEventRegistration(req, res) {
    const actor = await requireApiContext(req, res);
    validateOperationRequest(req, 'removeEventRegistration');
    const result = await eventApi.removeEventRegistration(String(req.params.eventId), String(req.params.registrationId), actor);
    sendValidatedJson(req, res, 'removeEventRegistration', 200, result);
}));

/** Deliver manager-only deadline-link bearer values and saved lifecycle evidence; reading consumes no link use. */
router.get('/:eventId/links', asyncHandler(async function listEventRegistrationLinks(req, res) {
    const actor = await requireApiContext(req, res);
    validateOperationRequest(req, 'listEventRegistrationLinks');
    const result = await eventApi.readEventRegistrationLinks(String(req.params.eventId), actor);
    sendValidatedJson(req, res, 'listEventRegistrationLinks', 200, result);
}));

/** Issue the validated finite deadline link through the controller's account and Event-management checks. */
router.post('/:eventId/links', asyncHandler(async function createEventRegistrationLink(req, res) {
    const actor = await requireApiContext(req, res);
    validateOperationRequest(req, 'createEventRegistrationLink');
    const result = await eventApi.addEventRegistrationLink(String(req.params.eventId), req.body, actor);
    sendValidatedJson(req, res, 'createEventRegistrationLink', 200, result);
}));

/** Revoke the named Event's deadline link through its management owner without changing saved attendance. */
router.delete('/:eventId/links/:linkId', asyncHandler(async function revokeEventRegistrationLink(req, res) {
    const actor = await requireApiContext(req, res);
    validateOperationRequest(req, 'revokeEventRegistrationLink');
    const result = await eventApi.revokeEventRegistrationLink(String(req.params.eventId), String(req.params.linkId), actor);
    sendValidatedJson(req, res, 'revokeEventRegistrationLink', 200, result);
}));

/** Read related cards for the explicit Event detail/admin view, retaining membership and each child's lifecycle presentation. */
router.get('/:eventId/things-to-do', asyncHandler(async function getEventThingsToDo(req, res) {
    const actor = await requireApiContext(req, res, true);
    validateOperationRequest(req, 'getEventThingsToDo');
    const result = await eventApi.readEventThingsToDo(String(req.params.eventId), actor, req.query.view as EntityDetailView | undefined);
    sendValidatedJson(req, res, 'getEventThingsToDo', 200, result);
}));

/** Return the method-admitted audience defaults and comparison header without requiring broader settings-page admission. */
router.get('/:eventId/default-permissions', asyncHandler(async function getEventDefaultsBaseline(req, res) {
    const actor = await requireApiContext(req, res);
    validateOperationRequest(req, 'getEventDefaultsBaseline');
    const result = await eventApi.readEventDefaultsBaseline(String(req.params.eventId), actor);
    sendValidatedJson(req, res, 'getEventDefaultsBaseline', 200, result, result.editToken);
}));

/** Pass validated sparse audience defaults and If-Match to the shared locked administration owner. */
router.put('/:eventId/default-permissions', asyncHandler(async function updateEventDefaults(req, res) {
    const actor = await requireApiContext(req, res);
    validateOperationRequest(req, 'updateEventDefaults');
    const result = await eventApi.updateEventDefaults(String(req.params.eventId), req.body, actor, req.get('If-Match'));
    sendValidatedJson(req, res, 'updateEventDefaults', 200, result);
}));

createEntityAdminApiRouter<'event'>(router, {
    entityType: 'event', parameter: 'eventId',
    baseline: {operation: 'getEventAdminBaseline', requireProfile: false,

        /** Read one admitted administrator baseline and expose only its edit token as the generated response header. */
        async read({id, profileId, actor}) {
            const data = await eventApi.readEventAdminBaseline(id, profileId, actor);
            return {data, etag: data.editToken};
        }},
    add: {operation: 'addEventAdmin', requireProfile: false, delivery: 'result',

        /** Add the selected administrator through the same reviewed-mask owner used by existing-member edits. */
        async execute({id, body, actor, ifMatch}) {
            return {data: await eventApi.setEventAdmin(id, body.profileId, body.mask, actor, ifMatch)};
        }},
    update: {operation: 'updateEventAdmin', requireProfile: false, delivery: 'result',

        /** Apply the selected administrator's validated mask under current method authority and comparison evidence. */
        async execute({id, profileId, body, actor, ifMatch}) {
            return {data: await eventApi.setEventAdmin(id, profileId, body.mask, actor, ifMatch)};
        }},
    remove: {operation: 'deleteEventAdmin', requireProfile: false, delivery: 'result',

        /** Request reviewed administrator removal with null, retaining the shared owner's current-row decision. */
        async execute({id, profileId, actor, ifMatch}) {
            return {data: await eventApi.setEventAdmin(id, profileId, null, actor, ifMatch)};
        }},
});

/** Return method-only header comparison evidence without serving protected image bytes or other settings fields. */
router.get('/:eventId/header/edit-baseline', asyncHandler(async function getEventHeaderBaseline(req, res) {
    const actor = await requireApiContext(req, res);
    validateOperationRequest(req, 'getEventHeaderBaseline');
    const result = await eventApi.readEventHeaderBaseline(String(req.params.eventId), actor);
    sendValidatedJson(req, res, 'getEventHeaderBaseline', 200, result, result.editToken);
}));

createEntityHeaderUpdateRouter(router, {
    parameter: 'eventId', uploadOperation: 'uploadEventHeader', deleteOperation: 'deleteEventHeader',
    requireProfile: false, admitUpload: eventApi.readEventHeaderBaseline,
    command: {
        receipt: 'after-write',

        /** Pass the admitted optional upload and reviewed token to the shared image/reference completion owner. */
        execute({id, file, actor, ifMatch}) {
            return eventApi.setEventHeader(id, file, actor, ifMatch);
        },
    },
});

createEntityArchiveApiRouter<'event'>(router, {
    entityType: 'event', parameter: 'eventId',
    archive: {operation: 'archiveEvent', requireProfile: true, delivery: 'result',

        /** Archive through the existing lifecycle transaction and return its prepared result. */
        async execute({id, actor}) { return {data: await eventApi.setEventArchived(id, true, actor)}; }},
    restore: {operation: 'restoreEvent', requireProfile: true, delivery: 'result',

        /** Restore through the same lifecycle owner, preserving its independent restore admission. */
        async execute({id, actor}) { return {data: await eventApi.setEventArchived(id, false, actor)}; }},
    automatic: {operation: 'setEventAutomaticArchival', requireProfile: true, delivery: 'result',

        /** Set automatic archival policy without converting scheduling into an immediate archive/restore command. */
        async execute({id, body, actor}) { return {data: await eventApi.setEventAutomaticArchival(id, body, actor)}; }},
});

createUserSearchApiRouter<'event'>(router, {
    entityType: 'event', parameter: 'eventId',
    search: {operation: 'searchEventProfiles', requireProfile: false,

        /** Search safe account-profile options only after the Event controller's permission-management admission. */
        async read({id, query, actor}) {
            return {data: await eventApi.searchEventProfiles(id, String(query.q ?? ''), actor)};
        }},
});

/** Archive a selected child through shared lifecycle policy with current Event/view containment rechecked before commit. */
router.post('/:eventId/things-to-do/:entityType/:entityId/archive', asyncHandler(async function archiveEventChild(req, res) {
    const actor = await requireApiContext(req, res, true);
    validateOperationRequest(req, 'archiveEventChild');
    const result = await eventApi.setEventChildArchived(String(req.params.eventId), req.params.entityType as EventChildType,
        String(req.params.entityId), true, actor, req.query.view as EntityDetailView | undefined);
    sendValidatedJson(req, res, 'archiveEventChild', 200, result);
}));

/** Restore a selected child while retaining Event host scope and the child's independent restore authority. */
router.post('/:eventId/things-to-do/:entityType/:entityId/restore', asyncHandler(async function restoreEventChild(req, res) {
    const actor = await requireApiContext(req, res, true);
    validateOperationRequest(req, 'restoreEventChild');
    const result = await eventApi.setEventChildArchived(String(req.params.eventId), req.params.entityType as EventChildType,
        String(req.params.entityId), false, actor, req.query.view as EntityDetailView | undefined);
    sendValidatedJson(req, res, 'restoreEventChild', 200, result);
}));

/** Change the scoped child's automation policy through its existing lifecycle owner and current Event/view checks. */
router.put('/:eventId/things-to-do/:entityType/:entityId/automatic-archive', asyncHandler(async function setEventChildAutomaticArchival(req, res) {
    const actor = await requireApiContext(req, res, true);
    validateOperationRequest(req, 'setEventChildAutomaticArchival');
    const result = await eventApi.setEventChildAutomaticArchival(String(req.params.eventId), req.params.entityType as EventChildType,
        String(req.params.entityId), req.body, actor, req.query.view as EntityDetailView | undefined);
    sendValidatedJson(req, res, 'setEventChildAutomaticArchival', 200, result);
}));

router.use(createGuestFlowGuestRouter(eventFlow));

export default router;
