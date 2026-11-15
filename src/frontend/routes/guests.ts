/**
 * Defines the shell's explicit guest identity login-link and guest recovery routes.
 * Both lazily use IdentityPage with distinct guest-login/recovery modes; token login uses the shared
 * identity-message geometry and recovery uses the guest form layout. The path's guestId/token are
 * workflow inputs rather than admitted identity evidence, so the actual identity/confirmed-navigation
 * owners must settle the resulting Session and safe destination before private content is published.
 */

import type {RouteRecordRaw} from 'vue-router';
import {identityMessagePage, guestPage} from './metadata';

// Views stay lazy so opening another domain does not enlarge the initial route.

/**
 * Load the shared identity component for guest capability-link completion or recovery.
 * Return its module Promise without spending a token, creating a guest or selecting an actor;
 * the route's explicit mode and mounted identity workflow own those operations. Lazy-load failures
 * remain navigation delivery outcomes, leaving secret handling and authoritative Session admission separate.
 */
const IdentityPage = () => import('../features/identity/IdentityPage.vue');

/** Guest identity handles capability links and recovery through its shared identity view. */
export const guestsRoutes: readonly RouteRecordRaw[] = [
    {path: '/guest/:guestId/login/:token', component: IdentityPage, meta: {...identityMessagePage, identityMode: 'guest-login'}},
    {path: '/guest/recovery', component: IdentityPage, meta: {...guestPage, identityMode: 'recovery'}},
];
