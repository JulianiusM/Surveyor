<script setup lang="ts">

/**
 * Owns the reusable sparse metadata editor mounted inside feature settings and field adapters.
 * The feature supplies its admitted read/save operations, query/resource identity, field policy and rendered
 * controls; MetadataDraft retains baseline values, genuine local edits, remote review choices and comparison
 * evidence. Certified reads can renew authority after confirmation, while cached idle results, cancelled
 * fetches and accepted write values cannot mint new grants/tokens. The shared command owner distinguishes
 * rejection, uncertainty and saved-but-read-failed outcomes, with explicit recovery/review before reapply.
 * The enclosing dialog owns whole-dialog departure consent; native form validation reveals collapsed invalid
 * controls before one conditional save, preserving draft/focus lifetimes through reads and narrowed grants.
 */



import type {ProblemContract} from '../../../types/shared/ApiSchemas';
import type {FrontendEditorEmits} from '../../../types/browser/FrontendComponentTypes';

import type {EntityMetadataEditorProps, EntityMetadataSnapshot, EntityMetadataValues} from '../../../types/browser/FrontendEntityTypes';

import type {FrontendRead, FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import {computed, onBeforeUnmount, ref, watch} from 'vue';
import {useQuery} from '@tanstack/vue-query';
import {useActionState, useFrontend, refreshInterval} from '../../app/context';
import {isReadDenial} from '../../app/transport/transport';
import {MetadataDraft} from '../../composables/entity/metadataDraft';
import {useReadRetry, useReadRetryAt} from '../../composables/commands/feedback';
import {useCommand} from '../../composables/commands/command';
import {observeQueryReads, refetchFreshQuery, useQueryAdmission} from '../../app/queries/queryCache';
import ActionButton from '../feedback/ActionButton.vue';
import SettingsFooterActions from './SettingsFooterActions.vue';
import StatusNotice from '../feedback/StatusNotice.vue';
import CommandFeedback from '../feedback/CommandFeedback.vue';
import LoadingSkeleton from '../feedback/LoadingSkeleton.vue';

// Mutation admission and pending interaction are distinct. An uncertain parent
// blocks another write while its retained editor must still offer read/review.
const props = withDefaults(defineProps<EntityMetadataEditorProps>(), {active: true});
const emit = defineEmits<FrontendEditorEmits>();
const context = useFrontend();
const {messages} = context;
const draft = ref<MetadataDraft<EntityMetadataValues, EntityMetadataSnapshot> | null>(null);
const form = ref<HTMLFormElement | null>(null);

let active = true;
onBeforeUnmount(retireEditor);

/**
 * Mark this metadata presentation inactive when unmounted without classifying an admitted PATCH as failed.
 * No arguments or cancellation of the command's status lease occur here; its shared owner still settles
 * confirmation/uncertainty and retained recovery. Later result/read callbacks must fence this flag before
 * publishing controls or recreating private editor reads.
 */
function retireEditor(): void {
    active = false;
}

// Settings owns ordinary draft consent for its whole dialog. The shared command
// owner retains only admitted write/recovery status after these controls retire.
// Metadata always needs explicit review of a lost response, including unchanged reads.
const command = useCommand(readMetadata, true, {
    dirty: noIndependentDraft,
    unknownMessage: 'draft.leaveUnknown',
    problemKey: metadataProblem,
});
const {pending, recovering: refreshing, uncertain: unknown, setInformation, clearRecoveredError} = command;

/**
 * Report false for this child command's separate draft guard because the enclosing settings dialog owns consent.
 * The actual MetadataDraft remains dirty/readable and its state is exposed to that parent; this predicate
 * does not clear values or authorize departure by itself. Unknown-command status still belongs to the
 * shared command lifecycle, avoiding duplicate navigation prompts from parent and child owners.
 */
function noIndependentDraft(): boolean { return false; }

/**
 * Map a validated PRECONDITION_FAILED Problem to this editor's conflict wording.
 * Other codes return undefined so the shared command presenter retains its safe fallback, including
 * future validated errors. This selects a diagnostic key only; it does not reconcile remote values,
 * acknowledge uncertainty, renew a comparison token or retry the rejected conditional save.
 */
function metadataProblem(problem: ProblemContract) {
    if (problem.code === 'PRECONDITION_FAILED') return 'draft.conflict' as const;
}

// A confirmed relink can require discarding a previously acknowledged properties
// draft. Retain that decision through a failed read; authority still comes from a read.
let discardAfterSettings = false;
const jitter = context.browser ? Math.round(Math.random() * 3000) : 0;
const key = computed(() => props.queryKey);
const readAdmission = useQueryAdmission(context, key,
    computed(() => props.active !== false && context.hydrated.value && context.visible.value));
const metadata = useQuery({
    queryKey: key,
    ...readAdmission,
    queryFn: ({signal, queryKey}) =>
        props.read(
            props.resourceId,
            context.capture(),
            signal,
            context.queryClient.getQueryData<FrontendRead<EntityMetadataSnapshot>>(queryKey),
        ),
    refetchInterval: (query) =>
        props.active !== false && context.mayRead() && context.visible.value
            ? refreshInterval(query.state.error, query.state.fetchFailureCount, jitter)
            : false,
    refetchIntervalInBackground: false,
});
const retryAvailable = useReadRetry(() => metadata.error.value);
const retryAt = useReadRetryAt(() => metadata.error.value, retryAvailable);
watch(
    () => [metadata.data.value, metadata.dataUpdatedAt.value, metadata.isFetching.value, metadata.error.value] as const,
    ([result, _updatedAt, fetching, failure]) => {

        // Initial readable data may already be cached. Later confirmed authority
        // is adopted by an actual read success, rather than observer idle alone.
        if (!result?.etag || fetching || failure) return;
        if (!draft.value) draft.value = new MetadataDraft<EntityMetadataValues, EntityMetadataSnapshot>(result.data, result.etag, props.fieldPolicy);

        // Reads may start before PATCH commits and finish afterward. During a command
        // they may narrow visible grants, but cannot advance its value/token baseline.
        // The command's own post-confirmation read adopts authority explicitly below.
        else if (pending.value || refreshing.value) return;

        // Idle can follow cancellation with retained data. Only an actual read
        // success below, or the explicit fresh-read continuation, grants authority.
        else if (discardAfterSettings || draft.value.awaitingAuthority) return;

        // A background read updates the cache, but cannot decide what happened to a lost
        // command response. Keep that editor's baseline until its explicit recovery read.
        else if (!unknown.value) draft.value.receive(result.data, result.etag);
    },
    {immediate: true},
);
const stopMetadataReads = observeQueryReads<FrontendRead<EntityMetadataSnapshot>>(context.queryClient, () => key.value, receiveMetadataRead);
onBeforeUnmount(stopMetadataReads);

/**
 * Reconcile a certified completed metadata read while this editor remains active and its ETag is usable.
 * Clear only matching recovered load feedback; pending/recovering commands retain their causal adoption
 * path. A retained discard decision or confirmed draft can accept this actual fresh authority, and an
 * explicitly discarded draft then acknowledges its old command. Cache aliases/cancellation never call
 * this path, and ordinary dirty drafts keep their separate conflict/review handling.
 */
function receiveMetadataRead(result: FrontendRead<EntityMetadataSnapshot>): void {
    if (!active || !result.etag) return;
    clearRecoveredError('state.loadFailed');
    if (pending.value || refreshing.value || !draft.value) return;
    if (discardAfterSettings || draft.value.awaitingAuthority) {
        const discarded = discardAfterSettings;
        acceptReadAuthority(result);
        if (discarded) command.acknowledge();
    }
}
watch(metadata.error, (failure) => {

    // Only validated denial establishes lost access. An unusable response retains
    // this editor's values and baseline while the ordinary read warning recovers.
    if (isReadDenial(failure)) emit('accessLost');
});

// The draft can outlive a withdrawn or canceled projection. Only current data supplies fields on regrant.
const currentMetadata = computed(() => metadata.data.value?.data);
const fields = computed(() => currentMetadata.value?.editableFields ?? []);
const lostAuthority = computed(() => isReadDenial(metadata.error.value));
const fieldAccessChanged = computed(
    () => !!currentMetadata.value && !!draft.value?.baseline.editableFields.some((field) => !fields.value.includes(field)),
);
const canReview = computed(
    () => draft.value?.remote && draft.value.conflicts.every((field) => draft.value?.choices[field]),
);

// Selecting field choices is not acknowledgement. Only Review advances the draft's
// baseline/token; prevent another stale write until that deliberate step completes.
const requiresReview = computed(() => !!draft.value?.remote);
const dirty = computed(() => !!draft.value?.dirty);
const awaitingAuthority = computed(() => !!draft.value?.awaitingAuthority);
const refreshAction = useActionState({eligible: mayRefreshMetadata, pending: () => refreshing.value,
    blocked: () => !!props.busy || pending.value});

/**
 * Report whether this active metadata editor may start its recovery read under current read admission.
 * Require the feature's active flag, context read admission and current retry availability; action pending/
 * busy guards are composed separately. Reading the predicate starts no request and does not restore
 * a field grant from a retained baseline or renew an uncertain command's token.
 */
function mayRefreshMetadata(): boolean { return active && props.active !== false && context.mayRead() && retryAvailable.value; }

/**
 * Fence a result to this active resource and captured actor scope while no validated full read denial exists.
 * A current read may still offer review after partial field revocation, so this predicate deliberately
 * does not require unchanged editable fields. It permits local reconciliation presentation only and
 * never turns an obsolete response, retired component or denied read into current editor authority.
 */
function mayPresentResult(scope: FrontendRequestScope, resource: string): boolean {
    return active && resource === props.resourceId && context.isCurrent(scope)
        && !lostAuthority.value;
}

/**
 * Decide whether the held save result may publish its usual successful editor controls for scope/resource.
 * Require mayPresentResult plus no fields revoked since the submitted draft baseline, preventing an old
 * PATCH response from restoring newer-removed controls. The write can remain confirmed independently
 * of this presentation decision and still requires a fresh read for actual token/grant renewal.
 */
function mayPublishSavedResult(scope: FrontendRequestScope, resource: string): boolean {
    return !!currentMetadata.value && mayPresentResult(scope, resource) && !fieldAccessChanged.value;
}

/**
 * Answer the enclosing dialog's explicit request to discard this metadata draft for another operation.
 * Pending/recovering work refuses immediately; uncertainty asks the existing unknown-outcome confirmation,
 * otherwise a dirty draft asks the discard confirmation and a pristine draft permits departure. This
 * method returns consent only and does not itself clear values, run another save or acknowledge a lost response.
 */
function mayLeave(): boolean {
    if (pending.value || refreshing.value) return false;
    if (unknown.value) return window.confirm(messages.value.t('draft.leaveUnknown'));
    return !dirty.value || window.confirm(messages.value.t('draft.discard'));
}

// EntitySettingsDialog owns navigation and identity decisions for the complete dialog and
// reads the exposed draft state once; separate child guards would prompt twice.

/**
 * Explicitly recover current metadata for review when the live refresh action admits it.
 * Optionally retain discard intent across failed reads, run shared command recovery without replaying
 * PATCH and keep read failure on the query/draft rather than producing a duplicate command warning.
 * A successful explicit discard can acknowledge only after fresh authority has actually consumed that
 * decision; uncertainty otherwise remains reviewable even when current values match the old snapshot.
 */
async function refresh(discard = false): Promise<void> {
    if (!refreshAction.isAvailable()) return;
    discardAfterSettings ||= discard;
    let current = false;
    try {

        // The query owns this resource's failed-read warning. Retain the shared
        // recovery lifetime without creating a second identical command message.
        current = await command.recover(undefined, false);
    } catch {

        // A failed read keeps metadata.error and the draft/unknown baseline intact.
        // Settings' refreshAfterSettings still propagates failure to its own command.
    }
    if (current && discard && !discardAfterSettings) command.acknowledge();
}

/**
 * Replace the draft baseline/values with the supplied actual read's data and usable ETag.
 * Clear the retained discard marker and only the savedRefreshFailed notice associated with that confirmed
 * write's read recovery. A missing draft/ETag is a no-op; callers must already establish read freshness
 * and current scope because a command acknowledgement alone is never eligible authority for this helper.
 */
function acceptReadAuthority(result: FrontendRead<EntityMetadataSnapshot>): void {
    if (!draft.value || !result.etag) return;
    draft.value.accept(result.data, result.etag);
    discardAfterSettings = false;
    if (command.notice.value === 'state.savedRefreshFailed') command.notice.value = null;
}

/**
 * Run the command's causal fresh metadata read only while the editor remains active and not fully denied.
 * Capture actor/resource, cancel/replace an older observer fetch through the shared fresh-query owner and
 * accept delivery only while current. Confirmed/discarded drafts adopt fresh authority; uncertain saves
 * offer explicit review even for unchanged evidence, while ordinary drafts receive normal reconciliation.
 * The method does not decide whether a lost PATCH succeeded, and read failures propagate to its caller.
 */
async function readMetadata(): Promise<void> {
    if (!active || lostAuthority.value) return;
    const scope = context.capture();
    const resource = props.resourceId;
    const result = await refetchFreshQuery<FrontendRead<EntityMetadataSnapshot>>(context.queryClient, key.value, refetchMetadata, mayRead);
    if (!mayPresentResult(scope, resource) || !result.etag || !draft.value) return;
    clearRecoveredError('state.loadFailed');
    if (discardAfterSettings || draft.value.awaitingAuthority) {

        // Confirmed relinks honor the dialog's discard decision. Confirmed metadata
        // supplies clean values only; this later read supplies current grants/token.
        acceptReadAuthority(result);
    } else if (unknown.value) {

        // A read cannot prove whether a lost PATCH succeeded. Even unchanged authority
        // needs deliberate review before releasing uncertainty or permitting reapply.
        draft.value.offerReview(result.data, result.etag);
    } else {
        draft.value.receive(result.data, result.etag);
    }

    /**
     * Fence the enclosing fresh metadata operation to its captured actor/resource and active editor.
     * The fresh-query owner reevaluates context.mayRead before explicit dispatch/delivery so observer refetch
     * cannot bypass retirement or create a private cache under a changed actor. This predicate selects no
     * field, does not publish the result and grants no save beyond the actual metadata projection.
     */
    function mayRead(): boolean {
        return active && resource === props.resourceId && context.mayRead(scope);
    }
}

/**
 * Perform the private metadata observer refetch with throwOnError for the shared fresh-read owner.
 * Return its Promise without treating retained observer data as proof that a new GET completed; callers
 * certify freshness and apply actor/resource fences. Rejection remains a read-recovery outcome rather
 * than being swallowed or changing the confirmation of a metadata/settings command.
 */
function refetchMetadata(): Promise<unknown> {
    return metadata.refetch({throwOnError: true});
}

/**
 * Catch this metadata editor up while the parent settings command retains its related-read pending lifetime.
 * Preserve optional discard intent, run shared recovery and acknowledge an explicit discard only after
 * its fresh authority has been adopted; an inactive editor starts nothing. Unlike the local refresh
 * click's query warning path, read failure propagates so a confirmed settings save is reported as saved
 * but incompletely refreshed rather than as a fully updated editor.
 */
async function refreshAfterSettings(discard = false): Promise<void> {
    if (!active) return;
    discardAfterSettings ||= discard;
    const current = await command.recover(undefined, false);
    if (current && discard && !discardAfterSettings) command.acknowledge();
}

/**
 * Apply the user's explicit remote review choices only while neither parent nor child work is pending or denied.
 * MetadataDraft.review requires choices for all actual conflicts, then advances baseline/token while
 * retaining the selected still-editable local changes. A successful review acknowledges uncertainty;
 * it sends no PATCH and keeps saving the resulting sparse draft as a separate deliberate action.
 */
function review(): void {
    if (!currentMetadata.value || props.busy || pending.value || refreshing.value || lostAuthority.value) return;
    if (draft.value?.review()) {
        command.acknowledge();
    }
}

/**
 * Format one original/local/current scalar for the metadata review without changing its draft or wire value.
 * Null, undefined and empty string use the visible placeholder; false and zero remain meaningful, with
 * booleans localized and other values stringified. The feature's own normalization policy remains
 * separate, so presentation cannot turn a disabled setting into absence or rewrite submitted data.
 */
function comparisonValue(value: EntityMetadataValues[string]): string {

    // Keep empty presentation separate from feature-owned normalization: the
    // review must still distinguish a disabled setting from an absent value.
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'boolean') return messages.value.t(value ? 'common.yes' : 'common.no');
    return String(value);
}

