/**
 * Defines Event creation/Duplicate plus distinct guest, organizer and ordinary detail destinations.
 * One lazy entry component interprets the actual route intent while admin/detail carry their respective
 * Event skeleton and dynamic-content metadata; no route record merges their section grants. Specific
 * creation/duplicate/guest/admin paths precede the generic Event detail record. Registration bypass
 * context, roster/finance admission and explicit lifecycle commands remain with feature/server owners.
 */

import type {RouteRecordRaw} from 'vue-router';
import {javascriptPage, guestPage} from './metadata';

// Views stay lazy so opening another domain does not enlarge the initial route.

/**
 * Load the Event creation/Duplicate form module only after its route is selected.
 * Return the import Promise without creating a resource, copying attendance or uploading a header;
 * the mounted form owns entry/copy admission and its explicit command. A loading error is route
 * delivery failure and never proof that an Event mutation occurred or did not occur.
 */
const EventCreatePage = () => import('../features/event/EventCreatePage.vue');
const eventCreatePage = javascriptPage({variant: 'event-create'});

/**
 * Load the Event admission module shared by guest, organizer and detail routes.
 * The mounted component keeps those intents and their independently admitted sections separate;
 * this zero-argument import itself performs no registration, guest creation or bypass consumption.
 * Vue navigation owns lazy delivery, while server/feature entry owners decide actual access.
 */
const EventEntry = () => import('../features/event/EventEntry.vue');
const eventAdminPage = javascriptPage({variant: 'event-admin'});
const eventPage = javascriptPage({variant: 'event'});

/** Event paths keep specific creation, guest and workflow entries before resource parameters. */
export const eventRoutes: readonly RouteRecordRaw[] = [
    {path: '/event/create', component: EventCreatePage, meta: eventCreatePage},
    {path: '/event/:eventId/duplicate', component: EventCreatePage, meta: eventCreatePage},
    {path: '/event/:eventId/guest', component: EventEntry, meta: guestPage},
    {path: '/event/:eventId/admin', component: EventEntry, meta: {...eventAdminPage, dynamicContent: true}},
    {path: '/event/:eventId', component: EventEntry, meta: {...eventPage, dynamicContent: true}},
];
