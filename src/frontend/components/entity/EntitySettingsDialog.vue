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



import type {EntityEventChangeResultContract} from '../../../types/shared/ApiSchemas';
import type {FrontendEditorEmits} from '../../../types/browser/FrontendComponentTypes';

import type {EntitySettingsDialogEventOriginalValue, EntityHeaderLabels, EntityLifecycleLabels, EntitySettingsDialogProps, EntitySettingsProjection, EntitySettingsPendingAction, EntityAccessOperations} from '../../../types/browser/FrontendEntityTypes';

import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';

import {computed, onBeforeUnmount, ref, watch} from 'vue';
import {useQuery} from '@tanstack/vue-query';
import {createEntityLifecycle, useEntityRemoval} from '../../composables/entity/entityLifecycle';
import {useActionState, useFrontend, refreshInterval} from '../../app/context';
import {isReadDenial} from '../../app/transport/transport';
import {useCommand} from '../../composables/commands/command';
import {useReadRetry, useReadRetryAt} from '../../composables/commands/feedback';
import {useConfirmedNavigation} from '../../composables/navigation/pageEntry';
import {observeQueryReads, refetchFreshQuery, useQueryAdmission} from '../../app/queries/queryCache';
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
import EntityAccessEditor from './EntityAccessEditor.vue';
import PermissionAccessEditor from './PermissionAccessEditor.vue';
import {usePreparedAccessSettings} from './usePreparedAccessSettings';

// The detail's metadata capability schedules its independent read early. It never
// grants fields or commands; each metadata response supplies its own authority/token.
const props = defineProps<EntitySettingsDialogProps>();
const emit = defineEmits<FrontendEditorEmits>();
const context = useFrontend();
const api = props.operations;
const {messages} = context;
const preparedOnly = computed(() => props.preparedSettings === true || props.preparedAccess !== undefined);
const access = usePreparedAccessSettings(() => props.preparedAccess
    ? {resourceType: props.preparedAccess, resourceId: props.resourceId} : undefined);
const normalizedAccess = computed(() => preparedOnly.value ? access.editor.value : props.normalizedAccess);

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
const accessEditor = ref<InstanceType<typeof EntityAccessEditor> | null>(null);
const normalizedAccessEditor = ref<InstanceType<typeof PermissionAccessEditor> | null>(null);

// Surveys deliberately have no general permission model. Require a complete
// feature adapter and profile-query inputs before composing the shared ACL panel;
// absent controls never require dummy operations or create discovery requests.
const accessSetup = computed(() => {
    if (!hasAccessOperations(api) || !props.profileKey || !props.profileFamily) return null;
    return {operations: api, profileKey: props.profileKey, profileFamily: props.profileFamily};
});

/**
 * Check whether the supplied optional feature adapter implements all five actual access-management operations.
 * Return a type predicate for profiles, defaults and add/update/remove admin methods without extracting their
 * receivers; accessSetup additionally requires the real query family/keys. This only composes a complete
 * panel contract and does not replace current server-projected access capability or invent Survey ACL methods.
 */
function hasAccessOperations(operations: EntitySettingsDialogProps['operations']): operations is EntitySettingsDialogProps['operations'] & EntityAccessOperations {

    // Keep these methods on their owning API object so method receivers survive.
    return !!operations.profiles && !!operations.setDefaults && !!operations.addAdmin
        && !!operations.updateAdmin && !!operations.removeAdmin;
}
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
let completedSettingsReads = 0;
let relinkingMetadata = false;

/**
 * Reconcile an optional settings projection with retained display and independent access/Event drafts.
 * Always retain a supplied projection for presentation, but adopt authority during pending/recovering or
 * confirmed-awaiting states only when fresh marks an actual completed read. Clean Event drafts can adopt
 * the current association/token; further edits after confirmation compare against that confirmed value,
 * so a concurrent relationship change remains visible rather than silently replacing the dirty baseline.
 */
function receiveSettings(value: EntitySettingsProjection | undefined, fresh = false): void {
    if (preparedOnly.value || !value) return;
    last.value = value;

    // A canceled warm refetch can expose retained data as a successful observer
    // result. Keep confirmed values/tokens separate until an actual fresh read;
    // in-flight commands likewise own their causal post-confirmation adoption.
    if (!fresh && (command.pending.value || command.recovering.value || awaitingSettingsAuthority())) return;
    accessEditor.value?.receiveSettings(value, fresh);

    // Event selection is a draft ID. Its current title/access projection can change independently.
    const eventId = value.currentEvent?.id ?? null;
    const originalEvent = event.value?.confirmed !== undefined ? event.value.confirmed : event.value?.original;
    if (!event.value || event.value.value === originalEvent) {
        event.value = {original: eventId, value: eventId, token: value.settingsToken};
    } else if (event.value.confirmed !== undefined) {

        // Further local edits keep the confirmed value as their baseline. The new
        // read can then expose a genuine overlap instead of comparing against stale data.
        event.value.original = event.value.confirmed;
        delete event.value.confirmed;
        if (event.value.original === eventId) event.value.token = value.settingsToken;
    }
}

