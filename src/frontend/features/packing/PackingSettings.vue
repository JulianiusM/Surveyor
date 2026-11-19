<script setup lang="ts">

/**
 * Adapts an admitted Packing list's real operations and query families to the shared Settings dialog.
 * Props identify list/title and independent metadata availability; basic metadata uses its conditional
 * Packing projection and sparse common patch, while the adapter supplies profile/admin/defaults,
 * header, archive/delete and Event-link operations with the Packing duplicate route. Shared controls
 * own draft, command, image/access/parent-editor recovery, and close/saved/accessLost return to the
 * parent detail page. No endpoint, saved permission mirror or parallel Settings state is constructed here.
 */



import type {BasicEntityMetadataPatchContract, PackingMetadataContract} from '../../../types/shared/ApiSchemas';
import type {FrontendEditorEmits} from '../../../types/browser/FrontendComponentTypes';

import type {DriversSettingsProps} from '../../../types/browser/FrontendListTypes';

import type {EntityMetadataSnapshot, EntityMetadataValues} from '../../../types/browser/FrontendEntityTypes';
import type {FrontendRead, FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import {computed} from 'vue';
import {useFrontend} from '../../app/context';
import {packingKeys} from '../../app/queries/queryKeys';
import {usePackingApi} from './api';
import BasicEntityMetadataFields from '../../components/entity/BasicEntityMetadataFields.vue';
import EntitySettingsDialog from '../../components/entity/EntitySettingsDialog.vue';

// The feature supplies generated operation selection, actual metadata fields and
// scoped cache families. The shared dialog owns all matching root-settings flows.
const props = defineProps<DriversSettingsProps>();
const emit = defineEmits<FrontendEditorEmits>();
const context = useFrontend();
const api = usePackingApi(context);
const key = computed(() => packingKeys.settings(context.session.value?.context, props.listId));
const profiles = computed(() => packingKeys.profilesFamily(context.session.value?.context, props.listId));
const metadataProps = computed(() => ({prefix: 'packing', resourceId: props.listId, resourceTitle: props.listTitle,
    queryKey: packingKeys.metadata(context.session.value?.context, props.listId), read: readMetadata, save: saveMetadata}));

/**
 * Build the canonical Packing profile-search key from supplied text, current actor and live list prop.
 * The shared dialog owns disclosure, query dispatch and selection; this callback maintains the
 * feature's actual family boundary for cache isolation/retirement. It stores no profiles,
 * initiates no HTTP and cannot confer administrator authority from a prior search result.
 */
function profileKey(query: string) { return packingKeys.profiles(context.session.value?.context, props.listId, query); }

/**
 * Read Packing's generated conditional metadata using the editor's requested ID, captured scope, optional signal and previous envelope.
 * Narrow the generic envelope only at this feature API boundary and preserve its actual response/
 * ETag/failure contract. The shared field editor retains the sole draft, read cache and recovery
 * workflow; no baseline or permission/token state is duplicated in this adapter.
 */
function readMetadata(id: string, scope: FrontendRequestScope, signal?: AbortSignal, previous?: FrontendRead<EntityMetadataSnapshot>) {
    return api.metadata(id, scope, signal, previous as FrontendRead<PackingMetadataContract> | undefined);
}

/**
 * Dispatch the existing sparse basic-metadata PATCH for this requested Packing ID with its reviewed token/scope.
 * The feature API preserves generated validation and the shared editor retains rejection, unknown
 * result and fresh-authority review. Return the actual result/failure without inventing defaults,
 * optimistically adopting a token or introducing a second metadata command.
 */
function saveMetadata(id: string, patch: EntityMetadataValues, token: string, scope: FrontendRequestScope) {
    return api.saveMetadata(id, patch as BasicEntityMetadataPatchContract, token, scope);
}

// Bind methods to the feature's existing adapter; no shared control constructs endpoints.
const operations = {settings: api.settings.bind(api), profiles: api.profiles.bind(api),
    setDefaults: api.setDefaults.bind(api), addAdmin: api.addAdmin.bind(api), updateAdmin: api.updateAdmin.bind(api),
    removeAdmin: api.removeAdmin.bind(api), uploadHeader: api.uploadHeader.bind(api), removeHeader: api.removeHeader.bind(api),
    archive: api.archive.bind(api), deleteResource: api.deletePacking.bind(api),
    eventPicker: api.eventPicker, linkEvent: api.linkEvent.bind(api)};
</script>

<template>
    <EntitySettingsDialog :resource-id="listId" :resource-title="listTitle" :metadata-available="metadataAvailable"
        :prepared-access="preparedAccess ? 'packing' : undefined"
        :metadata-component="BasicEntityMetadataFields" :metadata-props="metadataProps" :operations="operations"
        :settings-key="key" :profile-key="profileKey" :profile-family="profiles"
        :duplicate-to="'/packing/' + listId + '/duplicate'" deleted-key="packing.deleted"
        @close="emit('close')" @saved="emit('saved')" @access-lost="emit('accessLost')" />
</template>
