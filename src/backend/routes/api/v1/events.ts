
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
import {createGuestFlowGuestRouter, createPermissionCreationApiRouter, createPreparedOrdinaryApiRouter} from '../../../middleware/guestFlowFactory';
import {eventFlow} from '../../eventFlow';
import {captureApiSessionAdmission, requireApiContext} from '../../../modules/api/session';
import {
    executePreparedJson, prepareValidatedJson, sendPreparedJson, sendValidatedJson, validateOperationRequest,
} from '../../../modules/api/transport';
import {asyncHandler} from '../../../modules/lib/transport/asyncHandler';
import {requestLocale} from '../../../modules/lib/transport/http';
import {ApiProblem} from '../../../modules/api/errors';
import {ordinaryPermissionSession} from '../../../modules/permissions/reading/reading';
import {readPermissionEventOrganizerEntry, readPermissionEventOrganizerView, readPermissionEventParticipantsView, readPermissionEventSettings,
    readPermissionEventThingsToDo} from '../../../modules/event/reading/reading';
import {createPermissionEventDeadlineLink, readPermissionEventDeadlineLinks, readPermissionEventRegistrationDates,
    revokePermissionEventDeadlineLink, savePermissionEventRegistrationDates} from '../../../modules/event/participation/registration';
import {readPermissionEventMetadata, saveCurrentPermissionEventMetadata} from '../../../modules/event/management/metadata';
import {canonicalUuid} from '../../../../common/lib/uuid';
import {createEntityArchiveApiRouter, prepareArchivalAcknowledgement} from '../../../middleware/adminApiFactory';
import {createEntityHeaderUpdateRouter} from '../../../middleware/entityHeaderUpdateHandler';
import {readPermissionHeaderBaseline, savePermissionHeader} from '../../../modules/entityHeader';
import {archivePermissionEntity, restorePermissionEntity, setPermissionAutomaticArchival} from '../../../modules/entityArchival';
import {createPreparedEventFinanceRouter} from './finance';

const eventHeaderBaselinePath = '/:eventId/header/edit-baseline';

