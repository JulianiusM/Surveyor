/**
 * Defines Drivers list creation, Duplicate, explicit guest and detail routes with their pending layouts.
 * Creation/Duplicate reuse one form loader while guest/detail use the feature entry boundary; the detail
 * metadata describes a five-column list placeholder and dynamic content without authorizing its fields.
 * Specific creation/suffix paths remain before the generic listId record, and all ride/passenger,
 * settings and identity admission stays with the mounted feature/server owners.
 */

import type {RouteRecordRaw} from 'vue-router';
import {javascriptPage, guestPage} from './metadata';

// Views stay lazy so opening another domain does not enlarge the initial route.

/**
 * Load the Drivers creation/Duplicate form module only when one of those routes is resolved.
 * Return a module Promise without adding a list or fetching copyable fields; the form separately
 * admits context and captures its actual draft/upload command. Route-load failures stay with
 * shared navigation delivery instead of implying any creation or source-read result.
 */
const DriversCreatePage = () => import('../features/drivers/DriversCreatePage.vue');
const listCreatePage = javascriptPage({variant: 'list-create'});

/**
 * Load the Drivers entry module for the selected explicit guest or detail route.
 * The mounted entry owner uses the actual listId/intent admission envelope before publishing
 * private rides or guest presentation. This import performs no HTTP command, passenger assignment
 * or identity change, and a matched path alone supplies no permission.
 */
const DriversEntry = () => import('../features/drivers/DriversEntry.vue');
const driversPage = javascriptPage({variant: 'list-detail', rows: 4, columns: 5});

/** Drivers paths keep specific creation, guest and workflow entries before resource parameters. */
export const driversRoutes: readonly RouteRecordRaw[] = [
    {path: '/drivers/create', component: DriversCreatePage, meta: listCreatePage},
    {path: '/drivers/:listId/duplicate', component: DriversCreatePage, meta: listCreatePage},
    {path: '/drivers/:listId/guest', component: DriversEntry, meta: guestPage},
    {path: '/drivers/:listId', component: DriversEntry, meta: {...driversPage, dynamicContent: true}},
];
