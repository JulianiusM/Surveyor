<script setup lang="ts">
/** Prepared normalized Access presentation, composed with the existing draft and command owners.
 * Server snapshots determine visible policies and editable tuples. Selection keeps each unsaved local draft;
 * exact local values and the actor's effective result remain separate. The prepared caller supplies actual
 * read/save adapters and locale wording; this component mounts no active legacy route or replacement engine. */
import type {PermissionAccessEditorProps, PermissionAccessMaintenanceConfirmation, PermissionAccessCandidatePurposeKind, PermissionAccessRemedy,
    PermissionAccessMaintenanceSubmitted, PermissionConsequenceReview} from '../../../types/browser/FrontendPermissionTypes';
import type {FrontendEditorEmits} from '../../../types/browser/FrontendComponentTypes';
import type {NormalizedPermissionAccessEditorContract, NormalizedPermissionPolicyEntryContract,
    EntityAdministratorProfileOptionsContract, NormalizedPermissionCandidatePurposeContract,
    NormalizedPermissionRecipientEditorContract, NormalizedPermissionPolicyBaselineContract,
    NormalizedPermissionChangeReviewContract, NormalizedPermissionReviewRemedyContract, NormalizedPermissionReviewInvoiceRemedyContract,
    NormalizedPermissionEffectivePairContract} from '../../../types/shared/ApiSchemas';
import type {FrontendRecoveryRead, FrontendRequestScope, FrontendValueGetter} from '../../../types/browser/FrontendUiTypes';
import {computed, onBeforeUnmount, reactive, ref, shallowRef, watch} from 'vue';
import {useRoute} from 'vue-router';
import {permissionLocalValues} from '../../../common/generated/domainChoices';
import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';
import {isPermissionEditorChoiceVisible, permissionText, retainsFullPermissionEditor} from '../../../common/localization/permissionLabels';
import {frontendDocumentUrl} from '../../../common/lib/frontendIdentity';
import {useFrontend} from '../../app/context';
import {PermissionAccessDrafts} from '../../composables/entity/permissionAccessDraft';
import {useDraftProtection, useCommandReview} from '../../composables/commands/command';
import {useReadRetry, useReadRetryAt} from '../../composables/commands/feedback';
import {ObsoleteRequestError} from '../../app/transport/errors';
import {isReadDenial} from '../../app/transport/transport';
import {sameUuid, uuidKey} from '../../../common/lib/uuid';
import ActionButton from '../feedback/ActionButton.vue';
import StatusNotice from '../feedback/StatusNotice.vue';
import PreparedPermissionLinks from './PreparedPermissionLinks.vue';
import PreparedPermissionInheritance from './PreparedPermissionInheritance.vue';
import PermissionChangeReview from '../permissions/PermissionChangeReview.vue';
import PermissionCapabilityText from '../permissions/PermissionCapabilityText.vue';

const props = defineProps<PermissionAccessEditorProps>();
const emit = defineEmits<Pick<FrontendEditorEmits, 'saved'>>();
const context = useFrontend();
const route = useRoute();
const ownerScope = context.capture();
const resource = {...props.snapshot.resource};
const state = reactive(new PermissionAccessDrafts(props.snapshot));
const fullEditor = retainsFullPermissionEditor(resource.resourceType);
const presentedPairs = computed(() => state.snapshot.pairs.filter(pair => isPermissionEditorChoiceVisible(resource.resourceType, pair.capability)).map(pair => ({...pair,
    ...permissionText(pair.capability, context.messages.value.t, resource.resourceType),
})));
const selected = ref(Object.keys(state.rows)[0] ?? '');
const command = props.command;
const linkEditor = ref<InstanceType<typeof PreparedPermissionLinks> | null>(null);
const inheritanceEditor = ref<InstanceType<typeof PreparedPermissionInheritance> | null>(null);

/** Only linked-tool types support the optional editor; the target contains no Event information. */
const inheritanceResource = computed(function optionalInheritanceTarget() {
    const target = props.linkResource;

    // Event can supply the relationship, but only an actual child can receive its optional choices.
    if (target?.resourceType === 'activity' || target?.resourceType === 'packing' || target?.resourceType === 'drivers') {
        return {resourceType: target.resourceType, resourceId: target.resourceId};
    }
});
const active = ref(true);
const groupKey = ref('');
const group = computed(() => state.groups[groupKey.value]);
const candidateQuery = ref('');
const candidates = ref<EntityAdministratorProfileOptionsContract>([]);
const candidateId = ref('');
const candidateError = shallowRef<Error | null>(null);
const candidateRetryAvailable = useReadRetry(() => candidateError.value);
const candidateRetryAt = useReadRetryAt(() => candidateError.value, candidateRetryAvailable);
const purpose = ref<PermissionAccessCandidatePurposeKind>('personalAdd');
const groupQualified = computed(() => !!group.value?.qualified && (!!group.value.baseline || !!state.snapshot.maintenance?.createGroup));
const candidateScopeAvailable = computed(() => purpose.value === 'group' ? groupQualified.value : !!state.snapshot.maintenance?.personalEntries);
const selectedEffective = shallowRef<NormalizedPermissionRecipientEditorContract | null>(null);
const confirmation = shallowRef<PermissionAccessMaintenanceConfirmation | null>(null);
const uncertainSubmission = shallowRef<PermissionAccessMaintenanceSubmitted | null>(null);
const consequence = shallowRef<PermissionConsequenceReview | null>(null);
const selectedRemedy = shallowRef<PermissionAccessRemedy | null>(null);
const uncertainRemedy = shallowRef<PermissionAccessRemedy | null>(null);
const registrationReview = shallowRef<NormalizedPermissionChangeReviewContract | null>(null);
const currentRemedyPresence = ref<boolean | null>(null);
const remedyLabels = {
    'packing-unassign': 'permissions.changeReview.leavePacking',
    'drivers-leave': 'permissions.changeReview.leaveRide',
    'drivers-remove-offer': 'permissions.changeReview.removeOffer',
    'activity-leave': 'permissions.changeReview.leaveActivity',
    'event-cancel-registration': 'permissions.changeReview.cancelRegistration',
} as const;
let candidateGeneration = 0;
let reviewGeneration = 0;
let searchTimer: ReturnType<typeof setTimeout> | undefined;
let searchPending = false;
onBeforeUnmount(retire);

