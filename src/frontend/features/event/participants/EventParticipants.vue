<script setup lang="ts">

/**
 * Owns Event's separately admitted participant roster, read-only notes and organizer attendance/removal interactions.
 * The parent supplies Event/window, active state and explicit management opt-in; useEventSection owns
 * the actual roster and disclosure-aware refresh. Local search filters admitted rows without narrowing
 * server totals or summary notes. A read-only dialog retains only participant/summary selection and
 * resolves current notes from the full projection, while attendance editing owns a genuine lexical
 * draft that survives ordinary refresh. Explicit source omission/denial retires private dates/notes.
 * Shared command/clipboard owners retain outcomes, focus and recovery; server owners retain contact/
 * dietary disclosure, attendance constraints, management authority and real registration persistence.
 */


import type {EventParticipantsProps, EventParticipantsCurrentDetailsAllergiesComments, FrontendEventParticipant as Participant, FrontendEventDetailsSelection as DetailsSelection, FrontendEventNoteChoice} from '../../../../types/browser/FrontendEventTypes';
import {computed, reactive, ref, useId, watch} from 'vue';
import {useActionState, useFrontend} from '../../../app/context';
import {eventKeys} from '../../../app/queries/queryKeys';
import {useCommand} from '../../../composables/commands/command';
import {useEventApi} from '../api';
import {useEventRegistrationReview} from '../registration/useEventRegistrationReview';
import EventRegistrationReview from '../registration/EventRegistrationReview.vue';
import {useEventSection} from '../reading/useEventSection';
import {useEventClipboard} from '../registration/clipboard';
import {eventDietaryLabel, formatEventDate} from '../presentation';
import EventTotals from './EventTotals.vue';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import AppDialog from '../../../components/navigation/AppDialog.vue';
import CommandFeedback from '../../../components/feedback/CommandFeedback.vue';
import FormField from '../../../components/forms/FormField.vue';
import LoadingSkeleton from '../../../components/feedback/LoadingSkeleton.vue';
import StatusNotice from '../../../components/feedback/StatusNotice.vue';
import AppAccordionButton from '../../../components/navigation/AppAccordionButton.vue';
import PreparedContributionPanel from '../../../components/permissions/PreparedContributionPanel.vue';

// Page admission and roster access remain separate. Only the organizer caller
// enables management, and every write still uses its existing server operation.
const props = withDefaults(defineProps<EventParticipantsProps>(), {active: true});
const context = useFrontend();
const {messages} = context;
const api = useEventApi(context);
const id = useId();
const open = ref(false);
const filter = ref('');

// Removal uses a saved row; the separate date dialog and other roster controls
// retain their existing availability without inheriting its pending focus claim.
const removingId = ref<string | null>(null);

// Read-only notes retain selection only. Their displayed values always come
// from the current admitted roster, independently of the local search filter.
const detailsSelection = ref<DetailsSelection | null>(null);
const edit = reactive({id: '', arrivalDate: '', departureDate: '', originalArrival: '', originalDeparture: ''});
const dateToken = ref<string>();
const key = computed(() => eventKeys.participants(context.session.value?.context, props.eventId));
const section = useEventSection(key, readParticipants, computed(() => props.active !== false), computed(() => open.value));
const dirty = computed(() => !!edit.id && (edit.arrivalDate !== edit.originalArrival || edit.departureDate !== edit.originalDeparture));
const command = useCommand(section.refresh, false, {dirty: () => dirty.value, unknownMessage: 'draft.leaveUnknown'});
const review = useEventRegistrationReview(() => props.eventId, command);
const clipboard = useEventClipboard();
const available = useActionState({eligible: mayUseSection, blocked: () => command.action.disabled.value});
const mayEditDates = computed(() => props.registrationManagement?.editAcceptedDates ?? !!props.manageRegistrations);
const mayRemove = computed(() => props.registrationManagement?.removeRegistration ?? !!props.manageRegistrations);

