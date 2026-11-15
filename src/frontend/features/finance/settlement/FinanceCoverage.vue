<script setup lang="ts">

/**
 * Renders one caller-supplied applied or pending Finance payer/beneficiary roster with local search, pagination and expansion.
 * Props distinguish known/unknown coverage, registration identity, editable-current-input mode, disabled
 * state and recalculation guidance. Search includes names beyond the six-name preview and sorts whole
 * payer groups for display without altering saved membership. Expanded chip lists expose bounded
 * keyboard-scroll regions; optional Edit emits only an admitted payer shortcut to the parent. This
 * component never writes takeover relationships or treats pending input as applied calculated coverage.
 */


import type {FinanceCoverageProps, FinanceCoverageEmits, FinanceGroup as Group} from '../../../../types/browser/FrontendFinanceReviewTypes';
import {computed, ref, useId, watch} from 'vue';
import {useFrontend} from '../../../app/context';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import FormField from '../../../components/forms/FormField.vue';
import FinanceLedgerFooter from '../presentation/FinanceLedgerFooter.vue';
import {useFinancePagination} from '../presentation/pagination';

// Applied and pending rosters are separately supplied saved projections. This
// reusable table emits only an explicitly enabled current-input edit shortcut;
// it never writes relationships or treats a pending payer as applied.
const props = defineProps<FinanceCoverageProps>();
const emit = defineEmits<FinanceCoverageEmits>();
const {messages, locale} = useFrontend();
const id = useId();
const search = ref('');
const size = ref(10);
const expanded = ref(new Set<string>());
const filtered = computed(filteredGroups);
const {page, pages, visible} = useFinancePagination(() => filtered.value, size);
const coveredCount = computed(() => props.groups.reduce((count, group) => count + group.beneficiaries.length, 0));
watch(search, resetDisplay);
watch(size, () => {page.value = 0;});

/**
 * Filter supplied payer groups by a trimmed locale-lowercased search against payer and every beneficiary name.
 * Sort the resulting display array by payer name using the current locale, leaving the source
 * roster/membership unchanged. Whole groups remain intact so a match beyond the initial preview
 * can be revealed without rewriting any applied or pending takeover relationship.
 */
function filteredGroups(): Group[] {
    const query = search.value.trim().toLocaleLowerCase();

    // Search beneficiaries beyond the six-name preview as well as payer names.
    return props.groups.filter(group => !query || [group.payerName, ...group.beneficiaries.map(person => person.name)]
        .some(name => name.toLocaleLowerCase().includes(query)))
        .sort((left, right) => left.payerName.localeCompare(right.payerName, locale.value));
}

/**
 * Return the supplied group's complete roster when search is empty or its payer name matches.
 * Otherwise return only beneficiaries whose names match the same normalized query, including
 * those beyond the initial six-name preview. This presentation filter never removes a beneficiary
 * from the underlying DTO or recalculates who owes/receives a saved share.
 */
function matchingBeneficiaries(group: Group): Group['beneficiaries'] {
    const query = search.value.trim().toLocaleLowerCase();

    // Filtering presentation cannot delete a name from the underlying DTO.
    return query && !group.payerName.toLocaleLowerCase().includes(query)
        ? group.beneficiaries.filter(person => person.name.toLocaleLowerCase().includes(query)) : group.beneficiaries;
}

/**
 * Project this payer's currently matching beneficiaries as all rows when expanded or the first six otherwise.
 * Use the same search projection as counts/summary so a name-search match stays visible.
 * The returned rows retain their original identities; this helper changes no expansion state,
 * coverage membership, focus or saved Finance input.
 */
function shownBeneficiaries(group: Group): Group['beneficiaries'] {
    const matching = matchingBeneficiaries(group);
    return expanded.value.has(group.payerId) ? matching : matching.slice(0, 6);
}

/**
 * Return local search presentation to the first page and collapse all payer previews after search changes.
 * Replace the expansion Set so Vue observes the reset without mutating roster data.
 * The independent page-size watcher resets only page, and neither UI reset issues reads,
 * changes payer assignments or acknowledges pending/unknown commands.
 */
function resetDisplay(): void { page.value = 0; expanded.value = new Set(); }

/**
 * Toggle only the supplied payer's local expansion state using a replacement reactive Set.
 * From the initiating button's table cell, reset that group's bounded beneficiary list scroll
 * to its start. Other groups/focus remain unchanged; the gesture affects presentation only
 * and neither emits an edit nor changes applied/pending membership or saved financial values.
 */
function toggle(groupId: string, event: MouseEvent): void {
    const next = new Set(expanded.value);
    if (next.has(groupId)) next.delete(groupId); else next.add(groupId);
    expanded.value = next;

    // Only the clicked payer's bounded list owns this local scroll position.
    const group = (event.currentTarget as HTMLElement).closest('td');
    const list = group?.querySelector<HTMLElement>('.takeover-beneficiary-chips');
    if (list) list.scrollTop = 0;
}
</script>

