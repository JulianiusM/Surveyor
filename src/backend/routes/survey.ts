/** Mount Survey document and header delivery through the shared guest-flow composition.
 * The Survey flow supplies actual controller admission and content; this router adds no separate identity or permission engine. */

import {createGuestFlowHeaderRouter, createGuestFlowRouter} from '../middleware/guestFlowFactory';
import {surveyFlow} from './surveyFlow';

const router = createGuestFlowRouter(surveyFlow);
router.use(createGuestFlowHeaderRouter(surveyFlow));

export default router;
