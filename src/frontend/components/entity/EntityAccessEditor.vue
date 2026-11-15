<script setup lang="ts">

/**
 * Owns the existing shared audience-default and named-administrator editors inside feature settings.
 * The parent supplies an admitted access projection, complete feature operations, Profile query families and
 * the whole-dialog command fence. Independent mask drafts retain their reviewed baselines/tokens across
 * background reads and confirmed writes awaiting fresh authority, including remotely removed grants that
 * need explicit regrant review. Debounced Profile discovery supplies actual selected identities without
 * turning typed labels into grants; denial retires only that discovery family and retains other settings
 * drafts. The component exposes dirty/awaiting state to the dialog while server owners retain effective
 * permission, conflict and command decisions; it does not implement later normalized Access activation.
 */



import type {EntityAdministratorProfileOptionContract, PermissionDefaultsPatchContract} from '../../../types/shared/ApiSchemas';
import type {EntityAccessEditorPendingActionKindId, EntityAccessEditorAdminsOriginalValue, EntityAccessSettings as Settings, EntityAccessDefaults as Defaults, EntityAccessDefaultsSnapshot as DefaultsSnapshot, EntityAccessEditorProps} from '../../../types/browser/FrontendEntityTypes';

import type {MessageKey} from '../../../types/shared/LocalizationTypes';
import {computed, onBeforeUnmount, ref, watch} from 'vue';
import {useQuery} from '@tanstack/vue-query';
import {permissionLabel as translatedPermissionLabel} from '../../../common/localization/permissionLabels';
import {useActionState, useFrontend, refreshInterval} from '../../app/context';
import {isReadDenial} from '../../app/transport/transport';
import {retireQueryFamily, useQueryAdmission} from '../../app/queries/queryCache';
import {useDebouncedValue} from '../../composables/presentation/debounced';
import {MetadataDraft} from '../../composables/entity/metadataDraft';
import {useReadRetry, useReadRetryAt} from '../../composables/commands/feedback';
import ActionButton from '../feedback/ActionButton.vue';
import AppTabList from '../navigation/AppTabList.vue';
import StatusNotice from '../feedback/StatusNotice.vue';
import AudiencePermissions from '../permissions/AudiencePermissions.vue';
import PermissionFields from '../permissions/PermissionFields.vue';
import AppAccordionButton from '../navigation/AppAccordionButton.vue';

// Inject feature operations and the complete-dialog command owner. Access drafts,
// discovery and presentation are shared; server owners still decide grants.
const props = defineProps<EntityAccessEditorProps>();
const context = useFrontend();
const {messages} = context;
const command = props.command;
const api = props.operations;
const data = computed(() => props.settings);
const blocked = computed(() => props.blocked);
const controlsPending = computed(() => props.controlsPending);

// The dialog's command is shared across panels and rows. Keep only the local
// initiating presentation identity, so blocked siblings never claim its focus.
const pendingAction = ref<EntityAccessEditorPendingActionKindId | null>(null);
const accessPanel = ref('defaults');
const jitter = context.browser ? Math.round(Math.random() * 3000) : 0;
let active = true;
let completedSettingsReads = 0;
const last = ref<Settings | null>(null);
onBeforeUnmount(() => { active = false; });
const addOpen = ref(false);
const profileQuery = ref('');
const profileSearchInput = ref('');
const profileSearch = useDebouncedValue(profileSearchInput);
const selectedProfile = ref('');
const preset = ref('');
const openAdmin = ref<string | null>(null);

// A confirmed write may outlive its failed read. Keep its clean local value separate
// from the last authoritative original/token until a successful read supplies authority.
const defaults = ref<MetadataDraft<Defaults, DefaultsSnapshot> | null>(null);
const admins = ref<Record<string, EntityAccessEditorAdminsOriginalValue>>({});
const accessTabs = computed(() => [
    {key: 'defaults', label: messages.value.t('packing.groupPermissions'), id: 'frontend-access-defaults-tab', controls: 'frontend-access-defaults'},
    {key: 'admins', label: messages.value.t('packing.administrators'), id: 'frontend-access-admins-tab', controls: 'frontend-access-admins'},
]);
const dirtyDefaults = computed(() => !!defaults.value?.dirty);
const defaultsPatch = computed<PermissionDefaultsPatchContract>(() => defaults.value?.patch ?? {});
const defaultsConflict = computed(() => !!defaults.value?.overlappingChanges);

/** Retain a removed administrator's local draft beside current admitted rows so
 * the user can review removal without silently losing or recreating the grant. */
