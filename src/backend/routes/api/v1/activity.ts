/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0.
 */

/**
 * Adapts Activity reads and commands to generated version-one contracts and shared route factories.
 * Controllers and feature modules retain authority, workload, warnings and transaction policy.
 * Guarded writers prepare acknowledgements before commit. Recommendation application prepares finite
 * result variants inside its assignment transaction. Recovery reads and job polling dispatch no work.
 */

import type {ActivitySimpleMutationOperation, PreparedActivityMutationExecution,
    RecommendationGenerationOutcome} from '../../../../types/server/ActivityTypes';
import type {ActivityMetadataContract, ActivityRecommendationQueuedContract, MutationResultContract,
    NormalizedActivityRecommendationApplyResultContract, NormalizedActivityRecommendationsContract} from '../../../../types/shared/ApiSchemas';
import type {RequirementPageSection} from '../../../../types/shared/ActivityRequirementTypes';
import {Router, type ErrorRequestHandler} from 'express';
import * as activityApi from '../../../controller/activityController';

import type {PreparedApiJsonResponse} from '../../../../types/shared/ApiTypes';
import {ApiProblem} from '../../../modules/api/errors';
import {declaredApiProblem} from '../../../modules/api/problem';
import {APIError} from '../../../modules/lib/errors';
import {RecommendationQueueFullError} from '../../../modules/activity/recommendations/errors';
import {captureApiSessionAdmission, requireApiContext} from '../../../modules/api/session';
import {
    executePreparedJson, prepareValidatedJson, sendPreparedJson, sendValidatedJson,
    validateOperationRequest,
} from '../../../modules/api/transport';
import {asyncHandler} from '../../../modules/lib/transport/asyncHandler';
import {createEntityArchiveApiRouter, prepareArchivalAcknowledgement} from '../../../middleware/adminApiFactory';
import {createGuestFlowGuestRouter, createPermissionCreationApiRouter,
    createPreparedOrdinaryApiRouter} from '../../../middleware/guestFlowFactory';
import {activityFlow} from '../../activityFlow';
import {createEntityHeaderUpdateRouter} from '../../../middleware/entityHeaderUpdateHandler';
import {attachAssignRoleRoutes} from '../../../middleware/assignFlowFactory';
import {createPermissionActivitySlot, deletePermissionActivitySlot, patchPermissionActivitySlot, readPermissionActivityOrderBaseline,
    readPermissionActivitySlotBaseline, reorderPermissionActivitySlots} from '../../../modules/activity/management/slots';
import {createPermissionActivityRole} from '../../../modules/activity/management/roles';
import {deletePermissionActivityAssignment, replacePermissionActivityAssignmentRoles} from '../../../modules/activity/management/assignments';
import {createPermissionActivityTextField, deletePermissionActivityTextField,
    patchPermissionActivityTextField} from '../../../modules/activity/management/text';
import {previewPermissionActivityAssignment, setPermissionActivitySelfAssignment} from '../../../modules/activity/management/selfAssignment';
import {applyPermissionActivityRecommendations, enterPermissionActivityRecommendations, previewPermissionActivityRecommendations,
    queuePermissionActivityRecommendations, readPermissionActivityRecommendationJob,
    readPermissionActivityRecommendations} from '../../../modules/activity/management/recommendations';
import {archivePermissionEntity, restorePermissionEntity, setPermissionAutomaticArchival} from '../../../modules/entityArchival';
import {readPermissionHeaderBaseline, savePermissionHeader} from '../../../modules/entityHeader';
import {readPermissionActivityMetadata, savePermissionActivityMetadata} from '../../../modules/activity/management/metadata';
import {removePermissionActivityPlan} from '../../../controller/activityController';
import {canonicalUuid} from '../../../../common/lib/uuid';
import {readPermissionActivitySettings} from '../../../modules/activity/reading/reading';
import {readPermissionEventPickerOptions} from '../../../modules/event/reading/discovery';

