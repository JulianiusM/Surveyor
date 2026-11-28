/**
 * Owns the browser-safe Help navigation, destination classification and API presentation contracts.
 * The fixed-source server renderer and browser reader adopt these same generated shapes; filesystem
 * selection, parsed Markdown state and asset lookup remain private server implementation contracts.
 */

import type {
    ApiOperationMap,
    HelpDocumentSummaryContract,
    HelpNavigationGroupContract,
    HelpPageDataContract,
    HelpSearchResultContract,
    HelpTocEntryContract,
} from './ApiSchemas';




/** The existing fixed-source renderer and v1 client consume the same authored help shapes. */
export type HelpDocumentSummary = HelpDocumentSummaryContract;

export type HelpNavigationGroup = HelpNavigationGroupContract;

export type HelpTocEntry = HelpTocEntryContract;

export type HelpSearchResult = HelpSearchResultContract;

export type HelpPageData = HelpPageDataContract;

/** Pure destination classification; each reader owns its diagnostics and parser. */
export type HelpUriIssue = {kind: 'control' | 'protocol-relative'} | {kind: 'scheme'; scheme: string};

/**
 * Name the exact generated Help GET query used by the shared SSR/browser article and search resolver.
 * The authored operation owns allowed selectors/locale and validation limits; route aliases normalize into this input.
 * This type carries neither a filesystem root nor permission to render unreviewed content.
 */
export type FrontendHelpQuery = NonNullable<ApiOperationMap['getHelpPage']['parameters']['query']>;

/**
 * Pair one canonical application-path matcher with its maintained contextual Help article/fragment destination.
 * The navigation helper tests rules in declared order after removing query/fragment state from the application path.
 * The tuple describes route selection only; it reads no resource state, Markdown source or authorization grant.
 */
export type HelpPathRule = [RegExp, string];