const displayedAdmins = computed(() => {

    // Current rows supply authoritative display; only absent draft rows supplement
    // them. Their retained original mask/token remains unavailable for blind saving.
    const current = data.value?.access?.admins ?? [];
    const active = new Set(current.map(admin => admin.profileId));
    return [...current, ...Object.entries(admins.value).filter(([id]) => !active.has(id))
        .map(([profileId, draft]) => ({profileId, name: draft.name, isGuest: draft.isGuest,
            mask: draft.original, editToken: draft.token}))];
});

const profileKey = computed(() => props.profileKey(profileSearch.value));
const profileAdmission = useQueryAdmission(context, profileKey,
    computed(() => addOpen.value && context.hydrated.value && context.visible.value && !!profileSearch.value));
const profiles = useQuery({
    queryKey: profileKey,
    ...profileAdmission,
    queryFn: ({signal}) => api.profiles(props.resourceId, profileSearch.value, context.capture(), signal),
    refetchInterval: (query) => addOpen.value && context.mayRead() && context.visible.value
        ? refreshInterval(query.state.error, query.state.fetchFailureCount, jitter) : false,
});
const profileRetryAvailable = useReadRetry(() => profiles.error.value);
const profileRetryAt = useReadRetryAt(() => profiles.error.value, profileRetryAvailable);
watch(profiles.error, retireDeniedProfiles, {flush: 'sync'});

const profileRetryAction = useActionState({eligible: mayRetryProfiles, pending: () => profiles.isFetching.value});

watch(profileQuery, () => {

    // A datalist choice is the returned username (or ID for guests without email).
    // Retain that result set when selected; searching the display text again can
    // lose a valid choice. Arbitrary edits immediately remove its saved identity.
    if (!selectMatchingProfile()) profileSearchInput.value = profileQuery.value.trim();
});
watch(profiles.data, selectMatchingProfile);

/**
 * Wrap the supplied admitted default masks as the four audience fields expected by the shared draft owner.
 * Return values with participant/guest/authenticated/public editable-field names, preserving the feature's
 * actual legacy access mapping. This structural adaptation performs no grant evaluation, mask normalization
 * or persistence and does not teach the generic MetadataDraft about audiences or permissions.
 */
function defaultsSnapshot(values: Defaults): DefaultsSnapshot {
    return {values, editableFields: ['participant', 'guest', 'authenticated', 'public']};
}

/**
 * Reconcile admitted default masks from a settings projection without overwriting overlapping local edits.
 * Ignore projections lacking access; otherwise create the initial MetadataDraft or receiveIndependent
 * with its settings token, so untouched remote masks appear while overlapping dirty masks retain review
 * evidence. The actual caller owns freshness/admission and this helper never submits or acknowledges a write.
 */
function receiveDefaults(value: Settings): void {
    if (!value.access) return;
    const snapshot = defaultsSnapshot(value.access.defaults);
    const draft = defaults.value;
    if (!draft) defaults.value = new MetadataDraft(snapshot, value.settingsToken);
    else draft.receiveIndependent(snapshot, value.settingsToken);
}

/**
 * Reconcile current admitted administrator rows while preserving entered masks and deliberately reviewed regrants.
 * Retire absent pristine rows, retain edited/regrant drafts, and let clean current rows adopt their saved
 * mask/token/name. A confirmed edited draft moves its baseline to the accepted mask but takes a read token
 * only if that mask matches the current row, preserving concurrent-change review instead of treating
 * command confirmation as fresh authority.
 */
function receiveAdmins(value: Settings): void {
    if (!value.access) return;

    // First retire absent pristine rows. Keep a changed mask or deliberately
    // reviewed regrant so remote removal cannot silently discard that local choice.
    const active = new Set(value.access.admins.map((admin) => admin.profileId));
    for (const id of Object.keys(admins.value)) {
        const draft = admins.value[id]!;
        if (!active.has(id) && draft.value === (draft.confirmed ?? draft.original)
            && !draft.regrantReviewed) delete admins.value[id];
    }

    // Then admit current rows: clean drafts can fully adopt server state, while
    // edited drafts retain their local value and original comparison evidence.
    for (const admin of value.access.admins) {
        const draft = admins.value[admin.profileId];
        if (!draft || draft.value === (draft.confirmed ?? draft.original)) {
            admins.value[admin.profileId] = {
                original: admin.mask,
                value: admin.mask,
                token: admin.editToken,
                name: admin.name,
                isGuest: admin.isGuest,
            };
        } else if (draft.confirmed !== undefined) {

            // A completed command acknowledges this baseline, not newer authority.
            // Adopt the read token only when it agrees with that confirmed mask;
            // otherwise the differing remote mask still needs deliberate Review.
            draft.original = draft.confirmed;
            delete draft.confirmed;
            if (draft.original === admin.mask) draft.token = admin.editToken;
        }
    }
}

