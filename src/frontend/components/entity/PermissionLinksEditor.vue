<script setup lang="ts">
/**
 * Presents actual prepared generic-link management without receiving or constructing a secret URL.
 * The injected composition owns one command and metadata drafts. Native forms validate explicit
 * finite budgets, and discontinuation remains a separate deliberate action over the fixed saved offer.
 */
import type {PermissionLinksEditorProps} from '../../../types/browser/FrontendPermissionLinkTypes';
import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';
import {onBeforeUnmount, useId} from 'vue';
import CommandFeedback from '../feedback/CommandFeedback.vue';
import PermissionCapabilityText from '../permissions/PermissionCapabilityText.vue';
import {InvalidInputError} from '../../app/transport/errors';
import {validateNormalizedPermissionLinkBudget} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionLinkBudget.mjs';

const props = defineProps<PermissionLinksEditorProps>();
const links = props.links;
const id = useId();
onBeforeUnmount(links.retire);

/** Native form validity precedes creation; local input failures retain values without dispatching a request. */
async function create(event: Event): Promise<void> {
    if (!(event.currentTarget as HTMLFormElement).reportValidity()) return;
    try { await links.create(); }
    catch (failure) {
        if (!(failure instanceof InvalidInputError)) throw failure;
        if (links.current.value) links.command.setError(failure);
    }
}

/** Validate the selected row's actual sparse metadata before one command submission. */
async function save(event: Event, linkId: string): Promise<void> {
    if (!(event.currentTarget as HTMLFormElement).reportValidity()) return;
    try { await links.save(linkId); }
    catch (failure) {
        if (!(failure instanceof InvalidInputError)) throw failure;
        if (links.current.value) links.command.setError(failure);
    }
}

/** Keep number-control input as explicit text; Vue's automatic number coercion must not alter draft comparisons. */
function finiteInput(event: Event, values: typeof links.creation.values): void {
    const input = event.target as HTMLInputElement;
    values.remainingUses = input.value;
    input.setCustomValidity(input.value && !validateNormalizedPermissionLinkBudget(Number(input.value)) ? props.labels.invalidBudget : '');
}

/** Use the host's current responsibility wording without replacing a retained historical identity. */
function responsibilityLabel(value: string): string {
    return props.labels.responsibilities[value as keyof typeof props.labels.responsibilities] ?? value;
}

/** Obtain explicit human confirmation; the backend independently checks current full-pair authority and comparison. */
async function discontinue(linkId: string): Promise<void> {
    if (links.blocked.value || !window.confirm(props.labels.confirmDiscontinue)) return;
    await links.discontinue(linkId);
}
</script>

