/** Bind the common version-one Access, connection and link family.
 * Original Session evidence and existing guarded controllers remain authoritative for each selection and the atomic Save. */

import {Router, type Request, type Response} from 'express';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {PermissionResourceReference} from '../../../../types/server/PermissionTypes';
import type {ApiOperationMap, ListAssignmentResultContract, MutationResultContract,
    NormalizedPermissionAccessConfirmationContract, NormalizedPermissionAccessReadContract,
    NormalizedPermissionAccessReviewInputContract, NormalizedPermissionAccessSaveResultContract,
    NormalizedPermissionAccessSelectionContract, NormalizedPermissionAssociationChangeContract,
    NormalizedPermissionAssociationResultContract} from '../../../../types/shared/ApiSchemas';
import {readPreparedEntityAccess, readPreparedPermissionGroup, readPreparedPermissionPolicy, readPreparedPermissionRecipient,
    reviewPreparedEntityAccessMaintenance, savePreparedEntityAccessMaintenance, searchPreparedPermissionProfiles,
    applyPreparedPermissionItemRemedy, applyPreparedPermissionRegistrationRemedy, inspectPreparedPermissionItemRemedy,
    inspectPreparedPermissionRegistrationRemedy, reviewPreparedPermissionRegistrationRemedy,
    readPreparedPermissionAssociation, reviewPreparedPermissionAssociation, savePreparedPermissionAssociation,
    readPreparedPermissionEventUnlinkBaseline,
    readPreparedPermissionInheritance, reviewPreparedPermissionInheritance, savePreparedPermissionInheritance} from '../../../controller/entity/access';
import {searchLimiter} from '../../../middleware/adminApiFactory';
import {searchPreparedCreationProfiles} from '../../../controller/entity/creation';
import {contractValidator} from '../../../modules/api/contracts';
import {ApiProblem} from '../../../modules/api/errors';
import {captureApiSessionAdmission, requireApiContext} from '../../../modules/api/session';
import {executePreparedJson, prepareValidatedJson, sendPreparedJson, sendValidatedJson, validateOperationRequest} from '../../../modules/api/transport';
import {asyncHandler} from '../../../modules/lib/transport/asyncHandler';
import {requestLocale} from '../../../modules/lib/transport/http';
import {createPermissionLinksApiRouter} from './permissionLinks';

const selectionHeader = 'X-Surveyor-Access-Selection';
const accessPath = '/access/:resourceType/:resourceId';
const associationPath = accessPath + '/association';
const inheritancePath = accessPath + '/inheritance';
const eventUnlinkPath = '/access/events/:eventId/connections/:resourceType/:resourceId';

/** Use only the already validated four-host path as the authority scope of every Access action. */
function requestedResource(req: Request): PermissionResourceReference {
    return {resourceType: req.params.resourceType as PermissionResourceReference['resourceType'], resourceId: String(req.params.resourceId)};
}

/** Decode one optional bounded selector. No selected identity or policy data enters the request URL. */
function accessSelection(req: Request): NormalizedPermissionAccessSelectionContract | undefined {
    const submitted = req.get(selectionHeader);
    if (submitted === undefined) return;
    let selection: unknown;
    try { selection = JSON.parse(submitted); }
    catch { throw new ApiProblem('VALIDATION_FAILED'); }
    if (!contractValidator('NormalizedPermissionAccessSelection')(selection)) throw new ApiProblem('VALIDATION_FAILED');
    return selection as NormalizedPermissionAccessSelectionContract;
}

/** Keep drawer inspection, exact selected policy, carried Group roster and selected recipient on their own guarded readers. */
function readAccess(resource: PermissionResourceReference, admission: ApiSessionAdmissionEvidence,
    selection?: NormalizedPermissionAccessSelectionContract): Promise<NormalizedPermissionAccessReadContract> {
    switch (selection?.kind) {
        case 'policy': return readPreparedPermissionPolicy(resource, admission, selection.target);
        case 'group': return readPreparedPermissionGroup(resource, admission, selection.groupId);
        case 'recipient': return readPreparedPermissionRecipient(resource, admission, selection.profileId);
        default: return readPreparedEntityAccess(resource, admission);
    }
}

/** Apply the established shared profile search limit only to its validated candidate request. */
function requireCandidateBudget(req: Request, res: Response): Promise<void> {
    return new Promise<void>(

        /** Settle on the limiter's continuation and preserve its shared structured denial. */
        (resolve, reject) => {
            void searchLimiter(req, res, error => error ? reject(error) : resolve());
        });
}

