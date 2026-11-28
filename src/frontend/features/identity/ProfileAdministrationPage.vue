<script setup lang="ts">

/**
 * Owns current-Profile editing, additional Profile creation and the account-owned Profile roster/switch page.
 * Shared route admission precedes private settings/roster reads, while Query owns saved projections
 * and local name/default fields retain intentional edits. Read denial releases private data without
 * reinterpreting command outcomes. Confirmed same-route saves evict old projection families and
 * alternate bounded observer slots before a new clean form is admitted; destination/read recovery
 * never repeats creation/update. Profile switching uses shared identity completion. Server owners
 * retain ownership, default-selection rules, Session changes and persistence; this page stores no
 * second account roster or client-selected ownership authority.
 */



import type {IdentityResultContract, MutationResultContract} from '../../../types/shared/ApiSchemas';
import type {FrontendResponseStatus} from '../../../types/shared/FrontendTypes';

import type {ProfileAdministrationProfile as Profile, ProfileAdministrationProjection as Projection, FrontendProfileAdministrationView} from '../../../types/shared/IdentityPresentationTypes';
import type {QueryFunctionContext} from '@tanstack/vue-query';

import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import {computed, nextTick, onBeforeUnmount, reactive, ref, shallowRef, watch} from 'vue';
import {RouterLink, useRoute, useRouter} from 'vue-router';
import {useQuery} from '@tanstack/vue-query';
import {useActionState, useFrontend, refreshInterval} from '../../app/context';
import {isReadDenial} from '../../app/transport/transport';
import {evictQueryFamilies, refetchFreshQuery, retireQueryFamily, useQueryAdmission} from '../../app/queries/queryCache';
import {useCommand} from '../../composables/commands/command';
import {completeIdentityEntry, useConfirmedNavigation, usePageEntry} from '../../composables/navigation/pageEntry';
import {useReadRetry, useReadRetryAt} from '../../composables/commands/feedback';
import {usePageTitle} from '../../composables/navigation/pageTitle';
import {isPlainMessageKey} from '../../../common/localization/translator';
import {frontendOverviewPath} from '../../../common/lib/frontendIdentity';
import {IdentityAdministrationApi} from './administrationApi';
import {identityAdministrationKeys} from '../../app/queries/queryKeys';
import FormField from '../../components/forms/FormField.vue';
import ActionButton from '../../components/feedback/ActionButton.vue';
import StatusNotice from '../../components/feedback/StatusNotice.vue';
import CommandFeedback from '../../components/feedback/CommandFeedback.vue';
import PageMessage from '../../components/feedback/PageMessage.vue';
import LoadingSkeleton from '../../components/feedback/LoadingSkeleton.vue';
import RefreshButton from '../../components/feedback/RefreshButton.vue';
import PageHeading from '../../components/shell/PageHeading.vue';

const context = useFrontend();
const {messages} = context;
const route = useRoute();
const router = useRouter();
const api = new IdentityAdministrationApi(context.api);
const completion = useConfirmedNavigation();
const mode = computed(() => route.meta.profileMode as FrontendProfileAdministrationView);
const fields = reactive({name: '', isDefault: false});
const baseline = shallowRef<Profile | null>(null);
const finished = ref(false);

// Alternate between two local observer slots after confirmed saves. The old
// family is evicted first, so repeated saves cannot accumulate stale snapshots.
const projectionSlot = ref(false);
const projectionRetired = ref(false);
let active = true;
let switchTarget = '';
const initialEntry = context.initialDocumentFor(route.fullPath)?.pageEntry;
const pageAdmission = usePageEntry({
    key: computed(() => identityAdministrationKeys.entry(context.session.value?.context, mode.value)),
    initial: initialEntry ? {entry: initialEntry} : undefined,
    read: readEntry,
    onDenied: retireEntryProjection,
});
const entryRetryAvailable = pageAdmission.retryAvailable;
const entryRetryAt = useReadRetryAt(() => pageAdmission.error.value, entryRetryAvailable);
const entryFailure = computed(entryFailureText);
onBeforeUnmount(() => { active = false; });
const family = computed(() => mode.value === 'edit'
    ? identityAdministrationKeys.current(context.session.value?.context)
    : identityAdministrationKeys.profiles(context.session.value?.context));
const key = computed(() => [...family.value, {confirmation: projectionSlot.value}]);
const admission = useQueryAdmission(context, key,
    computed(() => !finished.value && context.hydrated.value && context.visible.value && pageAdmission.outcome.value?.kind === 'render'));
