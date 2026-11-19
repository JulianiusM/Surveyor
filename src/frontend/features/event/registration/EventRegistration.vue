<script setup lang="ts">

/**
 * Owns the current actor's Event attendance date/diet draft and explicit save/cancel interactions.
 * Props supply admitted saved Event/registration facts and refresh; generated field rules/diet groups
 * remain shared with server validation. Local fields retain intentional edits while saved attendance
 * is presented separately, with actor/Event retirement releasing the former draft. Save captures the
 * route's opt-in registration token only for deliberate submission; background reads do not consume
 * it. Shared command handling retains confirmed/unknown outcomes and independent initiating-button
 * focus. Server owners retain registration capacity, deadlines, cancellation rules, authority and
 * actual token consumption; this component neither grants attendance nor rebuilds saved roster data.
 */



import type {EventRegistrationContract, EventRegistrationInputContract} from '../../../../types/shared/ApiSchemas';
import type {EventRegistrationProps, EventRegistrationReviewCapture, FrontendEventDietary as Dietary,
    EventRegistrationPendingAction} from '../../../../types/browser/FrontendEventTypes';

import type {FrontendCheckboxChoice, FrontendRequestScope} from '../../../../types/browser/FrontendUiTypes';
import {
    fieldAttributes as registrationFields,
} from '../../../../../.generated/api/v1/browser/validateEventRegistrationInput.mjs';
import {computed, reactive, ref, watch} from 'vue';
import {useRoute} from 'vue-router';
import {eventDietaryGroups} from '../../../../common/generated/domainChoices';
import {useActionState, useFrontend} from '../../../app/context';
import {useCommand} from '../../../composables/commands/command';
import {useEventApi} from '../api';
import {useEventRegistrationReview} from './useEventRegistrationReview';
import {formatEventCivilDate} from '../presentation';
import FormField from '../../../components/forms/FormField.vue';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import CommandFeedback from '../../../components/feedback/CommandFeedback.vue';
import StatusNotice from '../../../components/feedback/StatusNotice.vue';
import ChoiceCheckboxes from '../../../components/forms/ChoiceCheckboxes.vue';
import EventRegistrationReview from './EventRegistrationReview.vue';

const props = defineProps<EventRegistrationProps>();
const context = useFrontend();
const {messages} = context;
const api = useEventApi(context);
const route = useRoute();
const meals: readonly Dietary[] = eventDietaryGroups.meal;
const dietaryOptions = computed(() => ({meal: checkboxChoices(eventDietaryGroups.meal),
    requirement: checkboxChoices(eventDietaryGroups.requirement), text: checkboxChoices(eventDietaryGroups.text)}));

/**
 * Present the supplied generated dietary group as typed checkbox choices in canonical membership/order.
 * Use current localized labels and retain lowercase native field spelling for each input.
 * This mapper defines no competing diet vocabulary, changes no selected values and
 * performs no registration validation or persistence.
 */
function checkboxChoices(choices: readonly Dietary[]): FrontendCheckboxChoice<Dietary>[] {
    return choices.map(value => ({value, label: messages.value.t(`event.diet.${value}`), inputValue: value.toLowerCase()}));
}

// A single feature draft owns both the visible controls and submitted values.
// Read-only saved attendance remains in the Event projection supplied by props.
const fields = reactive({arrivalDate: '', departureDate: '', dietary: [] as Dietary[], allergyNotes: '', dietComment: ''});
const baseline = ref('');
let ownerId: string | null = null;

// Save and Cancel share protection and server refresh, while their initiating
// buttons retain separate pending/focus and existing spinner presentation.
const pendingControl = ref<EventRegistrationPendingAction | null>(null);
const command = useCommand(props.refresh, false, {dirty: isDirty, unknownMessage: 'draft.leaveUnknown'});
const review = useEventRegistrationReview(() => props.event.id, command, () => props.refresh());

// A prepared view can retain the participant's cancellation control after losing ordinary contribution.
const maySave = computed(() => props.event.participationActions?.saveOwnRegistration ?? !!props.event.capabilities);
const saveUnavailable = computed(() => props.event.participationActions?.blockedActions?.saveOwnRegistration === 'profile'
    ? messages.value.t('common.actorPrerequisite.profile') : undefined);
const mayCancel = computed(() => props.event.participationActions?.cancelOwnRegistration
    ?? (!!props.event.capabilities && !!props.event.registration));
