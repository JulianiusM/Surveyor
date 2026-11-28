/**
 * Defines Activity creation, Duplicate, guest and detail destinations for the Vue router.
 * Creation/Duplicate share their feature form loader and creation skeleton, while guest/detail share
 * the entry boundary with distinct guest/schedule metadata. Specific suffixes precede the resource
 * parameter fallback and detail marks dynamic content; matching these records grants no schedule,
 * requirements or recommendation access, which the actual Activity entry/section owners admit separately.
 */

import type {RouteRecordRaw} from 'vue-router';
import {javascriptPage, guestPage} from './metadata';

// Views stay lazy so opening another domain does not enlarge the initial route.

/**
 * Lazily load the Activity form module for explicit creation and source Duplicate routes.
 * Return its import Promise without creating a plan or copying source data; the mounted form owns
 * entry admission, dated draft/slot collection and the eventual explicit command. Loading failures
 * remain route delivery outcomes handled by the existing navigation owner.
 */
const ActivityCreatePage = () => import('../features/activity/ActivityCreatePage.vue');
const activityCreatePage = javascriptPage({variant: 'activity-create', footer: 'full'});

/**
 * Lazily load the Activity admission component shared by explicit guest and detail destinations.
 * The resolved module mounts the actual route-specific entry read rather than inferring access
 * from the planId path; schedule and private staffing projections remain separately owned. This
 * zero-argument import performs no assignment, recommendation dispatch or guest registration.
 */
const ActivityEntry = () => import('../features/activity/ActivityEntry.vue');
const activityPage = javascriptPage({variant: 'activity', rows: 2, columns: 7});

/** Activity paths keep specific creation, guest and workflow entries before resource parameters. */
export const activityRoutes: readonly RouteRecordRaw[] = [
    {path: '/activity/create', component: ActivityCreatePage, meta: activityCreatePage},
    {path: '/activity/:planId/duplicate', component: ActivityCreatePage, meta: activityCreatePage},
    {path: '/activity/:planId/guest', component: ActivityEntry, meta: guestPage},
    {path: '/activity/:planId', component: ActivityEntry, meta: {...activityPage, dynamicContent: true}},
];
