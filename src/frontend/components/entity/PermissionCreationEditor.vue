<script setup lang="ts">
/** Present the actual prepared new-resource audience/association draft without guessing unresolved defaults or existing-root authority. */
import type {PermissionCreationEditorProps} from '../../../types/browser/FrontendPermissionTypes';
import type {NormalizedPermissionLocalValueContract} from '../../../types/shared/ApiSchemas';
import {computed, onBeforeUnmount, ref, useId} from 'vue';
import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';
import {isPermissionEditorChoiceVisible, permissionText} from '../../../common/localization/permissionLabels';
import {useFrontend} from '../../app/context';
import AppAccordionButton from '../navigation/AppAccordionButton.vue';
import PermissionAudienceGuide from '../permissions/PermissionAudienceGuide.vue';
import PermissionCapabilityText from '../permissions/PermissionCapabilityText.vue';
import PermissionPolicyRules from '../permissions/PermissionPolicyRules.vue';
import FormField from '../forms/FormField.vue';
import ActionButton from '../feedback/ActionButton.vue';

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
const audience = computed(() => props.state.audiences.find(row => row.audience === selected.value));
const row = computed(() => audience.value?.draft
    ?? props.state.personal[selected.value]?.draft ?? props.state.groups[selected.value]?.policy);
const group = computed(() => props.state.groups[selected.value]);
let active = true;
onBeforeUnmount(() => { active = false; });

/** An unresolved empty choice stays absent; all declared local values, including explicit Inherit, remain exact machine input. */
function change(key: string, value: NormalizedPermissionLocalValueContract | undefined): void {
    if (props.blocked || !props.state.available || !row.value) return;
    row.value.values[key] = value;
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
        <fieldset :disabled="blocked || !state.available" class="d-grid gap-3">
            <FormField :id="accordionId + '-recipient'" :label="messages.t('permissions.accessEditor.who')">
                <template #control>
                    <select :id="accordionId + '-recipient'" v-model="selected" class="form-select" data-creation-permission-audience>
                        <optgroup v-if="state.audiences.length" :label="messages.t('permissions.accessEditor.audiences')">
                            <option v-for="entry in state.audiences" :key="entry.audience" :value="entry.audience">{{ labels.audiences[entry.audience] }}</option>
                        </optgroup>
                        <optgroup v-if="Object.keys(state.personal).length" :label="messages.t('permissions.accessEditor.people')">
                            <option v-for="(entry, key) in state.personal" :key="key" :value="key">{{ entry.profile.name }}</option>
                        </optgroup>
                        <optgroup v-if="Object.keys(state.groups).length" :label="messages.t('permissions.accessEditor.groups')">
                            <option v-for="(entry, key) in state.groups" :key="key" :value="key">{{ entry.draft.values.name || identityLabels?.group }}</option>
                        </optgroup>
                    </select>
                </template>
            </FormField>
            <PermissionAudienceGuide v-if="audience" :selected="audience.audience" :audiences="labels.audiences" />
            <template v-if="identityLabels">
                <div class="frontend-action-row">
                    <ActionButton variant="outline-secondary" data-creation-group @click="selected = state.addGroup()">{{ identityLabels.createGroup }}</ActionButton>
                    <ActionButton v-if="state.personal[selected] || group" variant="outline-secondary" @click="removeSelected">{{ identityLabels.cancel }}</ActionButton>
                </div>
                <details v-if="identity" class="border rounded p-2" data-creation-identities>
                    <summary class="fw-semibold">{{ identityLabels.search }}</summary>
                    <FormField :id="accordionId + '-search'" v-model="identity.query.value" :label="identityLabels.search"
                        class="mt-2" :control-data="{'data-creation-profile-query': ''}">
                        <template #append>
                            <ActionButton variant="outline-secondary" data-creation-profile-search @click="search">{{ identityLabels.search }}</ActionButton>
                        </template>
                    </FormField>
                    <label class="form-label d-block mt-2">{{ identityLabels.selectPerson }}
                        <select v-model="identity.selected.value" data-creation-profile-choice class="form-select">
                            <option value=""></option>
                            <option v-for="person in identity.options.value" :key="person.profileId" :value="person.profileId">{{ person.name }} ({{ person.username }})</option>
                        </select>
                    </label>
                    <div class="frontend-action-row">
                        <ActionButton variant="outline-secondary" :disabled="!identity.selected.value" data-creation-personal @click="addPersonal">{{ identityLabels.addPerson }}</ActionButton>
                        <ActionButton v-if="group" variant="outline-secondary" :disabled="!identity.selected.value" data-creation-member
                            @click="identity.addMember(selected)">{{ identityLabels.addMember }}</ActionButton>
                    </div>
                </details>
                <div v-if="group" data-creation-group-fields class="border rounded p-2">
                    <FormField :id="accordionId + '-group-name'" v-model="group.draft.values.name" :label="identityLabels.name"
                        :max-length="255" :required="expanded" :control-data="{'data-creation-group-name': ''}" />
                    <ul class="list-group list-group-flush">
                        <li v-for="member in group.members.filter(member => JSON.parse(group!.draft.values.members).includes(member.id.toLowerCase()))"
                            :key="member.id" class="list-group-item d-flex align-items-center justify-content-between gap-2 flex-wrap px-1 bg-transparent">
                            <span class="text-break">{{ member.name }}</span>
                            <ActionButton variant="outline-secondary" class="btn-sm"
                                @click="state.setGroupMember(selected, member, false)">{{ identityLabels.removeMember }}</ActionButton>
                        </li>
                    </ul>
                </div>
            </template>
            <PermissionPolicyRules v-if="row" :key="selected" :pairs="presentedPairs" :values="row.values" :labels="labels"
                :blocked="blocked || !state.available" :creation-baseline="row.baseline.values"
                :unselected="labels.unselected" show-unavailable @change="change" />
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