const projection = useQuery({
    queryKey: key,
    ...admission,
    queryFn: readProjection,

    /**
     * Choose ordinary private Profile/roster polling from the supplied Query error/failure state.
     * Require current read admission and visible document, then reuse the shared interval
     * policy; otherwise stop polling. This read cadence performs no Profile mutation,
     * identity switch or automatic retry of an uncertain create/update command.
     */
    refetchInterval(query) {
        return context.mayRead() && context.visible.value
            ? refreshInterval(query.state.error, query.state.fetchFailureCount, 0) : false;
    },
    refetchIntervalInBackground: false,
});

// Validated denial removes protected content. Ordinary refresh failures retain the
// last admitted form/roster and its local draft instead of replacing focused input.
const denied = computed(() => isReadDenial(projection.error.value));
const data = computed(() => denied.value || pageAdmission.outcome.value?.kind !== 'render' ? undefined : projection.data.value);
const profile = computed(() => data.value && !('profiles' in data.value) ? data.value : null);
const profiles = computed(() => data.value && 'profiles' in data.value ? data.value.profiles : []);
const retryAvailable = useReadRetry(() => projection.error.value);
const retryAt = useReadRetryAt(() => projection.error.value, retryAvailable);
const command = useCommand(refreshProjection, true, {dirty: isDirty, unknownMessage: 'auth.leaveUnknown'});
const blocked = computed(() => finished.value || command.action.disabled.value || completion.target.value !== null);
const resourceRecovery = useActionState({eligible: mayRecoverProjection,
    pending: () => command.recovering.value || projection.isFetching.value,
    blocked: () => command.recoveryAction.disabled.value});
const title = computed(() => mode.value === 'edit'
    ? messages.value.t('profile.profileTitle', {name: profile.value?.name ?? context.session.value?.activeProfile?.name ?? ''})
    : messages.value.t(mode.value === 'manage' ? 'profile.manageTitle' : 'profile.createTitle'));
const remoteChanged = computed(() => !!baseline.value && !!profile.value
    && (baseline.value.name !== profile.value.name || baseline.value.isDefault !== profile.value.isDefault));

// Browser titles differ from these visible form headings. The existing
// title owner still follows the admitted profile and reactive interface locale.
usePageTitle(() => mode.value === 'edit'
    ? messages.value.t('profile.documentTitle', {name: profile.value?.name ?? context.session.value?.activeProfile?.name ?? ''})
    : messages.value.t(mode.value === 'manage' ? 'profile.manageDocumentTitle' : 'profile.createTitle'));
watch(profile, receiveProfile, {immediate: true});
watch([mode, context.epoch], resetVisit, {flush: 'sync'});
watch(() => projection.error.value, retireDeniedProfile, {flush: 'sync'});
watch([completion.target, completion.pending, projectionRetired], releaseConfirmedEditor);

/**
 * Read administration page admission for the current view and return destination under supplied scope/signal.
 * Wrap only the generated entry result required by shared page/navigation handling.
 * This GET loads no private Profile/roster by itself and executes no creation, update
 * or switch; actual account/Guest decisions remain with the server admission owner.
 */
async function readEntry(scope: FrontendRequestScope, signal: AbortSignal) {
    return {entry: await api.entry(mode.value, route.fullPath, scope, signal)};
}

/**
 * Release private administration fields and both current-Profile/roster query families after entry denial.
 * Use the denied entry's captured scope for eviction while retaining its own admission
 * receipt/read. This callback changes no saved Profile or identity and does not cancel
 * the producing entry read needed for explicit recovery.
 */
async function retireEntryProjection(_entry: FrontendResponseStatus, scope: FrontendRequestScope): Promise<void> {

    // Private queries may have been cached by another administration visit. Retire
    // them without canceling the read that owns this new admission decision.
    fields.name = '';
    fields.isDefault = false;
    baseline.value = null;
    await evictQueryFamilies(context.queryClient, [identityAdministrationKeys.current(scope.context),
    identityAdministrationKeys.profiles(scope.context)]);
}

/**
 * Select safe localized wording for this visit's admitted denial or unrecovered admission-read failure.
 * Validated denial keys use their known catalog meaning with the existing generic fallback.
 * A failed recheck with retained render admission leaves the mounted draft rather than
 * replacing it with an error page; no translated text becomes authority evidence.
 */