/**
 * Give an already qualified effective result its local source labels.
 * A limited explanation says so without naming an upstream or private relationship. An empty visible
 * explanation means there was no explicit winning source and needs no extra text.
 */
function permissionSourceText(result?: NormalizedPermissionEffectivePairContract): string {
    const attribution = result?.attribution;
    if (attribution?.status === 'limited') return props.labels.sourceLimited;
    const messages = context.messages.value;
    return (attribution?.sources ?? []).map(source => {
        if (source.kind === 'audience') return props.labels.audiences[source.audience];
        if (source.kind === 'group') return source.name;
        return messages.t(source.kind === 'owner' ? 'permissions.sourceOwner' : 'permissions.sourcePersonal');
    }).join(', ');
}

// Machine drafts survive locale changes; localized read publication separately checks that read's own locale scope.
const current = computed(() => active.value && context.isCurrent(ownerScope)
    && props.snapshot.resource.resourceType === resource.resourceType && sameUuid(props.snapshot.resource.resourceId, resource.resourceId));
watch(() => [props.snapshot.resource.resourceType, props.snapshot.resource.resourceId], () => {
    if (!current.value) retire();
}, {flush: 'sync'});

/** Permanently retire captured callbacks and pending candidate publication on unmount or a resource transition. */
function retire(): void { active.value = false; clearTimeout(searchTimer); candidateGeneration++; }
const row = computed(() => state.rows[selected.value]);
const effectivePresentation = computed(() => new Map(state.snapshot.effective.map(result => [
    permissionPairKey(result.capability, result.responsibility),
    {value: result.value, source: permissionSourceText(result)},
])));
const dirty = computed(() => Object.values(state.rows).some(row => row.draft.dirty) || Object.keys(state.entries).length > 0
    || Object.values(state.groups).some(group => !group.baseline || group.remove || group.draft.dirty));
const awaitingAuthority = computed(() => !!confirmation.value || Object.values(state.rows).some(row => row.draft.awaitingAuthority)
    || Object.values(state.groups).some(group => group.draft.awaitingAuthority));
const conflict = computed(() => Object.values(state.rows).some(row => row.draft.dirty && (!row.present || row.draft.overlappingChanges))
    || Object.values(state.groups).some(group => group.draft.overlappingChanges || group.policy?.overlappingChanges
        || !group.qualified && (group.draft.dirty || group.remove))
    || (Object.keys(state.entries).length > 0 && !state.snapshot.maintenance?.personalEntries)
    || (Object.values(state.groups).some(group => !group.baseline) && !state.snapshot.maintenance?.createGroup));
const invalid = computed(() => Object.values(state.groups).some(group => !group.remove
    && (!group.draft.values.name.trim() || group.draft.values.name.length > 255)));

// Local selection and deliberate discard change no authority. Awaiting comparisons still block edits and Save.
const localActionsBlocked = computed(() => !current.value || command.pending.value || command.recovering.value || command.uncertain.value);
const policyBlocked = computed(() => !current.value || props.blocked || command.pending.value || command.recovering.value
    || command.uncertain.value || awaitingAuthority.value);
const blocked = computed(() => policyBlocked.value || !!linkEditor.value?.busy || !!inheritanceEditor.value?.busy);

// Dispatch locks disable controls, including during this review's own read. Only a changed draft or authority retires its result.
const reviewInput = computed(() => current.value && !awaitingAuthority.value && !conflict.value && !invalid.value && dirty.value
    ? JSON.stringify(props.maintenance ? state.maintenanceSubmission() : state.submission()) : null);
const currentConsequence = computed(() => consequence.value && consequence.value.input === reviewInput.value
    && context.isCurrent(consequence.value.scope, true) ? consequence.value : null);
const responsibilities = computed(() => [...new Set(presentedPairs.value.map(pair => pair.responsibility))]);
const canChangePolicy = computed(() => fullEditor || presentedPairs.value.some(pair => pair.editable)
    || !!(state.snapshot.maintenance?.personalEntries || state.snapshot.maintenance?.createGroup));
const presentedEffective = computed(() => selectedEffective.value?.effective.filter(pair =>
    isPermissionEditorChoiceVisible(resource.resourceType, pair.capability)));

// A distinct draft or localized scope needs its own review. Returning to the previous inputs does not revive it.
watch([reviewInput, () => context.locale.value, () => state.snapshot, () => frontendDocumentUrl(route.fullPath)], () => {
    reviewGeneration++;
    consequence.value = null;
    selectedRemedy.value = null;
    registrationReview.value = null;
}, {flush: 'sync'});
useDraftProtection({dirty: () => dirty.value, busy: () => command.pending.value,
    uncertain: () => command.uncertain.value, unknownMessage: 'draft.leaveUnknown'});
const unknownReview = useCommandReview(command, readForReview, {eligible: () => current.value, blocked: () => !current.value,

    /** Release only the exact inspected operation so a source remedy cannot discard an unrelated Access draft. */
    release() {
        if (uncertainRemedy.value) {
            uncertainRemedy.value = null;
            currentRemedyPresence.value = null;
        } else if (uncertainSubmission.value) {
            state.releaseUncertain(uncertainSubmission.value);
            uncertainSubmission.value = null;
        }
    }});

