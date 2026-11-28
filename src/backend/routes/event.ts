
/** Compose Event documents, private proof links and saved participant/Finance downloads.
 * Shared guest/header routing owns page entry; export parameters load their Event and permission middleware
 * admits each independent method. Controllers supply selected data and feature exporters render it. Proof
 * and participant-PDF delivery set private/no-store; share downloads set no-store. Output reads issue no
 * attendance or financial mutations. */

import type {Response} from 'express';
import {Router} from 'express';

import * as invoiceController from '../controller/eventPoolController';

import {createInvoiceSharesPdf} from '../modules/invoice/reading/exports';
import {readPermissionEventInvoiceProof} from '../modules/invoice/reading/reading';
import {createPermissionParticipantsPdf} from '../modules/event/reading/exports';
import {readPermissionEventOrganizerEntry, readPermissionEventParticipantExport} from '../modules/event/reading/reading';
import {ordinaryPermissionSession} from '../modules/permissions/reading/reading';
import type {InvoiceSharesPdfData} from '../../types/server/InvoicePoolTypes';
import {asyncHandler} from '../modules/lib/transport/asyncHandler';
import {captureApiActor, captureApiSessionAdmission} from '../modules/api/session';
import {ApiProblem} from '../modules/api/errors';
import {handleApiProblem} from '../modules/api/problem';
import {createPermissionResourceDocumentRouter} from '../middleware/guestFlowFactory';
import {privateDownloadLimiter} from '../middleware/requestFileRateLimit';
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

/** Bind canonical Event documents and independently guarded exports and proofs. */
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
    prepared.get(invoiceProofPath, privateDownloadLimiter, asyncHandler(async function downloadPermittedInvoiceProof(req, res) {
        const admission = captureApiSessionAdmission(req);
        const file = await readPermissionEventInvoiceProof(String(req.params.eventId),
            String(req.params.poolId), Number(req.params.invoiceId), admission);
        res.set('Cache-Control', 'private, no-store').sendFile(file);
    }), handleApiProblem);
    prepared.use(createPermissionResourceDocumentRouter(eventFlow, readPermissionEventOrganizerEntry));
    return prepared;
}

export default createPreparedEventDocumentRouter();
