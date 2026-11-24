<script setup lang="ts">
/** Present the actual prepared new-resource audience/association draft without guessing unresolved defaults or existing-root authority. */
import type {PermissionCreationEditorProps} from '../../../types/browser/FrontendPermissionTypes';
import type {NormalizedPermissionLocalValueContract} from '../../../types/shared/ApiSchemas';
import {computed, onBeforeUnmount, ref, useId} from 'vue';
import {permissionLocalValues} from '../../../common/generated/domainChoices';
import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';
import {isPermissionEditorChoiceVisible, permissionText} from '../../../common/localization/permissionLabels';
import {useFrontend} from '../../app/context';
import AppAccordionButton from '../navigation/AppAccordionButton.vue';
import PermissionCapabilityText from '../permissions/PermissionCapabilityText.vue';

const props = defineProps<PermissionCreationEditorProps>();
const accordionId = useId();
const expanded = ref(false);
const {messages} = useFrontend();
const presentedPairs = computed(() => props.state.context.pairs.filter(pair => isPermissionEditorChoiceVisible(props.state.context.resourceType, pair.capability)).map(pair => ({...pair,
    ...permissionText(pair.capability, messages.value.t, props.state.context.resourceType),
})));
const presentedOptionalPairs = computed(() => props.state.context.optionalPairs.filter(pair =>
    isPermissionEditorChoiceVisible(props.state.context.resourceType, pair.capability)));
const labels = computed(() => {
    if (props.labels) return props.labels;
    const {t} = messages.value;
    return {
        policies: t('packing.access'), local: t('permissions.accessEditor.local'),
        values: {inherit: t('permissions.accessEditor.inherit'), allow: t('permissions.changeReview.allowed'),
            deny: t('permissions.accessEditor.deny')},
        audiences: {everyone: t('permissions.accessEditor.everyone'), profile: t('permissions.accessEditor.profile'),
            guest: t('permissions.accessEditor.guest'), fullAccount: t('permissions.accessEditor.fullAccount'),
            participant: t('permissions.accessEditor.participant')},
        responsibilities: {use: t('permissions.changeReview.use'), share: t('permissions.changeReview.share'),
            appoint: t('permissions.changeReview.appoint'), pass: t('permissions.changeReview.pass')},
        unselected: t('permissions.creation.unselected'), incomplete: t('permissions.creation.incomplete'),
        inheritance: t('permissions.creation.inheritance'), mandatory: t('permissions.creation.mandatory'),
        incompatible: t('permissions.creation.incompatible'),
    };
});
const identityLabels = computed(() => {
    if (props.identityLabels) return props.identityLabels;
    if (!props.identity) return;
    const {t} = messages.value;
    return {
        addPerson: t('permissions.accessEditor.addPerson'), search: t('permissions.accessEditor.search'),
        selectPerson: t('permissions.accessEditor.selectPerson'), group: t('permissions.accessEditor.group'),
        createGroup: t('permissions.accessEditor.createGroup'), name: t('permissions.accessEditor.name'),
        addMember: t('permissions.accessEditor.addMember'), removeMember: t('permissions.accessEditor.removeMember'),
        cancel: t('common.cancel'),
    };
});
const selected = ref<string>(props.state.audiences[0]?.audience ?? '');
const row = computed(() => props.state.audiences.find(row => row.audience === selected.value)?.draft
    ?? props.state.personal[selected.value]?.draft ?? props.state.groups[selected.value]?.policy);
const group = computed(() => props.state.groups[selected.value]);
const responsibilities = computed(() => [...new Set(presentedPairs.value.map(pair => pair.responsibility))]);
let active = true;
onBeforeUnmount(() => { active = false; });

/** An unresolved empty choice stays absent; all declared local values, including explicit Inherit, remain exact machine input. */
function change(key: string, event: Event): void {
    if (props.blocked || !props.state.available || !row.value) return;
    const value = (event.target as HTMLSelectElement).value;
    row.value.values[key] = value === '' ? undefined : value as NormalizedPermissionLocalValueContract;
}

/** Only the actual mounted panel may publish its delivered identity choices; the parent still owns creation settlement. */
function search(): Promise<void> | undefined { return props.identity?.search(() => active); }

/** Select a delivered stable Profile and reveal its retained local policy, never a policy copied from another resource. */
function addPersonal(): void {
    if (props.blocked || !active) return;
    const key = props.identity?.addPersonal();
    if (key) selected.value = key;
}

/** Removing a local unsubmitted subject discards that explicit form only and performs no persisted header/Group deletion. */
function removeSelected(): void {
    if (props.blocked || !active) return;
    delete props.state.personal[selected.value];
    delete props.state.groups[selected.value];
    selected.value = props.state.audiences[0]?.audience ?? '';
}
</script>