/** Use only admitted human names and caller-localized audience labels; policy IDs never become display names. */
function label(entry: NormalizedPermissionPolicyEntryContract): string {
    return entry.baseline.target.kind === 'audience' ? props.labels.audiences[entry.baseline.target.audience] : entry.name ?? '';
}

/** Reconcile an idle observer or the actual read returned to a pending rejected command. */
function receive(snapshot: NormalizedPermissionAccessEditorContract, scope: FrontendRequestScope = ownerScope,
    fromCommandRead = false): void {
    if (!current.value || !context.isCurrent(scope, true)) return;
    if (command.recovering.value || command.uncertain.value || awaitingAuthority.value) return;

    // The caller hands off the causal 412 read directly. Observer updates cannot supply that rejected command's authority.
    const pendingRejection = command.pending.value && command.outcome.value?.confirmation === 'rejected';
    if (fromCommandRead ? !pendingRejection : command.pending.value) return;
    if (state.receive(snapshot) && !state.rows[selected.value]) selected.value = Object.keys(state.rows)[0] ?? '';
}

// The mounted caller admits each new projection under the current resource and request scope.
watch(() => props.snapshot, snapshot => receive(snapshot, context.capture()), {flush: 'sync'});

/** Read actual authority through the existing recovery owner after confirmation or deliberate retry.
 * This callback starts a new read after the Save result, unlike a background observer that may predate commit.
 * Failed/obsolete reads leave confirmed presentation awaiting authority and never make the write repeatable. */
async function refresh(): Promise<void> {
    if (!current.value || command.pending.value || command.recovering.value) return;
    await recoverAccess(readCurrent, () => current.value, true);
}

/** Publish read feedback only within the actual command lifetime, localized scope and selected purpose. */
async function recoverAccess(read: FrontendRecoveryRead, ownsSelection: FrontendValueGetter<boolean>, refreshNotice = false): Promise<void> {
    let ownsRead: FrontendValueGetter<boolean> = () => false;
    const previousNotice = command.noticeRenewal.value;
    const previousError = command.errorRenewal.value;
    try {
        const refreshed = await command.recover(async (scope, isCurrentRead) => {

            // A retired locale, child, document or selection loses both result and error publication.
            ownsRead = () => isCurrentRead() && current.value && context.isCurrent(scope, true) && ownsSelection();
            await read(scope, ownsRead);
        }, false);

        // An actual refresh can clear only the unchanged feedback about this read.
        if (refreshNotice && refreshed && ownsRead()) {
            if (command.errorRenewal.value === previousError) command.clearRecoveredError('state.loadFailed');
            if (command.noticeRenewal.value === previousNotice && command.notice.value === 'state.savedRefreshFailed') command.notice.value = null;
        }
    } catch (failure) {
        if (failure instanceof ObsoleteRequestError || !ownsRead()) return;
        if (refreshNotice && awaitingAuthority.value) {
            if (command.noticeRenewal.value === previousNotice) command.setReadNotice('state.savedRefreshFailed', failure);
        } else if (command.errorRenewal.value === previousError) command.setReadError('state.loadFailed', failure);
    }
}

/** Read independent AD inventory and qualified detail without letting one actual Group denial poison other saved comparisons. */
async function readCurrent(scope: FrontendRequestScope, isCurrentRead: FrontendValueGetter<boolean>): Promise<void> {
    const read = props.read;
    const maintenance = props.maintenance;
    const snapshot = await read(scope);
    if (!isCurrentRead() || !current.value || !context.isCurrent(scope, true)
        || snapshot.resource.resourceType !== resource.resourceType || !sameUuid(snapshot.resource.resourceId, resource.resourceId)) throw new ObsoleteRequestError();
    const expected = new Set(snapshot.policies.flatMap(entry => entry.baseline.target.kind === 'group' ? [uuidKey(entry.baseline.target.groupId)] : []));
    const openGroupIds = [...new Set([...Object.values(state.groups).flatMap(group => group.baseline ? [group.baseline.groupId] : []),
        ...(confirmation.value?.result.createdGroupIds ?? [])].map(uuidKey))];
    const groupIds = openGroupIds.filter(id => expected.has(id));
    const results = maintenance ? await Promise.allSettled(groupIds.map(id => maintenance.readGroup(id, scope))) : [];
    if (!isCurrentRead() || !current.value || !context.isCurrent(scope, true)) throw new ObsoleteRequestError();

    // A withdrawn roster must disappear even if another selected Group has a recoverable read failure.
    for (const id of openGroupIds) if (!expected.has(id)) state.withdrawGroup(id);
    for (const [index, result] of results.entries()) {
        if (result.status === 'rejected' && isReadDenial(result.reason)) state.withdrawGroup(groupIds[index]!);
    }
    for (const result of results) if (result.status === 'rejected' && !isReadDenial(result.reason)) throw result.reason;
    state.receive(snapshot);
    for (const result of results) if (result.status === 'fulfilled') state.receiveGroup(result.value);
    if (confirmation.value) {
        state.completeMaintenanceRead(confirmation.value.submitted, confirmation.value.result);
        confirmation.value = null;
    }
}