/** Assemble the canonical Event API around its guarded permission and business owners. */
export function createPreparedEventApiRouter(): Router {
    const prepared = Router();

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

    /** Deliver the same independently qualified cards in the admitted Event view. */
    prepared.get('/:eventId/things-to-do', asyncHandler(async function permittedCards(req, res) {
        const admission = captureApiSessionAdmission(req);
        const actor = await requireApiContext(req, res);
        validateOperationRequest(req, 'getEventThingsToDo');
        const result = await readPermissionEventThingsToDo(String(req.params.eventId), ordinaryPermissionSession(actor, admission),
            req.query.view === 'admin');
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

    /** Read the current Event's existing Settings panels under their normalized authority. */
    prepared.get('/:eventId/settings', asyncHandler(async function getSettings(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'getEventSettings');
        const result = await readPermissionEventSettings(String(req.params.eventId), admission);
        sendValidatedJson(req, res, 'getEventSettings', 200, result);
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
    bindPreparedEventChildCommands(prepared);
    prepared.use('/:eventId/finance', createPreparedEventFinanceRouter());

    // Guest identity retains its existing dedicated paths; ordinary reads use the shared permission source.
    prepared.use(createGuestFlowGuestRouter(eventFlow));
    prepared.use(createPermissionCreationApiRouter(eventFlow));
    prepared.use(createPreparedOrdinaryApiRouter(eventFlow, readPermissionEventOrganizerEntry));
    return prepared;
}

/** Keep the existing metadata wire fields without adding a new preview or acknowledgement to the form. */
function permissionMetadataResult(id: string, baseline: PermissionEventMetadataBaseline): EventMetadataContract {
    return {id, ...baseline, editableFields: Object.keys(baseline.values) as EventMetadataContract['editableFields']};
}

/** Bind the Event root lifecycle and header operation to their existing paths and held authority owners. */
function bindPreparedEventRootCommands(router: Router): void {
    router.delete('/:eventId', asyncHandler(async function deletePreparedEvent(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'deleteEvent');

        // Prepare the invariant receipt before the shared Event owner deletes any records.
        const reply = prepareValidatedJson(req, 'deleteEvent', 200, {changed: true});
        await eventApi.removePreparedEvent(String(req.params.eventId), admission);
        sendPreparedJson(req, res, reply);
    }));

    createEntityArchiveApiRouter<'event'>(router, {
        entityType: 'event', parameter: 'eventId',
        archive: {operation: 'archiveEvent', requireProfile: false, captureOriginalSession: true, delivery: 'controller',

            /** Archive this actual Event under its original Session and prepare the receipt before commit. */
            async execute({id, originalSession}, prepare) {
                await archivePermissionEntity({type: 'event', id}, requireOriginalEventSession(originalSession),
                    prepareArchivalAcknowledgement(prepare));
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
                    body, requireOriginalEventSession(originalSession), prepareArchivalAcknowledgement(prepare));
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

/** Bind the existing hosted child URLs to current Session and independently guarded child lifecycle owners. */
function bindPreparedEventChildCommands(router: Router): void {
    const path = '/:eventId/things-to-do/:entityType/:entityId';
    router.delete(path, asyncHandler(async function deletePreparedEventChild(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'deleteEventChild');

        // Prepare the invariant receipt before deleting the selected source.
        const reply = prepareValidatedJson(req, 'deleteEventChild', 200, {changed: true});
        await eventApi.deletePreparedEventChild(String(req.params.eventId), req.params.entityType as EventChildType,
            String(req.params.entityId), admission, req.query.view as EntityDetailView | undefined);
        sendPreparedJson(req, res, reply);
    }));

    // Both direct marker operations use the same Event scope, request shape and prepared receipt.
    for (const [suffix, operation] of [['archive', 'archiveEventChild'], ['restore', 'restoreEventChild']] as const) {
        router.post(`${path}/${suffix}`, asyncHandler(async function changePreparedEventChildArchive(req, res) {
            const admission = captureApiSessionAdmission(req);
            await requireApiContext(req, res);
            validateOperationRequest(req, operation);

            // The child writer prepares the public acknowledgement while its transaction can still roll back.
            const {prepared} = await executePreparedJson(
                (result: MutationResultContract) => prepareValidatedJson(req, operation, 200, result),
                prepare => eventApi.setPreparedEventChildArchived(String(req.params.eventId), req.params.entityType as EventChildType,
                    String(req.params.entityId), suffix === 'archive', admission, req.query.view as EntityDetailView | undefined,
                    suffix === 'archive' ? prepareArchivalAcknowledgement(prepare) : prepare));
            if (!prepared) throw new ApiProblem('INTERNAL_ERROR');
            sendPreparedJson(req, res, prepared);
        }));
    }

    /** Retain the native scheduling response and reject unsupported linked-child schedules through its writer. */
    router.put(`${path}/automatic-archive`, asyncHandler(async function setPreparedEventChildAutomaticArchive(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'setEventChildAutomaticArchival');

        // The held source qualifies the host, child and schedule before preparing the reply.
        const {prepared} = await executePreparedJson(
            (result: MutationResultContract) => prepareValidatedJson(req, 'setEventChildAutomaticArchival', 200, result),
            prepare => eventApi.setPreparedEventChildAutomaticArchival(String(req.params.eventId), req.params.entityType as EventChildType,
                String(req.params.entityId), req.body, admission, req.query.view as EntityDetailView | undefined, prepare));
        if (!prepared) throw new ApiProblem('INTERNAL_ERROR');
        sendPreparedJson(req, res, prepared);
    }));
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

    /** Inspect only this visible registered attendee under the original Session and current Event grants. */
    router.get('/:eventId/registrations/:registrationId/contributions', asyncHandler(async function getParticipantContributions(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'getPreparedEventParticipantContributions');
        const result = await eventApi.readPreparedEventParticipantContributions(String(req.params.eventId),
            String(req.params.registrationId), admission, requestLocale(req));
        sendValidatedJson(req, res, 'getPreparedEventParticipantContributions', 200, result);
    }));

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

export default createPreparedEventApiRouter();