/**
 * Report whether access or Event-link presentation has confirmed a write but still awaits fresh authority.
 * A child access marker or defined confirmed Event value, including null, requires that catch-up read;
 * the value is not a server comparison token. This predicate blocks new commands while leaving explicit
 * reconciliation and the underlying retained drafts with their existing owners.
 */
function awaitingSettingsAuthority(): boolean {
    return !!accessEditor.value?.awaitingAuthority || !!normalizedAccessEditor.value?.awaitingAuthority || event.value?.confirmed !== undefined;
}

const data = computed(() => preparedOnly.value ? null : settings.data.value ?? last.value);
const metadataDenied = ref(false);
const showMetadata = computed(() => preparedOnly.value
    ? props.preparedSettings === true && props.metadataAvailable === true && !metadataDenied.value
    : data.value ? !!data.value.editableFields.length : props.metadataAvailable === true);
const readError = computed(() => {
    if (!preparedOnly.value) return settings.error.value;
    const failure = access.query.error.value;
    return showMetadata.value && isReadDenial(failure) ? null : failure;
});
const hasReadData = computed(() => preparedOnly.value ? !!access.query.data.value : !!settings.data.value);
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
 * Event requires link capability; Access requires permission-management capability, its admitted
 * projection and all access operations/profile query inputs; Actions requires archive management,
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
    if (!state) return [];
    return [
        {
            key: 'general',
            label: 'packing.general' as const,
            icon: 'bi-sliders',
            enabled: state.editableFields.length || state.capabilities.editHeader,
        },
        {
            key: 'event',
            label: 'packing.linkedEvent' as const,
            icon: 'bi-calendar-event',
            enabled: state.capabilities.linkEvent,
        },
        {
            key: 'access',
            label: 'packing.access' as const,
            icon: 'bi-people',
            enabled: props.normalizedAccess || state.capabilities.managePermissions && state.access && accessSetup.value,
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
        if (!data.value && !preparedOnly.value) return;
        if (!values.some((value) => value.key === panel.value)) panel.value = values[0]?.key ?? '';
    },
    {immediate: true},
);

/**
 * Read fresh settings after a shared command while this dialog and read admission remain current.
 * Capture actor/resource, use the certified fresh-query owner and reconcile only a matching current result;
 * count completed settings reads for causal Event-link adoption. Refresh currently admitted metadata with
 * its own draft-aware comparison rules, including confirmed relinking, then emit saved while current.
 * Retired/denied dialogs start no new read, and a dependent read failure remains a confirmed-write recovery issue.
 */