/** Inspect the exact saved source owned by this unknown action before deliberate release. */
async function readForReview(scope = context.capture(), isCurrentRead: FrontendValueGetter<boolean> = () => current.value): Promise<void> {
    const remedy = uncertainRemedy.value;
    const operations = props.remedies;
    const previousError = command.errorRenewal.value;
    const stillCurrent = () => isCurrentRead() && current.value && context.isCurrent(scope, true)
        && (!remedy || uncertainRemedy.value === remedy && props.remedies === operations);
    try {
        if (remedy) {

            // The current own relationship is a saved fact. It cannot identify the result of an earlier request.
            if (!operations) throw new ObsoleteRequestError();
            const inspect = remedy.operation === 'event-cancel-registration'
                ? operations.registration?.inspect(remedy, scope) : operations.inspect(remedy, scope);
            if (!inspect) throw new ObsoleteRequestError();
            const present = await inspect;
            if (!stillCurrent()) throw new ObsoleteRequestError();
            currentRemedyPresence.value = present;
            if (command.errorRenewal.value === previousError) command.clearRecoveredError('state.loadFailed');
            return;
        }

        // The actual Access inventory can identify current policy and Group records.
        await readCurrent(scope, stillCurrent);
    } catch (failure) {

        // Unknown-outcome inspection must stay closed on retired reads and genuine failures alike.
        if (!stillCurrent()) throw new ObsoleteRequestError();
        if (remedy && !(failure instanceof ObsoleteRequestError) && command.errorRenewal.value === previousError) {
            command.setReadError('state.loadFailed', failure);
        }
        throw failure;
    }
}

/** Each deliberate unknown-outcome inspection needs its own successful current read. */
async function inspectUnknownCommand(): Promise<void> {
    currentRemedyPresence.value = null;
    unknownReview.inspected.value = false;
    await unknownReview.inspect();
}

/** Review the selected current policy without writing or granting a removed header; conflict choices remain explicit. */
function review(): void {
    if (blocked.value || !row.value?.present) return;
    row.value.draft.review();
}

/** Discard only the deliberately selected removed draft while no command owns its uncertain or pending outcome. */
function discardRemoved(): void {
    if (localActionsBlocked.value || !row.value || row.value.present) return;
    delete state.rows[selected.value];
    selected.value = Object.keys(state.rows)[0] ?? '';
}

/** Review the exact current draft through the same scoped read and feedback owner as other Access reads. */
async function reviewConsequences(): Promise<void> {
    const inputKey = reviewInput.value;
    if (!inputKey || blocked.value) return;
    const maintenance = props.maintenance;
    const generation = reviewGeneration;

    // Detach the complete submitted values before admission and fence publication to this exact draft generation.
    const submission = maintenance ? {kind: 'maintenance' as const, input: state.maintenanceSubmission(), operations: maintenance}
        : {kind: 'cells' as const, input: state.submission(), review: props.review};
    const ownsDraft = () => reviewGeneration === generation;
    await recoverAccess(async (scope, ownsRead) => {
        const report = submission.kind === 'maintenance' ? await submission.operations.review(submission.input, scope)
            : await submission.review(submission.input, scope);

        if (!ownsRead()) return;

        // A mixed draft distinguishes the people explicitly selected from the general Access changes.
        const policies = submission.input.policies;
        const personal = policies.some(policy => !('target' in policy) || policy.target.kind === 'personal');
        const general = policies.some(policy => 'target' in policy && policy.target.kind !== 'personal')
            || submission.kind === 'maintenance' && submission.input.groups.length > 0;
        consequence.value = {report, input: inputKey, scope, mixedPersonal: personal && general,
            informational: policies.some(policy => 'target' in policy && policy.target.kind === 'audience')};
    }, ownsDraft);
}

/** Submit a separately confirmed current review once. The server still compares actual material consequences. */
async function save(): Promise<void> {
    const reviewed = currentConsequence.value;
    if (blocked.value || !reviewed) return;
    const document = resourceDocument();
    const {reviewToken, prospectiveGroupIds} = reviewed.report;
    const acknowledgement = {reviewToken, prospectiveGroupIds: [...prospectiveGroupIds]};
    consequence.value = null;

    // Both human Save forms send the same acknowledgement and preserve their established confirmation ownership.
    const maintenance = props.maintenance;
    if (maintenance) {
        const input = state.maintenanceSubmission();
        const submitted = state.captureMaintenance();
        uncertainSubmission.value = submitted;
        unknownReview.inspected.value = false;
        const result = await command.run(scope => maintenance.save(input, acknowledgement, scope), false, true, {success: 'permissions.updated'});
        if (result && current.value) {
            uncertainSubmission.value = null;
            state.confirmMaintenance(submitted);
            confirmation.value = {submitted, result};
            await refreshAfterSave(document);
        } else if (!command.uncertain.value) uncertainSubmission.value = null;
        return;
    }
    const input = state.submission();
    const submitted = state.capture();
    const result = await command.run(scope => props.save(input, acknowledgement, scope), false, false, {success: 'permissions.updated'});

    // Confirmed saved values survive a failed refresh. Only an actual later completed read can restore authority.
    if (result && current.value) {
        state.confirm(submitted);
        await refreshAfterSave(document);
    }
}

/** Recheck the same page's ordinary admission after a confirmed Save and independently refresh Access authority. */
async function refreshAfterSave(document: string): Promise<void> {

    // Join an already pending Session read before dispatching. Its owner retains any failure and recovery state.
    if (!context.mayRead(ownerScope) && context.sessionRead.value.pending) {
        await context.refreshSession().catch(() => { /* The Session owner presents its own failure. */ });
    }
    if (current.value && context.mayRead(ownerScope) && resourceDocument() === document) emit('saved', 'access');
    await refresh();
}

/** Canonicalize only this resource's path UUID when comparing the current document and its view. */
function resourceDocument(): string {
    const segments = route.path.split('/');
    const position = segments.findIndex(segment => sameUuid(segment, resource.resourceId));
    if (position !== -1) segments[position] = uuidKey(resource.resourceId);
    return frontendDocumentUrl(segments.join('/') + route.fullPath.slice(route.path.length));
}

/** A remedy is usable only when its corresponding real prepared source adapter is supplied by the host. */
function hasRemedyAdapter(option: NormalizedPermissionReviewRemedyContract): option is PermissionAccessRemedy {
    return Boolean(props.remedies && ('itemId' in option || option.operation === 'event-cancel-registration' && props.remedies.registration));
}

