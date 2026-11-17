<script setup lang="ts">

/**
 * Binds Packing resource routes to the shared page-entry and explicit guest identity boundaries.
 * The canonical matched route chooses guest versus detail intent and a normalized listId; only a
 * matching admitted initial document can seed that entry before current reads take over. The admitted
 * envelope mounts either the shared guest presentation or items and assignment membership,
 * while feature-selected cache families retire on typed denial. Packing source copies keep independent
 * creation drafts, and no warm content cache, route match or guest form establishes private detail access.
 */



import {uuidKey} from '../../../common/lib/uuid';
import type {EntityResourceEntryContract, GuestRegistrationInputContract} from '../../../types/shared/ApiSchemas';
import type {FrontendResponseStatus} from '../../../types/shared/FrontendTypes';


import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {EntityEntryRetirement} from '../../../types/browser/FrontendEntityTypes';
import {computed} from 'vue';
import {useRoute} from 'vue-router';
import {useFrontend} from '../../app/context';
import {entityEntryRetirement, resourceRouteIntent} from '../../composables/navigation/pageEntry';
import {overviewKeys, packingKeys} from '../../app/queries/queryKeys';
import {usePackingApi} from './api';
import PackingPage from './PackingPage.vue';
import EntityEntryPage from '../../components/entity/EntityEntryPage.vue';
import GuestEntryPage from '../identity/GuestEntryPage.vue';

const context = useFrontend();
const api = usePackingApi(context);
const route = useRoute();
const listId = computed(() => uuidKey(String(route.params.listId)));
const guestRoute = computed(() => resourceRouteIntent(route) === 'guest');

// Initial admission belongs to one URL and identity. Reusing this wrapper for another
// list, locale or explicit guest route gets its own query through the shared entry owner.
const initialDocument = context.initialDocumentFor(route.fullPath);
const initialEntry: EntityResourceEntryContract | undefined = initialDocument
    ? {entry: initialDocument.pageEntry ?? (initialDocument.packingError
            ? {kind: 'denied', status: 404, messageKey: initialDocument.packingError} : {kind: 'render'}),
        guest: initialDocument.guestEntry ?? null}
    : undefined;

/**
 * Select the Packing cache retirement families for the supplied validated status and captured actor scope.
 * Delegate detail/editor plus Packing Event-picker and Overview selection to the shared retirement owner; a
 * missing root additionally retires the opposite entry/guest and inactive source copies. Return the
 * selection without cancelling queries here, preserving independent public guest admission on ordinary
 * detail denial and live copied drafts instead of using source visibility as their lifetime owner.
 */
function deniedQueries(entry: FrontendResponseStatus, scope: FrontendRequestScope): EntityEntryRetirement {
    return entityEntryRetirement({status: entry.status, actor: scope.context, resource: listId.value,
        intent: guestRoute.value ? 'guest' : 'detail', keys: packingKeys, additionalFamilies: [packingKeys.events(scope.context), overviewKeys.all(scope.context)]});
}

/**
 * Read Packing's route entry for the current listId and explicit guest/detail intent under captured scope.
 * Pass the shared entry owner's AbortSignal to the feature API and return its generated envelope;
 * the server admits the actual intent independently of content cached by another observer. This
 * callback publishes no private subtree and performs no guest registration or domain command.
 */
function readEntry(scope: FrontendRequestScope, signal: AbortSignal): Promise<EntityResourceEntryContract> {
    return api.resourceEntry(listId.value, guestRoute.value ? 'guest' : 'detail', scope, signal);
}

/**
 * Read only the current Packing resource's public guest presentation under captured scope and optional signal.
 * The shared guest page owns its read/recovery lifecycle while the feature API validates its actual
 * guest projection; this does not fetch private items and assignment membership or infer detail admission.
 * Identity creation remains the separate explicit registration callback and is never a read side effect.
 */
function readGuestEntry(scope: FrontendRequestScope, signal?: AbortSignal) {
    return api.guestEntry(listId.value, scope, signal);
}

/**
 * Submit the supplied guest-registration input once for the current Packing resource under captured source scope.
 * Return the feature API's identity-transition result to the shared guest/confirmed-navigation owner,
 * which settles authoritative Session context and destination before publishing another actor's UI.
 * This callback performs no navigation itself and cannot automatically replay uncertain registration.
 */
function registerGuest(input: GuestRegistrationInputContract, scope: FrontendRequestScope) {
    return api.registerGuest(listId.value, input, scope);
}

</script>

<template>
    <EntityEntryPage
        :query-key="packingKeys.entry(context.session.value?.context, listId, guestRoute ? 'guest' : 'detail')"
        :initial="initialEntry" :read="readEntry" :denied-queries="deniedQueries"
    >
        <template #default="{guest}">
            <GuestEntryPage v-if="guestRoute" :entry="guest" :resource-id="listId" :destination="'/packing/' + listId"
                title-key="app.packing"
                :query-key="packingKeys.guest(context.session.value?.context, listId)"
                :read-entry="readGuestEntry" :register-guest="registerGuest" />
            <PackingPage v-else />
        </template>
    </EntityEntryPage>
</template>