/** Compose canonical Activity routes with the preserved native requirements workflow on the held permission source. */
export function createPreparedActivityApiRouter(): Router {
    const prepared = Router();
    bindPreparedActivitySchedule(prepared);
    bindPreparedActivityCoordination(prepared);
    bindPreparedActivityLifecycle(prepared);
    bindPreparedActivityRecommendationOperations(prepared);
    bindActivityMetadata(prepared);
    bindActivitySettings(prepared);
    bindActivityRequirements(prepared);
    prepared.use(createPermissionCreationApiRouter(activityFlow));
    prepared.use(createPreparedOrdinaryApiRouter(activityFlow));
    prepared.use(activityConflict);
    prepared.use(createGuestFlowGuestRouter(activityFlow));
    return prepared;
}

/** Validate the existing route and capture response bytes inside the original guarded Activity writer. */
function preparedActivityMutation(operation: ActivitySimpleMutationOperation, execute: PreparedActivityMutationExecution) {
    return asyncHandler(async function prepareActivityCommand(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, operation);

        // Every owner prepares its own result while rollback is possible. Nothing is reloaded after commit.
        const {prepared} = await executePreparedJson(
            (result: MutationResultContract) => prepareValidatedJson(req, operation, 200, result),
            prepare => execute(req, admission, prepare));
        if (!prepared) throw new ApiProblem('INTERNAL_ERROR');
        sendPreparedJson(req, res, prepared);
    });
}

/** Route current slot, order and own-commitment controls to their held authority and existing writers. */
function bindPreparedActivitySchedule(prepared: Router): void {
    const plan = '/:planId';
    const slot = `${plan}/slots/:slotId`;
    prepared.get(`${slot}/edit-baseline`, asyncHandler(async function getCurrentActivitySlot(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'getActivitySlotBaseline');

        // This baseline exposes only independently editable fields of the actual contained slot.
        const baseline = await readPermissionActivitySlotBaseline(String(req.params.planId), String(req.params.slotId), admission);
        sendValidatedJson(req, res, 'getActivitySlotBaseline', 200, baseline, baseline.editToken);
    }));
    prepared.get(`${plan}/slot-order`, asyncHandler(async function getCurrentActivityOrder(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'getActivityOrderBaseline');

        // The same calendar window and complete compared order feed the guarded partial reorder command.
        const windowStart = typeof req.query.windowStart === 'string' ? req.query.windowStart : undefined;
        const baseline = await readPermissionActivityOrderBaseline(String(req.params.planId), admission, windowStart);
        sendValidatedJson(req, res, 'getActivityOrderBaseline', 200, baseline, baseline.editToken);
    }));

    // Dispatch only finite prepared operations on the existing routes and transport contracts.
    prepared.post(`${plan}/slots`, preparedActivityMutation('addActivitySlot', (req, admission, prepare) =>
        createPermissionActivitySlot(String(req.params.planId), req.body, admission, prepare)));
    prepared.patch(slot, preparedActivityMutation('updateActivitySlot', (req, admission, prepare) =>
        patchPermissionActivitySlot(String(req.params.planId), String(req.params.slotId), req.body, req.get('If-Match'), admission, prepare)));
    prepared.delete(slot, preparedActivityMutation('deleteActivitySlot', (req, admission, prepare) =>
        deletePermissionActivitySlot(String(req.params.planId), String(req.params.slotId), admission, prepare)));
    prepared.put(`${plan}/slot-order`, preparedActivityMutation('updateActivityOrder', (req, admission, prepare) =>
        reorderPermissionActivitySlots(String(req.params.planId), req.body, req.get('If-Match'), admission, prepare)));
    attachAssignRoleRoutes(prepared, {
        path: `${slot}/self-assignment`, entityParameter: 'planId', itemParameter: 'slotId',
        requireProfile: false, captureOriginalSession: true,
        command: {operation: 'setActivityAssignment', delivery: 'transaction',
            execute({entityId, itemId, body, originalSession}, prepare) {
                if (!originalSession) throw new ApiProblem('INTERNAL_ERROR');
                return setPermissionActivitySelfAssignment(entityId, itemId, body, originalSession, prepare);
            }},
    });
    prepared.post(`${slot}/warnings`, asyncHandler(async function readCurrentAssignmentWarnings(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'previewActivityAssignment');

        // The existing warning acknowledgement retains the full evidence while the response omits hidden details.
        const result = await previewPermissionActivityAssignment(String(req.params.planId), String(req.params.slotId),
            req.body.profileId, admission);
        sendValidatedJson(req, res, 'previewActivityAssignment', 200, result);
    }));
}