/** Hand the currently reviewed exact invoice to its existing Finance confirmation, without dispatching a write. */
function openFinanceRemedy(option: NormalizedPermissionReviewInvoiceRemedyContract): void {
    const review = currentConsequence.value;
    const finance = props.remedies?.finance;
    if (blocked.value || !review || !context.isCurrent(review.scope, true) || !finance?.canOpenFinanceReview(option)) return;
    finance.openFinanceReview({...option, resource: {...option.resource}}, review.scope, () => {
        if (!current.value || currentConsequence.value !== review) return;
        consequence.value = null;
        void reviewConsequences();
    });
}

/** Capture the chosen current source. Cancellation has its own Event consequences and acknowledgement. */
async function selectRemedy(option: PermissionAccessRemedy): Promise<void> {
    const review = currentConsequence.value;
    if (blocked.value || !review) return;
    const selected = {...option, resource: {...option.resource}};
    selectedRemedy.value = selected;
    registrationReview.value = null;
    if (selected.operation !== 'event-cancel-registration') return;
    const operations = props.remedies?.registration;
    if (!operations) return;

    // Reuse the existing read lifetime so a stale locale, draft or selection cannot publish this confirmation.
    const stillSelected = () => selectedRemedy.value === selected && currentConsequence.value === review && props.remedies?.registration === operations;
    await recoverAccess(async (scope, ownsRead) => {
        const report = await operations.review(selected, scope);
        if (ownsRead()) registrationReview.value = report;
    }, stillSelected);
}

/** Match the original presented operation, typed resource and optional item before independently applying it. */
function sameRemedy(option: NormalizedPermissionReviewRemedyContract, selected: PermissionAccessRemedy): boolean {
    if (option.operation !== selected.operation || option.resource.resourceType !== selected.resource.resourceType
        || !sameUuid(option.resource.resourceId, selected.resource.resourceId)) return false;
    return 'itemId' in selected ? 'itemId' in option && sameUuid(option.itemId, selected.itemId) : true;
}

/** Confirm a currently presented remedy independently of the unsaved policy draft. */
async function applyRemedy(): Promise<void> {
    const reviewed = currentConsequence.value;
    const remedy = selectedRemedy.value;
    const operations = props.remedies;
    const registration = registrationReview.value;
    if (blocked.value || !reviewed || !remedy || !operations
        || remedy.operation === 'event-cancel-registration' && (!registration || !operations.registration)
        || !reviewed.report.contributions.some(entry => entry.remedies.some(option => sameRemedy(option, remedy)))) return;
    const document = frontendDocumentUrl(route.fullPath);

    // Retire the comparison before committing the source action. Keep the initiating draft and its causal purpose.
    selectedRemedy.value = null;
    registrationReview.value = null;
    consequence.value = null;
    uncertainRemedy.value = remedy;
    currentRemedyPresence.value = null;
    unknownReview.inspected.value = false;
    const result = await command.run(scope => remedy.operation === 'event-cancel-registration'
        ? operations.registration!.apply(remedy, {reviewToken: registration!.reviewToken, prospectiveGroupIds: registration!.prospectiveGroupIds}, scope)
        : operations.apply(remedy, scope), false, true);

    // A successful source action gets a new preview, while uncertain delivery requires actual source inspection first.
    if (!command.uncertain.value) uncertainRemedy.value = null;
    if (result && context.isCurrent(reviewed.scope, true) && frontendDocumentUrl(route.fullPath) === document) await reviewConsequences();
}

/** Keep search purpose bound to the actual reviewed Group and proposed cells; text edits clear any prior stable choice. */
function candidatePurpose(): NormalizedPermissionCandidatePurposeContract {
    if (purpose.value === 'personalAdd') return {kind: 'personalAdd'};
    const selected = group.value;
    if (!selected) throw new Error('Select a Group first');
    const draft = selected.baseline ? state.rows[groupKey.value]?.draft : selected.policy;
    return {kind: 'group', ...(selected.baseline ? {groupId: selected.baseline.groupId} : {}),
        changes: state.snapshot.pairs.flatMap(pair => {
            const value = draft?.patch[permissionPairKey(pair.capability, pair.responsibility)];
            return value === undefined ? [] : [{capability: pair.capability, responsibility: pair.responsibility, value}];
        })};
}

/** Debounced candidate publication is fenced by actor, mount, locale, exact query and actual maintenance purpose. */
async function searchCandidates(): Promise<void> {
    if (!searchPending || !props.maintenance || blocked.value || !candidateRetryAvailable.value) return;
    searchPending = false;
    const generation = candidateGeneration;
    const query = candidateQuery.value;
    if (!query.trim() || !candidateScopeAvailable.value) return;
    const captured = candidatePurpose();
    const maintenance = props.maintenance;
    await recoverAccess(async (scope, ownsRead) => {
        try {
            const result = await maintenance.candidates(captured, query, scope);
            if (ownsRead() && candidateScopeAvailable.value) {
                candidates.value = result;
                candidateError.value = null;
            }
        } catch (failure) {
            if (!ownsRead() || !candidateScopeAvailable.value || failure instanceof ObsoleteRequestError) return;

            // A confirmed denial withdraws choices for this search. The text remains local input.
            if (isReadDenial(failure)) {
                candidates.value = [];
                candidateId.value = '';
            }
            candidateError.value = failure instanceof Error ? failure : new Error('The permission candidate search failed.');
        }
    }, () => generation === candidateGeneration);
}

/** Deliberately recheck the same current search after a failure and its server-provided cooldown. */
function retryCandidates(): void {
    if (blocked.value || !candidateError.value || !candidateQuery.value.trim() || !candidateScopeAvailable.value || !candidateRetryAvailable.value) return;
    searchPending = true;
    void searchCandidates();
}

