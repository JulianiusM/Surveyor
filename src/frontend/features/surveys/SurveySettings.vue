<script setup lang="ts">

/**
 * Adapts an admitted Survey's owner-only Settings operations to the shared resource Settings dialog.
 * Props identify the Survey/title; the wrapper provides actual settings/metadata keys, generated
 * metadata read/PATCH adapters, header/archive/delete operations and duplicate destination. Basic
 * metadata fields retain the shared draft/review/token workflow, and close/saved/accessLost events
 * return to the feature page. Survey supplies no Event parent, permission matrix, administrator or
 * automation operation here, so the common dialog exposes only capabilities in this real adapter.
 */



import type {SurveyMetadataContract, SurveyMetadataPatchContract} from '../../../types/shared/ApiSchemas';
import type {FrontendEditorEmits} from '../../../types/browser/FrontendComponentTypes';

import type {SurveySettingsProps} from '../../../types/browser/FrontendSurveyTypes';


import type {EntityMetadataSnapshot, EntityMetadataValues} from '../../../types/browser/FrontendEntityTypes';
import type {FrontendRead, FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import {computed} from 'vue';
import {useFrontend} from '../../app/context';
import {surveyKeys} from '../../app/queries/queryKeys';
import {useSurveysApi} from './api';
import BasicEntityMetadataFields from '../../components/entity/BasicEntityMetadataFields.vue';
import EntitySettingsDialog from '../../components/entity/EntitySettingsDialog.vue';

// Survey supplies its owner-only projection to the matching shared editors.
// It has no parent event, permission matrix, administrators or automation panel.
const props = defineProps<SurveySettingsProps>();
const emit = defineEmits<FrontendEditorEmits>();
const context = useFrontend();
const api = useSurveysApi(context);
const key = computed(() => surveyKeys.settings(context.session.value?.context, props.surveyId));
const metadataProps = computed(() => ({prefix: 'survey', resourceId: props.surveyId, resourceTitle: props.surveyTitle,
    queryKey: surveyKeys.metadata(context.session.value?.context, props.surveyId), read: readMetadata, save: saveMetadata}));

/**
 * Read the requested Survey metadata under the shared editor's captured scope, optional AbortSignal and prior read envelope.
 * Narrow the editor's generic metadata envelope to the generated Survey contract at this feature
 * boundary, preserving conditional read/ETag behavior in the actual API. Return that result/failure
 * unchanged; this wrapper owns no cached baseline, permission calculation or separate query.
 */
function readMetadata(id: string, scope: FrontendRequestScope, signal?: AbortSignal, previous?: FrontendRead<EntityMetadataSnapshot>) {
    return api.metadata(id, scope, signal, previous as FrontendRead<SurveyMetadataContract> | undefined);
}

/**
 * Submit the shared editor's sparse values as the generated Survey metadata PATCH with its original comparison token/scope.
 * The feature API validates/dispatches the actual payload, while the editor owns draft retention,
 * review and post-save authority. Return the existing operation result/failure without advancing
 * a local token, copying fields or creating another command owner.
 */
function saveMetadata(id: string, patch: EntityMetadataValues, token: string, scope: FrontendRequestScope) {
    return api.saveMetadata(id, patch as SurveyMetadataPatchContract, token, scope);
}
const operations = {settings: api.settings.bind(api), uploadHeader: api.uploadHeader.bind(api),
    removeHeader: api.removeHeader.bind(api), archive: api.archive.bind(api), deleteResource: api.deleteSurvey.bind(api)};
</script>

<template>
    <EntitySettingsDialog :resource-id="surveyId" :resource-title="surveyTitle" metadata-available
        :metadata-component="BasicEntityMetadataFields" :metadata-props="metadataProps" :operations="operations"
        :settings-key="key" :duplicate-to="'/survey/' + surveyId + '/duplicate'" deleted-key="survey.deleted"
        @close="emit('close')" @saved="emit('saved')" @access-lost="emit('accessLost')" />
</template>
