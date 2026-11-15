/**
 * Defines Packing list creation, source Duplicate, explicit guest and detail destinations.
 * Creation metadata describes its actual item-row form family, while detail uses a six-column
 * list skeleton and dynamic-content marker. Lazy entry/form components retain their own admission,
 * draft and command owners; specific creation and suffix routes precede generic listId detail so
 * matching a record never grants item, assignment, default-permission or settings authority.
 */

import type {RouteRecordRaw} from 'vue-router';
import {javascriptPage, guestPage} from './metadata';

// Views stay lazy so opening another domain does not enlarge the initial route.

/**
 * Load the Packing creation/Duplicate form module only for a resolved form destination.
 * Return its module Promise without creating a list, copying assignments or collecting item rows;
 * the mounted feature form owns those admitted source/draft boundaries. Route delivery failure
 * remains with navigation and does not authorize retrying a possibly completed creation command.
 */
const PackingCreatePage = () => import('../features/packing/PackingCreatePage.vue');
const packingCreatePage = javascriptPage({variant: 'packing-create'});

/**
 * Load the Packing admission component for explicit guest and ordinary detail destinations.
 * The actual listId/intent entry envelope controls which subtree may mount, independently of a
 * warm item cache or path match. This import issues no assignment, guest registration or metadata
 * write and leaves read/command permission with the existing feature/server owners.
 */
const PackingEntry = () => import('../features/packing/PackingEntry.vue');
const packingPage = javascriptPage({variant: 'list-detail', rows: 4, columns: 6});

/** Packing paths keep specific creation, guest and workflow entries before resource parameters. */
export const packingRoutes: readonly RouteRecordRaw[] = [
    {path: '/packing/create', component: PackingCreatePage, meta: packingCreatePage},
    {path: '/packing/:listId/duplicate', component: PackingCreatePage, meta: packingCreatePage},
    {path: '/packing/:listId/guest', component: PackingEntry, meta: guestPage},
    {path: '/packing/:listId', component: PackingEntry, meta: {...packingPage, dynamicContent: true}},
];