/**
 * Report whether the selected administrator draft conflicts with the current admitted grant state.
 * A missing local draft is not a conflict; a present server row compares original mask and invalidates
 * an old regrant review, while an absent row remains conflicted until explicit regrant review. The id
 * selects a Profile grant, and returning false neither writes nor recreates that grant by itself.
 */
function adminConflict(id: string): boolean {
    const current = data.value?.access?.admins.find(admin => admin.profileId === id);
    const draft = admins.value[id];
    if (!draft) return false;

    // A current row compares its saved mask, whereas an absent row needs deliberate
    // regrant review. Reviewing never writes or resurrects the administrator itself.
    return current ? Boolean(draft.regrantReviewed) || draft.original !== current.mask : !draft.regrantReviewed;
}

/**
 * Report whether id is absent from the currently admitted administrator projection.
 * A retained local mask is not evidence of saved membership, so absence remains distinct from a saved
 * zero grant or a changed mask. This predicate changes no draft or server row; callers choose deliberate
 * review, local dismissal or the actual versioned remove operation according to that current state.
 */
function adminRemoved(id: string): boolean {

    // A local draft is not evidence that the saved administrator still exists.
    return !data.value?.access?.admins.some(admin => admin.profileId === id);
}

/**
 * Count currently admitted permission definitions whose bit is present in the supplied saved mask.
 * Use the settings definition inventory for the badge rather than counting an unsaved checkbox draft or
 * assuming every possible bit is visible. Missing access yields zero, and the presentation count neither
 * normalizes masks nor establishes any effective permission for the acting Profile.
 */
function adminPermissionCount(mask: number): number {
    let count = 0;
    for (const permission of data.value?.access?.permissions ?? []) {
        if (mask & permission.bit) count++;
    }
    return count;
}

/**
 * Choose whether the selected retained administrator row needs visible conflict/removal wording.
 * Remote absence always warns, including an unchanged mask, while a present row warns only for local
 * change or regrant review that also conflicts with current state. Read id's existing draft without
 * changing it; the separate review/save owners retain all consent, comparison and command behavior.
 */
function hasAdminWarning(id: string): boolean {
    if (adminRemoved(id)) return true;
    const draft = admins.value[id];
    return !!draft && (draft.value !== draft.original || draft.regrantReviewed === true) && adminConflict(id);
}

/**
 * Select the catalog key explaining this administrator draft's current conflict or remote removal.
 * Present saved rows use readConflict; absent rows distinguish an explicitly reviewed regrant from an
 * unreviewed removal. Return a typed message identity only, leaving localization, warning visibility
 * and whether to dismiss/recreate a grant with their existing presentation/command owners.
 */
function adminWarningMessage(id: string): MessageKey {
    if (!adminRemoved(id)) return 'draft.readConflict';
    if (admins.value[id]?.regrantReviewed) return 'packing.adminRegrantReviewed';
    return 'packing.adminRemoved';
}

/**
 * Retire protected Profile-search results only after a validated discovery-read denial.
 * Clear the selected returned identity and retire the supplied Profile query family, preserving typed
 * search/preset drafts and the mounted observer's explicit recovery path. This denial does not revoke
 * the separately admitted settings projection or discard default/admin drafts; other failures leave
 * the existing discovery recovery state rather than being reinterpreted as permission loss.
 */
function retireDeniedProfiles(failure: Error | null): void {
    if (!isReadDenial(failure)) return;
    selectedProfile.value = '';
    void retireQueryFamily(context.queryClient,
        props.profileFamily, failure);
}

/**
 * Report whether the active add form may explicitly retry its Profile discovery read now.
 * Require mounted activity, open disclosure, context read admission and that read's retry deadline;
 * the action owner separately reflects isFetching. The predicate creates no request or saved target,
 * and typed search text or another settings grant does not replace discovery admission.
 */
function mayRetryProfiles(): boolean {
    return active && addOpen.value && context.mayRead() && profileRetryAvailable.value;
}

/**
 * Refetch Profile discovery only while its live retry action remains available.
 * Use cancelRefetch=false so the explicit retry does not cancel an already running admitted read;
 * query/transport owners retain response validation and recovery/cooldown state. This reads suggestions
 * only and neither selects a Profile, creates an administrator nor changes the acting identity.
 */
