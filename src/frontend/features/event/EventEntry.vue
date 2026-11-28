<script setup lang="ts">

/**
 * Binds Event guest, ordinary detail and organizer routes to the shared admitted page-entry boundary.
 * The matched route retains its explicit intent and normalized Event identity; changing regToken advances
 * an ordinal visit key while the shared entry owner binds the exact document URL, avoiding raw secrets
 * in query-key tuples. Only a matching initial Event envelope seeds presentation. Guest registration
 * and its encoded destination preserve token context without a read spending a registration bypass,
 * and Event-specific denial retirement keeps sibling section/intents and live copied drafts independent.
 */



import {uuidKey} from '../../../common/lib/uuid';
import type {EventResourceEntryContract, GuestRegistrationInputContract} from '../../../types/shared/ApiSchemas';
import type {FrontendResponseStatus} from '../../../types/shared/FrontendTypes';


import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {EntityEntryRetirement} from '../../../types/browser/FrontendEntityTypes';
import {computed, ref, watch} from 'vue';
import {useRoute} from 'vue-router';
import {useFrontend} from '../../app/context';
import {resourceRouteIntent} from '../../composables/navigation/pageEntry';
import {eventKeys} from '../../app/queries/queryKeys';
import {useEventApi} from './api';
import {eventDeniedQueries} from './reading/useEventSection';
import EventPage from './EventPage.vue';
import EntityEntryPage from '../../components/entity/EntityEntryPage.vue';
import GuestEntryPage from '../identity/GuestEntryPage.vue';
import {validateEventDeadlineReturnToken} from '../../../../.generated/api/v1/browser/validateEventDeadlineReturnToken.mjs';

const context = useFrontend();
const api = useEventApi(context);
const route = useRoute();
const eventId = computed(() => uuidKey(String(route.params.eventId)));
const guestRoute = computed(() => resourceRouteIntent(route) === 'guest');
const intent = computed(() => resourceRouteIntent(route));
const regToken = computed(() => {
    const token = route.query.regToken;
    return typeof token === 'string' && validateEventDeadlineReturnToken(token) ? token : undefined;
});

// A token-changing visit obtains its own canonical admission. This feature
// family uses an ordinal; shared page entry also binds the exact document URL.
const tokenVisit = ref(0);
watch(regToken, () => { tokenVisit.value++; }, {flush: 'sync'});
const destination = computed(() => '/event/' + eventId.value
    + (regToken.value ? '?regToken=' + encodeURIComponent(regToken.value) : ''));

// Initial admission belongs to one URL and identity. Reusing this wrapper for another
// Event, locale or explicit guest route gets its own query through the shared entry owner.
const initialDocument = context.initialDocumentFor(route.fullPath);
const initialEntry = initialDocument?.eventEntry;

/**
 * Select Event-specific cache retirements for the supplied validated status, captured actor and current route intent.
 * Delegate to eventDeniedQueries so ordinary denial affects that intent and independently admitted
 * roster/settings/other views retain their scopes; a missing root broadens retirement appropriately.
 * Return the selection for the shared entry cache owner, preserving live copied creation drafts
 * rather than clearing their values merely because source admission changed.
 */
function deniedQueries(entry: FrontendResponseStatus, scope: FrontendRequestScope): EntityEntryRetirement {
    return eventDeniedQueries(scope.context, eventId.value, intent.value, entry.status);
}

/**
 * Read the current Event identity/intent entry with captured scope, AbortSignal and optional regToken query.
 * The feature API/server own canonical route and token-context admission, while the shared page-entry
 * owner fences publication to the current document/visit. This callback neither registers an actor
 * nor spends a bypass use, and a readable entry does not establish sibling roster/finance grants.
 */
function readEntry(scope: FrontendRequestScope, signal: AbortSignal): Promise<EventResourceEntryContract> {
    return api.resourceEntry(eventId.value, intent.value, scope, signal, regToken.value);
}

/**
 * Delegate the current Event guest-presentation read with captured scope, optional signal and retained token argument.
 * The Event API intentionally sends no regToken on its guest GET; route/identity destination context
 * remains separate and this read consumes no registration bypass. Return public guest presentation
 * without fetching private Event sections or creating an identity.
 */
function readGuestEntry(scope: FrontendRequestScope, signal?: AbortSignal) {
    return api.guestEntry(eventId.value, scope, signal, regToken.value);
}

/**
 * Submit explicit guest-registration input for the current Event with captured source scope and optional regToken query.
 * Return the shared identity-transition result rather than navigating or publishing private state
 * here; the guest workflow retains the encoded destination and authoritative Session completion.
 * Identity creation leaves the bypass as later registration context and uncertain delivery cannot
 * authorize automatic replay of this non-idempotent command.
 */
function registerGuest(input: GuestRegistrationInputContract, scope: FrontendRequestScope) {
    return api.registerGuest(eventId.value, input, scope, regToken.value);
}

</script>

<template>
    <EntityEntryPage
        :query-key="eventKeys.entry(context.session.value?.context, eventId, intent, tokenVisit)"
        :initial="initialEntry" :read="readEntry" :denied-queries="deniedQueries"
    >
        <template #default="{guest}">
            <GuestEntryPage v-if="guestRoute" :entry="guest" :resource-id="eventId" :destination="destination"
                title-key="app.event" presentation="event"
                :query-key="eventKeys.guest(context.session.value?.context, eventId)"
                :read-entry="readGuestEntry" :register-guest="registerGuest" />
            <EventPage v-else />
        </template>
    </EntityEntryPage>
</template>
