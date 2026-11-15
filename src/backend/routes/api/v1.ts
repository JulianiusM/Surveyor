/**
 * Composes the existing version-one Session, Help, identity, Overview and resource HTTP routers.
 * Keep their actual mount order and path prefixes; each domain retains generated operation bindings, transport admission,
 * controller calls and persistence boundaries. After those routers, translate an unmatched operation into the declared
 * NOT_FOUND problem and use the one version-specific Problem handler. This registry introduces no parallel endpoint,
 * identity workflow or normalized permission activation and implements no feature business operation itself.
 */

import {Router} from 'express';
import {ApiProblem} from '../../modules/api/errors';
import {handleApiProblem} from '../../modules/api/problem';
import sessionRouter from './v1/session';
import helpRouter from './v1/help';
import packingRouter from './v1/packing';
import driversRouter from './v1/drivers';
import surveysRouter from './v1/surveys';
import activityRouter from './v1/activity';
import authRouter from './v1/auth';
import overviewRouter from './v1/overview';
import eventRouter from './v1/events';

const router = Router();

// Compose domains only. Endpoint implementation and business calls stay in the
// matching version-specific router; this layer owns their common error boundary.
router.use(sessionRouter);
router.use('/help', helpRouter);
router.use(authRouter);
router.use('/overview', overviewRouter);
router.use('/packing-lists', packingRouter);
router.use('/drivers-lists', driversRouter);
router.use('/surveys', surveysRouter);
router.use('/activity-plans', activityRouter);
router.use('/events', eventRouter);

// An unhandled operation still belongs to this version's declared problem envelope.
router.use(

    /**
     * Send an unmatched version-one operation into the existing structured Problem error chain.
     * The preceding feature routers have had their normal opportunity to handle req; construct only the declared NOT_FOUND
     * identity and pass it to next for shared classification/delivery. This callback sends no response, invents no resource
     * existence or permission verdict and does not fall back to a retired document endpoint.
     */
    function missingOperation(_req, _res, next) {

        // Delegate the declared absence category to the shared error handler rather than sending another representation here.
        next(new ApiProblem('NOT_FOUND'));
    });

// Both actual operation failures and the declared missing-operation category share this one response owner.
router.use(handleApiProblem);

export default router;
