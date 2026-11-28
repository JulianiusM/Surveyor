<script setup lang="ts">
/**
 * Presents qualified offers and one exact link task within the existing Settings panel.
 * The injected owner retains grant selection, sparse metadata changes, comparisons, paging and recovery.
 * This view never receives a bearer or turns an unavailable local draft into a saved offer.
 */
import type {PermissionLinkEditorTask, PermissionLinksEditorProps} from '../../../types/browser/FrontendPermissionLinkTypes';
import type {CollectionPageDirection} from '../../../types/browser/FrontendComponentTypes';
import type {NormalizedPermissionLinkStoredPairContract, NormalizedPermissionLinkViewContract,
    NormalizedPermissionPairContract} from '../../../types/shared/ApiSchemas';
import {permissionResponsibilities} from '../../../common/generated/domainChoices';
import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';
import {permissionText} from '../../../common/localization/permissionLabels';
import {computed, nextTick, onBeforeUnmount, ref, shallowRef, useId, watch} from 'vue';
import {useFrontend} from '../../app/context';
import {InvalidInputError} from '../../app/transport/errors';
import {validateNormalizedPermissionLinkBudget} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionLinkBudget.mjs';
import ActionButton from '../feedback/ActionButton.vue';
import CommandFeedback from '../feedback/CommandFeedback.vue';
import StatusNotice from '../feedback/StatusNotice.vue';
import FormField from '../forms/FormField.vue';
import CollectionGrid from '../navigation/CollectionGrid.vue';
import CollectionPagination from '../navigation/CollectionPagination.vue';
import SettingsFooterActions from './SettingsFooterActions.vue';
import PermissionActionSummary from '../permissions/PermissionActionSummary.vue';
import {permissionActionName, permissionRuleAbilities, permissionRuleTasks, permissionTaskForCapability} from '../permissions/permissionRuleTasks';

const props = defineProps<PermissionLinksEditorProps>();
const links = props.links;
const id = useId();
const {locale, messages} = useFrontend();
const task = shallowRef<PermissionLinkEditorTask>();
const taskOpener = shallowRef<HTMLElement>();
const category = ref<keyof typeof permissionRuleTasks>('view');
const action = ref('');
const chosenResponsibilities = ref<string[]>();

const canOffer = computed(() => links.mayCreate.value && links.presentedChoices.value.some(pair => pair.editable));
const hasCreationDraft = computed(() => links.creation.dirty || links.selection.dirty || links.creation.awaitingAuthority);
const canDiscardCreation = computed(() => hasCreationDraft.value && !links.creation.awaitingAuthority && !links.blocked.value);
const chosenPairs = computed(() => links.presentedChoices.value.filter(pair => links.selection.values[keyOf(pair)]));
const editablePairs = computed(() => links.presentedChoices.value.filter(pair => pair.editable));
const categories = computed(() => Object.entries(permissionRuleTasks).filter(([key]) =>
    editablePairs.value.some(pair => permissionTaskForCapability(pair.capability) === key)));
const currentCategory = computed(() => categories.value.some(([key]) => key === category.value) ? category.value : categories.value[0]?.[0]);
const actions = computed(() => [...new Set(editablePairs.value.filter(pair => permissionTaskForCapability(pair.capability) === currentCategory.value)
    .map(pair => pair.capability))]);
const selectedAction = computed(() => actions.value.find(capability => capability === action.value));
const actionPairs = computed(() => editablePairs.value.filter(pair => pair.capability === selectedAction.value)
    .sort((first, second) => permissionResponsibilities.indexOf(first.responsibility) - permissionResponsibilities.indexOf(second.responsibility)));
const pickedPairs = computed(() => actionPairs.value.filter(pair => !links.selection.values[keyOf(pair)]
    && (chosenResponsibilities.value ? chosenResponsibilities.value.includes(pair.responsibility) : pair.responsibility === 'use')));
const actionHelp = computed(() => selectedAction.value ? permissionText(selectedAction.value,
    messages.value.t, links.resource.resourceType).help : '');

