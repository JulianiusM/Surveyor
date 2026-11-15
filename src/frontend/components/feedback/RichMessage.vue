<script setup lang="ts" generic="TKey extends RichMessageKey">

/**
 * Renders a generated rich localization message using catalog-declared named nodes and scalar parameters.
 * The typed message key/parameter props select the current translated text, and authored Vue slots supply
 * only the catalog's permitted node positions. Runtime slot checks run on each render so dynamic callers
 * cannot introduce undeclared bindings; scalar user values remain substitutions rather than parser input.
 * The shared application binding owns locale/resource updates; this renderer owns no independent catalog or locale state.
 */


import type {MessageNodes, RichMessageKey} from '../../../types/shared/LocalizationTypes';
import type {RichMessageSlots, RichMessageProps} from '../../../types/browser/FrontendFeedbackTypes';

import {computed} from 'vue';
import {TranslationComponent as I18next} from 'i18next-vue';
import {assertRichMessageNodes} from '../../../common/localization/translator';
import {useFrontend} from '../../app/context';

// Catalog declarations own placement and names; features supply authored nodes.
// Parameters remain required here, including an explicit empty object for a
// node-only message. The shared translator checks their runtime scalar types.
const props = defineProps<RichMessageProps<TKey>>();
const {messages} = useFrontend();
const slots = defineSlots<RichMessageSlots<TKey>>();
const content = computed(() => messages.value.rich(props.message, props.parameters));

/**
 * Validate the current message key's actual slot names before returning its translated rich text.
 * Read props, current slots and the reactive content computed for this render; assertRichMessageNodes
 * throws for undeclared/missing bindings rather than rendering an inconsistent dynamic message. Return
 * only catalog-authored text to the binding, leaving scalar parameter values in its separate substitution slots.
 */
function translation(): string {
    assertRichMessageNodes(props.message, Object.keys(slots));
    return content.value.text;
}
</script>

<template>
    <I18next :translation="translation()">
        <template v-for="(_slot, name) in slots" #[name]>
            <slot :name="name as MessageNodes[TKey]" />
        </template>
        <template v-for="(value, name) in content.values" #[name]>{{ value }}</template>
    </I18next>
</template>
