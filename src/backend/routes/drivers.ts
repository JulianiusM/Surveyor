/** Mount Drivers document and header delivery through the shared guest-flow composition.
 * Drivers flow/controller owners retain audience, file and business checks; this module only composes those transports. */

import {createPermissionResourceDocumentRouter} from '../middleware/guestFlowFactory';
import {driversFlow} from './driversFlow';

const router = createPermissionResourceDocumentRouter(driversFlow);

export default router;