const activeRow = computed(() => task.value && 'linkId' in task.value ? links.rows[task.value.linkId] : undefined);
const activeDraft = computed(() => task.value?.kind === 'create' ? links.creation : activeRow.value?.present ? activeRow.value.draft : undefined);
const taskPending = computed(() => links.command.pending.value || links.command.recovering.value);
const taskTitle = computed(() => task.value?.kind === 'create' ? props.labels.create
    : task.value?.kind === 'discontinue' ? props.labels.discontinue : messages.value.t('permissions.links.edit'));
const canPageForward = computed(() => links.offset.value + links.page.value.links.length < links.page.value.manageableCount);
const expiryFormat = computed(() => new Intl.DateTimeFormat(locale.value, {dateStyle: 'medium', timeStyle: 'short'}));
watch(actions, keepAdmittedAction, {immediate: true, flush: 'sync'});
onBeforeUnmount(links.retire);

/** Resolve one pair to its existing independent selection field. */
function keyOf(pair: NormalizedPermissionLinkStoredPairContract): string {
    return permissionPairKey(pair.capability, pair.responsibility);
}

/** Reuse the selected resource's actual catalogue wording for each displayed offer capability. */
function capabilityLabel(capability: string): string {
    const translate = messages.value.t;
    return permissionActionName(capability, permissionText(capability, translate, links.resource.resourceType).label, translate);
}

/** Explain the ability the recipient will get, retaining any unfamiliar stored identity. */
function responsibilityLabel(value: string): string {
    return Object.hasOwn(permissionRuleAbilities, value)
        ? messages.value.t(permissionRuleAbilities[value as keyof typeof permissionRuleAbilities]) : value;
}

/** Express both parts of a fixed link grant in its compact collection summary. */
function pairLabel(pair: NormalizedPermissionLinkStoredPairContract): string {
    const label = capabilityLabel(pair.capability);
    return pair.responsibility === 'use' ? label : `${label} · ${responsibilityLabel(pair.responsibility)}`;
}

/** Present the confirmed offer's current usable limits without qualifying a new claim or authorizing Copy. */
function linkStatus(view: NormalizedPermissionLinkViewContract) {
    if (view.revoked) return {label: messages.value.t('permissions.links.statusDiscontinued'), variant: 'text-bg-secondary'};
    if (view.expiresAt && Date.parse(view.expiresAt) <= Date.now())
        return {label: messages.value.t('permissions.links.statusExpired'), variant: 'text-bg-secondary'};
    if (view.remainingUses === 0) return {label: messages.value.t('permissions.links.statusExhausted'), variant: 'text-bg-warning'};
    return {label: messages.value.t('permissions.links.statusActive'), variant: 'text-bg-success'};
}

/** Open the persistent creation draft in the current settings tab. */
function openCreate(event: MouseEvent): void {
    if (links.localBlocked.value) return;
    selectCategory('view');
    void focusTask({kind: 'create'}, event);
}

/** Edit only the exact saved offer still admitted on the current Link page. */
function openEdit(linkId: string, event: MouseEvent): void {
    if (links.blocked.value || !links.rows[linkId]?.present) return;
    void focusTask({kind: 'edit', linkId}, event);
}

/** Open a single task and move focus into it before the collection controls leave the tab order. */
async function focusTask(opening: PermissionLinkEditorTask, event: MouseEvent): Promise<void> {
    taskOpener.value = event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined;
    task.value = opening;
    await nextTick();
    if (links.current.value && task.value === opening) document.getElementById(id + '-task-heading')?.focus();
}

/** Return to the collection without discarding values or acknowledging an unsettled command. */
async function closeTask(): Promise<void> {
    if (taskPending.value) return;
    const opener = taskOpener.value;
    task.value = undefined;
    taskOpener.value = undefined;
    await nextTick();
    if (!links.current.value || task.value) return;
    if (opener?.isConnected && !opener.matches(':disabled')) opener.focus();
    else document.getElementById(id + '-title')?.focus();
}

/** Escape backs out of the current inline step, preserving its draft and the enclosing Settings dialog. */
function cancelTask(): void {
    if (task.value?.kind === 'discontinue') void cancelDiscontinue();
    else void closeTask();
}