// Prepared actions open their own current baseline or review, independent of the legacy controls.
const prepared = computed(() => !!props.registrationManagement);
const reviewedName = computed(() => {
    const action = review.current.value?.command;

    // Name the selected subject only while the current admitted roster still contains that registration.
    return action?.kind === 'remove' ? section.data.value?.participants.find(row => row.id === action.registrationId)?.name : undefined;
});
const dateManagement = useActionState({eligible: () => mayEditDates.value && mayUseSection(),
    blocked: () => command.action.disabled.value});
const removalManagement = useActionState({eligible: () => mayRemove.value && mayUseSection(),
    blocked: () => command.action.disabled.value});
const refreshAction = useActionState({eligible: () => section.readAction.isAvailable(),
    blocked: () => command.recoveryAction.disabled.value, pending: () => section.query.isFetching.value || command.recovering.value});
const rows = computed(filteredRows);
const dateTotals = computed(() => (section.data.value?.dateTotals ?? []).map(total => ({key: total.date, count: total.count})));
const hasSummary = computed(() => !!section.data.value?.allergies?.length || !!section.data.value?.comments?.length);
const hasContacts = computed(() => section.data.value?.participants.some(row => row.email !== undefined));
const hasAttendance = computed(() => section.data.value?.participants.some(row => row.arrivalDate !== undefined || row.departureDate !== undefined));
const hasDietary = computed(() => section.data.value?.participants.some(row => row.dietary !== undefined));
const details = computed(currentDetails);
const selectedContribution = ref<string | null>(null);
const contributionRow = computed(() => props.contributionInspection && section.current.value
    ? section.data.value?.participants.find(row => row.id === selectedContribution.value) : undefined);
watch(contributionRow, row => { if (!row) selectedContribution.value = null; });

/**
 * Filter the current admitted roster by normalized name/email and both machine/localized dietary labels.
 * Return existing matching rows while retaining server date/diet totals and full-roster
 * note scope independently. Search performs no additional roster lookup, membership
 * change or client recomputation of private aggregate facts.
 */
function filteredRows(): Participant[] {
    const needle = filter.value.trim().toLowerCase();
    const matches: Participant[] = [];

    // Keep machine tokens searchable alongside their localized badges.
    // Filtering never requests another projection or recomputes server totals.
    for (const row of section.data.value?.participants ?? []) {
        const terms = [row.name, row.email ?? ''];
        for (const choice of row.dietary ?? []) {
            terms.push(choice.choice, eventDietaryLabel(messages.value, choice.choice));
        }
        if (!needle || terms.some(value => value.toLowerCase().includes(needle))) matches.push(row);
    }
    return matches;
}
watch([() => props.eventId, context.epoch, () => context.session.value?.context], retireLocalState, {flush: 'sync'});
watch(section.denied, denied => { if (denied) retireLocalState(); });
watch(section.data, retireUnavailableDates);
watch(details, closeMissingDetails);
watch(prepared, resetDates, {flush: 'sync'});
watch(mayEditDates, allowed => { if (prepared.value && !allowed) resetDates(); }, {flush: 'sync'});
watch([section.data, mayRemove, prepared], () => {
    const action = review.current.value?.command;
    if (action?.kind === 'remove' && !removable(action.registrationId)) review.clear();
}, {flush: 'sync'});

/**
 * Read the current Event's participant projection with supplied captured scope and section abort signal.
 * The shared section/API owners retain independent roster admission, validation and
 * cancellation. This adapter creates no registration, broadens no contact/dietary
 * projection and stores no parallel saved participant list.
 */
function readParticipants(scope: Parameters<typeof api.participants>[1], signal: AbortSignal) {
    return api.participants(props.eventId, scope, signal);
}

/**
 * Report local section action eligibility from active state, delivered roster and absence of read denial.
 * The shared action owner combines this with command blocking; management additionally
 * requires the explicit organizer prop. This predicate grants no server attendance
 * authority and does not infer private field access from a visible participant name.
 */
