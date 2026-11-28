<script setup lang="ts">

/**
 * Owns the common settings dialog's coordination of independent metadata, header, Event-link, access and lifecycle editors.
 * The feature injects actual operations, resource/query identities and deliberate field/wording exceptions; current
 * server settings decide available panels while each child retains its own genuine draft and reviewed comparison
 * evidence. Equal completed reads can renew admitted authority, but cached/cancelled results and local confirmations
 * cannot mint tokens. Shared command/departure/navigation owners coordinate all mounted drafts, uncertain results
 * and causal follow-up reads; hidden narrow-grant drafts remain mounted without keeping an old write/read grant.
 * This dialog submits explicit commands and emits saved/close/accessLost outcomes rather than inferring business
 * permission, replaying uncertain writes or replacing the server's association/file/lifecycle owners.
 */



import type {FrontendEditorEmits} from '../../../types/browser/FrontendComponentTypes';

import type {EntitySettingsAssociationReview, EntitySettingsDialogEventOriginalValue, EntityHeaderLabels, EntityLifecycleLabels,
    EntitySettingsDialogProps, EntitySettingsProjection, EntitySettingsPendingAction} from '../../../types/browser/FrontendEntityTypes';
import type {PermissionConsequencePresentation} from '../../../types/browser/FrontendPermissionTypes';

import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';

import {computed, nextTick, onBeforeUnmount, ref, watch} from 'vue';
import {useQuery} from '@tanstack/vue-query';
import {createEntityLifecycle, useEntityRemoval} from '../../composables/entity/entityLifecycle';
import {useActionState, useFrontend, refreshInterval} from '../../app/context';
import {ObsoleteRequestError} from '../../app/transport/errors';
import {isReadDenial} from '../../app/transport/transport';
import {useCommand} from '../../composables/commands/command';
import {useReadRetry, useReadRetryAt} from '../../composables/commands/feedback';
import {useConfirmedNavigation} from '../../composables/navigation/pageEntry';
import {observeQueryReads, refetchFreshQuery, retireQueryFamily, useQueryAdmission} from '../../app/queries/queryCache';
import ActionButton from '../feedback/ActionButton.vue';
import AppDialog from '../navigation/AppDialog.vue';
import StatusNotice from '../feedback/StatusNotice.vue';
import CommandFeedback from '../feedback/CommandFeedback.vue';
import LoadingSkeleton from '../feedback/LoadingSkeleton.vue';
import AppTabList from '../navigation/AppTabList.vue';
import EntityMetadataEditor from './EntityMetadataEditor.vue';
import EntityHeaderEditor from './EntityHeaderEditor.vue';
import EntityEventEditor from './EntityEventEditor.vue';
import EntityLifecycleActions from './EntityLifecycleActions.vue';
import SettingsFooterActions from './SettingsFooterActions.vue';
import PermissionAccessEditor from './PermissionAccessEditor.vue';
import PermissionAssociationReview from '../permissions/PermissionAssociationReview.vue';
import {usePreparedAccessSettings} from './usePreparedAccessSettings';
import {usePreparedAccessApi} from './preparedAccessApi';

// The detail's metadata capability schedules its independent read early. It never
// grants fields or commands; each metadata response supplies its own authority/token.
const props = withDefaults(defineProps<EntitySettingsDialogProps>(), {metadataAvailable: undefined});
const emit = defineEmits<FrontendEditorEmits>();
const context = useFrontend();
const api = props.operations;
const associationApi = usePreparedAccessApi(context);
const associationReview = ref<EntitySettingsAssociationReview>();
const associationRemedies = ref<InstanceType<typeof PermissionAssociationReview> | null>(null);
const associationResource = computed(() => props.associationResourceType ? {
    resourceType: props.associationResourceType, resourceId: props.resourceId,
} : undefined);
const associationPresentation: PermissionConsequencePresentation = {
    openUrl: resource => `/${resource.resourceType}/${encodeURIComponent(resource.resourceId)}`,
};
const {messages} = context;
const preparedOnly = computed(() => props.preparedAccess !== undefined && props.preparedSettings !== true);
const access = usePreparedAccessSettings(() => props.preparedAccess
    ? {resourceType: props.preparedAccess, resourceId: props.resourceId} : undefined, () => props.financeReview);
const normalizedAccess = access.editor;

// Shared panels receive catalog wording and admitted presentation. This dialog and
// its section editors own drafts, tokens and commands for root features;
// each feature injects its operations and retains its deliberate field exceptions.
const headerLabels = computed<EntityHeaderLabels>(() => ({
    title: messages.value.t('packing.headerImage'), choose: messages.value.t('packing.chooseImage'),
    hint: messages.value.t('packing.imageHint'), upload: messages.value.t('packing.upload'),
    remove: messages.value.t('packing.removeImage'),
}));
const lifecycleLabels = computed<EntityLifecycleLabels>(() => ({
    activeHint: messages.value.t('packing.activeHint'), archivedHint: messages.value.t('packing.archivedHint'),
    inheritedHint: messages.value.t('packing.inheritedHint'), openEvent: messages.value.t('packing.openEvent'),
    otherActions: messages.value.t('packing.otherActions'), deletePermanently: messages.value.t('packing.deletePermanently'),
}));
const destination = useConfirmedNavigation();
let active = true;
onBeforeUnmount(retireEditor);

/**
 * Mark this dialog inactive when it unmounts, including retirement caused by a denied settings read.
 * There are no arguments or new queries; in-flight admitted command confirmation/navigation still belongs
 * to its shared root owner, while later editor callbacks must not recreate retired private reads. Child
 * draft teardown and observer disposal retain their existing Vue/shared-helper lifecycles.
 */
