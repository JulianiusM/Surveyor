/**
 * Owns the small shared route-metadata constructor and recurring identity/guest skeleton definitions.
 * Feature route modules describe their existing pending geometry through FrontendLoadingSkeleton,
 * while javascriptRequired marks routes whose ordinary interactive startup needs client initialization.
 * The context can still keep admitted static outcomes readable; these layout values contain no form
 * data, record counts or grants and never replace the document/command owners' actual admission.
 */

import type {FrontendLoadingSkeleton} from '../../types/browser/FrontendUiTypes';

/**
 * Wrap the supplied skeleton geometry with javascriptRequired=true for an interactive route record.
 * Return a fresh metadata object without copying feature data or starting a read; callers reuse
 * shared guest/workflow definitions or their own actual layout families. The flag describes
 * startup presentation, while static outcomes and page/command admission remain independently owned.
 */
export function javascriptPage(loadingSkeleton: FrontendLoadingSkeleton) {
    return {javascriptRequired: true, loadingSkeleton};
}

// Shared identity surfaces keep one geometry definition across their domains.
export const guestPage = javascriptPage({variant: 'guest', rows: 2});
export const identityMessagePage = javascriptPage({variant: 'workflow'});
