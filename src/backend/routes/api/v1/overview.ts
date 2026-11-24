
/**
 * Exposes the existing bounded Overview read and personal-visibility command through version-one transport.
 * Both routes require an actual controlled Profile and generated operation admission before their controller calls.
 * The read keeps membership, filters, counts and card/lifecycle projection with the shared Overview owner. Visibility
 * updates preserve the current root/parent/member checks and private preference transaction, preparing validated reply
 * bytes while rollback is still possible and sending them only afterward. This router supplies no additional discovery,
 * archival mutation, selected-actor override, permission evaluator or automatic command retry.
 */

import type {ApiOperationMap, OverviewCardContract, OverviewVisibilityInputContract, OverviewVisibilityResultContract} from '../../../../types/shared/ApiSchemas';
import {Router} from 'express';

import {asyncHandler} from '../../../modules/lib/transport/asyncHandler';
import {captureApiSessionAdmission, requireApiContext} from '../../../modules/api/session';
import {requestLocale} from '../../../modules/lib/transport/http';
import {
    executePreparedJson, prepareValidatedJson, sendPreparedJson, sendValidatedJson, validateOperationRequest,
} from '../../../modules/api/transport';
import {readPreparedOverview, setOverviewVisibility} from '../../../controller/userController';
import {readPreparedPermissionOwnContributionPage} from '../../../controller/entity/access';
import {setPermissionOverviewVisibility} from '../../../modules/overview/visibility';
import {ApiProblem} from '../../../modules/api/errors';

const router = Router();

/** Select this Profile's contribution page through the same normalized owner in the canonical Overview. */
function bindOverviewContributions(target: Router): void {
    target.get('/contributions', asyncHandler(async function getOverviewContributions(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'getOverviewContributions');

        // Apply the requested bounded window before projecting independently qualified Open references.
        const query = req.query as ApiOperationMap['getOverviewContributions']['parameters']['query'];
        const page = await readPreparedPermissionOwnContributionPage(admission, query ?? {}, requestLocale(req));
        sendValidatedJson(req, res, 'getOverviewContributions', 200, page);
    }));
}

bindOverviewContributions(router);

router.get('/', asyncHandler(async function getPermissionOverview(req, res) {
    const admission = captureApiSessionAdmission(req);
    await requireApiContext(req, res, true);
    validateOperationRequest(req, 'getOverview');
    const query = req.query as ApiOperationMap['getOverview']['parameters']['query'];
    sendValidatedJson(req, res, 'getOverview', 200, await readPreparedOverview(query, admission));
}));

/** Qualify personal placement against the same normalized discovery rules as the current card. */
router.put('/:entityType/:entityId/visibility', asyncHandler(async function setPermissionVisibility(req, res) {
    const admission = captureApiSessionAdmission(req);
    const actor = await requireApiContext(req, res, true);
    validateOperationRequest(req, 'setOverviewVisibility');
    const reference = {type: req.params.entityType as OverviewCardContract['type'], id: String(req.params.entityId)};
    const input = req.body as OverviewVisibilityInputContract;

    // Capture the existing preference response while the held source and write can still roll back.
    const {prepared: reply} = await executePreparedJson(
        (result: OverviewVisibilityResultContract) => prepareValidatedJson(req, 'setOverviewVisibility', 200, result),
        async prepare => {

            // Survey remains on its existing membership model.
            if (reference.type === 'survey') await setOverviewVisibility('survey', reference.id, input, actor, prepare);
            else await setPermissionOverviewVisibility(reference, input, admission, prepare);
        });
    if (!reply) throw new ApiProblem('INTERNAL_ERROR');
    sendPreparedJson(req, res, reply);
}));

export default router;
