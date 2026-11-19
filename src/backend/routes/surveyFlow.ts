/**
 * Binds Survey document and JSON entry/guest/create/read/delete/header operations to the shared guest-flow owner.
 * The supplied callbacks retain standalone account-only creation, Profile-based detail admission and owner-only
 * mutation checks; Survey has no Event/default-permission context. Request-local bootstrap seeds copy only the
 * already admitted create or duplicate projection, while the common factory owns routing, Session and delivery.
 */

import * as controller from '../controller/surveyController';
import * as service from '../modules/database/services/SurveyService';
import type {Survey} from '../modules/database/entities/surveys/Survey';
import {createGuestFlow, guestFlowResponse} from '../middleware/guestFlowFactory';
import {readPermissionSurveyView} from '../modules/survey/reading';

/** Survey keeps its standalone ownership/participation model outside general permissions. */
export const surveyFlow = createGuestFlow<'survey', Survey>({
    entityType: 'survey', parameter: 'surveyId', apiPath: '/api/v1/surveys',
    loadRoot: service.getSurveyById,

    /** Supply an ordinary nullable Survey lookup; entry composition adds no common transaction or row lock. */
    async withRoot(id, operation) { return operation(await service.getSurveyById(id)); },

    /** Render for any admitted Profile and otherwise use guest entry, retaining Survey's standalone audience model. */
    async pageAdmission(_root, actor) { return actor.profile ? 'render' : 'guest'; },
    detailAddress: 'requested', guestAddress: 'stored',
    profiles: {detail: true, duplicate: true, header: true},
    ordinaryDetail: readPermissionSurveyView,

    /** Supply the intentionally empty static form context; Survey has no Event or audience-default selector. */
    formContext() { return {}; },
    requireCreation: controller.requireSurveyCreation,
    create: controller.createSurvey,
    creation: {imageOwnership: 'success', receipt: 'after-success', location: true},
    duplicate: controller.readSurveyDuplicate,
    detail: controller.readSurvey,
    header: controller.readSurveyHeaderPath,
    remove: controller.deleteSurvey,
    deletion: {profile: true, receipt: 'controller'},
    operations: {
        createEntry: guestFlowResponse('getSurveyCreateEntry', 200),
        resourceEntry: guestFlowResponse('getSurveyResourceEntry', 200),
        create: guestFlowResponse('createSurvey', 201),
        duplicate: guestFlowResponse('getSurveyDuplicate', 200),
        detail: guestFlowResponse('getSurvey', 200),
        remove: guestFlowResponse('deleteSurvey', 200),
        guest: guestFlowResponse('getSurveyGuestEntry', 200),
        registerGuest: 'registerSurveyGuest', header: 'getSurveyHeader',
    },
    document: {
        preload: false, admin: false, duplicatePageEntry: true,

        /** Copy only an available creation context into request-local bootstrap, without creating a Survey. */
        seedCreate(state, result) { state.surveyCreateContext = result.context ?? undefined; },

        /** Seed the admitted structural duplication draft while responses and saved identities stay with the source. */
        seedDuplicate(state, result) { state.surveyDuplicate = result; },
    },
});
