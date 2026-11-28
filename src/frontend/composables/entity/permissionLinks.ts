/**
 * Composes prepared generic-link management with the existing metadata draft and command lifetimes.
 * Saved rows contain no secrets. Every Copy delegates fresh backend qualification and immediate delivery;
 * confirmation changes presentation only until a causally later qualified read supplies new comparisons.
 */

import type {NormalizedPermissionEditorPairContract, NormalizedPermissionLinkPageContract,
    NormalizedPermissionLinkViewContract, NormalizedPermissionLinkCreateContract,
    NormalizedPermissionLinkPatchContract} from '../../../types/shared/ApiSchemas';
import type {PermissionLinksSource, PermissionLinkMetadataValues, PermissionLinkMetadataSnapshot,
    PermissionLinkRowDraft, PermissionLinkSelectionSnapshot, PermissionLinkSelectionValues} from '../../../types/browser/FrontendPermissionLinkTypes';
import type {FrontendRequestScope, FrontendValueGetter} from '../../../types/browser/FrontendUiTypes';
import {computed, onBeforeUnmount, reactive, ref, toRef, watch} from 'vue';
import {sameUuid} from '../../../common/lib/uuid';
import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';
import {isPermissionEditorChoiceVisible, retainsFullPermissionEditor} from '../../../common/localization/permissionLabels';
import {useFrontend} from '../../app/context';
import {InvalidInputError, ObsoleteRequestError} from '../../app/transport/errors';
import {isReadDenial} from '../../app/transport/transport';
import {useCommand, useCommandReview} from '../commands/command';
import {MetadataDraft} from './metadataDraft';
import {validateNormalizedPermissionLinkBudget} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionLinkBudget.mjs';

/** Present an existing instant in the browser-local datetime control without truncating saved milliseconds. */
function localExpiry(value: string | null): string {
    if (value === null) return '';
    const instant = new Date(value);
    return new Date(instant.getTime() - instant.getTimezoneOffset() * 60_000).toISOString().slice(0, -1);
}

/** One scalar draft retains explicit Unlimited separately from the finite text the user must actually enter. */
function metadata(view?: NormalizedPermissionLinkViewContract): PermissionLinkMetadataSnapshot {
    return {values: {unlimited: view?.remainingUses === null,
        remainingUses: view?.remainingUses === null ? '' : String(view?.remainingUses ?? 1),
        expiresAt: localExpiry(view?.expiresAt ?? null)}, editableFields: ['unlimited', 'remainingUses', 'expiresAt']};
}

/** Convert only actual budget/expiry intent; an invalid finite selection never becomes an omitted budget patch. */
function submittedMetadata(values: PermissionLinkMetadataValues,
    fields: readonly (keyof PermissionLinkMetadataValues)[]): Pick<NormalizedPermissionLinkCreateContract, 'remainingUses' | 'expiresAt'> {
    const result: Pick<NormalizedPermissionLinkCreateContract, 'remainingUses' | 'expiresAt'> = {};
    if (fields.includes('unlimited') || fields.includes('remainingUses')) {
        const finite = Number(values.remainingUses);
        if (!values.unlimited && (!/^\d+$/u.test(values.remainingUses) || !validateNormalizedPermissionLinkBudget(finite))) {
            throw new InvalidInputError('Invalid remaining uses');
        }
        result.remainingUses = values.unlimited ? null : finite;
    }
    if (fields.includes('expiresAt')) {
        const instant = values.expiresAt ? new Date(values.expiresAt) : null;
        if (instant && !Number.isFinite(instant.getTime())) throw new InvalidInputError('Invalid expiry');
        result.expiresAt = instant?.toISOString() ?? null;
    }
    return result;
}

/** Prepare one token-free row's independent comparison draft; authority still belongs to each server command. */
function rowDraft(view: NormalizedPermissionLinkViewContract): PermissionLinkRowDraft {
    return {view: {...view, pairs: view.pairs.map(pair => ({...pair}))}, present: true,
        draft: new MetadataDraft(metadata(view), view.editToken)};
}

/** A new offer starts with no selected tuples; current grant hints remain separate from local input dirtiness. */
function selectionSnapshot(pairs: readonly NormalizedPermissionEditorPairContract[]): PermissionLinkSelectionSnapshot {
    const values: PermissionLinkSelectionValues = {};
    for (const pair of pairs) values[permissionPairKey(pair.capability, pair.responsibility)] = false;
    return {values, editableFields: Object.keys(values)};
}