function retireEditor(): void {
    active = false;
}
const panel = ref(props.metadataAvailable === true ? 'general' : '');
const normalizedAccessEditor = ref<InstanceType<typeof PermissionAccessEditor> | null>(null);
const footerActions = ref<HTMLElement>();
const fields = ref<InstanceType<typeof EntityMetadataEditor> | null>(null);
const image = ref<File | null>(null);
const event = ref<EntitySettingsDialogEventOriginalValue | null>(null);
const imageToken = ref<string | null>(null);
const imageOriginal = ref<string | null>(null);

// The shared command blocks every settings control, but only its initiating
// action may recover focus. This presentation tag grants no command admission.
const pendingAction = ref<EntitySettingsPendingAction | null>(null);
const jitter = context.browser ? Math.round(Math.random() * 3000) : 0;
const settingsKey = computed(() => props.settingsKey);
const settingsAdmission = useQueryAdmission(context, settingsKey,
    computed(() => !preparedOnly.value && context.hydrated.value && context.visible.value));
const settings = useQuery({
    queryKey: settingsKey,
    ...settingsAdmission,
    queryFn: ({signal}) => api.settings(props.resourceId, context.capture(), signal),
    refetchInterval: (query) =>
        !preparedOnly.value && context.mayRead() && context.visible.value
            ? refreshInterval(query.state.error, query.state.fetchFailureCount, jitter) : false,
});

// Retain draft owners through same-key language refreshes, but remove authority immediately on a confirmed
// denial. Each independently saved form keeps the token of the snapshot it actually edited.
const last = ref<EntitySettingsProjection | null>(null);
const awaitingOrdinaryRead = ref(false);
let relinkingMetadata = false;

/**
 * Reconcile an optional settings projection with retained display and independent access/Event drafts.
 * Always retain a supplied projection for presentation, but adopt authority during pending/recovering or
 * confirmed-awaiting states only when fresh marks an actual completed read. Clean Event drafts can adopt
 * the current association/token; further edits after confirmation compare against that confirmed value,
 * so a concurrent relationship change remains visible rather than silently replacing the dirty baseline.
 */
function receiveSettings(value: EntitySettingsProjection | undefined, fresh = false): void {
    if (preparedOnly.value || awaitingOrdinaryRead.value || !value) return;
    last.value = value;

    // A canceled warm refetch can expose retained data as a successful observer
    // result. Keep confirmed values/tokens separate until an actual fresh read;
    // in-flight commands likewise own their causal post-confirmation adoption.
    if (!fresh && (command.pending.value || command.recovering.value || awaitingSettingsAuthority())) return;

    // Event selection is a draft ID. Its current title/access projection can change independently.
    const eventId = value.currentEvent?.id ?? null;
    const originalEvent = event.value?.confirmed !== undefined ? event.value.confirmed : event.value?.original;
    if (!event.value || event.value.value === originalEvent) {
        event.value = {original: eventId, value: eventId};
    } else if (event.value.confirmed !== undefined) {

        // Further local edits keep the confirmed value as their baseline. The new
        // read can then expose a genuine overlap instead of comparing against stale data.
        event.value.original = event.value.confirmed;
        delete event.value.confirmed;
    }
}

/**
 * Report whether access or Event-link presentation has confirmed a write but still awaits fresh authority.
 * A child access marker or defined confirmed Event value, including null, requires that catch-up read;
 * the value is not a server comparison token. This predicate blocks new commands while leaving explicit
 * reconciliation and the underlying retained drafts with their existing owners.
 */
function awaitingSettingsAuthority(): boolean {
    return !!normalizedAccessEditor.value?.awaitingAuthority || event.value?.confirmed !== undefined;
}

const data = computed(() => preparedOnly.value || awaitingOrdinaryRead.value || isReadDenial(settings.error.value)
    ? null : settings.data.value ?? last.value);
const metadataDenied = ref(false);

// A live detail hint can start an independent metadata read after a grant. Only that read supplies fields and a comparison token.
const showMetadata = computed(() => !preparedOnly.value && !awaitingOrdinaryRead.value && !metadataDenied.value && !isReadDenial(settings.error.value)
    && (props.metadataAvailable ?? !!data.value?.editableFields.length));

watch(() => props.metadataAvailable, (available, previous) => {
    if (available === true && previous === false) metadataDenied.value = false;

    // A definite withdrawal drops private read data. The mounted metadata editor retains its local draft for a new grant.
    if (available === false) retireMetadataRead();
}, {immediate: true, flush: 'sync'});

/** Drop only the scoped metadata response and its terminal retry state before any later independent read. */
function retireMetadataRead(): void {
    if (props.metadataKey) void retireQueryFamily(context.queryClient, props.metadataKey, new ObsoleteRequestError());
}