<template>
    <section v-if="links.current.value" data-permission-links>
        <h3>{{ labels.title }}</h3>
        <CommandFeedback :feedback="links.command.feedback" />
        <button type="button" :disabled="links.localBlocked.value" @click="links.refresh">{{ labels.refresh }}</button>
        <template v-if="links.command.uncertain.value">
            <button type="button" :disabled="links.command.pending.value || links.command.recovering.value"
                @click="links.reviewUnknown.inspect">{{ labels.review }}</button>
            <button type="button" :disabled="!links.reviewUnknown.inspected.value || links.command.recovering.value"
                @click="links.reviewUnknown.acknowledge">{{ labels.acknowledge }}</button>
        </template>
        <p>{{ labels.manageable(links.page.value.manageableCount) }}</p>
        <p v-if="links.page.value.insufficientAccessCount">{{ labels.insufficient(links.page.value.insufficientAccessCount) }}</p>

        <form v-if="links.mayCreate.value || links.creation.dirty || links.selection.dirty" data-link-create @submit.prevent="create">
            <fieldset :disabled="!!links.blocked.value">
                <legend>{{ labels.create }}</legend>
                <label v-for="pair in links.presentedChoices.value" :key="permissionPairKey(pair.capability, pair.responsibility)" class="d-block">
                    <input v-model="links.selection.values[permissionPairKey(pair.capability, pair.responsibility)]" type="checkbox"
                        :disabled="!pair.editable && !links.selection.values[permissionPairKey(pair.capability, pair.responsibility)]" />
                    <PermissionCapabilityText :capability="pair.capability" :resource-type="links.resource.resourceType"
                        :responsibility-label="responsibilityLabel(pair.responsibility)" />
                </label>
                <label class="d-block"><input v-model="links.creation.values.unlimited" type="checkbox"
                    @change="links.budgetMode(links.creation.values)" /> {{ labels.unlimited }}</label>
                <label v-if="!links.creation.values.unlimited" :for="id + '-create-budget'">{{ labels.remaining }}</label>
                <input v-if="!links.creation.values.unlimited" :id="id + '-create-budget'" :value="links.creation.values.remainingUses"
                    @input="finiteInput($event, links.creation.values)"
                    name="remainingUses" type="number" min="0" step="1" required />
                <label :for="id + '-create-expiry'">{{ labels.expiry }}</label>
                <input :id="id + '-create-expiry'" v-model="links.creation.values.expiresAt" name="expiresAt" type="datetime-local" step="0.001" />
                <p>{{ labels.expiryHint }}</p>
                <button v-if="links.mayCreate.value" type="submit">{{ labels.create }}</button>
                <button v-else type="button" @click="links.discardCreation">{{ labels.discard }}</button>
            </fieldset>
        </form>

        <article v-for="(row, linkId) in links.rows" :key="linkId" :data-link-row="linkId">
            <ul>
                <li v-for="pair in row.view.pairs" :key="permissionPairKey(pair.capability, pair.responsibility)">
                    <PermissionCapabilityText :capability="pair.capability" :resource-type="links.resource.resourceType"
                        :responsibility-label="responsibilityLabel(pair.responsibility)" />
                </li>
            </ul>
            <p v-if="row.view.revoked">{{ labels.revoked }}</p>
            <template v-if="!row.present">
                <p>{{ labels.unavailable }}</p>
                <button type="button" :disabled="links.localBlocked.value" @click="links.discard(String(linkId))">{{ labels.discard }}</button>
            </template>
            <form v-else @submit.prevent="save($event, String(linkId))">
                <fieldset :disabled="!!links.blocked.value">
                    <label class="d-block"><input v-model="row.draft.values.unlimited" type="checkbox"
                        @change="links.budgetMode(row.draft.values)" /> {{ labels.unlimited }}</label>
                    <label v-if="!row.draft.values.unlimited" :for="id + '-' + linkId + '-budget'">{{ labels.remaining }}</label>
                    <input v-if="!row.draft.values.unlimited" :id="id + '-' + linkId + '-budget'" :value="row.draft.values.remainingUses"
                        @input="finiteInput($event, row.draft.values)"
                        name="remainingUses" type="number" min="0" step="1" required />
                    <label :for="id + '-' + linkId + '-expiry'">{{ labels.expiry }}</label>
                    <input :id="id + '-' + linkId + '-expiry'" v-model="row.draft.values.expiresAt" name="expiresAt" type="datetime-local" step="0.001" />
                    <label v-for="field in row.draft.conflicts" :key="field" class="d-block">
                        {{ field === 'expiresAt' ? labels.expiry : labels.remaining }}
                        <select v-model="row.draft.choices[field]">
                            <option disabled value=""></option><option value="mine">{{ labels.mine }}</option><option value="current">{{ labels.current }}</option>
                        </select>
                    </label>
                    <button v-if="row.draft.remote" type="button" @click="row.draft.review()">{{ labels.review }}</button>
                    <button type="submit" :disabled="!row.draft.dirty || row.draft.overlappingChanges">{{ labels.save }}</button>
                    <button type="button" @click="links.copy(String(linkId))">{{ labels.copy }}</button>
                    <button v-if="links.fullEditor || !row.view.revoked" type="button" :disabled="row.view.revoked"
                        @click="discontinue(String(linkId))">{{ labels.discontinue }}</button>
                </fieldset>
            </form>
        </article>
        <button type="button" :disabled="links.localBlocked.value || links.offset.value === 0"
            @click="links.changePage(Math.max(0, links.offset.value - 20))">{{ labels.previous }}</button>
        <button type="button" :disabled="links.localBlocked.value || links.offset.value + links.page.value.links.length >= links.page.value.manageableCount"
            @click="links.changePage(links.offset.value + 20)">{{ labels.next }}</button>
    </section>
</template>
