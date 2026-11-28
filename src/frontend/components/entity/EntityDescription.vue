<script setup lang="ts">

/**
 * Presents an already admitted read-only entity description with the shared escaped newline behavior.
 * The caller supplies text, optional paragraph hook/classes and separator policy; computed lines preserve
 * blank-line breaks while Vue interpolation escapes each line instead of inserting HTML. Ordinary text
 * whitespace retains the original wrapping rather than pre-wrap indentation. This component owns no draft,
 * permission, parser or persistence operation and does not infer access from a cached description value.
 */


import type {EntityDescriptionProps} from '../../../types/browser/FrontendComponentTypes';
import {computed} from 'vue';

// The admitted feature supplies its read-only description. This presentation
// owns newline rendering only; it retains no draft, permission or HTML content.
const props = withDefaults(defineProps<EntityDescriptionProps>(), {paragraphId: 'planDesc', paragraphClass: 'mb-0 mt-2'});
const lines = computed(() => props.description?.split('\n') ?? []);
</script>

<template>

    <!-- Interpolation keeps authored text escaped. Explicit breaks preserve
         blank lines and paragraph gaps. Normal text whitespace avoids
         pre-wrap's extra spaces/tabs changing the original line wrapping. -->
    <template v-if="description">

        <!-- Lists retain their paragraph hook and spacing. Other admitted
             descriptions can supply their own paragraph without copying escaping
             or newline behavior; surrounding labels/columns stay feature-owned. -->
        <p :id="paragraphId ?? undefined" :class="paragraphClass"><template v-for="(line, index) in lines" :key="index">{{ line }}<br v-if="index < lines.length - 1" /></template></p>
        <hr v-if="separator" class="mb-1 mt-0" />
    </template>
</template>
