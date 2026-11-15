
/**
 * Exposes the existing bounded Overview read and personal-visibility command through version-one transport.
 * Both routes require an actual controlled Profile and generated operation admission before their controller calls.
 * The read keeps membership, filters, counts and card/lifecycle projection with the shared Overview owner. Visibility
 * updates preserve the current root/parent/member checks and private preference transaction, preparing validated reply
 * bytes while rollback is still possible and sending them only afterward. This router supplies no additional discovery,
 * archival mutation, selected-actor override, permission evaluator or automatic command retry.
 */

import type {ApiOperationMap, OverviewCardContract, OverviewVisibilityResultContract} from '../../../../types/shared/ApiSchemas';
import {Router} from 'express';

import {asyncHandler} from '../../../modules/lib/transport/asyncHandler';
import {requireApiContext} from '../../../modules/api/session';
import {
    prepareValidatedJson, sendPreparedJson, sendValidatedJson, validateOperationRequest,
} from '../../../modules/api/transport';
import {readOverview, setOverviewVisibility} from '../../../controller/userController';

const router = Router();

router.get('/', asyncHandler(

    /**
     * Read one generated Overview collection/region query for the actual admitted Profile.
     * Require current API context with Profile, validate the complete declared parameters and pass the canonical query type
     * unchanged to readOverview. The controller retains authorized membership, bounded paging, totals and public card/lifecycle
     * selection; shared response validation delivers its actual result without treating a cached card as command authority.
     */
    async function getOverview(req, res) {

        // The current controlled Profile and declared query scope precede the controller's membership/count/card read.
        const actor = await requireApiContext(req, res, true);
        validateOperationRequest(req, 'getOverview');
        const query = req.query as ApiOperationMap['getOverview']['parameters']['query'];
        sendValidatedJson(req, res, 'getOverview', 200, await readOverview(query, actor));
    }));

router.put('/:entityType/:entityId/visibility', asyncHandler(

    /**
     * Execute one personal-visibility command for the generated root kind/id and admitted current Profile.
     * Validate transport input before passing its existing body and response preparer to setOverviewVisibility. The controller
     * owns current membership/context locks and the private preference write; prepareResult validates/serializes its exact wire
     * projection before that write can commit. Await completion and send the prepared value only, adding no postcommit projection,
     * shared archive change, compensation or replay when HTTP delivery fails.
     */
    async function setVisibility(req, res) {

        // Admission captures this request's actor before interpreting its command.
        const actor = await requireApiContext(req, res, true);
        validateOperationRequest(req, 'setOverviewVisibility');

        /**
         * Prepare the supplied actual visibility result for this request's declared successful operation.
         * Use prepareValidatedJson while the controller's original locked transaction can still reject/roll back. Capture immutable
         * reply bytes and request metadata without sending them, rereading identity or adding a second preference transaction;
         * setVisibility later delivers that same prepared value after the existing controller operation completes.
         */
        function prepareResult(result: OverviewVisibilityResultContract) {

            // Serialize the already selected wire result while failure can still reject the enclosing locked write.
            return prepareValidatedJson(req, 'setOverviewVisibility', 200, result);
        }

        // The controller owns current root/member authority and chooses this preparation point before its existing commit.
        const prepared = await setOverviewVisibility(req.params.entityType as OverviewCardContract['type'],
            String(req.params.entityId), req.body, actor, prepareResult);

        // Only delivery remains; no later projection, validation or JSON serialization
        // can turn this committed preference into a reported business rejection.
        sendPreparedJson(req, res, prepared);
    }));

export default router;
