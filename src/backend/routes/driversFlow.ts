/**
 * Configures Drivers document/API guest flow using its existing controller and DBAL owners.
 * Page admission reuses the root/membership/grant read snapshot. Creation and deletion retain controller
 * receipt preparation, image ownership and stored detail addresses; this composition adds no business policy.
 */

import {getEntityViewAdmission} from '../modules/event/linkage';
import {readPermissionEventPickerOptions} from '../modules/event/reading/discovery';
import {ordinaryPermissionSession} from '../modules/permissions/reading/reading';
import {createPreparedDrivers, readPreparedCreationContext, readPreparedCreationEntry, readPreparedDuplicate} from '../controller/entity/creation';

import * as controller from '../controller/driversController';

import * as service from '../modules/database/services/DriverService';
import type {DriversList} from '../modules/database/entities/drivers/DriversList';
import {createGuestFlow, guestFlowResponse} from '../middleware/guestFlowFactory';
import {readPermissionListActionView} from '../modules/lists/reading';

/** Drivers retains its read snapshot and receipt preparation while sharing actual routes. */
export const driversFlow = createGuestFlow<'drivers', DriversList>({
    entityType: 'drivers', parameter: 'listId', apiPath: '/api/v1/drivers-lists',
    loadRoot: service.getDriversListById,

    /** Keep Drivers page admission on its existing root/membership/grant snapshot. */
    withRoot(id, operation) {

        // The same manager crosses the argument-order adapter; no extra read boundary is introduced.
        return service.withDriversReadSnapshot(id, (manager, root) => operation(root, manager));
    },

    /** Evaluate Drivers/Event page admission on the same read-snapshot manager supplied above. */
    pageAdmission(root, actor, manager) { return getEntityViewAdmission('drivers', root, actor, manager); },
    detailAddress: 'stored', guestAddress: 'stored',
    profiles: {detail: true, duplicate: false, header: true},

    /** Bind the shared list projection to the requested Drivers resource. */
    ordinaryDetail(id, reader) { return readPermissionListActionView('drivers', id, reader); },
    readCreateContext: actor => readPreparedCreationContext('drivers', actor),
    readPreparedCreateEntry: (admission, returnTo, eventId) => readPreparedCreationEntry('drivers', admission, returnTo, eventId),
    requireCreation: controller.requireDriversCreation,
    searchEvents: (query, _actor, admission) => readPermissionEventPickerOptions(query, admission),

    create: (input, file, _actor, {prepare}, admission) => createPreparedDrivers(input, file, admission, prepare),
    creation: {imageOwnership: 'controller-entry', receipt: 'controller', location: true},
    duplicate: (id, actor, eventId, admission) => readPreparedDuplicate('drivers', id, ordinaryPermissionSession(actor, admission), eventId),
    detail: controller.readDriversList,
    header: controller.readDriversHeaderPath,

    /** Delegate owned-list cleanup with controller receipt preparation and no caller-imposed Event scope. */
    remove(id, actor, prepare) { return controller.deleteDriversList(id, actor, undefined, prepare); },
    deletion: {profile: true, receipt: 'controller'},
    operations: {
        createEntry: guestFlowResponse('getDriversCreateEntry', 200),
        resourceEntry: guestFlowResponse('getDriversResourceEntry', 200),
        createContext: guestFlowResponse('getDriversCreateContext', 200),
        events: guestFlowResponse('searchDriversEvents', 200),
        create: guestFlowResponse('createDriversList', 201),
        duplicate: guestFlowResponse('getDriversDuplicate', 200),
        detail: guestFlowResponse('getDriversList', 200),
        remove: guestFlowResponse('deleteDriversList', 200),
        guest: guestFlowResponse('getDriversGuestEntry', 200),
        registerGuest: 'registerDriversGuest', header: 'getDriversHeader',
    },
    document: {
        preload: false, admin: false, duplicatePageEntry: true,

        /** Seed this request's admitted form definitions and independent Event selection, preserving an absent context. */
        seedCreate(state, result) {
            state.driversCreateContext = result.context ?? undefined;
            state.driversSelectedEvent = result.selectedEvent ?? null;
        },

        /** Install only the admitted duplication draft in bootstrap; the source's rides and memberships remain saved there. */
        seedDuplicate(state, result) { state.driversDuplicate = result; },
    },
});