/** Explicit discard releases only unsent creation choices and their limits through the existing draft owner. */
function discardCreation(): void {
    if (task.value?.kind !== 'create' || !canDiscardCreation.value) return;
    links.discardCreation();
    void closeTask();
}

/** A task group narrows only the chooser's available actions and preserves all staged offer pairs. */
function selectCategory(key: string): void {
    if (links.blocked.value) return;
    category.value = key as keyof typeof permissionRuleTasks;
    action.value = actions.value.length === 1 ? actions.value[0]! : '';
    chosenResponsibilities.value = undefined;
}

/** Retain a still-admitted action and clear checks before adopting another capability after a read. */
function keepAdmittedAction(available: string[]): void {
    if (available.includes(action.value)) return;
    action.value = available.length === 1 ? available[0]! : '';
    chosenResponsibilities.value = undefined;
}

/** A newly selected action defaults to Use where that exact pair is available. */
function selectAction(event: Event): void {
    action.value = (event.target as HTMLSelectElement).value;
    chosenResponsibilities.value = undefined;
}

/** Change one provisional check without staging a grant or changing a different action. */
function chooseResponsibility(pair: NormalizedPermissionPairContract, checked: boolean): void {
    if (links.blocked.value || links.selection.values[keyOf(pair)]) return;
    const choices = chosenResponsibilities.value ?? pickedPairs.value.map(candidate => candidate.responsibility);
    chosenResponsibilities.value = checked ? [...choices, pair.responsibility] : choices.filter(value => value !== pair.responsibility);
}

/** Add only the explicitly chosen pairs, keeping the selected action and its complete roles in view. */
function addPermission(): void {
    if (links.blocked.value || !pickedPairs.value.length) return;
    for (const pair of pickedPairs.value) links.selection.values[keyOf(pair)] = true;
    chosenResponsibilities.value = [];
    void focusOfferPicker();
}

/** Release one staged pair and return to a stable chooser after its Remove control retires. */
function removePermission(pair: NormalizedPermissionPairContract): void {
    if (links.blocked.value) return;
    links.selection.values[keyOf(pair)] = false;
    void focusOfferPicker();
}

/** Restore keyboard focus after changing the staged list, staying within this exact opening. */
async function focusOfferPicker(): Promise<void> {
    const opening = task.value;
    await nextTick();
    if (links.current.value && task.value === opening) {
        const target = document.getElementById(id + '-action') ?? document.getElementById(id + '-selected-action')
            ?? document.getElementById(id + '-selected');
        target?.focus();
    }
}

/** Validate the actual lexical input with the bound shared by the existing command contract. */
function validateBudget(event: Event): void {
    const input = event.target as HTMLInputElement;
    input.setCustomValidity(input.value && !validateNormalizedPermissionLinkBudget(Number(input.value)) ? props.labels.invalidBudget : '');
}

/** Submit the selected native form once, keeping known rejection and unknown delivery in its original task. */
async function submit(event: Event): Promise<void> {
    const opening = task.value;
    if (!opening || opening.kind === 'discontinue' || links.blocked.value
        || !(event.currentTarget as HTMLFormElement).reportValidity()) return;
    const previous = links.command.outcome.value;
    try {
        if (opening.kind === 'create') await links.create();
        else await links.save(opening.linkId);
    } catch (failure) {
        if (!(failure instanceof InvalidInputError)) throw failure;
        if (links.current.value) links.command.setError(failure);
        return;
    }
    if (task.value === opening && links.command.outcome.value !== previous && links.command.outcome.value?.confirmation === 'confirmed')
        await closeTask();
}

/** Replace the exact offer's open editor with a confirmation in the same Settings surface. */
async function reviewDiscontinue(): Promise<void> {
    const opening = task.value;
    if (opening?.kind !== 'edit' || links.blocked.value || !activeRow.value?.present || activeRow.value.view.revoked) return;
    const confirmation = {kind: 'discontinue', linkId: opening.linkId} as const;
    task.value = confirmation;
    await nextTick();
    if (task.value === confirmation) document.getElementById(id + '-cancel-discontinue')?.focus();
}