/** Retire the ordinary read, draft and comparison material when only independent Access remains. */
watch(preparedOnly, onlyAccess => {
    if (!onlyAccess) return;
    awaitingOrdinaryRead.value = true;
    last.value = null;
    event.value = null;
    associationReview.value = undefined;
    image.value = null;
    imageToken.value = null;
    imageOriginal.value = null;
    metadataDenied.value = false;

    // Keep the existing observers' recovery attachment while canceling prior requests and erasing their DTOs.
    const retired = new ObsoleteRequestError();
    void retireQueryFamily(context.queryClient, settingsKey.value, retired);
    if (props.metadataKey) void retireQueryFamily(context.queryClient, props.metadataKey, retired);
}, {immediate: true, flush: 'sync'});
const readError = computed(() => {
    const settingsFailure = settings.error.value instanceof ObsoleteRequestError ? null : settings.error.value;
    if (!props.preparedAccess) return settingsFailure;
    const accessFailure = access.query.error.value;
    if (preparedOnly.value) return accessFailure;

    // The two current admissions are independent. A denial retires only its
    // panel while the other remains available or awaits its own result.
    if (isReadDenial(settingsFailure) && !isReadDenial(accessFailure)) return accessFailure;
    if (isReadDenial(accessFailure) && !isReadDenial(settingsFailure)) return settingsFailure;
    return settingsFailure ?? accessFailure;
});
const hasReadData = computed(() => preparedOnly.value ? !!access.query.data.value : !awaitingOrdinaryRead.value && !!settings.data.value);
const lastReadAt = computed(() => preparedOnly.value ? access.query.dataUpdatedAt.value : settings.dataUpdatedAt.value);
watch(readError, (failure) => {
    if (isReadDenial(failure)) emit('accessLost');
});
const initialLoading = computed(() => preparedOnly.value ? !!props.preparedAccess && !readError.value && access.query.isPending.value
    : !data.value && settings.isPending.value);

// A write-grant change must not destroy the child that owns an unsaved draft or
// admitted command/recovery. Its current projection still controls visibility,
// writes and automatic reads; full read denial retires the dialog as before.
const retainedMetadata = computed(() => (!preparedOnly.value || showMetadata.value) && !!fields.value && (fields.value.dirty || fields.value.unknown
    || fields.value.pending || fields.value.refreshing || fields.value.awaitingAuthority));

/**
 * Derive the visible Settings tab families from the current admitted settings projection.
 * Unknown settings yield no invented tabs. General requires editable fields or header capability;
 * Event uses the reviewed association capability; Access needs its independently admitted projection;
 * Actions requires archive management,
 * duplicate/remove or an admitted export with a real supplied link. Tab presence selects presentation: each control
 * still applies its independent field/method capability, command locks and own retained draft.
 */
const panels = computed(() => {

    // Missing settings are unknown admission, so do not invent an available tab.
    if (preparedOnly.value) return [
        {key: 'general', label: 'packing.general' as const, enabled: showMetadata.value},
        {key: 'access', label: 'packing.access' as const, enabled: !!normalizedAccess.value},
    ].filter(tab => tab.enabled);
    const state = data.value;
    if (!state) return [
        {key: 'general', label: 'packing.general' as const, enabled: showMetadata.value},
        {key: 'access', label: 'packing.access' as const, enabled: !!normalizedAccess.value},
    ].filter(tab => tab.enabled);
    return [
        {
            key: 'general',
            label: 'packing.general' as const,
            icon: 'bi-sliders',
            enabled: showMetadata.value || state.capabilities.editHeader,
        },
        {
            key: 'event',
            label: 'packing.linkedEvent' as const,
            icon: 'bi-calendar-event',
            enabled: !!(state.capabilities.linkEvent && associationResource.value && api.eventPicker),
        },
        {
            key: 'access',
            label: 'packing.access' as const,
            icon: 'bi-people',
            enabled: !!normalizedAccess.value,
        },
        {
            key: 'actions',
            label: 'packing.actions' as const,
            icon: 'bi-three-dots',
            enabled:
                state.capabilities.manageArchive || state.capabilities.duplicate || state.capabilities.duplicateRequiresAccount || state.capabilities.remove
                || state.capabilities.export && props.exportLink,
        },
    ].filter((candidate) => candidate.enabled);
});
const panelTabs = computed(() => panels.value.map(tab => ({...tab, label: messages.value.t(tab.label),
    id: 'frontend-settings-tab-' + tab.key, controls: 'frontend-settings-' + tab.key})));
const showGeneral = computed(() => panels.value.some(tab => tab.key === 'general') || (!data.value && showMetadata.value));

watch(
    panels,
    (values) => {

        // Keep the known metadata panel usable while unrelated settings are still
        // loading. Actual settings authority controls all panels once it arrives.
        if (!data.value && !preparedOnly.value && !props.preparedSettings) return;
        if (!values.some((value) => value.key === panel.value)) panel.value = values[0]?.key ?? '';
    },
    {immediate: true},
);

/**
 * Read fresh settings after a shared command while this dialog and read admission remain current.
 * Capture actor/resource, use the certified fresh-query owner and reconcile only a matching current result;
 * retain a confirmed Event link only until that causal read reconciles it. Refresh currently admitted metadata with
 * its own draft-aware comparison rules, including confirmed relinking, then emit saved while current.
 * Retired/denied dialogs start no new read, and a dependent read failure remains a confirmed-write recovery issue.
 */