function entryFailureText(): string | undefined {
    const entry = pageAdmission.outcome.value;
    if (entry?.kind === 'denied') {
        return messages.value.t(isPlainMessageKey(entry.messageKey) ? entry.messageKey : 'common.error');
    }

    // A failed locale/bootstrap recheck retains a previously admitted draft.
    return pageAdmission.error.value && entry?.kind !== 'render' ? messages.value.t('state.loadFailed') : undefined;
}

/**
 * Release local name/default/baseline and the private projection family on a validated read denial.
 * Leave ordinary transport/read failures to retained-data recovery presentation. The
 * shared command independently preserves pending/unknown outcomes; removing private
 * content never proves a prior write rolled back or permits replay.
 */
function retireDeniedProfile(failure: Error | null): void {
    if (!isReadDenial(failure)) return;

    // No private draft or prior query value remains usable after admission is lost.
    // The shared command owner independently retains any unresolved delivery status.
    fields.name = '';
    fields.isDefault = false;
    baseline.value = null;
    void retireQueryFamily(context.queryClient, key.value, failure);
}

/**
 * Read current Profile settings for edit mode or the owned account roster for other administration views.
 * Use Query's abort signal and current captured scope through the generated identity API.
 * The server selects actual ownership and result fields; this function neither chooses
 * an arbitrary Profile ID nor copies data into another saved-state store.
 */
function readProjection({signal}: QueryFunctionContext): Promise<Projection> {
    return mode.value === 'edit' ? api.current(context.capture(), signal) : api.profiles(context.capture(), signal);
}

/**
 * Compare this editable form against its local admitted baseline while excluding completed and roster-only views.
 * Creation protects any entered name; editing compares both name and explicit default
 * boolean. This local input predicate changes no Unicode validation, saved default
 * selection or Session identity and performs no command.
 */
function isDirty(): boolean {
    if (finished.value || mode.value === 'manage') return false;
    return mode.value === 'create' ? fields.name !== '' : !!baseline.value
        && (fields.name !== baseline.value.name || fields.isDefault !== baseline.value.isDefault);
}

/**
 * Adopt the supplied admitted current Profile only for a clean, unfinished edit form.
 * Clone its baseline and copy name/default into local fields rather than mutating
 * Query's projection. Dirty values remain retained for explicit remote-change review;
 * other modes, missing data and completed submissions leave input untouched.
 */
function receiveProfile(current: Profile | null): void {
    if (mode.value !== 'edit' || !current || finished.value || isDirty()) return;

    // Copy the admitted baseline instead of editing QueryClient's readonly projection.
    baseline.value = {...current};
    fields.name = current.name;
    fields.isDefault = current.isDefault;
}

/**
 * Release the former administration view's local input/markers after accepted mode or actor replacement.
 * Acknowledge its local command state, clear baseline/completion/switch target and reset
 * projection retirement presentation. Locale/fragment changes do not invoke this reset,
 * and no saved Profile, default flag or account ownership is mutated.
 */
function resetVisit(): void {
    command.acknowledge();
    fields.name = '';
    fields.isDefault = false;
    baseline.value = null;
    finished.value = false;
    projectionRetired.value = false;
    switchTarget = '';
}

/**
 * Require a newly dispatched private projection read for this captured actor/current observer key.
 * Capture scope/key before shared cancellation yields, then let the fresh-query owner
 * reject obsolete or cache-only delivery. Failure stays with read recovery; refreshing
 * never posts a Profile command or concludes that an unknown creation did not persist.
 */
async function refreshProjection(): Promise<void> {

    // Capture before cancellation yields; a retired actor cannot resume this read.
    const scope = context.capture();
    const currentKey = key.value;
    await refetchFreshQuery<Projection>(context.queryClient, currentKey, refetchProjection, mayRead);

    /**
     * Check that this captured projection-refresh owner remains mounted and read-admitted under its original scope.
     * The shared fresh-query operation consults this closure across asynchronous cancellation
     * and dispatch. False prevents a retired actor resuming the read; the predicate neither
     * changes identity nor grants a Profile command.
     */
    function mayRead(): boolean { return active && context.mayRead(scope); }
}

/**
 * Dispatch this observer's actual private read with throw-on-error enabled for causal recovery.
 * Return Query's real result promise rather than cached data or a synthesized success.
 * The fresh-read owner supplies scope/currentness checks, and this callback neither
 * changes local draft fields nor replays creation/update/switch commands.
 */
function refetchProjection(): Promise<unknown> { return projection.refetch({throwOnError: true}); }