const prepared = computed(() => !!props.event.participationActions);
const saveAction = useActionState({eligible: () => maySave.value && command.action.isAvailable(),
    pending: () => command.pending.value && pendingControl.value === 'save'});

// Cancellation follows its own participant admission; losing registration-write
// permission must not silently remove the participant cancellation action.
const cancelAction = useActionState({eligible: () => mayCancel.value && command.action.isAvailable(),
    pending: () => command.pending.value && pendingControl.value === 'cancel'});
const blocked = computed(() => command.action.disabled.value);
watch(() => [props.event.id, props.event.registration], receiveRegistration, {immediate: true});
watch(() => context.epoch.value, retireActor, {flush: 'sync'});
watch([snapshot, () => props.event.id, () => props.event.registration?.id, () => route.query.regToken, maySave, mayCancel, prepared],
    review.clear, {flush: 'sync'});

/**
 * Serialize this local date/diet/comment draft for dirty comparison with dietary order normalized.
 * Clone and sort only the compared dietary list so reordering identical selections is
 * not a different draft; visible fields remain untouched. This string is local input
 * evidence, not a server revision, identity token or persisted registration.
 */
function snapshot(): string {
    return JSON.stringify({...fields, dietary: [...fields.dietary].sort()});
}

/**
 * Report whether an initialized registration draft differs from its local saved/confirmed input baseline.
 * An empty baseline means initial setup rather than user changes. Compare through the
 * shared local snapshot without mutating fields or fetching saved attendance; the command
 * owner uses this predicate for unfinished-input departure protection.
 */
function isDirty(): boolean { return baseline.value !== '' && snapshot() !== baseline.value; }

/**
 * Release the former actor's registration input when the frontend identity epoch changes.
 * Clear Event ownership, acknowledge this local command state and reset fields/baseline
 * to no registration. This lifecycle callback neither cancels persisted attendance nor
 * replays a former actor's write under the replacement context.
 */
function retireActor(): void {
    ownerId = null;
    command.acknowledge();
    resetFields(null);
}

/**
 * Receive the parent Event/registration replacement while preserving intentional edits for the same Event.
 * A new Event acknowledges the former command lifetime before adopting its saved/null
 * registration and local baseline. This watch callback performs no write or token use;
 * saved attendance remains supplied by the parent projection.
 */
function receiveRegistration(): void {
    if (ownerId === props.event.id && isDirty()) return;

    // An accepted resource departure releases the previous Event's inputs even
    // if Vue reuses this mounted registration component for the next route.
    if (ownerId !== props.event.id) command.acknowledge();
    ownerId = props.event.id;
    resetFields(props.event.registration);
}

/**
 * Reconcile an uncertain desired-state registration/cancellation through the shared fresh-read recovery owner.
 * Await the actual admitted refresh and preserve its success/failure handling without
 * issuing another save or cancel command. The command owner determines whether that
 * read resolves uncertainty; the component infers no rollback from a missing response.
 */
async function recover(): Promise<void> {
    await command.reconcileSafely();
}

/**
 * Adopt the supplied saved registration's dates, copied dietary choices and comment fields, or empty defaults.
 * Record the resulting local snapshot as clean and retire only the missing-meal local
 * error. This reset changes no saved attendance, token budget or unrelated command
 * receipt; callers decide when actor change, saved delivery or confirmed completion permits it.
 */
function resetFields(registration: EventRegistrationContract | null): void {
    Object.assign(fields, registration ? {arrivalDate: registration.arrivalDate, departureDate: registration.departureDate,
        dietary: [...registration.dietary], allergyNotes: registration.allergyNotes, dietComment: registration.dietComment}
        : {arrivalDate: '', departureDate: '', dietary: [], allergyNotes: '', dietComment: ''});
    baseline.value = snapshot();
    command.clearRecoveredError('event.registration.mealRequired');
}

/**
 * Apply the supplied dietary checkbox choice and checked state to the local registration draft.
 * Unchecking removes only that choice; vegetarian/vegan replace other meals while meat/
 * fish may coexist and remove those exclusive meals. Independent requirements remain
 * selected, and acquiring a meal clears only the matching local meal error without persistence.
 */
