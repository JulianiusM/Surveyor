/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0.
 */

/**
 * Recovers an implicit safe application return for existing identity-entry document routes.
 * The router supplies its local entry path and optional excluded identity-family prefix. Only an absent or literal-empty
 * next may be filled from a Referer matching configured origin and application path boundary; the canonical safe-return
 * owner must accept the exact candidate. Redirect to that same entry with its other query choices preserved before any
 * identity work runs on the subsequent request. Explicit choices, provider state, Session mutation and actual login/logout
 * remain with their existing route/controller owners rather than this navigation-only middleware.
 */

import type {RequestHandler} from 'express';
import {safeFrontendReturn} from '../../common/lib/frontendIdentity';
import settings from '../modules/settings';

/**
 * Create return-choice middleware for localPart and the optional additional excluded pathname prefix.
 * The caller supplies its identity-entry redirect path; the middleware considers a Referer only when next is missing or
 * the literal empty string. Require the configured application origin/path boundary and exact shared safe-return result,
 * excluding root and either supplied entry-family prefix. Return a handler that redirects with other query choices intact
 * or calls next unchanged; constructing it authenticates nobody and performs no provider, Session or identity operation.
 */
export function addNextQuery(localPart: string, notStartsWith?: string): RequestHandler {

    /**
     * Retain explicit return input, otherwise recover one eligible same-application Referer destination.
     * Fall through for absent/malformed URLs, another origin/application, root or excluded entry-family prefixes, or a candidate
     * the canonical sanitizer would alter. Preserve accepted path/query/fragment and other current query choices while adding
     * next, then redirect to localPart. That redirect defers the existing identity route work to its following request; invalid
     * evidence does not manufacture a fallback return or replace even a malformed explicit caller choice.
     */
    return function preserveInternalReferrer(req, res, next): void {

        // Explicit values, including malformed values, belong to the existing
        // entry sanitizer. A referrer must never replace that caller's choice.
        if (req.query.next !== undefined && req.query.next !== '') return next();
        const source = req.get('referer');
        if (!source) return next();

        // Parse both complete URLs before comparing origin and the configured application path boundary.
        let configuredRoot: URL;
        let referrer: URL;
        try {
            configuredRoot = new URL(settings.value.rootUrl);
            referrer = new URL(source);
        } catch { return next(); }

        // URL origins and path-segment boundaries replace the old permissive
        // string-prefix test. Another host or application cannot choose a return.
        if (referrer.origin !== configuredRoot.origin) return next();
        const rootPath = configuredRoot.pathname.replace(/\/+$/u, '');
        if (rootPath && referrer.pathname !== rootPath && !referrer.pathname.startsWith(rootPath + '/')) return next();
        const pathname = referrer.pathname.slice(rootPath.length) || '/';
        if (pathname === '/' || pathname.startsWith(localPart)
            || notStartsWith && pathname.startsWith(notStartsWith)) return next();

        const destination = pathname + referrer.search + referrer.hash;

        // Invalid route families fall through. Manufacturing the sanitizer's
        // default here would incorrectly override the existing logout/provider
        // destination when there was no eligible internal referrer.
        if (safeFrontendReturn(destination) !== destination) return next();

        // Keep the request's presentation and other query choices when adding
        // next. The identity operation still runs only on the following request.
        const query = new URL(req.originalUrl, 'https://surveyor.invalid').searchParams;
        query.set('next', destination);
        res.redirect(`${localPart}?${query}`);
    };
}
