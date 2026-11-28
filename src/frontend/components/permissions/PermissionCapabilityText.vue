<script setup lang="ts">
/** Show the catalogue's localized name and meaning for a permission already selected by the caller. */

import type {PermissionCapabilityTextProps} from '../../../types/browser/FrontendPermissionTypes';
import {computed} from 'vue';
import {permissionText} from '../../../common/localization/permissionLabels';
import {useFrontend} from '../../app/context';

const props = defineProps<PermissionCapabilityTextProps>();
const {messages} = useFrontend();
const wording = computed(() => permissionText(props.capability, messages.value.t, props.resourceType));
</script>

<template>
    <span v-if="responsibilityLabel">{{ wording.label }} · {{ responsibilityLabel }}</span>
    <div v-else class="fw-semibold">{{ title ?? wording.label }}</div>
    <small v-if="wording.help" class="d-block text-body-secondary">{{ wording.help }}</small>
</template>
