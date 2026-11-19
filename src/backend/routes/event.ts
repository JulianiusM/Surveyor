
/** Compose Event documents, private proof links and saved participant/Finance downloads.
 * Shared guest/header routing owns page entry; export parameters load their Event and permission middleware
 * admits each independent method. Controllers supply selected data and feature exporters render it. Proof
 * and participant-PDF delivery set private/no-store; share downloads set no-store. Output reads issue no
 * attendance or financial mutations. */

import {eventMethodPermission} from '../modules/permissions/legacy/declarations';
import type {Request, Response} from 'express';
import {Router} from 'express';
import * as eventController from '../controller/eventController';

import * as invoiceController from '../controller/eventPoolController';

import {paramHandler} from '../middleware/paramHandler';
import {isLoggedIn, requirePermission} from '../middleware/permissionMiddleware';
import * as eventService from '../modules/database/services/EventService';
import {createInvoiceSharesPdf} from '../modules/invoice/reading/exports';
import {readPermissionEventInvoiceProof} from '../modules/invoice/reading/reading';
import {createParticipantsPdf, createPermissionParticipantsPdf} from '../modules/event/reading/exports';
import {readPermissionEventParticipantExport} from '../modules/event/reading/reading';
import {ordinaryPermissionSession} from '../modules/permissions/reading/reading';
import {getResource} from '../modules/lib/util';
import type {EntityDescriptor} from '../../types/server/PermissionTypes';
import type {InvoiceSharesPdfData} from '../../types/server/InvoicePoolTypes';
import {asyncHandler} from '../modules/lib/transport/asyncHandler';
import {captureApiActor, captureApiSessionAdmission} from '../modules/api/session';
import {ApiProblem} from '../modules/api/errors';
import {handleApiProblem} from '../modules/api/problem';
import {createGuestFlowHeaderRouter, createGuestFlowRouter} from '../middleware/guestFlowFactory';
import {eventFlow} from './eventFlow';
import {isUuidIdentity} from '../../common/lib/uuid';

const participantExportPath = '/:id/export/participants';
const invoiceSharesPath = '/:id/export/invoice-pools/:poolId/shares';
const invoiceProofPath = '/:eventId/invoice-pools/:poolId/invoices/:invoiceId/proof';

/** Send the existing saved share document and download filename for either admitted route. */
async function sendInvoiceSharesPdf(res: Response, data: InvoiceSharesPdfData): Promise<void> {
    const pdf = createInvoiceSharesPdf(data, data.pdfOptions);
    res.set('Cache-Control', 'no-store').attachment(`invoice-pool-${data.pool.id}-shares.pdf`);
    res.send(await pdf.getBuffer());
}

/** Prepare current Event document paths without mounting them in the live router. */
export function createPreparedEventDocumentRouter(): Router {
    const prepared = Router();

    /** Render only the fields admitted from the current Event and the original Session. */
    prepared.get(participantExportPath, asyncHandler(async function exportPermittedEventParticipants(req, res) {
        const admission = captureApiSessionAdmission(req);
        const actor = await captureApiActor(req);
        const id = String(req.params.id);
        if (!isUuidIdentity(id)) throw new ApiProblem('NOT_FOUND');

        // Document navigation does not send a JSON context header. The held reader rechecks this captured Session.
        const data = await readPermissionEventParticipantExport(id, ordinaryPermissionSession(actor, admission));
        const document = await createPermissionParticipantsPdf(data).getBuffer();
        res.set('Cache-Control', 'private, no-store').contentType('application/pdf').send(document);
    }), handleApiProblem);

    /** Share the temporary organizer admission and same-snapshot saved ledger used by Finance. */
    prepared.get(invoiceSharesPath, asyncHandler(async function exportPermittedInvoiceShares(req, res) {
        const admission = captureApiSessionAdmission(req);
        const data = await invoiceController.readPreparedInvoiceSharesPdfData(
            String(req.params.id), String(req.params.poolId), req.query, admission);
        await sendInvoiceSharesPdf(res, data);
    }), handleApiProblem);

    /** Keep the proof's own payer boundary and file confinement through the prepared reader. */
    prepared.get(invoiceProofPath, asyncHandler(async function downloadPermittedInvoiceProof(req, res) {
        const admission = captureApiSessionAdmission(req);
        const file = await readPermissionEventInvoiceProof(String(req.params.eventId),
            String(req.params.poolId), Number(req.params.invoiceId), admission);
        res.set('Cache-Control', 'private, no-store').sendFile(file);
    }), handleApiProblem);
    return prepared;
}

const router = createGuestFlowRouter(eventFlow);

// Export parameters have their own loader; page and header reads retain their
// controller-owned admission without an extra parent lookup.
paramHandler('id', router, eventService.getEventById, 'event');

router.use(createGuestFlowHeaderRouter(eventFlow));

/** Open saved proofs as ordinary document links. The controller owns current
 * actor, pool and invoice admission before resolving the confined stored file. */
router.get(invoiceProofPath,
    asyncHandler(async function downloadInvoiceProof(req, res) {
        const actor = await captureApiActor(req);
        const file = await invoiceController.readEventInvoiceProof(String(req.params.eventId), String(req.params.poolId), String(req.params.invoiceId), actor);

        // Proof contents remain private and are never retained by shared caches.
        res.set('Cache-Control', 'private, no-store').sendFile(file);
    }), handleApiProblem);

/** Require an existing Profile before document-output method checks, redirecting guests to this Event's entry flow. */
router.use('/:id/export', asyncHandler(async function admitEventOutput(req, res, next) {

    // Use the same hydrated actor as the independent output grant middleware.
    if ((await captureApiActor(req)).profile) return next();
    res.redirect(`/event/${encodeURIComponent(String(req.params.id))}/guest`);
}));

/** Resolve output permission from the same loaded resource as the original
 * document adapter. Permission middleware remains the grant owner. */
function eventPermission(req: Request): EntityDescriptor {
    const resource = getResource(req, 'event');
    return {entityType: 'event', entityId: resource.id, ownerId: resource.ownerId, eventId: resource.id};
}

/** Render the complete admitted participant export through the Event reading owner; this GET changes no attendance. */
router.get(participantExportPath, requirePermission(eventPermission, eventMethodPermission('exportParticipants')),
    asyncHandler(async function exportParticipants(req, res) {

        // Read the existing projection; exporting never changes registrations.
        const data = await eventController.getParticipantsExtended(getResource(req, 'event'));
        res.set('Cache-Control', 'private, no-store').contentType('application/pdf').send(await createParticipantsPdf(data).getBuffer());
    }));

/** Deliver this Event's closed saved share ledger after its separate management grant, retaining export layout options. */
router.get(invoiceSharesPath, isLoggedIn,
    requirePermission(eventPermission, eventMethodPermission('manageAssignments')),
    asyncHandler(async function exportInvoiceShares(req, res) {

        // Reuse the complete saved ledger regardless of browser display filters.
        const data = await invoiceController.getInvoiceSharesPdfData(getResource(req, 'event'), String(req.params.poolId), req.query);
        await sendInvoiceSharesPdf(res, data);
    }));

export default router;