/**
 * Own one prepared resource's current page, local inputs and sole command/recovery owner.
 * The source is an actual host adapter. Resource/actor/mount changes retire publication and new operations;
 * locale changes retain machine values but separately fence the locale of each completed read.
 */
export function usePermissionLinks(source: PermissionLinksSource) {
    const context = useFrontend();
    const ownerScope = context.capture();
    const resource = {...source.resource};
    const active = ref(true);
    onBeforeUnmount(retire);
    const current = toRef(() => active.value && context.isCurrent(ownerScope)
        && source.resource.resourceType === resource.resourceType && sameUuid(source.resource.resourceId, resource.resourceId));
    watch(() => [source.resource.resourceType, source.resource.resourceId], () => { if (!current.value) retire(); }, {flush: 'sync'});
    const page = ref<NormalizedPermissionLinkPageContract>(source.page);
    const readDenied = ref(false);
    const offset = ref(0);
    const pairs = ref(source.pairs.map(pair => ({...pair})));
    const rows = reactive<Record<string, PermissionLinkRowDraft>>({});
    const unavailableRows = new Set<string>();
    const creation = reactive(new MetadataDraft<PermissionLinkMetadataValues, PermissionLinkMetadataSnapshot, undefined>(metadata(), undefined));
    const selection = reactive(new MetadataDraft<PermissionLinkSelectionValues, PermissionLinkSelectionSnapshot, undefined>(selectionSnapshot(source.pairs), undefined));
    const fullEditor = retainsFullPermissionEditor(resource.resourceType);
    const presentedChoices = computed(() => pairs.value.filter(pair => isPermissionEditorChoiceVisible(resource.resourceType, pair.capability)
        && (fullEditor || pair.editable || selection.values[permissionPairKey(pair.capability, pair.responsibility)])));
    const mayCreate = computed(() => !readDenied.value && (fullEditor || presentedChoices.value.some(pair => pair.editable)));
    let resetCreationAfterRead = false;
    let releaseReviewedCreation = false;
    const dirty = computed(() => creation.dirty || selection.dirty || Object.values(rows).some(row => row.draft.dirty));
    const command = useCommand(readCurrent, true, {dirty: () => dirty.value, unknownMessage: 'draft.leaveUnknown'});
    const awaiting = computed(() => creation.awaitingAuthority || Object.values(rows).some(row => row.draft.awaitingAuthority));
    const blocked = computed(() => !current.value || source.blocked?.() || command.pending.value || command.recovering.value
        || command.uncertain.value || awaiting.value);
    const localBlocked = computed(() => !current.value || command.pending.value || command.recovering.value || command.uncertain.value);
    const reviewUnknown = useCommandReview(command, readCurrent, {eligible: () => current.value, blocked: () => !current.value,
        release: releaseReviewedDraft});

    /** Permanently retire this captured presentation; admitted command settlement remains with its existing owner. */
    function retire(): void { active.value = false; }

    /** Clear only the deliberately released creation presentation; saved definitions remain with the server. */
    function resetCreation(): void {
        creation.accept(metadata(), undefined);
        selection.accept(selectionSnapshot(pairs.value), undefined);
        resetCreationAfterRead = false;
        releaseReviewedCreation = false;
    }

    /** Only an uncertain creation owns that creation draft's deliberate release; row commands cannot discard other input. */
    function releaseReviewedDraft(): void {
        if (releaseReviewedCreation) resetCreation();
    }

    /** Withdraw one saved row's presentation while retaining its unsent or unsettled local draft. */
    function withdrawRow(id: string): void {
        const row = rows[id];
        if (!row) return;
        row.present = false;
        if (!row.draft.dirty && !row.draft.awaitingAuthority) delete rows[id];
    }

    /** Reconcile one qualified page while preserving dirty off-page values without a current-row/action claim. */
    function publish(value: NormalizedPermissionLinkPageContract): void {
        page.value = value;
        for (const id of Object.keys(rows)) withdrawRow(id);

        // Only this fresh qualified page can reconcile current rows. Unknown writes still require deliberate review.
        for (const view of value.links) {
            if (unavailableRows.has(view.id)) continue;
            const existing = rows[view.id];
            if (!existing) rows[view.id] = rowDraft(view);
            else {
                existing.view = {...view, pairs: view.pairs.map(pair => ({...pair}))};
                existing.present = true;
                if (command.uncertain.value) existing.draft.offerReview(metadata(view), view.editToken);
                else existing.draft.receive(metadata(view), view.editToken);
            }
        }
        if (resetCreationAfterRead) resetCreation();
    }

    /** Accept ordinary idle observations only; a preconfirmation observer cannot renew a saved comparison. */
    function receive(value: NormalizedPermissionLinkPageContract, choices: readonly NormalizedPermissionEditorPairContract[] = pairs.value,
        scope: FrontendRequestScope = ownerScope): void {
        if (!current.value || !context.isCurrent(scope, true) || command.pending.value || command.recovering.value
            || command.uncertain.value || awaiting.value) return;
        const retained = pairs.value.filter(pair => selection.values[permissionPairKey(pair.capability, pair.responsibility)]
            && !choices.some(choice => choice.capability === pair.capability && choice.responsibility === pair.responsibility));
        pairs.value = [...choices.map(pair => ({...pair})), ...retained.map(pair => ({...pair, editable: false}))];
        selection.receiveIndependent(selectionSnapshot(pairs.value), undefined);
        if (!readDenied.value) publish(value);
    }

    /** Read on the supplied recovery lifetime and reject obsolete publication rather than presenting it as successful inspection. */
    async function readPage(scope: FrontendRequestScope, isCurrentRead: FrontendValueGetter<boolean>): Promise<void> {
        const selectedOffset = offset.value;

        /** Keep result and rejection publication within this exact command, locale, resource and requested page. */
        function ownsPage(): boolean {
            return isCurrentRead() && current.value && context.isCurrent(scope, true) && offset.value === selectedOffset;
        }

        let value: NormalizedPermissionLinkPageContract;
        try { value = await source.read(selectedOffset, scope); }
        catch (failure) {

            // Unknown-outcome inspection must not renew feedback or become inspected after an obsolete rejection.
            if (!ownsPage()) throw new ObsoleteRequestError();
            if (isReadDenial(failure)) {
                readDenied.value = true;
                page.value = {links: [], manageableCount: 0, insufficientAccessCount: 0};
                for (const id of Object.keys(rows)) withdrawRow(id);
            }
            throw failure;
        }

        if (!ownsPage()) throw new ObsoleteRequestError();
        readDenied.value = false;
        unavailableRows.clear();
        publish(value);
    }

    /** Supply the existing command's default conflict/review reader without nesting another recovery owner. */
    function readCurrent(scope = context.capture(),
        isCurrentRead: FrontendValueGetter<boolean> = () => current.value && context.isCurrent(scope)): Promise<void> {
        return readPage(scope, isCurrentRead);
    }

    /** Start an actual later read through the existing retained recovery owner; failure never renews a token. */
    async function refresh(): Promise<void> {
        if (!current.value || command.pending.value || command.recovering.value) return;
        let ownsRead: FrontendValueGetter<boolean> = () => false;
        const previousNotice = command.noticeRenewal.value;
        const errorRenewal = command.errorRenewal.value;
        try {
            const refreshed = await command.recover((scope, isCurrentRead) => {

                // Only an actually admitted recovery supplies the lifetime for feedback as well as page data.
                ownsRead = () => isCurrentRead() && current.value && context.isCurrent(scope, true);
                return readPage(scope, ownsRead);
            }, false);
            if (refreshed && ownsRead()) {
                if (command.errorRenewal.value === errorRenewal) command.clearRecoveredError('state.loadFailed');
                if (command.notice.value === 'state.savedRefreshFailed' && command.noticeRenewal.value === previousNotice) {
                    command.notice.value = null;
                }
            }
        } catch (failure) {
            if (failure instanceof ObsoleteRequestError || !ownsRead()) return;
            if (command.errorRenewal.value === errorRenewal && command.noticeRenewal.value === previousNotice) {
                if (awaiting.value) command.setReadNotice('state.savedRefreshFailed', failure);
                else command.setReadError('state.loadFailed', failure);
            }
        }
    }

    /** Retire any remembered finite text when the user changes budget mode; finite intent then requires fresh input. */
    function budgetMode(values: PermissionLinkMetadataValues): void { values.remainingUses = ''; }

    /** Capture an actual authorized fixed selection and explicit metadata before dispatching creation once. */
    async function create(): Promise<void> {
        if (blocked.value || !mayCreate.value) return;
        const selected = Object.entries(selection.values).filter(([, enabled]) => enabled).map(([key]) => {

            // A retained unavailable choice must be deliberately cleared, never silently omitted from a new offer.
            const pair = presentedChoices.value.find(pair => permissionPairKey(pair.capability, pair.responsibility) === key && pair.editable);
            if (!pair) throw new InvalidInputError('Selection is no longer available');
            return {capability: pair.capability, responsibility: pair.responsibility};
        });
        if (!selected.length) return;
        const input = {pairs: selected, ...submittedMetadata(creation.values, ['unlimited', 'remainingUses', 'expiresAt'])};
        releaseReviewedCreation = true;
        reviewUnknown.inspected.value = false;
        const result = await command.run(scope => source.create(input, scope), false, true);
        if (!result || !current.value) return;
        creation.confirm(metadata(result));
        resetCreationAfterRead = true;
        await refresh();
    }

    /** Save only submitted mutable fields; returned values confirm presentation but never authorize another write. */
    async function save(id: string): Promise<void> {
        const row = rows[id];
        if (blocked.value || !row?.present || !row.draft.dirty || row.draft.overlappingChanges) return;
        const input: NormalizedPermissionLinkPatchContract = {...submittedMetadata(row.draft.values,
            Object.keys(row.draft.patch) as (keyof PermissionLinkMetadataValues)[]), editToken: row.draft.etag};
        releaseReviewedCreation = false;
        reviewUnknown.inspected.value = false;
        const result = await command.run(scope => source.edit(id, input, scope), false, true);
        if (!result || !current.value) return;
        row.view = {...result, pairs: result.pairs.map(pair => ({...pair}))};
        row.draft.confirm(metadata(result));
        await refresh();
    }

    /** Discontinue only after the actual UI's explicit confirmation, using current definition/revocation comparison. */
    async function discontinue(id: string): Promise<void> {
        const row = rows[id];
        if (blocked.value || !row?.present || row.view.revoked) return;
        const input = {editToken: row.draft.etag};
        releaseReviewedCreation = false;
        reviewUnknown.inspected.value = false;
        const result = await command.run(scope => source.discontinue(id, input, scope), false, true);
        if (!result || !current.value) return;
        row.view = {...result, pairs: result.pairs.map(pair => ({...pair}))};

        // Discontinuation submitted no metadata. Preserve its separate values/baseline and do not adopt the returned token.
        // A subsequent qualified read reconciles those inputs normally; the saved revocation already prevents repeating it.
        await refresh();
    }

    /** Copy is a fresh qualified read/delivery, with no retained secret and no unknown-mutation classification. */
    async function copy(id: string): Promise<void> {
        if (blocked.value || !rows[id]?.present) return;
        let ownsRead: FrontendValueGetter<boolean> = () => false;
        const previousNotice = command.noticeRenewal.value;
        const previousError = command.errorRenewal.value;
        try {
            await command.recover((scope, isCurrentRead) => {

                // Delivery and its failure share the actual current read; no credential is retained for a retry.
                ownsRead = () => isCurrentRead() && current.value && context.isCurrent(scope, true);
                return source.copy(id, scope, ownsRead);
            }, false);
        } catch (failure) {
            if (!ownsRead() || failure instanceof ObsoleteRequestError) return;

            // A confirmed Copy 404 concerns this exact offer. Keep the separately qualified list receipt,
            // but do not let an older observer or pending draft restore this row's display and actions.
            if (isReadDenial(failure) && failure.status === 404) {
                unavailableRows.add(id);
                withdrawRow(id);
            }
            if (command.errorRenewal.value === previousError && command.noticeRenewal.value === previousNotice) {
                command.setReadError('state.loadFailed', failure);
            }
        }
    }

    /** Pagination starts a fresh qualified page; unrelated dirty rows remain unavailable local drafts. */
    async function changePage(next: number): Promise<void> {
        if (localBlocked.value || next < 0 || next >= page.value.manageableCount) return;
        offset.value = next;
        await refresh();
    }

    /** Discard an unavailable row locally without claiming it is absent in storage or issuing any command. */
    function discard(id: string): void { if (!localBlocked.value && rows[id] && !rows[id].present) delete rows[id]; }

    /** Release an unsubmitted creation draft after its choices become unavailable, preserving unknown writes. */
    function discardCreation(): void {
        if (!blocked.value) resetCreation();
    }

    publish(source.page);
    return {resource, current, page, readDenied, offset, pairs, rows, creation, selection, command, reviewUnknown, blocked, localBlocked,
        fullEditor, presentedChoices, mayCreate, dirty, awaiting, retire, budgetMode, receive, refresh, create, save, discontinue, copy,
        changePage, discard, discardCreation};
}
