/** Bind the approved common prepared Access family without mounting it in the live version-one registry.
 * Original Session evidence and existing guarded controllers remain authoritative for each selection and the atomic Save. */

import {Router, type Request, type Response} from 'express';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {PermissionResourceReference} from '../../../../types/server/PermissionTypes';
import type {NormalizedPermissionAccessConfirmationContract, NormalizedPermissionAccessReadContract,
    NormalizedPermissionAccessReviewInputContract, NormalizedPermissionAccessSaveResultContract,
    NormalizedPermissionAccessSelectionContract} from '../../../../types/shared/ApiSchemas';
import {readPreparedEntityAccess, readPreparedPermissionGroup, readPreparedPermissionPolicy, readPreparedPermissionRecipient,
    reviewPreparedEntityAccessMaintenance, savePreparedEntityAccessMaintenance, searchPreparedPermissionProfiles} from '../../../controller/entity/access';
import {searchLimiter} from '../../../middleware/adminApiFactory';
import {contractValidator} from '../../../modules/api/contracts';
import {ApiProblem} from '../../../modules/api/errors';
import {captureApiSessionAdmission, requireApiContext} from '../../../modules/api/session';
import {executePreparedJson, prepareValidatedJson, sendPreparedJson, sendValidatedJson, validateOperationRequest} from '../../../modules/api/transport';
import {asyncHandler} from '../../../modules/lib/transport/asyncHandler';
import {requestLocale} from '../../../modules/lib/transport/http';

const selectionHeader = 'X-Surveyor-Access-Selection';
const accessPath = '/access/:resourceType/:resourceId';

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

/** Compose the three generated Access operations for a prepared host. No old administrator methods are changed. */
export function createPreparedAccessApiRouter(): Router {
    const router = Router();

    /** Read the authorized projection using the original stored Session, independently from ordinary content Read. */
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
