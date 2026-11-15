/**
 * Exercises identity-entry referrer preservation through the actual return-selection middleware with controlled
 * request inputs.
 * Independent origin/path/query/fragment expectations protect configured application boundaries and explicit-next
 * precedence while excluding unrelated application/private paths.
 * A settings getter spy supplies only rootUrl; captured redirect/next callbacks expose the selected result without an
 * HTTP application or Session.
 * Spies are restored after every case, and final next-target sanitization remains the downstream entry owner's
 * responsibility.
 */

import {afterEach, describe, expect, it, vi} from 'vitest';
import type {Request, Response} from 'express';
import {addNextQuery} from '../../src/backend/middleware/referrerUpdater';
import settings from '../../src/backend/modules/settings';

/**
 * Restore every settings getter or observation spy installed by the preceding return-selection case.
 * No request, Session or asynchronous middleware lifetime is retained by this fixture.
 * The hook leaves actual configured application state and identity operations outside its controlled inputs.
 */
afterEach(() => vi.restoreAllMocks());

/**
 * Invoke the production identity-entry referrer middleware with explicit referrer, query, original URL and configured
 * application root.
 * Capture redirect/next calls and return the unchanged request projection for independent precedence and
 * Session-absence assertions.
 * The settings spy is restored by the suite hook; this fixture creates no HTTP application, Session or final
 * return-target sanitizer.
 */
function navigate(referrer?: string, query: Record<string, unknown> = {}, originalUrl = '/users/login',
    rootUrl = 'https://surveyor.example') {

    // Supply only the controlled public root through the existing settings getter spy.
    vi.spyOn(settings, 'value', 'get').mockReturnValue({...settings.value, rootUrl});
    const request = {query, originalUrl,

        /**
         * Expose only the supplied referer value to the real return-selection middleware.
         * Match Express's requested header name exactly and return undefined for every other header.
         * This controlled lookup performs no origin check; independent middleware assertions exercise that decision.
         */
        get: (name: string) => name === 'referer' ? referrer : undefined} as unknown as Request;

    // Capture the actual redirect/fallthrough choice without creating a Session or application.
    const redirect = vi.fn();
    const next = vi.fn();
    addNextQuery('/users/login', '/users')(request, {redirect} as unknown as Response, next);
    return {redirect, next, request};
}

/**
 * Inspect the real identity-entry return middleware with controlled configured roots and supplied Referer/query evidence.
 * Explicit next remains with the existing entry sanitizer; only an eligible absent/empty choice may gain a same-application destination.
 * Cases compare exact redirects or unchanged fallthrough and create no HTTP application, Session or identity operation.
 */
describe('identity entry referrer preservation', () => {

    /**
     * Supply an eligible same-origin Packing destination containing its own filter and fragment beside the current locale choice.
     * Require the exact login redirect with that encoded destination and retained locale, with no next callback.
     * The controlled request must remain Session-free; this middleware selects navigation before any identity work.
     */
    it('keeps valid internal path, query and fragment with current presentation parameters', () => {

        // Provide an independent complete destination and current presentation choice before invoking the actual middleware.
        const destination = '/packing/list?q=camp&view=all#item';
        const result = navigate(`https://surveyor.example${destination}`, {locale: 'de'}, '/users/login?locale=de');

        // Compare the exact redirect and no-fallthrough result separately from Session absence.
        expect(result.redirect).toHaveBeenCalledWith(`/users/login?locale=de&next=${encodeURIComponent(destination)}`);
        expect(result.next).not.toHaveBeenCalled();

        // The return-selection fixture remains free of an identity Session.
        expect('session' in result.request).toBe(false);
    });

    /**
     * Supply either a scalar explicit next or the existing array-shaped explicit choice alongside an eligible Referer.
     * Require no redirect, one next call and exactly the original submitted next value.
     * This middleware preserves even noncanonical explicit input for the downstream entry sanitizer rather than replacing its authority.
     */
    it.each(['/event/chosen', ['/packing/first', '/drivers/second']])(
        'leaves an explicit next entirely with the existing entry sanitizer: %s', explicit => {

            // Supply the exact scalar or array choice so an eligible referrer cannot overwrite it.
            const result = navigate('https://surveyor.example/packing/source', {next: explicit});
            expect(result.redirect).not.toHaveBeenCalled();
            expect(result.next).toHaveBeenCalledOnce();
            expect(result.request.query.next).toEqual(explicit);
        });

    /**
     * Supply each explicit absent, malformed, other-origin, wrong-scheme, root, identity-family or disallowed-route Referer.
     * Require no manufactured redirect and exactly one fallthrough into the existing entry/provider flow.
     * The matrix observes these finite rejection inputs without performing a login, provider callback or final return sanitization.
     */
    it.each([undefined, 'invalid URL', 'https://external.example/packing/source',
        'https://surveyor.example.external.example/packing/source', 'http://surveyor.example/packing/source',
        'https://surveyor.example/', 'https://surveyor.example/users/profile',
        'https://surveyor.example/api/v1/packing-lists', 'https://surveyor.example/frontend-assets/private'])
        ('keeps the existing entry/provider default for an ineligible referrer: %s', referrer => {

            // Invoke the same middleware independently for every explicit ineligible Referer.
            const result = navigate(referrer);
            expect(result.redirect).not.toHaveBeenCalled();
            expect(result.next).toHaveBeenCalledOnce();
        });

    /**
     * Configure an application subpath and supply an eligible Event Referer plus literal-empty next and current locale.
     * Require the exact entry redirect with the application-relative Event destination and retained locale.
     * No fallthrough occurs, and the configured root prefix is removed only after its actual path-boundary check.
     */
    it('fills an empty next and respects a configured application path boundary', () => {

        // Use a genuine configured subpath and literal-empty choice before checking its exact relative redirect.
        const result = navigate('https://surveyor.example/application/event/source', {next: ''},
            '/users/login?next=&locale=en', 'https://surveyor.example/application/');
        expect(result.redirect).toHaveBeenCalledWith('/users/login?next=%2Fevent%2Fsource&locale=en');
        expect(result.next).not.toHaveBeenCalled();
    });

    /**
     * Configure the application subpath but supply a same-origin sibling path whose first segment only shares its textual prefix.
     * Require no redirect and one unchanged entry fallthrough.
     * This isolates the segment boundary from origin equality without replacing the shared safe-return owner.
     */
    it('rejects another application whose path merely starts with the configured root', () => {

        // Keep origin equal while making the configured application segment boundary fail.
        const result = navigate('https://surveyor.example/application-other/packing/source', {},
            '/users/login', 'https://surveyor.example/application/');
        expect(result.redirect).not.toHaveBeenCalled();
        expect(result.next).toHaveBeenCalledOnce();
    });
});