function mayUseSection(): boolean { return props.active !== false && !!section.data.value && !section.denied.value; }

/**
 * Release actor/Event-local notes selection, attendance draft, search and clipboard invokers on actual retirement.
 * Normal successful reads do not invoke this reset and retain genuine date edits.
 * Query data and command receipts keep their independent owners; clearing local
 * presentation does not remove saved attendance or prove a prior write failed.
 */
function retireLocalState(): void {
    review.clear();

    // No retained row or modal value may cross a denial or identity transition.
    closeDetails();
    resetDates();
    selectedContribution.value = null;
    filter.value = '';
    clipboard.reset();
}

/**
 * Release this dialog's registration identity, lexical attendance bounds and original comparison values.
 * Restore empty local date input without changing saved roster data or notes selection.
 * Callers own when source retirement, confirmed save or accepted dismissal permits
 * release; this helper sends no registration/cancellation command.
 */
function resetDates(): void {
    dateToken.value = undefined;
    Object.assign(edit, {id: '', arrivalDate: '', departureDate: '', originalArrival: '', originalDeparture: ''});
}

/**
 * Release an open attendance draft when a successful current roster no longer supplies its date source.
 * Keep edits through ordinary admitted refresh while the selected registration and both
 * date fields remain available. Absence is not replaced with invented prefill, and
 * management admission alone cannot restore fields the server stopped disclosing.
 */
function retireUnavailableDates(): void {
    if (edit.id && section.data.value && !currentDatesAvailable()) resetDates();
}

/**
 * Check the currently edited registration in the full admitted roster for both disclosed attendance fields.
 * Require field presence rather than nonempty dates, preserving admitted null values.
 * This source predicate qualifies retained prefill and direct Save but grants no
 * management permission or validity of the chosen arrival/departure order.
 */
function currentDatesAvailable(): boolean {
    const row = section.data.value?.participants.find(participant => participant.id === edit.id);
    return !!row && row.arrivalDate !== undefined && row.departureDate !== undefined;
}

/**
 * Resolve the current participant/summary notes selection from the full admitted roster independently of search.
 * Return null for absent/denied/retired source, sorted projected summary arrays or
 * split individual allergy/comment notes. No note DTO is retained behind selection,
 * and this pure presentation never fetches additional private information.
 */
function currentDetails(): EventParticipantsCurrentDetailsAllergiesComments | null {
    const selection = detailsSelection.value;
    const roster = section.data.value;
    if (!selection || !roster || section.denied.value) return null;

    // Summary values are projected by the controller. Searching visible rows
    // must not narrow either their scope or an already-open participant dialog.
    if (selection.kind === 'summary') {
        if (!hasSummary.value) return null;
        return {allergies: [...(roster.allergies ?? [])].sort(), comments: [...(roster.comments ?? [])].sort()};
    }

    const row = roster.participants.find(participant => participant.id === selection.id);
    if (!row || !hasDetails(row)) return null;
    return {allergies: participantNotes(row, 'ALLERGIES'), comments: participantNotes(row, 'COMMENT')};
}

/**
 * Collect the supplied admitted participant's requested allergy/comment note fragments in sorted display order.
 * Select matching dietary entries, split their existing semicolon text, trim and omit
 * blank fragments. Vue renders retained strings as escaped data; this helper changes
 * no saved note and performs no lookup or dietary validation.
 */
function participantNotes(row: Participant, choice: FrontendEventNoteChoice): string[] {
    const notes: string[] = [];

    // Individual dietary records can contain several notes; blank fragments
    // remain absent and Vue renders every retained value as escaped text.
    for (const entry of row.dietary ?? []) {
        if (entry.choice !== choice) continue;
        for (const fragment of (entry.additionalInfo ?? '').split(';')) {
            const note = fragment.trim();
            if (note) notes.push(note);
        }
    }
    return notes.sort();
}

