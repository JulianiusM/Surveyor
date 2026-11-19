
/** Compose generated Event JSON endpoints around shared guest, administration, header and archive transports.
 * Capture the actor and validate each declared operation before calling its controller. Protected baselines
 * retain their edit headers, metadata prepares its generated result before commit, and irreversible child deletion
 * prepares its invariant receipt before entry. Child URLs retain explicit Event/view scope without granting
 * child ownership or duplicating attendance, lifecycle or permission persistence rules. */

import type {EventCreatedRegistrationLinkContract, EventMetadataContract, EventRegistrationDateBaselineContract, MutationResultContract} from '../../../../types/shared/ApiSchemas';
import type {PreparedApiJsonResponse} from '../../../../types/shared/ApiTypes';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {EventChildType, PermissionEventMetadataBaseline} from '../../../../types/server/EventTypes';
import type {EntityDetailView} from '../../../../types/server/GuestFlowTypes';
import {Router} from 'express';

import * as eventApi from '../../../controller/eventController';
import {createGuestFlowApiRouter, createGuestFlowGuestRouter, createPreparedOrdinaryApiRouter} from '../../../middleware/guestFlowFactory';
import {eventFlow} from '../../eventFlow';
import {captureApiSessionAdmission, requireApiContext} from '../../../modules/api/session';
import {
    executePreparedJson, prepareValidatedJson, sendPreparedJson, sendValidatedJson, validateOperationRequest,
} from '../../../modules/api/transport';
import {asyncHandler} from '../../../modules/lib/transport/asyncHandler';
import {requestLocale} from '../../../modules/lib/transport/http';
import {ApiProblem} from '../../../modules/api/errors';
import {ordinaryPermissionSession} from '../../../modules/permissions/reading/reading';
import {readPermissionEventOrganizerEntry, readPermissionEventOrganizerView, readPermissionEventParticipantsView,
    readPermissionEventThingsToDo} from '../../../modules/event/reading/reading';
import {createPermissionEventDeadlineLink, readPermissionEventDeadlineLinks, readPermissionEventRegistrationDates,
    revokePermissionEventDeadlineLink, savePermissionEventRegistrationDates} from '../../../modules/event/participation/registration';
import {readPermissionEventMetadata, saveCurrentPermissionEventMetadata} from '../../../modules/event/management/metadata';
import {canonicalUuid} from '../../../../common/lib/uuid';
import {
    createEntityAdminApiRouter, createEntityArchiveApiRouter, createUserSearchApiRouter,
} from '../../../middleware/adminApiFactory';
import {createEntityHeaderUpdateRouter} from '../../../middleware/entityHeaderUpdateHandler';
import {readPermissionHeaderBaseline, savePermissionHeader} from '../../../modules/entityHeader';
import {archivePermissionEntity, restorePermissionEntity, setPermissionAutomaticArchival} from '../../../modules/entityArchival';
import financeRouter, {createPreparedEventOrganizerFinanceRouter} from './finance';

const eventHeaderBaselinePath = '/:eventId/header/edit-baseline';

