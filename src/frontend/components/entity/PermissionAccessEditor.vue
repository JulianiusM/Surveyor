<script setup lang="ts">
/** Prepared normalized Access presentation, composed with the existing draft and command owners.
 * Server snapshots determine visible policies and editable tuples. Selection keeps each unsaved local draft;
 * exact local values and the actor's effective result remain separate. The prepared caller supplies actual
 * read/save adapters and locale wording; this component mounts no active legacy route or replacement engine. */
import type {PermissionAccessEditorProps, PermissionAccessMaintenanceConfirmation, PermissionAccessCandidatePurposeKind,
    PermissionAccessMaintenanceSubmitted, PermissionConsequenceReview} from '../../../types/browser/FrontendPermissionTypes';
import type {CollectionPageDirection, FrontendEditorEmits} from '../../../types/browser/FrontendComponentTypes';
import type {NormalizedPermissionAccessEditorContract, NormalizedPermissionPolicyEntryContract,
    EntityAdministratorProfileOptionsContract, NormalizedPermissionCandidatePurposeContract,
    NormalizedPermissionRecipientEditorContract, NormalizedPermissionPolicyBaselineContract,
    NormalizedPermissionEffectivePairContract} from '../../../types/shared/ApiSchemas';
import type {FrontendRecoveryRead, FrontendRequestScope, FrontendValueGetter} from '../../../types/browser/FrontendUiTypes';
import {computed, nextTick, onBeforeUnmount, reactive, ref, shallowRef, useId, watch} from 'vue';
import {useRoute} from 'vue-router';
import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';
import {isPermissionEditorChoiceVisible, permissionText, retainsFullPermissionEditor} from '../../../common/localization/permissionLabels';
import {frontendDocumentUrl} from '../../../common/lib/frontendIdentity';
import {useFrontend} from '../../app/context';
import {PermissionAccessDrafts, permissionAccessTargetKey} from '../../composables/entity/permissionAccessDraft';
import {useDraftProtection, useCommandReview} from '../../composables/commands/command';
import {useReadRetry, useReadRetryAt} from '../../composables/commands/feedback';
import {ObsoleteRequestError} from '../../app/transport/errors';
import {isReadDenial} from '../../app/transport/transport';
import {sameUuid, uuidKey} from '../../../common/lib/uuid';
import ActionButton from '../feedback/ActionButton.vue';
import StatusNotice from '../feedback/StatusNotice.vue';
import FormField from '../forms/FormField.vue';
import AppTabList from '../navigation/AppTabList.vue';
import CollectionPagination from '../navigation/CollectionPagination.vue';
import PreparedPermissionLinks from './PreparedPermissionLinks.vue';
import PreparedPermissionInheritance from './PreparedPermissionInheritance.vue';
import SettingsFooterActions from './SettingsFooterActions.vue';
import PermissionChangeReview from '../permissions/PermissionChangeReview.vue';
import {usePermissionRemedyReview} from '../../composables/entity/permissionRemedyReview';
import PermissionRemedyControls from '../permissions/PermissionRemedyControls.vue';
import PermissionDraftActions from '../permissions/PermissionDraftActions.vue';
import PermissionActionSummary from '../permissions/PermissionActionSummary.vue';
import PermissionAudienceGuide from '../permissions/PermissionAudienceGuide.vue';
import PermissionPolicyRules from '../permissions/PermissionPolicyRules.vue';
import type {PermissionAccessDraftValues} from '../../../types/browser/FrontendPermissionTypes';
import type {NormalizedPermissionLocalValueContract, NormalizedPermissionPairContract} from '../../../types/shared/ApiSchemas';

const props = defineProps<PermissionAccessEditorProps>();
const emit = defineEmits<Pick<FrontendEditorEmits, 'saved'>>();
const context = useFrontend();
const fieldId = useId();
const route = useRoute();
const ownerScope = context.capture();
const resource = {...props.snapshot.resource};
const state = reactive(new PermissionAccessDrafts(props.snapshot));
const fullEditor = retainsFullPermissionEditor(resource.resourceType);
const presentedPairs = computed(() => state.snapshot.pairs.filter(pair => isPermissionEditorChoiceVisible(resource.resourceType, pair.capability)).map(pair => ({...pair,
    ...permissionText(pair.capability, context.messages.value.t, resource.resourceType),
})));
const selected = ref(Object.keys(state.rows)[0] ?? '');
const targetKeys = computed(() => [...new Set([...Object.keys(state.rows), ...Object.keys(state.groups)])]);
const panel = ref(targetKind(selected.value) ?? 'audience');
const linksVisited = ref(false);
const eventAccessVisited = ref(false);
const recipientSelections = new Map<string, string>([[panel.value, selected.value]]);
const peopleQuery = ref('');
const peoplePage = ref(0);
const peoplePageSize = 12;

/** Link each translated Access task to its own persistent panel within the Settings navigation. */
const panelTabs = computed(function accessTaskTabs() {
    const {t} = context.messages.value;
    const tabs = [
        {key: 'audience', label: t('permissions.accessEditor.audiences')},
        {key: 'group', label: t('permissions.accessEditor.groups')},
        {key: 'personal', label: t('permissions.accessEditor.people')},
    ];

    // A first-class Links task exists only when Settings supplies the matching private link resource.
    if (props.linkResource) {
        tabs.push({key: 'links', label: t('permissions.links.title')});
    }
    if (inheritanceResource.value) {
        tabs.push({key: 'event-access', label: t('permissions.eventAccess.title')});
    }
    return tabs.map(tab => ({...tab, id: `${fieldId}-${tab.key}-tab`, controls: `${fieldId}-${tab.key}-panel`}));
});
const managingRecipients = computed(() => isRecipientPanel(panel.value));
const inactiveRecipientTabs = computed(() => panelTabs.value.filter(tab => isRecipientPanel(tab.key) && tab.key !== panel.value));
const eligibleRecipients = computed(() => {
    const keys = targetKeys.value.filter(key => targetKind(key) === panel.value);
    if (panel.value !== 'personal') return keys;

    // Search only the already admitted header names. Account discovery is a separate protected action.
    const fold = (value: string) => value.normalize('NFC').toLocaleLowerCase(context.locale.value);
    const query = fold(peopleQuery.value.trim());
    const name = (key: string) => state.rows[key]?.entry.name ?? '';
    return keys.filter(key => fold(name(key)).includes(query))
        .sort((first, second) => name(first).localeCompare(name(second), context.locale.value) || first.localeCompare(second));
});
const visibleRecipients = computed(() => panel.value === 'personal'
    ? eligibleRecipients.value.slice(peoplePage.value * peoplePageSize, (peoplePage.value + 1) * peoplePageSize)
    : eligibleRecipients.value);
const selectedPersonOutsideResults = computed(() => panel.value === 'personal' && !!selected.value && !visibleRecipients.value.includes(selected.value));
watch(peopleQuery, () => { peoplePage.value = 0; }, {flush: 'sync'});
watch(eligibleRecipients, keys => {
    if (panel.value === 'personal') peoplePage.value = Math.min(peoplePage.value, Math.max(0, Math.ceil(keys.length / peoplePageSize) - 1));
});
const command = props.command;
const linkEditor = ref<InstanceType<typeof PreparedPermissionLinks> | null>(null);
const inheritanceEditor = ref<InstanceType<typeof PreparedPermissionInheritance> | null>(null);
const policyRules = ref<InstanceType<typeof PermissionPolicyRules>>();
const pendingSection = ref<HTMLDetailsElement>();

