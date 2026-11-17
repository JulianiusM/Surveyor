<script setup lang="ts">

/**
 * Owns Event root create/Duplicate fields, audience-mask draft and optional exact header image within shared admission/command delivery.
 * Use the original document's eligible seed or current generated create/duplicate read, initialize
 * matching-source values once, and keep focused lexical date/capacity/deadline fields through later
 * locale/background reads. Duplicate-read authority remains separate from standalone submission
 * admission. EventFields owns native controls, while the collector fixes all scalar flags and four
 * audience masks once after current admission without client business parsing. The shared creation
 * owner preserves unknown-result protection and confirmed destination recovery; no registration,
 * attendance or saved linked-resource state is created by reading or copying form values.
 */



import {uuidKey} from '../../../common/lib/uuid';
import type {
    EventCreateInputContract,
    EventCreatedContract,
    PageEntryOutcomeContract,
    PermissionDefaultsContract,
} from '../../../types/shared/ApiSchemas';
import type {EventCreation as Creation} from '../../../types/browser/FrontendComponentTypes';

import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {EntityMetadataValues} from '../../../types/browser/FrontendEntityTypes';
import {computed, reactive, ref, watch} from 'vue';
import {useRoute, RouterLink} from 'vue-router';
import {useFrontend} from '../../app/context';
import {eventKeys} from '../../app/queries/queryKeys';
import {useCreationCommand} from '../../composables/entity/creation';
import {usePageEntry} from '../../composables/navigation/pageEntry';
import {usePageTitle} from '../../composables/navigation/pageTitle';
import {useReadRetryAt} from '../../composables/commands/feedback';
import {useEventApi} from './api';
import EventFields from './settings/EventFields.vue';
import CreationPermissions from '../../components/permissions/CreationPermissions.vue';
import ActionButton from '../../components/feedback/ActionButton.vue';
import LoadingSkeleton from '../../components/feedback/LoadingSkeleton.vue';
import PageMessage from '../../components/feedback/PageMessage.vue';
import CommandFeedback from '../../components/feedback/CommandFeedback.vue';
import CreationAdmissionNotices from '../../components/feedback/CreationAdmissionNotices.vue';
import FileField from '../../components/forms/FileField.vue';

const context = useFrontend();
const {messages} = context;
const api = useEventApi(context);
const route = useRoute();
const sourceId = computed(() => typeof route.params.eventId === 'string' ? uuidKey(route.params.eventId) : null);
const initial = context.initialDocumentFor(route.fullPath);
const fields = reactive<EntityMetadataValues>({});
const defaults = ref<PermissionDefaultsContract>({participant: 0, guest: 0, authenticated: 0, public: 0});
const baseline = ref<string | null>(null);
const image = ref<File | null>(null);
watch([sourceId, context.epoch], resetCreation, {flush: 'sync'});
const entry = usePageEntry<Creation>({
    key: computed(() => sourceId.value ? eventKeys.duplicate(context.session.value?.context, sourceId.value)
        : eventKeys.creation(context.session.value?.context)),
    initial: initialCreation(), read: readCreation,
});
const definitions = computed(() => entry.outcome.value?.kind === 'render' ? entry.data.value?.context : undefined);
const retryAt = useReadRetryAt(() => entry.error.value, entry.retryAvailable);
const submission = useCreationCommand<EventCreatedContract>({
    dirty: isDirty, eligible: () => !!definitions.value && baseline.value !== null,
    readEntry: readSubmissionEntry, navigateEntry: entry.navigate,

    /**
     * Map a confirmed Event creation result's ID to its ordinary detail destination.
     * The common confirmed-navigation owner retains actor/origin and handles delivery recovery.
     * This pure selector cannot create an Event, consume registration capability or infer a successful
     * command from copied source metadata or an optimistic form value.
     */
    destination: result => '/event/' + result.id,
    success: 'event.created', unknownMessage: 'event.leaveUnknown',
});
const {command, blocked, createAction, submissionAdmissionError, submissionAdmittedAt,
    submissionRetryAt, submissionRetryAction, retrySubmissionAdmission} = submission;
watch([entry.data, sourceId], receiveCreation, {immediate: true});
usePageTitle(() => messages.value.t('event.createDocumentTitle'), true);

/**
 * Adapt only the original eligible initial document's Event duplicate/create definitions into the entry envelope.
 * Prefer actual duplicate values/form context tagged with this source ID, otherwise use supplied
 * create context or an existing nonrender entry. Shared entry seeding rechecks document/actor/
 * locale eligibility; this adapter issues no read, upload or resource mutation.
 */
