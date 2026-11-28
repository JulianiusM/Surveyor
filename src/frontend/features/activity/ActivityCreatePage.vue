<script setup lang="ts">

/**
 * Owns Activity-specific dated slot input within the common root create/Duplicate form.
 * The shared form retains admission, Event selection, default access masks, exact header File and
 * confirmed delivery, while this feature retains date controls, the last valid calendar and stable
 * slot objects, including drafts temporarily outside the chosen range. Public form duration limits
 * shape native validity/calendar display without replacing backend settings checks. Duplicate seeds
 * copy only creation values, not assignments, roles/grants or history. Collection fixes current
 * in-range slots and per-day positions once after admission, leaving excluded mounted drafts intact
 * for local range recovery and routing unknown creation through the shared explicit-review owner.
 */



import type {NormalizedActivityCreateInputContract, NormalizedActivityDuplicateContract} from '../../../types/shared/ApiSchemas';
import {computed, ref, watch} from 'vue';

import type {ActivitySlotDraft} from '../../../types/browser/FrontendActivityTypes';
import type {FrontendListCreationSource} from '../../../types/browser/FrontendListTypes';
import {useFrontend} from '../../app/context';
import {activityKeys} from '../../app/queries/queryKeys';
import {useActivityApi} from './api';
import {activityDateLabel, activityDayLabel, activityCreationWeeks} from './presentation';
import ActionButton from '../../components/feedback/ActionButton.vue';
import EntityListCreation from '../../components/entity/EntityListCreation.vue';
import FormField from '../../components/forms/FormField.vue';
import {countInclusiveDays} from '../../../common/activity/requirements';

// Root admission, file, event, access and confirmed navigation are shared. This
// feature owns only the dated slot draft, including hidden out-of-range days.
const context = useFrontend();
const {messages} = context;
const api = useActivityApi(context);
const startDate = ref('');
const endDate = ref('');
const slots = ref<ActivitySlotDraft[]>([]);
const calendarStart = ref('');
const calendarEnd = ref('');
const maxDurationDays = ref(context.bootstrap.activityCreateContext?.maxDurationDays ?? 366);
const weeks = computed(() => activityCreationWeeks(calendarStart.value, calendarEnd.value, maxDurationDays.value));
watch([startDate, endDate, maxDurationDays, context.locale], synchronizeDates, {flush: 'post'});

/**
 * Synchronize the displayed calendar from current civil-date controls and the admitted public duration limit.
 * An empty start leaves the last calendar; an absent end defaults to the start. Set native end-field
 * validity for reversed/oversized ranges using the current locale, then adopt calendar bounds only
 * when valid. Invalid input therefore retains mounted slot objects instead of erasing hidden drafts;
 * actual creation parsing/maximum policy remains enforced by generated/backend owners.
 */
function synchronizeDates(): void {
    if (!startDate.value) return;
    if (!endDate.value) endDate.value = startDate.value;
    const invalid = endDate.value < startDate.value;
    const oversized = !invalid && countInclusiveDays(startDate.value, endDate.value) > maxDurationDays.value;
    if (typeof document !== 'undefined') {

        // The field keeps its native HTML validity hook without another value
        // mirror. This message is cleared as soon as the range becomes valid.
        const input = document.getElementById('endDate') as HTMLInputElement | null;
        input?.setCustomValidity(invalid ? messages.value.t('activity.endBeforeStart')
            : oversized ? messages.value.t('activity.durationLimit', {days: maxDurationDays.value}) : '');
    }
    if (invalid || oversized) return;
    calendarStart.value = startDate.value;
    calendarEnd.value = endDate.value;
}

/**
 * Initialize Activity date/slot creation values from an optional admitted duplicate snapshot.
 * Adopt its supplied public duration limit when present, normalize descriptions/time controls/
 * capacity spelling for local editing and start empty local roles. Copy no assignments, admin
 * grants or history; the shared form owns root metadata/defaults/image and controls when this
 * one-time initialization may replace a draft.
 */