/** Bind role structure, assignment coordination and text structure independently of other Activity controls. */
function bindPreparedActivityCoordination(prepared: Router): void {
    const plan = '/:planId';
    prepared.post(`${plan}/roles`, preparedActivityMutation('addActivityRole', (req, admission, prepare) =>
        createPermissionActivityRole(String(req.params.planId), req.body, admission, prepare)));
    prepared.put(`${plan}/slots/:slotId/role-assignments`, preparedActivityMutation('updateActivityRoleAssignments', (req, admission, prepare) =>
        replacePermissionActivityAssignmentRoles(String(req.params.planId), String(req.params.slotId), req.body, admission, prepare)));
    prepared.delete(`${plan}/assignments/:assignmentId`, preparedActivityMutation('removeActivityAssignment', (req, admission, prepare) =>
        deletePermissionActivityAssignment(String(req.params.planId), String(req.params.assignmentId), admission, prepare)));
    prepared.post(`${plan}/text-fields`, preparedActivityMutation('addActivityTextField', (req, admission, prepare) =>
        createPermissionActivityTextField(String(req.params.planId), req.body, admission, prepare)));
    prepared.put(`${plan}/text-fields/:textFieldId`, preparedActivityMutation('updateActivityTextField', (req, admission, prepare) =>
        patchPermissionActivityTextField(String(req.params.planId), String(req.params.textFieldId), req.body, req.get('If-Match'),
            admission, prepare)));
    prepared.delete(`${plan}/text-fields/:textFieldId`, preparedActivityMutation('deleteActivityTextField', (req, admission, prepare) =>
        deletePermissionActivityTextField(String(req.params.planId), String(req.params.textFieldId), admission, prepare, req.get('If-Match'))));
}

/** Preserve the current metadata routes and compare only independently editable fields under the held writer. */
function bindActivityMetadata(router: Router): void {
    const route = '/:planId/metadata';
    router.get(route, asyncHandler(async function getMetadata(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'getActivityMetadata');
        const id = canonicalUuid(String(req.params.planId));
        const result = await readPermissionActivityMetadata(id, admission);
        sendValidatedJson(req, res, 'getActivityMetadata', 200, activityMetadataResult(id, result.values), result.editToken);
    }));
    router.patch(route, asyncHandler(async function updateMetadata(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'updateActivityMetadata');
        const id = canonicalUuid(String(req.params.planId));

        // Prepare generated metadata bytes in the writer transaction. Delivery supplies the comparison from that same result.
        const {operationResult, prepared} = await executePreparedJson(
            (result: Awaited<ReturnType<typeof savePermissionActivityMetadata>>) =>
                prepareValidatedJson(req, 'updateActivityMetadata', 200, activityMetadataResult(id, result.values)),
            prepare => savePermissionActivityMetadata(id, req.body, req.get('If-Match'), admission, prepare));
        if (!prepared) throw new ApiProblem('INTERNAL_ERROR');
        res.set('ETag', operationResult.editToken);
        sendPreparedJson(req, res, prepared);
    }));
}

/** Select the metadata field list from the same current values supplied by its owner. */
function activityMetadataResult(id: string, values: ActivityMetadataContract['values']): ActivityMetadataContract {
    return {entityType: 'activity', id, values, editableFields: Object.keys(values) as ActivityMetadataContract['editableFields']};
}

/** Existing Settings and Event picker routes use independent current source admission. */
function bindActivitySettings(router: Router): void {
    router.get('/events', asyncHandler(async function activityEventOptions(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'searchActivityEvents');
        sendValidatedJson(req, res, 'searchActivityEvents', 200, await readPermissionEventPickerOptions(req.query, admission));
    }));
    router.get('/:planId/settings', asyncHandler(async function activitySettings(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'getActivitySettings');
        const result = await readPermissionActivitySettings(String(req.params.planId), admission);
        sendValidatedJson(req, res, 'getActivitySettings', 200, result);
    }));
}

