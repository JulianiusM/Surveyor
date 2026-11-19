
/** Adapt generated Event Finance reads, reviewed commands and multipart proofs to shared controller owners.
 * Merge the parent Event parameter, capture each operation's actor requirement, validate its declared wire
 * shape and prepare fixed mutation receipts before entry. Independent organizer/participant routes retain
 * distinct admission; localized GETs vary by language. Upload allocation/finalization stays with the durable
 * proof lifecycle through rejection or uncertain commit, and routes never calculate financial values. */

import type {FinanceViewContract} from '../../../../types/shared/ApiSchemas';
import type {FinanceOrganizerActor, InvoiceReviewApiOperation} from '../../../../types/server/InvoicePoolTypes';
import {Router} from 'express';
import type {Request, Response} from 'express';
import * as invoiceController from '../../../controller/eventPoolController';

import {captureApiSessionAdmission, requireApiContext} from '../../../modules/api/session';
import {ApiProblem} from '../../../modules/api/errors';
import {declaredApiProblem} from '../../../modules/api/problem';
import {requestLocale} from '../../../modules/lib/transport/http';
import {
    decodeApiMultipartData, prepareValidatedJson, receiveApiUpload, sendPreparedJson, sendStoredApiBinary,
    sendValidatedJson, validateOperationRequest,
} from '../../../modules/api/transport';
import {asyncHandler} from '../../../modules/lib/transport/asyncHandler';
import {prepareFileUploader} from '../../../modules/lib/files/fileCommons';
import {APIError} from '../../../modules/lib/errors';
import settings from '../../../modules/settings';
import {allocateInvoiceProofUpload, finishInvoiceProofRequest} from '../../../modules/invoice/proofs/proofs';
import {readPermissionEventFinance, readPermissionEventInvoiceProof} from '../../../modules/invoice/reading/reading';

const organizerPath = '/organizer';
const uploadProof = prepareFileUploader(settings.value.invoiceDir, true, true, allocateInvoiceProofUpload).single('proof');