/** Only linked-tool types support the optional editor; the target contains no Event information. */
const inheritanceResource = computed(function optionalInheritanceTarget() {
    const target = props.linkResource;

    // Event can supply the relationship, but only an actual child can receive its optional choices.
    if (props.inheritanceAttached !== false && state.snapshot.pairs.some(pair => pair.optionalInheritance)
        && (target?.resourceType === 'activity' || target?.resourceType === 'packing' || target?.resourceType === 'drivers')) {
        return {resourceType: target.resourceType, resourceId: target.resourceId};
    }
});
watch(inheritanceResource, target => {
    if (target || !eventAccessVisited.value) return;

    // A departed event cannot keep an empty active tab or revive an older source its next time here.
    eventAccessVisited.value = false;
    if (panel.value === 'event-access') {
        panel.value = targetKind(selected.value) ?? 'audience';
        selectAvailableDraft();
        void focusField(panel.value + '-tab');
    }
});
const active = ref(true);
const group = computed(() => state.groups[selected.value]);
const admittedRoster = ref('');
const candidateQuery = ref('');
const candidates = shallowRef<EntityAdministratorProfileOptionsContract>();
const selectingCandidate = ref('');
const candidateBusy = ref(false);
const candidateError = shallowRef<Error | null>(null);
const candidateRetryAvailable = useReadRetry(() => candidateError.value);
const candidateRetryAt = useReadRetryAt(() => candidateError.value, candidateRetryAvailable);
const purpose = ref<PermissionAccessCandidatePurposeKind>();
const groupQualified = computed(() => !!group.value?.qualified && (group.value.baseline
    ? admittedRoster.value === selected.value : !!state.snapshot.maintenance?.createGroup));
const candidateScopeAvailable = computed(() => purpose.value === 'group' ? groupQualified.value && !group.value?.remove
    : purpose.value === 'personalAdd' && !!state.snapshot.maintenance?.personalEntries);
const groupMembers = computed(selectedGroupMembers);
const offeredCandidates = computed(eligibleCandidates);
const deniedRoster = ref('');
const selectedEffective = shallowRef<NormalizedPermissionRecipientEditorContract | null>(null);
const recipientCheckOpen = ref(false);
const recipientCheckPending = ref(false);
const confirmation = shallowRef<PermissionAccessMaintenanceConfirmation | null>(null);
const uncertainSubmission = shallowRef<PermissionAccessMaintenanceSubmitted | null>(null);
const consequence = shallowRef<PermissionConsequenceReview | null>(null);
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