/** Keep the native linked editor while qualifying its actual protected calculation and override inputs. */
function bindActivityRequirements(router: Router): void {
    const path = '/:planId/requirements';
    router.get(path, asyncHandler(async function activityRequirements(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'getActivityRequirements');
        const result = await activityApi.readPermissionActivityRequirementWorkspace(String(req.params.planId), admission,
            req.query.page === undefined ? 1 : Number(req.query.page), (req.query.section ?? 'stays') as RequirementPageSection);
        sendValidatedJson(req, res, 'getActivityRequirements', 200, result);
    }));
    router.put(path, preparedActivityMutation('updateActivityRequirements', (req, admission, prepare) =>
        activityApi.savePermissionActivityRequirementWorkspace(String(req.params.planId), req.body, admission, prepare)));
}

/** Keep Activity's canonical archive and header paths on the shared lifecycle and upload transports. */
function bindPreparedActivityLifecycle(prepared: Router): void {
    prepared.delete('/:planId', asyncHandler(async function deleteActivityPlan(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'deleteActivityPlan');
        const reply = prepareValidatedJson(req, 'deleteActivityPlan', 200, {changed: true});
        await removePermissionActivityPlan(String(req.params.planId), admission);
        sendPreparedJson(req, res, reply);
    }));
    createEntityArchiveApiRouter<'activity'>(prepared, {
        entityType: 'activity', parameter: 'planId',
        archive: {operation: 'archiveActivityPlan', requireProfile: false, captureOriginalSession: true, delivery: 'controller',
            async execute({id, originalSession}, prepare) {
                if (!originalSession) throw new ApiProblem('INTERNAL_ERROR');
                await archivePermissionEntity({type: 'activity', id}, originalSession, prepareArchivalAcknowledgement(prepare));
            }},
        restore: {operation: 'restoreActivityPlan', requireProfile: false, captureOriginalSession: true, delivery: 'controller',
            async execute({id, originalSession}, prepare) {
                if (!originalSession) throw new ApiProblem('INTERNAL_ERROR');
                await restorePermissionEntity({type: 'activity', id}, originalSession, prepare);
            }},
        automatic: {operation: 'setActivityAutomaticArchival', requireProfile: false, captureOriginalSession: true, delivery: 'controller',
            async execute({id, body, originalSession}, prepare) {
                if (!originalSession) throw new ApiProblem('INTERNAL_ERROR');
                await setPermissionAutomaticArchival({type: 'activity', id}, body, originalSession, prepareArchivalAcknowledgement(prepare));
            }},
    });
    prepared.get('/:planId/header/edit-baseline', asyncHandler(async function getCurrentActivityHeaderBaseline(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'getActivityHeaderBaseline');

        // This baseline compares the current header without disclosing its path or binary contents.
        const result = await readPermissionHeaderBaseline('activity', String(req.params.planId), admission);
        sendValidatedJson(req, res, 'getActivityHeaderBaseline', 200, result, result.editToken);
    }));
    createEntityHeaderUpdateRouter(prepared, {
        parameter: 'planId', uploadOperation: 'uploadActivityHeader', deleteOperation: 'deleteActivityHeader',
        requireProfile: false, captureOriginalSession: true,
        admitUpload(id, _actor, originalSession) {
            if (!originalSession) throw new ApiProblem('INTERNAL_ERROR');
            return readPermissionHeaderBaseline('activity', id, originalSession);
        },
        command: {
            receipt: 'before-write',
            async execute({id, file, ifMatch, originalSession}) {
                if (!originalSession) throw new ApiProblem('INTERNAL_ERROR');
                await savePermissionHeader('activity', id, file, ifMatch, originalSession);
            },
        },
    });
}