function initialize(copy?: NormalizedActivityDuplicateContract): void {
    if (copy?.formContext.maxDurationDays) maxDurationDays.value = copy.formContext.maxDurationDays;
    startDate.value = copy?.startDate ?? '';
    endDate.value = copy?.endDate ?? '';
    slots.value = (copy?.slots ?? []).map(slot => ({...slot, description: slot.description ?? '',
        startTime: slot.startTime?.slice(0, 5) ?? '', endTime: slot.endTime?.slice(0, 5) ?? '', maxAssignees: String(slot.maxAssignees), roles: []}));
}

/**
 * Clear this feature's date controls, last-valid calendar bounds and local slot objects for a committed form reset.
 * The shared form supplies actor/source departure ownership and separately resets its root values/
 * chooser. This operation dispatches no admission or creation and does not reset the public
 * duration-limit hint, so later admitted form context can update that existing display limit.
 */
function reset(): void {
    startDate.value = '';
    endDate.value = '';
    calendarStart.value = '';
    calendarEnd.value = '';
    slots.value = [];
}

/**
 * Select existing local slot objects whose civil day equals the supplied calendar day.
 * Return a filtered container without cloning the input models, preserving focused controls and
 * lexical field state for stable slot IDs. The projection performs no reordering, validation or
 * write, and out-of-range objects remain in the feature draft until explicit removal/reset.
 */
function daySlots(day: string): ActivitySlotDraft[] {
    return slots.value.filter(slot => slot.day === day);
}

/**
 * Append one local slot for the supplied visible day with a fresh UUID, empty text/time controls and lexical capacity one.
 * The shared form/template supplies current disabled admission; this feature operation only
 * constructs a stable editable draft object with no local roles. It creates no saved slot/plan
 * and does not infer assignment or staffing permission from the displayed calendar.
 */
function addSlot(day: string): void {
    slots.value.push({id: crypto.randomUUID(), day, title: '', description: '', startTime: '', endTime: '', maxAssignees: '1', roles: []});
}

/**
 * Remove only the local slot draft matching the supplied stable ID.
 * Other days/objects keep their existing input lifetimes, and the surrounding form controls
 * prevent interaction while admission/command work is blocked. This is unsaved row removal
 * only, with no saved DELETE, assignment release or confirmation/retry workflow.
 */
function removeSlot(id: string): void {
    slots.value = slots.value.filter(slot => slot.id !== id);
}