async function retryProfiles(): Promise<void> {
    if (!profileRetryAction.isAvailable()) return;
    await profiles.refetch({cancelRefetch: false});
}

/**
 * Choose one discovered option's datalist spelling from username, falling back to its Profile ID.
 * Return presentation text without changing the option's real profileId or treating it as an actor
 * selection. Exact matching against the current admitted result set separately resolves which ID may
 * be submitted, so an arbitrary typed display label never becomes a grant target by itself.
 */
function profileOptionValue(profile: EntityAdministratorProfileOptionContract): string {
    return profile.username || profile.profileId;
}

/**
 * Resolve the trimmed datalist text only against the current non-denied Profile discovery result set.
 * Store the matched real profileId, or clear it immediately when absent/denied, and return whether a
 * match exists so the text watcher can preserve a selected suggestion's original search set. The helper
 * creates no grant and cannot keep a prior target after freely edited text or revoked discovery.
 */
function selectMatchingProfile(): boolean {
    const match = isReadDenial(profiles.error.value) ? undefined : profiles.data.value?.find(
        (profile) => profileOptionValue(profile) === profileQuery.value.trim(),
    );
    selectedProfile.value = match?.profileId ?? '';
    return !!match;
}

/**
 * Close the add-administrator disclosure and clear its typed query, debounced input source, target and preset.
 * These are only this form's presentation/draft values; saved administrators and default masks remain
 * untouched. The existing query admission follows the closed form and its owner retains cached-read
 * retirement, while no DELETE, regrant or identity switch is dispatched by cancellation.
 */
function cancelAddAdmin(): void {
    addOpen.value = false;
    profileQuery.value = '';
    profileSearchInput.value = '';
    selectedProfile.value = '';
    preset.value = '';
}

/**
 * Explicitly review the current admitted default masks while retaining every entered local audience mask.
 * Require idle controls and actual access/draft, offer that current settings token for review and choose
 * mine for all overlapping audiences before MetadataDraft.review advances the baseline. This differs
 * from metadata's per-field Mine/Current UI and performs no permission save or effective grant calculation.
 */
function reviewDefaults(): void {
    if (controlsPending.value || !defaults.value || !data.value?.access) return;

    // Permission Review retains every entered mask as one explicit choice.
    // Metadata's per-field Mine/Current controls remain a separate presentation.
    const draft = defaults.value;
    draft.offerReview(defaultsSnapshot(data.value.access.defaults), data.value.settingsToken);
    for (const audience of draft.conflicts) draft.choices[audience] = 'mine';
    draft.review();
}

/**
 * Save only changed audience-mask fields under the same reviewed values/patch/token submission.
 * Blocked/conflicted drafts do not dispatch; a pristine draft gets its existing information receipt
 * without an empty command. Tag the initiating action, run the shared write once and retain confirmed
 * mask presentation even if the follow-up read failed; only a completed settings read renews authority
 * and is reconciled after confirmation when causally available.
 */
async function saveDefaults(): Promise<void> {
    if (!defaults.value || blocked.value || defaultsConflict.value) return;
    if (!Object.keys(defaultsPatch.value).length) {

        // Sparse conditional commands preserve the no-empty-PATCH boundary.
        // A pristine save retains permission feedback and renews its receipt.
        command.setNotice('permissions.updated');
        return;
    }

    // Values, sparse patch and token belong to the same reviewed submission. A read
    // completing while the request waits cannot silently change that write's inputs.
    const submitted = {...defaults.value.values};
    const patch = {...defaultsPatch.value};
    const token = defaults.value.etag;
    const previousRead = completedSettingsReads;
    pendingAction.value = {kind: 'defaults'};
    let result: unknown;
    try {
        result = await command.run((scope) =>
            api.setDefaults(props.resourceId, patch, token, scope),
            true, false, {success: 'permissions.updated'},
        );
    } finally {
        pendingAction.value = null;
    }

    // Show the confirmed choice even when refresh failed. If a newer settings read
    // did complete, reconcile its authoritative values and tokens through their owner.
    if (result && defaults.value) {
        defaults.value.confirm(defaultsSnapshot(submitted));
        if (completedSettingsReads > previousRead && last.value) receiveDefaults(last.value);
    }
}

/**
 * Review current comparison evidence for id without replacing its entered permission mask.
 * For a saved row adopt its mask/token and clear old regrant review; for a currently absent row use
 * the admitted root token and mark explicit regrant consent. Pending controls do nothing, and zero
 * remains a real saved grant. Review itself never writes or resurrects the administrator membership.
 */
