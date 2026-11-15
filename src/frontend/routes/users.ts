/**
 * Defines Overview, account/Profile administration and explicit identity/workflow routes for the shell.
 * Lazy component families share implementations while route metadata preserves distinct edit/manage/create,
 * migration-preview, deactivation, account-deletion and login/register/recovery/token modes. Each mode
 * selects its actual pending geometry and the migration entry retains its preview fragment. Route records
 * carry presentation/workflow intent only: account ownership, bearer-token validation, actor transitions
 * and confirmed destination delivery remain with the mounted feature and server owners.
 */

import type {RouteRecordRaw} from 'vue-router';
import {javascriptPage, identityMessagePage} from './metadata';
import {frontendOverviewPath} from '../../common/lib/frontendIdentity';

// Views stay lazy so opening another domain does not enlarge the initial route.

/**
 * Load the personal Overview module for the canonical shared Overview destination.
 * Return its module Promise without reading cards, applying placement or changing archive state;
 * mounted region readers and commands own their actual actor/paging admission. Lazy delivery
 * remains a navigation outcome independently of any retained data from another route.
 */
const OverviewPage = () => import('../features/overview/OverviewPage.vue');
const overviewPage = javascriptPage({variant: 'overview'});

/**
 * Load the shared Profile administration module for explicit edit, manage or create modes.
 * Route metadata keeps their distinct geometry and intent, while the mounted owner admits account
 * ownership and actual Profile operations. This import creates or selects no Profile and neither
 * a visible route nor successful chunk load establishes roster-management permission.
 */
const ProfileAdministrationPage = () => import('../features/identity/ProfileAdministrationPage.vue');
const profilePage = javascriptPage({variant: 'profile', rows: 1, balancedHeader: true, headerActions: true});
const profileRosterPage = javascriptPage({variant: 'roster', rows: 3, balancedHeader: true, headerActions: true});
const profileCreatePage = javascriptPage({variant: 'profile', rows: 1, balancedHeader: true});

/**
 * Load the shared migration/deactivation/account-deletion workflow module for the explicit route mode.
 * The workflow owns preview, confirmation, scope and eventual identity transition;
 * this loader only returns its module Promise and consumes no bearer or deletion consent. Failed
 * lazy delivery remains with shared navigation rather than replaying a workflow command.
 */
const ProfileWorkflowPage = () => import('../features/identity/ProfileWorkflowPage.vue');
const workflowPage = javascriptPage({variant: 'workflow', balancedHeader: true, headerActions: true});

/**
 * Load the shared identity module for the route's login/register/OIDC/recovery/reset/activation mode.
 * Return its import Promise without submitting credentials or validating a path token; the mounted
 * identity and confirmed-navigation owners retain admission, resulting Session and safe destination.
 * A route-load error does not establish whether an earlier identity command completed.
 */
const IdentityPage = () => import('../features/identity/IdentityPage.vue');
const loginPage = javascriptPage({variant: 'login', rows: 2});
const registerPage = javascriptPage({variant: 'identity', rows: 5});
const forgotPage = javascriptPage({variant: 'identity', rows: 1, footer: 'full'});
const resetPage = javascriptPage({variant: 'identity', rows: 2, footer: 'full'});

/** Account and profile entries retain their explicit workflow and identity modes. */
export const usersRoutes: readonly RouteRecordRaw[] = [
    {path: frontendOverviewPath, component: OverviewPage, meta: {...overviewPage, dynamicContent: true}},
    {path: '/users/profile', component: ProfileAdministrationPage, meta: {...profilePage, profileMode: 'edit'}},
    {path: '/users/profile/manage', component: ProfileAdministrationPage, meta: {...profileRosterPage, profileMode: 'manage'}},
    {path: '/users/profile/create', component: ProfileAdministrationPage, meta: {...profileCreatePage, profileMode: 'create'}},
    {path: '/users/profile/migrate/request', component: ProfileWorkflowPage, meta: {...workflowPage, profileWorkflow: 'token'}},
    {path: '/users/profile/migrate/show', component: ProfileWorkflowPage,
        meta: {...workflowPage, profileWorkflow: 'entry', profilePreviewHash: '#migration-preview'}},
    {path: '/users/profile/delete', component: ProfileWorkflowPage, meta: {...workflowPage, profileWorkflow: 'deactivate'}},
    {path: '/users/account/delete', component: ProfileWorkflowPage, meta: {...workflowPage, profileWorkflow: 'delete-account'}},
    {path: '/users/login', component: IdentityPage, meta: {...loginPage, identityMode: 'login'}},
    {path: '/users/register', component: IdentityPage, meta: {...registerPage, identityMode: 'register'}},
    {path: '/users/oidc/login', component: IdentityPage, meta: {...identityMessagePage, identityMode: 'oidc'}},
    {path: '/users/forgot-password', component: IdentityPage, meta: {...forgotPage, identityMode: 'forgot'}},
    {path: '/users/reset-password/:token', component: IdentityPage, meta: {...resetPage, identityMode: 'reset'}},
    {path: '/users/activate/:token', component: IdentityPage, meta: {...identityMessagePage, identityMode: 'activate'}},
];