/** Bind the common reviewed child-side Event association transport. */
function bindAssociation(router: Router): void {
    router.get(associationPath, asyncHandler(async function readAssociation(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'getResourceAssociation');
        const result = await readPreparedPermissionAssociation(requestedResource(req), admission);
        sendValidatedJson(req, res, 'getResourceAssociation', 200, result);
    }));
    router.post(associationPath, asyncHandler(async function reviewAssociation(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'reviewResourceAssociation');
        const draft = req.body as ApiOperationMap['reviewResourceAssociation']['requestBody']['content']['application/json'];
        if (draft.side === 'event') throw new ApiProblem('VALIDATION_FAILED');
        const result = await reviewPreparedPermissionAssociation(requestedResource(req), admission, draft, requestLocale(req));
        sendValidatedJson(req, res, 'reviewResourceAssociation', 200, result);
    }));
    router.patch(associationPath, asyncHandler(async function saveAssociation(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'saveResourceAssociation');
        const {draft, acknowledgement} = req.body as ApiOperationMap['saveResourceAssociation']['requestBody']['content']['application/json'];
        if (draft.side === 'event') throw new ApiProblem('VALIDATION_FAILED');

        // Validate the response before the guarded association transaction can commit.
        const {prepared} = await executePreparedJson(
            (result: NormalizedPermissionAssociationResultContract) => prepareValidatedJson(req, 'saveResourceAssociation', 200, result),
            prepare => savePreparedPermissionAssociation(requestedResource(req), admission, draft, acknowledgement, requestLocale(req), prepare));
        if (!prepared) throw new ApiProblem('INTERNAL_ERROR');
        sendPreparedJson(req, res, prepared);
    }));
}

/** Bind changes to the optional selection independently of connection-management authority. */
function bindInheritance(router: Router): void {
    router.get(inheritancePath, asyncHandler(async function readInheritance(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'getResourceInheritance');
        const result = await readPreparedPermissionInheritance(requestedResource(req), admission);
        sendValidatedJson(req, res, 'getResourceInheritance', 200, result);
    }));
    router.post(inheritancePath, asyncHandler(async function reviewInheritance(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'reviewResourceInheritance');
        const result = await reviewPreparedPermissionInheritance(requestedResource(req), admission, req.body, requestLocale(req));
        sendValidatedJson(req, res, 'reviewResourceInheritance', 200, result);
    }));
    router.patch(inheritancePath, asyncHandler(async function saveInheritance(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'saveResourceInheritance');
        const {draft, acknowledgement} = req.body as ApiOperationMap['saveResourceInheritance']['requestBody']['content']['application/json'];

        // Prepare the identity-free receipt while the reviewed selection can still roll back.
        const {prepared} = await executePreparedJson(
            (result: MutationResultContract) => prepareValidatedJson(req, 'saveResourceInheritance', 200, result),
            prepare => savePreparedPermissionInheritance(requestedResource(req), admission, draft, acknowledgement, requestLocale(req), prepare));
        if (!prepared) throw new ApiProblem('INTERNAL_ERROR');
        sendPreparedJson(req, res, prepared);
    }));
}

/** Build the fixed unlink intent after path and body validation, with no client-chosen side or destination. */
function eventUnlinkDraft(req: Request, editToken: string): NormalizedPermissionAssociationChangeContract {
    return {side: 'event', expectedEventId: String(req.params.eventId), eventId: null, editToken};
}

/** Bind the Event-side permit to one known child, keeping ordinary child Read and child management independent. */
function bindEventUnlink(router: Router): void {
    router.get(eventUnlinkPath, asyncHandler(async function readEventUnlink(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'getEventConnectionUnlink');
        const result = await readPreparedPermissionEventUnlinkBaseline(String(req.params.eventId), requestedResource(req), admission);
        sendValidatedJson(req, res, 'getEventConnectionUnlink', 200, result);
    }));
    router.post(eventUnlinkPath, asyncHandler(async function reviewEventUnlink(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'reviewEventConnectionUnlink');
        const draft = eventUnlinkDraft(req, req.body.editToken);
        const result = await reviewPreparedPermissionAssociation(requestedResource(req), admission, draft, requestLocale(req));
        sendValidatedJson(req, res, 'reviewEventConnectionUnlink', 200, result);
    }));
    router.patch(eventUnlinkPath, asyncHandler(async function saveEventUnlink(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'saveEventConnectionUnlink');
        const {editToken, acknowledgement} = req.body as ApiOperationMap['saveEventConnectionUnlink']['requestBody']['content']['application/json'];
        const draft = eventUnlinkDraft(req, editToken);

        // The Event authority and exact relationship are checked again by the held reviewed writer.
        const {prepared} = await executePreparedJson(
            (result: MutationResultContract) => prepareValidatedJson(req, 'saveEventConnectionUnlink', 200, result),
            prepare => savePreparedPermissionAssociation(requestedResource(req), admission, draft, acknowledgement, requestLocale(req),
                result => prepare({changed: result.changed})));
        if (!prepared) throw new ApiProblem('INTERNAL_ERROR');
        sendPreparedJson(req, res, prepared);
    }));
}

