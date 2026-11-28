<script setup lang="ts">

/**
 * Presents one action at a time from a selected practical task. Helping someone do that action
 * and allowing them to manage other people's access are separate choices over the same saved policy.
 * Settings and creation continue to own baseline evidence, sparse drafts and final submission.
 */

import type {PermissionPolicyRulesEmits, PermissionPolicyRulesProps} from '../../../types/browser/FrontendPermissionTypes';
import type {NormalizedPermissionEditorPairContract, NormalizedPermissionLocalValueContract} from '../../../types/shared/ApiSchemas';
import {nextTick, ref, useId} from 'vue';
import {permissionLocalValues, permissionResponsibilities} from '../../../common/generated/domainChoices';
import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';
import {useFrontend} from '../../app/context';
import PermissionActionChooser from './PermissionActionChooser.vue';
import FormField from '../forms/FormField.vue';

import {permissionRuleQuestions} from './permissionRuleTasks';

const props = defineProps<PermissionPolicyRulesProps>();
const emit = defineEmits<PermissionPolicyRulesEmits>();
const {messages} = useFrontend();
const id = useId();
const chooser = ref<InstanceType<typeof PermissionActionChooser>>();
const fields = ref<HTMLFieldSetElement>();

/** Open and focus the exact current action without modifying its values. */
async function revealAction(capability: string, showManagement: boolean): Promise<void> {
    if (!chooser.value?.revealAction(capability)) return;
    await nextTick();
    if (fields.value?.dataset.permissionActionFields !== capability) return;
    const management = fields.value.querySelector<HTMLDetailsElement>('[data-permission-management]');
    if (management && showManagement) management.open = true;
    fields.value.focus();
}

defineExpose({revealAction});

/** Present the ability before the choices that govern other people's access. */
function sections(pairs: readonly NormalizedPermissionEditorPairContract[]) {
    const ordinary = pairs.filter(pair => pair.responsibility === 'use');
    const management = pairs.filter(pair => pair.responsibility !== 'use')
        .sort((first, second) => permissionResponsibilities.indexOf(first.responsibility) - permissionResponsibilities.indexOf(second.responsibility));
    return [
        {advanced: false, pairs: ordinary},
        {advanced: ordinary.length > 0 || management.length > 1, pairs: management},
    ].filter(section => section.pairs.length);
}
const help = {
    use: 'permissions.rules.useHelp',
    share: 'permissions.rules.shareHelp',
    appoint: 'permissions.rules.appointHelp',
    pass: 'permissions.rules.passHelp',
} as const;
const plainHelp = {
    'resource.read': 'permissions.rules.openPageHelp',
    'resource.title.edit': 'permissions.rules.changeTitleHelp',
    'resource.delete': 'permissions.rules.deletePageHelp',
    'resource.duplicate': 'permissions.rules.copyPageHelp',
} as const;

/** Explain common page choices without relying on the internal name of a resource or policy. */
function actionHelp(pair: NormalizedPermissionEditorPairContract): string {
    return Object.hasOwn(plainHelp, pair.capability)
        ? messages.value.t(plainHelp[pair.capability as keyof typeof plainHelp]) : pair.help;
}

/** Find the caller's exact independently editable scalar field. */
function keyOf(pair: NormalizedPermissionEditorPairContract): string {
    return permissionPairKey(pair.capability, pair.responsibility);
}

/** Let a person find the exact setting needing attention even when its task is closed. */
function hasConflict(pairs: readonly NormalizedPermissionEditorPairContract[]): boolean {
    return pairs.some(pair => props.conflicts?.includes(keyOf(pair)));
}

/** There is one explicit omitted creation value, distinct from leaving a saved choice to other settings. */
function choiceLabel(value: NormalizedPermissionLocalValueContract | undefined): string | undefined {
    if (value === undefined) return props.unselected;
    return value === 'inherit' ? messages.value.t('permissions.rules.noChoiceHere') : props.labels.values[value];
}

