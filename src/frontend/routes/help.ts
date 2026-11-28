/**
 * Defines Help index/search and explicit article routes using one lazy reading component.
 * The helpPage marker identifies locale-aware Help delivery to shell/navigation owners while the
 * query or doc parameter selects the actual read inside the feature. These records require no
 * interactive-form skeleton, and article/source/asset destination policy remains with the shared
 * Help and server owners rather than treating an arbitrary path as a filesystem location.
 */

import type {RouteRecordRaw} from 'vue-router';

// Views stay lazy so opening another domain does not enlarge the initial route.

/**
 * Load the Help reading module on demand for index/search or explicit article destinations.
 * Return the import Promise without choosing a source file, following a local asset or fetching
 * private feature data. The mounted reader uses its actual query/doc/locale contract, while the
 * shared navigation owner handles lazy delivery failure and retains the user's intended destination.
 */
const HelpPage = () => import('../features/help/HelpPage.vue');

/** Help reads the index/search query or an explicit article in the same view. */
export const helpRoutes: readonly RouteRecordRaw[] = [
    {path: '/help', component: HelpPage, meta: {helpPage: true}},
    {path: '/help/:doc', component: HelpPage, meta: {helpPage: true}},
];