async function refreshAfterCommand(): Promise<void> {

    // An explicit observer refetch bypasses query enabled state. The shared command
    // still settles normally, while a retired private editor cannot recreate its cache.
    if (!active || isReadDenial(readError.value)) return;
    const scope = context.capture();
    if (preparedOnly.value) {
        if (props.preparedAccess) await access.read(scope);
        return;
    }
    const resource = props.resourceId;
    const result = await refetchFreshQuery<EntitySettingsProjection>(context.queryClient, settingsKey.value, refetchSettings, mayRead);
    if (!active || resource !== props.resourceId || !context.isCurrent(scope)) return;
    receiveSettings(result, true);
    completedSettingsReads++;

    // Refresh related snapshots after a confirmed settings write. Each dirty form compares
    // only its own edited fields; unrelated setup changes do not manufacture conflicts.
    // A retained hidden draft supplies no read grant. Only currently admitted
    // metadata joins the settings command's existing causal catch-up read.
    if (showMetadata.value) {
        await fields.value?.refreshAfterSettings(relinkingMetadata && command.outcome.value?.confirmation === 'confirmed');
    }
    if (active && resource === props.resourceId && context.isCurrent(scope)) emit('saved');

    /**
     * Fence the enclosing command catch-up read to its captured actor/resource and still-active dialog.
     * Return true only while context.mayRead permits that scope. The fresh-query helper calls this after
     * awaited cancellation and before replacement dispatch; refreshAfterCommand separately checks active
     * resource/actor ownership after delivery before adopting settings and publishing saved feedback.
     */
    function mayRead(): boolean {
        return active && resource === props.resourceId && context.mayRead(scope);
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
    if (active && !preparedOnly.value && !command.pending.value && !command.recovering.value) receiveSettings(value, true);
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
const awaitingAuthority = computed(() => awaitingSettingsAuthority() || !!fields.value?.awaitingAuthority);
const blocked = computed(
    () => busy.value || command.uncertain.value || fields.value?.unknown || awaitingAuthority.value || !!destination.target.value,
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
    if (preparedOnly.value) {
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
            return active && resource === props.resourceId && context.mayRead(scope);
        }
    } catch (failure) {
        command.setReadNotice('state.savedRefreshFailed', failure);
    } finally {
        refreshingSettings.value = false;
        emit('saved');
    }
}

/** Retire denied Event fields without removing an independently admitted Access panel. */
function metadataAccessLost(): void {
    if (preparedOnly.value && props.preparedAccess) metadataDenied.value = true;
    else emit('accessLost');
}
const eventConflict = computed(() => !!event.value && event.value.original !== (data.value?.currentEvent?.id ?? null));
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
        !!accessEditor.value?.dirty ||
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

/**
 * Relink the resource to one explicitly reviewed Event draft through the shared command/departure owner.
 * Reject current conflict/blocked state, explain an unchanged selection without writing, confirm linkage
 * and require the independent metadata editor's leave decision. Capture target/original/token before
 * awaiting; the server can revoke view access, otherwise retain confirmed presentation until a causal
 * fresh settings read renews authority. Preserve other drafts and never turn that local confirmation
 * into a replacement comparison token or replay an uncertain association command.
 */
async function saveEvent(): Promise<void> {
    if (!event.value || blocked.value || eventConflict.value) return;

    // The unchanged-link branch precedes confirmation and cross-form
    // discard decisions. A no-op explains itself without sending an empty write.
    if (event.value.value === event.value.original) {
        command.setInformation('metadata.eventUnchanged');
        return;
    }
    if (!window.confirm(messages.value.t('packing.confirmEvent'))) return;

    // Relinking changes inherited access/archive state. Never abandon a properties draft to
    // perform it; the existing dialog requires the same explicit discard decision first.
    if (!(fields.value?.mayLeave() ?? true)) return;

    // Capture the reviewed choice before awaiting the write. Later settings reads must
    // not change the submitted target or its original relationship precondition.
    const submitted = {value: event.value.value, original: event.value.original, token: event.value.token};
    const previousRead = completedSettingsReads;
    relinkingMetadata = true;
    pendingAction.value = 'event';
    let result: EntityEventChangeResultContract | undefined;
    try {
        result = await command.run((scope) =>
            api.linkEvent!(
                props.resourceId,
                {eventId: submitted.value, expectedEventId: submitted.original},
                submitted.token,
                scope,
            ),
            true, false, {success: 'metadata.eventUpdated'},
        );
    } finally {
        relinkingMetadata = false;
        pendingAction.value = null;
    }

    // The result may close this dialog entirely. Only a readable result can update
    // local presentation; receiveSettings separately adopts freshly read authority.
    if (result && !result.canView) {
        emit('accessLost');
        return;
    }
    if (result && event.value) {
        event.value.value = submitted.value;
        event.value.confirmed = submitted.value;
        if (completedSettingsReads > previousRead && last.value) receiveSettings(last.value, true);
    }

    // The command owner's refresh already updates related metadata. A failed read
    // keeps its existing recovery controls instead of throwing from this click handler.
}

/**
 * Accept the current admitted Event association and settings token as this retained selection's new baseline.
 * Do nothing while controls are pending or draft/current settings are absent; keep the local selected
 * value unchanged so the user can compare and deliberately save it afterward. Review itself neither
 * relinks the resource nor grants destination eligibility or discards another editor's dirty fields.
 */
function reviewEvent(): void {
    if (controlsPending.value || !event.value || !data.value) return;
    event.value.original = data.value.currentEvent?.id ?? null;
    event.value.token = data.value.settingsToken;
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
        :pending="controlsPending"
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
        <PermissionAccessEditor v-if="normalizedAccess && (data || preparedOnly)" ref="normalizedAccessEditor" v-show="panel === 'access'"
            :key="normalizedAccess.snapshot.resource.resourceType + ':' + normalizedAccess.snapshot.resource.resourceId"
            v-bind="normalizedAccess" :command="command" :blocked="!!blocked" />
        <template v-if="data">
            <section
                v-if="data.capabilities.linkEvent && event && api.eventPicker"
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
                    :submit-label="messages.t('packing.saveEvent')" :active="panel === 'event'"
                    :conflict="eventConflict" :disabled="!!blocked" :pending="pendingAction === 'event' && command.pending.value"
                    @review="reviewEvent" @save="saveEvent" />
            </section>
            <EntityAccessEditor v-if="!normalizedAccess && data.access && accessSetup" ref="accessEditor" v-show="panel === 'access'"
                :settings="data" :resource-id="resourceId" :command="command" :operations="accessSetup.operations"
                :profile-key="accessSetup.profileKey" :profile-family="accessSetup.profileFamily" :blocked="!!blocked"
                :controls-pending="!!controlsPending" />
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
                    :duplicate-unavailable-reason="data.capabilities.duplicateRequiresAccount ? messages.t('common.actorPrerequisite.fullAccount') : undefined"
                    :remove-unavailable-reason="panel === 'actions' && data.capabilities.remove === false
                        ? messages.t('common.actorPrerequisite.resourceOwner') : undefined"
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
        <template #footer
            ><ActionButton
                v-if="readError || command.uncertain.value || fields?.unknown || awaitingAuthority || command.notice.value === 'state.savedRefreshFailed'"
                variant="outline-secondary"
                :state="refreshAction"
                @click="refreshSettings"
                >{{ messages.t('common.refresh') }}</ActionButton
            ><ActionButton variant="secondary" :disabled="busy || !!destination.target.value" @click="close">{{
                messages.t('common.close')
            }}</ActionButton></template
        >
    </AppDialog>
</template>