/**
 * Request shared protected read recovery only while this page's private resource recovery action is available.
 * Keep unfinished input and command uncertainty with their existing owners. A roster
 * response cannot identify a missing creation receipt, so this handler never repeats
 * creation or silently acknowledges noncompletion from an unchanged list.
 */
async function recover(): Promise<void> {
    if (!resourceRecovery.isAvailable()) return;
    await command.recover();
}

/**
 * Report current mount/read/cooldown eligibility for this private projection's explicit recovery action.
 * The shared command owner additionally applies pending/recovering barriers. This
 * predicate performs no read, input reset or identity change and supplies no evidence
 * about whether an uncertain Profile command committed.
 */
function mayRecoverProjection(): boolean {
    return active && context.mayRead() && retryAvailable.value;
}

/**
 * Release the completed same-route form only after its old observer is retired and confirmed navigation is settled.
 * Clear completion/baseline and let ordinary clean-form adoption consume the current
 * admitted Profile when present. A failed new read retains loader/retry ownership,
 * rather than restoring submitted input or turning confirmed persistence into uncertainty.
 */
function releaseConfirmedEditor(): void {
    if (!finished.value || !projectionRetired.value || completion.target.value || completion.pending.value) return;
    finished.value = false;
    baseline.value = null;
    receiveProfile(profile.value);
}

/**
 * Explicitly discard local edits and adopt the latest admitted current Profile after action/read checks.
 * Require human discard confirmation when dirty, then release the old baseline before
 * ordinary clean-form adoption. Cancelling preserves input; this action performs no
 * update/default-selection write and does not replay a prior command.
 */
function reloadProfile(): void {
    if (blocked.value || !profile.value || isDirty() && !window.confirm(messages.value.t('draft.discard'))) return;

    // Discard was accepted. Release the old baseline before the normal clean-form adoption.
    baseline.value = null;
    receiveProfile(profile.value);
}

/**
 * Save this admitted create/edit form once through its shared command owner.
 * Confirmed persistence releases fields, retires affected private families and starts
 * retained success navigation; a current same-route edit then alternates the bounded
 * projection slot after eviction. Failed following read/navigation recovers delivery
 * without resending creation/update or reviving an old clean observer.
 */
async function submit(): Promise<void> {
    if (blocked.value || !data.value || mode.value === 'manage') return;
    const origin = route.fullPath;
    const scope = context.capture();
    const editing = mode.value === 'edit';
    const result = await command.run(saveProfile, false, true);
    if (!result) return;

    // Confirmation belongs to the unchanged operation. Retire affected
    // reads while the common receipt retains session/navigation delivery; Retry
    // can then repeat only display reads and navigation, never this command.
    finished.value = true;
    fields.name = '';
    fields.isDefault = false;
    baseline.value = null;
    projectionRetired.value = false;
    const retirement = evictQueryFamilies(context.queryClient,
        [identityAdministrationKeys.current(scope.context), identityAdministrationKeys.profiles(scope.context)]);
    const delivery = completion.navigate(editing ? '/users/profile' : '/users/profile/manage',
        scope, origin, {kind: 'success', messageKey: editing ? 'profile.profileUpdated' : 'profile.profileCreated'}, true);
    await retirement;
    if (!active || !context.isCurrent(scope)) return;
    projectionSlot.value = !projectionSlot.value;
    await nextTick();
    projectionRetired.value = true;
    await delivery;
}

/**
 * Dispatch the current view's displayed name/default fields under shared command-provided scope.
 * Edit sends the generated current-Profile patch; creation sends only the new Profile
 * name. Server validation, default rules and ownership remain authoritative, while
 * the enclosing command retains outcome, input release and navigation lifecycle.
 */
function saveProfile(scope: FrontendRequestScope): Promise<MutationResultContract> {
    return mode.value === 'edit' ? api.update({name: fields.name, isDefault: fields.isDefault}, scope)
        : api.create(fields.name, scope);
}

/**
 * Request the supplied owned-roster Profile ID only when shared actions and identity transition admission allow it.
 * Retain its initiating handle and origin, then use the existing switch operation.
 * Confirmed identity completes through common bootstrap/cache retirement/navigation;
 * server ownership and selected Session identity are never inferred from the displayed row alone.
 */