function selectDiet(choice: Dietary, checked: boolean): void {

    // Remove this choice first so unchecking releases only it. Checking then replaces
    // incompatible meals while retaining independent allergies and comment requirements.
    let selected = fields.dietary.filter(value => value !== choice);
    if (checked) {
        if (choice === 'VEGETARIAN' || choice === 'VEGAN') selected = selected.filter(value => !meals.includes(value));
        if (choice === 'MEAT' || choice === 'FISH') selected = selected.filter(value => value !== 'VEGETARIAN' && value !== 'VEGAN');
        selected.push(choice);
    }
    fields.dietary = selected;

    // Correcting the missing meal retires only that local rejection, without
    // erasing a distinct saved/unknown/server receipt from the shared owner.
    if (selected.some(value => meals.includes(value))) command.clearRecoveredError('event.registration.mealRequired');
}

/**
 * Submit one captured attendance/diet draft when the save action is admitted.
 * Require a meal when the Event does, retain only admitted comment inputs and pass the
 * route token only on this deliberate write. Confirmed persistence adopts submitted
 * input even after failed following delivery, then uses fresh saved registration when
 * available; rejection/uncertainty retains input and no automatic save replay occurs.
 */
async function save(): Promise<void> {
    if (!saveAction.isAvailable()) return;
    if (props.event.requireDietaryInfo && !fields.dietary.some(value => meals.includes(value))) {

        // Local validation shares the same localized, sticky feedback receipt
        // as generated/server rejections; no request or draft reset occurs.
        command.setError('event.registration.mealRequired');
        return;
    }

    // Capture identity and opt-in token once; reactive route/form changes cannot alter this submitted command.
    const regToken = typeof route.query.regToken === 'string' ? route.query.regToken : undefined;
    const input: EventRegistrationInputContract = {arrivalDate: fields.arrivalDate,
        departureDate: fields.departureDate, dietary: props.event.requireDietaryInfo
            ? fields.dietary.filter(choice => choice !== 'COMMENT' || props.event.allowDietComment) : [],
        ...(props.event.requireDietaryInfo ? {allergyNotes: fields.allergyNotes,
            ...(props.event.allowDietComment ? {dietComment: fields.dietComment} : {})} : {}),
        ...(regToken ? {regToken} : {})};

    if (prepared.value) {
        const draft = snapshot();
        await review.open({kind: 'save', input}, () => prepared.value && maySave.value && draft === snapshot());
        return;
    }
    await submitSave(input);
}

/** Apply the already captured draft via the current host's generated command after any required human review. */
async function submitSave(input: EventRegistrationInputContract, reviewed?: EventRegistrationReviewCapture): Promise<void> {
    const eventId = props.event.id;

    // Confirmation acknowledges these captured values even if the following GET
    // fails. Only a fresh read can supply a changed registration or current grants.
    const submitted = {...fields, dietary: [...fields.dietary]};
    pendingControl.value = 'save';
    try {
        const result = await command.run(writeRegistration, true, false,
            {success: 'event.registration.saved'});

        // A confirmed command owns these submitted values even when its saved-data read cannot deliver.
        if (result) {
            Object.assign(fields, submitted);
            baseline.value = snapshot();
            if (command.notice.value !== 'state.savedRefreshFailed') resetFields(props.event.registration);
        }
    } finally { pendingControl.value = null; }

    /**
     * Dispatch the enclosing save's captured Event ID and registration input under the shared command scope.
     * Return the actual feature API result without recollecting mutable form fields or route
     * query values after dispatch. This closure performs no follow-up read, draft reset or
     * automatic token retry; those lifetimes remain with its enclosing command handling.
     */
    function writeRegistration(scope: FrontendRequestScope) {
        return reviewed ? review.confirm(reviewed, scope) : api.saveRegistration(eventId, input, scope);
    }
}

/**
 * Cancel the current actor's saved registration only after current cancellation admission and explicit confirmation.
 * Capture Event identity and retain this initiating button's pending state through the
 * shared desired-state write/read lifecycle. Confirmed cancellation resets local fields;
 * failure/uncertainty preserves them, while server deadline/authority policy remains independent of Save.
 */
async function cancel(): Promise<void> {
    if (!cancelAction.isAvailable()) return;
    if (prepared.value) {
        await review.open({kind: 'cancel'}, () => prepared.value && mayCancel.value);
        return;
    }
    if (window.confirm(messages.value.t('event.registration.cancelConfirm'))) await submitCancellation();
}