const source: FrontendListCreationSource<NormalizedActivityDuplicateContract> = {
    creationKey: activityKeys.creation, duplicateKey: activityKeys.duplicate, eventPicker: api.eventPicker,
    initialContext: context.bootstrap.activityCreateContext, initialSelectedEvent: context.bootstrap.activitySelectedEvent,
    initialDuplicate: context.bootstrap.activityDuplicate,

    /**
     * Read Activity's real root creation entry with supplied scope/signal/return URL/optional selected Event.
     * Retain only a present public maxDurationDays display hint from its context before returning
     * the unchanged entry envelope. The shared creation query owns result admission/currentness,
     * and backend settings remain authoritative; this adapter never creates a plan or copies a permission store.
     */
    async createEntry(scope, signal, returnTo, eventId) {
        const entry = await api.createEntry(scope, signal, returnTo, eventId);

        // The shared creation query still owns admission and lifetime. Retain
        // only its public display limit; server admission always reads settings.
        if (entry.context?.maxDurationDays) maxDurationDays.value = entry.context.maxDurationDays;
        return entry;
    },
    duplicate: api.duplicate.bind(api), initialize, reset,

    /**
     * Expose current feature date controls and local slot collection to the common form's dirty snapshot.
     * The shared owner compares these logical inputs without cloning another live model.
     * This getter includes temporarily out-of-range drafts so unsaved input remains protected,
     * while the separate prepare step decides which current interval is actually submitted.
     */
    draft: () => ({startDate: startDate.value, endDate: endDate.value, slots: slots.value}),

    /**
     * Select the ordinary Activity detail URL from an already confirmed create result's returned ID.
     * The common destination owner captures actor/origin and handles failed read/navigation delivery.
     * This pure mapping creates no plan, persists no draft and cannot substitute a copied source ID
     * for generated application confirmation.
     */
    destination: result => '/activity/' + result.id,

    /**
     * Capture root creation values, exact selected image and only slots within the current start/end interval.
     * Assign stable zero-based positions independently per day; trim slot text, convert selected HH:mm
     * to seconds-or-null and parse lexical capacity at this submission boundary. Return one scoped
     * operation without rewriting excluded/mounted draft objects. Generated/backend validation still
     * rejects invalid normalized input, and later edits cannot replace this captured creation payload.
     */
    prepare(values, image) {

        // Standalone creation keeps removed-range inputs in memory, submitting only
        // the current date interval. Normalization happens at this one boundary.
        const positions = new Map<string, number>();
        const admittedSlots = slots.value.filter(slot => slot.day >= startDate.value && slot.day <= endDate.value);
        const input: NormalizedActivityCreateInputContract = {...values, description: values.description ?? '',
            startDate: startDate.value, endDate: endDate.value, slots: admittedSlots.map(slot => {
                const position = positions.get(slot.day) ?? 0;
                positions.set(slot.day, position + 1);
                return {id: slot.id, day: slot.day, position, title: slot.title.trim(), description: slot.description.trim(),
                    startTime: slot.startTime ? slot.startTime + ':00' : null, endTime: slot.endTime ? slot.endTime + ':00' : null,
                    maxAssignees: Number.parseInt(slot.maxAssignees, 10)};
            })};

        // The submitted snapshot and original selected image are now fixed;
        // later input edits cannot replace this admitted creation's payload.
        return {

        /**
         * Create Activity from the prepared fixed input/image under the command-provided request scope.
         * Return the actual generated API result/failure to the existing one-shot creation owner.
         * The closure collects no later date/slot changes and opens no separate refresh/navigation path;
         * unknown delivery retains deliberate review rather than repeating creation.
         */
        operation: scope => api.createActivity(input, image, scope)};
    },
};
</script>