async function refreshAfterCommand(): Promise<void> {

    // An explicit observer refetch bypasses query enabled state. The shared command
    // still settles normally, while a retired private editor cannot recreate its cache.
    if (!active || isReadDenial(readError.value)) return;
    const scope = context.capture();
    if (preparedOnly.value) {
        if (props.preparedAccess) await access.readAfterCommand(scope, normalizedAccessEditor);
        return;
    }
    const resource = props.resourceId;
    let result: EntitySettingsProjection;
    try {
        result = await refetchFreshQuery<EntitySettingsProjection>(context.queryClient, settingsKey.value, refetchSettings, mayRead);
    } catch (error) {
        if (!isReadDenial(error) || !active || resource !== props.resourceId || !context.isCurrent(scope)) throw error;

        // Settings and ordinary content have independent admission. Recheck the enclosing view
        // even if an independent Access entry can keep this dialog open.
        event.value = null;
        emit('saved');
        if (props.preparedAccess) await access.readAfterCommand(scope, normalizedAccessEditor);
        return;
    }
    if (!active || resource !== props.resourceId || !context.isCurrent(scope)) return;
    receiveSettings(result, true);

    // Refresh related snapshots after a confirmed settings write. Each dirty form compares
    // only its own edited fields; unrelated setup changes do not manufacture conflicts.
    // A retained hidden draft supplies no read grant. Only currently admitted
    // metadata joins the settings command's existing causal catch-up read.
    if (showMetadata.value) {
        await fields.value?.refreshAfterSettings(relinkingMetadata && command.outcome.value?.confirmation === 'confirmed');
    }
    if (active && resource === props.resourceId && context.isCurrent(scope)) {
        emit('saved');
        if (props.preparedAccess) await access.readAfterCommand(scope, normalizedAccessEditor);
    }

    /**
     * Fence the enclosing command catch-up read to its captured actor/resource and still-active dialog.
     * Return true only while context.mayRead permits that scope. The fresh-query helper calls this after
     * awaited cancellation and before replacement dispatch; refreshAfterCommand separately checks active
     * resource/actor ownership after delivery before adopting settings and publishing saved feedback.
     */
    function mayRead(): boolean {
        return active && !preparedOnly.value && resource === props.resourceId && context.mayRead(scope);
    }
}

const command = useCommand(refreshAfterCommand, false, {
    dirty: () => dirty.value || !!fields.value?.dirty,
    busy: () => !!busy.value,
    uncertain: () => !!fields.value?.unknown,
    unknownMessage: 'draft.leaveUnknown',
});
const lifecycle = createEntityLifecycle(api, command, messages);
const removal = useEntityRemoval(command, destination);

// Observe ordinary DTO changes for initial/clean drafts. Equal background network
// successes restore confirmed editors too; idle/cancel and manual aliases do not.
watch(settings.data, value => receiveSettings(value), {immediate: true});
const stopSettingsReads = observeQueryReads<EntitySettingsProjection>(context.queryClient, () => settingsKey.value, receiveSettingsRead);
onBeforeUnmount(stopSettingsReads);

/**
 * Adopt a certified completed settings-read projection only while this dialog is active and its command is idle.
 * The actual query-read observer supplies value even for equal network responses; pending/recovering
 * commands retain their own causal adoption path. Mark this reception fresh without treating an idle
 * cache alias, cancelled warm result or local confirmation as renewed server authority.
 */
function receiveSettingsRead(value: EntitySettingsProjection): void {
    if (!active || preparedOnly.value) return;
    awaitingOrdinaryRead.value = false;

    // The same grant can return between two detail polls. An actual Settings read can reopen metadata discovery.
    if (metadataDenied.value && props.metadataAvailable !== false && value.editableFields.length) {
        retireMetadataRead();
        metadataDenied.value = false;
    }
    if (!command.pending.value && !command.recovering.value) receiveSettings(value, true);
}

/**
 * Perform the private settings observer refetch with throwOnError for the shared fresh-query owner.
 * Return its Promise without classifying it as fresh merely because cached observer state exists; the
 * cache owner certifies the actual read and callers fence actor/resource/mount. Rejection propagates to
 * the command/reconciliation lifecycle rather than silently presenting stale settings as a successful refresh.
 */
function refetchSettings(): Promise<unknown> {
    return settings.refetch({throwOnError: true});
}

const settingsRetryAvailable = useReadRetry(() => readError.value);
const retryAt = useReadRetryAt(() => readError.value, settingsRetryAvailable);

// Refresh spans settings and the related metadata authority. Its visible control
// must honor either owner's server deadline, just as their transports do.
const retryAvailable = computed(() => settingsRetryAvailable.value && fields.value?.retryAvailable !== false);
const refreshingSettings = ref(false);

// Only an in-flight operation prevents dismissal outright. An unknown metadata command
// blocks mutations but keeps recovery and deliberate departure acknowledgement reachable.
const busy = computed(() => refreshingSettings.value || command.pending.value || command.recovering.value
    || fields.value?.pending || fields.value?.refreshing);

// Commands lock the entire modal, including its navigation and nested tabs.
// Uncertainty alone keeps those tabs reachable so another panel cannot hide recovery.
const controlsPending = computed(() => !!busy.value || !!destination.target.value);

// Dismissal also waits for child operations covered by the dialog's own guard.
const closePending = computed(() => controlsPending.value || command.localDepartureBusy());
const awaitingAuthority = computed(() => awaitingSettingsAuthority() || !!fields.value?.awaitingAuthority);
const blocked = computed(
    () => busy.value || command.uncertain.value || fields.value?.unknown || awaitingAuthority.value || !!destination.target.value
        || !!associationRemedies.value?.busy,
);
const refreshAction = useActionState({eligible: mayRefreshSettings, pending: () => refreshingSettings.value,
    blocked: () => !!busy.value});

/**
 * Report whether this dialog is active, context read admission is open and both related retry owners permit refresh.
 * The combined retryAvailable includes settings and metadata cooldowns, while action pending/blocked
 * state is composed separately. This predicate starts no read and does not restore command authority from
 * a retained draft or the presence of a cached settings projection.
 */
function mayRefreshSettings(): boolean { return active && context.mayRead() && retryAvailable.value; }

/**
 * Catch settings up after the independent metadata editor has already confirmed its save.
 * Mark related settings work busy, capture actor/resource and adopt only a certified fresh current read.
 * A failure adds the durable savedRefreshFailed read notice without turning the metadata write into a
 * failed/unknown save; finally release busy and emit saved so the feature reconciles its own dependencies.
 */
