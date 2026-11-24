<script setup lang="ts" generic="TCopy extends FrontendListCreationCopy">

/**
 * Owns the shared creation/Duplicate form lifecycle for list-like roots while features retain collection-specific controls.
 * The injected source supplies real entry/copy reads, Event discovery, query keys, initial admitted data and
 * prepare/initialize/reset/draft hooks; slots render distinct Packing items, Drivers controls or Activity
 * root/slot inputs. One local root draft owns title, nullable description, selected Event, initial policy settings
 * and File, with a combined root/collection dirty baseline. Read definitions can renew independently without
 * replacing entered values, and source denial after an admitted copy does not erase that independent draft.
 * The shared creation command rechecks account admission, captures one prepared operation and retains honest
 * uncertain/confirmed navigation outcomes instead of replaying a possibly completed resource creation.
 */

import {uuidKey} from '../../../common/lib/uuid';
import type {
    EntityCreationResultContract,
    EventPickerOptionContract,
    NormalizedPermissionCreationContextContract,
    NormalizedPermissionCreationEntryContract,
    NormalizedPermissionCreationSettingsContract,
    PageEntryOutcomeContract,
} from '../../../types/shared/ApiSchemas';
import type {EntityListCreationProps} from '../../../types/browser/FrontendEntityTypes';