/**
 * Close read-only notes selection when the supplied freshly computed source result disappears.
 * Existing valid notes remain tied to their original participant/summary identity.
 * This watch callback clears no attendance draft and cannot transfer an old open
 * dialog to a replacement participant with another ID.
 */
function closeMissingDetails(value: ReturnType<typeof currentDetails>): void {
    if (!value) closeDetails();
}

/**
 * Release only the local read-only notes selection.
 * Displayed note values remain derived from current admitted roster data and are not
 * copied into a second retained store. Closing performs no registration write,
 * clipboard operation or command acknowledgement.
 */
function closeDetails(): void {
    detailsSelection.value = null;
}

/**
 * Select the supplied admitted participant ID or whole-roster summary when local section actions are available.
 * Capture identity/scope selection only; currentDetails resolves the actual displayed
 * notes on every update. This opens no management draft and reads no additional
 * private participant or contact data.
 */
function showDetails(row?: Participant): void {
    if (!available.isAvailable()) return;
    detailsSelection.value = row ? {kind: 'participant', id: row.id} : {kind: 'summary'};
}

/**
 * Determine whether the supplied admitted row has a nonempty allergy/comment additional-info entry.
 * Meal-only choices do not offer an empty notes interaction. This display predicate
 * does not infer undisclosed notes, normalize saved content or grant organizer
 * attendance/removal authority.
 */
function hasDetails(row: Participant): boolean {

    // Meal-only choices do not disclose a meaningless empty notes dialog.
    return row.dietary?.some(value => (value.choice === 'ALLERGIES' || value.choice === 'COMMENT') && !!value.additionalInfo) ?? false;
}

/**
 * Seed one organizer attendance draft from the supplied current row only when management and both fields are admitted.
 * Capture registration ID, lexical bounds and original values once so ordinary
 * roster polling does not replace intentional input. Server Event containment and
 * attendance rules remain mandatory when the later save is dispatched.
 */
async function editDates(row: Participant): Promise<void> {
    if (!dateManagement.isAvailable() || row.arrivalDate === undefined || row.departureDate === undefined) return;

    if (prepared.value) {
        const eventId = props.eventId;

        /** Publish the selected baseline only while the same organized Event and roster row remain available. */
        await command.recover(async function readDates(scope, isCurrentRead) {
            const baseline = await api.preparedRegistrationDates(eventId, row.id, scope);

            // The fresh row and unchanged organizer scope must still authorize opening these exact dates.
            const current = section.data.value?.participants.find(participant => participant.id === row.id);
            if (!prepared.value || !mayEditDates.value || !mayUseSection() || !current
                || current.arrivalDate === undefined || current.departureDate === undefined
                || !isCurrentRead() || props.eventId !== eventId) return;
            dateToken.value = baseline.editToken;
            const {arrivalDate, departureDate} = baseline.values;
            Object.assign(edit, {id: row.id, arrivalDate, departureDate,
                originalArrival: arrivalDate, originalDeparture: departureDate});
        });
        return;
    }

    // The registration ID scopes the subsequent operation to this Event server-side.
    Object.assign(edit, {id: row.id, arrivalDate: row.arrivalDate ?? '', departureDate: row.departureDate ?? '',
        originalArrival: row.arrivalDate ?? '', originalDeparture: row.departureDate ?? ''});
}

/**
 * Dismiss the attendance dialog only when no pending/recovering command blocks shared departure.
 * Require the command's dirty/unknown decision before releasing its local date fields.
 * Cancelling keeps the draft mounted, and closing neither cancels saved attendance
 * nor retries an uncertain update.
 */
function closeDates(): void { if (!command.pending.value && !command.recovering.value && command.mayLeave()) resetDates(); }

/**
 * Validate and capture this organizer attendance draft only while management and its current date source remain admitted.
 * Use native bound validity, then send one registration ID/date snapshot through shared
 * command handling. Confirmed persistence releases input; rejection/uncertainty retains
 * it, while server owners validate order, Event containment and authority.
 */
