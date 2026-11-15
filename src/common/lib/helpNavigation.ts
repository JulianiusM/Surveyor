/**
 * Owns Help page selection and language-preserving navigation for server and browser presentation.
 * Explicit article/search paths, root query selectors and contextual feature links resolve through
 * one policy so SSR and mounted navigation choose the same task guide. URL adaptation preserves
 * fragments and external/asset navigation; fixed-source reading, search and URI admission belong
 * to the Help rendering and trust-policy owners.
 */

import type {ApiOperationMap} from '../../types/shared/ApiSchemas';
import type {HelpPathRule} from '../../types/shared/HelpTypes';
import {resolveLocale} from '../localization/translator';


/**
 * Resolve a path selector and query object into the shared Help API query contract.
 * An explicit search path owns even an empty search; another article path ignores competing q/doc
 * selectors. Only the root considers q before doc. String article selectors pass through for
 * downstream topic validation; nonstring selectors are omitted. Search text is normalized
 * without reading a guide or granting arbitrary filesystem access.
 */
export function resolveFrontendHelpQuery(pathDoc: unknown, query: Readonly<Record<string, unknown>>):
    NonNullable<ApiOperationMap['getHelpPage']['parameters']['query']> {

    // Path ownership wins before interpreting root query selectors.
    if (typeof pathDoc === 'string' && pathDoc.length > 0) {
        if (pathDoc.toLowerCase() === 'search') return {q: normalizedHelpSearch(query.q)};
        return {doc: pathDoc};
    }

    // On the root only, an explicit search (including empty text) wins over a document selector.
    if (typeof query.q === 'string') return {q: normalizedHelpSearch(query.q)};
    return typeof query.doc === 'string' ? {doc: query.doc} : {};
}

/**
 * Normalize an unknown search value for the established browser transport bound.
 * Strings are trimmed, whitespace runs collapsed and the result sliced to 100 UTF-16 units;
 * nonstrings become the empty prompt. The Help feature independently admits and searches its
 * fixed source, so this presentation limit is not a filesystem or query authorization check.
 */
function normalizedHelpSearch(value: unknown): string {
    return typeof value === 'string' ? value.trim().replace(/\s+/gu, ' ').slice(0, 100) : '';
}

/**
 * Add the resolved supported locale to a Help href while preserving its query and fragment.
 * The href is parsed against a synthetic origin and returned as path/query/hash for internal
 * navigation. Callers supply a Help destination already selected by the relevant policy; this
 * helper does not classify external links or enforce the trusted-source URI rules.
 */
export function localizedHelpUrl(href: string, locale: string): string {
    const url = new URL(href, 'https://help.invalid');
    url.searchParams.set('locale', resolveLocale(locale));
    return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Choose the maintained user-task guide for a canonical application request path.
 * Query/fragment state is discarded before case-insensitive route-family matching. Unknown paths
 * fall back to Help root; an optional locale adds language selection while preserving the chosen
 * guide fragment. No entity state, HTML rendering or feature admission is performed.
 */
export function resolveContextualHelpUrl(requestPath: string, locale?: string): string {
    const pathname = requestPath.split(/[?#]/u, 1)[0].toLowerCase();

    const rules: Array<HelpPathRule> = [
        [/^\/users\/dashboard(?:\/|$)/u, '/help/dashboard'],
        [/^\/users\/(?:profile|account)(?:\/|$)/u, '/help/getting_started#understand-accounts-and-profiles'],
        [/^\/users(?:\/|$)/u, '/help/getting_started'],
        [/^\/guest(?:\/|$)/u, '/help/getting_started#join-an-invitation-as-a-guest'],
        [/^\/survey(?:\/|$)/u, '/help/surveys'],
        [/^\/event(?:\/|$)/u, '/help/events'],
        [/^\/packing(?:\/|$)/u, '/help/packing_lists'],
        [/^\/activity(?:\/|$)/u, '/help/activity_plans'],
        [/^\/drivers(?:\/|$)/u, '/help/drivers_lists'],
    ];
    const destination = rules.find(([pattern]) => pattern.test(pathname))?.[1] ?? '/help';
    return locale ? localizedHelpUrl(destination, locale) : destination;
}

/**
 * Adapt an internal Help article/search link for browser navigation with its selected locale.
 * External, asset and noncanonical Help paths pass through unchanged. Canonical articles become
 * root doc selectors unless competing selectors require their explicit path to preserve meaning;
 * search remains an explicit path. Existing query values and fragments survive the adaptation.
 */
export function frontendHelpUrl(href: string, locale: string): string {

    // Leave other document/asset journeys alone before interpreting the canonical Help paths.
    if (!href.startsWith('/help')) return href;
    const source = new URL(href, 'https://help.invalid');
    const match = /^\/help(?:\/([a-z0-9_-]+))?\/?$/iu.exec(source.pathname);
    if (!match || match[1]?.toLowerCase() === 'assets') return href;

    // The canonical root owns q/doc selection. Article aliases
    // still ignore competing selectors, so retain their explicit pathname.
    const params = new URLSearchParams(source.searchParams);
    let pathname = '/help';
    const pathDoc = match[1];
    if (pathDoc?.toLowerCase() === 'search') pathname += '/search';
    else if (pathDoc && (params.has('q') || params.has('doc'))) pathname += `/${pathDoc}`;
    else if (pathDoc) params.set('doc', pathDoc);
    params.set('locale', resolveLocale(locale));
    return `${pathname}?${params.toString()}${source.hash}`;
}
