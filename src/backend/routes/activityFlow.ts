
/**
 * Binds Activity creation, guest/document entry, detail, duplication and header delivery to the shared flow.
 * Controller hooks retain Event admission, image retention and their existing root/default commit order;
 * withRoot is an ordinary lookup, while command owners create their own required locked boundaries.
 */

import {getEntityViewAdmission} from '../modules/event/linkage';
import {readPermissionEventPickerOptions} from '../modules/event/reading/discovery';
import {ordinaryPermissionSession} from '../modules/permissions/reading/reading';
import {createPreparedActivity, readPreparedCreationContext, readPreparedCreationEntry, readPreparedDuplicate} from '../controller/entity/creation';
import * as controller from '../controller/activityController';

import * as service from '../modules/database/services/ActivityService';
import type {ActivityPlan} from '../modules/database/entities/activity/ActivityPlan';
import {createGuestFlow, guestFlowResponse} from '../middleware/guestFlowFactory';
import {readPermissionActivitySlotActionView} from '../modules/activity/reading/reading';

/** Activity preserves its opaque address and inherited root/default commit order. */
export const activityFlow = createGuestFlow<'activity', ActivityPlan>({
    entityType: 'activity', parameter: 'planId', apiPath: '/api/v1/activity-plans',
    loadRoot: service.getActivityPlanById,

    /** Supply the nullable root from an ordinary lookup; this entry read creates no shared command snapshot or lock. */
    async withRoot(id, operation) { return operation(await service.getActivityPlanById(id)); },

    /** Reuse the current Activity/Event page-entry owner with any manager supplied by the surrounding flow. */
    pageAdmission(root, actor, manager) { return getEntityViewAdmission('activity', root, actor, manager); },
    detailAddress: 'requested', guestAddress: 'requested',
    profiles: {detail: true, duplicate: false, header: true},

    /** Preserve the ordinary Activity calendar query within the normalized view. */
    ordinaryDetail(id, reader, query) {
        return readPermissionActivitySlotActionView(id, reader, typeof query.windowStart === 'string' ? query.windowStart : undefined);
    },
    readCreateContext: actor => readPreparedCreationContext('activity', actor),
    readPreparedCreateEntry: (admission, returnTo, eventId) => readPreparedCreationEntry('activity', admission, returnTo, eventId),

    /** Repeat account-only creation admission before the shared factory allocates an upload. */
    requireCreation(actor) { controller.readActivityCreateContext(actor); },
    searchEvents: (query, _actor, admission) => readPermissionEventPickerOptions(query, admission),
    create: (input, file, _actor, {prepare}, admission) => createPreparedActivity(input, file, admission, prepare),
    creation: {imageOwnership: 'controller-entry', receipt: 'controller', location: false},
    duplicate: (id, actor, eventId, admission) => readPreparedDuplicate('activity', id, ordinaryPermissionSession(actor, admission), eventId),
    detail: controller.readActivityPlan,
    header: controller.readActivityHeaderPath,

    /** Complete owned-plan deletion before returning the factory's invariant acknowledgement; archival remains separate. */
    async remove(id, actor) {
        await controller.deleteActivityPlan(id, actor);
        return {changed: true};
    },
    deletion: {profile: false, receipt: 'before-command'},
    operations: {
        createEntry: guestFlowResponse('getActivityCreateEntry', 200),
        resourceEntry: guestFlowResponse('getActivityResourceEntry', 200),
        createContext: guestFlowResponse('getActivityCreateContext', 200),
        events: guestFlowResponse('searchActivityEvents', 200),
        create: guestFlowResponse('createActivityPlan', 201),
        duplicate: guestFlowResponse('getActivityDuplicate', 200),
        detail: guestFlowResponse('getActivityPlan', 200),
        remove: guestFlowResponse('deleteActivityPlan', 200),
        guest: guestFlowResponse('getActivityGuestEntry', 200),
        registerGuest: 'registerActivityGuest', header: 'getActivityHeader',
    },
    document: {
        preload: false, admin: false, duplicatePageEntry: true,

        /** Seed only the admitted creation context and separately selected Event in this request's bootstrap. */
        seedCreate(state, result) {
            state.activityCreateContext = result.context ?? undefined;
            state.activitySelectedEvent = result.selectedEvent ?? null;
        },

        /** Seed the admitted copy draft without writing a destination plan or reusing saved assignment identities. */
        seedDuplicate(state, result) { state.activityDuplicate = result; },
    },
});
