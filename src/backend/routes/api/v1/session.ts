/**
 * Delivers the common versioned public Session projection and browser locale-preference command.
 * GET validates the declared request before the existing Session reader captures current stored identity evidence and
 * whitelists public shell/Profile choices. PUT first admits current context and mutation transport evidence, validates a
 * supported locale, then sets only the separate browser preference cookie and echoes that locale through the same reader.
 * No captured Session graph or account/guest preference row is saved here, preserving concurrent identity transitions.
 * The shared actor, transport, catalog and Session completion owners retain their respective authority and failure rules.
 */

import type {LocaleUpdateContract} from '../../../../types/shared/ApiSchemas';
import {Router} from 'express';

import {asyncHandler} from '../../../modules/lib/transport/asyncHandler';
import {ApiProblem} from '../../../modules/api/errors';
import {requireApiContext, sessionView} from '../../../modules/api/session';
import {sendValidatedJson, validateOperationRequest} from '../../../modules/api/transport';
import {localeManifest} from '../../../../common/localization/translator';

const router = Router();

router.get('/session', asyncHandler(

    /**
     * Validate the getSession operation and deliver the existing reader's current public identity/shell projection.
     * This bootstrap read does not require a previously supplied browser context; sessionView itself checks actual stored
     * actor evidence and selects public Profile choices, context/CSRF and locale. The common response validator/cache headers
     * protect delivery. This adapter creates no alternative identity lifetime, feature grant or copied settings projection.
     */
    async function getSession(req, res) {

        // This initial read validates transport before the shared reader obtains actual actor evidence and public choices.
        validateOperationRequest(req, 'getSession');
        sendValidatedJson(req, res, 'getSession', 200, await sessionView(req));
    }));

router.put('/locale', asyncHandler(

    /**
     * Admit the setLocale command, validate its generated body and resolve its exact locale through the shared manifest.
     * Reject an unsupported choice with the existing validation Problem, then stage the one-year HTTP-only/lax locale cookie
     * using req.secure for Secure. Set this request's locale header so the subsequent actual Session projection/response uses
     * the confirmed choice. No stored identity graph is saved over a concurrent transition, and this route adds no rollback
     * or compensation of that cookie header if later Session projection or response delivery fails.
     */
    async function updateLocale(req, res) {

        // Current context/mutation evidence and the generated body precede choosing any new preference value.
        await requireApiContext(req, res);
        validateOperationRequest(req, 'setLocale');

        // The shared supported-locale manifest owns accepted choices; a string body alone cannot add a new language.
        const body = req.body as LocaleUpdateContract;
        const locale = localeManifest.find(candidate => candidate.locale === body.locale)?.locale;
        if (!locale) throw new ApiProblem('VALIDATION_FAILED');

        // Persist the browser preference without saving an old admitted session over
        // a concurrent profile switch. Account/guest records remain untouched.
        res.cookie('surveyor_locale', locale, {httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/', maxAge: 365 * 24 * 60 * 60 * 1000});
        req.headers['x-surveyor-locale'] = locale;

        // Echo the chosen presentation locale through the same actual Session projection, without saving its captured identity.
        sendValidatedJson(req, res, 'setLocale', 200, await sessionView(req));
    }));

export default router;