<template>
    <EntityListCreation
        icon="bi-calendar-plus"
        heading="activity.create"
        document-title="activity.createDocumentTitle"
        header-label="activity.headerOptional"
        not-found="activity.notFound"
        created="activity.created"
        leave-unknown="activity.leaveUnknown"
        creation-unknown="activity.creationUnknown"
        :source="source"
        submit-label="activity.createPlan"
        full-width-submit
        resource-param="planId"
        description-name="description"
        header-name="headerImg">
        <template #root-fields="{title, updateTitle, disabled, pending, context: formContext}">

            <!-- The shared fieldset contains the row's negative gutter margin.
            Keep form-relative top spacing without moving other consumers. -->
            <div class="row g-3 mb-3 mt-0">
                <FormField
                    id="title"
                    class="col-md-6"
                    :model-value="title"
                    :label="messages.t('packing.title')"
                    label-icon="bi-tag"
                    label-class=""
                    required
                    :disabled="disabled"
                    @update:model-value="updateTitle"
                    :pending="pending" />
                <FormField
                    id="startDate"
                    v-model="startDate"
                    class="col-md-3"
                    type="date"
                    :label="messages.t('event.startDateLabel')"
                    label-icon="bi-calendar-event"
                    label-class=""
                    required
                    :disabled="disabled"
                    :pending="pending" />
                <FormField
                    id="endDate"
                    v-model="endDate"
                    class="col-md-3"
                    type="date"
                    :label="messages.t('event.endDateLabel')"
                    label-icon="bi-calendar-range"
                    label-class=""
                    required
                    :disabled="disabled"
                    :pending="pending" />
            </div>
            <p class="small text-secondary">{{ messages.t('activity.durationLimit', {days: formContext?.maxDurationDays ?? maxDurationDays}) }}</p>
        </template>
        <template #default="{disabled, pending}">
            <hr />
            <div id="slotArea">
                <div v-for="week in weeks" :key="week[0]" class="table-responsive mb-4">
                    <table class="table table-dark table-bordered align-middle activity-table">
                        <thead>
                            <tr>
                                <th v-for="day in week" :key="day" class="text-center small">{{ activityDayLabel(day, context.locale.value) }}<br />{{ activityDateLabel(day, context.locale.value) }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr>
                                <td v-for="day in week" :key="day">
                                    <div class="slot-container">
                                        <span v-if="!daySlots(day).length" class="badge d-block w-100 text-center mb-2">
                                            <i class="bi bi-info-circle me-2" aria-hidden="true"></i> {{ messages.t('activity.noSlots') }}</span>

                                        <!-- Every initial slot field needs a visible name, including
                                        time/number controls whose placeholders may not display.
                                        Shared controls retain each slot's lexical draft and original
                                        constraints without introducing another form-value owner. -->
                                        <div
                                            v-for="slot in daySlots(day)"
                                            :key="slot.id"
                                            class="d-grid gap-1 mb-2 slot border border-secondary-subtle rounded p-2"
                                            :data-slot-date="day"
                                            :data-slot-id="slot.id">
                                            <FormField :id="'initial-slot-' + slot.id + '-title'" v-model="slot.title" :name="null"
                                                :label="messages.t('packing.title')" label-class="small mb-0" control-class="form-control-sm"
                                                :placeholder="messages.t('packing.title')" required :disabled="disabled"
                                                :pending="pending" />
                                            <FormField :id="'initial-slot-' + slot.id + '-description'" v-model="slot.description" :name="null"
                                                :label="messages.t('packing.description')" label-class="small mb-0" control-class="form-control-sm"
                                                :placeholder="messages.t('packing.description')" :disabled="disabled"
                                                :pending="pending" />
                                            <FormField :id="'initial-slot-' + slot.id + '-start'" v-model="slot.startTime" :name="null" type="time"
                                                :label="messages.t('activity.startTime')" label-class="small mb-0" control-class="form-control-sm"
                                                :placeholder="messages.t('activity.startTime')" :disabled="disabled"
                                                :pending="pending" />
                                            <FormField :id="'initial-slot-' + slot.id + '-end'" v-model="slot.endTime" :name="null" type="time"
                                                :label="messages.t('activity.endTime')" label-class="small mb-0" control-class="form-control-sm"
                                                :placeholder="messages.t('activity.endTime')" :disabled="disabled"
                                                :pending="pending" />
                                            <FormField :id="'initial-slot-' + slot.id + '-capacity'" v-model="slot.maxAssignees" :name="null"
                                                type="number" lexical-number :min="1" :label="messages.t('activity.maxParticipants')"
                                                label-class="small mb-0" control-class="form-control-sm" :disabled="disabled"
                                                :pending="pending" />
                                            <ActionButton
                                                type="button"
                                                class="btn-sm align-self-end" variant="outline-danger"
                                                :disabled="disabled"
                                                :aria-label="messages.t('packing.removeRow')"
                                                @click="removeSlot(slot.id)">
                                                <i class="bi bi-x-lg" aria-hidden="true"></i>
                                            </ActionButton>
                                        </div>
                                    </div>
                                    <ActionButton
                                        type="button"
                                        class="btn-sm w-100 add-slot" variant="outline-info"
                                        :disabled="disabled"
                                        @click="addSlot(day)">{{ messages.t('activity.addSlot') }}</ActionButton>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </template>
    </EntityListCreation>
</template>