function initialCreation(): Creation | undefined {
    if (!initial) return;
    if (initial.eventDuplicate) return {entry: initial.pageEntry ?? {kind: 'render'},
        context: initial.eventDuplicate.formContext, values: initial.eventDuplicate.values, sourceId: sourceId.value};
    if (initial.eventCreateContext) return {entry: initial.pageEntry ?? {kind: 'render'}, context: initial.eventCreateContext};
    return initial.pageEntry ? {entry: initial.pageEntry, context: null} : undefined;
}

/**
 * Read standalone Event create admission or an authorized bounded duplicate source under the supplied scope/signal.
 * Tag duplicate adaptation with the captured source ID so a briefly retained old observer cannot
 * initialize a new source's draft. Return actual form context/values as render evidence only for
 * that read; no Event creation, header upload or registration capability is consumed here.
 */
async function readCreation(scope: FrontendRequestScope, signal: AbortSignal): Promise<Creation> {
    const source = sourceId.value;
    if (!source) return api.createEntry(scope, signal, route.fullPath);

    // Tag this local adaptation with its admitted source. On warm navigation the
    // previous observer can still render briefly, but cannot initialize a new draft.
    const duplicate = await api.duplicate(source, scope, signal);
    return {entry: {kind: 'render'}, context: duplicate.formContext, values: duplicate.values, sourceId: source};
}

/**
 * Initialize Event lexical fields and separate audience defaults once from a current admitted matching source.
 * Start native empty/false/UTC values, then copy supplied scalar seed and masks or actual context
 * defaults before recording the logical baseline. Later background/locale reads can update definitions
 * without replacing focused values/image or advancing this feature-owned draft behind the user.
 */
function receiveCreation(): void {
    if (baseline.value !== null || entry.outcome.value?.kind !== 'render' || !entry.data.value?.context) return;
    if ((entry.data.value.sourceId ?? null) !== sourceId.value) return;
    const seed = entry.data.value.values;
    Object.assign(fields, {title: '', description: '', startDate: '', endDate: '', location: '', maxParticipants: '',
        bindingDeadline: '', deadlineTz: 'UTC', requireDietaryInfo: false, allowDietComment: false,
        allowRegDateUpdatesAfterDeadline: false, allowRegCancelationAfterDeadline: false, allowRegDietUpdateAfterDeadline: false});
    if (seed) {

        // Keep masks separate from scalar fields; only the feature collector
        // adapts the admitted draft to its generated creation contract.
        const {defaultPermissions, ...values} = seed;
        Object.assign(fields, values);
        defaults.value = {...defaultPermissions};
    } else defaults.value = {...entry.data.value.context.defaults};
    baseline.value = snapshot();
}

/**
 * Serialize current Event scalar fields and all audience-default masks for logical dirty comparison.
 * Keep selected File identity separate in isDirty and preserve lexical spellings instead of
 * normalizing date/capacity input during observation. Serialization writes no API state and
 * does not infer whether the baseline's source remains admitted for submission.
 */
function snapshot(): string { return JSON.stringify({fields, defaults: defaults.value}); }

/**
 * Report an exact selected image or a changed logical snapshot after the form's initial baseline exists.
 * An uninitialized form alone is not a dirty draft. Use current lexical fields and all audience
 * masks so collapsed controls remain protected; this predicate neither validates server business
 * rules nor acknowledges an unknown creation or confirmed destination receipt.
 */
function isDirty(): boolean { return !!image.value || baseline.value !== null && snapshot() !== baseline.value; }

/**
 * Release old Event creation state after committed source-ID or actor-epoch replacement.
 * Reset shared submission presentation, baseline/image, every stale scalar field and all four
 * audience masks before a new admitted projection initializes them. Fragments, cancelled/failed
 * navigation and ordinary reads retain the draft; this reset itself creates no Event or permission grant.
 */
function resetCreation(): void {
    submission.reset();
    baseline.value = null;
    image.value = null;

    // Remove stale fields before the new admitted projection can initialize them.
    for (const field of Object.keys(fields)) delete fields[field];
    defaults.value = {participant: 0, guest: 0, authenticated: 0, public: 0};
}

/**
 * Read independent standalone Event creation admission for the supplied captured scope and return URL.
 * Return only its generated entry decision to shared submission preflight. Authorized duplicate
 * copying is insufficient create authority, and no field/image collection or registration
 * capability consumption occurs during this read.
 */
async function readSubmissionEntry(scope: FrontendRequestScope, returnTo: string): Promise<PageEntryOutcomeContract> {
    return (await api.createEntry(scope, undefined, returnTo)).entry;
}

/**
 * Invoke the shared deliberate creation workflow with Event's current collector.
 * The common owner rechecks current submission admission before collection and executes the
 * returned operation once, retaining unknown-result review and confirmed delivery recovery.
 * This event adapter adds no early snapshot, optimistic reset or automatic replay.
 */
async function create(): Promise<void> {
    await submission.submit(collectCreation);
}