async function metadataSaved(): Promise<void> {

    // The prepared metadata owner already refreshes its exact field snapshot.
    if (props.preparedSettings || preparedOnly.value) {
        emit('saved');
        return;
    }

    // Complete the current-value read before another panel sends a command.
    refreshingSettings.value = true;
    try {
        const scope = context.capture();
        const resource = props.resourceId;
        const result = await refetchFreshQuery<EntitySettingsProjection>(context.queryClient, settingsKey.value, refetchSettings, mayRead);
        if (active && resource === props.resourceId && context.isCurrent(scope)) receiveSettings(result, true);

        /**
         * Fence the metadata-save catch-up GET to the enclosing captured actor/resource and active dialog.
         * Return context.mayRead for that scope only while the same resource remains mounted; the fresh-query
         * owner uses this to avoid explicit refetch bypassing retirement. It grants no metadata field or settings
         * command independently of those current server projections.
         */
        function mayRead(): boolean {
            return active && !preparedOnly.value && resource === props.resourceId && context.mayRead(scope);
        }
    } catch (failure) {
        command.setReadNotice('state.savedRefreshFailed', failure);
    } finally {
        refreshingSettings.value = false;
        emit('saved');
    }
}

/** Retire denied metadata while the current canonical drawer still has its own independent Settings or Access admission. */
function metadataAccessLost(): void {
    if (props.preparedSettings || props.preparedAccess) metadataDenied.value = true;
    else emit('accessLost');
}
const eventConflict = computed(() => !!event.value && event.value.original !== (data.value?.currentEvent?.id ?? null));
watch([() => event.value?.value, () => event.value?.original, () => props.resourceId, () => props.associationResourceType, context.epoch], () => {
    associationReview.value = undefined;
}, {flush: 'sync'});
const headerConflict = computed(() => !!image.value && imageOriginal.value !== (data.value?.headerVersion ?? null));

/**
 * Explicitly reconcile settings and related draft authority when the refresh action is currently available.
 * Mark the read pending, run shared command.reconcile and clear only matching recovered read errors while
 * actor scope remains current. Preserve dependent metadata/read failures as durable recovery feedback,
 * then release pending in finally; neither confirmed nor uncertain writes are repeated by this path.
 */
async function refreshSettings(): Promise<void> {
    if (!refreshAction.isAvailable()) return;
    refreshingSettings.value = true;
    const scope = context.capture();
    try {
        const reconciled = await command.reconcile();
        if (reconciled && context.isCurrent(scope)) {
            command.clearRecoveredError('state.loadFailed');
        }
    } catch (failure) {

        // A dependent metadata read can fail while settings itself remains readable.
        // Preserve that recovery warning until a matching read succeeds, not flash expiry.
        if (context.isCurrent(scope)) {
            if (command.notice.value === 'state.savedRefreshFailed') command.setReadNotice('state.savedRefreshFailed', failure);
            else command.setReadError('state.loadFailed', failure);
        }
    } finally {
        refreshingSettings.value = false;
    }
}

/**
 * Accept the current displayed header baseline for the retained file draft only while controls are not pending.
 * Copy current settings token/header version, or null when absent, without uploading, clearing the chosen
 * File or changing server state. This is the user's explicit conflict review, not automatic replacement
 * of the token captured when the file was first selected.
 */
function reviewHeader(): void {
    if (controlsPending.value) return;
    imageToken.value = data.value?.settingsToken ?? null;
    imageOriginal.value = data.value?.headerVersion ?? null;
}
const dirty = computed(
    () =>
        !!image.value ||
        !!normalizedAccessEditor.value?.dirty ||
        event.value?.value !== (event.value?.confirmed !== undefined ? event.value.confirmed : event.value?.original),
);

/**
 * Request dialog closure only when confirmed navigation is not pending and the shared departure owner permits it.
 * command.mayLeave coordinates this dialog and mounted child drafts/unknown outcomes; emit close only for
 * that approved departure. This method performs no implicit save, File release, token renewal or retry of
 * an uncertain mutation, and blocked departure keeps its recovery UI reachable.
 */
function close(): void {
    if (destination.target.value) return;
    if (command.mayLeave()) emit('close');
}

/**
 * Retain the explicitly selected File or null with the currently displayed header token/version baseline.
 * These props establish which image representation this actual file draft reviewed; later settings reads
 * do not silently substitute their token. The shared chooser observes eventual release, while file
 * validation, upload admission and conflict review remain with their existing command/server owners.
 */
function chooseImage(file: File | null): void {
    image.value = file;
    imageToken.value = data.value?.settingsToken ?? null;
    imageOriginal.value = data.value?.headerVersion ?? null;
}

/**
 * Submit the retained header File once against its captured token after current grant/conflict checks.
 * Block stale callbacks lacking editHeader, explain a missing file locally and require the original token.
 * Tag only the initiating upload as pending, run the shared command with imageUpdated feedback and always
 * clear that tag; release the File only after a confirmed result, including a save whose follow-up read
 * failed. Rejection/uncertainty retain the actual chooser and its draft rather than replaying upload.
 */
async function upload(): Promise<void> {

    // Retaining a local File/chooser through a narrowed projection is not a
    // write grant. Stale component callbacks need this current authority too.
    if (blocked.value || !data.value?.capabilities.editHeader || headerConflict.value) return;

    // Missing-file feedback happens before a request. The chosen file's
    // retained token must still exist; a later settings read cannot replace it.
    if (!image.value) {
        command.setError('metadata.chooseImage', 'transient');
        return;
    }
    if (!imageToken.value) return;

    // The shared command distinguishes write confirmation from refresh failure.
    // Rejection/unknown delivery keeps the file; confirmation alone releases it.
    pendingAction.value = 'upload';
    let result: unknown;
    try {
        result = await command.run((scope) =>
            api.uploadHeader(props.resourceId, image.value!, imageToken.value!, scope),
            true, false, {success: 'metadata.imageUpdated'},
        );
    } finally {
        pendingAction.value = null;
    }

    // The shared chooser observes this explicit draft release. Clear its visible
    // FileList after confirmation as well, including a saved-but-stale read result.
    if (result) image.value = null;
}

