/** Mount Survey document and header delivery through the shared guest-flow composition.
 * The Survey flow supplies actual controller admission and content; this router adds no separate identity or permission engine. */

import {createSurveyDocumentRouter} from '../middleware/guestFlowFactory';
import {readSurveyHeaderPath} from '../controller/surveyController';
import {surveyFlow} from './surveyFlow';

const router = createSurveyDocumentRouter(surveyFlow, readSurveyHeaderPath);

export default router;