/** Apply a reviewed self-cancellation or the existing legacy confirmation through the same command lifetime. */
async function submitCancellation(reviewed?: EventRegistrationReviewCapture): Promise<void> {
    const eventId = props.event.id;

    // Retain the cancellation initiator until its whole confirmed-save/read
    // lifecycle completes; the sibling Save remains blocked without becoming busy.
    pendingControl.value = 'cancel';
    try {
        const result = await command.run(removeRegistration, true, false,
            {success: 'event.registration.cancelled'});
        if (result) resetFields(null);
    } finally { pendingControl.value = null; }

    /**
     * Dispatch cancellation for the enclosing handler's captured Event ID under shared command-provided scope.
     * Return the actual feature API outcome without selecting another actor, event or later
     * mutable draft. This closure performs no local reset or retry; enclosing command handling
     * retains finality, follow-up reads and uncertain-delivery recovery.
     */
    function removeRegistration(scope: FrontendRequestScope) {
        return reviewed ? review.confirm(reviewed, scope) : api.cancelRegistration(eventId, scope);
    }
}

/** Consume the one current report after its explicit confirming click, retaining the action's own permission. */
async function confirmReview(): Promise<void> {
    const reviewed = review.take();
    if (!reviewed || !prepared.value) return;
    if (reviewed.command.kind === 'save' && saveAction.isAvailable()) await submitSave(reviewed.command.input, reviewed);
    if (reviewed.command.kind === 'cancel' && cancelAction.isAvailable()) await submitCancellation(reviewed);
}
</script>