function reviewAdmin(id: string): void {
    if (controlsPending.value) return;
    const current = data.value?.access?.admins.find((admin) => admin.profileId === id);
    if (current && admins.value[id] && data.value) {
        admins.value[id]!.original = current.mask;
        admins.value[id]!.token = current.editToken;
        admins.value[id]!.regrantReviewed = false;
    } else if (!current && admins.value[id] && data.value?.access) {

        // The current settings snapshot proves only that this grant is absent. Reviewing
        // retains the requested mask and admits a deliberate new grant on the next Save.
        admins.value[id]!.token = data.value.settingsToken;
        admins.value[id]!.regrantReviewed = true;
    }
}

/**
 * Save id's entered mask to its existing grant, or deliberately recreate a remotely removed grant after review.
 * Require its current draft and conflict/command fences; existing rows use their row token while reviewed
 * regrants use the captured root token. Shared command confirmation retains the submitted mask without
 * minting authority, then reconciles any completed newer settings read so concurrent changes stay
 * reviewable. Pending tags are local presentation and uncertain writes are not replayed here.
 */
async function saveAdmin(id: string): Promise<void> {
    const draft = admins.value[id];
    if (!draft || blocked.value || adminConflict(id)) return;

    // A removed row uses the reviewed root token; an existing row uses its own token.
    // The conflict gate requires explicit regrant review before addAdmin is reachable.
    const submitted = draft.value;
    const previousRead = completedSettingsReads;
    pendingAction.value = {kind: 'save', id};
    let result: unknown;
    try {
        result = await command.run((scope) =>
            adminRemoved(id)
                ? api.addAdmin(props.resourceId, {profileId: id, mask: submitted}, draft.token, scope)
                : api.updateAdmin(props.resourceId, id, submitted, draft.token, scope),
            true, false, {success: 'permissions.updated'},
        );
    } finally {
        pendingAction.value = null;
    }

    // Preserve the accepted mask independently of refresh, then reconcile a completed
    // newer read so concurrent grant changes cannot be hidden by the held write result.
    if (result && admins.value[id]) {
        admins.value[id]!.value = submitted;
        admins.value[id]!.confirmed = submitted;
        admins.value[id]!.regrantReviewed = false;
        if (completedSettingsReads > previousRead && last.value) receiveAdmins(last.value);
    }
}

/**
 * Dismiss id's retained local draft when its saved grant is already absent, otherwise explicitly remove the saved grant.
 * The local-only branch sends no DELETE/regrant and closes its expanded editor; a present row requires
 * confirmation and that admitted row's token through the shared command. Tag only this initiating removal
 * and clear it in finally, leaving refresh/uncertainty to the owner instead of optimistically deleting
 * a conflicting server grant or acknowledging another draft.
 */
async function removeAdmin(id: string): Promise<void> {
    if (blocked.value) return;

    // Remote removal has already happened. Closing this retained local draft
    // issues no DELETE and must not accidentally recreate its reviewed mask.
    if (adminRemoved(id)) {
        delete admins.value[id];
        if (openAdmin.value === id) openAdmin.value = null;
        return;
    }

    // An existing row needs explicit confirmation and that admitted row's token.
    // The command owns refresh/error recovery instead of optimistically deleting it.
    if (data.value && window.confirm(messages.value.t('packing.confirmRemoveAdmin'))) {
        pendingAction.value = {kind: 'remove', id};
        try {
            await command.run((scope) =>
                api.removeAdmin(props.resourceId, id, data.value!.access!.admins.find(admin => admin.profileId === id)!.editToken, scope),
                true, false, {success: 'permissions.adminRemoved'},
            );
        } finally {
            pendingAction.value = null;
        }
    }
}

/**
 * Create one explicit administrator grant for the currently selected real discovery Profile and admitted preset.
 * Require access and command availability; explain a missing selected identity locally before writing.
 * Use the preset's admitted mask or the actual zero None choice with current settings token, retaining
 * selection/preset on rejection or uncertainty. Only a confirmed command result closes/clears this form,
 * while server target eligibility and grants remain authoritative rather than inferred from display text.
 */
