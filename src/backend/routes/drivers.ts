/** Mount Drivers document and header delivery through the shared guest-flow composition.
 * Drivers flow/controller owners retain audience, file and business checks; this module only composes those transports. */

import {createGuestFlowHeaderRouter, createGuestFlowRouter} from '../middleware/guestFlowFactory';
import {driversFlow} from './driversFlow';

const router = createGuestFlowRouter(driversFlow);
router.use(createGuestFlowHeaderRouter(driversFlow));

export default router;