<template>

    <!-- The feature owns one date/diet draft; reads never submit it or spend a
         token. Deadline exceptions remain independent server-side decisions. -->

    <StatusNotice v-if="!event.registration && event.isFull && !event.participationActions?.saveOwnRegistration"
        kind="danger">{{ messages.t('event.full') }}</StatusNotice>

    <section v-else-if="event.registration || maySave || mayCancel || saveUnavailable" class="card mb-3 bg-dark text-white border-secondary-subtle">
        <div class="card-header py-2"><i :class="event.registration ? 'bi bi-person-check me-2' : 'bi bi-person-plus me-2'" aria-hidden="true"></i>{{ messages.t(event.registration ? 'event.registration.yours' : 'event.registration.join') }}</div>
        <div class="card-body">
            <CommandFeedback :feedback="command.feedback" :part="command.uncertain.value ? 'error' : 'all'" />
            <CommandFeedback :feedback="command.feedback" part="uncertain"
                :action="{state: command.recoveryAction, label: messages.t('common.refresh')}" @action="recover" />

            <!-- Saved dates remain visible above the independently editable draft. -->
            <div v-if="event.registration" class="row g-3">
                <div class="col-md-6">
                    <span class="form-label d-inline-block">{{ messages.t('event.registration.currentArrival') }}</span>
                    <p id="arrival">{{ formatEventCivilDate(event.registration.arrivalDate, messages.locale) }}</p>
                </div>
                <div class="col-md-6">
                    <span class="form-label d-inline-block">{{ messages.t('event.registration.currentDeparture') }}</span>
                    <p id="departure">{{ formatEventCivilDate(event.registration.departureDate, messages.locale) }}</p>
                </div>
            </div>
            <hr v-if="event.registration && (maySave || mayCancel)" />

            <StatusNotice v-if="event.ownCancellationClosed" kind="warning">
                <p class="mb-1">{{ messages.t('api:errors.EVENT_CANCELLATION_CLOSED') }}</p>
                <p class="mb-1">{{ messages.t('event.registration.noCancellationInstructions') }}</p>
                <p v-if="event.ownCancellationClosed.ownerName" class="mb-0">{{ messages.t('permissions.ownContributions.contactOwner',
                    {owner: event.ownCancellationClosed.ownerName}) }}</p>
                <p v-else class="mb-0">{{ messages.t('permissions.ownContributions.contactOrganizer') }}</p>
            </StatusNotice>

            <form v-if="maySave" id="registrationForm" class="row g-3" @submit.prevent="save">
                <FormField id="arrivalDate" name="arrivalDate" v-model="fields.arrivalDate" class="col-md-6"
                    type="date" required label-class="" :required-marker="!event.registration" :min="event.startDate"
                    :max="event.endDate" :disabled="blocked"
                    :label-icon="event.registration ? 'bi-pencil' : 'bi-box-arrow-in-right'"
                    :label="messages.t(event.registration ? 'event.registration.changeArrival' : 'event.registration.arrival')"
                    :pending="saveAction.pending.value" />
                <FormField id="departureDate" name="departureDate" v-model="fields.departureDate" class="col-md-6"
                    type="date" required label-class="" :required-marker="!event.registration" :min="event.startDate"
                    :max="event.endDate" :disabled="blocked"
                    :label-icon="event.registration ? 'bi-pencil' : 'bi-box-arrow-right'"
                    :label="messages.t(event.registration ? 'event.registration.changeDeparture' : 'event.registration.departure')"
                    :pending="saveAction.pending.value" />

                <!-- Dietary sections exist only when this Event requires them.
                     Their selections remain local until one deliberate save. -->
                <div v-if="event.requireDietaryInfo" class="col-12">
                    <span class="form-label d-inline-block"><i class="bi bi-egg-fried me-1" aria-hidden="true"></i>{{ messages.t('event.registration.meals') }}</span>
                    <ChoiceCheckboxes :choices="dietaryOptions.meal" :selected="fields.dietary" id-prefix="diet"
                        name="dietary" :disabled="blocked" @change="selectDiet" />
                    <div class="form-text">{{ messages.t('event.registration.chooseMeal') }}</div>
                    <hr />

                    <!-- The form uses a different requirements icon before the first
                         registration; retain that visible distinction on updates. -->
                    <span class="form-label d-inline-block"><i class="bi me-1" :class="event.registration ? 'bi-exclamation-circle' : 'bi-egg-fried'" aria-hidden="true"></i>{{ messages.t('event.registration.requirements') }}</span>
                    <ChoiceCheckboxes :choices="dietaryOptions.requirement" :selected="fields.dietary" id-prefix="diet"
                        name="dietary" :disabled="blocked" @change="selectDiet" />
                    <FormField id="allergyNotes" name="allergyNotes" v-model="fields.allergyNotes" class="mt-2"
                        :max-length="registrationFields.allergyNotes.maxLength" :disabled="blocked" label-class="" :required-marker="false"
                        :required="fields.dietary.includes('ALLERGIES')"
                        :label="messages.t('event.registration.allergies')"
                        :placeholder="messages.t('event.registration.allergyPlaceholder')"
                        :pending="saveAction.pending.value" />

                    <template v-if="event.allowDietComment">
                        <hr />
                        <span class="form-label d-inline-block"><i class="bi bi-chat-dots me-1" aria-hidden="true"></i>{{ messages.t('event.registration.comments') }}</span>
                        <ChoiceCheckboxes :choices="dietaryOptions.text" :selected="fields.dietary" id-prefix="diet"
                            name="dietary" :disabled="blocked" @change="selectDiet" />
                        <div class="form-text">{{ messages.t('event.registration.commentHint') }}</div>
                        <FormField id="dietComment" name="dietComment" v-model="fields.dietComment" class="mt-2"
                            :max-length="registrationFields.allergyNotes.maxLength" :disabled="blocked" label-class=""
                            :label="messages.t('event.registration.comment')"
                            :placeholder="messages.t('event.registration.commentPlaceholder')"
                            :pending="saveAction.pending.value" />
                    </template>
                </div>

            </form>
            <!-- Both controls use the existing shared command lifetime. -->
            <div v-if="maySave || mayCancel || saveUnavailable" class="frontend-action-row justify-content-end" :class="{'mt-3': maySave}">
                <ActionButton v-if="maySave || saveUnavailable" type="submit" :form="maySave ? 'registrationForm' : undefined"
                    :variant="event.registration ? 'primary' : 'success'" :state="saveAction" :unavailable-reason="saveUnavailable"
                    ><i class="bi me-1" :class="event.registration ? 'bi-save' : 'bi-check2-circle'" aria-hidden="true"></i>{{ messages.t(event.registration ? 'event.registration.update' : 'event.registration.save') }}</ActionButton>
                <ActionButton v-if="mayCancel" id="cancelRegistrationBtn" variant="outline-danger"
                    :state="cancelAction" @click="cancel"><i class="bi bi-x-circle me-1" aria-hidden="true"></i>{{ messages.t('event.registration.cancel') }}</ActionButton>
            </div>
            <EventRegistrationReview v-if="review.current.value" :report="review.current.value.report"
                :label="messages.t(review.current.value.command.kind === 'cancel' ? 'event.registration.cancel'
                    : event.registration ? 'event.registration.update' : 'event.registration.save')"
                @close="review.clear" @confirm="confirmReview" />
        </div>
    </section>
</template>
