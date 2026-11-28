/**
 * Composes the Vue application's top-level landing, common outcome and domain route branches.
 * Feature route owners supply their own specific paths, lazy components and pending-layout metadata;
 * the shell keeps CommonPage eager so message/unknown-destination outcomes need no extra feature chunk.
 * The catch-all stays last, while actual page admission, identity transitions and pending navigation are
 * owned by the mounted entry/context layers rather than inferred from matching a route record.
 */

import type {RouteRecordRaw} from 'vue-router';
import {permissionLinkClaimPath} from '../../common/lib/permissionIdentifiers';

// Common outcomes are already part of the application shell's entry bundle.
import CommonPage from '../features/common/CommonPage.vue';
import {usersRoutes} from './users';
import {surveyRoutes} from './survey';
import {packingRoutes} from './packing';
import {activityRoutes} from './activity';
import {driversRoutes} from './drivers';
import {eventRoutes} from './event';
import {helpRoutes} from './help';
import {guestsRoutes} from './guests';

/**
 * Load the landing-page component module only when Vue Router resolves the root destination.
 * This zero-argument lazy loader returns the import Promise; route-loading failure remains with the
 * existing navigation owner. It creates no app, fetches no feature data and establishes no account
 * or resource admission merely because the root path matched.
 */
const LandingPage = () => import('../features/common/LandingPage.vue');
const PermissionLinkClaimPage = () => import('../components/permissions/PermissionLinkClaimPage.vue');

/** Compose the same domain branches as Express. Feature modules own their
 * paths, lazy views and static metadata; unknown destinations are matched last. */
export const frontendRoutes: readonly RouteRecordRaw[] = [
    {path: '/', component: LandingPage},
    {path: '/message', component: CommonPage},
    {path: permissionLinkClaimPath, component: PermissionLinkClaimPage},
    ...usersRoutes,
    ...surveyRoutes,
    ...packingRoutes,
    ...activityRoutes,
    ...driversRoutes,
    ...eventRoutes,
    ...helpRoutes,
    ...guestsRoutes,
    {path: '/:pathMatch(.*)*', component: CommonPage},
];