import type {FrontendPlainMessageKey, FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {FrontendListCreationCopy} from '../../../types/browser/FrontendListTypes';
import {computed, ref, watch} from 'vue';
import {useRoute} from 'vue-router';
import {useQuery} from '@tanstack/vue-query';
import {useActionState, useFrontend} from '../../app/context';
import {isReadDenial} from '../../app/transport/transport';
import {isPlainMessageKey} from '../../../common/localization/translator';
import {usePermissionCreation} from '../../composables/entity/permissionCreation';
import {useReadRetry, useReadRetryAt} from '../../composables/commands/feedback';
import {usePageEntry} from '../../composables/navigation/pageEntry';
import {useQueryAdmission} from '../../app/queries/queryCache';
import {usePageTitle} from '../../composables/navigation/pageTitle';
import ActionButton from '../feedback/ActionButton.vue';
import CommandFeedback from '../feedback/CommandFeedback.vue';
import PageMessage from '../feedback/PageMessage.vue';
import LoadingSkeleton from '../feedback/LoadingSkeleton.vue';
import EventPicker from '../forms/EventPicker.vue';
import PermissionCreationEditor from './PermissionCreationEditor.vue';
import CreationAdmissionNotices from '../feedback/CreationAdmissionNotices.vue';
import FormField from '../forms/FormField.vue';
import FileField from '../forms/FileField.vue';

// One matching root form owns admission, root drafts and confirmed destination.
// Feature collections are supplied through explicit slots and collector callbacks.
const props = defineProps<EntityListCreationProps<TCopy>>();
const context = useFrontend();
const {messages} = context;
const route = useRoute();
const sourceId = computed(() =>
    typeof route.params[props.resourceParam ?? 'listId'] === 'string'
        ? uuidKey(String(route.params[props.resourceParam ?? 'listId'])) : null,
);
const initialEventId = computed(() => typeof route.query.eventId === 'string' ? uuidKey(route.query.eventId) : undefined);
const bootstrapError = computed(() => isInitialForm() ? props.source.initialError : undefined);

/**
 * Report whether this route still matches the context's admitted initial document and bootstrap locale.
 * Use initialDocumentFor rather than assuming any warm SPA component can reuse server seed data; a
 * locale change requires its own current read. This predicate stores no authority and emits no request,
 * leaving actor/document matching to the shared context and route admission owner.
 */
function isInitialForm(): boolean {
    return context.initialDocumentFor(route.fullPath) !== undefined
        && context.bootstrap.session.locale === context.locale.value;
}

/**
 * Build the initial ordinary creation envelope only from matching-document source context with no duplicate source ID.
 * Use the admitted bootstrap page entry or existing render fallback and preserve optional selected Event
 * as null when absent. Missing/nonmatching context yields undefined so normal entry reads remain in
 * charge; copied values never become a substitute for this separate creation-page admission.
 */
function initialCreationEntry(): NormalizedPermissionCreationEntryContract | undefined {
    if (!isInitialForm() || !props.source.initialContext || sourceId.value) return;
    return {entry: context.bootstrap.pageEntry ?? {kind: 'render'}, context: props.source.initialContext,
        selectedEvent: props.source.initialSelectedEvent ?? null};
}

/**
 * Return the feature's supplied initial copy projection only for its matching admitted document/locale.
 * Other SPA visits receive undefined and use the actual duplicate query instead of reusing a previous
 * resource's bootstrap content. This reads seed data only, without initializing collections, retaining
 * file bytes or granting account creation from source-copy visibility.
 */
function initialDuplicate(): TCopy | undefined {
    return isInitialForm() ? props.source.initialDuplicate : undefined;
}
const title = ref('');
const description = ref('');

// A contextual URL is resolved before becoming draft state. Subsequent picker reads
// can retire a label while retaining an actual user choice for explicit recovery.
const eventId = ref<string | null>(null);
const selectedEvent = ref<EventPickerOptionContract | null>(null);

// Warm creation/duplicate routes can retain the same form node. Its chooser must
// release old bytes when the committed route releases this feature-owned draft;
// the shared FileField observes this value without keeping another File copy.
const image = ref<File | null>(null);
const baseline = ref<string | null>(null);
const retainedContext = ref<NormalizedPermissionCreationContextContract | null>(null);

// Vue reuses this route component between creation/duplicate URLs. A confirmed navigation
// starts a new draft instead of retaining a previous list's copied values or uploaded file.
// Watch each identity value independently. Router replaces its query object on a
// fragment visit too; returning a fresh tuple would mistake that for a new draft.
watch([sourceId, initialEventId, context.epoch], resetCreationDraft);

/**
 * Start a new root/feature draft after a committed source ID, contextual Event ID or actor epoch change.
 * Reset submission recovery, retained definitions/baseline, text/policies/File/Event state and invoke the
 * feature's optional reset hook. Cancelled navigation does not commit those watched identities, and
 * fragment-only query-object replacement is not treated as another draft; no prior uncertain creation
 * may silently carry its values or become replayable in the next admitted form.
 */
function resetCreationDraft(): void {
    submission.reset();
    baseline.value = null;
    retainedContext.value = null;
    title.value = '';
    description.value = '';
    image.value = null;
    eventId.value = null;
    selectedEvent.value = null;
    props.source.reset?.();
}
const creation = usePageEntry({
    key: computed(() => props.source.creationKey(context.session.value?.context, initialEventId.value)),
    initial: initialCreationEntry(),

    // Duplicate GET supplies its own admitted form definitions. The separate
    // create-context endpoint retains the account-only create GET policy.
    enabled: computed(() => !sourceId.value && !bootstrapError.value),
    read: readCreationEntry,
});

/**
 * Read the injected feature's ordinary creation entry using captured scope, cancellation and exact current return URL.
 * Forward the optional contextual Event ID so the server owns destination/account/selection admission.
 * The enclosing shared page-entry owner validates and retains the outcome; this callback does not
 * create a resource, copy source fields or infer linkage permission from the URL context.
 */
function readCreationEntry(scope: FrontendRequestScope, signal: AbortSignal): Promise<NormalizedPermissionCreationEntryContract> {
    return props.source.createEntry(scope, signal, route.fullPath, initialEventId.value);
}

// A locale entry read must not unmount a focused creation draft. Retain only this
// actor/route's admitted form definitions; the committed-route watcher releases them.

/**
 * Retain current admitted creation definitions after a settled successful render entry with actual context.
 * Ignore pending/error results so a locale read cannot replace a focused draft with incomplete state.
 * Only definitions are retained for this actor/route until the committed reset/denial owner releases
 * them; entered title, collection values, File and the dirty baseline remain independent user draft state.
 */
function receiveCreationEntry(): void {
    const value = creation.data.value;
    if (creation.reading.value || creation.error.value) return;
    if (value?.entry.kind === 'render' && value.context)
        retainedContext.value = value.context;
}
watch([creation.data, creation.reading, creation.error], receiveCreationEntry, {immediate: true});

// A confirmed creation denial retires server-owned definitions, while entered
// values, the selected file and the dirty baseline remain this user's local draft.
watch([creation.error, creation.outcome], retireDeniedCreationContext, {flush: 'sync'});

/**
 * Release retained server definitions and selected Event display after a validated creation denial.
 * Keep entered values, selected draft ID, File and baseline so an initialized user's independent draft
 * can remain disabled/recoverable rather than being discarded. Ordinary unreadable failures do not
 * become denial, and this callback neither navigates nor retries a creation command.
 */
function retireDeniedCreationContext(): void {
    if (!isReadDenial(creation.error.value) && creation.outcome.value?.kind !== 'denied') return;
    retainedContext.value = null;
    selectedEvent.value = null;
}
const duplicateKey = computed(() => props.source.duplicateKey(context.session.value?.context, sourceId.value, initialEventId.value));
const duplicateAdmission = useQueryAdmission(context, duplicateKey,
    computed(() => context.hydrated.value && !!sourceId.value && !bootstrapError.value));
const duplicate = useQuery({
    queryKey: duplicateKey,
    initialData: initialDuplicate,
    ...duplicateAdmission,
    queryFn: ({signal}) => props.source.duplicate(sourceId.value!, context.capture(), signal, initialEventId.value),
});

/**
 * Choose the cold Duplicate route's plain full-page denial key only before a copy has initialized its own draft.
 * For the selected source, validated 404 uses feature notFound and 403 uses notAllowed; other failures
 * retain ordinary read recovery. Once baseline exists, later source denial cannot erase copied values
 * or relabel that admitted independent creation draft as an inaccessible uninitialized source page.
 */
function duplicateAdmissionKey(): FrontendPlainMessageKey | undefined {
    const failure = duplicate.error.value;
    if (!sourceId.value || baseline.value !== null || !isReadDenial(failure)) return;
    if (failure.status === 404) return props.notFound;
    if (failure.status === 403) return 'common.notAllowed';
}
const admissionMessage = computed(() => bootstrapError.value ?? duplicateAdmissionKey()
    ?? (creation.outcome.value?.kind === 'denied' ? creation.outcome.value.messageKey : undefined));
const admissionError = computed(() => {
    const key = admissionMessage.value;
    return key ? messages.value.t(isPlainMessageKey(key) ? key : 'common.error') : undefined;
});
usePageTitle(() => messages.value.t(admissionError.value ? 'common.errorDocumentTitle' : props.documentTitle ?? props.heading), true);
const formContext = computed(() => sourceId.value ? duplicate.data.value?.formContext
    : isReadDenial(creation.error.value) ? undefined : creation.data.value?.context ?? retainedContext.value);
const loadError = computed(() => sourceId.value ? duplicate.error.value : creation.error.value);
const retryAvailable = useReadRetry(() => loadError.value);
const retryAt = useReadRetryAt(() => loadError.value, retryAvailable);

// Only an admitted current source/read can supply freshness. A copied draft stays
// independent of a later source denial; its form values are never a read receipt.
const lastUpdatedAt = computed(() => {
    if (sourceId.value) return duplicate.data.value && !isReadDenial(duplicate.error.value)
        ? duplicate.dataUpdatedAt.value : undefined;
    return creation.admittedAt.value;
});
const initialLoading = computed(() => !formContext.value && !loadError.value
    && (sourceId.value ? duplicate.isPending.value : creation.pending.value));
const reading = computed(() => sourceId.value ? duplicate.isFetching.value : creation.reading.value);
const readAction = useActionState({eligible: mayRetryCreationRead,
    pending: () => reading.value});

/**
 * Select current read-retry eligibility for this ordinary creation or Duplicate route.
 * A duplicate uses context read admission and its load-error cooldown; ordinary creation delegates
 * to its shared entry retry action. The predicate starts no request and cannot establish submission
 * admission merely because source values or a local dirty baseline are still present.
 */
function mayRetryCreationRead(): boolean {
    return sourceId.value ? context.mayRead() && retryAvailable.value : creation.retryAction.isAvailable();
}

/**
 * Explicitly retry only the current route's admission/copy read while its live read action allows it.
 * Duplicate refetch uses cancelRefetch=false to share in-flight work; ordinary creation delegates
 * to page-entry retry, preserving terminal-error recovery and the server backoff. This never submits
 * the form, resets entered fields or replays an uncertain resource creation.
 */
async function retryRead(): Promise<void> {
    if (!readAction.isAvailable()) return;

    // Explicit recovery remains available when terminal errors disable observation.
    if (sourceId.value) await duplicate.refetch({cancelRefetch: false});
    else await creation.retry();
}

/**
 * Serialize the current root draft and optional feature collection draft for this form's dirty comparison.
 * Include title, description, selected Event ID, default masks and the feature's draft hook; File
 * presence is tracked separately by dirty rather than serialized. Return only a local comparison
 * string, without persisting state, deriving grants or copying server definitions into another owner.
 */
function snapshot(): string {
    return JSON.stringify({
        title: title.value,
        description: description.value,
        eventId: eventId.value,
        featureDraft: props.source.draft?.(),
    });
}
watch(
    [formContext, duplicate.data, baseline],
    initializeForm,
    {immediate: true},
);

/**
 * Initialize this independent root/collection draft once from an admitted create or source-copy projection.
 * Require actual form context and any requested copy, then seed text, selected Event and cloned default
 * masks before invoking the feature's collection initializer and capturing the combined baseline.
 * Later reads may renew definitions but cannot overwrite entered fields or repeat collection copying;
 * files remain a separate explicit local choice rather than source image bytes being duplicated.
 */
function initializeForm(): void {
    const create = formContext.value;
    const copy = duplicate.data.value;
    if (baseline.value !== null || !create || (sourceId.value && !copy)) return;
    title.value = copy?.title ?? '';
    description.value = copy?.description ?? '';
    selectedEvent.value = (copy ? copy.selectedEvent : creation.data.value?.selectedEvent) ?? null;
    eventId.value = selectedEvent.value?.id ?? null;

    // The feature initializes its independent collection before we capture one
    // root-plus-collection dirty baseline. Later reads never repeat this step.
    props.source.initialize?.(copy);
    baseline.value = snapshot();
}
const dirty = computed(() => image.value !== null || baseline.value !== null && snapshot() !== baseline.value);
const submission = usePermissionCreation<EntityCreationResultContract>({
    dirty: () => dirty.value,
    eligible: () => !!formContext.value,
    eventId: () => eventId.value,
    collect: collectCreation,
    readEntry: readSubmissionEntry,
    navigateEntry: creation.navigate,
    destination: props.source.destination,
    success: props.created, unknownMessage: props.leaveUnknown,
});
const {command, blocked, createAction, submissionAdmissionError, submissionAdmittedAt,
    submissionRetryAt, submissionRetryAction, retrySubmissionAdmission, draft: permissionDraft, identity} = submission;
watch([formContext, baseline], ([definitions]) => {
    if (definitions && baseline.value !== null) submission.receive(definitions);
}, {immediate: true});

/**
 * Recheck the account creation journey for the supplied exact return destination under captured actor scope.
 * Read only the injected createEntry's entry outcome, independently of the grant that admitted a source
 * copy; no selected Event query is forwarded by this submission-admission callback. The server owns
 * login/return policy while the shared creation command decides whether it may collect and submit now.
 */
async function readSubmissionEntry(scope: FrontendRequestScope, returnTo: string): Promise<PageEntryOutcomeContract> {
    return (await props.source.createEntry(scope, undefined, returnTo)).entry;
}

/**
 * Ask the shared creation command to revalidate admission and submit this form's prepared feature operation.
 * Delegate collection to collectCreation only at that lifecycle's admitted point, retaining its pending,
 * departure and uncertainty rules. Confirmed creation transfers destination delivery to the existing
 * navigation owner, so cancelled/failed route loading cannot make the non-idempotent creation available again.
 */
async function create(): Promise<void> {
    await submission.submit();
}

/**
 * Prepare one feature operation from the currently admitted root draft, selected File and feature collection.
 * Convert the root's empty description to the established nullable wire value and pass actual masks/
 * Event identity to source.prepare; collection validation remains with that feature hook. A returned
 * error becomes local command feedback with no operation; otherwise return its captured operation
 * for one submission, preserving input through rejection or uncertain delivery rather than replaying it.
 */
function collectCreation(permissions: NormalizedPermissionCreationSettingsContract) {
    const prepared = props.source.prepare({title: title.value, description: description.value || null,
        eventId: eventId.value, permissions}, image.value);
    if ('error' in prepared) {
        command.setError(prepared.error);
        return;
    }
    return prepared.operation;
}
</script>

<template>

    <!-- Standalone creation title/description controls have no HTML length caps. Keep
         their browser input behavior; the generated command contract and persistence
         retain their independent structural/storage bounds. Metadata editing has
         different limits and must not lend them to this creation form. -->

    <!-- Shared feedback presents rejected creation through the common notification
         scope. Admission denials retain their separate full Error/Home outcome. -->
    <CommandFeedback v-if="!admissionError" :feedback="command.feedback" part="error" error-kind="danger" />

    <!-- Use the shared error card/Home action for initial route denials. These
         denials mount no form, issue no resource queries and disclose no copy. -->
    <PageMessage v-if="admissionError" kind="error" :message="admissionError" :renewal="admissionMessage" />
    <section v-else class="card bg-dark text-white mb-3">
        <h1 class="card-header text-center">
            <i class="bi me-2" :class="icon" aria-hidden="true"></i>{{ messages.t(heading) }}
        </h1>
        <div class="card-body">
            <CommandFeedback :feedback="command.feedback" part="uncertain" :unknown-message="creationUnknown" />
            <CreationAdmissionNotices
                :read="{error: loadError, lastUpdatedAt, retryAt, action: readAction, stale: !!lastUpdatedAt, kind: 'danger'}"
                :submission="{error: submissionAdmissionError, lastUpdatedAt: submissionAdmittedAt,
                    retryAt: submissionRetryAt, action: submissionRetryAction}"
                @retry-read="retryRead" @retry-submission="retrySubmissionAdmission" />

            <!-- Both create and duplicate use one admitted initial projection. The
                 event picker loads independently; a refresh never replaces this draft. -->
            <LoadingSkeleton v-if="initialLoading" v-bind="route.meta.loadingSkeleton" />

            <!-- An initialized local draft keeps its controls/FileList on
                 confirmed denial. Retire server-owned definitions below and disable
                 submission until fresh admission; a cold denied visit has no form. -->
            <form v-if="baseline !== null" :aria-busy="reading" @submit.prevent="create">

                <!-- Additional draft controls opt in to the shared mount boundary.
                     Hydration restores their models without submitting or replaying actions. -->
                <fieldset :disabled="blocked || !formContext">

                    <!-- Features with dated roots supply their title/date row;
                         title still belongs to this shared creation draft owner. -->

                    <!-- Only Create's admission/write lifetime can own Enter focus;
                         unrelated admission recovery still uses the wider blocked policy. -->
                    <slot name="root-fields" :title="title" :update-title="(value: string) => title = value" :context="formContext"
                        :disabled="blocked || !formContext" :pending="createAction.pending.value">
                        <FormField id="create-title" v-model="title" class="mb-3" :name="null"
                            :label="messages.t('packing.title')" label-icon="bi-tag" label-class="" required
                            :pending="createAction.pending.value" />
                    </slot>
                    <div class="row mb-3">
                        <FormField id="create-description" v-model="description" class="col-md-12" :name="descriptionName ?? null"
                            :label="messages.t('packing.descriptionOptional')" label-icon="bi-pencil-square" label-class="" multiline
                            :pending="createAction.pending.value" />
                    </div>
                    <div class="row mb-3">
                        <FileField id="create-header" class="col-12" :label="messages.t(headerLabel)"
                            :name="headerName"
                            label-icon="bi-card-image" :selected-file="image" hydration-draft @choose="image = $event" />
                    </div>
                    <div class="row mb-3">
                        <div class="col-md-12">
                            <EventPicker v-if="formContext" v-model="eventId" :source="source.eventPicker" :current="selectedEvent" prefix="create" :disabled="blocked" />
                        </div>
                    </div>
                    <div class="row mb-3">
                        <div class="col-md-12">
                            <PermissionCreationEditor
                                v-if="permissionDraft && formContext"
                                :key="sourceId ?? 'create'"
                                :state="permissionDraft"
                                :identity="identity"
                                :connected="eventId !== null"
                                :blocked="blocked"
                            />
                        </div>
                    </div>
                    <slot :disabled="blocked || !formContext" :pending="createAction.pending.value" :context="formContext"></slot>
                    <div :class="fullWidthSubmit ? 'd-grid mt-4' : 'frontend-action-row justify-content-between'">
                        <slot name="before-submit" :disabled="blocked || !formContext"></slot>
                        <ActionButton type="submit" variant="success" :state="createAction"
                            ><i class="bi bi-check-lg me-1" aria-hidden="true"></i
                            >{{ messages.t(submitLabel ?? 'packing.createList') }}</ActionButton
                        >
                    </div>
                </fieldset>
            </form>
        </div>
    </section>
</template>
