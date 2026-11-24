/** Bind Event-specific entry, creation, duplicate and resource operations to the shared guest-flow transport.
 * The configuration retains account-only creation, independent administration admission and read-only opaque
 * token navigation. Controller/DBAL owners supply current source/admission, while the shared factory owns
 * document/API composition, actor lifetime and generated response handling. */

import * as controller from '../controller/eventController';
import * as service from '../modules/database/services/EventService';
import type {Event} from '../modules/database/entities/event/Event';
import {createGuestFlow, guestFlowResponse} from '../middleware/guestFlowFactory';
import {readPermissionEventView} from '../modules/event/reading/reading';
import {ordinaryPermissionSession} from '../modules/permissions/reading/reading';
import {createPreparedEvent, readPreparedCreationContext, readPreparedCreationEntry, readPreparedDuplicate} from '../controller/entity/creation';

/** Event keeps opaque token navigation separate from attendance and admin authority. */
export const eventFlow = createGuestFlow<'event', Event>({
    entityType: 'event', parameter: 'eventId', apiPath: '/api/v1/events',
    loadRoot: service.getEventById,

    /** Retain Event existence and administration grants in its established read snapshot. */
    withRoot(id, operation) {

        // Pass the original manager through unchanged while adapting the callback argument order.
        return service.withEventReadSnapshot(id, (manager, root) => operation(root, manager));
    },

    /** Admit an existing Profile to the Event page; otherwise enter the shared guest workflow without registering attendance. */
    async pageAdmission(_root, actor) { return actor.profile ? 'render' : 'guest'; },

    /** Evaluate Event administration on the same root/read manager, independently from ordinary page admission. */
    adminAdmission(root, actor, manager) {

        // Event's existing read owner always supplies this same snapshot manager.
        return controller.canAccessEventAdministration(root, actor, manager!);
    },
    detailAddress: 'requested', guestAddress: 'stored',
    profiles: {detail: true, duplicate: false, header: false},
    ordinaryDetail: readPermissionEventView,
    readCreateContext: actor => readPreparedCreationContext('event', actor),
    readPreparedCreateEntry: (admission, returnTo) => readPreparedCreationEntry('event', admission, returnTo),
    requireCreation: controller.requireEventCreation,
    create: (input, file, _actor, {prepare}, admission) => createPreparedEvent(input, file, admission, prepare),
    creation: {imageOwnership: 'controller-entry', receipt: 'controller', location: true},
    duplicate: (id, actor, _eventId, admission) => readPreparedDuplicate('event', id, ordinaryPermissionSession(actor, admission)),

    /** Wrap the controller's admitted detail/admin projection for the shared transport without widening its fields. */
    async detail(id, actor, view) { return {data: await controller.readEvent(id, actor, view)}; },
    header: controller.readEventHeaderPath,
    remove: controller.removeEvent,
    deletion: {profile: true, receipt: 'after-success'},
    operations: {
        createEntry: guestFlowResponse('getEventCreateEntry', 200),
        resourceEntry: guestFlowResponse('getEventResourceEntry', 200),
        createContext: guestFlowResponse('getEventCreateContext', 200),
        create: guestFlowResponse('createEvent', 201),
        duplicate: guestFlowResponse('getEventDuplicate', 200),
        detail: guestFlowResponse('getEvent', 200),
        remove: guestFlowResponse('deleteEvent', 200),
        guest: guestFlowResponse('getEventGuestEntry', 200),
        registerGuest: 'registerEventGuest', header: 'getEventHeader',
    },
    document: {
        preload: false, admin: true, duplicatePageEntry: true,

        /** Seed only supplied create-form definitions into document bootstrap; no Event creation runs during seeding. */
        seedCreate(state, result) { if (result.context) state.eventCreateContext = result.context; },

        /** Seed the already admitted duplicate draft without turning it into a new Event or copying private source data. */
        seedDuplicate(state, result) { state.eventDuplicate = result; },

        /** Seed the shared resource-entry receipt for document hydration, preserving its source admission. */
        seedResource(state, result) { state.eventEntry = result; },
    },
});
