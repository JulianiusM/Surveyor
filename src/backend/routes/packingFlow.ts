/**
 * Configures Packing document/API guest flow and its feature-specific bootstrap/error projection.
 * Page admission keeps the existing root/membership/grant snapshot, while controller hooks own commands,
 * image retention and Event linkage. Receipts remain after successful commands and known duplicate denials
 * retain their localized document boundary rather than creating another admission implementation.
 */

import {getEntityViewAdmission} from '../modules/event/linkage';
import {readPermissionEventPickerOptions} from '../modules/event/reading/discovery';
import {ordinaryPermissionSession} from '../modules/permissions/reading/reading';
import {createPreparedPacking, readPreparedCreationContext, readPreparedCreationEntry, readPreparedDuplicate} from '../controller/entity/creation';

import * as controller from '../controller/packingController';

import * as service from '../modules/database/services/PackingService';
import type {PackingList} from '../modules/database/entities/packing/PackingList';
import {ApiProblem} from '../modules/api/errors';
import {APIError, ExpectedError} from '../modules/lib/errors';
import {createGuestFlow, guestFlowResponse} from '../middleware/guestFlowFactory';
import {readPermissionListActionView} from '../modules/lists/reading';

/** One configuration binds Packing's existing controller/DBAL hooks to both HTTP surfaces. */
export const packingFlow = createGuestFlow<'packing', PackingList>({
    entityType: 'packing', parameter: 'listId', apiPath: '/api/v1/packing-lists',
    loadRoot: service.getPackingListById,

    /** Keep root, Event membership and grants in Packing's existing read snapshot. */
    withRoot(id, operation) {

        // Adapt DBAL argument order without opening another transaction or losing its manager.
        return service.withPackingReadSnapshot(id, (manager, root) => operation(root, manager));
    },

    /** Evaluate Packing/Event entry on the same root/membership/grant snapshot supplied above. */
    pageAdmission(root, actor, manager) { return getEntityViewAdmission('packing', root, actor, manager); },
    detailAddress: 'stored', guestAddress: 'stored',
    profiles: {detail: true, duplicate: false, header: true},

    /** Bind the shared list projection to the requested Packing resource. */
    ordinaryDetail(id, reader) { return readPermissionListActionView('packing', id, reader); },
    readCreateContext: actor => readPreparedCreationContext('packing', actor),
    readPreparedCreateEntry: (admission, returnTo, eventId) => readPreparedCreationEntry('packing', admission, returnTo, eventId),
    requireCreation: controller.requirePackingCreation,
    searchEvents: (query, _actor, admission) => readPermissionEventPickerOptions(query, admission),
    create: (input, file, _actor, {prepare}, admission) => createPreparedPacking(input, file, admission, prepare),
    creation: {imageOwnership: 'controller-entry', receipt: 'controller', location: true},
    duplicate: (id, actor, eventId, admission) => readPreparedDuplicate('packing', id, ordinaryPermissionSession(actor, admission), eventId),
    detail: controller.readPackingList,
    header: controller.readPackingHeaderPath,

    /** Complete the shared owned-list deletion before the factory builds its existing after-success receipt. */
    remove(id, actor) { return controller.deletePackingList(id, actor); },
    deletion: {profile: true, receipt: 'after-success'},
    operations: {
        createEntry: guestFlowResponse('getPackingCreateEntry', 200),
        resourceEntry: guestFlowResponse('getPackingResourceEntry', 200),
        createContext: guestFlowResponse('getPackingCreateContext', 200),
        events: guestFlowResponse('searchPackingEvents', 200),
        create: guestFlowResponse('createPackingList', 201),
        duplicate: guestFlowResponse('getPackingDuplicate', 200),
        detail: guestFlowResponse('getPackingList', 200),
        remove: guestFlowResponse('deletePackingList', 200),
        guest: guestFlowResponse('getPackingGuestEntry', 200),
        registerGuest: 'registerPackingGuest', header: 'getPackingHeader',
    },
    document: {
        preload: true, admin: false, duplicatePageEntry: false,

        /** Seed only this request's admitted creation definitions and independent Event selection. */
        seedCreate(state, result) {
            state.packingCreateContext = result.context ?? undefined;
            state.packingSelectedEvent = result.selectedEvent ?? null;
        },

        /** Install the admitted item-copy draft without committing a new list or copying source memberships. */
        seedDuplicate(state, result) { state.packingDuplicate = result; },

        /** Translate only known missing/forbidden duplicate denials for the localized document boundary; preserve other errors. */
        duplicateError(error) {

            // Packing historically translates these duplicate denials into its
            // known localized HTML boundary rather than the generic API boundary.
            if (error instanceof ApiProblem && ['NOT_FOUND', 'FORBIDDEN'].includes(error.code)) {
                return new ExpectedError(error.code === 'FORBIDDEN' ? 'Not allowed' : error.code, 'error', error.status);
            }
            if (error instanceof APIError && (error.status === 403 || error.status === 404)) {
                return new ExpectedError(error.status === 403 ? 'Not allowed' : 'NOT_FOUND', 'error', error.status);
            }
            return error;
        },
    },
});