/** Assemble the selected normalized Event operations for an explicitly prepared host. The live router never mounts it. */
export function createPreparedEventApiRouter(): Router {
    const prepared = Router();

    /** Compose organizer entry with the established ordinary entry for other intents. */
    prepared.get('/:eventId/entry', asyncHandler(async function organizerEntry(req, res, next) {
        if (req.query.view !== 'admin') return next();
        const admission = captureApiSessionAdmission(req);
        const actor = await requireApiContext(req, res);
        validateOperationRequest(req, 'getEventResourceEntry');
        const result = await readPermissionEventOrganizerEntry(String(req.params.eventId), ordinaryPermissionSession(actor, admission));
        sendValidatedJson(req, res, 'getEventResourceEntry', 200, result);
    }));

    /** Require the same current organizer authority on direct detail, without trusting the prior entry response. */
    prepared.get('/:eventId', asyncHandler(async function organizerDetail(req, res, next) {
        if (req.query.view !== 'admin') return next();
        const admission = captureApiSessionAdmission(req);
        const actor = await requireApiContext(req, res);
        validateOperationRequest(req, 'getEvent');
        const result = await readPermissionEventOrganizerView(String(req.params.eventId), ordinaryPermissionSession(actor, admission));
        sendValidatedJson(req, res, 'getEvent', 200, result);
    }));

    /** Send only independently admitted roster information on the established wire contract. */
    prepared.get('/:eventId/participants', asyncHandler(async function participants(req, res) {
        const admission = captureApiSessionAdmission(req);
        const actor = await requireApiContext(req, res);
        validateOperationRequest(req, 'getEventParticipants');
        const result = await readPermissionEventParticipantsView(String(req.params.eventId), ordinaryPermissionSession(actor, admission));
        sendValidatedJson(req, res, 'getEventParticipants', 200, result);
    }));

    /** Keep the existing default/detail cards distinct from organizer connection context. */
    prepared.get('/:eventId/things-to-do', asyncHandler(async function ordinaryCards(req, res) {
        const admission = captureApiSessionAdmission(req);
        const actor = await requireApiContext(req, res);
        validateOperationRequest(req, 'getEventThingsToDo');
        if (req.query.view === 'admin') throw new ApiProblem('FORBIDDEN');
        const result = await readPermissionEventThingsToDo(String(req.params.eventId), ordinaryPermissionSession(actor, admission));
        sendValidatedJson(req, res, 'getEventThingsToDo', 200, result);
    }));

    /** Read only currently editable fields and the exact comparison token on the existing Settings endpoint. */
    prepared.get('/:eventId/metadata', asyncHandler(async function getMetadata(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'getEventMetadata');
        const id = canonicalUuid(String(req.params.eventId));
        const baseline = await readPermissionEventMetadata(id, admission);
        sendValidatedJson(req, res, 'getEventMetadata', 200, permissionMetadataResult(id, baseline), baseline.editToken);
    }));

    /** Retain direct Save and If-Match on the current form while using the prepared field permissions. */
    prepared.patch('/:eventId/metadata', asyncHandler(async function updateMetadata(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'updateEventMetadata', eventApi.normalizeEventMetadataPatch);
        const id = canonicalUuid(String(req.params.eventId));

        // Validate the existing form's saved response while the guarded metadata transaction can still roll back.
        const {operationResult, prepared: reply} = await executePreparedJson(
            (result: PermissionEventMetadataBaseline) => prepareValidatedJson(req, 'updateEventMetadata', 200, permissionMetadataResult(id, result)),
            prepare => saveCurrentPermissionEventMetadata(id, req.body, req.get('If-Match'), admission, prepare));
        if (!reply) throw new ApiProblem('INTERNAL_ERROR');
        res.set('ETag', operationResult.editToken);
        sendPreparedJson(req, res, reply);
    }));

    // Date correction and consequence review are mounted only by this explicitly prepared Event router.
    bindPreparedAttendance(prepared);
    bindPreparedDeadlineLinks(prepared);
    bindPreparedEventRootCommands(prepared);
    prepared.use('/:eventId/finance', createPreparedEventOrganizerFinanceRouter());

    // The shared reader remains the sole prepared ordinary entry, detail and binary source owner.
    prepared.use(createPreparedOrdinaryApiRouter(eventFlow));
    return prepared;
}

/** Keep the existing metadata wire fields without adding a new preview or acknowledgement to the form. */
function permissionMetadataResult(id: string, baseline: PermissionEventMetadataBaseline): EventMetadataContract {
    return {id, ...baseline, editableFields: Object.keys(baseline.values) as EventMetadataContract['editableFields']};
}