/** Clear the stable selected identity before debouncing a different query, Group, purpose or proposed carried policy. */
function invalidateCandidates(): void {
    candidateGeneration++;
    candidateId.value = '';
    candidates.value = [];
    if (candidateRetryAvailable.value) candidateError.value = null;
    clearTimeout(searchTimer);
    searchPending = candidateScopeAvailable.value && !!candidateQuery.value.trim();
    searchTimer = searchPending ? setTimeout(() => {
        searchTimer = undefined;
        void searchCandidates();
    }, 300) : undefined;
}
watch([candidateQuery, purpose, groupKey, candidateScopeAvailable,
    () => JSON.stringify(group.value?.policy?.patch ?? state.rows[groupKey.value]?.draft.patch ?? {})], invalidateCandidates);
watch(blocked, pending => { if (!pending && searchPending && searchTimer === undefined) void searchCandidates(); });

/** Fetch a real selected personal baseline before preparing Add; guest identities are never obtained through global search. */
async function selectCandidate(): Promise<void> {
    const selected = candidates.value.find(candidate => candidate.profileId === candidateId.value);
    if (blocked.value || !props.maintenance || !selected || !candidateScopeAvailable.value) return;
    if (purpose.value === 'group') {
        state.setMember(groupKey.value, {id: selected.profileId, name: selected.name}, true);
        candidateQuery.value = '';
        return;
    }
    const maintenance = props.maintenance;
    const generation = candidateGeneration;
    await recoverAccess(async (scope, ownsRead) => {

        // Stage an Add only after the selected account's current editable baseline is available.
        const baseline = await maintenance.readPolicy({kind: 'personal', profileId: selected.profileId}, scope);
        if (ownsRead()) {
            selectedEffective.value = null;
            selectPersonalBaseline(baseline, selected.name);
        }
    }, () => generation === candidateGeneration && selected.profileId === candidateId.value);
}

/** Publish one actual selected baseline while retaining other independent unsaved policy drafts. */
function selectPersonalBaseline(baseline: NormalizedPermissionPolicyBaselineContract, name: string): void {
    selected.value = state.selectPersonal(baseline, name);
    candidateQuery.value = '';
}

/** Complete rosters are loaded only by their qualified reader; a denied read leaves the existing count-only policy untouched. */
async function editGroup(): Promise<void> {
    const target = row.value?.entry.baseline.target;
    if (blocked.value || !props.maintenance || target?.kind !== 'group') return;
    const maintenance = props.maintenance;
    await recoverAccess(async (scope, ownsRead) => {

        // Open a roster draft only for the still-selected Group with a complete qualified response.
        try {
            const baseline = await maintenance.readGroup(target.groupId, scope);
            if (ownsRead()) {
                groupKey.value = state.receiveGroup(baseline);
                purpose.value = 'group';
            }
        } catch (failure) {
            if (ownsRead() && isReadDenial(failure)) state.withdrawGroup(target.groupId);
            throw failure;
        }
    }, () => row.value?.entry.baseline.target === target);
}

/** The backend derives the selected existing header's account branch; the actor never borrows that recipient's authority. */
async function inspectSelected(): Promise<void> {
    const target = row.value?.entry.baseline.target;
    if (blocked.value || !props.maintenance || target?.kind !== 'personal' || !row.value?.entry.baseline.exists) return;
    const maintenance = props.maintenance;
    await recoverAccess(async (scope, ownsRead) => {
        const result = await maintenance.readRecipient(target.profileId, scope);
        if (ownsRead()) selectedEffective.value = result;
    }, () => row.value?.entry.baseline.target === target);
}
watch(selected, () => { selectedEffective.value = null; });

const retainedDraft = computed(() => dirty.value || !!linkEditor.value?.dirty || !!inheritanceEditor.value?.dirty);
const retainedComparison = computed(() => awaitingAuthority.value || !!linkEditor.value?.awaiting || !!inheritanceEditor.value?.awaiting);
defineExpose({dirty: retainedDraft, awaitingAuthority: retainedComparison, receive, refresh});
</script>