/**
 * Remove the stored header through its separate explicit confirmation under current editHeader admission.
 * Use the currently reviewed settings token for the shared remove command, tag only that control pending
 * and clear the tag in finally. The retained upload File is a distinct draft and is not cleared here;
 * server locked comparison and post-commit cleanup determine the actual stored-image outcome.
 */
async function removeImage(): Promise<void> {
    if (blocked.value || !data.value?.capabilities.editHeader) return;
    if (data.value && window.confirm(messages.value.t('packing.confirmRemoveImage'))) {
        pendingAction.value = 'removeImage';
        try {
            await command.run((scope) =>
                api.removeHeader(props.resourceId, data.value!.settingsToken, scope),
                true, false, {success: 'metadata.imageRemoved'},
            );
        } finally {
            pendingAction.value = null;
        }
    }
}

/** Explain an unchanged selection locally or review an actual association change. */
async function saveEvent(): Promise<void> {
    if (!associationResource.value || !event.value || blocked.value || eventConflict.value) return;
    if (event.value.value === event.value.original) {
        command.setInformation('metadata.eventUnchanged');
        return;
    }

    // The shared association owner requires a current comparison and a separate deliberate confirmation.
    await requestAssociationReview();
}

/** Read a fresh connection comparison and review the current draft before a separate Save. */
async function requestAssociationReview(): Promise<void> {
    const resource = associationResource.value;
    if (!resource || !event.value) return;
    const original = event.value.original;
    const selected = event.value.value;
    pendingAction.value = 'event';
    try {
        const review = await command.run(async scope => {
            const baseline = await associationApi.association(resource, scope);

            // Keep the original selection in the draft so a concurrent relink is refused by the held owner.
            const draft = {expectedEventId: original, eventId: selected, editToken: baseline.editToken};
            const report = await associationApi.reviewAssociation(resource, draft, scope);
            return {draft, report, scope};
        }, false, false);
        if (review && context.isCurrent(review.scope, true) && associationResource.value?.resourceId === resource.resourceId
            && associationResource.value.resourceType === resource.resourceType && event.value?.original === original && event.value?.value === selected) {
            associationReview.value = review;
        }
    } finally {
        pendingAction.value = null;
    }
}

/** Leave the linked Event preview and restore focus without changing the pending selection. */
async function cancelAssociationReview(): Promise<void> {
    if (blocked.value || panel.value !== 'event') return;
    associationReview.value = undefined;
    await nextTick();
    if (active && panel.value === 'event') document.getElementById('settings-review-relationship')?.focus();
}

/** Submit the exact reviewed association once and let the shared command recover its delivery. */
async function confirmAssociation(): Promise<void> {
    const reviewed = associationReview.value;
    const resource = associationResource.value;
    if (!reviewed || !resource || blocked.value || eventConflict.value || !context.isCurrent(reviewed.scope, true)) return;
    if (event.value?.original !== reviewed.draft.expectedEventId || event.value?.value !== reviewed.draft.eventId) {
        associationReview.value = undefined;
        return;
    }
    if (!(fields.value?.mayLeave() ?? true)) return;
    associationReview.value = undefined;
    pendingAction.value = 'event';
    relinkingMetadata = true;
    try {
        const {reviewToken, prospectiveGroupIds} = reviewed.report;
        await command.run(async scope => {
            const result = await associationApi.saveAssociation(resource, reviewed.draft, {reviewToken, prospectiveGroupIds}, scope);

            // Retain the accepted selection while the command owner obtains fresh authority.
            if (context.isCurrent(scope) && associationResource.value?.resourceId === resource.resourceId
                && associationResource.value.resourceType === resource.resourceType && event.value) {
                event.value.confirmed = result.eventId;
            }
            return result;
        }, true, false, {success: 'metadata.eventUpdated'});
    } finally {
        relinkingMetadata = false;
        pendingAction.value = null;
    }
}

/**
 * Accept the current admitted Event association as this retained selection's new baseline.
 * Do nothing while controls are pending or draft/current settings are absent; keep the local selected
 * value unchanged so the user can compare and deliberately save it afterward. Review itself neither
 * relinks the resource nor grants destination eligibility or discards another editor's dirty fields.
 */
function reviewEvent(): void {
    if (controlsPending.value || !event.value || !data.value) return;
    event.value.original = data.value.currentEvent?.id ?? null;
}

/**
 * Archive the resource, or restore when restore is true, through the shared lifecycle command owner.
 * Require the current dialog command fence, then supply inherited state, automatic schedule evidence and
 * feature-specific confirmation wording so restoration warnings retain actual context. Tag the initiating
 * action pending and release it in finally; personal placement, permanent deletion and other editor drafts
 * retain their separate authorities and departure/uncertainty handling.
 */
async function archive(restore: boolean): Promise<void> {
    if (blocked.value) return;

    // The admitted schedule flag selects the common restoration warning.
    // Explicit feature wording retains Event's distinct attached-entity details.
    pendingAction.value = 'archive';
    try {
        await lifecycle.archive(props.resourceId, restore, !!data.value?.archive.inherited,
            restore ? props.restoreConfirmation : props.archiveConfirmation, !!data.value?.archive.hasAutomaticSchedule);
    } finally {
        pendingAction.value = null;
    }
}

