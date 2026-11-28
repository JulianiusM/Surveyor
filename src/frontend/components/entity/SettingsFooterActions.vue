<script setup lang="ts">
/** Place the same editor-owned actions in the active Settings footer when it exists. */

import type {SettingsFooterActionsProps} from '../../../types/browser/FrontendComponentTypes';

defineOptions({inheritAttrs: false});
defineProps<SettingsFooterActionsProps>();
</script>

<template>
    <Teleport :to="target ?? 'body'" :disabled="!target">
        <fieldset v-show="!hidden" v-bind="$attrs" :disabled="locked" class="frontend-action-row border-0 p-0"
            :class="target ? 'entity-settings-footer-actions' : 'mt-3'">
            <slot />
        </fieldset>
    </Teleport>
</template>
