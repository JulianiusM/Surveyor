<script setup lang="ts">
/** Present the actual prepared new-resource audience/association draft without guessing unresolved defaults or existing-root authority. */
import type {PermissionCreationEditorProps} from '../../../types/browser/FrontendPermissionTypes';
import type {NormalizedPermissionLocalValueContract} from '../../../types/shared/ApiSchemas';
import {computed, onBeforeUnmount, ref} from 'vue';
import {permissionLocalValues} from '../../../common/generated/domainChoices';
import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';

const props = defineProps<PermissionCreationEditorProps>();
const selected = ref<string>(props.state.audiences[0]?.audience ?? '');
const row = computed(() => props.state.audiences.find(row => row.audience === selected.value)?.draft
    ?? props.state.personal[selected.value]?.draft ?? props.state.groups[selected.value]?.policy);
const group = computed(() => props.state.groups[selected.value]);
const responsibilities = computed(() => [...new Set(props.state.context.pairs.map(pair => pair.responsibility))]);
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
    <section data-permission-creation>
        <p v-if="state.context.completeness === 'partial'" class="text-muted" data-unresolved>{{ labels.incomplete }}</p>
        <p v-if="!state.available" class="text-warning">{{ labels.incompatible }}</p>
        <fieldset :disabled="blocked || !state.available">
            <label>{{ labels.policies }}
                <select v-model="selected" class="form-select">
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
                    <label>{{ identityLabels.name }}<input v-model="group.draft.values.name" maxlength="255" required data-creation-group-name /></label>
                    <ul><li v-for="member in group.members.filter(member => JSON.parse(group!.draft.values.members).includes(member.id.toLowerCase()))" :key="member.id">
                        {{ member.name }}<button type="button" @click="state.setGroupMember(selected, member, false)">{{ identityLabels.removeMember }}</button>
                    </li></ul>
                </div>
            </template>
            <template v-if="row">
                <details v-for="responsibility in responsibilities" :key="responsibility" :open="responsibility === 'use'">
                    <summary>{{ labels.responsibilities[responsibility] }}</summary>
                    <label v-for="pair in state.context.pairs.filter(pair => pair.responsibility === responsibility)"
                        :key="permissionPairKey(pair.capability, pair.responsibility)" class="d-block my-2">
                        <span :title="pair.help">{{ pair.label }}</span>
                        <select :value="row.values[permissionPairKey(pair.capability, pair.responsibility)] ?? ''" class="form-select"
                            :aria-label="pair.label + ' ' + labels.local"
                            @change="change(permissionPairKey(pair.capability, pair.responsibility), $event)">
                            <option v-if="row.baseline.values[permissionPairKey(pair.capability, pair.responsibility)] === undefined" value="">{{ labels.unselected }}</option>
                            <option v-for="value in permissionLocalValues" :key="value" :value="value">{{ labels.values[value] }}</option>
                        </select>
                    </label>
                </details>
            </template>
            <fieldset :disabled="!connected">
                <legend>{{ labels.inheritance }}</legend>
                <label v-for="pair in state.context.optionalPairs" :key="permissionPairKey(pair.capability, pair.responsibility)" class="d-block">
                    <input v-model="state.optional.values[permissionPairKey(pair.capability, pair.responsibility)]" type="checkbox">
                    {{ state.context.pairs.find(candidate => candidate.capability === pair.capability)?.label }} / {{ labels.responsibilities[pair.responsibility] }}
                </label>
                <p>{{ labels.mandatory }}</p>
                <ul>
                    <li v-for="pair in state.context.mandatoryPairs" :key="permissionPairKey(pair.capability, pair.responsibility)">
                        {{ state.context.pairs.find(candidate => candidate.capability === pair.capability)?.label }} / {{ labels.responsibilities[pair.responsibility] }}
                    </li>
                </ul>
            </fieldset>
        </fieldset>
    </section>
</template>
