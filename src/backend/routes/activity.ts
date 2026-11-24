/** Compose Activity document/header routes and the separate retained schedule-print output.
 * Print loads its actual plan, preserves document admission before export permission, and reuses the existing schedule builder. */

import {Router} from 'express';
import * as activityController from '../controller/activityController';
import {asyncHandler} from '../modules/lib/transport/asyncHandler';
import {createPermissionResourceDocumentRouter} from '../middleware/guestFlowFactory';
import {activityFlow} from './activityFlow';
import {captureApiActor, captureApiSessionAdmission} from '../modules/api/session';
import {renderNativeDocument} from '../middleware/frontendDocuments';
import {ordinaryPermissionSession} from '../modules/permissions/reading/reading';
import {ApiProblem} from '../modules/api/errors';
import {handleApiProblem} from '../modules/api/problem';
import {isUuidIdentity} from '../../common/lib/uuid';

/** Bind canonical Activity documents and the independently authorized schedule print path. */
export function createPreparedActivityDocumentRouter(): Router {
    const prepared = Router();
    prepared.get('/:id/export/schedule', asyncHandler(async function exportCurrentActivitySchedule(req, res) {
        const admission = captureApiSessionAdmission(req);
        const actor = await captureApiActor(req);
        const id = String(req.params.id);
        if (!isUuidIdentity(id)) throw new ApiProblem('NOT_FOUND');

        // Render only the normalized export owner's already admitted content through the existing print template.
        const source = ordinaryPermissionSession(actor, admission);
        const data = await activityController.getPermissionScheduleExport(id, source, req.query.windowStart);
        await renderNativeDocument(req, res, 'activity/export/schedule', {data});
    }), handleApiProblem);
    prepared.use(createPermissionResourceDocumentRouter(activityFlow));
    return prepared;
}

export default createPreparedActivityDocumentRouter();