<template>
    <section v-if="current">
        <template v-if="command.uncertain.value && (maintenanceLabels || uncertainRemedy)">
            <ActionButton :disabled="command.pending.value || command.recovering.value" data-permission-inspect @click="inspectUnknownCommand">{{ labels.review }}</ActionButton>
            <p v-if="currentRemedyPresence !== null" role="status">
                {{ context.messages.value.t(currentRemedyPresence ? 'permissions.changeReview.remedyPresent' : 'permissions.changeReview.remedyAbsent') }}
            </p>
            <ActionButton :disabled="!unknownReview.inspected.value || command.recovering.value" data-permission-acknowledge @click="unknownReview.acknowledge">
                {{ maintenanceLabels?.acknowledge ?? context.messages.value.t('permissions.changeReview.acknowledge') }}
            </ActionButton>
        </template>
        <template v-if="maintenance && maintenanceLabels">
            <ActionButton v-if="state.snapshot.maintenance?.personalEntries" :disabled="blocked" @click="purpose = 'personalAdd'">
                {{ maintenanceLabels.addPerson }}
            </ActionButton>
            <ActionButton v-if="state.snapshot.maintenance?.createGroup" :disabled="blocked" @click="groupKey = state.createGroup(); purpose = 'group'">
                {{ maintenanceLabels.createGroup }}
            </ActionButton>
            <div v-if="candidateScopeAvailable">
                <label>{{ maintenanceLabels.search }}<input v-model="candidateQuery" :disabled="blocked" data-permission-search></label>
                <label>{{ maintenanceLabels.selectPerson }}
                    <select v-model="candidateId" :disabled="blocked" data-permission-candidate>
                        <option value=""></option>
                        <option v-for="candidate in candidates" :key="candidate.profileId" :value="candidate.profileId">
                            {{ candidate.name }} ({{ candidate.username }})
                        </option>
                    </select>
                </label>
                <ActionButton :disabled="blocked || !candidateId" @click="selectCandidate">
                    {{ purpose === 'group' ? maintenanceLabels.addMember : maintenanceLabels.addPerson }}
                </ActionButton>
                <StatusNotice v-if="candidateError && candidateQuery.trim()" kind="warning" :read-error="candidateError" :retry-at="candidateRetryAt">
                    {{ context.messages.value.t(isReadDenial(candidateError) ? 'state.forbidden' : 'state.loadFailed') }}
                    <ActionButton :disabled="blocked || !candidateRetryAvailable" @click="retryCandidates">
                        {{ context.messages.value.t('common.retry') }}
                    </ActionButton>
                </StatusNotice>
            </div>
            <fieldset v-if="group" :disabled="blocked || !groupQualified" data-permission-group>
                <legend>{{ maintenanceLabels.group }}</legend>
                <label v-if="fullEditor || groupQualified">{{ maintenanceLabels.name }}<input v-model="group.draft.values.name" maxlength="255" required></label>
                <p v-else>{{ maintenanceLabels.name }} — {{ group.draft.values.name }}</p>
                <ul v-if="groupQualified">
                    <li v-for="member in group.members.filter(member => JSON.parse(group!.draft.values.members).includes(member.id.toLowerCase()))" :key="member.id">
                        {{ member.name }}
                        <ActionButton @click="state.setMember(groupKey, member, false)">{{ maintenanceLabels.removeMember }}</ActionButton>
                    </li>
                </ul>
                <template v-if="group.policy">
                    <label v-for="pair in presentedPairs" :key="permissionPairKey(pair.capability, pair.responsibility)">
                        <PermissionCapabilityText :capability="pair.capability" :resource-type="resource.resourceType"
                            :responsibility-label="labels.responsibilities[pair.responsibility]" />
                        <select v-if="fullEditor || groupQualified && pair.editable"
                            v-model="group.policy.values[permissionPairKey(pair.capability, pair.responsibility)]" :disabled="!pair.editable">
                            <option v-for="value in permissionLocalValues" :key="value" :value="value">{{ labels.values[value] }}</option>
                        </select>
                        <span v-else class="d-block">{{ labels.values[group.policy.values[permissionPairKey(pair.capability, pair.responsibility)]] }}</span>
                    </label>
                </template>
                <template v-if="fullEditor || groupQualified">
                    <div v-for="field in group.draft.conflicts" :key="field">
                        <label>{{ field === 'name' ? maintenanceLabels.name : maintenanceLabels.members }}
                            <select v-model="group.draft.choices[field]">
                                <option value="mine">{{ context.messages.value.t('draft.mine') }}</option>
                                <option value="current">{{ context.messages.value.t('draft.current') }}</option>
                            </select>
                        </label>
                    </div>
                    <ActionButton v-if="group.draft.overlappingChanges" @click="group.draft.review()">{{ labels.review }}</ActionButton>
                </template>
                <ActionButton v-if="group.baseline && (fullEditor || groupQualified)" :disabled="state.rows[groupKey]?.draft.dirty || group.draft.dirty"
                    @click="group.remove = !group.remove">{{ group.remove ? maintenanceLabels.cancel : maintenanceLabels.deleteGroup }}</ActionButton>
            </fieldset>
            <ActionButton v-if="group && (!group.baseline || !group.qualified)" :disabled="localActionsBlocked" @click="delete state.groups[groupKey]; groupKey = ''">
                {{ labels.discard }}
            </ActionButton>
        </template>
        <label class="form-label">
            {{ labels.policies }}
            <select v-model="selected" class="form-select" :disabled="localActionsBlocked">
                <option v-for="(entry, key) in state.rows" :key="key" :value="key">{{ label(entry.entry) }}</option>
            </select>
        </label>
        <template v-if="row">
            <template v-if="maintenance && maintenanceLabels">
                <ActionButton v-if="row.entry.baseline.target.kind === 'group'" :disabled="blocked" @click="editGroup">{{ maintenanceLabels.editGroup }}</ActionButton>
                <ActionButton v-if="row.entry.baseline.target.kind === 'personal' && state.snapshot.maintenance?.personalEntries"
                    :disabled="blocked || row.draft.dirty" @click="state.entries[selected] === 'remove' ? delete state.entries[selected] : state.removePersonal(selected)">
                    {{ state.entries[selected] === 'remove' ? maintenanceLabels.cancel : maintenanceLabels.removePerson }}
                </ActionButton>
                <ActionButton v-if="row.entry.baseline.target.kind === 'personal' && row.entry.baseline.exists" :disabled="blocked" @click="inspectSelected">
                    {{ maintenanceLabels.selectedEffective }}
                </ActionButton>
                <p v-if="selectedEffective?.controlled === false">{{ context.messages.value.t('permissions.sourceDetached') }}</p>
                <ul v-else-if="selectedEffective">
                    <li v-for="pair in presentedEffective" :key="permissionPairKey(pair.capability, pair.responsibility)">
                        <PermissionCapabilityText :capability="pair.capability" :resource-type="resource.resourceType"
                            :responsibility-label="labels.responsibilities[pair.responsibility]" />
                        {{ labels.effective[pair.value] }}
                        <small v-if="permissionSourceText(pair)">{{ permissionSourceText(pair) }}</small>
                    </li>
                </ul>
            </template>
            <p v-if="row.entry.memberCount !== null">{{ labels.memberCount(row.entry.memberCount) }}</p>
            <p v-if="!row.present" role="status">{{ labels.removed }}</p>
            <details v-for="responsibility in responsibilities" :key="responsibility" :open="responsibility === 'use'">
                <summary>{{ labels.responsibilities[responsibility] }}</summary>
                <div v-for="pair in presentedPairs.filter(pair => pair.responsibility === responsibility)"
                    :key="permissionPairKey(pair.capability, pair.responsibility)" class="mb-3">
                    <label v-if="fullEditor || row.present && pair.editable" class="form-label">
                        {{ pair.label }} — {{ labels.local }}
                        <select v-model="row.draft.values[permissionPairKey(pair.capability, pair.responsibility)]"
                            class="form-select" :disabled="blocked || !row.present || !pair.editable">
                            <option v-for="value in permissionLocalValues" :key="value" :value="value">{{ labels.values[value] }}</option>
                        </select>
                    </label>
                    <p v-else>{{ pair.label }} — {{ labels.local }}:
                        {{ labels.values[row.draft.values[permissionPairKey(pair.capability, pair.responsibility)]] }}
                    </p>
                    <p class="small">{{ pair.help }}</p>
                    <p class="small">{{ labels.yourEffective }}:
                        {{ labels.effective[effectivePresentation.get(permissionPairKey(pair.capability, pair.responsibility))?.value ?? 'unavailable'] }}
                    </p>
                    <p v-if="effectivePresentation.get(permissionPairKey(pair.capability, pair.responsibility))?.source" class="small">
                        {{ effectivePresentation.get(permissionPairKey(pair.capability, pair.responsibility))?.source }}
                    </p>
                    <label v-if="row.draft.conflicts.includes(permissionPairKey(pair.capability, pair.responsibility))">
                        {{ pair.label }}
                        <select v-model="row.draft.choices[permissionPairKey(pair.capability, pair.responsibility)]" :disabled="blocked">
                            <option value="mine">{{ context.messages.value.t('draft.mine') }}</option>
                            <option value="current">{{ context.messages.value.t('draft.current') }}</option>
                        </select>
                    </label>
                </div>
            </details>
            <ActionButton v-if="row.draft.overlappingChanges" :disabled="blocked" @click="review">{{ labels.review }}</ActionButton>
            <ActionButton v-if="!row.present" :disabled="localActionsBlocked" @click="discardRemoved">{{ labels.discard }}</ActionButton>
            <ActionButton v-if="awaitingAuthority" :disabled="!current || command.pending.value || command.recovering.value"
                @click="refresh">{{ labels.refresh }}</ActionButton>
        </template>
        <PermissionChangeReview v-if="currentConsequence" :report="currentConsequence.report" :presentation="consequences"
            :effective-labels="labels.effective" :responsibility-labels="labels.responsibilities" :informational="currentConsequence.informational"
            :mixed-personal="currentConsequence.mixedPersonal" :audience-labels="labels" :audience-resource-type="resource.resourceType">
            <template v-if="remedies" #remedies="{options}">
                <template v-for="option in options" :key="option.operation">
                    <ActionButton v-if="hasRemedyAdapter(option)" :disabled="blocked || !!selectedRemedy" data-permission-remedy
                        @click="selectRemedy(option)">{{ context.messages.value.t(remedyLabels[option.operation]) }}</ActionButton>
                    <ActionButton v-else-if="'invoiceId' in option && remedies.finance?.canOpenFinanceReview(option)"
                        :disabled="blocked || !!selectedRemedy" @click="openFinanceRemedy(option)">
                        {{ context.messages.value.t(option.operation === 'invoice-retract' ? 'finance.retractInvoice' : 'common.close') }}
                    </ActionButton>
                </template>
            </template>
        </PermissionChangeReview>
        <template v-if="currentConsequence">
            <div v-if="selectedRemedy" role="group" class="my-2">
                <p>{{ context.messages.value.t('permissions.changeReview.confirmRemedy') }}</p>
                <PermissionChangeReview v-if="registrationReview" :report="registrationReview" :presentation="consequences"
                    :effective-labels="labels.effective" :responsibility-labels="labels.responsibilities" />
                <ActionButton :disabled="blocked || selectedRemedy.operation === 'event-cancel-registration' && !registrationReview"
                    data-permission-remedy-confirm @click="applyRemedy">
                    {{ context.messages.value.t(remedyLabels[selectedRemedy.operation]) }}
                </ActionButton>
                <ActionButton :disabled="blocked" data-permission-remedy-cancel @click="selectedRemedy = registrationReview = null">
                    {{ context.messages.value.t('common.cancel') }}
                </ActionButton>
            </div>
            <template v-else>
                <ActionButton :disabled="blocked" data-permission-review-cancel @click="consequence = null">{{ context.messages.value.t('common.cancel') }}</ActionButton>
                <ActionButton :disabled="blocked" :pending="command.pending.value" data-permission-review-confirm @click="save">{{ labels.save }}</ActionButton>
            </template>
        </template>
        <ActionButton v-else-if="canChangePolicy && !command.uncertain.value" :disabled="blocked || !reviewInput" :pending="command.recovering.value"
            data-permission-review-request @click="reviewConsequences">{{ labels.review }}</ActionButton>
        <PreparedPermissionLinks v-if="current && linkResource" ref="linkEditor" :resource="linkResource"
            :pairs="state.snapshot.pairs" :responsibilities="labels.responsibilities" :blocked="policyBlocked || !!inheritanceEditor?.busy" />
        <PreparedPermissionInheritance v-if="current && inheritanceResource" ref="inheritanceEditor"
            :resource="inheritanceResource" :pairs="state.snapshot.pairs" :presentation="consequences" :labels="labels"
            :blocked="policyBlocked || !!linkEditor?.busy" :refresh-access="refresh" />
    </section>
</template>
