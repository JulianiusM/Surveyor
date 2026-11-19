<script setup lang="ts">

/**
 * Binds an admitted Drivers list to the common Settings dialog using actual Drivers API operations and scoped query families.
 * Props provide resource identity/title and independent metadata availability. The wrapper supplies
 * basic metadata read/PATCH, profile search/admin/default permissions, header, archive/delete and
 * Event-link operations plus duplication route. The common dialog/editors retain draft, command,
 * image and denial lifetimes; emitted close/saved/accessLost events return to the owning detail page
 * without maintaining another settings projection or permission store in this wrapper.
 */



import type {DriversMetadataContract, DriversMetadataPatchContract} from '../../../types/shared/ApiSchemas';
import type {FrontendEditorEmits} from '../../../types/browser/FrontendComponentTypes';

import type {DriversSettingsProps} from '../../../types/browser/FrontendListTypes';

import type {EntityMetadataSnapshot, EntityMetadataValues} from '../../../types/browser/FrontendEntityTypes';
import type {FrontendRead, FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import {computed} from 'vue';
import {useFrontend} from '../../app/context';
import {driversKeys} from '../../app/queries/queryKeys';
import {useDriversApi} from './api';
import BasicEntityMetadataFields from '../../components/entity/BasicEntityMetadataFields.vue';
import EntitySettingsDialog from '../../components/entity/EntitySettingsDialog.vue';

// Drivers supplies actual generated operations and its scoped query families.
// Shared settings, metadata, access, image, event and lifecycle owners retain
// their existing draft/command responsibilities without a second settings store.
const props = defineProps<DriversSettingsProps>();
const emit = defineEmits<FrontendEditorEmits>();
const context = useFrontend();
const api = useDriversApi(context);
const key = computed(() => driversKeys.settings(context.session.value?.context, props.listId));
const profiles = computed(() => driversKeys.profilesFamily(context.session.value?.context, props.listId));
const metadataProps = computed(() => ({prefix: 'drivers', resourceId: props.listId, resourceTitle: props.listTitle,
    queryKey: driversKeys.metadata(context.session.value?.context, props.listId), read: readMetadata, save: saveMetadata}));

/**
 * Build the actual Drivers profile-search query key for the supplied search text and current actor/list props.
 * The dialog supplies text/disclosure and owns its query lifecycle; this feature callback preserves
 * resource/actor family isolation using the canonical key owner. It performs no search or profile
 * selection itself and does not treat a remembered result as current administrator authority.
 */
function profileKey(query: string) { return driversKeys.profiles(context.session.value?.context, props.listId, query); }

/**
 * Adapt the shared editor's requested ID/scope/AbortSignal/prior envelope to the generated Drivers metadata read.
 * Preserve conditional read/ETag behavior with the feature's actual contract at the boundary.
 * Return the existing result or failure unchanged; shared editor/query owners retain baseline,
 * cancellation and permission/token review instead of copying that state into Settings.
 */
function readMetadata(id: string, scope: FrontendRequestScope, signal?: AbortSignal, previous?: FrontendRead<EntityMetadataSnapshot>) {
    return api.metadata(id, scope, signal, previous as FrontendRead<DriversMetadataContract> | undefined);
}

/**
 * Pass the shared editor's sparse values, original comparison token and captured scope to Drivers metadata PATCH.
 * Narrow only the feature wire projection and let its generated API validate/dispatch.
 * The existing editor command owns rejection, unknown delivery and fresh-authority adoption;
 * this wrapper sends no second command and never updates an optimistic saved baseline.
 */
function saveMetadata(id: string, patch: EntityMetadataValues, token: string, scope: FrontendRequestScope) {
    return api.saveMetadata(id, patch as DriversMetadataPatchContract, token, scope);
}

const operations = {settings: api.settings.bind(api), profiles: api.profiles.bind(api),
    setDefaults: api.setDefaults.bind(api), addAdmin: api.addAdmin.bind(api), updateAdmin: api.updateAdmin.bind(api),
    removeAdmin: api.removeAdmin.bind(api), uploadHeader: api.uploadHeader.bind(api), removeHeader: api.removeHeader.bind(api),
    archive: api.archive.bind(api), deleteResource: api.deleteDrivers.bind(api),
    eventPicker: api.eventPicker, linkEvent: api.linkEvent.bind(api)};
</script>

<template>
    <EntitySettingsDialog :resource-id="listId" :resource-title="listTitle" :metadata-available="metadataAvailable"
        :prepared-access="preparedAccess ? 'drivers' : undefined"
        :metadata-component="BasicEntityMetadataFields" :metadata-props="metadataProps" :operations="operations"
        :settings-key="key" :profile-key="profileKey" :profile-family="profiles"
        :duplicate-to="'/drivers/' + listId + '/duplicate'" deleted-key="drivers.deleted"
        @close="emit('close')" @saved="emit('saved')" @access-lost="emit('accessLost')" />
</template>
