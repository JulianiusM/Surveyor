/** Deliver reviewed Help index, article or search projections through the versioned API.
 * Shared request context/validation and language selection precede the existing Help controller; this adapter grants no alternate source root. */

import {Router} from 'express';
import {asyncHandler} from '../../../modules/lib/asyncHandler';
import {requestLocale} from '../../../modules/lib/http';
import {requireApiContext} from '../../../modules/api/session';
import {sendValidatedJson, validateOperationRequest} from '../../../modules/api/transport';
import {fetchHelpDoc, fetchHelpIndex, fetchHelpSearch} from '../../../controller/helpController';

const router = Router();

router.get('/', asyncHandler(

    /** Select the admitted locale's reviewed Help search, article or index representation. */
    async function getHelpPage(req, res) {
    await requireApiContext(req, res);
    validateOperationRequest(req, 'getHelpPage');
    const locale = requestLocale(req);
    const data = typeof req.query.q === 'string' ? fetchHelpSearch(req.query.q, locale)
        : typeof req.query.doc === 'string' ? fetchHelpDoc(req.query.doc, locale) : fetchHelpIndex(locale);
    sendValidatedJson(req, res, 'getHelpPage', 200, data);
}));

export default router;