/** Bind the Event root lifecycle and header operation to their existing paths and held authority owners. */
function bindPreparedEventRootCommands(router: Router): void {
    createEntityArchiveApiRouter<'event'>(router, {
        entityType: 'event', parameter: 'eventId',
        archive: {operation: 'archiveEvent', requireProfile: false, captureOriginalSession: true, delivery: 'controller',

            /** Archive this actual Event under its original Session and prepare the receipt before commit. */
            async execute({id, originalSession}, prepare) {
                await archivePermissionEntity({type: 'event', id}, requireOriginalEventSession(originalSession), prepare);
            }},
        restore: {operation: 'restoreEvent', requireProfile: false, captureOriginalSession: true, delivery: 'controller',

            /** Restore the stored Event through its existing lifecycle and original Session authority. */
            async execute({id, originalSession}, prepare) {
                await restorePermissionEntity({type: 'event', id}, requireOriginalEventSession(originalSession), prepare);
            }},
        automatic: {operation: 'setEventAutomaticArchival', requireProfile: false, captureOriginalSession: true, delivery: 'controller',

            /** Change only the Event's automatic archive setting under the original held authorization. */
            async execute({id, body, originalSession}, prepare) {
                await setPermissionAutomaticArchival({type: 'event', id},
                    body, requireOriginalEventSession(originalSession), prepare);
            }},
    });

    /** Return header-only comparison evidence under current header edit authority and the original Session. */
    router.get(eventHeaderBaselinePath, asyncHandler(async function getPreparedEventHeaderBaseline(req, res) {
        const originalSession = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'getEventHeaderBaseline');
        const result = await readPermissionHeaderBaseline('event', String(req.params.eventId), originalSession);
        sendValidatedJson(req, res, 'getEventHeaderBaseline', 200, result, result.editToken);
    }));

    createEntityHeaderUpdateRouter(router, {
        parameter: 'eventId', uploadOperation: 'uploadEventHeader', deleteOperation: 'deleteEventHeader',
        requireProfile: false, captureOriginalSession: true,

        /** Reuse the current header authorization preflight before accepting a prepared upload. */
        admitUpload(id, _actor, originalSession) {
            return readPermissionHeaderBaseline('event', id, requireOriginalEventSession(originalSession));
        },
        command: {
            receipt: 'controller',

            /** Recheck the original Session and reviewed token on the writer's transaction before preparing its result. */
            execute({id, file, ifMatch, originalSession}, prepare) {
                return savePermissionHeader('event', id, file, ifMatch, requireOriginalEventSession(originalSession), prepare);
            },
        },
    });
}

/** Refuse a prepared command without its required factory-captured stored Session evidence. */
function requireOriginalEventSession(originalSession: ApiSessionAdmissionEvidence | undefined): ApiSessionAdmissionEvidence {
    if (!originalSession) throw new ApiProblem('INTERNAL_ERROR');
    return originalSession;
}

/** Bind the prepared native deadline-link controls to the existing generated paths. */
function bindPreparedDeadlineLinks(router: Router): void {
    const path = '/:eventId/links';

    /** Read the current coordinator's bounded link terms through the existing management owner. */
    router.get(path, asyncHandler(async function listDeadlineLinks(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'listEventRegistrationLinks');
        const {items} = await readPermissionEventDeadlineLinks(String(req.params.eventId), admission);
        sendValidatedJson(req, res, 'listEventRegistrationLinks', 200, {projection: 'management', items});
    }));

    /** Issue an account-attributed deadline link and prepare its original finite receipt before commit. */
    router.post(path, asyncHandler(async function issueDeadlineLink(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'createEventRegistrationLink');

        // Serialize the issued token while creation can still roll back.
        const {prepared} = await executePreparedJson(
            (result: EventCreatedRegistrationLinkContract) => prepareValidatedJson(req, 'createEventRegistrationLink', 200, result),
            prepare => createPermissionEventDeadlineLink(String(req.params.eventId), req.body, admission, prepare));
        if (!prepared) throw new ApiProblem('INTERNAL_ERROR');
        sendPreparedJson(req, res, prepared);
    }));

    /** Revoke only the selected current Event link and deliver its checked desired-state receipt. */
    router.delete(`${path}/:linkId`, asyncHandler(async function revokeDeadlineLink(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'revokeEventRegistrationLink');

        // Prepare the selected Event's revoke result before releasing its lock.
        const {prepared} = await executePreparedJson(
            (result: MutationResultContract) => prepareValidatedJson(req, 'revokeEventRegistrationLink', 200, result),
            prepare => revokePermissionEventDeadlineLink(String(req.params.eventId), String(req.params.linkId), admission, prepare));
        if (!prepared) throw new ApiProblem('INTERNAL_ERROR');
        sendPreparedJson(req, res, prepared);
    }));
}