<template>
    <div class="pool-takeover-summary w-100" data-finance-coverage>
        <p v-if="!known" class="text-secondary small mb-0">{{ messages.t('finance.appliedTakeoversUnavailable') }}</p>
        <p v-else-if="!groups.length" class="text-secondary small mb-0">
            {{ messages.t('finance.eachParticipantCoversTheirOwnShareUseManageTakeovers') }}
        </p>
        <template v-else>
            <p class="small text-secondary mb-2">
                {{ messages.t('finance.coverageCounts', {
                payers: messages.t('finance.coveringPayersCount', {count: groups.length}),
                participants: messages.t('finance.coveredParticipantsCount', {count: coveredCount}),
            }) }}
            </p>
            <div class="takeover-overview-controls d-flex flex-wrap gap-2 mb-2">
                <FormField
                    :id="`${id}-search`"
                    v-model="search"
                    class="mb-0 finance-filter-search"
                    label-class="visually-hidden"
                    type="search"
                    control-class="form-control-sm"
                    :label="messages.t('finance.searchTakeovers')"
                    :placeholder="messages.t('finance.findAPayerOrCoveredParticipant')"
                />
                <label class="visually-hidden" :for="`${id}-size`">{{ messages.t('finance.takeoverPayersPerPage') }}</label>
                <select :id="`${id}-size`" v-model="size" class="form-select form-select-sm text-bg-dark">
                    <option v-for="count in [10, 25, 50]" :key="count" :value="count">
                        {{ messages.t('finance.pageSizeOption', {count}) }}
                    </option>
                </select>
            </div>
            <div class="table-responsive pool-takeover-table">
                <table class="table table-dark table-striped table-bordered align-middle mb-0">
                    <caption class="visually-hidden">{{ messages.t('finance.payersAndTheParticipantsWhoseSharesTheyCover') }}</caption>
                    <thead>
                        <tr>
                            <th scope="col">{{ messages.t('finance.payer') }}</th>
                            <th scope="col">{{ messages.t('finance.coveredParticipants') }}</th>
                            <th v-if="editable" scope="col">{{ messages.t('finance.actions') }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="group in visible" :key="group.payerId" :data-finance-coverage-payer="group.payerId">
                            <th scope="row" class="fw-normal" :data-label="messages.t('finance.payer')">
                                <strong>{{ group.payerName }}</strong>
                                <span v-if="group.payerId === registrationId" class="badge bg-info text-dark ms-2">
                                    {{ messages.t('finance.you') }}
                                </span>
                                <small class="text-secondary d-block mt-1">
                                    {{ messages.t('finance.participantsCovered', {count: group.beneficiaries.length}) }}
                                </small>
                            </th>
                            <td :data-label="messages.t('finance.coveredParticipants')">
                                <div
                                    :id="`${id}-payer-${group.payerId}`"
                                    class="takeover-beneficiary-chips d-flex flex-wrap align-content-start gap-1"
                                    :data-expanded="expanded.has(group.payerId)"
                                    :tabindex="expanded.has(group.payerId) ? 0 : -1"
                                    role="group"
                                    :aria-label="messages.t('finance.participantsCoveredBy', {name: group.payerName})"
                                >
                                    <span
                                        v-for="person in shownBeneficiaries(group)"
                                        :key="person.id"
                                        class="badge coverage-name-chip"
                                        :class="person.id === registrationId ? 'bg-info text-dark' : 'bg-secondary'"
                                    >
                                        {{ person.name }}
                                        {{ person.id === registrationId ? messages.t('finance.you2') : '' }}
                                    </span>
                                </div>
                                <div
                                    v-if="matchingBeneficiaries(group).length > 6 || matchingBeneficiaries(group).length !== group.beneficiaries.length"
                                    class="frontend-action-row mt-2"
                                >
                                    <small class="text-secondary" role="status">
                                        {{ messages.t(matchingBeneficiaries(group).length === group.beneficiaries.length ? 'finance.shownCoverageSummary' : 'finance.matchingCoverageSummary', {shown: shownBeneficiaries(group).length, count: matchingBeneficiaries(group).length}) }}
                                    </small>
                                    <ActionButton
                                        v-if="matchingBeneficiaries(group).length > 6"
                                        variant="outline-light"
                                        class="btn-sm"
                                        :aria-expanded="expanded.has(group.payerId)"
                                        :aria-controls="`${id}-payer-${group.payerId}`"
                                        :aria-label="expanded.has(group.payerId) ? messages.t('finance.showFewerCoveredForPayer', {payer: group.payerName}) : messages.t('finance.showAllCoveredForPayer', {count: matchingBeneficiaries(group).length, payer: group.payerName})"
                                        @click="toggle(group.payerId, $event)"
                                    >
                                        {{ expanded.has(group.payerId) ? messages.t('finance.showFewerCovered') : messages.t('finance.showAllCovered', {count: matchingBeneficiaries(group).length}) }}
                                    </ActionButton>
                                </div>
                            </td>
                            <td v-if="editable" :data-label="messages.t('finance.actions')">
                                <ActionButton variant="outline-light" class="btn-sm" :disabled="disabled"
                                              :aria-label="messages.t('finance.editTakeoversFor', {name: group.payerName})" @click="emit('edit', group.payerId)">
                                    <i class="bi bi-pencil me-1" aria-hidden="true"></i>{{ messages.t('finance.edit') }}
                                </ActionButton>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <p v-if="!visible.length" class="text-secondary small py-3 mb-0">{{ messages.t('finance.noTakeoversMatchThisSearch') }}</p>
            <FinanceLedgerFooter
                :page="page"
                :size="size"
                :total="filtered.length"
                :pages="pages"
                coverage
                :refreshable="false"
                @previous="page--"
                @next="page++"
            />
        </template>

        <!-- Only the caller's editable current coverage carries this notice;
             saved applied rosters retain their previous-calculation meaning. -->
        <p v-if="needsRecalculation" class="text-warning small mt-2 mb-0">
            {{ messages.t('finance.theseSavedTakeoversApplyAfterRecalculationPreviousShareNotes') }}
        </p>
    </div>
</template>