/**
 * Validate and submit one sparse conditional metadata draft after current field/command/review fences pass.
 * Reveal/report native invalid controls first and explain a pristine no-op without opening a write lease.
 * Capture resource, draft, optional feature-coordinated patch and reviewed token before the shared command;
 * confirmation can retain accepted values but emits saved/close only when current presentation still
 * permits it. Unknown delivery keeps explicit recovery/review and cannot automatically replay the PATCH.
 */
async function save(): Promise<void> {
    if (
        !draft.value ||
        !currentMetadata.value ||
        pending.value ||
        refreshing.value ||
        props.busy ||
        props.disabled ||
        lostAuthority.value ||
        fieldAccessChanged.value ||
        requiresReview.value ||
        awaitingAuthority.value ||
        unknown.value
    )
        return;
    if (!form.value || !reportPropertyValidity(form.value)) return;

    // Save remains available for a pristine form and explains the no-op.
    // This receipt never opens a command lease or submits an empty PATCH.
    if (!draft.value.dirty) {
        setInformation('metadata.noChanges');
        return;
    }
    const resource = props.resourceId;
    const submittedDraft = draft.value;

    // A feature may coordinate related submitted fields, such as a local wall
    // deadline and its changed zone. Sparse draft comparison remains shared.
    const patch = props.preparePatch?.(submittedDraft.patch, submittedDraft.values) ?? submittedDraft.patch;
    const token = submittedDraft.etag;
    let publishConfirmation = false;

    /**
     * Dispatch the enclosing captured sparse patch/token for its resource under the command's actor scope.
     * After the feature save returns a validated result, determine whether newer field grants still permit
     * successful publication and confirm values on the submitted draft only while current. Return the
     * read/result evidence to the command owner without writing old grants or tokens into the query cache;
     * causal follow-up reads independently renew authority even when confirmation itself succeeded.
     */
    async function saveSubmittedMetadata(scope: FrontendRequestScope): Promise<FrontendRead<EntityMetadataSnapshot>> {
        const result = await props.save(resource, patch, token, scope);
        publishConfirmation = mayPublishSavedResult(scope, resource);
        if (mayPresentResult(scope, resource)) submittedDraft.confirm(result.data);
        return result;
    }

    const result = await command.run(saveSubmittedMetadata, true, true,
        {success: 'metadata.updated'});
    if (result && publishConfirmation && active && resource === props.resourceId && !lostAuthority.value) {

        // Related settings refresh owns its own failure; the metadata write stays
        // confirmed and its accepted values remain visible if either read fails.
        emit('saved');
        emit('close');
    }
}