/** Bind the existing Finance routes. A prepared host supplies normalized organizer admission to the same feature owners. */
function createEventFinanceRouter(prepared: boolean): Router {
    const router = Router({mergeParams: true});

    /** Capture the original Session before hydration for the prepared organizer's read or write. */
    async function organizerActor(req: Request, res: Response, requireProfile = false): Promise<FinanceOrganizerActor> {
        const admission = prepared ? captureApiSessionAdmission(req) : undefined;
        const actor = await requireApiContext(req, res, requireProfile);
        return admission ? {actor, admission} : actor;
    }

    /** Validate pool creation and prepare its fixed acknowledgement before entering the management-owned creation flow. */
    router.post('/pools', asyncHandler(async function createPool(req, res) {
        const actor = await organizerActor(req, res);
        validateOperationRequest(req, 'createEventFinancePool');
        const reply = prepareValidatedJson(req, 'createEventFinancePool', 200, {changed: true});
        await invoiceController.createEventFinancePool(String(req.params.eventId), req.body, actor);
        sendPreparedJson(req, res, reply);
    }));

    /** Dispatch validated pool settings once with a prevalidated receipt, leaving allocation/staleness decisions to the feature. */
    router.post('/pools/:poolId/settings', asyncHandler(async function saveSettings(req, res) {
        const actor = await organizerActor(req, res);
        validateOperationRequest(req, 'updateEventFinanceSettings');
        const reply = prepareValidatedJson(req, 'updateEventFinanceSettings', 200, {changed: true});
        await invoiceController.updateEventFinanceSettings(String(req.params.eventId), String(req.params.poolId), req.body, actor);
        sendPreparedJson(req, res, reply);
    }));

    /** Change only the validated uncalculated submission state through its revision-checked owner; this route cannot calculate shares. */
    router.post('/pools/:poolId/submission-state', asyncHandler(async function saveSubmissionAccess(req, res) {
        const actor = await organizerActor(req, res);
        validateOperationRequest(req, 'changeEventFinanceSubmissionState');
        const reply = prepareValidatedJson(req, 'changeEventFinanceSubmissionState', 200, {changed: true});
        await invoiceController.changeEventFinanceSubmissionState(String(req.params.eventId), String(req.params.poolId), req.body, actor);
        sendPreparedJson(req, res, reply);
    }));

    /** Admit the organizer before accepting optional bytes, and retain the existing cost owner's cleanup policy. */
    router.post('/pools/:poolId/invoices/organizer', asyncHandler(/** Admit organizer
     * authority before upload processing, validate the complete multipart input,
     * and hand proof retention to the business owner only when its operation starts. */
        async function recordOrganizerCost(req, res) {
            const actor = await organizerActor(req, res, true);
            const event = await invoiceController.admitEventFinanceOrganizer(String(req.params.eventId), actor, true);
            try {

                // The closed multipart schema distinguishes optional bytes from client-supplied filenames and unknown parts.
                await receiveApiUpload(req, res, uploadProof);
                validateOperationRequest(req, 'recordEventOrganizerInvoice', body => decodeApiMultipartData(body, req.file, 'proof'));
                const reply = prepareValidatedJson(req, 'recordEventOrganizerInvoice', 200, {changed: true});
                await invoiceController.recordEventOrganizerInvoice(event, String(req.params.poolId), req.body.data, actor, req.file);
                sendPreparedJson(req, res, reply);
            } finally {

                // The same owner handles partial uploads, structural/business rejection
                // and uncertain commit. A cleanup failure cannot reject a saved invoice.
                await finishInvoiceProofRequest(req);
            }
        }));

    /** Keep the shared JSON review transport uniform while explicit operation IDs retain their distinct generated contracts. */
    function registerInvoiceReview(path: string, operation: InvoiceReviewApiOperation,
        action: Parameters<typeof invoiceController.reviewEventFinanceInvoice>[3]): void {
        router.post(`/pools/:poolId/invoices/:invoiceId/${path}`, asyncHandler(

            /** Capture the selected review's actor/validated input and fixed receipt before invoking its single controller operation. */
            async function reviewInvoice(req, res) {

                // Only retroactive review requires an invoice actor; existing initial review accepts the independent method grant.
                const actor = await organizerActor(req, res, action === 'revise' || action === 'reject');
                validateOperationRequest(req, operation);

                // Prepare the fixed receipt before any shared operation writes; sending cannot introduce a new admission failure.
                const reply = prepareValidatedJson(req, operation, 200, {changed: true});
                await invoiceController.reviewEventFinanceInvoice(String(req.params.eventId), String(req.params.poolId), String(req.params.invoiceId), action, req.body, actor);
                sendPreparedJson(req, res, reply);
            }));
    }

    registerInvoiceReview('approve', 'approveEventFinanceInvoice', 'approve');
    registerInvoiceReview('decline', 'declineEventFinanceInvoice', 'decline');
    registerInvoiceReview('organizer-close', 'closeEventOrganizerInvoice', 'close');
    registerInvoiceReview('revise', 'reviseEventFinanceInvoice', 'revise');
    registerInvoiceReview('reject-accepted', 'rejectAcceptedEventFinanceInvoice', 'reject');

    /** Validate membership/factor edits and dispatch their existing assignment operation without recalculating saved shares. */
    router.post('/pools/:poolId/assignments', asyncHandler(async function saveAssignments(req, res) {
        const actor = await organizerActor(req, res);
        validateOperationRequest(req, 'updateEventFinanceAssignments');
        const reply = prepareValidatedJson(req, 'updateEventFinanceAssignments', 200, {changed: true});
        await invoiceController.updateEventFinanceAssignments(String(req.params.eventId), String(req.params.poolId), req.body, actor);
        sendPreparedJson(req, res, reply);
    }));

    /** Pass the validated signed adjustment to its membership/precision owner after preparing an invariant receipt. */
    router.post('/pools/:poolId/adjustments', asyncHandler(async function addAdjustment(req, res) {
        const actor = await organizerActor(req, res);
        validateOperationRequest(req, 'addEventFinanceAdjustment');
        const reply = prepareValidatedJson(req, 'addEventFinanceAdjustment', 200, {changed: true});
        await invoiceController.addEventFinanceAdjustment(String(req.params.eventId), String(req.params.poolId), req.body, actor);
        sendPreparedJson(req, res, reply);
    }));

    /** Remove the named pool-scoped adjustment through the feature's idempotent operation and prevalidated receipt. */
    router.post('/pools/:poolId/adjustments/:surchargeId/remove', asyncHandler(async function removeAdjustment(req, res) {
        const actor = await organizerActor(req, res);
        validateOperationRequest(req, 'removeEventFinanceAdjustment');
        const reply = prepareValidatedJson(req, 'removeEventFinanceAdjustment', 200, {changed: true});
        await invoiceController.removeEventFinanceAdjustment(String(req.params.eventId), String(req.params.poolId), String(req.params.surchargeId), actor);
        sendPreparedJson(req, res, reply);
    }));

    /** Preserve two explicit coverage contracts and admissions while sharing their identical transport lifecycle. */
    function registerTakeoverCommand(organizer: boolean): void {
        const operation = organizer ? 'updateEventOrganizerFinanceTakeovers' : 'updateEventParticipantFinanceTakeovers';
        router.post(`/pools/:poolId/takeovers${organizer ? '/manage' : ''}`, asyncHandler(

            /** Dispatch this registered audience's validated payer/beneficiary intent with its distinct actor requirement. */
            async function saveCoverage(req, res) {
                const actor = organizer ? await organizerActor(req, res) : await requireApiContext(req, res, true);
                validateOperationRequest(req, operation);

                // Both commands retain a fixed prevalidated receipt and invoke the shared operation exactly once.
                const reply = prepareValidatedJson(req, operation, 200, {changed: true});
                await invoiceController.updateEventFinanceTakeovers(String(req.params.eventId), String(req.params.poolId), req.body, actor, organizer);
                sendPreparedJson(req, res, reply);
            }));
    }

    registerTakeoverCommand(true);

    /** Retain the independent preview method grant while returning a localized, read-only reviewed revision. */
    router.get('/pools/:poolId/preview', asyncHandler(async function previewCalculation(req, res) {
        const actor = await organizerActor(req, res);
        validateOperationRequest(req, 'previewEventFinancePool');
        const result = await invoiceController.previewEventFinancePool(String(req.params.eventId), String(req.params.poolId), actor, requestLocale(req));
        res.vary('Accept-Language');
        sendValidatedJson(req, res, 'previewEventFinancePool', 200, result);
    }));

    /** Share command transport while leaving first closure and recalculation as distinct generated operations. */
    function registerCalculationCommand(recalculate: boolean): void {
        const operation = recalculate ? 'recalculateEventFinancePool' : 'closeEventFinancePool';
        router.post(`/pools/:poolId/${recalculate ? 'recalculate' : 'close'}`, asyncHandler(

            /** Validate this close/recalculate contract and prepare its receipt before the shared reviewed commit/notification flow. */
            async function calculatePool(req, res) {
                const actor = await organizerActor(req, res);
                validateOperationRequest(req, operation);

                // Prepare the fixed receipt before entering shared persistence and its postcommit notification behavior.
                const reply = prepareValidatedJson(req, operation, 200, {changed: true});
                await invoiceController.calculateEventFinancePool(String(req.params.eventId), String(req.params.poolId), req.body, actor, recalculate);
                sendPreparedJson(req, res, reply);
            }));
    }

    registerCalculationCommand(false);
    registerCalculationCommand(true);

    /** Restore saved local inputs through current management admission and return the feature's recalculation/external-change flags. */
    router.post('/pools/:poolId/rollback', asyncHandler(async function restoreCalculationInputs(req, res) {
        const actor = await organizerActor(req, res);
        validateOperationRequest(req, 'rollbackEventFinancePool');
        const result = await invoiceController.rollbackEventFinancePool(String(req.params.eventId), String(req.params.poolId), req.body ?? {}, actor);
        sendValidatedJson(req, res, 'rollbackEventFinancePool', 200, result);
    }));

    /** Request saved-payer notices at the reviewed revision and return the queued-recipient count, without recalculating balances. */
    router.post('/pools/:poolId/notify', asyncHandler(async function requestSettlementEmails(req, res) {
        const actor = await organizerActor(req, res);
        validateOperationRequest(req, 'notifyEventFinancePool');
        const result = await invoiceController.notifyEventFinancePool(String(req.params.eventId), String(req.params.poolId), req.body ?? {}, actor);
        sendValidatedJson(req, res, 'notifyEventFinancePool', 200, result);
    }));

    /** Pass the validated payment marker to its saved-share owner with a fixed receipt; no payment processing occurs here. */
    router.post('/pools/:poolId/shares/:shareId/settlement', asyncHandler(async function recordSettlement(req, res) {
        const actor = await organizerActor(req, res);
        validateOperationRequest(req, 'settleEventFinanceShare');
        const reply = prepareValidatedJson(req, 'settleEventFinanceShare', 200, {changed: true});
        await invoiceController.settleEventFinanceShare(String(req.params.eventId), String(req.params.poolId), String(req.params.shareId), req.body.isPaid, actor);
        sendPreparedJson(req, res, reply);
    }));

    /** Deliver the separately admitted organizer projection; participant entry or a lone method grant cannot substitute for it. */
    router.get(organizerPath, asyncHandler(async function getEventOrganizerFinance(req, res) {
        const actor = await organizerActor(req, res, !prepared);
        validateOperationRequest(req, 'getEventOrganizerFinance');
        const id = String(req.params.eventId);
        const locale = requestLocale(req);
        const result = 'admission' in actor ? await readPermissionEventFinance(id, actor.admission, 'organizer', locale)
            : await invoiceController.readEventFinance(id, actor, 'organizer', locale);
        res.vary('Accept-Language');
        sendValidatedJson(req, res, 'getEventOrganizerFinance', 200, result);
    }));

    /** Read one saved share's localized explanation for the explicitly requested audience, retaining controller ownership/admission. */
    router.get('/pools/:poolId/shares/:shareId', asyncHandler(async function getEventFinanceBreakdown(req, res, next) {
        if (prepared && req.query.audience === 'participant') return next();
        const actor = await organizerActor(req, res, !prepared);
        validateOperationRequest(req, 'getEventFinanceBreakdown');
        const result = await invoiceController.readEventFinanceBreakdown(String(req.params.eventId), String(req.params.poolId),
            String(req.params.shareId), actor, req.query.audience as FinanceViewContract['audience'], requestLocale(req));
        res.vary('Accept-Language');
        sendValidatedJson(req, res, 'getEventFinanceBreakdown', 200, result);
    }));

    /** Resolve an independently admitted invoice proof and send it through the configured-root binary transport, never JSON. */
    router.get('/pools/:poolId/invoices/:invoiceId/proof', asyncHandler(async function getEventInvoiceProof(req, res) {
        const actor = await organizerActor(req, res, !prepared);
        validateOperationRequest(req, 'getEventInvoiceProof');
        const eventId = String(req.params.eventId);
        const poolId = String(req.params.poolId);
        const invoiceId = String(req.params.invoiceId);
        const proofPath = 'admission' in actor ? await readPermissionEventInvoiceProof(eventId, poolId, Number(invoiceId), actor.admission)
            : await invoiceController.readEventInvoiceProof(eventId, poolId, invoiceId, actor);
        await sendStoredApiBinary(req, res, 'getEventInvoiceProof', 200, settings.value.invoiceDir, proofPath);
    }));

    if (!prepared) {
        registerTakeoverCommand(false);

        /** Deliver only the captured Profile's independently admitted participant Finance projection in the requested language. */
        router.get('/', asyncHandler(async function getEventFinance(req, res) {
            const actor = await requireApiContext(req, res, true);
            validateOperationRequest(req, 'getEventFinance');
            const result = await invoiceController.readEventFinance(String(req.params.eventId), actor, 'participant', requestLocale(req));
            res.vary('Accept-Language');
            sendValidatedJson(req, res, 'getEventFinance', 200, result);
        }));

        /** Accept proof bytes only after authenticated participant admission, then invoke the unchanged submission owner once. */
        router.post('/pools/:poolId/invoices', asyncHandler(/** Admit participant submission,
         * prepare the declared receipt and preserve locked conflict diagnostics. Structural
         * rejection cleans this upload; entered business work owns its proof lifetime. */
            async function submitEventInvoice(req, res) {
                const actor = await requireApiContext(req, res, true);
                const event = await invoiceController.admitEventInvoiceSubmission(String(req.params.eventId), actor);
                try {

                    // The generated multipart schema validates the data object and actual uploaded proof descriptor together.
                    await receiveApiUpload(req, res, uploadProof);
                    validateOperationRequest(req, 'submitEventInvoice', body => decodeApiMultipartData(body, req.file, 'proof'));
                    const reply = prepareValidatedJson(req, 'submitEventInvoice', 200, {changed: true});

                    // The existing business operation repeats pool state/assignment checks and owns its recorded behavior.
                    try {
                        await invoiceController.submitInvoice(event, String(req.params.poolId), req.body.data, actor, req.file);
                    } catch (error) {

                        // Its exposed conflicts are locked precommit rejections, so retain a definite result instead of unknown delivery.
                        if (error instanceof APIError && error.status === 409) throw declaredApiProblem(error) ?? new ApiProblem('RESOURCE_CONFLICT');
                        throw error;
                    }
                    sendPreparedJson(req, res, reply);
                } finally {

                    // Finishing a request releases ownership, never blindly unlinks bytes:
                    // the shared proof owner checks durable state and all live references.
                    await finishInvoiceProofRequest(req);
                }
            }));

        /** Dispatch the submitter's confirmed revision-bound retraction with a fixed receipt; the controller rechecks actual ownership. */
        router.post('/pools/:poolId/invoices/:invoiceId/retract', asyncHandler(async function retractInvoice(req, res) {
            const actor = await requireApiContext(req, res, true);
            validateOperationRequest(req, 'retractEventInvoice');
            const reply = prepareValidatedJson(req, 'retractEventInvoice', 200, {changed: true});
            await invoiceController.retractEventInvoice(String(req.params.eventId), String(req.params.poolId), String(req.params.invoiceId), req.body, actor);
            sendPreparedJson(req, res, reply);
        }));

        /** Close the captured participant's own accepted invoice through the owner that explicitly forbids organizer override. */
        router.post('/pools/:poolId/invoices/:invoiceId/close', asyncHandler(async function closeInvoice(req, res) {
            const actor = await requireApiContext(req, res, true);
            validateOperationRequest(req, 'closeEventInvoice');
            const reply = prepareValidatedJson(req, 'closeEventInvoice', 200, {changed: true});
            await invoiceController.closeEventInvoice(String(req.params.eventId), String(req.params.poolId), String(req.params.invoiceId), actor);
            sendPreparedJson(req, res, reply);
        }));
    }

    return router;
}

/** Prepare the existing organizer Finance panel and its commands without switching the installed host. */
export function createPreparedEventOrganizerFinanceRouter(): Router {
    return createEventFinanceRouter(true);
}

export default createEventFinanceRouter(false);
