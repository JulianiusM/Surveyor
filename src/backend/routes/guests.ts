/**
 * Adapts guest recovery documents and existing emailed GET capability login to the shared frontend.
 * The identity controller owns token admission and atomic Session/notice completion; these routes
 * render bounded denial or deliver the committed destination without a second save or command replay.
 */

import {Router, type Request} from 'express';
import {asyncHandler} from '../modules/lib/transport/asyncHandler';
import {getIdentityAdmission} from '../middleware/identityAdmission';
import {captureApiActor} from '../modules/api/session';
import {renderFrontend} from '../modules/frontend/renderer';
import type {IdentityCompletionReceipt} from '../../types/server/IdentityTypes';
import * as userController from '../controller/identity/authentication';
import {ExpectedError} from '../modules/lib/errors';
import {bootstrap, applyPresentationLocale, flashPageNotice, frontendReturn} from '../middleware/frontendDocuments';

const router = Router();

/** Admit guest recovery independently of local account/provider login.
 * The common identity page hydrates its existing form; only an actual command
 * completion can supply the one-time success message. */
router.get('/recovery', asyncHandler(async function renderGuestRecovery(req, res) {
    const state = await bootstrap(req);
    await renderFrontend(res, req.originalUrl, state);
}));

/** Preserve capability-link GET login and its 302, preparing notice/authority together without request rollback leaks. */
router.get('/:guestId/login/:token', asyncHandler(/** Complete the emailed GET
 * capability login through the existing identity owner. Render only known token
 * denial; adopt durable feedback/session before redirect without another save. */
    async function enterFrontendGuest(req, res) {
        applyPresentationLocale(req);
        await getIdentityAdmission().capability(req, res);
        const destination = frontendReturn(req, req.query.next);
        let committed: IdentityCompletionReceipt<string>;
        try {

            // Emailed capability links have always authenticated on GET. Keep that workflow
            // with its established completion and destination.

            /** Prepare feedback after token admission on isolated staging, preserving the existing 302. */
            function prepareGuestCompletion(staged: Request['session']): string {
                flashPageNotice(req, {kind: 'success', messageKey: 'auth.loginDone'}, staged);
                return destination;
            }
            const actor = await captureApiActor(req);
            committed = await userController.loginGuestWithSession(String(req.params.guestId), String(req.params.token), req,
                {context: actor.context, prepareResult: prepareGuestCompletion});
        } catch (error) {
            if (!(error instanceof ExpectedError) || error.cause !== 'TOKEN_INVALID') throw error;
            const state = await bootstrap(req);
            state.pageEntry = {kind: 'denied', status: 401, messageKey: 'auth.invalidGuestLink'};
            res.status(401);
            await renderFrontend(res, req.originalUrl, state);
            return;
        }

        // The admitted identity and notice are already durable; do not resave a
        // possibly superseded actor or classify redirect delivery as token rejection.
        req.session = committed.session;
        res.redirect(committed.result);
    }));

export default router;