async function addAdmin(): Promise<void> {
    if (!data.value?.access || blocked.value) return;

    // Discovery supplies the target ID; typed display text cannot select a grant.
    // Explain a missing choice locally before collecting a preset or issuing a write.
    if (!selectedProfile.value) {
        command.setError('permissions.selectUser', 'transient');
        return;
    }

    // Use the admitted preset and root baseline for a deliberate new grant.
    // Clear the form only after confirmation; unknown delivery retains its choice.
    const mask = data.value.access.presets.find((value) => value.key === preset.value)?.mask ?? 0;
    pendingAction.value = {kind: 'add'};
    let result: unknown;
    try {
        result = await command.run((scope) =>
            api.addAdmin(
                props.resourceId,
                {profileId: selectedProfile.value, mask},
                data.value!.settingsToken,
                scope,
            ),
            true, false, {success: 'permissions.adminAdded'},
        );
    } finally {
        pendingAction.value = null;
    }
    if (result) cancelAddAdmin();
}

/**
 * Build the compact avatar text from the supplied admitted display name's whitespace-separated initials.
 * Join each segment's first character, keep at most two and uppercase the result without mutating the
 * name or creating another Profile identity. This is display fallback only; selected IDs, grants and
 * search matching remain separate from whatever initials happen to be rendered.
 */
function initials(name: string): string {

    // Normalize word separators, then use the first two initials for the compact badge.
    return name
        .split(/\s+/u)
        .map((word) => word.charAt(0))
        .join('')
        .slice(0, 2)
        .toUpperCase();
}

/**
 * Toggle only this mounted add-form disclosure while the dialog's controls are not pending.
 * Keep its actual typed query/preset and native nodes when merely hiding it; explicit cancel is the
 * separate draft-clearing action. A pending command freezes navigation so switching presentation cannot
 * claim another control's focus or discard the request's retained input lifetime.
 */
function toggleAddAdmin(): void {
    if (!controlsPending.value) addOpen.value = !addOpen.value;
}

/**
 * Expand id's existing administrator editor, or collapse it if it is already selected, only while idle.
 * Store the selected local disclosure ID without modifying any mask, baseline or comparison token;
 * other retained row drafts stay mounted. Pending dialog work prevents switching, and expansion alone
 * never grants permission to save/remove a row or switches the acting Profile.
 */
function toggleAdmin(id: string): void {
    if (!controlsPending.value) openAdmin.value = openAdmin.value === id ? null : id;
}

/**
 * Resolve the supplied permission/preset key through the shared permission-label owner and current translator.
 * Return display wording without duplicating catalog mappings or changing the admitted definition/mask.
 * The selected key identifies a rendered label, not proof of effective permission or authorization
 * to execute the settings command that may eventually submit its local draft.
 */
function permissionLabel(key: string): string {
    return translatedPermissionLabel(key, messages.value.t);
}

/**
 * Reconcile independent default/admin drafts with the supplied admitted settings projection.
 * Retain the last projection and count reads only when the caller certifies fresh; cached/cancelled
 * observer values cannot release confirmed-awaiting baselines during pending/recovering work. Eligible
 * reception delegates to the shared draft-specific reconcilers without saving masks, inventing tokens
 * or treating accepted local presentation as a completed network read.
 */
function receiveSettings(value: Settings, fresh = false): void {
    last.value = value;
    if (fresh) completedSettingsReads++;

    // Canceled warm observers cannot release confirmed comparison evidence.
    // In-flight writes preserve their captured baseline until causal recovery.
    if (!fresh && (command.pending.value || command.recovering.value || awaitingAuthority.value)) return;
    receiveDefaults(value);
    receiveAdmins(value);
}
const awaitingAuthority = computed(() => !!defaults.value?.awaitingAuthority
    || Object.values(admins.value).some(draft => draft.confirmed !== undefined));
const dirty = computed(() => (addOpen.value && (!!profileQuery.value || !!preset.value)) || dirtyDefaults.value
    || Object.values(admins.value).some(draft => draft.value !== (draft.confirmed ?? draft.original) || draft.regrantReviewed));
watch(() => props.settings, value => receiveSettings(value), {immediate: true});
defineExpose({dirty, awaitingAuthority, receiveSettings});
</script>

