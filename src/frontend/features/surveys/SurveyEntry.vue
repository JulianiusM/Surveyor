<script setup lang="ts">

/**
 * Binds Survey resource routes to the shared page-entry and explicit guest identity boundaries.
 * The canonical matched route chooses guest versus detail intent and a normalized surveyId; only a
 * matching admitted initial document can seed that entry before current reads take over. The admitted
 * envelope mounts either the shared guest presentation or personal ballot, recurring combinations and named results,
 * while feature-selected cache families retire on typed denial. Survey source copies keep independent
 * creation drafts, and no warm content cache, route match or guest form establishes private detail access.
 */



import {uuidKey} from '../../../common/lib/uuid';
import type {GuestRegistrationInputContract, SurveyResourceEntryContract} from '../../../types/shared/ApiSchemas';
import type {FrontendResponseStatus} from '../../../types/shared/FrontendTypes';


import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {EntityEntryRetirement} from '../../../types/browser/FrontendEntityTypes';
import {computed} from 'vue';
import {useRoute} from 'vue-router';
import {useFrontend} from '../../app/context';
import {entityEntryRetirement, resourceRouteIntent} from '../../composables/navigation/pageEntry';
import {overviewKeys, surveyKeys} from '../../app/queries/queryKeys';
import {useSurveysApi} from './api';
import EntityEntryPage from '../../components/entity/EntityEntryPage.vue';
import GuestEntryPage from '../identity/GuestEntryPage.vue';
import SurveyPage from './SurveyPage.vue';

const context = useFrontend();
const api = useSurveysApi(context);
const route = useRoute();
const surveyId = computed(() => uuidKey(String(route.params.surveyId)));
const guestRoute = computed(() => resourceRouteIntent(route) === 'guest');
const initial = context.initialDocumentFor(route.fullPath);
const initialEntry: SurveyResourceEntryContract | undefined = initial
    ? {entry: initial.pageEntry ?? {kind: 'render'}, guest: initial.guestEntry ?? null} : undefined;

/**
 * Select the Survey cache retirement families for the supplied validated status and captured actor scope.
 * Delegate detail/editor plus Overview selection to the shared retirement owner; a
 * missing root additionally retires the opposite entry/guest and inactive source copies. Return the
 * selection without cancelling queries here, preserving independent public guest admission on ordinary
 * detail denial and live copied drafts instead of using source visibility as their lifetime owner.
 */
function deniedQueries(entry: FrontendResponseStatus, scope: FrontendRequestScope): EntityEntryRetirement {
    return entityEntryRetirement({status: entry.status, actor: scope.context, resource: surveyId.value,
        intent: guestRoute.value ? 'guest' : 'detail', keys: surveyKeys, additionalFamilies: [overviewKeys.all(scope.context)]});
}

/**
 * Read Survey's route entry for the current surveyId and explicit guest/detail intent under captured scope.
 * Pass the shared entry owner's AbortSignal to the feature API and return its generated envelope;
 * the server admits the actual intent independently of content cached by another observer. This
 * callback publishes no private subtree and performs no guest registration or domain command.
 */
function readEntry(scope: FrontendRequestScope, signal: AbortSignal) {
    return api.resourceEntry(surveyId.value, guestRoute.value ? 'guest' : 'detail', scope, signal);
}

/**
 * Read only the current Survey resource's public guest presentation under captured scope and optional signal.
 * The shared guest page owns its read/recovery lifecycle while the feature API validates its actual
 * guest projection; this does not fetch private personal ballot, recurring combinations and named results or infer detail admission.
 * Identity creation remains the separate explicit registration callback and is never a read side effect.
 */
function readGuestEntry(scope: FrontendRequestScope, signal?: AbortSignal) { return api.guestEntry(surveyId.value, scope, signal); }

/**
 * Submit the supplied guest-registration input once for the current Survey resource under captured source scope.
 * Return the feature API's identity-transition result to the shared guest/confirmed-navigation owner,
 * which settles authoritative Session context and destination before publishing another actor's UI.
 * This callback performs no navigation itself and cannot automatically replay uncertain registration.
 */
function registerGuest(input: GuestRegistrationInputContract, scope: FrontendRequestScope) {
    return api.registerGuest(surveyId.value, input, scope);
}
</script>

<template>
    <EntityEntryPage :query-key="surveyKeys.entry(context.session.value?.context, surveyId, guestRoute ? 'guest' : 'detail')"
        :initial="initialEntry" :read="readEntry" :denied-queries="deniedQueries">
        <template #default="{guest}">
            <GuestEntryPage v-if="guestRoute" :entry="guest" :resource-id="surveyId" :destination="'/survey/' + surveyId"
                title-key="app.survey" :query-key="surveyKeys.guest(context.session.value?.context, surveyId)"
                :read-entry="readGuestEntry" :register-guest="registerGuest" />
            <SurveyPage v-else />
        </template>
    </EntityEntryPage>
</template>