async function saveDates(event: Event): Promise<void> {
    if (!dateManagement.isAvailable() || !currentDatesAvailable()) return;
    if (prepared.value && !dateToken.value) return;
    const form = event.target as HTMLFormElement;
    if (!form.reportValidity()) return;

    // Date controls constrain each bound; the shared server checks their order.
    const registrationId = edit.id;
    const eventId = props.eventId;
    const editToken = dateToken.value;
    const dates = {arrivalDate: edit.arrivalDate, departureDate: edit.departureDate};
    const result = await command.run(async function writeDates(scope) {
        if (editToken) await api.savePreparedRegistrationDates(eventId, registrationId, dates, editToken, scope);
        else await api.updateRegistrationDates(eventId, registrationId, dates, scope);
        return true;
    }, true, false, {success: 'event.organizer.attendanceUpdated'});
    if (result) resetDates();
}

/**
 * Remove the supplied saved registration only after current management admission and explicit confirmation.
 * Retain that initiating row's pending marker through one Event-scoped command and
 * release it in finally. Refreshed roster delivery does not repeat DELETE or borrow
 * another row; server containment and persistence remain authoritative.
 */
async function removeRegistration(row: Participant): Promise<void> {
    if (!removalManagement.isAvailable()) return;
    if (prepared.value) {
        await review.open({kind: 'remove', registrationId: row.id}, () => removable(row.id));
        return;
    }
    if (!window.confirm(messages.value.t('event.organizer.deleteRegistrationConfirm'))) return;

    // Freeze this row's identity before I/O, independently of later query updates.
    removingId.value = row.id;
    try {
        await command.run(scope => api.removeRegistration(props.eventId, row.id, scope), true, false,
            {success: 'event.organizer.registrationDeleted'});
    } finally { removingId.value = null; }
}

/** Check the selected prepared row against the current organizer view throughout its review. */
function removable(registrationId: string): boolean {
    return prepared.value && mayRemove.value && mayUseSection()
        && !!section.data.value?.participants.some(row => row.id === registrationId);
}

/** Apply only the displayed exact organizer removal and retain that row's pending feedback marker. */
async function confirmRemoval(): Promise<void> {
    const reviewed = review.take();
    if (reviewed?.command.kind !== 'remove' || !removable(reviewed.command.registrationId) || !removalManagement.isAvailable()) return;
    removingId.value = reviewed.command.registrationId;
    try {
        await command.run(scope => review.confirm(reviewed, scope), true, false, {success: 'event.organizer.registrationDeleted'});
    } finally { removingId.value = null; }
}

/**
 * Copy the supplied admitted row's email only while section actions are available and email is present.
 * Use saved registration identity for the shared clipboard lifetime/feedback. This
 * presentation operation neither changes registration nor grants contact disclosure,
 * and clipboard failure cannot trigger an attendance command.
 */
async function copyEmail(row: Participant): Promise<void> {
    if (!available.isAvailable() || !row.email) return;
    await clipboard.copy(row.id, row.email);
}

/**
 * Deliberately reconcile this section's saved roster through its admitted shared recovery action.
 * Use the actual section read and retain command/read error ownership. Search and
 * genuine date drafts survive ordinary refresh, and no registration command or
 * clipboard operation is automatically replayed.
 */
async function refresh(): Promise<void> {
    if (!refreshAction.isAvailable()) return;
    await command.reconcileSafely(section.refresh);
}
</script>