/**
 * Set the resource's automatic-archive paused state through the shared lifecycle owner when currently admitted.
 * Require an implemented operation, current manageAutomation capability and feature labels, then tag
 * automation pending for the explicit command and clear the tag in finally. Existing expiry/resume
 * confirmation remains shared; no manual archive, personal placement or scheduler calculation is performed here.
 */
async function automate(paused: boolean): Promise<void> {
    if (blocked.value || !api.automate || !data.value?.capabilities.manageAutomation || !props.automationLabels) return;

    // Settings and child cards share confirmation/dispatch/feedback, while this
    // dialog retains current schedule admission and its related read dependencies.
    pendingAction.value = 'automation';
    try {
        await lifecycle.automate(props.resourceId, paused, props.automationLabels);
    } finally {
        pendingAction.value = null;
    }
}

/**
 * Delete only through the shared removal owner after current command fencing and mounted-draft departure review.
 * Capture actor scope, tag the initiating action and retain confirmed navigation recovery after deletion;
 * close this obsolete modal only for a confirmed removed result while still current/active. Rejected,
 * pending and unknown commands stay open, sibling drafts keep their guards, and finally clears only the
 * pending tag rather than discarding an uncertain receipt or replaying DELETE.
 */
async function remove(): Promise<void> {
    if (blocked.value || !data.value?.capabilities.remove) return;
    const scope = context.capture();
    pendingAction.value = 'remove';
    try {
        const removed = await removal.remove({operation: deleteResource, confirmation: 'packing.confirmDelete',
            success: props.deletedKey});

        // A confirmed DELETE has released this entity's editable state, even
        // when loading Overview failed. Close its obsolete modal so the common
        // read/navigation recovery remains reachable; sibling drafts keep their
        // own departure guards. Pending, rejected and unknown writes stay open.
        if (active && context.isCurrent(scope) && removed) emit('close');
    } finally {
        pendingAction.value = null;
    }
}

/**
 * Execute the feature's actual resource deletion for the shared removal owner's captured actor scope.
 * Await the injected deleteResource operation using this resource ID, then return that ID as the confirmed
 * removed identity for lifecycle/navigation handling. Server deletion policy and cleanup remain injected,
 * and rejection/uncertainty propagate to the shared command owner rather than being converted into local removal.
 */
async function deleteResource(scope: FrontendRequestScope): Promise<string> {
    await api.deleteResource(props.resourceId, scope);
    return props.resourceId;
}

</script>