<template>
    <section class="accordion" data-permission-creation data-creation-permissions>
        <div class="accordion-item bg-dark border-secondary">
            <h2 class="accordion-header">
                <AppAccordionButton :id="accordionId + '-heading'" class="text-light bg-dark"
                    :expanded="expanded" :controls="accordionId + '-panel'" :disabled="blocked" @click="expanded = !expanded">
                    <i class="bi bi-shield-lock me-2" aria-hidden="true"></i>{{ labels.policies }}
                </AppAccordionButton>
            </h2>
            <div v-show="expanded" :id="accordionId + '-panel'" class="accordion-body"
                role="region" :aria-labelledby="accordionId + '-heading'">
        <p v-if="state.context.completeness === 'partial'" class="text-muted" data-unresolved>{{ labels.incomplete }}</p>
        <p v-if="!state.available" class="text-warning">{{ labels.incompatible }}</p>
        <fieldset :disabled="blocked || !state.available">
            <label>{{ labels.policies }}
                <select v-model="selected" class="form-select" data-creation-permission-audience>
                    <option v-for="entry in state.audiences" :key="entry.audience" :value="entry.audience">{{ labels.audiences[entry.audience] }}</option>
                    <option v-for="(entry, key) in state.personal" :key="key" :value="key">{{ entry.profile.name }}</option>
                    <option v-for="(entry, key) in state.groups" :key="key" :value="key">{{ entry.draft.values.name || identityLabels?.group }}</option>
                </select>
            </label>
            <template v-if="identityLabels">
                <button type="button" data-creation-group @click="selected = state.addGroup()">{{ identityLabels.createGroup }}</button>
                <button v-if="state.personal[selected] || group" type="button" @click="removeSelected">{{ identityLabels.cancel }}</button>
                <div v-if="identity" data-creation-identities>
                    <label>{{ identityLabels.search }}<input v-model="identity.query.value" data-creation-profile-query /></label>
                    <button type="button" data-creation-profile-search @click="search">{{ identityLabels.search }}</button>
                    <label>{{ identityLabels.selectPerson }}
                        <select v-model="identity.selected.value" data-creation-profile-choice>
                            <option value=""></option><option v-for="person in identity.options.value" :key="person.profileId" :value="person.profileId">{{ person.name }} ({{ person.username }})</option>
                        </select>
                    </label>
                    <button type="button" :disabled="!identity.selected.value" data-creation-personal @click="addPersonal">{{ identityLabels.addPerson }}</button>
                    <button v-if="group" type="button" :disabled="!identity.selected.value" data-creation-member @click="identity.addMember(selected)">{{ identityLabels.addMember }}</button>
                </div>
                <div v-if="group" data-creation-group-fields>
                    <label>{{ identityLabels.name }}<input v-model="group.draft.values.name" maxlength="255"
                        :required="expanded" data-creation-group-name /></label>
                    <ul><li v-for="member in group.members.filter(member => JSON.parse(group!.draft.values.members).includes(member.id.toLowerCase()))" :key="member.id">
                        {{ member.name }}<button type="button" @click="state.setGroupMember(selected, member, false)">{{ identityLabels.removeMember }}</button>
                    </li></ul>
                </div>
            </template>
            <template v-if="row">
                <details v-for="responsibility in responsibilities" :key="responsibility" :open="responsibility === 'use'">
                    <summary>{{ labels.responsibilities[responsibility] }}</summary>
                    <label v-for="pair in presentedPairs.filter(pair => pair.responsibility === responsibility)"
                        :key="permissionPairKey(pair.capability, pair.responsibility)" class="d-block my-2">
                        <span>{{ pair.label }}</span>
                        <small class="d-block text-body-secondary">{{ pair.help }}</small>
                        <select :value="row.values[permissionPairKey(pair.capability, pair.responsibility)] ?? ''" class="form-select"
                            :aria-label="pair.label + ' ' + labels.local"
                            :data-creation-capability="pair.capability" :data-creation-responsibility="pair.responsibility"
                            @change="change(permissionPairKey(pair.capability, pair.responsibility), $event)">
                            <option v-if="row.baseline.values[permissionPairKey(pair.capability, pair.responsibility)] === undefined" value="">{{ labels.unselected }}</option>
                            <option v-for="value in permissionLocalValues" :key="value" :value="value">{{ labels.values[value] }}</option>
                        </select>
                    </label>
                </details>
            </template>
            <fieldset v-if="presentedOptionalPairs.length || state.context.mandatoryPairs.length" :disabled="!connected">
                <legend>{{ labels.inheritance }}</legend>
                <label v-for="pair in presentedOptionalPairs" :key="permissionPairKey(pair.capability, pair.responsibility)" class="d-block">
                    <input v-model="state.optional.values[permissionPairKey(pair.capability, pair.responsibility)]" type="checkbox">
                    <PermissionCapabilityText :capability="pair.capability" :resource-type="state.context.resourceType"
                        :responsibility-label="labels.responsibilities[pair.responsibility]" />
                </label>
                <p>{{ labels.mandatory }}</p>
                <ul>
                    <li v-for="pair in state.context.mandatoryPairs" :key="permissionPairKey(pair.capability, pair.responsibility)">
                        <PermissionCapabilityText :capability="pair.capability" :resource-type="state.context.resourceType"
                            :responsibility-label="labels.responsibilities[pair.responsibility]" />
                    </li>
                </ul>
            </fieldset>
        </fieldset>
            </div>
        </div>
    </section>
</template>