/** Bind recommendation actions whose existing generated projections already support normalized authority. */
function bindPreparedActivityRecommendationOperations(prepared: Router): void {
    const path = '/:planId/recommendations';
    prepared.get(path, asyncHandler(async function getRecommendations(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'getActivityRecommendations');
        const result = await readPermissionActivityRecommendations(String(req.params.planId), admission);
        sendValidatedJson(req, res, 'getActivityRecommendations', 200, result);
    }));
    prepared.post(`${path}/entry`, asyncHandler(async function enterRecommendations(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'enterActivityRecommendations');

        // Maintain the existing workspace once and prepare its qualified receipt before making any job observable.
        const {prepared: reply} = await executePreparedJson(
            (result: NormalizedActivityRecommendationsContract) => prepareValidatedJson(req, 'enterActivityRecommendations', 200, result),
            prepare => enterPermissionActivityRecommendations(String(req.params.planId), admission, prepare));
        if (!reply) throw new ApiProblem('INTERNAL_ERROR');
        sendPreparedJson(req, res, reply);
    }));
    prepared.post(`${path}/apply`, asyncHandler(async function applyRecommendations(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'applyActivityRecommendations');
        const replies = new Map<RecommendationGenerationOutcome, PreparedApiJsonResponse>();

        /** Prepare every finite reply while the assignment transaction can still roll back. */
        function prepare(result: NormalizedActivityRecommendationApplyResultContract): void {
            replies.set(result.generationOutcome, prepareValidatedJson(req, 'applyActivityRecommendations', 200, result));
        }
        const result = await applyPermissionActivityRecommendations(String(req.params.planId), req.body, admission, prepare);
        sendPreparedJson(req, res, replies.get(result.generationOutcome)!);
    }));
    prepared.post(`${path}/warnings`, asyncHandler(async function previewCurrentRecommendations(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'previewActivityRecommendations');

        // Preview selects qualified warnings without writing or dispatching recommendations.
        const result = await previewPermissionActivityRecommendations(String(req.params.planId), req.body, admission);
        sendValidatedJson(req, res, 'previewActivityRecommendations', 200, result);
    }));
    prepared.post(`${path}/auto`, asyncHandler(async function queueCurrentRecommendations(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'generateActivityRecommendations');

        // The queue owner prepares its actual receipt before public dispatch and rechecks actor control on persistence.
        const {prepared: reply} = await executePreparedJson(
            (result: ActivityRecommendationQueuedContract) => prepareValidatedJson(req, 'generateActivityRecommendations', 202, result),
            prepare => queuePermissionActivityRecommendations(String(req.params.planId), admission, prepare));
        if (!reply) throw new ApiProblem('INTERNAL_ERROR');
        sendPreparedJson(req, res, reply);
    }));
    prepared.get(`${path}/auto/:jobId`, asyncHandler(async function getCurrentRecommendationJob(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, 'getActivityRecommendationJob');

        // Observe only the named job on this current plan, with no dispatch or automatic retry.
        const result = await readPermissionActivityRecommendationJob(String(req.params.planId), String(req.params.jobId), admission);
        sendValidatedJson(req, res, 'getActivityRecommendationJob', 200, result);
    }));
}

/** Existing Activity owners report stale warning reviews, full slots and other
 * domain conflicts as existing APIError(409). Adapt that trusted class/status at
 * this feature boundary; never expose existing prose/data or reinterpret an
 * arbitrary status-shaped exception. Existing declared Problems keep their code. */
const activityConflict: ErrorRequestHandler = function activityConflict(error, _req, res, next) {

    // Only the existing queue's trusted cause supplies the existing bounded retry advice.
    if (error instanceof APIError && error.cause instanceof RecommendationQueueFullError) {
        res.set('Retry-After', '5');
        next(new ApiProblem('RECOMMENDATION_QUEUE_FULL'));
        return;
    }

    // Shared controller causes identify the actual failed requirement. Preserve
    // that declared status/message before the generic conflict fallback.
    const declared = declaredApiProblem(error);
    if (declared) {
        next(declared);
        return;
    }

    // The shared versioned classifier cannot infer each feature's generic 409.
    // Activity's existing conflict result maps to its stable safe contract here.
    next(error instanceof APIError && !(error instanceof ApiProblem) && error.status === 409
        ? new ApiProblem('RESOURCE_CONFLICT') : error);
};

export default createPreparedActivityApiRouter();