/** Forward an explicit legal selection only while the supplied policy still admits that exact rule. */
function change(pair: NormalizedPermissionEditorPairContract, event: Event): void {
    if (props.blocked || props.readOnly || !pair.editable) return;

    // Blank is available only when the prepared creation choice had no starting value.
    const value = (event.target as HTMLSelectElement).value;
    if (!value && props.creationBaseline && props.creationBaseline[keyOf(pair)] === undefined) emit('change', keyOf(pair), undefined);
    if (permissionLocalValues.some(candidate => candidate === value)) emit('change', keyOf(pair), value as NormalizedPermissionLocalValueContract);
}
</script>

<template>
    <section v-if="pairs.length" class="d-grid gap-3" :aria-labelledby="id + '-heading'" data-permission-rules>
        <header>
            <h4 :id="id + '-heading'" class="h6 mb-1">{{ messages.t('permissions.rules.heading') }}</h4>
            <p class="small text-body-secondary mb-0" data-permission-draft-continuity>
                {{ messages.t(creationBaseline ? 'permissions.rules.creationDraftContinuity' : 'permissions.rules.draftContinuity') }}
            </p>
        </header>
        <PermissionActionChooser ref="chooser" :pairs="pairs" :conflicts="conflicts" v-slot="{action, pairs: actionPairs, actionName}">
            <fieldset ref="fields" :key="action.capability" tabindex="-1" class="d-grid gap-2" :data-permission-action-fields="action.capability">
                <legend class="h6 mb-0">{{ actionName }}</legend>
                <p v-if="actionHelp(action)" class="small text-body-secondary mb-0 text-break">{{ actionHelp(action) }}</p>
                <component v-for="section in sections(actionPairs)" :key="String(section.advanced)" :is="section.advanced ? 'details' : 'div'"
                    :class="{'border-top pt-2': section.advanced}" :data-permission-management="section.advanced ? '' : undefined">
                    <summary v-if="section.advanced" class="fw-semibold">
                        {{ messages.t('permissions.rules.management') }}
                        <small v-if="hasConflict(section.pairs)" class="ms-2 text-warning">{{ messages.t('permissions.rules.needsReview') }}</small>
                    </summary>
                    <div class="d-grid gap-3" :class="{'mt-3': section.advanced}">
                        <div v-for="pair in section.pairs" :key="keyOf(pair)" :data-permission-rule="keyOf(pair)">
                            <FormField :id="id + '-' + pair.responsibility" :label="messages.t(permissionRuleQuestions[pair.responsibility])">
                                <template #control>
                                    <p :id="id + '-' + pair.responsibility + '-help'" class="small text-body-secondary mb-2">{{
                                        messages.t(help[pair.responsibility])
                                    }}</p>
                                    <select v-if="showUnavailable || pair.editable && !readOnly" :id="id + '-' + pair.responsibility"
                                        :value="values[keyOf(pair)] ?? ''" class="form-select" :disabled="blocked || readOnly || !pair.editable"
                                        :aria-describedby="id + '-' + pair.responsibility + '-help'"
                                        :data-creation-capability="creationBaseline ? pair.capability : undefined"
                                        :data-creation-responsibility="creationBaseline ? pair.responsibility : undefined"
                                        @change="change(pair, $event)">
                                        <option v-if="creationBaseline && creationBaseline[keyOf(pair)] === undefined" value="">{{ unselected }}</option>
                                        <option v-for="value in permissionLocalValues" :key="value" :value="value">{{ choiceLabel(value) }}</option>
                                    </select>
                                    <p v-else :id="id + '-' + pair.responsibility" class="fw-semibold mb-0">{{ choiceLabel(values[keyOf(pair)]) }}</p>
                                </template>
                            </FormField>
                            <slot name="explanation" :pair="pair" :rule-key="keyOf(pair)" />
                        </div>
                    </div>
                </component>
                <p class="small text-body-secondary mb-0">{{ messages.t('permissions.rules.noChoiceHelp') }}</p>
            </fieldset>
        </PermissionActionChooser>
        <slot name="quick-changes" />
    </section>
</template>