<template>
            <section
                v-if="data.access && defaults"
                id="frontend-settings-access"
                role="tabpanel"
                aria-labelledby="frontend-settings-tab-access"
            >
                <AppTabList v-model="accessPanel" :tabs="accessTabs" :disabled="controlsPending" class="gap-1 mb-3" />
                <form
                    v-show="accessPanel === 'defaults'"
                    id="frontend-access-defaults"
                    role="tabpanel"
                    aria-labelledby="frontend-access-defaults-tab"
                    data-entity-section="permissions"
                    @submit.prevent="saveDefaults"
                >
                    <AudiencePermissions
                        v-model="defaults.values"
                        :permissions="data.access.permissions"
                        :presets="data.access.presets"
                        prefix="settings-defaults"
                        :disabled="blocked"
                    />
                    <StatusNotice v-if="defaultsConflict" kind="warning"
                        ><p>{{ messages.t('draft.readConflict') }}</p>
                        <div class="frontend-conflict-values">
                            <dl>
                                <dt>{{ messages.t('draft.original') }}</dt>
                                <dd>{{ defaults.baseline.values }}</dd>
                            </dl>
                            <dl>
                                <dt>{{ messages.t('draft.mine') }}</dt>
                                <dd>{{ defaults.values }}</dd>
                            </dl>
                            <dl>
                                <dt>{{ messages.t('draft.current') }}</dt>
                                <dd>{{ data.access.defaults }}</dd>
                            </dl>
                        </div>
                        <template #actions>
                            <ActionButton variant="outline-warning" :disabled="controlsPending" @click="reviewDefaults">{{
                                messages.t('draft.review')
                            }}</ActionButton>
                        </template></StatusNotice
                    >
                    <div class="frontend-action-row justify-content-end border-top border-secondary pt-3">
                        <ActionButton
                            type="submit"
                            :pending="pendingAction?.kind === 'defaults' && command.pending.value"
                            :disabled="blocked || (defaultsConflict)"
                            >{{ messages.t('packing.updatePermissions') }}</ActionButton
                        >
                    </div>
                </form>
                <div
                    v-show="accessPanel === 'admins'"
                    id="frontend-access-admins"
                    role="tabpanel"
                    aria-labelledby="frontend-access-admins-tab"
                    class="admin-matrix text-bg-dark"
                >
                    <div class="d-flex align-items-center justify-content-between mb-2">
                        <div class="d-flex align-items-center gap-2">
                            <i class="bi bi-shield-lock" aria-hidden="true"></i
                            ><strong>{{ messages.t('packing.administrators') }}</strong
                            ><span class="badge bg-secondary ms-1">{{ data.access.admins.length }}</span>
                        </div>
                        <ActionButton class="btn-sm" :disabled="controlsPending" @click="toggleAddAdmin"
                            ><i class="bi bi-person-plus me-1" aria-hidden="true"></i
                            >{{ messages.t('packing.add') }}</ActionButton
                        >
                    </div>
                    <div v-if="!data.access.admins.length" class="text-secondary small ms-1 mb-2">
                        {{ messages.t('packing.noAdministrators') }}
                    </div>
                    <div class="accordion accordion-flush">
                        <div
                            v-for="admin in displayedAdmins"
                            :key="admin.profileId"
                            class="accordion-item bg-dark border-secondary"
                            data-entity-section="administrator"
                        >
                            <h2 class="accordion-header">
                                <AppAccordionButton
                                    class="text-light bg-dark"
                                    :expanded="openAdmin === admin.profileId"
                                    :disabled="controlsPending"
                                    @click="toggleAdmin(admin.profileId)"
                                >
                                    <span
                                        class="rounded-circle bg-secondary text-dark d-inline-flex justify-content-center align-items-center me-2"
                                        style="width: 24px; height: 24px; font-size: 12px"
                                        >{{ initials(admin.name) }}</span
                                    ><span class="me-2">{{ admin.name }}</span
                                    ><span class="badge bg-secondary ms-2"
                                        >{{ adminPermissionCount(admin.mask) }}/{{ data.access.permissions.length }}</span
                                    >
                                </AppAccordionButton>
                            </h2>
                            <div v-show="openAdmin === admin.profileId" class="accordion-body bg-dark pt-2">
                                <template v-if="admins[admin.profileId]">
                                    <PermissionFields
                                        v-model="admins[admin.profileId]!.value"
                                        :permissions="data.access.permissions"
                                        :presets="data.access.presets"
                                        :prefix="'admin-' + admin.profileId"
                                        :disabled="blocked"
                                    />
                                    <StatusNotice
                                        v-if="hasAdminWarning(admin.profileId)"
                                        kind="warning"
                                        ><p>{{ messages.t(adminWarningMessage(admin.profileId)) }}</p>
                                        <p>
                                            {{ messages.t('draft.original') }}:
                                            {{ admins[admin.profileId]!.original }} ·
                                            {{ messages.t('draft.mine') }}:
                                            {{ admins[admin.profileId]!.value }} ·
                                            <template v-if="!adminRemoved(admin.profileId)">{{ messages.t('draft.current') }}: {{ admin.mask }}</template>
                                        </p>
                                        <template v-if="adminConflict(admin.profileId)" #actions>
                                            <ActionButton
                                                variant="outline-warning"
                                                :disabled="controlsPending"
                                                @click="reviewAdmin(admin.profileId)"
                                                >{{ messages.t(adminRemoved(admin.profileId) ? 'packing.reviewAdminRegrant' : 'draft.review') }}</ActionButton>
                                        </template></StatusNotice
                                    >

                                    <!-- PermissionFields retains the last group's mb-3 inside its fieldset;
                                         avoid adding a second gap before the Save/Remove row. -->
                                    <div class="frontend-action-row justify-content-between">
                                        <ActionButton
                                            class="btn-sm"
                                            variant="outline-danger"
                                            :pending="pendingAction?.kind === 'remove' && pendingAction.id === admin.profileId && command.pending.value"
                                            :disabled="blocked"
                                            @click="removeAdmin(admin.profileId)"
                                            ><i class="bi bi-trash me-1" aria-hidden="true"></i
                                            >{{ messages.t(adminRemoved(admin.profileId) ? 'packing.discardAdminDraft' : 'packing.removeAssignment') }}</ActionButton
                                        ><ActionButton
                                            class="btn-sm"
                                            :pending="pendingAction?.kind === 'save' && pendingAction.id === admin.profileId && command.pending.value"
                                            :disabled="
                                                blocked ||
                                                adminConflict(admin.profileId)
                                            "
                                            @click="saveAdmin(admin.profileId)"
                                            >{{ messages.t('common.save') }}</ActionButton
                                        >
                                    </div>
                                </template>
                            </div>
                        </div>
                    </div>
                    <form
                        v-show="addOpen"
                        class="mt-3 bg-dark text-light border border-secondary rounded p-3"
                        data-entity-section="administrator-add"
                        @submit.prevent="addAdmin"
                    >

                        <!-- Match the inline form's title and field-group spacing. -->
                        <div class="mb-2">
                            <h5 class="modal-title">{{ messages.t('packing.addAdministrator') }}</h5>
                        </div>
                        <StatusNotice v-if="profiles.error.value" kind="warning"
                            :last-updated-at="profiles.data.value ? profiles.dataUpdatedAt.value : undefined"
                            :retry-at="profileRetryAt" :read-error="profiles.error.value"
                            :action="{state: profileRetryAction, label: messages.t('common.retry')}" @action="retryProfiles">
                            {{ messages.t(profiles.data.value ? 'state.stale' : 'state.loadFailed') }}
                        </StatusNotice>
                        <div class="mb-3">
                            <label class="form-label" for="profile-search"
                                ><i class="bi bi-search me-1" aria-hidden="true" />{{
                                    messages.t('packing.profileSearch')
                                }}</label
                            ><input
                                id="profile-search"
                                v-model="profileQuery"
                                class="form-control text-bg-dark"
                                :placeholder="messages.t('packing.searchUser')"
                                :disabled="blocked"
                                list="profile-results"
                                @keydown.enter.prevent
                            />
                            <datalist id="profile-results">
                                <option
                                    v-for="profile in profiles.data.value ?? []"
                                    :key="profile.profileId"
                                    :value="profileOptionValue(profile)"
                                    :label="
                                        profile.name
                                            ? profile.name + ' <' + (profile.username || profile.profileId) + '>'
                                            : profileOptionValue(profile)
                                    "
                                /></datalist
                            ><small class="text-secondary d-block">{{ messages.t('packing.selectUser') }}</small>
                        </div>
                        <div class="mb-2">
                            <label class="form-label" for="initial-preset"
                                ><i class="bi bi-magic me-1" aria-hidden="true" />{{
                                    messages.t('packing.initialPreset')
                                }}</label
                            ><select
                                id="initial-preset"
                                v-model="preset"
                                class="form-select text-bg-dark"
                                :disabled="blocked"
                            >
                                <option value="">{{ messages.t('common.none') }}</option>
                                <option
                                    v-for="option in data.access.presets"
                                    :key="option.key"
                                    :value="option.key"
                                >
                                    {{ permissionLabel(option.key) }}
                                </option>
                            </select>
                        </div>
                        <div class="frontend-action-row justify-content-end">
                            <ActionButton
                                variant="outline-secondary"
                                :disabled="blocked"
                                @click="cancelAddAdmin"
                                >{{ messages.t('common.cancel') }}</ActionButton
                            ><ActionButton type="submit" :disabled="blocked"
                                :pending="pendingAction?.kind === 'add' && command.pending.value">{{
                                messages.t('packing.add')
                            }}</ActionButton>
                        </div>
                    </form>
                </div>
            </section>
</template>
