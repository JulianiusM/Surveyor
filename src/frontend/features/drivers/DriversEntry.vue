<script setup lang="ts">
import type {DriversEntryDeniedQueriesEntryStatus} from '../../../types/FrontendListTypes';
import type {components} from '../../../types/api/v1';
import type {FrontendRequestScope} from '../../../types/FrontendUiTypes';
import type {EntityEntryRetirement} from '../../../types/FrontendEntityEntryTypes';
import {computed} from 'vue';
import {useRoute} from 'vue-router';
import {useFrontend} from '../../app/context';
import {entityEntryRetirement, resourceRouteIntent} from '../../composables/pageEntry';
import {overviewKeys, driversKeys} from '../../app/queryKeys';
import {useDriversApi} from './api';
import DriversPage from './DriversPage.vue';
import EntityEntryPage from '../../components/EntityEntryPage.vue';
import GuestEntryPage from '../identity/GuestEntryPage.vue';

const context = useFrontend();
const api = useDriversApi(context);
const route = useRoute();
const listId = computed(() => String(route.params.listId).toLowerCase());
const guestRoute = computed(() => resourceRouteIntent(route) === 'guest');

// Initial admission belongs to one URL and identity. Reusing this wrapper for another
// list, locale or explicit guest route gets its own query through the shared entry owner.
const initialDocument = context.initialDocumentFor(route.fullPath);
const initialEntry: components['schemas']['DriversResourceEntry'] | undefined = initialDocument
    ? {entry: initialDocument.pageEntry ?? {kind: 'render'},
        guest: initialDocument.guestEntry ?? null}
    : undefined;


/** Admission and detail reads are independent. A typed entry denial must retire private
 * projections even when it unmounts the detail before that read can report its own failure.
 * Public guest admission has its own policy; a participant denial does not revoke it.
 * Copied duplicate drafts also remain independent of their source list's read authority. */
function deniedQueries(entry: DriversEntryDeniedQueriesEntryStatus, scope: FrontendRequestScope): EntityEntryRetirement {
    return entityEntryRetirement({status: entry.status, actor: scope.context, resource: listId.value,
        intent: guestRoute.value ? 'guest' : 'detail', keys: driversKeys, additionalFamilies: [driversKeys.events(scope.context), overviewKeys.all(scope.context)]});
}

/** The server owns the distinction between detail admission and the explicit public guest
 * entry exception. The feature supplies only its route intent and resource identifier. */
function readEntry(scope: FrontendRequestScope, signal: AbortSignal): Promise<components['schemas']['DriversResourceEntry']> {
    return api.resourceEntry(listId.value, guestRoute.value ? 'guest' : 'detail', scope, signal);
}

/** Inject Drivers's generated operations into the shared guest presentation. */
function readGuestEntry(scope: FrontendRequestScope, signal?: AbortSignal) {
    return api.guestEntry(listId.value, scope, signal);
}

function registerGuest(input: components['schemas']['GuestRegistrationInput'], scope: FrontendRequestScope) {
    return api.registerGuest(listId.value, input, scope);
}

</script>

<template>
    <EntityEntryPage
        :query-key="driversKeys.entry(context.session.value?.context, listId, guestRoute ? 'guest' : 'detail')"
        :initial="initialEntry" :read="readEntry" :denied-queries="deniedQueries"
    >
        <template #default="{guest}">
            <GuestEntryPage v-if="guestRoute" :entry="guest" :resource-id="listId" :destination="'/drivers/' + listId"
                title-key="app.drivers"
                :query-key="driversKeys.guest(context.session.value?.context, listId)"
                :read-entry="readGuestEntry" :register-guest="registerGuest" />
            <DriversPage v-else />
        </template>
    </EntityEntryPage>
</template>