<template>
    <AppDialog
        :open="true"
        :title="messages.t('packing.edit')"
        :subtitle="data?.title ?? resourceTitle"
        :pending="closePending"
        @close="close"
    >
        <template #navigation
            ><div v-if="panels.length > 1" class="px-3 pt-3">
                <AppTabList v-model="panel" :tabs="panelTabs" :disabled="controlsPending"
                    class="nav-fill gap-1 entity-settings-nav" link-class="text-light" />
            </div>
            <span
                v-else-if="panels.length === 1"
                :id="'frontend-settings-tab-' + panels[0]!.key"
                class="visually-hidden"
                >{{ messages.t(panels[0]!.label) }}</span
            ></template
        >

        <!-- One receipt owner supplies shared notifications and contextual recovery. -->
        <div aria-live="polite">
            <CommandFeedback :feedback="command.feedback" :disabled="controlsPending" />
        </div>
        <StatusNotice v-if="readError" kind="warning"
            :last-updated-at="hasReadData && !isReadDenial(readError) ? lastReadAt : undefined"
            :retry-at="retryAt" :read-error="readError">{{
            messages.t(hasReadData ? 'state.stale' : 'state.loadFailed')
        }}</StatusNotice>

        <!-- Metadata can finish before settings (or vice versa). Neither read waits
             for the other's response, and each region keeps its own draft owner.
             This remains plain content until the authoritative tab list exists;
             changing its attributes preserves the same focused field nodes. -->
        <div
            v-if="showGeneral || image || retainedMetadata"
            v-show="showGeneral && panel === 'general'"
            id="frontend-settings-general"
            :role="data || preparedOnly ? 'tabpanel' : undefined"
            :aria-labelledby="data || preparedOnly ? 'frontend-settings-tab-general' : undefined"
        >
            <section v-if="showMetadata || retainedMetadata" v-show="showMetadata" class="mb-4">
                <component :is="metadataComponent"
                    ref="fields"
                    v-bind="metadataProps"
                    :disabled="!!blocked || !showMetadata"
                    :busy="controlsPending"
                    :active="showMetadata && panel === 'general'"
                    :footer-target="showMetadata && panel === 'general' ? footerActions : undefined"
                    @saved="metadataSaved"
                    @access-lost="metadataAccessLost"
                />
            </section>

            <!-- A user's chosen File retains its actual chooser through
                 narrow grant loss. Hidden/disabled controls carry no old server
                 authority; regrant restores this same visible FileList. -->
            <EntityHeaderEditor v-if="data?.capabilities.editHeader || image"
                v-show="data?.capabilities.editHeader"
                input-id="frontend-header-image" :labels="headerLabels" :selected-file="image"
                :has-image="!!data?.headerUrl" :expanded="!data?.editableFields.length"
                :conflict="headerConflict" :disabled="!!blocked || !data?.capabilities.editHeader" :reading="settings.isFetching.value"
                :upload-pending="pendingAction === 'upload' && command.pending.value"
                :remove-pending="pendingAction === 'removeImage' && command.pending.value"
                @choose="chooseImage" @review="reviewHeader" @upload="upload" @remove="removeImage" />
        </div>
        <LoadingSkeleton v-if="initialLoading" variant="form" :rows="3" />
        <div v-if="normalizedAccess" v-show="panel === 'access'" id="frontend-settings-access"
            role="tabpanel" aria-labelledby="frontend-settings-tab-access">
            <!-- The parent fence covers every native control while work is pending. Settled recovery keeps its own admission. -->
            <fieldset class="m-0 p-0 border-0" :disabled="controlsPending">
                <PermissionAccessEditor ref="normalizedAccessEditor"
                    :key="normalizedAccess.snapshot.resource.resourceType + ':' + normalizedAccess.snapshot.resource.resourceId"
                    v-bind="normalizedAccess" :command="command" :blocked="!!blocked" :navigation-locked="controlsPending"
                    :footer-target="panel === 'access' ? footerActions : undefined"
                    :inheritance-attached="data?.currentEvent ? true : data?.capabilities.linkEvent ? false : undefined" @saved="emit('saved', $event)" />
            </fieldset>
        </div>
        <template v-if="data">
            <section
                v-if="data.capabilities.linkEvent && event && api.eventPicker && associationResource"
                v-show="panel === 'event'"
                id="frontend-settings-event"
                class="mb-4"
                role="tabpanel"
                aria-labelledby="frontend-settings-tab-event"
                data-entity-section="event"
            >
                <EntityEventEditor v-model="event.value" :original="event.original"
                    :current="data.currentEvent ?? null" :source="api.eventPicker" prefix="settings"
                    :title="messages.t('packing.linkedEvent')" :hint="messages.t('packing.eventHint')"
                    :extra-hint="eventExtraHint"
                    :submit-label="messages.t('permissions.changeReview.heading')" :active="panel === 'event'"
                    :conflict="eventConflict" :disabled="!!blocked" :pending="pendingAction === 'event' && command.pending.value"
                    :footer-target="panel === 'event' ? footerActions : undefined" :review-open="!!associationReview || !!associationRemedies?.busy"
                    @review="reviewEvent" @save="saveEvent" />
                <PermissionAssociationReview v-if="associationReview || associationRemedies?.busy" ref="associationRemedies" :report="associationReview?.report"
                    :presentation="associationPresentation" :current-resource="associationResource" :blocked="!!blocked" :refresh="requestAssociationReview"
                    :effective-labels="{allow: messages.t('permissions.changeReview.allowed'), unavailable: messages.t('permissions.changeReview.unavailable')}"
                    :responsibility-labels="{use: messages.t('permissions.changeReview.use'), share: messages.t('permissions.changeReview.share'),
                        appoint: messages.t('permissions.changeReview.appoint'), pass: messages.t('permissions.changeReview.pass')}">
                    <SettingsFooterActions :target="panel === 'event' ? footerActions : undefined" :locked="controlsPending">
                        <ActionButton variant="outline-light" :disabled="!!blocked" @click="cancelAssociationReview">{{ messages.t('common.cancel') }}</ActionButton>
                        <ActionButton :disabled="!!blocked" @click="confirmAssociation">{{ messages.t('packing.saveEvent') }}</ActionButton>
                    </SettingsFooterActions>
                </PermissionAssociationReview>
            </section>
            <div
                v-show="panel === 'actions'"
                id="frontend-settings-actions"
                role="tabpanel"
                aria-labelledby="frontend-settings-tab-actions"
            >
                <EntityLifecycleActions :labels="lifecycleLabels" :direct="data.archive.direct"
                    :inherited="data.archive.inherited" :event-url="data.archive.eventUrl"
                    :manage-archive="data.capabilities.manageArchive" :can-archive="data.capabilities.archive"
                    :can-restore="data.capabilities.restore" :can-duplicate="data.capabilities.duplicate"
                    :can-remove="data.capabilities.remove" :duplicate-to="duplicateTo"
                    :duplicate-disabled="command.departureBusy()"
                    :duplicate-unavailable-reason="data.capabilities.duplicateRequiresAccount ? messages.t('common.actorPrerequisite.fullAccount') : undefined"
                    :context-hint="data.currentEvent ? linkedEventArchiveHint : undefined"
                    :export-link="data.capabilities.export ? exportLink : undefined"
                    :automation="data.capabilities.manageAutomation && api.automate && automationLabels ? {paused: data.archive.autoArchivePaused,
                        pauseLabel: automationLabels.pause, resumeLabel: automationLabels.resume, pausedHint: automationLabels.pausedHint} : undefined"
                    :disabled="!!blocked"
                    :remove-disabled="removal.action.disabled.value"
                    :pending-action="command.pending.value
                        && (pendingAction === 'archive' || pendingAction === 'automation' || pendingAction === 'remove')
                        ? pendingAction : null"
                    @archive="archive" @remove="remove" @automate="automate" />
            </div>
        </template>
        <template #footer>
            <div ref="footerActions" class="settings-footer-actions" data-settings-footer-actions></div>
            <ActionButton
                v-if="readError || command.uncertain.value || fields?.unknown || awaitingAuthority || command.notice.value === 'state.savedRefreshFailed'"
                variant="outline-light"
                :state="refreshAction"
                @click="refreshSettings"
                >{{ messages.t('common.refresh') }}</ActionButton
            >
            <ActionButton variant="secondary" :disabled="closePending" @click="close">{{
                messages.t('common.close')
            }}</ActionButton>
        </template>
    </AppDialog>
</template>

<style scoped>
.settings-footer-actions { display: contents; }
</style>
