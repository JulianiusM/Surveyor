<script setup lang="ts">
// Minimal SSR fixture for the real rich-message named-slot boundary. The plus
// glyph is supplied as component content; the selected locale owns surrounding text.
import RichMessage from '../../src/frontend/components/feedback/RichMessage.vue';
</script>

<template>
    <RichMessage message="activity.recommendations.scheduleHint" :parameters="{}">
        <template #add><b>+</b></template>
    </RichMessage>
</template>
