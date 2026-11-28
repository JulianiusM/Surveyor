/**
 * Adapts admitted version-one requests to the reviewed localized Help index, article and search owners.
 * Shared actor/context admission and generated operation validation precede locale selection and the existing controller
 * read. Among admitted query values, string q selects search, otherwise string doc selects an article, otherwise the index
 * is returned. The Help controller retains fixed reviewed corpora, safe source/asset rules and complete-article fallback;
 * this route chooses no filesystem root and implements no separate search, parser, content or permission authority.
 */

import {Router} from 'express';
import {asyncHandler} from '../../../modules/lib/transport/asyncHandler';
import {requestLocale} from '../../../modules/lib/transport/http';
import {requireApiContext} from '../../../modules/api/session';
import {sendValidatedJson, validateOperationRequest} from '../../../modules/api/transport';
import {fetchHelpDoc, fetchHelpIndex, fetchHelpSearch} from '../../../controller/helpController';

const router = Router();

router.get('/', asyncHandler(

    /**
     * Deliver the admitted request's actual localized Help search, article or index result.
     * Require the shared API context, validate getHelpPage, then resolve locale through the common request policy. Preserve
     * the existing q-string-before-doc-string selection and delegate all content/source/fallback behavior to its controller.
     * Send only the generated operation result through shared validated private delivery; source failures retain their existing
     * Problem classification rather than becoming an empty or invented successful article.
     */
    async function getHelpPage(req, res) {

        // Context and authored parameter admission precede any reviewed content lookup.
        await requireApiContext(req, res);
        validateOperationRequest(req, 'getHelpPage');

        // Preserve search/article/index selection order; the chosen controller retains corpus safety and language fallback.
        const locale = requestLocale(req);
        const data = typeof req.query.q === 'string' ? fetchHelpSearch(req.query.q, locale)
            : typeof req.query.doc === 'string' ? fetchHelpDoc(req.query.doc, locale) : fetchHelpIndex(locale);

        // The common generated envelope protects actual controller output rather than manufacturing success after a source failure.
        sendValidatedJson(req, res, 'getHelpPage', 200, data);
    }));

export default router;