<template>

    <!-- This section owns only the separately authorized roster. Administration
         callers explicitly opt into management; participant-page rows stay read-only. -->

    <section class="event-participants text-bg-dark border border-secondary-subtile rounded-2 py-1 mb-3"
        data-entity-section>

        <!-- Durable recovery follows its active controls. One persistent receipt
             renderer below moves between date-dialog and page presentation. -->
        <div v-if="!edit.id">
            <CommandFeedback :feedback="command.feedback" part="uncertain"
                :action="{state: refreshAction, label: messages.t('common.refresh')}" @action="refresh" />
        </div>

        <div class="accordion accordion-flush">
            <div class="accordion-item bg-dark border-secondary">
                <h2 class="accordion-header">
                    <AppAccordionButton class="text-light bg-dark"
                        :expanded="open" :controls="`${id}-roster`" @click="open = !open">
                        <i class="bi bi-people-fill me-2" aria-hidden="true"></i>{{ messages.t('event.organizer.participants') }}<span v-if="!section.data.value?.hiddenParticipantCount" class="badge bg-secondary ms-2">{{ section.data.value ? section.data.value.participants.length : messages.t('common.unknown') }}</span>
                    </AppAccordionButton>
                </h2>
                <div v-show="open" :id="`${id}-roster`" class="accordion-collapse">
                    <div class="accordion-body bg-dark">
                        <LoadingSkeleton v-if="section.loading.value" variant="table" :columns="5" :rows="3" :hide-column-on-mobile="2" />
            <StatusNotice v-if="section.query.error.value" kind="warning" :read-error="section.query.error.value"
                            :action="{state: refreshAction, label: messages.t('common.retry')}"
                            :retry-at="section.retryAt.value" @action="refresh">
                            {{ section.failure.value ?? messages.t('state.stale') }}
                        </StatusNotice>

                        <template v-if="section.data.value">

                            <!-- Totals describe the full admitted roster. Search only
                                 filters table rows and never hides summary notes. -->
                            <div v-if="section.data.value.dateTotals !== undefined" class="mb-2">
                                <div class="js-date-totals small text-secondary">
                                    <EventTotals :entries="dateTotals" dates />
                                </div>
                            </div>
                            <div class="d-flex flex-wrap gap-2 justify-content-between align-items-center mb-3">
                                <div class="input-group input-group-sm w-auto">
                                    <span class="input-group-text bg-secondary text-light">
                                        <i class="bi bi-search" aria-hidden="true"></i>
                                    </span>
                                    <input v-model="filter" class="form-control text-bg-dark js-filter" type="text"
                                        :placeholder="messages.t('event.organizer.filterParticipants')"
                                        :aria-label="messages.t('event.organizer.filterParticipants')"
                                        :disabled="available.disabled.value" />
                                </div>
                            </div>
                            <div class="frontend-action-row mb-2">
                                <div v-if="section.data.value.totals !== undefined" class="js-totals small text-secondary">
                                    <EventTotals :entries="section.data.value.totals" />
                                </div>
                                <ActionButton v-if="hasSummary" class="btn-sm ms-auto" variant="outline-warning"
                                    :state="available" @click="showDetails()"><i class="bi bi-exclamation-triangle me-1" aria-hidden="true"></i>{{ messages.t('event.organizer.allergyDetails') }}</ActionButton>
                            </div>
                            <small class="text-secondary">{{ messages.t('event.organizer.participantsHelp') }}</small>

                            <div class="table-responsive">
                                <table class="table table-dark table-striped table-bordered align-middle mb-0">
                                    <thead>
                                        <tr>
                                            <th>{{ messages.t('event.organizer.name') }}</th>
                                            <th v-if="hasContacts" class="d-none d-md-table-cell">{{ messages.t('event.organizer.email') }}</th>
                                            <th v-if="hasAttendance">{{ messages.t('event.organizer.dates') }}</th>
                                            <th v-if="hasDietary">{{ messages.t('event.organizer.dietary') }}</th>
                                            <th class="text-end">{{ messages.t('event.organizer.actions') }}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr v-for="row in rows" :key="row.id" :data-registration-id="row.id">
                                            <td>
                                                <div class="fw-semibold">{{ row.name }}</div>
                                                <div v-if="row.email !== undefined" class="small text-secondary d-md-none">{{ row.email ?? '' }}</div>
                                            </td>
                                            <td v-if="hasContacts" class="d-none d-md-table-cell">
                                                <span v-if="row.email" class="d-none d-md-inline">{{ row.email }}</span>
                                                <span v-else-if="row.email !== undefined" class="text-secondary d-none d-md-inline">—</span>
                                            </td>
                                            <td v-if="hasAttendance">
                                                <div v-if="row.arrivalDate !== undefined || row.departureDate !== undefined">{{ formatEventDate(row.arrivalDate, messages.locale) }} → {{ formatEventDate(row.departureDate, messages.locale) }}</div>
                                            </td>
                                            <td v-if="hasDietary">
                                                <span v-for="choice in row.dietary" :key="choice.choice"
                                                    class="badge rounded-pill me-1"
                                                    :class="choice.choice === 'ALLERGIES' ? 'text-bg-danger' : choice.choice === 'COMMENT' ? 'text-bg-warning' : 'text-bg-secondary'">{{ eventDietaryLabel(messages, choice.choice) }}</span>
                                                <span v-if="row.dietary !== undefined && !row.dietary.length" class="text-secondary">—</span>
                                            </td>
                                            <td class="text-end">
                                                <div class="btn-group btn-group-sm" role="group">
                                                    <ActionButton v-if="contributionInspection" variant="outline-light"
                                                        :state="available" data-permission-participant-contributions
                                                        @click="selectedContribution = row.id">{{ messages.t('permissions.ownContributions.inspect') }}</ActionButton>
                                                    <ActionButton v-if="hasDetails(row)" variant="outline-warning"
                                                        :state="available" @click="showDetails(row)"><i class="bi bi-exclamation-triangle" aria-hidden="true"></i> {{ messages.t('event.organizer.details') }}</ActionButton>
                                                    <ActionButton v-if="mayEditDates && row.arrivalDate !== undefined && row.departureDate !== undefined" variant="outline-info"
                                                        :state="dateManagement" @click="editDates(row)"><i class="bi bi-calendar2-week" aria-hidden="true"></i> {{ messages.t('event.organizer.editDates') }}</ActionButton>
                                                    <ActionButton v-if="row.email" variant="outline-light"
                                                        :state="available" :disabled="clipboard.pending.has(row.id)"
                                                        :pending="clipboard.pending.has(row.id)"
                                                        @click="copyEmail(row)"><i class="bi bi-clipboard" aria-hidden="true"></i> {{ messages.t('event.organizer.copyEmail') }}</ActionButton>
                                                    <ActionButton v-if="mayRemove" variant="outline-danger"
                                                        :pending="command.pending.value && removingId === row.id"
                                                        :state="removalManagement" @click="removeRegistration(row)"><i class="bi bi-trash" aria-hidden="true"></i> {{ messages.t('event.organizer.deleteRegistration') }}</ActionButton>
                                                </div>
                                            </td>
                                        </tr>
                                        <tr v-if="!section.data.value.participants.length && !section.data.value.hiddenParticipantCount">
                                            <td :colspan="2 + Number(hasContacts) + Number(hasAttendance) + Number(hasDietary)">
                                                <div class="text-secondary small">{{ messages.t('event.organizer.noParticipants') }}</div>
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                            <p v-if="section.data.value.hiddenParticipantCount" class="text-secondary small mt-2" data-hidden-participants>{{
                                messages.t('common.hiddenParticipants', {count: section.data.value.hiddenParticipantCount})
                            }}</p>
                        </template>
                    </div>
                </div>
            </div>
        </div>

        <AppDialog v-if="contributionInspection" :open="!!contributionRow" :title="messages.t('permissions.ownContributions.inspect')"
            @close="selectedContribution = null">
            <PreparedContributionPanel v-if="contributionRow" :participant="{operations: contributionInspection,
                eventId, registrationId: contributionRow.id}" />
        </AppDialog>
        <EventRegistrationReview v-if="review.current.value" :report="review.current.value.report"
            :label="messages.t('event.organizer.deleteRegistration')" :subject="reviewedName"
            @close="review.clear" @confirm="confirmRemoval" />

        <!-- Read-only notes follow current admitted data; only their selection
             is local. A fresh removed row or denial retires the open dialog. -->
        <AppDialog :open="details !== null" :title="messages.t('event.organizer.notesTitle')" compact
            title-class="fs-5" content-class="text-light border border-secondary" :fullscreen-on-small="false"
            @close="closeDetails">
            <section v-if="details?.allergies.length" class="mb-3">
                <h6 class="text-danger"><i class="bi bi-exclamation-triangle-fill me-1" aria-hidden="true"></i>{{ messages.t('event.organizer.allergies') }}</h6>
                <ul class="list-unstyled mb-0">
                    <li v-for="value in details.allergies" :key="value">{{ value }}</li>
                </ul>
            </section>
            <section v-if="details?.comments.length">
                <h6 class="text-warning"><i class="bi bi-chat-left-text-fill me-1" aria-hidden="true"></i>{{ messages.t('event.organizer.comments') }}</h6>
                <ul class="list-unstyled mb-0">
                    <li v-for="value in details.comments" :key="value">{{ value }}</li>
                </ul>
            </section>
        </AppDialog>

        <!-- Attendance dates are a genuine independent draft. Background roster
             reads update the table and notes without overwriting these controls. -->
        <AppDialog :open="!!edit.id" :title="messages.t('event.organizer.adjustDates')" standard
            content-class="text-light border border-secondary" footer-class="justify-content-between"
            :pending="command.pending.value || command.recovering.value" :fullscreen-on-small="false"
            @close="closeDates">
            <template #feedback>
                <CommandFeedback :feedback="command.feedback"
                    :part="command.uncertain.value ? 'error' : 'all'" />
            </template>
            <div>
                <CommandFeedback :feedback="command.feedback" part="uncertain"
                    :action="{state: refreshAction, label: messages.t('common.refresh')}" @action="refresh" />
            </div>
            <!-- Remove prepared inputs with their admitted draft, independently of the dialog's exit lifetime. -->
            <form v-if="!prepared || (!!edit.id && mayEditDates)" :id="`${id}-date-form`" @submit.prevent="saveDates">
                <FormField :id="`${id}-arrival`" class="mb-3" :label="messages.t('event.organizer.arrival')"
                    label-class="" required :required-marker="false"
                    :pending="command.pending.value && !removingId">
                    <template #control="{controlRef}">
                        <input :id="`${id}-arrival`" :ref="controlRef" v-model="edit.arrivalDate" class="form-control text-bg-dark"
                            type="date" name="arrivalDate" required :min="startDate" :max="endDate"
                            :disabled="dateManagement.disabled.value" />
                    </template>
                </FormField>
                <FormField :id="`${id}-departure`" class="mb-0" :label="messages.t('event.organizer.departure')"
                    label-class="" required :required-marker="false"
                    :pending="command.pending.value && !removingId">
                    <template #control="{controlRef}">
                        <input :id="`${id}-departure`" :ref="controlRef" v-model="edit.departureDate" class="form-control text-bg-dark"
                            type="date" name="departureDate" required :min="startDate" :max="endDate"
                            :disabled="dateManagement.disabled.value" />
                    </template>
                </FormField>
            </form>
            <template #footer>
                <small class="text-secondary">{{ messages.t('event.organizer.eventWindow') }}</small>
                <div class="frontend-action-row">
                    <ActionButton variant="outline-secondary"
                        :disabled="command.pending.value || command.recovering.value" @click="closeDates">{{ messages.t('common.cancel') }}</ActionButton>
                    <ActionButton type="submit" :form="`${id}-date-form`" :state="dateManagement"
                        :pending="command.pending.value && !removingId"><i class="bi bi-save me-1" aria-hidden="true"></i>{{ messages.t('event.organizer.saveDates') }}</ActionButton>
                </div>
            </template>
        </AppDialog>
    </section>
</template>