/** Explain only the distinction carried by the admitted winning-source evidence. */
function effectiveLabel(pair: NormalizedPermissionEffectivePairContract): string {
    if (pair.value === 'allow') return props.labels.effective.allow;
    const {t} = context.messages.value;
    if (pair.attribution?.status !== 'visible') return t('permissions.accessEditor.effectiveUnavailable');
    return t(pair.attribution.sources?.length ? 'permissions.accessEditor.effectiveDenied' : 'permissions.accessEditor.effectiveNotGranted');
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
const policy = computed(() => row.value?.draft ?? group.value?.policy);
const editablePolicyPairs = computed(() => presentedPairs.value.map(pair => ({...pair,
    editable: pair.editable && !!policy.value?.baseline.editableFields.includes(permissionPairKey(pair.capability, pair.responsibility)),
})));
const savedChoices = computed(() => {
    if (!row.value?.present || policy.value?.awaitingAuthority) return null;

    // The saved inventory supplies the current recorded settings even while the draft reconciles a conflict.
    const cells = new Map(row.value.entry.baseline.cells.map(cell => [permissionPairKey(cell.capability, cell.responsibility), cell.value]));
    return presentedPairs.value.flatMap(pair => {
        const value = cells.get(permissionPairKey(pair.capability, pair.responsibility));
        return value === 'allow' || value === 'deny' ? [{...pair, value}] : [];
    });
});
const yourEffective = computed(() => state.snapshot.effective.filter(pair =>
    isPermissionEditorChoiceVisible(resource.resourceType, pair.capability)));
const selectedAudience = computed(() => {
    const target = row.value?.entry.baseline.target;
    return target?.kind === 'audience' ? target.audience : undefined;
});
const dirty = computed(() => Object.values(state.rows).some(row => row.draft.dirty) || Object.keys(state.entries).length > 0
    || Object.values(state.groups).some(group => !group.baseline || group.remove || group.draft.dirty));
const pendingTargets = computed(function summarizePendingPolicies() {
    const {t} = context.messages.value;
    return targetKeys.value.flatMap(key => {
        const entry = state.entries[key];
        const group = state.groups[key];
        const draft = state.rows[key]?.draft ?? group?.policy;
        if (draft?.awaitingAuthority || group?.draft.awaitingAuthority) return [];

        // Only already exposed action choices and the creator's own staged maintenance intent appear here.
        const pairs = presentedPairs.value.flatMap(pair => {
            const value = draft?.patch[permissionPairKey(pair.capability, pair.responsibility)];
            return value === undefined ? [] : [{...pair, value}];
        });
        const notes = [];
        if (entry === 'add') notes.push(t('permissions.accessEditor.pendingAddPerson'));
        if (entry === 'remove') notes.push(t('permissions.accessEditor.pendingRemovePerson'));
        if (group && !group.baseline) notes.push(t('permissions.accessEditor.pendingNewGroup'));
        if (group?.remove) notes.push(t('permissions.accessEditor.pendingRemoveGroup'));
        if (group?.draft.patch.name !== undefined) notes.push(t('permissions.accessEditor.pendingGroupName'));
        if (group?.draft.patch.members !== undefined) notes.push(t('permissions.accessEditor.pendingGroupMembers'));
        if (!pairs.length && !notes.length && !draft?.dirty) return [];
        return [{key, pairs, notes}];
    });
});
const awaitingAuthority = computed(() => !!confirmation.value || Object.values(state.rows).some(row => row.draft.awaitingAuthority)
    || Object.values(state.groups).some(group => group.draft.awaitingAuthority));
const conflict = computed(() => Object.values(state.rows).some(row => row.draft.dirty && (!row.present || row.draft.overlappingChanges))
    || Object.values(state.groups).some(group => group.draft.overlappingChanges || group.policy?.overlappingChanges
        || !group.qualified && (group.draft.dirty || group.remove))
    || Object.keys(state.entries).some(key => !state.snapshot.maintenance?.personalEntries || !state.rows[key]?.present)
    || (Object.values(state.groups).some(group => !group.baseline) && !state.snapshot.maintenance?.createGroup));
const invalid = computed(() => Object.values(state.groups).some(group => !group.remove
    && (!group.draft.values.name.trim() || group.draft.values.name.length > 255)));

// Local selection and deliberate discard change no authority. Awaiting comparisons still block edits and Save.
const localActionsBlocked = computed(() => !current.value || props.navigationLocked || command.pending.value || command.recovering.value || command.uncertain.value);
const panelBlocked = computed(() => localActionsBlocked.value || panel.value === 'links' && !!linkEditor.value?.busy
    || panel.value === 'event-access' && !!inheritanceEditor.value?.busy);
const policyBlocked = computed(() => !current.value || props.blocked || command.pending.value || command.recovering.value
    || command.uncertain.value || awaitingAuthority.value);
const blocked = computed(() => policyBlocked.value || !!linkEditor.value?.busy || !!inheritanceEditor.value?.busy);
const lookupAvailable = computed(() => !blocked.value && context.mayRead());

// A pending review may still complete. Unknown Save delivery requires explicit reconciliation before a new review.
const reviewInput = computed(() => current.value && !command.uncertain.value && !awaitingAuthority.value && !conflict.value && !invalid.value && dirty.value
    ? JSON.stringify(props.maintenance ? state.maintenanceSubmission() : state.submission()) : null);
const currentConsequence = computed(() => consequence.value && consequence.value.input === reviewInput.value
    && !(command.pending.value && command.outcome.value?.confirmation === 'rejected')
    && context.isCurrent(consequence.value.scope, true) ? consequence.value : null);
const canChangePolicy = computed(() => fullEditor || presentedPairs.value.some(pair => pair.editable)
    || !!(state.snapshot.maintenance?.personalEntries || state.snapshot.maintenance?.createGroup));
const canEditSelectedPolicy = computed(() => state.entries[selected.value] !== 'remove' && !group.value?.remove
    && (!!row.value?.present || !!(groupQualified.value && !group.value?.baseline)));
const canCheckRecipient = computed(() => !!(row.value?.present && row.value.entry.baseline.exists
    && row.value.entry.baseline.target.kind === 'personal'));
const presentedEffective = computed(() => selectedEffective.value?.effective.filter(pair =>
    isPermissionEditorChoiceVisible(resource.resourceType, pair.capability)));

/** Stage the previewed cells in the selected local draft; the existing Save reviews and authorizes them. */
function stageDraftCells(draft: PermissionAccessDraftValues, pairs: readonly NormalizedPermissionPairContract[],
    value: NormalizedPermissionLocalValueContract): void {
    if (blocked.value || !canEditSelectedPolicy.value || draft !== policy.value?.values) return;

    // Leave every omitted cell untouched so the existing draft still builds a sparse patch.
    const editable = new Set(editablePolicyPairs.value.filter(pair => pair.editable).map(pair => permissionPairKey(pair.capability, pair.responsibility)));
    const keys = pairs.map(pair => permissionPairKey(pair.capability, pair.responsibility));
    if (keys.every(key => editable.has(key))) keys.forEach(key => { draft[key] = value; });
}

/** Change only a selected policy's exact field; an unset creation choice never applies to Access. */
function changePolicyRule(key: string, value: NormalizedPermissionLocalValueContract | undefined): void {
    if (value !== undefined && canEditSelectedPolicy.value && !blocked.value && policy.value) policy.value.values[key] = value;
}

// A distinct draft or localized scope needs its own review. Returning to the previous inputs does not revive it.
watch([reviewInput, () => context.locale.value, () => state.snapshot, () => frontendDocumentUrl(route.fullPath)], () => {
    reviewGeneration++;
    consequence.value = null;
}, {flush: 'sync'});
useDraftProtection({dirty: () => dirty.value, busy: () => command.pending.value,
    uncertain: () => command.uncertain.value, unknownMessage: 'draft.leaveUnknown'});
const unknownReview = useCommandReview(command, readForReview, {eligible: () => current.value, blocked: () => !current.value,

    /** Release only the exact inspected operation so a source remedy cannot discard an unrelated Access draft. */
    release() {
        if (remedyReview.uncertain.value) {
            remedyReview.release();
        } else if (uncertainSubmission.value) {
            state.releaseUncertain(uncertainSubmission.value);
            uncertainSubmission.value = null;
            selectAvailableDraft();
        }
    }});
const remedyReview = usePermissionRemedyReview({
    report: () => currentConsequence.value?.report,
    operations: () => props.remedies,
    current: () => current.value,
    blocked: () => blocked.value,
    invalidate: () => { consequence.value = null; },
    refresh: reviewConsequences,
    beforeWrite: () => { unknownReview.inspected.value = false; },
}, command);
const currentRemedyPresence = remedyReview.present;

/** Name a saved recipient, disambiguating only within the profiles already admitted to this editor. */
function label(entry: NormalizedPermissionPolicyEntryContract): string {
    const target = entry.baseline.target;
    if (target.kind === 'audience') return props.labels.audiences[target.audience];
    const name = entry.name ?? '';
    if (target.kind !== 'personal') return name;
    const peers = Object.values(state.rows).flatMap(({entry: peer}) => {
        const candidate = peer.baseline.target;
        return candidate.kind === 'personal' && sameDisplayName(peer.name ?? '', name) ? [candidate.profileId] : [];
    });
    return distinguishProfile(name, target.profileId, peers);
}

/** Compare client-visible names consistently across older Unicode spellings. */
function sameDisplayName(left: string, right: string): boolean {
    return left.trim().normalize('NFC').localeCompare(right.trim().normalize('NFC'), context.locale.value, {sensitivity: 'accent'}) === 0;
}

/** Show the shortest usable identity suffix only for indistinguishable admitted names. */
function distinguishProfile(label: string, id: string, peers: readonly string[]): string {
    const identity = uuidKey(id).replaceAll('-', '');
    const otherIds = peers.filter(peer => !sameUuid(peer, id)).map(peer => uuidKey(peer).replaceAll('-', ''));
    if (!otherIds.length) return label;
    let length = 6;
    while (length < identity.length && otherIds.some(peer => peer.startsWith(identity.slice(0, length)))) length++;
    return `${label} (${identity.slice(0, length)})`;
}

/** Distinguish same visible results from the already qualified account search. */
function candidateLabel(candidate: EntityAdministratorProfileOptionsContract[number]): string {
    const label = `${candidate.name} (${candidate.username})`;
    const matching = offeredCandidates.value.filter(row => row.username === candidate.username && sameDisplayName(row.name, candidate.name));
    return distinguishProfile(label, candidate.profileId, matching.map(row => row.profileId));
}

/** Decode tab intent without treating separate link controls as a recipient. */
function isRecipientPanel(key: string): boolean {
    return key === 'audience' || key === 'group' || key === 'personal';
}

/** Identify retained and unborn targets while making pending work visible from any selection. */
function targetLabel(key: string): string {
    const row = state.rows[key];
    const group = state.groups[key];
    const title = group?.draft.values.name || (row ? label(row.entry) : props.maintenanceLabels?.group ?? '');
    const changed = row?.draft.dirty || state.entries[key] || group && (!group.baseline || group.draft.dirty || group.remove);
    return changed ? `${title} · ${context.messages.value.t('permissions.accessEditor.pendingPolicy')}` : title;
}

/** Classify saved and unborn recipients through their draft owners. */
function targetKind(key: string): string | undefined {
    return state.rows[key]?.entry.baseline.target.kind ?? (state.groups[key] ? 'group' : undefined);
}

/** Keep both the resource and its staged settings when opening a different Access task. */
function selectPanel(key: string): void {
    if (panel.value === key || panelBlocked.value) return;
    panel.value = key;
    closeCandidates(false);
    if (key === 'links') {
        if (!linksVisited.value) void focusField('links-panel');
        linksVisited.value = true;
        return;
    }
    if (key === 'event-access') {
        if (!eventAccessVisited.value) void focusField('event-access-panel');
        eventAccessVisited.value = true;
        return;
    }
    const remembered = recipientSelections.get(key);
    selected.value = remembered && targetKeys.value.includes(remembered) ? remembered
        : targetKeys.value.find(target => targetKind(target) === key) ?? '';
}

/** Return directly to a staged recipient and its action, including a person outside the current search page. */
async function revealPending(key: string, capability?: string): Promise<void> {
    const kind = targetKind(key);
    if (!kind || panelBlocked.value || !targetKeys.value.includes(key)) return;
    selectPanel(kind);
    closeCandidates(false);
    selected.value = key;
    if (kind === 'personal' && !visibleRecipients.value.includes(key)) {
        peopleQuery.value = '';
        peoplePage.value = Math.floor(Math.max(0, eligibleRecipients.value.indexOf(key)) / peoplePageSize);
    }
    await nextTick();
    if (!current.value || selected.value !== key || panel.value !== kind) return;
    if (capability && policyRules.value) {
        const changes = pendingTargets.value.find(change => change.key === key)?.pairs;
        await policyRules.value.revealAction(capability, !!changes?.some(pair => pair.capability === capability && pair.responsibility !== 'use'));
    }
    else void focusField('policy');
}

/** Change the displayed slice without choosing a recipient or modifying its settings. */
function navigatePeople(direction: CollectionPageDirection): void {
    if (direction === 'previous' && peoplePage.value > 0) peoplePage.value--;
    if (direction === 'next' && (peoplePage.value + 1) * peoplePageSize < eligibleRecipients.value.length) peoplePage.value++;
}

/** Reconcile an idle observer or the actual read returned to a pending rejected command. */
function receive(snapshot: NormalizedPermissionAccessEditorContract, scope: FrontendRequestScope = ownerScope,
    fromCommandRead = false): void {
    if (!current.value || !context.isCurrent(scope, true)) return;
    if (command.recovering.value || command.uncertain.value || awaitingAuthority.value) return;

    // The caller hands off the causal 412 read directly. Observer updates cannot supply that rejected command's authority.
    const pendingRejection = command.pending.value && command.outcome.value?.confirmation === 'rejected';
    if (fromCommandRead ? !pendingRejection : command.pending.value) return;
    if (state.receive(snapshot)) selectAvailableDraft();
}

/** Keep a valid policy selection after reconciliation removes the selected row. */
function selectAvailableDraft(): void {
    if (!targetKeys.value.includes(selected.value) && managingRecipients.value) {
        selected.value = targetKeys.value.find(key => targetKind(key) === panel.value) ?? '';
    }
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
    let reopenRoster = admittedRoster.value;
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
    state.receive(snapshot, command.uncertain.value ? uncertainSubmission.value?.entries : undefined);
    for (const result of results) if (result.status === 'fulfilled') state.receiveGroup(result.value);
    if (confirmation.value) {

        // A selected unborn Group follows its real saved identity when that record is admitted.
        const {submitted, result} = confirmation.value;
        const created = Object.entries(submitted.groups).filter(([, values]) => values.created);
        const index = created.findIndex(([key]) => key === selected.value);
        state.completeMaintenanceRead(submitted, result);
        const groupId = result.createdGroupIds[index];
        const key = groupId && permissionAccessTargetKey({kind: 'group', groupId});
        if (key && state.rows[key]) {
            selected.value = key;
            reopenRoster = key;
        }
        confirmation.value = null;
    }
    selectAvailableDraft();

    // A broad inventory refresh alone cannot reopen a roster. Use the exact successful Group read.
    if (reopenRoster === selected.value && results.some(result => result.status === 'fulfilled'
        && permissionAccessTargetKey({kind: 'group', groupId: result.value.groupId}) === reopenRoster)) {
        admittedRoster.value = reopenRoster;
    }
}

/** Inspect the exact saved source owned by this unknown action before deliberate release. */
async function readForReview(scope = context.capture(), isCurrentRead: FrontendValueGetter<boolean> = () => current.value): Promise<void> {
    const remedy = remedyReview.uncertain.value;
    const previousError = command.errorRenewal.value;
    const stillCurrent = () => isCurrentRead() && current.value && context.isCurrent(scope, true)
        && (!remedy || remedyReview.uncertain.value === remedy);
    try {
        if (remedy) {

            // The exact source is inspected independently of the initiating Access draft.
            await remedyReview.inspect(scope, stillCurrent);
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

/** Resolve the selected existing or unborn policy draft without writing or reviving a removed header. */
function review(): void {
    if (!blocked.value && canEditSelectedPolicy.value) policy.value?.review();
}

/** Discard only the deliberately selected removed draft while no command owns its uncertain or pending outcome. */
function discardRemoved(): void {
    if (localActionsBlocked.value || !row.value || row.value.present) return;
    delete state.rows[selected.value];
    selectAvailableDraft();
}

/** Open the existing blank Group draft or start one, preserving any Group already being edited. */
function createGroup(): void {
    if (blocked.value || !state.snapshot.maintenance?.createGroup) return;
    const blank = Object.entries(state.groups).find(([, draft]) => !draft.baseline && !draft.draft.dirty && !draft.policy?.dirty);
    selected.value = blank?.[0] ?? state.createGroup();
    void focusField('group');
}

/** Drop only the selected local or no-longer-qualified maintenance draft. */
function discardGroup(): void {
    if (localActionsBlocked.value || !group.value || group.value.baseline && groupQualified.value) return;
    delete state.groups[selected.value];
    purpose.value = undefined;
    selectAvailableDraft();
}

/** Stage or cancel the selected Group deletion while keeping the exact deletion draft reachable. */
function toggleGroupRemoval(): void {
    const currentGroup = group.value;
    if (!currentGroup?.baseline || localActionsBlocked.value || awaitingAuthority.value) return;

    // Discarding this local intent does not require reopening its protected roster.
    if (currentGroup.remove) {
        currentGroup.remove = false;
        return;
    }
    if (blocked.value || !groupQualified.value || row.value?.draft.dirty || currentGroup.draft.dirty) return;

    // A deleted Group cannot also submit edits to its members or policy.
    currentGroup.remove = true;
    purpose.value = undefined;
}

/** Toggle the selected person removal and leave an unsaved header only while it remains reachable. */
function togglePersonalRemoval(): void {
    if (localActionsBlocked.value || awaitingAuthority.value || row.value?.entry.baseline.target.kind !== 'personal') return;

    // Allow undoing the unsent intent even if the latest snapshot no longer admits a new removal.
    if (state.entries[selected.value] === 'remove') {
        delete state.entries[selected.value];
        return;
    }
    if (blocked.value || row.value.draft.dirty || !state.snapshot.maintenance?.personalEntries) return;

    // Stage or drop the exact current header through the draft owner.
    state.removePersonal(selected.value);
    selectAvailableDraft();
}

/** Review the exact current draft through the same scoped read and feedback owner as other Access reads. */
async function reviewConsequences(): Promise<void> {
    const inputKey = reviewInput.value;
    if (!inputKey || blocked.value || candidateScopeAvailable.value) return;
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
    if (currentConsequence.value) void focusField('review');
}

/** Return from the read-only preview to the same unsubmitted draft. */
async function cancelReview(): Promise<void> {
    if (blocked.value) return;
    consequence.value = null;
    await nextTick();
    if (!current.value) return;
    if (pendingSection.value) {
        pendingSection.value.open = true;
        pendingSection.value.querySelector('summary')?.focus();
    } else void focusField('review-action');
}

/** Submit a separately confirmed current review once. The server still compares actual material consequences. */
async function save(): Promise<void> {
    const reviewed = currentConsequence.value;
    if (blocked.value || !reviewed) return;
    const document = resourceDocument();
    const {reviewToken, prospectiveGroupIds} = reviewed.report;
    const acknowledgement = {reviewToken, prospectiveGroupIds: [...prospectiveGroupIds]};

    // Both human Save forms send the same acknowledgement and preserve their established confirmation ownership.
    const maintenance = props.maintenance;
    if (maintenance) {
        const input = state.maintenanceSubmission();
        const submitted = state.captureMaintenance();
        uncertainSubmission.value = submitted;
        unknownReview.inspected.value = false;
        const result = await command.run(scope => maintenance.save(input, acknowledgement, scope), false, true, {success: 'permissions.updated'});
        if (consequence.value === reviewed) consequence.value = null;
        if (result && current.value) {
            uncertainSubmission.value = null;
            state.confirmMaintenance(submitted);
            confirmation.value = {submitted, result};
            await refreshAfterSave(document);
        } else if (!command.uncertain.value) uncertainSubmission.value = null;
        restoreSaveFocus();
        return;
    }
    const input = state.submission();
    const submitted = state.capture();
    const result = await command.run(scope => props.save(input, acknowledgement, scope), false, false, {success: 'permissions.updated'});
    if (consequence.value === reviewed) consequence.value = null;

    // Confirmed saved values survive a failed refresh. Only an actual later completed read can restore authority.
    if (result && current.value) {
        state.confirm(submitted);
        await refreshAfterSave(document);
    }
    restoreSaveFocus();
}

/** Return focus to the editor or its recovery action when removing the submitted review. */
function restoreSaveFocus(): void {
    const focused = document.activeElement;
    if (focused !== document.body && !document.getElementById(fieldId + '-review')?.contains(focused)
        && !props.footerTarget?.contains(focused)) return;
    void focusField(command.uncertain.value ? 'inspect' : panel.value + '-tab');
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

/** Keep search purpose bound to the actual reviewed Group and proposed cells; text edits clear any prior stable choice. */
function candidatePurpose(): NormalizedPermissionCandidatePurposeContract {
    if (purpose.value === 'personalAdd') return {kind: 'personalAdd'};
    const selected = group.value;
    if (!selected) throw new Error('Select a Group first');
    const draft = selected.baseline ? row.value?.draft : selected.policy;
    return {kind: 'group', ...(selected.baseline ? {groupId: selected.baseline.groupId} : {}),
        changes: state.snapshot.pairs.flatMap(pair => {
            const value = draft?.patch[permissionPairKey(pair.capability, pair.responsibility)];
            return value === undefined ? [] : [{capability: pair.capability, responsibility: pair.responsibility, value}];
        })};
}

/** Show only the selected qualified Group's current local member values. */
function selectedGroupMembers() {
    const selectedGroup = group.value;
    if (!groupQualified.value || !selectedGroup) return [];

    // Apply the whole local membership set to its separately qualified names.
    const memberIds = new Set<string>(JSON.parse(selectedGroup.draft.values.members));
    return selectedGroup.members.filter(member => memberIds.has(uuidKey(member.id)));
}

/** Omit candidates already in the open Group so adding one always stages an actual change. */
function eligibleCandidates() {
    const options = candidates.value ?? [];
    if (purpose.value !== 'group') return options;

    // The picker shares the current roster scope. An admitted name never implies a different Group relationship.
    const memberIds = new Set(groupMembers.value.map(member => uuidKey(member.id)));
    return options.filter(candidate => !memberIds.has(uuidKey(candidate.profileId)));
}

/**
 * Read suggestions without treating typing as a resource recovery command.
 * The form remains usable while waiting, and only this exact active search can publish.
 */
async function searchCandidates(): Promise<void> {
    const query = candidateQuery.value;
    if (!query.trim() || !candidateScopeAvailable.value) return;
    const scope = context.capture();
    if (!searchPending || !props.maintenance || !lookupAvailable.value || !candidateRetryAvailable.value) return;
    searchPending = false;
    const generation = candidateGeneration;
    const readDocument = frontendDocumentUrl(route.fullPath);
    const captured = candidatePurpose();

    /** Reject a result from a released query, target, document, actor or locale. */
    function ownsRead(): boolean {
        return generation === candidateGeneration && current.value && candidateScopeAvailable.value
            && context.isCurrent(scope, true) && frontendDocumentUrl(route.fullPath) === readDocument;
    }

    candidateBusy.value = true;
    try {
        const result = await props.maintenance.candidates(captured, query, scope);
        if (ownsRead()) {
            candidates.value = result;
            candidateError.value = null;
        }
    } catch (failure) {
        if (!ownsRead() || failure instanceof ObsoleteRequestError) return;

        // This suggestion read has no authority over the owner's command or retained drafts.
        candidates.value = undefined;
        candidateError.value = failure instanceof Error ? failure : new Error('The permission candidate search failed.');
    } finally {
        if (ownsRead()) candidateBusy.value = false;
    }
}

/** Deliberately recheck the same current search after a failure and its server-provided cooldown. */
function retryCandidates(): void {
    if (candidateBusy.value || blocked.value || !candidateError.value || !candidateQuery.value.trim()
        || !candidateScopeAvailable.value || !candidateRetryAvailable.value) return;
    searchPending = true;
    void searchCandidates();
}

/** Retire the exact offered identities before debouncing another query, Group, purpose or proposed policy. */
function invalidateCandidates(): void {
    candidateGeneration++;
    candidates.value = undefined;
    candidateBusy.value = false;
    if (candidateRetryAvailable.value) candidateError.value = null;
    clearTimeout(searchTimer);
    searchPending = candidateScopeAvailable.value && !!candidateQuery.value.trim();
    searchTimer = searchPending ? setTimeout(() => {
        searchTimer = undefined;
        void searchCandidates();
    }, 300) : undefined;
}
watch([candidateQuery, purpose, selected, candidateScopeAvailable,
    () => JSON.stringify(group.value?.policy?.patch ?? row.value?.draft.patch ?? {})], invalidateCandidates, {flush: 'sync'});

// A same-actor Session refresh can temporarily close read admission after the debounce. Resume that exact pending text.
watch(lookupAvailable, available => { if (available && searchPending && searchTimer === undefined) void searchCandidates(); });

/** Fetch a real selected personal baseline before preparing Add; guest identities are never obtained through global search. */
async function selectCandidate(profileId: string): Promise<void> {
    const candidate = offeredCandidates.value.find(option => option.profileId === profileId);
    if (blocked.value || candidateBusy.value || selectingCandidate.value || !props.maintenance || !candidate || !candidateScopeAvailable.value) return;
    if (purpose.value === 'group') {
        state.setMember(selected.value, {id: candidate.profileId, name: candidate.name}, true);
        closeCandidates();
        return;
    }
    const maintenance = props.maintenance;
    const generation = candidateGeneration;
    let staged: string | undefined;
    selectingCandidate.value = profileId;
    try {
        await recoverAccess(async (scope, ownsRead) => {

            // Stage an Add only after the selected account's current editable baseline is available.
            const baseline = await maintenance.readPolicy({kind: 'personal', profileId: candidate.profileId}, scope);
            if (ownsRead()) {
                closeRecipientCheck();
                selectPersonalBaseline(baseline, candidate.name);
                staged = selected.value;
            }
        }, () => generation === candidateGeneration);
    } finally {
        selectingCandidate.value = '';
    }

    // The selected policy field is still disabled while the guarded read is recovering.
    if (staged && selected.value === staged) void focusField('policy');
}

/** Publish one actual selected baseline while retaining other independent unsaved policy drafts. */
function selectPersonalBaseline(baseline: NormalizedPermissionPolicyBaselineContract, name: string): void {
    selected.value = state.selectPersonal(baseline, name);
    closeCandidates(false);
    peopleQuery.value = '';
    peoplePage.value = Math.floor(Math.max(0, eligibleRecipients.value.indexOf(selected.value)) / peoplePageSize);
}

/** Focus the field in the same selected target after its user-initiated disclosure has rendered. */
async function focusField(field: string): Promise<void> {
    const target = selected.value;
    await nextTick();
    if (current.value && selected.value === target) document.getElementById(fieldId + '-' + field)?.focus();
}

/** Show only the relevant selection task and place focus on its real search input. */
function openCandidates(kind: PermissionAccessCandidatePurposeKind): void {
    if (blocked.value) return;
    purpose.value = kind;
    void focusField('search');
}

/** Clear temporary input when leaving the picker. Its result never becomes a second policy draft. */
function closeCandidates(restoreFocus = true): void {
    if (restoreFocus && localActionsBlocked.value) return;
    const opener = purpose.value === 'group' ? 'add-member' : 'add-person';
    purpose.value = undefined;
    candidateQuery.value = '';
    if (restoreFocus) void focusField(opener);
}

/** Close the roster presentation without releasing its draft or the policy selection. */
function closeRosterDetails(): void {
    admittedRoster.value = '';
    if (purpose.value === 'group') closeCandidates(false);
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
                admittedRoster.value = state.receiveGroup(baseline);
                deniedRoster.value = '';
            }
        } catch (failure) {
            if (ownsRead() && isReadDenial(failure)) {
                state.withdrawGroup(target.groupId);
                admittedRoster.value = '';
                deniedRoster.value = selected.value;
                return;
            }
            throw failure;
        }
    }, () => row.value?.entry.baseline.target === target);
    if (groupQualified.value) void focusField('group');
    else if (deniedRoster.value === selected.value) void focusField('policy');
}

/** The backend derives the selected existing header's account branch; the actor never borrows that recipient's authority. */
async function inspectSelected(): Promise<void> {
    if (recipientCheckOpen.value) {
        closeRecipientCheck();
        return;
    }
    const target = row.value?.entry.baseline.target;
    if (blocked.value || !context.mayRead() || !props.maintenance || target?.kind !== 'personal' || !canCheckRecipient.value) return;
    const maintenance = props.maintenance;
    recipientCheckOpen.value = true;
    recipientCheckPending.value = true;
    try {
        await recoverAccess(async (scope, ownsRead) => {
            const result = await maintenance.readRecipient(target.profileId, scope);
            if (ownsRead()) selectedEffective.value = result;
        }, () => recipientCheckOpen.value && row.value?.entry.baseline.target === target);
    } finally {
        if (row.value?.entry.baseline.target === target) recipientCheckPending.value = false;
    }
}

/** Collapse and release the exact checked result. Reopening performs its own qualified read. */
function closeRecipientCheck(): void {
    recipientCheckOpen.value = false;
    recipientCheckPending.value = false;
    selectedEffective.value = null;
}

/** Clear the old target's inspection and candidate search before publishing another target. */
function retireTargetDetails(): void {
    closeRecipientCheck();
    candidateQuery.value = '';
    purpose.value = undefined;
    admittedRoster.value = '';
    deniedRoster.value = '';
    invalidateCandidates();
}

watch(selected, retireTargetDetails, {flush: 'sync'});
watch(selected, key => {
    const kind = targetKind(key);
    if (!kind) return;
    recipientSelections.set(kind, key);
    if (managingRecipients.value) panel.value = kind;
}, {flush: 'sync'});

/** Replace an inspection scope without exposing its older membership or clearing independent drafts. */
function retireInspections(): void {
    closeRecipientCheck();
    admittedRoster.value = '';
    deniedRoster.value = '';
    if (purpose.value === 'group' || (purpose.value === 'personalAdd' && !state.snapshot.maintenance?.personalEntries)) closeCandidates(false);
}

watch([() => state.snapshot, context.locale], retireInspections, {flush: 'sync'});

// An older-language suggestion set cannot outlive a locale switch even while its picker remains open.
watch([context.locale, () => frontendDocumentUrl(route.fullPath)], invalidateCandidates, {flush: 'sync'});

const retainedDraft = computed(() => dirty.value || !!linkEditor.value?.dirty || !!inheritanceEditor.value?.dirty);
const retainedComparison = computed(() => awaitingAuthority.value || !!linkEditor.value?.awaiting || !!inheritanceEditor.value?.awaiting);
defineExpose({dirty: retainedDraft, awaitingAuthority: retainedComparison, receive, refresh});
</script>

<template>
    <section v-if="current">
        <template v-if="command.uncertain.value && (maintenanceLabels || remedyReview.uncertain.value)">
            <p v-if="currentRemedyPresence !== null" role="status">
                {{ context.messages.value.t(currentRemedyPresence ? 'permissions.changeReview.remedyPresent' : 'permissions.changeReview.remedyAbsent') }}
            </p>
            <SettingsFooterActions :target="footerTarget" :locked="navigationLocked">
                <ActionButton :id="fieldId + '-inspect'" :disabled="command.pending.value || command.recovering.value"
                    data-permission-inspect @click="inspectUnknownCommand">{{ labels.review }}</ActionButton>
                <ActionButton :disabled="!unknownReview.inspected.value || command.recovering.value" data-permission-acknowledge @click="unknownReview.acknowledge">
                    {{ maintenanceLabels?.acknowledge ?? context.messages.value.t('permissions.changeReview.acknowledge') }}
                </ActionButton>
            </SettingsFooterActions>
        </template>
        <AppTabList v-show="!currentConsequence" :model-value="panel" :tabs="panelTabs" :disabled="panelBlocked"
            :aria-label="context.messages.value.t('permissions.accessEditor.accessTasks')"
            variant="tabs" manual-activation class="mb-3" @update:model-value="selectPanel" />
        <details v-if="pendingTargets.length || linkEditor?.dirty || inheritanceEditor?.dirty" v-show="!currentConsequence"
            ref="pendingSection" class="border rounded p-2 mb-3" data-permission-pending-changes>
            <summary class="fw-semibold">{{ context.messages.value.t('permissions.accessEditor.pendingChanges') }}</summary>
            <div class="vstack gap-2 mt-2">
                <section v-for="change in pendingTargets" :key="change.key" class="vstack gap-1 border rounded p-2">
                    <ActionButton variant="outline-light" class="btn-sm align-self-start mw-100 text-start text-break" :disabled="panelBlocked"
                        :aria-label="context.messages.value.t('permissions.accessEditor.openPendingRecipient', {recipient: targetLabel(change.key)})"
                        @click="revealPending(change.key)">{{ targetLabel(change.key) }}</ActionButton>
                    <p v-for="note in change.notes" :key="note" class="small text-body-secondary mb-0">{{ note }}</p>
                    <PermissionActionSummary :pairs="change.pairs" :resource-type="resource.resourceType">
                        <template #title="{capability, title}">
                            <ActionButton variant="outline-light" class="btn-sm mw-100 text-start text-break" :disabled="panelBlocked"
                                :aria-label="context.messages.value.t('permissions.accessEditor.editPendingAction', {action: title, recipient: targetLabel(change.key)})"
                                :data-permission-pending-action="capability" @click="revealPending(change.key, capability)">{{ title }}</ActionButton>
                        </template>
                        <template #default="{pair}">{{ pair.value === 'inherit' ? context.messages.value.t('permissions.rules.noChoiceHere') : labels.values[pair.value] }}</template>
                    </PermissionActionSummary>
                </section>
                <div v-if="linkEditor?.dirty || inheritanceEditor?.dirty" class="frontend-action-row">
                    <ActionButton v-if="linkEditor?.dirty" variant="outline-light" :disabled="panelBlocked" @click="selectPanel('links')">
                        {{ context.messages.value.t('permissions.links.title') }}
                    </ActionButton>
                    <ActionButton v-if="inheritanceEditor?.dirty" variant="outline-light" :disabled="panelBlocked" @click="selectPanel('event-access')">
                        {{ context.messages.value.t('permissions.eventAccess.title') }}
                    </ActionButton>
                </div>
            </div>
        </details>
        <div v-for="tab in inactiveRecipientTabs" :id="tab.controls" :key="tab.key" role="tabpanel" :aria-labelledby="tab.id" hidden></div>
        <div v-show="!currentConsequence && managingRecipients" :id="managingRecipients ? fieldId + '-' + panel + '-panel' : undefined" role="tabpanel"
            :aria-labelledby="managingRecipients ? fieldId + '-' + panel + '-tab' : undefined" class="vstack gap-2">
            <FormField v-if="panel === 'personal' && targetKeys.some(key => targetKind(key) === 'personal') && !candidateScopeAvailable"
                :id="fieldId + '-people-search'" v-model="peopleQuery" :label="context.messages.value.t('permissions.accessEditor.searchPeople')"
                type="search" autocomplete="off" :disabled="localActionsBlocked" :control-data="{'data-permission-people-search': ''}" />
            <div class="row align-items-end g-2">
                <div v-if="eligibleRecipients.length && !candidateScopeAvailable" class="col-md">
                    <label class="form-label" :for="fieldId + '-policy'">{{ context.messages.value.t('permissions.accessEditor.who') }}</label>
                    <select :id="fieldId + '-policy'" :value="visibleRecipients.includes(selected) ? selected : ''"
                        data-permission-recipient class="form-select" :disabled="localActionsBlocked"
                        @change="selected = ($event.target as HTMLSelectElement).value">
                        <option v-if="!visibleRecipients.includes(selected)" value="" disabled>
                            {{ context.messages.value.t('permissions.accessEditor.choosePerson') }}
                        </option>
                        <option v-for="key in visibleRecipients" :key="key" :value="key">{{ targetLabel(key) }}</option>
                    </select>
                </div>
                <div v-if="maintenance && maintenanceLabels && !candidateScopeAvailable" class="col-md-auto">
                    <div class="frontend-action-row">
                        <ActionButton v-if="panel === 'personal' && state.snapshot.maintenance?.personalEntries" :id="fieldId + '-add-person'"
                            variant="outline-light" :disabled="blocked" data-permission-open-person @click="openCandidates('personalAdd')">
                            {{ maintenanceLabels.addPerson }}
                        </ActionButton>
                        <ActionButton v-if="panel === 'group' && state.snapshot.maintenance?.createGroup" variant="outline-light" :disabled="blocked" @click="createGroup">
                            {{ maintenanceLabels.createGroup }}
                        </ActionButton>
                    </div>
                </div>
            </div>
            <p v-if="!eligibleRecipients.length && !candidateScopeAvailable && panel !== 'links'" class="mb-0 mt-2 small text-body-secondary" role="status">
                {{ context.messages.value.t(peopleQuery && panel === 'personal' ? 'permissions.accessEditor.noMatchingPeople' : 'permissions.accessEditor.noRecipients') }}
            </p>
            <CollectionPagination v-if="panel === 'personal' && !candidateScopeAvailable && eligibleRecipients.length > peoplePageSize"
                :label="context.messages.value.t('permissions.accessEditor.peoplePages')"
                :summary="context.messages.value.t('permissions.accessEditor.peopleRange', {
                    first: peoplePage * peoplePageSize + 1, last: Math.min((peoplePage + 1) * peoplePageSize, eligibleRecipients.length), count: eligibleRecipients.length,
                })"
                :previous="{label: context.messages.value.t('overview.previous'), disabled: peoplePage === 0 || localActionsBlocked}"
                :next="{label: context.messages.value.t('overview.next'), disabled: (peoplePage + 1) * peoplePageSize >= eligibleRecipients.length || localActionsBlocked}"
                @navigate="navigatePeople" />
            <p v-if="selectedPersonOutsideResults && !candidateScopeAvailable" class="small text-body-secondary mt-2 mb-0">
                {{ context.messages.value.t('permissions.accessEditor.personOutsideResults') }}
            </p>
            <StatusNotice v-if="(conflict || invalid) && !candidateScopeAvailable" kind="warning" class="mt-3" no-margin>
                {{ context.messages.value.t(conflict ? 'permissions.accessEditor.reviewConflicts' : 'permissions.accessEditor.groupNameRequired') }}
            </StatusNotice>
            <template v-if="maintenance && maintenanceLabels && candidateScopeAvailable">
                <div class="border rounded p-2 d-grid gap-2 mt-3" data-permission-candidate-panel @keydown.esc.stop.prevent="closeCandidates()">
                    <h3 class="h6 mb-0">
                        {{ purpose === 'group' ? maintenanceLabels.addMember + ' · ' + targetLabel(selected) : maintenanceLabels.addPerson }}
                    </h3>
                    <FormField :id="fieldId + '-search'" v-model="candidateQuery" :label="maintenanceLabels.search" type="search"
                        autocomplete="off" :disabled="blocked" :control-data="{'data-permission-search': ''}" @keydown.enter.prevent />
                    <div v-if="offeredCandidates.length" class="list-group" role="group" :aria-label="maintenanceLabels.selectPerson"
                        data-permission-candidates>
                        <ActionButton v-for="candidate in offeredCandidates" :key="candidate.profileId" unstyled
                            class="list-group-item list-group-item-action d-flex align-items-center justify-content-between gap-2 text-bg-dark"
                            :disabled="blocked || candidateBusy || !!selectingCandidate" :pending="selectingCandidate === candidate.profileId"
                            :data-permission-candidate="candidate.profileId" @click="selectCandidate(candidate.profileId)">
                            <span class="text-break">{{ candidateLabel(candidate) }}</span>
                            <i class="bi bi-plus-circle" aria-hidden="true"></i>
                        </ActionButton>
                    </div>
                    <p v-if="candidateBusy" class="small text-body-secondary mb-0" role="status">
                        {{ context.messages.value.t('permissions.accessEditor.searchingProfiles') }}
                    </p>
                    <p v-else-if="candidates && !offeredCandidates.length" class="small text-body-secondary mb-0" role="status">
                        {{ context.messages.value.t('permissions.accessEditor.noProfilesFound') }}
                    </p>
                    <StatusNotice v-if="candidateError && candidateQuery.trim()" kind="warning" :read-error="candidateError" :retry-at="candidateRetryAt" no-margin>
                        {{ context.messages.value.t(isReadDenial(candidateError) ? 'state.forbidden' : 'state.loadFailed') }}
                        <ActionButton :disabled="blocked || !candidateRetryAvailable" :pending="candidateBusy" @click="retryCandidates">
                            {{ context.messages.value.t('common.retry') }}
                        </ActionButton>
                    </StatusNotice>
                    <div class="frontend-action-row">
                        <ActionButton variant="outline-light" :disabled="localActionsBlocked" @click="closeCandidates()">
                            {{ maintenanceLabels.cancel }}
                        </ActionButton>
                    </div>
                </div>
            </template>
            <div :class="candidateScopeAvailable || selectedPersonOutsideResults ? 'd-none' : 'd-grid gap-3 mt-3'">
                <div v-if="policy && selected" class="d-grid gap-1">
                    <h3 class="h6 mb-0 text-break">{{ targetLabel(selected) }}</h3>
                    <PermissionAudienceGuide v-if="selectedAudience" :selected="selectedAudience" :audiences="labels.audiences" />
                    <p v-if="panel === 'personal'" class="small text-body-secondary mb-0">
                        {{ context.messages.value.t('permissions.accessEditor.personalAnonymousHelp') }}
                    </p>
                </div>
                <template v-if="maintenance && maintenanceLabels">
                    <StatusNotice v-if="deniedRoster === selected && row" kind="info" no-margin>
                        {{ context.messages.value.t('permissions.accessEditor.groupRosterUnavailable') }}
                    </StatusNotice>
                    <fieldset v-if="group && (!group.baseline || groupQualified || !group.qualified)"
                        :disabled="blocked || !groupQualified" class="border rounded p-2" :class="{'border-info-subtle': !group.baseline}"
                        data-permission-group>
                        <legend class="float-none w-auto px-1 fs-6">
                            {{ group.baseline ? maintenanceLabels.group : context.messages.value.t('permissions.accessEditor.newGroupDraft') }}
                        </legend>
                        <FormField v-if="fullEditor || groupQualified" :id="fieldId + '-group'" v-model="group.draft.values.name"
                            :label="maintenanceLabels.name" :max-length="255" :disabled="group.remove" required />
                        <p v-else>{{ maintenanceLabels.name }} — {{ group.draft.values.name }}</p>
                        <ul v-if="groupQualified" class="list-group list-group-flush my-2">
                            <li v-for="member in groupMembers"
                                :key="member.id" class="list-group-item d-flex align-items-center justify-content-between gap-2 flex-wrap px-1 bg-transparent">
                                <span class="text-break">{{ distinguishProfile(member.name, member.id,
                                    groupMembers.filter(peer => sameDisplayName(peer.name, member.name)).map(peer => peer.id)) }}</span>
                                <ActionButton variant="outline-light" class="btn-sm" :disabled="group.remove"
                                    @click="state.setMember(selected, member, false)">
                                    {{ maintenanceLabels.removeMember }}
                                </ActionButton>
                            </li>
                        </ul>
                        <div v-if="fullEditor || groupQualified" class="frontend-action-row mt-2">
                            <ActionButton v-if="groupQualified && !group.remove" :id="fieldId + '-add-member'"
                                variant="outline-light" class="btn-sm" @click="openCandidates('group')">
                                {{ maintenanceLabels.addMember }}
                            </ActionButton>
                            <label v-for="field in group.draft.conflicts" :key="field" class="form-label">
                                {{ field === 'name' ? maintenanceLabels.name : maintenanceLabels.members }}
                                <select v-model="group.draft.choices[field]" class="form-select form-select-sm">
                                    <option value="mine">{{ context.messages.value.t('draft.mine') }}</option>
                                    <option value="current">{{ context.messages.value.t('draft.current') }}</option>
                                </select>
                            </label>
                            <ActionButton v-if="group.draft.overlappingChanges" @click="group.draft.review()">{{ labels.review }}</ActionButton>
                            <ActionButton v-if="group.baseline && !group.remove" variant="outline-danger" class="btn-sm"
                                :disabled="row?.draft.dirty || group.draft.dirty" @click="toggleGroupRemoval">{{ maintenanceLabels.deleteGroup }}</ActionButton>
                        </div>
                    </fieldset>
                    <div class="frontend-action-row">
                        <ActionButton v-if="group?.remove" variant="outline-light" class="btn-sm"
                            :disabled="localActionsBlocked || awaitingAuthority" @click="toggleGroupRemoval">{{ maintenanceLabels.cancel }}</ActionButton>
                        <ActionButton v-if="group && (!group.baseline || !group.qualified)" variant="outline-light" class="btn-sm"
                            :disabled="localActionsBlocked" @click="discardGroup">{{ labels.discard }}</ActionButton>
                        <ActionButton v-if="row?.entry.baseline.target.kind === 'group' && !group?.remove && deniedRoster !== selected"
                            variant="outline-light" class="btn-sm" :disabled="blocked"
                            @click="groupQualified ? closeRosterDetails() : editGroup()">
                            {{ groupQualified ? context.messages.value.t('permissions.accessEditor.closeGroup') : maintenanceLabels.editGroup }}
                        </ActionButton>
                        <ActionButton v-if="row?.entry.baseline.target.kind === 'personal' && (state.entries[selected] === 'remove' || state.snapshot.maintenance?.personalEntries)"
                            :variant="state.entries[selected] === 'remove' ? 'outline-light' : 'outline-danger'" class="btn-sm"
                            :disabled="state.entries[selected] === 'remove' ? localActionsBlocked || awaitingAuthority : blocked || row.draft.dirty"
                            @click="togglePersonalRemoval">
                            {{ state.entries[selected] === 'remove' ? maintenanceLabels.cancel : maintenanceLabels.removePerson }}
                        </ActionButton>
                        <ActionButton v-if="canCheckRecipient"
                            :id="fieldId + '-recipient-check'" variant="outline-light" class="btn-sm"
                            :disabled="!recipientCheckOpen && !lookupAvailable" :aria-expanded="recipientCheckOpen"
                            :aria-controls="fieldId + '-recipient-result'" @click="inspectSelected">
                            {{ maintenanceLabels.selectedEffective }}
                        </ActionButton>
                    </div>
                    <section v-if="canCheckRecipient" v-show="recipientCheckOpen" :id="fieldId + '-recipient-result'" :aria-labelledby="fieldId + '-recipient-check'"
                        data-permission-recipient-result
                        :aria-busy="recipientCheckPending" class="card bg-dark">
                        <div class="card-body d-grid gap-2">
                            <p class="small text-body-secondary mb-0">{{ context.messages.value.t('permissions.accessEditor.recipientCheckHelp') }}</p>
                            <p v-if="recipientCheckPending" role="status" class="mb-0">{{ context.messages.value.t('common.loading') }}</p>
                            <p v-else-if="selectedEffective?.controlled === false" class="mb-0">{{ context.messages.value.t('permissions.accessEditor.recipientNoSignIn') }}</p>
                            <PermissionActionSummary v-else-if="presentedEffective?.length" :pairs="presentedEffective" :resource-type="resource.resourceType"
                                v-slot="{pair}">
                                {{ effectiveLabel(pair) }}
                                <small v-if="permissionSourceText(pair)" class="ms-1 text-body-secondary">{{ permissionSourceText(pair) }}</small>
                            </PermissionActionSummary>
                        </div>
                    </section>
                </template>
                <p v-if="row && row.entry.memberCount !== null && !groupQualified" class="mb-0">{{ labels.memberCount(row.entry.memberCount) }}</p>
                <p v-if="row && !row.present" role="status" class="mb-0">{{ labels.removed }}</p>
                <template v-if="policy">
                    <details v-if="savedChoices?.length" :key="selected + '-saved'" class="border rounded p-2" data-permission-saved-choices>
                        <summary class="fw-semibold">
                            {{ context.messages.value.t('permissions.accessEditor.savedChoices', {count: savedChoices.length}) }}
                        </summary>
                        <p class="small mb-2 mt-2 text-body-secondary">{{ context.messages.value.t('permissions.accessEditor.savedChoicesHelp') }}</p>
                        <PermissionActionSummary :pairs="savedChoices" :resource-type="resource.resourceType" v-slot="{pair}">
                            <strong>{{ labels.values[pair.value] }}</strong>
                        </PermissionActionSummary>
                    </details>
                    <p v-else-if="savedChoices" class="small text-body-secondary mb-0" data-permission-saved-choices>
                        {{ context.messages.value.t('permissions.accessEditor.noSavedChoices') }}
                    </p>
                    <PermissionPolicyRules ref="policyRules" :key="selected" :pairs="presentedPairs" :values="policy.values" :labels="labels"
                        :blocked="blocked" :read-only="!canEditSelectedPolicy" :show-unavailable="fullEditor" :conflicts="policy.conflicts" @change="changePolicyRule">
                        <template #explanation="{pair, ruleKey}">
                            <label v-if="policy?.conflicts.includes(ruleKey)" class="form-label mt-2">
                                {{ pair.label }}
                                <select v-model="policy.choices[ruleKey]" class="form-select form-select-sm" :disabled="blocked">
                                    <option value="mine">{{ context.messages.value.t('draft.mine') }}</option>
                                    <option value="current">{{ context.messages.value.t('draft.current') }}</option>
                                </select>
                            </label>
                        </template>
                    </PermissionPolicyRules>
                    <PermissionDraftActions v-if="canEditSelectedPolicy"
                        :key="selected" :resource-type="resource.resourceType" :pairs="editablePolicyPairs" :values="policy.values" :labels="labels"
                        :disabled="blocked" @apply="(pairs, value, draft) => stageDraftCells(draft, pairs, value)" />
                </template>
                <details v-if="yourEffective.length" class="border rounded p-2" data-permission-viewer-result>
                    <summary class="fw-semibold">{{ context.messages.value.t('permissions.accessEditor.checkMyAccess') }}</summary>
                    <p class="small text-body-secondary my-2">{{ context.messages.value.t('permissions.accessEditor.myAccessHelp') }}</p>
                    <PermissionActionSummary :pairs="yourEffective" :resource-type="resource.resourceType" v-slot="{pair}">
                        {{ effectiveLabel(pair) }}
                        <small v-if="permissionSourceText(pair)" class="ms-1 text-body-secondary">{{ permissionSourceText(pair) }}</small>
                    </PermissionActionSummary>
                </details>
                <div v-if="policy?.overlappingChanges || row && !row.present || awaitingAuthority" class="frontend-action-row">
                    <ActionButton v-if="policy?.overlappingChanges && canEditSelectedPolicy" :disabled="blocked" @click="review">{{ labels.review }}</ActionButton>
                    <ActionButton v-if="row && !row.present" :disabled="localActionsBlocked" @click="discardRemoved">{{ labels.discard }}</ActionButton>
                    <ActionButton v-if="awaitingAuthority" :disabled="!current || command.pending.value || command.recovering.value"
                        @click="refresh">{{ labels.refresh }}</ActionButton>
                </div>
            </div>
        </div>
        <section v-if="currentConsequence" :id="fieldId + '-review'" :aria-label="labels.review" tabindex="-1">
            <PermissionChangeReview :report="currentConsequence.report" :presentation="consequences" :current-resource="resource"
                :effective-labels="labels.effective" :responsibility-labels="labels.responsibilities" :informational="currentConsequence.informational"
                :mixed-personal="currentConsequence.mixedPersonal" :audience-labels="labels" :audience-resource-type="resource.resourceType">
                <template v-if="remedies" #remedies="{options}">
                    <PermissionRemedyControls :options="options" :review="remedyReview" :blocked="blocked" :presentation="consequences"
                        :effective-labels="labels.effective" :responsibility-labels="labels.responsibilities" />
                </template>
            </PermissionChangeReview>
            <PermissionRemedyControls v-if="remedyReview.selected.value" :review="remedyReview" :blocked="blocked" :presentation="consequences"
                :effective-labels="labels.effective" :responsibility-labels="labels.responsibilities" />
            <SettingsFooterActions v-else :target="footerTarget" :locked="navigationLocked">
                <ActionButton variant="outline-light" :disabled="blocked" data-permission-review-cancel @click="cancelReview">
                    {{ context.messages.value.t('permissions.accessEditor.backToChanges') }}
                </ActionButton>
                <ActionButton :disabled="blocked" :pending="command.pending.value" data-permission-review-confirm @click="save">{{ labels.save }}</ActionButton>
            </SettingsFooterActions>
        </section>
        <SettingsFooterActions v-else-if="canChangePolicy && !command.uncertain.value"
            :target="managingRecipients ? footerTarget : undefined" :locked="navigationLocked" :hidden="candidateScopeAvailable || !managingRecipients">
            <ActionButton :id="fieldId + '-review-action'" :disabled="blocked || !reviewInput" :pending="command.recovering.value"
                data-permission-review-request @click="reviewConsequences">{{ labels.review }}</ActionButton>
        </SettingsFooterActions>
        <section v-if="linkResource" v-show="panel === 'links' && !currentConsequence" :id="fieldId + '-links-panel'"
            role="tabpanel" :aria-labelledby="fieldId + '-links-tab'" tabindex="-1">
            <PreparedPermissionLinks v-if="linksVisited" ref="linkEditor" :resource="linkResource"
                :pairs="state.snapshot.pairs" :responsibilities="labels.responsibilities" :blocked="policyBlocked || !!inheritanceEditor?.busy"
                :footer-target="panel === 'links' && !currentConsequence && !command.uncertain.value ? footerTarget : undefined" :navigation-locked="navigationLocked" />
        </section>
        <section v-if="inheritanceResource" v-show="panel === 'event-access' && !currentConsequence" :id="fieldId + '-event-access-panel'"
            role="tabpanel" :aria-labelledby="fieldId + '-event-access-tab'" tabindex="-1">
            <PreparedPermissionInheritance v-if="eventAccessVisited" ref="inheritanceEditor"
                :resource="inheritanceResource" :pairs="state.snapshot.pairs" :presentation="consequences" :labels="labels"
                :blocked="policyBlocked || !!linkEditor?.busy" :read-locked="localActionsBlocked || !!linkEditor?.busy" :refresh-access="refresh"
                :footer-target="panel === 'event-access' && !currentConsequence && !command.uncertain.value ? footerTarget : undefined"
                :navigation-locked="navigationLocked" />
        </section>
    </section>
</template>

<style scoped>
.btn-outline-danger {
    --bs-btn-color: var(--bs-danger-text-emphasis);
}
</style>