/** Compose the canonical shared Access operations. */
export function createPreparedAccessApiRouter(): Router {
    const router = Router();
    router.use(createPermissionLinksApiRouter());
    bindAssociation(router);
    bindInheritance(router);
    bindEventUnlink(router);

    /** Resolve only admitted prebirth profile choices under the existing bounded search budget. */
    router.post('/access/creation-profiles/:resourceType', asyncHandler(async function searchCreationProfiles(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'searchResourceCreationProfiles');
        await requireCandidateBudget(req, res);
        const resourceType = req.params.resourceType as ApiOperationMap['searchResourceCreationProfiles']['parameters']['path']['resourceType'];
        const result = await searchPreparedCreationProfiles(resourceType, admission, req.body.query);
        sendValidatedJson(req, res, 'searchResourceCreationProfiles', 200, result);
    }));

    /** Keep exact own-source inspection separate from writing or reapplying an uncertain action. */
    router.post('/access/contribution-remedies', asyncHandler(async function inspectRemedy(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'inspectAccessContributionRemedy');
        const input = req.body as ApiOperationMap['inspectAccessContributionRemedy']['requestBody']['content']['application/json'];
        const result = input.kind === 'review' ? await reviewPreparedPermissionRegistrationRemedy(input.remedy, admission, requestLocale(req))
            : {present: await ('itemId' in input.remedy ? inspectPreparedPermissionItemRemedy(input.remedy, admission)
                : inspectPreparedPermissionRegistrationRemedy(input.remedy, admission))};
        sendValidatedJson(req, res, 'inspectAccessContributionRemedy', 200, result);
    }));

    /** Submit a deliberate remedy to its original guarded writer and prepare reply bytes before commit. */
    router.patch('/access/contribution-remedies', asyncHandler(async function applyRemedy(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'applyAccessContributionRemedy');
        const input = req.body as ApiOperationMap['applyAccessContributionRemedy']['requestBody']['content']['application/json'];

        // Each guarded writer prepares the same transport receipt while its own transaction can still roll back.
        const {prepared} = await executePreparedJson(
            (result: MutationResultContract | ListAssignmentResultContract) => prepareValidatedJson(req, 'applyAccessContributionRemedy', 200, result),
            prepare => 'itemId' in input ? applyPreparedPermissionItemRemedy(input, admission, prepare)
                : applyPreparedPermissionRegistrationRemedy(input.remedy, admission, input.acknowledgement, requestLocale(req), prepare));
        if (!prepared) throw new ApiProblem('INTERNAL_ERROR');
        sendPreparedJson(req, res, prepared);
    }));

    /** Read shared policy Access after ordinary resource Read and current management qualify on the original stored Session. */
    router.get(accessPath, asyncHandler(async function getPreparedAccess(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'getPreparedResourceAccess');
        const result = await readAccess(requestedResource(req), admission, accessSelection(req));
        sendValidatedJson(req, res, 'getPreparedResourceAccess', 200, result);
    }));

    /** Review the exact submitted draft or search one qualified candidate purpose without persisting either operation. */
    router.post(accessPath, asyncHandler(async function reviewPreparedAccess(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'reviewPreparedResourceAccess');
        const resource = requestedResource(req);
        const input = req.body as NormalizedPermissionAccessReviewInputContract;

        // A search includes private proposed policy changes. This bounded read accepts them only in the validated body.
        if ('kind' in input) {
            await requireCandidateBudget(req, res);
            const candidates = await searchPreparedPermissionProfiles(resource, admission, input.purpose, input.query);
            sendValidatedJson(req, res, 'reviewPreparedResourceAccess', 200, candidates);
            return;
        }
        const report = await reviewPreparedEntityAccessMaintenance(resource, admission, input, requestLocale(req));
        sendValidatedJson(req, res, 'reviewPreparedResourceAccess', 200, report);
    }));

    /** Commit only the current reviewed draft and deliver the serialized receipt after its transaction settles. */
    router.patch(accessPath, asyncHandler(async function confirmPreparedAccess(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'savePreparedResourceAccess');
        const {draft, acknowledgement} = req.body as NormalizedPermissionAccessConfirmationContract;

        // Serialize inside the guarded Save while any persistence can still roll back.
        const {prepared} = await executePreparedJson(
            (result: NormalizedPermissionAccessSaveResultContract) => prepareValidatedJson(req, 'savePreparedResourceAccess', 200, result),
            prepare => savePreparedEntityAccessMaintenance(requestedResource(req), admission, draft, acknowledgement, requestLocale(req), prepare));
        if (!prepared) throw new ApiProblem('INTERNAL_ERROR');
        sendPreparedJson(req, res, prepared);
    }));
    return router;
}
