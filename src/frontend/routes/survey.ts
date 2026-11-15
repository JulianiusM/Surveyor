/**
 * Defines standalone Survey creation/Duplicate, explicit guest and detail routes.
 * The creation skeleton includes recurring-combination controls, while detail uses the distinct
 * ballot/results layout and dynamic-content marker. Form and entry components load lazily without
 * merging source-copy, personal ballot, named results or guest admission; actual feature/server
 * owners retain those grants and specific creation/suffix paths precede generic surveyId detail.
 */

import type {RouteRecordRaw} from 'vue-router';
import {javascriptPage, guestPage} from './metadata';

// Views stay lazy so opening another domain does not enlarge the initial route.

/**
 * Load the standalone Survey creation/Duplicate form module for its selected route.
 * Return the module Promise without generating persisted combinations, copying responses or
 * creating another Survey. The mounted form owns source/creation admission and the later explicit
 * command, while navigation retains the outcome of lazy route delivery failures.
 */
const SurveyCreatePage = () => import('../features/surveys/SurveyCreatePage.vue');
const surveyCreatePage = javascriptPage({variant: 'survey-create'});

/**
 * Load the Survey route-admission module shared by explicit guest and detail destinations.
 * The mounted owner admits the actual intent before ballot/results presentation; a path match
 * or import success grants neither response visibility nor voting authority. This loader submits
 * no ballot, combination change or guest identity command.
 */
const SurveyEntry = () => import('../features/surveys/SurveyEntry.vue');
const surveyPage = javascriptPage({variant: 'survey', rows: 2, columns: 4});

/** Survey paths keep specific creation, guest and workflow entries before resource parameters. */
export const surveyRoutes: readonly RouteRecordRaw[] = [
    {path: '/survey/create', component: SurveyCreatePage, meta: surveyCreatePage},
    {path: '/survey/:surveyId/duplicate', component: SurveyCreatePage, meta: surveyCreatePage},
    {path: '/survey/:surveyId/guest', component: SurveyEntry, meta: guestPage},
    {path: '/survey/:surveyId', component: SurveyEntry, meta: {...surveyPage, dynamicContent: true}},
];