/** Bind exact attendance actions to generated transport without changing the current live commands. */
function bindPreparedAttendance(router: Router): void {
    const datesPath = '/:eventId/registrations/:registrationId/dates';
    const reviewPath = '/:eventId/registration/review';

    /** Read the selected current dates and return the existing baseline as both payload evidence and ETag. */
    router.get(datesPath, asyncHandler(async function getDates(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'getPreparedEventRegistrationDates');
        const result = await readPermissionEventRegistrationDates(String(req.params.eventId),
            requireRegistrationDateId(String(req.params.registrationId)), admission);
        sendValidatedJson(req, res, 'getPreparedEventRegistrationDates', 200, result, result.editToken);
    }));

    /** Replace the selected dates only against the supplied baseline, preparing the receipt before commit. */
    router.patch(datesPath, asyncHandler(async function confirmDates(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'updatePreparedEventRegistrationDates');
        let reply: PreparedApiJsonResponse | undefined;

        /** Validate and serialize the accepted comparison result inside the existing write boundary. */
        function prepare(result: EventRegistrationDateBaselineContract): void {
            reply = prepareValidatedJson(req, 'updatePreparedEventRegistrationDates', 200, result);
        }
        const result = await savePermissionEventRegistrationDates(String(req.params.eventId),
            requireRegistrationDateId(String(req.params.registrationId)), req.body, req.get('If-Match'), admission, prepare);
        if (!reply) throw new ApiProblem('INTERNAL_ERROR');
        res.set('ETag', result.editToken);
        sendPreparedJson(req, res, reply);
    }));

    /** Preview the actual source action without saving attendance or spending an optional bypass use. */
    router.post(reviewPath, asyncHandler(async function reviewRegistration(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'reviewPreparedEventRegistration');
        const result = await eventApi.reviewPreparedEventRegistrationChange(String(req.params.eventId), admission,
            req.body, requestLocale(req));
        sendValidatedJson(req, res, 'reviewPreparedEventRegistration', 200, result);
    }));

    /** Apply the same submitted action only with its explicit current consequence acknowledgement. */
    router.patch(reviewPath, asyncHandler(async function confirmRegistration(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'confirmPreparedEventRegistration');
        let reply: PreparedApiJsonResponse | undefined;

        /** Prepare only the finite result, before the guarded registration transaction commits. */
        function prepare(result: MutationResultContract): void {
            reply = prepareValidatedJson(req, 'confirmPreparedEventRegistration', 200, result);
        }
        await eventApi.savePreparedEventRegistrationChange(String(req.params.eventId), admission, req.body.command,
            req.body.acknowledgement, requestLocale(req), prepare);
        if (!reply) throw new ApiProblem('INTERNAL_ERROR');
        sendPreparedJson(req, res, reply);
    }));
}

/** Convert only an exact numeric URL handle after the generated grammar has been checked. */
function requireRegistrationDateId(value: string): number {
    const id = Number(value);
    if (!Number.isSafeInteger(id)) throw new ApiProblem('VALIDATION_FAILED');
    return id;
}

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
router.get(eventHeaderBaselinePath, asyncHandler(async function getEventHeaderBaseline(req, res) {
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