async function switchProfile(id: string): Promise<void> {
    if (blocked.value || !context.mayChangeIdentity()) return;

    // Keep only the selected handle; the existing operation checks account ownership.
    switchTarget = id;
    const origin = route.fullPath;
    const result = await command.run(changeProfile, false);
    if (!result) return;

    // Bootstrap and private-cache retirement follow the same path as login and logout.
    finished.value = true;
    await completeIdentityEntry(context, router, result,
        {kind: 'redirect', url: frontendOverviewPath, notice: null}, origin, completion);
}

/**
 * Dispatch the enclosing roster interaction's retained target ID under the supplied command scope.
 * Return the actual shared identity switch result without selecting another active
 * Profile locally. Server ownership, Session persistence and confirmed/unknown completion
 * remain with existing identity and command owners, with no automatic switch replay.
 */
function changeProfile(scope: FrontendRequestScope): Promise<IdentityResultContract> {
    return context.api.switchProfile(switchTarget, scope);
}
</script>

<template>
    <PageMessage v-if="entryFailure" kind="error" :message="entryFailure" :read-error="pageAdmission.error.value"
        :retry-at="entryRetryAt" :transient="pageAdmission.outcome.value?.kind === 'denied'"
        :action="pageAdmission.error.value ? {state: pageAdmission.retryAction, label: messages.t('common.retry')} : undefined"
        @action="pageAdmission.retry" />
    <LoadingSkeleton v-else-if="pageAdmission.outcome.value?.kind !== 'render'" v-bind="route.meta.loadingSkeleton" page />
    <PageMessage v-else-if="denied" kind="error" :message="messages.t('common.notAllowed')"
        :read-error="projection.error.value" :retry-at="retryAt" :transient="false"
        :action="{state: resourceRecovery, label: messages.t('common.retry')}" @action="recover">
        <CommandFeedback :feedback="command.feedback" part="uncertain">
            <template #uncertain>{{ ' ' + messages.t('auth.unconfirmedRequest') }}</template>
        </CommandFeedback>
    </PageMessage>
    <section v-else class="card bg-dark text-white mb-3">
        <PageHeading class="card-header" :title="title" :icon="mode === 'create' ? 'bi-person-plus-fill' : 'bi-archive-fill'">
            <template #actions><RefreshButton v-if="mode !== 'create'" :state="resourceRecovery" @refresh="recover" /></template>
        </PageHeading>
        <div class="card-body">

            <!-- Read and command receipts retain independent recovery, pending and uncertainty lifetimes. -->
            <StatusNotice v-if="pageAdmission.error.value" kind="warning" :read-error="pageAdmission.error.value"
                :retry-at="entryRetryAt" :last-updated-at="pageAdmission.admittedAt.value"
                :action="{state: pageAdmission.retryAction, label: messages.t('common.retry'), class: 'ms-2'}"
                @action="pageAdmission.retry">
                {{ messages.t('state.stale') }}
            </StatusNotice>
            <StatusNotice v-if="projection.error.value" kind="warning" :read-error="projection.error.value"
                :retry-at="retryAt" :last-updated-at="data ? projection.dataUpdatedAt.value : undefined"
                :action="{state: resourceRecovery, label: messages.t('common.retry'), class: 'ms-2'}" @action="recover">
                {{ messages.t(data ? 'state.stale' : 'state.loadFailed') }}
            </StatusNotice>
            <CommandFeedback :feedback="command.feedback" part="error" error-kind="danger" />
            <CommandFeedback :feedback="command.feedback" part="uncertain"
                :action="{state: resourceRecovery, label: messages.t('common.refresh'), class: 'ms-2'}" @action="recover">
                <template #uncertain>{{ ' ' + messages.t('auth.unconfirmedRequest') }}</template>
            </CommandFeedback>
            <LoadingSkeleton v-if="!data && !projection.error.value" v-bind="route.meta.loadingSkeleton" />
            <template v-if="data">

                <!-- The account roster is projected explicitly; each action adopts the existing switch command. -->
                <ul v-if="mode === 'manage'" class="list-group">
                    <li v-for="owned in profiles" :key="owned.id" class="list-group-item frontend-action-row justify-content-between align-items-start">
                        <span class="ms-2 me-auto my-auto">{{ owned.name }}</span>
                        <ActionButton variant="primary" :disabled="blocked" :pending="command.pending.value && switchTarget === owned.id" @click="switchProfile(owned.id)">
                            <i class="bi bi-arrow-left-right me-1" aria-hidden="true"></i>{{ messages.t('profile.switchProfile') }}
                        </ActionButton>
                    </li>
                </ul>
                <template v-else>
                    <p class="lead text-center mb-4"><i class="bi bi-exclamation-diamond-fill me-1" aria-hidden="true"></i>{{ messages.t(mode === 'edit' ? 'profile.profileIntro' : 'profile.createIntro') }}</p>
                    <StatusNotice v-if="remoteChanged" kind="warning">{{ messages.t('profile.remoteChanged') }}
                        <template #actions>
                            <ActionButton variant="outline-light" :disabled="blocked" @click="reloadProfile">{{ messages.t('profile.reloadSettings') }}</ActionButton>
                        </template>
                    </StatusNotice>

                    <!-- Feature-owned text and checkbox values survive reads; confirmation releases both together. -->
                    <form class="row gy-3 justify-content-center" @submit.prevent="submit">
                        <FormField id="name" v-model="fields.name" class="col-md-6" required :disabled="blocked"
                            :pending="command.pending.value && !switchTarget"
                            :label="messages.t('profile.profileName')" :label-icon="mode === 'edit' ? 'bi-key' : 'bi-person-circle'"
                            :placeholder="messages.t('profile.profileNamePlaceholder')" />
                        <div v-if="mode === 'edit'" class="col-md-6">
                            <i class="bi bi-info-square me-2" aria-hidden="true"></i>{{ messages.t('profile.defaultExplanation') }}
                            <div class="form-check mt-2">
                                <input id="isDefault" v-model="fields.isDefault" name="isDefault" type="checkbox" class="form-check-input text-bg-dark" :disabled="blocked" />
                                <label class="form-check-label mb-1" for="isDefault">{{ messages.t('profile.defaultProfile') }}</label>
                            </div>
                        </div>
                        <div class="col-12 d-grid mt-2">
                            <ActionButton type="submit" variant="primary" :state="command.action" :disabled="blocked">
                                <i class="bi me-1" :class="mode === 'edit' ? 'bi-binoculars' : 'bi-plus-circle'" aria-hidden="true"></i>{{ messages.t(mode === 'edit' ? 'profile.saveProfile' : 'profile.createProfile') }}
                            </ActionButton>
                        </div>
                        <div v-if="mode === 'create'" class="col-12 text-center mt-3">
                            <RouterLink class="text-decoration-none" to="/users/profile/manage"><i class="bi bi-arrow-left-circle me-1" aria-hidden="true"></i>{{ messages.t('profile.backHome') }}</RouterLink>
                        </div>
                        <template v-else>
                            <div class="col-md-4 d-grid text-center mt-3"><RouterLink class="btn btn-outline-primary" to="/"><i class="bi bi-arrow-left-circle me-1" aria-hidden="true"></i>{{ messages.t('profile.backHome') }}</RouterLink></div>
                            <div class="col-md-4 d-grid text-center mt-3"><RouterLink class="btn btn-outline-warning" :to="{path: '/users/profile/migrate/request', state: {profileTokenRequest: true}}"><i class="bi bi-archive me-1" aria-hidden="true"></i>{{ messages.t('profile.showMigrationToken') }}</RouterLink></div>
                            <div v-if="context.session.value?.kind === 'account'" class="col-md-4 d-grid text-center mt-3"><RouterLink class="btn btn-outline-danger" to="/users/profile/delete"><i class="bi bi-person-dash me-1" aria-hidden="true"></i>{{ messages.t('profile.deactivateTitle') }}</RouterLink></div>
                        </template>
                    </form>
                </template>

                <!-- Ordinary application entry stays in the SPA. RouterLink retains
                     real hrefs for modified clicks and new browser documents. -->
                <div v-if="mode === 'manage'" class="mt-2 row justify-content-center">
                    <div class="col-md-4 d-grid text-center mt-3"><RouterLink class="btn btn-primary" to="/"><i class="bi bi-arrow-left-circle me-1" aria-hidden="true"></i>{{ messages.t('profile.backHome') }}</RouterLink></div>
                    <div class="col-md-4 d-grid text-center mt-3"><RouterLink class="btn btn-secondary" to="/users/profile/migrate/show"><i class="bi bi-archive me-1" aria-hidden="true"></i>{{ messages.t('profile.migrateToAccount') }}</RouterLink></div>
                    <div class="col-md-4 d-grid text-center mt-3"><RouterLink class="btn btn-success" to="/users/profile/create"><i class="bi bi-plus-circle me-1" aria-hidden="true"></i>{{ messages.t('profile.createProfile') }}</RouterLink></div>
                </div>
            </template>
        </div>
    </section>
</template>