/**
 * Capture all Event scalar fields as the existing lexical strings, explicit boolean flags and copied audience masks.
 * Default only according to the current creation contract and retain the exact selected image.
 * Return a scoped operation without dispatching yet; existing generated/server owners keep
 * business parsing of dates, local deadline/timezone and permissive capacity input authoritative.
 */
function collectCreation() {
    const input: EventCreateInputContract = {
        title: String(fields.title ?? ''), description: String(fields.description ?? ''),
        startDate: String(fields.startDate ?? ''), endDate: String(fields.endDate ?? ''),
        location: String(fields.location ?? ''), maxParticipants: String(fields.maxParticipants ?? ''),
        bindingDeadline: String(fields.bindingDeadline ?? ''), deadlineTz: String(fields.deadlineTz ?? 'UTC'),
        requireDietaryInfo: fields.requireDietaryInfo === true, allowDietComment: fields.allowDietComment === true,
        allowRegDateUpdatesAfterDeadline: fields.allowRegDateUpdatesAfterDeadline === true,
        allowRegCancelationAfterDeadline: fields.allowRegCancelationAfterDeadline === true,
        allowRegDietUpdateAfterDeadline: fields.allowRegDietUpdateAfterDeadline === true,
        defaultPermissions: {...defaults.value},
    };
    const selectedImage = image.value;

    /**
     * Create Event from the collector's fixed input/image under the command's captured request scope.
     * Return the real API result/failure without reading later mutable form values or chooser state.
     * The shared command decides confirmation/uncertainty and confirmed navigation; this closure
     * creates no registration or second command/draft authority owner.
     */
    return function createEvent(scope: FrontendRequestScope) { return api.createEvent(input, selectedImage, scope); };
}
</script>

<template>

    <!-- Creation and duplication retain feature-owned fields while sharing
         admitted command delivery and navigation with Packing creation. -->

    <section class="card bg-dark text-white mb-3">
        <h1 class="card-header text-center"><i class="bi bi-calendar2-plus me-2" aria-hidden="true"></i>{{ messages.t('event.create') }}</h1>
        <div class="card-body">
            <CommandFeedback :feedback="command.feedback" :part="command.uncertain.value ? 'uncertain' : 'error'"
                error-kind="danger" unknown-message="event.creationUnknown" />
            <PageMessage v-if="entry.outcome.value?.kind === 'denied'" kind="error"
                :message="messages.t('common.notAllowed')" :renewal="entry.outcome.value" />
            <CreationAdmissionNotices
                :read="{error: entry.error.value, lastUpdatedAt: entry.admittedAt.value, retryAt,
                    action: entry.retryAction, stale: !!definitions}"
                :submission="{error: submissionAdmissionError, lastUpdatedAt: submissionAdmittedAt,
                    retryAt: submissionRetryAt, action: submissionRetryAction}"
                @retry-read="entry.retry" @retry-submission="retrySubmissionAdmission" />
            <LoadingSkeleton v-if="!definitions && baseline === null && entry.outcome.value?.kind !== 'denied'"
                v-bind="route.meta.loadingSkeleton" />

            <!-- A denied read disables submission without replacing the mounted
                 fields or chooser. Retry admits authority; it never creates. -->
            <form v-if="baseline !== null" id="eventForm" @submit.prevent="create">
                <fieldset :disabled="blocked || !definitions">
                    <EventFields :values="fields" prefix="event-create" :disabled="blocked || !definitions"
                        :pending="createAction.pending.value" />

                    <!-- The selected File and chooser share the feature's draft lifetime. -->
                    <div class="row mb-3">
                        <FileField id="event-header-image" name="headerImg" class="col-12" :label="messages.t('event.headerImage')"
                            label-icon="bi-card-image" :selected-file="image" @choose="image = $event" />
                    </div>

                    <!-- Collapsed audience controls retain every audience's draft;
                         the command submits their masks independently of disclosure. -->
                    <div class="row mb-3">
                        <div class="col-md-12">
                            <CreationPermissions :key="sourceId ?? 'create'" v-model="defaults" :permissions="definitions?.permissions ?? []"
                                :presets="definitions?.presets ?? []" prefix="event-create-permissions"
                                :disabled="blocked || !definitions" />
                        </div>
                    </div>

                    <div class="frontend-action-row justify-content-end">
                        <RouterLink class="btn btn-outline-secondary" to="/"><i class="bi bi-x-circle me-1" aria-hidden="true"></i>{{ messages.t('common.cancel') }}</RouterLink>
                        <ActionButton type="submit" variant="success" :state="createAction"><i class="bi bi-check-lg me-1" aria-hidden="true"></i>{{ messages.t('event.create') }}</ActionButton>
                    </div>
                </fieldset>
            </form>
        </div>
    </section>
</template>