/** Return from the warning to the same unsent metadata draft. */
async function cancelDiscontinue(): Promise<void> {
    const opening = task.value;
    if (opening?.kind !== 'discontinue' || taskPending.value) return;
    const editor = {kind: 'edit', linkId: opening.linkId} as const;
    task.value = editor;
    await nextTick();
    if (task.value === editor) document.getElementById(id + '-review-discontinue')?.focus();
}

/** Send only the already confirmed offer's discontinuation through the existing comparison owner. */
async function confirmDiscontinue(): Promise<void> {
    const opening = task.value;
    if (opening?.kind !== 'discontinue' || links.blocked.value || !activeRow.value?.present) return;
    const previous = links.command.outcome.value;
    await links.discontinue(opening.linkId);
    if (task.value === opening && links.command.outcome.value !== previous && links.command.outcome.value?.confirmation === 'confirmed')
        await closeTask();
}

/** Route collection paging through the actual bounded scheduled Link list read. */
function navigatePage(direction: CollectionPageDirection): Promise<void> {
    return links.changePage(direction === 'previous' ? Math.max(0, links.offset.value - 20) : links.offset.value + 20);
}
</script>

<template>
    <section v-if="links.current.value" :aria-labelledby="task ? undefined : id + '-title'" data-permission-links>
        <CommandFeedback :feedback="links.command.feedback">
            <template #notice>
                <SettingsFooterActions v-if="links.command.uncertain.value" :target="footerTarget" :locked="navigationLocked">
                    <ActionButton variant="outline-light" :disabled="taskPending" @click="links.reviewUnknown.inspect">
                        {{ labels.review }}
                    </ActionButton>
                    <ActionButton :disabled="!links.reviewUnknown.inspected.value || links.command.recovering.value"
                        @click="links.reviewUnknown.acknowledge">{{ labels.acknowledge }}</ActionButton>
                </SettingsFooterActions>
            </template>
        </CommandFeedback>
        <div v-show="!task">
            <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
                <div>
                    <h3 :id="id + '-title'" class="h5 mb-1" tabindex="-1">{{ labels.title }}</h3>
                    <p v-if="canOffer" class="text-body-secondary mb-0">{{ messages.t('permissions.links.intro') }}</p>
                </div>
                <div class="frontend-action-row">
                    <ActionButton v-if="canOffer || hasCreationDraft" :disabled="links.localBlocked.value" data-link-open-create @click="openCreate">
                        <i class="bi bi-plus-circle me-1" aria-hidden="true"></i>{{ labels.create }}
                        <span v-if="hasCreationDraft" class="badge bg-secondary ms-1">{{ messages.t('permissions.accessEditor.pendingPolicy') }}</span>
                    </ActionButton>
                    <ActionButton variant="outline-light" :disabled="links.localBlocked.value" @click="links.refresh">
                        <i class="bi bi-arrow-clockwise me-1" aria-hidden="true"></i>{{ labels.refresh }}
                    </ActionButton>
                </div>
            </div>

            <p v-if="links.page.value.insufficientAccessCount" class="small text-body-secondary" role="status">
                {{ labels.insufficient(links.page.value.insufficientAccessCount) }}
            </p>
            <p v-if="!links.page.value.manageableCount && !links.readDenied.value && !links.command.error.value && !links.command.uncertain.value"
                class="text-body-secondary" role="status">{{ messages.t('permissions.links.empty') }}</p>
            <ul v-if="Object.keys(links.rows).length" class="list-group">
                <li v-for="(row, linkId) in links.rows" :key="linkId" :data-link-row="row.present ? linkId : undefined"
                    class="list-group-item frontend-action-row justify-content-between align-items-start">
                    <template v-if="row.present">
                        <div class="flex-grow-1">
                            <div class="d-flex flex-wrap align-items-center gap-2 mb-1">
                                <p class="mb-0 fw-semibold text-break">{{ row.view.pairs.slice(0, 2).map(pairLabel).join(', ') }}</p>
                                <span v-if="row.view.pairs.length > 2" class="small text-body-secondary">
                                    {{ messages.t('permissions.links.morePermissions', {count: row.view.pairs.length - 2}) }}
                                </span>
                                <span class="badge" :class="linkStatus(row.view).variant">{{ linkStatus(row.view).label }}</span>
                                <span v-if="row.draft.dirty || row.draft.awaitingAuthority" class="badge bg-secondary">
                                    {{ messages.t('permissions.accessEditor.pendingPolicy') }}
                                </span>
                            </div>
                            <dl class="d-flex flex-wrap column-gap-3 row-gap-1 small text-body-secondary mb-0">
                                <div>
                                    <dt class="d-inline">{{ labels.remaining }}</dt>
                                    <dd class="d-inline ms-1 mb-0">{{ row.view.remainingUses ?? labels.unlimited }}</dd>
                                </div>
                                <div>
                                    <dt :class="row.view.expiresAt ? 'd-inline' : 'visually-hidden'">{{ labels.expiry }}</dt>
                                    <dd class="d-inline ms-1 mb-0">
                                        <time v-if="row.view.expiresAt" :datetime="row.view.expiresAt">{{ expiryFormat.format(new Date(row.view.expiresAt)) }}</time>
                                        <template v-else>{{ messages.t('permissions.links.noExpiry') }}</template>
                                    </dd>
                                </div>
                            </dl>
                        </div>
                        <div class="frontend-action-row">
                            <ActionButton variant="outline-light" class="btn-sm" :disabled="links.blocked.value" @click="links.copy(String(linkId))">
                                <i class="bi bi-clipboard me-1" aria-hidden="true"></i>{{ labels.copy }}
                            </ActionButton>
                            <ActionButton variant="outline-light" class="btn-sm" :disabled="links.blocked.value"
                                data-link-open-edit @click="openEdit(String(linkId), $event)">{{ messages.t('permissions.links.edit') }}</ActionButton>
                        </div>
                    </template>
                    <template v-else>
                        <p class="mb-0 text-body-secondary">{{ labels.unavailable }}</p>
                        <ActionButton variant="outline-light" class="btn-sm" :disabled="links.localBlocked.value"
                            @click="links.discard(String(linkId))">{{ labels.discard }}</ActionButton>
                    </template>
                </li>
            </ul>

            <CollectionPagination v-if="!links.readDenied.value && (links.offset.value > 0 || canPageForward)" :label="labels.title"
                :summary="labels.manageable(links.page.value.manageableCount)"
                :previous="{label: labels.previous, disabled: links.localBlocked.value || links.offset.value === 0}"
                :next="{label: labels.next, disabled: links.localBlocked.value || !canPageForward}" @navigate="navigatePage" />
        </div>

        <section v-if="task" :aria-labelledby="id + '-task-heading'" class="vstack gap-3"
            data-link-task @keydown.esc.stop.prevent="cancelTask">
            <h3 :id="id + '-task-heading'" class="h5 mb-0" tabindex="-1">{{ taskTitle }}</h3>
            <StatusNotice v-if="task && 'linkId' in task && !activeRow?.present" kind="info" no-margin>
                {{ labels.unavailable }}
            </StatusNotice>
            <template v-else-if="task.kind === 'discontinue' && activeRow?.present">
                <StatusNotice kind="warning" no-margin>{{ labels.confirmDiscontinue }}</StatusNotice>
                <ul class="list-group list-group-flush mb-0">
                    <li v-for="pair in activeRow.view.pairs" :key="keyOf(pair)" class="list-group-item bg-transparent px-0 py-2">
                        {{ pairLabel(pair) }}
                    </li>
                </ul>
            </template>
            <form v-else-if="activeDraft && task" :id="id + '-form'" :data-link-create="task.kind === 'create' ? '' : undefined"
                :data-link-edit="task.kind === 'edit' ? '' : undefined" @submit.prevent="submit">
                <fieldset :disabled="links.blocked.value" class="d-grid gap-3">
                    <section v-if="task.kind === 'create'" class="d-grid gap-2">
                        <header>
                            <h4 class="h6 mb-1">{{ messages.t('permissions.links.offer') }}</h4>
                            <p class="small text-body-secondary mb-0" data-link-draft-continuity>{{ messages.t('permissions.links.draftContinuity') }}</p>
                        </header>
                        <template v-if="categories.length && !links.readDenied.value">
                            <CollectionGrid v-if="categories.length > 1" class="g-2">
                                <div v-for="[key, label] in categories" :key="key" class="col">
                                    <ActionButton unstyled class="card bg-dark text-start w-100 h-100"
                                        :class="key === currentCategory ? 'border-info text-light' : 'border-secondary text-body-secondary'"
                                        :aria-pressed="key === currentCategory" :aria-controls="id + '-picker'" @click="selectCategory(key)">
                                        <span class="card-body py-2 px-3 fw-semibold">{{ messages.t(label) }}</span>
                                    </ActionButton>
                                </div>
                            </CollectionGrid>
                            <div :id="id + '-picker'" class="card bg-dark border-secondary">
                                <div class="card-body d-grid gap-3">
                                    <FormField v-if="actions.length > 1" :id="id + '-action'" :label="messages.t('permissions.links.offerAction')">
                                        <template #control>
                                            <select :id="id + '-action'" :value="selectedAction ?? ''" class="form-select"
                                                data-link-offer-action @change="selectAction">
                                                <option disabled value="">{{ messages.t('permissions.links.choosePermission') }}</option>
                                                <option v-for="capability in actions" :key="capability" :value="capability">
                                                    {{ capabilityLabel(capability) }}
                                                </option>
                                            </select>
                                        </template>
                                    </FormField>
                                    <div v-if="selectedAction" class="d-grid gap-2">
                                        <header>
                                            <h5 :id="id + '-selected-action'" class="h6 mb-0" tabindex="-1">{{ capabilityLabel(selectedAction) }}</h5>
                                            <p v-if="actionHelp" class="small text-body-secondary mt-1 mb-0 text-break">{{ actionHelp }}</p>
                                        </header>
                                        <fieldset class="d-grid gap-2">
                                            <legend class="h6 mb-0">{{ messages.t('permissions.links.offerResponsibility') }}</legend>
                                            <FormField v-for="pair in actionPairs" :id="id + '-role-' + pair.responsibility" :key="keyOf(pair)"
                                                type="checkbox" :label="responsibilityLabel(pair.responsibility)"
                                                :checked="links.selection.values[keyOf(pair)] || pickedPairs.includes(pair)"
                                                :disabled="links.selection.values[keyOf(pair)] || links.blocked.value"
                                                :control-data="{'data-link-offer-responsibility': pair.responsibility}"
                                                @update:checked="chooseResponsibility(pair, $event)" />
                                        </fieldset>
                                        <div class="frontend-action-row">
                                            <ActionButton variant="outline-light" :disabled="!pickedPairs.length || links.blocked.value"
                                                data-link-add-permission @click="addPermission">{{ messages.t('permissions.links.addPermission') }}</ActionButton>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </template>
                        <p :id="id + '-selected'" class="small text-body-secondary mt-3 mb-1" role="status" tabindex="-1">
                            {{ messages.t('permissions.links.selectedPermissions', {count: chosenPairs.length}) }}
                        </p>
                        <PermissionActionSummary v-if="chosenPairs.length" :pairs="chosenPairs" :resource-type="links.resource.resourceType" v-slot="{pair}">
                            <ActionButton variant="outline-light" class="btn-sm"
                                :aria-label="messages.t('permissions.links.removePermission') + ' — ' + pairLabel(pair)"
                                @click="removePermission(pair)">{{ messages.t('permissions.links.removePermission') }}</ActionButton>
                        </PermissionActionSummary>
                    </section>
                    <section v-else-if="activeRow">
                        <h4 class="h6">{{ messages.t('permissions.links.offer') }}</h4>
                        <ul class="list-group list-group-flush mb-0">
                            <li v-for="pair in activeRow.view.pairs" :key="keyOf(pair)" class="list-group-item bg-transparent px-0 py-2">
                                {{ pairLabel(pair) }}
                            </li>
                        </ul>
                        <p v-if="activeRow.view.revoked" class="small text-body-secondary mb-0">{{ labels.revoked }}</p>
                    </section>

                    <div class="row g-3">
                        <div class="col-12">
                            <FormField :id="id + '-unlimited'" v-model:checked="activeDraft.values.unlimited" type="checkbox"
                                :label="labels.unlimited" @update:checked="links.budgetMode(activeDraft.values)" />
                        </div>
                        <FormField v-if="!activeDraft.values.unlimited" :id="id + '-budget'" v-model="activeDraft.values.remainingUses"
                            class="col-md-5" :label="labels.remaining" name="remainingUses" type="number" min="0" step="1"
                            input-mode="numeric" lexical-number required @input="validateBudget" />
                        <FormField :id="id + '-expiry'" v-model="activeDraft.values.expiresAt" class="col-md-7"
                            :label="labels.expiry" name="expiresAt" type="datetime-local" step="0.001" :described-by="id + '-expiry-hint'">
                            <p :id="id + '-expiry-hint'" class="form-text mb-0">{{ labels.expiryHint }}</p>
                        </FormField>
                        <div v-for="field in activeDraft.conflicts" :key="field" class="col-12">
                            <label :for="id + '-' + field + '-conflict'" class="form-label">{{ field === 'expiresAt' ? labels.expiry : labels.remaining }}</label>
                            <select :id="id + '-' + field + '-conflict'" v-model="activeDraft.choices[field]" class="form-select">
                                <option disabled value=""></option>
                                <option value="mine">{{ labels.mine }}</option>
                                <option value="current">{{ labels.current }}</option>
                            </select>
                        </div>
                    </div>
                    <div v-if="activeDraft.remote" class="frontend-action-row">
                        <ActionButton variant="outline-light" @click="activeDraft.review()">{{ labels.review }}</ActionButton>
                    </div>
                    <div v-if="task.kind === 'edit' && activeRow && !activeRow.view.revoked" class="frontend-action-row">
                        <ActionButton :id="id + '-review-discontinue'" variant="outline-light" @click="reviewDiscontinue">{{ labels.discontinue }}</ActionButton>
                    </div>
                </fieldset>
            </form>
            <SettingsFooterActions :target="footerTarget" :locked="navigationLocked" @keydown.esc.stop.prevent="cancelTask">
                <template v-if="task?.kind === 'discontinue' && activeRow?.present">
                    <ActionButton :id="id + '-cancel-discontinue'" variant="outline-light" :disabled="taskPending"
                        @click="cancelDiscontinue">{{ messages.t('common.cancel') }}</ActionButton>
                    <ActionButton variant="danger" :disabled="links.blocked.value" :pending="links.command.pending.value"
                        data-link-confirm-discontinue @click="confirmDiscontinue">{{ labels.discontinue }}</ActionButton>
                </template>
                <template v-else>
                    <ActionButton variant="outline-light" :disabled="taskPending" data-link-close-task @click="closeTask">
                        {{ messages.t(task?.kind === 'create' && hasCreationDraft ? 'permissions.links.keepDraft' : 'common.cancel') }}
                    </ActionButton>
                    <ActionButton v-if="task?.kind === 'create' && canDiscardCreation" variant="outline-light"
                        data-link-discard-creation @click="discardCreation">{{ labels.discard }}</ActionButton>
                    <ActionButton v-if="task?.kind === 'create' && canOffer" type="submit" :form="id + '-form'"
                        :disabled="links.blocked.value || !chosenPairs.length" :pending="links.command.pending.value">{{ labels.create }}</ActionButton>
                    <ActionButton v-else-if="task?.kind === 'edit' && activeDraft" type="submit" :form="id + '-form'"
                        :disabled="links.blocked.value || !activeDraft.dirty || activeDraft.overlappingChanges"
                        :pending="links.command.pending.value">{{ labels.save }}</ActionButton>
                </template>
            </SettingsFooterActions>
        </section>
    </section>
</template>