/**
 * Reveal the first invalid native candidate control's collapsed details ancestors before reporting form validity.
 * Inspect input/textarea/select controls with willValidate so an invalid outer fieldset cannot hide the
 * actual focus target, then delegate to the browser's reportValidity result. The form's novalidate lets
 * this ordered reveal happen before focus; constraints still run before pristine feedback or any save,
 * and no field value is normalized or submitted by this helper.
 */
function reportPropertyValidity(target: HTMLFormElement): boolean {

    // The frontend's disabled-state fieldset can itself match :invalid because of
    // its descendants. Inspect actual candidate controls so the collapsed field,
    // rather than that outer container, determines which ancestors must open.
    const controls = target.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
        'input, textarea, select');
    for (const control of controls) {
        if (!control.willValidate || control.validity.valid) continue;

        let parent = control.parentElement;
        while (parent && parent !== target) {
            if (parent instanceof HTMLDetailsElement) parent.open = true;
            parent = parent.parentElement;
        }
        break;
    }
    return target.reportValidity();
}
defineExpose({mayLeave, pending, refreshing, unknown, dirty, awaitingAuthority, retryAvailable, refresh, refreshAfterSettings});
</script>

<template>
    <CommandFeedback v-if="!draft" :feedback="command.feedback" :part="command.uncertain.value ? 'all' : 'error'" />

    <!-- One recovery action covers uncertainty, confirmed values awaiting authority
         and failed reads. Keep its node while an unknown command's read fails so
         the focused control is retained rather than replaced by another Refresh. -->
    <div v-if="draft || ((unknown || awaitingAuthority || metadata.error.value) && !lostAuthority)" class="d-flex align-items-center justify-content-between gap-2 mb-3">
        <h3 class="fs-5 mb-0">{{ messages.t('packing.properties') }}</h3>
        <ActionButton v-if="(unknown || awaitingAuthority || metadata.error.value) && !lostAuthority"
            :variant="unknown || awaitingAuthority ? 'outline-warning' : 'outline-secondary'" :state="refreshAction"
            @click="refresh()">
            {{ messages.t('common.refresh') }}
        </ActionButton>
    </div>
    <StatusNotice v-if="lostAuthority || fieldAccessChanged" kind="warning">{{
        messages.t('state.forbidden')
    }}</StatusNotice>

    <!-- A recoverable read failure also belongs to a retained draft. Show its
         warning/retry without replacing fields or treating the failure as denial. -->
    <StatusNotice v-if="metadata.error.value && !lostAuthority" kind="warning"
        :last-updated-at="metadata.data.value ? metadata.dataUpdatedAt.value : undefined"
        :retry-at="retryAt" :read-error="metadata.error.value">
        <p class="mb-2">{{ messages.t(metadata.data.value ? 'state.stale' : 'state.loadFailed') }}</p>
    </StatusNotice>

    <!-- A placeholder belongs to the first read only. Locale/background reads
         retain the same form, focused input and original edit baseline. -->
    <LoadingSkeleton v-if="!draft && metadata.isPending.value" variant="form" :rows="2" />
    <section v-if="draft" data-entity-section="properties">

        <!-- Metadata owns its baseline and focused draft while the settings dialog switches
                 panels. Other commands never discard or implicitly submit these fields. -->

        <!-- Shared transient notifications retain the command receipt; durable
             recovery stays available beside this independently owned draft. -->
        <div aria-live="polite">
            <CommandFeedback :feedback="command.feedback" :disabled="busy || pending || refreshing" />
        </div>
        <form ref="form" :id="formId" novalidate @submit.prevent="save">
            <fieldset :disabled="disabled || busy || pending || refreshing || unknown || awaitingAuthority || lostAuthority"
                :aria-busy="pending || refreshing || metadata.isFetching.value">

                <!-- Enter belongs to this save, while reads and sibling settings
                     retain their independent broader fieldset blocking policy. -->
                <slot :values="draft.values" :fields="fields" :pending="pending" />
            </fieldset>
            <section v-if="draft.remote && currentMetadata && !lostAuthority" class="border border-warning rounded p-3 mb-3">

                <!-- A lost response requires review even when authority is unchanged. Describe
                     that uncertainty without claiming another client changed the list. -->
                <h3 class="h6">{{ messages.t(unknown ? 'draft.review' : 'draft.changed') }}</h3>
                <p>{{ messages.t(unknown ? 'draft.unknownReview' : 'draft.conflict') }}</p>
                <div v-for="field in draft.remote.data.editableFields" :key="field" class="mb-3">
                    <h4 class="h6">
                        {{ fieldLabel(field) }}
                    </h4>
                    <div class="frontend-conflict-values">
                        <dl>
                            <dt>{{ messages.t('draft.original') }}</dt>
                            <dd>{{ comparisonValue(draft.baseline.values[field]) }}</dd>
                        </dl>
                        <dl>
                            <dt>{{ messages.t('draft.mine') }}</dt>
                            <dd>{{ comparisonValue(draft.values[field]) }}</dd>
                        </dl>
                        <dl>
                            <dt>{{ messages.t('draft.current') }}</dt>
                            <dd>{{ comparisonValue(draft.remote.data.values[field]) }}</dd>
                        </dl>
                    </div>
                    <fieldset
                        v-if="draft.conflicts.includes(field)"
                        :disabled="busy || pending || refreshing"
                        class="d-flex flex-wrap gap-3"
                    >
                        <legend class="visually-hidden">{{ messages.t('draft.review') }}</legend>
                        <label
                            ><input
                                v-model="draft.choices[field]"
                                type="radio"
                                :name="`resolve-${field}`"
                                value="mine"
                            />
                            {{ messages.t('draft.useMine') }}</label
                        >
                        <label
                            ><input
                                v-model="draft.choices[field]"
                                type="radio"
                                :name="`resolve-${field}`"
                                value="current"
                            />
                            {{ messages.t('draft.useCurrent') }}</label
                        >
                    </fieldset>
                </div>
                <ActionButton variant="outline-warning" :disabled="!canReview || busy || pending || refreshing" @click="review">
                    {{ messages.t('draft.review') }}
                </ActionButton>
            </section>
            <SettingsFooterActions :target="footerTarget" :locked="busy" class="justify-content-end">
                <ActionButton
                    type="submit"
                    :form="formId"
                    :pending="pending"
                    :disabled="!currentMetadata || disabled || busy || refreshing || unknown || awaitingAuthority || lostAuthority || fieldAccessChanged || requiresReview"
                >
                    {{ messages.t('packing.saveProperties') }}
                </ActionButton>
            </SettingsFooterActions>
        </form>
    </section>
</template>
