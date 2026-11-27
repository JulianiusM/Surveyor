/**
 * Coordinates explicit commands, saved-state reconciliation and unsaved-draft departure decisions across Vue features.
 * A mounted command captures actor/context authority once, executes the supplied operation once, and
 * distinguishes confirmed rejection, confirmed save with failed refresh, obsolete results and unknown
 * delivery. Desired-state updates may reconcile from a fresh read; creations/mail-like commands require
 * deliberate human review instead of replay. Draft owners aggregate page/dialog/inline status under one
 * root guard, retaining only scoped pending/unknown-command leases when an editor retires. Field values
 * stay with feature components, and feedback rendering, query data and server authorization retain their owners.
 */

import type {CommandUseDraftProtectionOrigin, FrontendDraftOwner as DraftOwner, FrontendRetainedCommand as RetainedCommand, FrontendCommandDraft, FrontendCommandFeedback, FrontendCommandOutcome, FrontendCommandReviewOptions, FrontendDraftState, FrontendPlainMessageKey, FrontendRecoveryRead, FrontendRequestScope, FrontendAsyncOperation, FrontendScopedOperation, FrontendValueGetter, FrontendVoidCallback} from '../../../types/browser/FrontendUiTypes';
import type {FrontendCommandNotice as CommandNotice, FrontendCommandPresentation, FrontendReadNoticeKey} from '../../../types/browser/FrontendFeedbackTypes';
import type {NavigationFailure, RouteLocationNormalized} from 'vue-router';

import {computed, effectScope, inject, onBeforeUnmount, onMounted, provide, ref, shallowReactive, shallowRef, watch} from 'vue';
import {useRouter} from 'vue-router';
import {useActionState, useFrontend} from '../../app/context';
import {ApiFailure} from '../../app/transport/errors';
import {InvalidInputError} from '../../app/transport/errors';
import {ObsoleteRequestError} from '../../app/transport/errors';
import {useFeedbackError, useReadRetry} from './feedback';
import {frontendDocumentUrl} from '../../../common/lib/frontendIdentity';

// One private injection identity links mounted draft readers; no field values or
// callbacks enter SSR data, query caches, storage or another application request.
const draftOwnerKey = Symbol.for('surveyor.frontend.draft-owner');

/**
 * Create the feature-facing inspect/acknowledge workflow for a command whose delivery remains unknown.
 * Use readSaved or a caller-selected authoritative read through the existing command reconciliation,
 * then allow local release only after inspection and while no read/write or feature block remains.
 * Options retain exact draft/revision/close semantics with the feature; this helper never resubmits a write
 * or treats unchanged saved facts as proof that a creation or mail request failed.
 */
export function useCommandReview(command: Pick<ReturnType<typeof useCommand>, 'pending' | 'recovering' | 'reconcileSafely' | 'acknowledge'>,
    readSaved: FrontendAsyncOperation, options: FrontendCommandReviewOptions) {
    const inspected = ref(false);

    /**
     * Inspect saved facts through the supplied asynchronous read when the feature remains eligible.
     * Set inspected only after command.reconcileSafely reports current successful recovery, then await the
     * optional afterInspect hook with that same read. Failed/retired reconciliation leaves inspection closed;
     * a hook rejection propagates after inspection is recorded and does not replay the original command.
     */
    async function inspectWith(read: FrontendAsyncOperation): Promise<void> {
        if (!options.eligible() || !await command.reconcileSafely(read)) return;
        inspected.value = true;
        await options.afterInspect?.(read);
    }

    /**
     * Run the review workflow using the saved-state reader captured when this review owner was created.
     * Return its Promise so the UI may await completion and observe a feature afterInspect rejection.
     * All eligibility, scoped recovery and inspection-state changes remain in inspectWith; no separate
     * read path or automatic acknowledgement is introduced by this convenience operation.
     */
    function inspect(): Promise<void> { return inspectWith(readSaved); }

    /**
     * Release an explicitly inspected unknown outcome only when this owner has no pending/recovering work or feature block.
     * Ask the command to acknowledge its status before invoking the feature's local release callback.
     * Without completed inspection this operation is inert; it neither proves which write saved nor
     * resubmits the captured draft, and feature-owned release/close behavior remains explicit.
     */
    function acknowledge(): void {
        if (!inspected.value || command.pending.value || command.recovering.value || options.blocked?.()) return;
        command.acknowledge();
        options.release();
    }
    return {inspected, inspect, inspectWith, acknowledge};
}

/**
 * Aggregate one mounted draft and its descendant readers for page/dialog departure and release-update decisions.
 * Descendants register state with the nearest owner; only the root installs Router, identity, update
 * and browser-unload guards. Captured actor scope fences ordinary fields, while separately admitted
 * command leases can protect pending/unknown status after editor unmount. Consent allows departure
 * without itself deleting values; committed navigation or the feature's confirmed-result path owns release.
 */
export function useDraftProtection(draft: FrontendCommandDraft) {
    const context = useFrontend();
    const router = useRouter();
    const parent = inject<DraftOwner | null>(draftOwnerKey, null);
    const ownerScope = context.capture();

    // Availability observes attachment and release as well as each reader's live pending state.
    const children = shallowReactive(new Set<FrontendValueGetter<FrontendDraftState>>());
    const approvedDepartures = new Set<CommandUseDraftProtectionOrigin>();
    const commands = shallowReactive(new Set<RetainedCommand>());
    let mounted = true;

    /**
     * Hold the root-guard cleanup slot until the root's Router and browser subscriptions have been installed.
     * Its initial no-op is safe for child owners, which never own those subscriptions. The root replaces
     * this callback with disposeProtection; disposeIfRetired controls when retained command leases permit
     * that cleanup, so component retirement alone does not abandon an unresolved command.
     */
    let disposeRoot = () => {};
    provide<DraftOwner>(draftOwnerKey, {register, departureBusy, prepareDeparture, retainCommand});

    /**
     * Attach a child's live draft-state getter to this owner's departure aggregation.
     * Retain the getter rather than copying dirty/pending fields, then return a child-specific unregister
     * callback. Field values and edit authority remain in the child, and each departure decision reads
     * current state instead of reusing a stale registration-time snapshot.
     */
    function register(read: FrontendValueGetter<FrontendDraftState>): FrontendVoidCallback {

        // Read current state at each departure decision instead of copying a
        // dirty/pending snapshot that could outlive the child's actual work.
        children.add(read);

        /**
         * Remove this captured child reader from the parent's live draft-state set.
         * Set deletion is idempotent, so normal child retirement cannot unregister siblings or release a
         * separately retained command lease. This operation stores/clears no fields and performs no prompt
         * or command acknowledgement on the child's behalf.
         */
        return function unregister(): void { children.delete(read); };
    }

    /**
     * Combine this still-current mounted draft, all child readers and current scoped command-status leases.
     * Busy/dirty flags accumulate, with the first available unknown-outcome prompt retained; command
     * leases contribute busy/unknown status but never copied field dirtiness. Actor-retired local fields
     * are excluded while newer child/command scopes retain their own ownership, supporting persistent shell forms.
     */
    function readState(): FrontendDraftState {

        // A persistent shell owner can admit later commands after an actor transition.
        // Ordinary fields still belong to their original draft scope; each status lease
        // and child reader supplies its own authority instead of inheriting that scope.
        const currentDraft = mounted && context.isCurrent(ownerScope);
        const state: FrontendDraftState = {
            busy: currentDraft && (draft.busy?.() ?? false),
            dirty: currentDraft && draft.dirty(),
            unknownMessage: currentDraft && draft.uncertain?.() ? draft.unknownMessage : null,
        };
        for (const read of children) {
            const child = read();
            state.busy ||= child.busy;
            state.dirty ||= child.dirty;
            state.unknownMessage ??= child.unknownMessage;
        }
        for (const command of commands) {
            if (!context.isCurrent(command.scope)) continue;
            const retained = command.read();
            state.busy ||= retained.busy;
            state.unknownMessage ??= retained.unknownMessage;
        }
        return state;
    }

    /** Report whether this owner's departure guard is waiting, including its own child operations. */
    function localDepartureBusy(): boolean { return readState().busy; }

    /** Read the same root pending state used for departure consent without prompting or changing a draft. */
    function departureBusy(): boolean { return parent ? parent.departureBusy() : localDepartureBusy(); }

    /**
     * Decide whether a deliberate departure is admitted by the aggregated page/dialog draft state.
     * Pending work blocks without prompting; an unknown result requires its localized acknowledgement
     * prompt even when a destructive command already holds discard consent. Otherwise existing consent
     * permits departure or dirty fields require the discard prompt. Approval alone does not erase drafts.
     */
    function mayLeave(): boolean {
        const state = readState();

        if (state.busy) return false;
        if (state.unknownMessage) return window.confirm(context.messages.value.t(state.unknownMessage));
        if (approvedDepartures.size) return true;
        return !state.dirty || window.confirm(context.messages.value.t('draft.discard'));
    }

    /**
     * Guard Router transitions using their destination/origin document URLs with fragments excluded.
     * Anchor-only movement stays in the same document and bypasses discard/unknown acknowledgement.
     * Actual path/query departure delegates to the same aggregated mayLeave decision used by dialogs
     * and identity transitions, avoiding a second draft state or an alternate consent rule.
     */
    function admitNavigation(to: RouteLocationNormalized, from: RouteLocationNormalized): boolean {
        return frontendDocumentUrl(to.fullPath) === frontendDocumentUrl(from.fullPath) || mayLeave();
    }

    /**
     * Obtain whole-root departure consent before an irreversible command and retain a lease for its originating visit.
     * Children delegate upward so sibling drafts participate in the same decision. Return undefined on
     * rejection or a caller-owned release callback on approval; retain it through the write and first
     * delivery attempt, while pending status and unknown delivery still independently block/require review.
     */
    function prepareDeparture(): FrontendVoidCallback | undefined {
        if (parent) return parent.prepareDeparture();
        if (!mayLeave()) return;
        const departure = {origin: router.currentRoute.value.fullPath};
        approvedDepartures.add(departure);

        /**
         * Remove this captured departure-consent lease after its command's first delivery attempt settles.
         * Repeated release remains harmless even if actor/visit retirement already cleared the set.
         * Releasing consent does not clear fields, acknowledge an unknown write or release the distinct
         * command-status lease that may still protect pending/uncertain work.
         */
        return function releaseDeparture(): void {

            // Set removal is idempotent even after the root retired all leases.
            approvedDepartures.delete(departure);
        };
    }

    /**
     * Retain a live command-status reader with its admitted request scope and originating visit at the root.
     * An optional onDeparture callback acknowledges a settled orphan after actual departure; field values
     * and ordinary edit authority are never captured. Return a release callback so pending/unknown work
     * can protect navigation even when a denied read unmounts the submitting editor first.
     */
    function retainCommand(read: FrontendValueGetter<FrontendDraftState>, scope: FrontendRequestScope, onDeparture?: FrontendVoidCallback): FrontendVoidCallback {
        if (parent) return parent.retainCommand(read, scope, onDeparture);
        const command = {read, scope, onDeparture, origin: router.currentRoute.value.fullPath};
        commands.add(command);

        /**
         * Remove this captured root command lease and re-evaluate retirement cleanup.
         * The operation is idempotent and affects only this admitted command's status, leaving sibling
         * leases and mounted draft readers intact. An unmounted root releases its shared guards only when
         * its final retained command is gone; no command is cancelled or replayed by lease removal.
         */
        return function releaseCommand(): void {
            commands.delete(command);
            disposeIfRetired();
        };
    }

    /**
     * Run root subscription cleanup only after this owner unmounted and no retained command leases remain.
     * Mounted roots keep guarding current drafts, while orphaned pending/unknown commands keep their
     * existing guard lifetime after editor retirement. The installed disposer supplies idempotence;
     * this check does not settle a command or discard any feature-owned values.
     */
    function disposeIfRetired(): void {
        if (!mounted && !commands.size) disposeRoot();
    }

    /**
     * After a successful Router commitment, retire consent and settled orphan-command leases from other document visits.
     * A failed navigation changes neither. Pending leases are never released early; settled unknown
     * leases invoke their optional explicit departure acknowledgement after removal. Fragment-only
     * movement preserves document ownership, and final cleanup occurs only if the root itself retired.
     */
    function retireDepartures(to: RouteLocationNormalized, _from: RouteLocationNormalized,
        failure?: NavigationFailure | void): void {
        if (failure) return;
        const destination = frontendDocumentUrl(to.fullPath);
        for (const departure of approvedDepartures) {
            if (frontendDocumentUrl(departure.origin) !== destination) approvedDepartures.delete(departure);
        }

        // An accepted different visit acknowledges an orphaned unknown outcome. Pending
        // leases cannot reach this branch through our guard, and are never released early.
        for (const command of commands) {
            if (frontendDocumentUrl(command.origin) !== destination && !command.read().busy) {
                commands.delete(command);

                // Persistent shell forms need the same explicit acknowledgement as
                // route forms that reset/unmount. Retire first; release is idempotent.
                command.onDeparture?.();
            }
        }
        disposeIfRetired();
    }

    /**
     * Retire all discard consent and only actor/context-obsolete command leases after an identity transition.
     * A persistent root may already contain newer admitted work, so current leases survive.
     * Unmounted-root cleanup is reconsidered after removal; no HTTP operation is interrupted, and
     * old consent cannot authorize discarding input under a replacement identity.
     */
    function clearDepartures(): void {

        // Consent belongs to the retired visit/actor and cannot authorize discard
        // under the replacement identity, even if this shell remains mounted.
        approvedDepartures.clear();

        // A persistent root can also hold newer commands. Remove only leases whose
        // captured scope retired, leaving current pending/unknown status intact.
        for (const command of commands) {
            if (!context.isCurrent(command.scope)) commands.delete(command);
        }

        // An unmounted root releases its shared guards only after the final lease
        // is gone; mounted roots continue aggregating their remaining children.
        disposeIfRetired();
    }

    /**
     * Allow an automatic release reload only when aggregated state has no busy work, dirty fields or unknown result.
     * Unlike deliberate departure this predicate never opens a discard or acknowledgement prompt.
     * It reads the same live root/child/lease state used for navigation, leaving update delivery and
     * actual reload execution with the application's release-update owner.
     */
    function mayReload(): boolean {
        const state = readState();
        return !state.busy && !state.dirty && !state.unknownMessage;
    }

    /**
     * Ask the browser to protect the document when automatic-safe departure is unavailable.
     * Prevent default and set the native returnValue only for busy, dirty or unknown aggregated state;
     * otherwise leave unload untouched. The browser controls its prompt text, and this callback neither
     * clears drafts nor acknowledges uncertain delivery when the user chooses to stay or leave.
     */
    function beforeUnload(event: BeforeUnloadEvent): void {
        if (mayReload()) return;
        event.preventDefault();
        event.returnValue = '';
    }

    if (parent) {
        const unregister = parent.register(readState);
        onBeforeUnmount(() => { mounted = false; unregister(); });
    } else {
        const removeDepartureObserver = router.afterEach(retireDepartures);
        const removeIdentityGuard = context.registerIdentityGuard(mayLeave);
        const removeUpdateGuard = context.updates.registerGuard(mayReload);

        // Root ownership, rather than RouterView membership, defines this guard's
        // lifetime. The shared header and a retired editor keep the same single guard.
        const removeRouteGuard = router.beforeEach(admitNavigation);

        // Component-owned effects stop on unmount. This detached scope observes only
        // retained command authority until settlement/departure, then releases itself.
        const lifetime = effectScope(true);
        lifetime.run(() => watch([context.epoch, () => context.session.value?.context], clearDepartures, {flush: 'sync'}));
        let disposed = false;

        disposeRoot =

        /**
         * Release the root's installed Router/identity/update guards, detached scope watcher and native unload listener once.
         * Clear departure-consent receipts and use a disposed fence for repeated cleanup. This callback
         * runs only after the unmounted root loses its final retained command lease; it does not interrupt
         * HTTP work, copy feature fields or dispose another root's subscriptions.
         */
        function disposeProtection(): void {
            if (disposed) return;
            disposed = true;

            removeDepartureObserver();
            removeIdentityGuard();
            removeUpdateGuard();
            removeRouteGuard();
            lifetime.stop();
            approvedDepartures.clear();
            window.removeEventListener('beforeunload', beforeUnload);
        };
        onBeforeUnmount(() => {
            mounted = false;

            // Release ordinary draft state now. Outstanding command leases keep only
            // this root's existing guards until result settlement or acknowledgement.
            disposeIfRetired();
        });
        onMounted(() => window.addEventListener('beforeunload', beforeUnload));
    }
    return {mayLeave, mayReload, departureBusy, localDepartureBusy, prepareDeparture, retainCommand};
}

/**
 * Create one form/page command owner with its normal saved-state refresh and optional feature draft rules.
 * requireUnknownReview defaults creation-like uncertainty to explicit review; draft supplies current
 * dirtiness, external busy/uncertain state, recovery eligibility and known-Problem presentation.
 * Expose one-shot execution, authoritative recovery, receipt presentation and departure protection
 * without replaying writes. Confirmed writes remain confirmed when refresh fails; admitted operations
 * can settle after component retirement, while new submissions require a mounted eligible owner.
 */
export function useCommand(refresh: FrontendAsyncOperation, requireUnknownReview = false, draft?: FrontendCommandDraft) {
    const context = useFrontend();
    const router = useRouter();
    const pending = ref(false);
    const recovering = ref(false);
    const uncertain = ref(false);
    const {error, transientError, errorRenewal, feedbackKind, readError: errorReadError, setError, setReadError,
        setInformation: setFeedbackInformation, clearRecoveredError} = useFeedbackError(draft?.problemKey);
    const noticeReceipt = shallowRef<CommandNotice | null>(null);

    // Keep the existing writable notice contract for durable recovery callers.
    // Feature success uses setNotice; assigning a warning never inherits an old
    // success receipt's lifetime or dismissal renewal.
    const notice = computed({

        /**
         * Read the current command notice's semantic message key, returning null when no receipt exists.
         * This writable computed compatibility surface projects the immutable receipt rather than copying
         * localized text. Severity, transient lifetime and causal read identity remain separate receipt
         * projections; reading the key never acknowledges uncertainty or changes command confirmation.
         */
        get: () => noticeReceipt.value?.key ?? null,

        /**
         * Replace or clear the compatibility notice receipt from the supplied semantic key.
         * state.saved becomes transient success; other non-null direct assignments become durable warnings.
         * Create a new receipt identity so later presentation can distinguish renewals, leaving operation-specific
         * confirmed success wording to setNotice and leaving command uncertainty/status leases unchanged.
         */
        set: (key: FrontendPlainMessageKey | null) => {
            noticeReceipt.value = key === null ? null : {key, kind: key === 'state.saved' ? 'success' : 'warning',
                transient: key === 'state.saved'};
        },
    });
    const noticeKind = computed(() => noticeReceipt.value?.kind ?? 'warning');
    const transientNotice = computed(() => noticeReceipt.value?.transient ?? false);
    const noticeRenewal = computed(() => noticeReceipt.value);
    const noticeReadError = computed(() => noticeReceipt.value?.readError ?? null);
    const readRetryAvailable = useReadRetry(() => noticeReadError.value ?? errorReadError.value);
    const outcome = shallowRef<FrontendCommandOutcome | null>(null);
    const needsUnknownReview = ref(requireUnknownReview);

    // Consumers may explain the current command's manual review without
    // confusing unrelated dirty fields with an unconfirmed creation outcome.
    const reviewRequired = computed(() => needsUnknownReview.value);
    const unknownMessage = draft?.unknownMessage ?? 'draft.leaveUnknown';
    const externalBusy = draft?.busy;
    let commandScope: FrontendRequestScope | undefined;
    let releaseCommandProtection: FrontendVoidCallback | undefined;
    let mounted = true;
    onBeforeUnmount(() => { mounted = false; });
    const action = useActionState({eligible: ownsCommand, pending: () => pending.value,
        blocked: () => recovering.value || uncertain.value});

    // Recovery can itself establish session admission. Its generic lifetime must
    // not depend on the resource-read barrier that this operation may reopen.
    const recoveryAction = useActionState({eligible: mayRecoverCommand,
        pending: () => pending.value || recovering.value});
    const readRecoveryAction = useActionState({eligible: mayReconcileRead,
        pending: () => pending.value || recovering.value});
    const protection = useDraftProtection({
        dirty: () => draft?.dirty() ?? false,
        busy: () => pending.value || recovering.value || (draft?.busy?.() ?? false),
        uncertain: () => uncertain.value || (draft?.uncertain?.() ?? false),
        unknownMessage,
    });

    /**
     * Report whether this form/page component remains mounted for admitting a new command.
     * The shared action state combines this predicate with pending/recovering/uncertain dispatch guards.
     * Already admitted work keeps its captured scope and settlement path after unmount; this predicate
     * does not cancel that work or establish current server permission by itself.
     */
    function ownsCommand(): boolean { return mounted; }

    /**
     * Allow recovery only while mounted and while the optional feature recovery-eligibility getter permits it.
     * Absence of that getter defaults to eligible, leaving shared action state to enforce Session/pending
     * admission. Recovery may itself reopen resource-read admission, so this predicate deliberately does
     * not require the normal resource-read barrier already to be open.
     */
    function mayRecoverCommand(): boolean { return mounted && (draft?.recoveryEligible?.() ?? true); }

    /**
     * Admit generic feedback Retry only for a retained causal read failure after its server cooldown.
     * Require recovery action availability and reject uncertain writes, whose deliberate review belongs
     * to the feature. The predicate reads the existing notice/error identity and starts neither a GET
     * nor an acknowledgement; a click still executes through reconcileRead and captured recovery scope.
     */
    function mayReconcileRead(): boolean {

        // Unknown write review remains the feature's explicit operation. This
        // action can neither repeat a write nor acknowledge uncertain creation.
        return !uncertain.value && !!(noticeReadError.value ?? errorReadError.value)
            && readRetryAvailable.value && recoveryAction.isAvailable();
    }

    /**
     * Retry this still-owned failed read through the command's existing authoritative reconciliation path.
     * Capture feedback identity/renewal before awaiting, and clear the matching load warning only if
     * current reconciliation succeeds without a newer receipt replacing it. Shared pending/recovery
     * leases prevent duplicate clicks; this control never resubmits a write or acknowledges unknown creation.
     */
    async function reconcileRead(): Promise<boolean> {
        if (!readRecoveryAction.isAvailable()) return false;
        const reviewedError = errorReadError.value;
        const reviewedErrorRenewal = errorRenewal.value;

        // Reuse this command's captured read lifetime and exact refresh callback,
        // even when the failed query belongs to an enclosing feature section.
        // Ordinary feature Refresh controls own an outer pending flag. This
        // shared control instead uses the existing retained read lifetime, so
        // a second click cannot start/cancel another reconciliation GET.
        const reconciled = await reconcileSafely(readForRecovery);
        if (reconciled && errorReadError.value === reviewedError && errorRenewal.value === reviewedErrorRenewal)
            clearRecoveredError('state.loadFailed');
        return reconciled;
    }

    /**
     * Adapt the command's normal refresh to the retained authority-read lifetime without publishing a second failure surface.
     * Resource query failures keep their throwing contract and causal state so reconcileSafely can
     * renew only the existing feedback receipt. This operation reuses readAuthority's captured actor,
     * document and component fences instead of opening an independent recovery lease.
     */
    function readForRecovery(): Promise<boolean> {
        return readAuthority(refreshAuthority, false);
    }

    /**
     * Expose only current busy/recovery/external-busy status and this command's unknown-outcome message.
     * The returned snapshot is read live by the root's retained command lease and always reports dirty false.
     * No form fields, protected DTO or feature callback is copied into another owner; ordinary mounted
     * draft dirtiness continues through the component-tree draft registration.
     */
    function readCommandState(): FrontendDraftState {
        return {busy: pending.value || recovering.value || (externalBusy?.() ?? false), dirty: false,
            unknownMessage: uncertain.value ? unknownMessage : null};
    }

    /**
     * Acknowledge settled status when a persistent form's captured command scope belongs to a retired actor/context.
     * Do nothing while its write remains pending or when its scope is still current. The HTTP operation
     * is never interrupted; its own finally path releases pending work, while this transition removes
     * obsolete uncertainty/feedback that must not attach to a replacement identity.
     */
    function retireSettledCommand(): void {
        if (commandScope && !pending.value && !context.isCurrent(commandScope)) acknowledge();
    }
    watch([context.epoch, () => context.session.value?.context], retireSettledCommand, {flush: 'sync'});

    /**
     * Release and forget this command's retained root status lease when one exists.
     * Repeated calls are harmless because the handle is cleared after invocation. This cleanup affects
     * only the command lease, leaving feature values, departure-consent handles and sibling commands
     * with their owners; it does not decide whether a write was confirmed or safe to retry.
     */
    function releaseProtection(): void {
        releaseCommandProtection?.();
        releaseCommandProtection = undefined;
    }

    /**
     * Read authoritative saved state under captured component/actor/document/command identity and report current eligibility.
     * Use the optional reader or normal refresh; unknown writes retain a protected authority-read lifetime.
     * A current fresh read acknowledges desired-state uncertainty only when explicit review is unnecessary;
     * creation-like uncertainty remains for the feature's review. Clear only unchanged stale/saved-refresh
     * receipts. Current read failures propagate, while obsolete completion returns false without replacing feedback.
     */
    async function reconcile(read: FrontendRecoveryRead = refreshAuthority): Promise<boolean> {
        if (!recoveryAction.isAvailable()) return false;
        const scope = context.capture();
        const origin = frontendDocumentUrl(router.currentRoute.value.fullPath);
        const reviewedCommand = commandScope;
        const reviewedUnknown = uncertain.value;
        const reviewedNotice = noticeReceipt.value;

        // An unknown write's reconciliation is protected recovery. An ordinary
        // background/resource refresh can still retire with its page. Both must
        // retain the command identity captured before the read, because an older
        // GET cannot acknowledge a later independently submitted unknown mutation.
        let currentRead = true;
        try {
            if (reviewedUnknown) currentRead = await readAuthority(read, false);
            else await read(scope, ownsReconciliation);
        } catch (failure) {

            // The query retains its own failure. An obsolete caller must not replace
            // a newer command's unknown warning or attach feedback to another list.
            if (ownsReconciliation()) throw failure;
            return false;
        }
        if (!ownsReconciliation() || !currentRead) return false;

        // A resource read can reconcile a desired-state update. It cannot identify a created
        // row or prove that mail/registration failed; those commands need deliberate review.
        if (reviewedUnknown && !needsUnknownReview.value) acknowledge();
        else if (noticeReceipt.value === reviewedNotice && (reviewedNotice?.key === 'state.stale'
            || reviewedNotice?.key === 'state.savedRefreshFailed')) {

            // Refresh clears its own read warning, while validation and
            // confirmed success retain their independently owned transient lifetime.
            notice.value = null;
        }
        return true;

        /**
         * Check that this reconciliation still belongs to the mounted component, captured actor and original document visit.
         * Also require the same command-scope object, preventing an older GET from acknowledging a newer
         * unknown write. Fragment changes remain within the document; this predicate controls publication
         * and follow-up eligibility without inferring saved state or server authorization from a cache.
         */
        function ownsReconciliation(): boolean {
            return mounted && context.isCurrent(scope) && commandScope === reviewedCommand
                && frontendDocumentUrl(router.currentRoute.value.fullPath) === origin;
        }
    }

    /**
     * Run deliberate UI recovery through reconcile and consume a current read rejection at its existing feedback surface.
     * Return false on failure instead of leaking an unhandled event-handler rejection. Renew only an
     * unchanged causal stale/saved-refresh or load-warning receipt; newer validation/command feedback
     * remains untouched. All authority/currentness and uncertainty acknowledgement rules stay in reconcile.
     */
    async function reconcileSafely(read: FrontendRecoveryRead = refreshAuthority): Promise<boolean> {
        const reviewedNotice = noticeReceipt.value;
        const reviewedError = errorReadError.value;
        const reviewedErrorRenewal = errorRenewal.value;
        try {

            // Keep all current-actor, command and fresh-read checks in reconcile;
            // consuming delivery failure never acknowledges or retries a write.
            return await reconcile(read);
        } catch (failure) {
            if (failure instanceof ObsoleteRequestError) return false;

            // The read owner retains its failure, cooldown and last admitted data.
            // Renew only this still-owned read identity after a failed Retry so
            // the common notice does not describe the previous GET indefinitely.
            if (noticeReceipt.value === reviewedNotice && reviewedNotice?.readError
                && (reviewedNotice.key === 'state.stale' || reviewedNotice.key === 'state.savedRefreshFailed')) {
                setReadNotice(reviewedNotice.key, failure);
            } else if (reviewedError && errorReadError.value === reviewedError && errorRenewal.value === reviewedErrorRenewal) {
                setReadError('state.loadFailed', failure);
            }
            return false;
        }
    }

    /**
     * Recover authoritative Session/resource state with a caller-supplied reader or the normal refresh.
     * The presentFailure flag chooses this command's durable load-warning surface versus propagating
     * the read failure to a confirmed parent command. Both paths use the same retained recovery lifetime;
     * a successful read never proves a creation/mail request failed and never replays its operation.
     */
    async function recover(read: FrontendRecoveryRead = refreshAuthority, presentFailure = true): Promise<boolean> {

        // Related editors propagate failure to their confirmed parent command. They
        // still share this same retained read lifetime instead of duplicating leases.
        return readAuthority(read, presentFailure);
    }

    /**
     * Perform one admitted authoritative read while retaining root status protection for its entire asynchronous lifetime.
     * Capture actor/document/component identity and pass both scope and a currentness predicate to the reader.
     * Return whether it still belongs to this owner; presentFailure consumes a current failure into this
     * unchanged load-warning receipt, otherwise rejection propagates to the read owner. Finally release
     * recovery status even after retirement, without interrupting the reader's authoritative Session update.
     */
    async function readAuthority(read: FrontendRecoveryRead, presentFailure: boolean): Promise<boolean> {
        if (!recoveryAction.isAvailable()) return false;
        const scope = context.capture();
        const origin = frontendDocumentUrl(router.currentRoute.value.fullPath);
        const reviewedErrorRenewal = errorRenewal.value;
        recovering.value = true;
        const releaseRecovery = protection.retainCommand(readCommandState, scope);

        /**
         * Report whether this recovery still belongs to the mounted owner, captured actor/context and original document URL.
         * The reader uses this predicate to stop obsolete feature follow-up publication while its authoritative
         * Session update may still complete. Fragments do not replace the document, and currentness alone
         * never establishes that a skipped or failed reader successfully refreshed saved facts.
         */
        function isCurrentRead(): boolean {
            return mounted && context.isCurrent(scope)
                && frontendDocumentUrl(router.currentRoute.value.fullPath) === origin;
        }

        try {
            await read(scope, isCurrentRead);
            const current = isCurrentRead();
            if (current && presentFailure && errorRenewal.value === reviewedErrorRenewal) clearRecoveredError('state.loadFailed');
            return current;
        } catch (failure) {

            // Only this recovery owns its durable warning. A retired page cannot attach
            // feedback to a later form, and recovery cannot erase unrelated validation.
            if (isCurrentRead() && presentFailure && errorRenewal.value === reviewedErrorRenewal) setReadError('state.loadFailed', failure);
            if (!presentFailure) throw failure;
            return false;
        } finally {
            recovering.value = false;
            releaseRecovery();
            retireSettledCommand();
        }
    }

    /**
     * Invoke the normal refresh callback captured by this command owner and return its asynchronous result.
     * This adapter accepts no copied query state and leaves the callback's own admission/failure contract
     * intact. readAuthority and reconcile supply the surrounding captured lifetime; the refresh itself
     * remains the feature's existing saved-state read rather than a command replay.
     */
    function refreshAuthority(): Promise<unknown> {
        return refresh();
    }

    /**
     * Clear settled uncertainty, feedback, notice and outcome, then release this command's retained status lease.
     * Pending writes or recovery reads make acknowledgement inert. The caller must obtain deliberate
     * review or committed-departure consent where required; this local cleanup neither proves which
     * write saved nor changes feature values, captured edit revisions or server state.
     */
    function acknowledge(): void {
        if (pending.value || recovering.value) return;
        uncertain.value = false;
        setError(null);
        notice.value = null;
        outcome.value = null;
        releaseProtection();
    }

    /**
     * Publish a caller-classified informational no-op through the shared feedback receipt and clear the prior notice.
     * The message remains a semantic key with transient renewal/localization owned by useFeedbackError.
     * No write/status lease is opened, and this presentation operation does not acknowledge uncertainty
     * or turn a rejected command into a confirmed save.
     */
    function setInformation(key: FrontendPlainMessageKey): void {
        notice.value = null;
        setFeedbackInformation(key);
    }

    /**
     * Publish the caller's confirmed-success semantic key through the command's standard success-receipt path.
     * Feature wording remains caller-owned, while severity, transient lifetime and repeated renewal
     * remain shared. The setter does not execute a command or infer confirmation from a refresh; callers
     * must supply an already established success outcome.
     */
    function setNotice(key: FrontendPlainMessageKey): void {
        publishNotice(key);
    }

    /**
     * Create a new immutable transient success receipt for the supplied semantic message key.
     * A fresh object renews even identical success text while translation stays with the renderer.
     * Only the operation/caller establishes confirmation; this helper controls presentation identity
     * and never changes uncertainty, saved facts, query admission or a draft/status lease.
     */
    function publishNotice(key: FrontendPlainMessageKey): void {
        noticeReceipt.value = {key, kind: 'success', transient: true};
    }

    /**
     * Create a durable warning receipt for a stale/saved-refresh failure using its safe semantic key.
     * Retain the actual Error reference when available so common/query notices can join the same failure.
     * Non-Error rejections keep the warning without a fabricated causal identity; query freshness,
     * server cooldown and retry execution remain with the existing read owner.
     */
    function setReadNotice(key: FrontendReadNoticeKey, failure: unknown): void {
        noticeReceipt.value = {key, kind: 'warning', transient: false,
            ...(failure instanceof Error ? {readError: failure} : {})};
    }

    /**
     * Execute the supplied scoped operation once if this mounted command action is currently available.
     * Capture identity before dispatch, retain root status through the optional refresh, and return only
     * a confirmed current result, including a confirmed write whose refresh failed. refreshAfter controls
     * the saved-state read; reviewUnknown controls deliberate review; feedback selects confirmed/no-op
     * wording. Generated input or confirmed ApiFailure rejection preserves the draft, 412 refreshes remote
     * facts without adopting a new edit token, and unknown delivery locks further writes until recovery/review.
     * Every path releases pending/update accounting; uncertainty alone retains its scoped status lease.
     */
    async function run<T>(operation: FrontendScopedOperation<T>, refreshAfter = true,
        reviewUnknown = requireUnknownReview, feedback?: FrontendCommandFeedback): Promise<T | undefined> {

        // A delayed preflight can finish after admission retires its form. Reject
        // that new submission before capturing authority or retaining a status lease.
        // Work admitted before unmount keeps its existing deferred steps and settlement.
        if (!action.isAvailable()) return;

        // Capture authority before submission; a later identity change retires this result.
        const scope = context.capture();
        commandScope = scope;
        pending.value = true;
        releaseCommandProtection = protection.retainCommand(readCommandState, scope, acknowledge);
        setError(null);
        notice.value = null;
        needsUnknownReview.value = reviewUnknown;
        outcome.value = {confirmation: 'pending', refresh: 'not-requested'};
        const finishUpdateCommand = context.updates.commandStarted();
        let confirmed = false;
        let result: T | undefined;

        try {
            result = await operation(scope);
            if (!context.isCurrent(scope)) {
                outcome.value = {confirmation: 'obsolete', refresh: 'not-requested'};
                return;
            }
            confirmed = true;
            outcome.value = {confirmation: 'confirmed', refresh: refreshAfter ? 'pending' : 'not-requested'};

            // Confirmation belongs to the write. A following read failure cannot undo it.
            if (refreshAfter) {

                // Returning from a native confirmation can trigger focus/session
                // revalidation while the write settles. Join that existing read
                // before refreshing instead of treating its temporary dispatch
                // barrier as a failed saved-state read. No new session request or
                // command replay is needed; real read failures still reach below.
                if (!context.mayRead(scope) && context.sessionRead.value.pending) await context.refreshSession();
                if (!context.isCurrent(scope)) throw new ObsoleteRequestError();
                await refresh();
                outcome.value = {confirmation: 'confirmed', refresh: 'succeeded'};
            }
            if (!context.isCurrent(scope)) {
                outcome.value = {confirmation: 'obsolete', refresh: outcome.value.refresh};
                return;
            }

            // Successful maintenance can deliberately have no success notice.
            // This presentation choice leaves confirmation and every failure path intact.
            if (feedback?.success !== null) publishNotice(feedback?.success ?? 'state.saved');
        } catch (failure) {

            // Actual actor retirement still closes every result. Before confirmation,
            // intentional disposal also keeps its existing obsolete outcome.
            if (!context.isCurrent(scope) || (!confirmed && failure instanceof ObsoleteRequestError)) {
                outcome.value = {confirmation: 'obsolete', refresh: outcome.value?.refresh ?? 'not-requested'};
                return;
            }
            if (confirmed) {

                // Routine session verification can pause/cancel the follow-up read
                // without retiring this actor. Preserve the completed write's result
                // so its form releases submitted input instead of offering it again.
                outcome.value = {confirmation: 'confirmed', refresh: 'failed'};
                setReadNotice('state.savedRefreshFailed', failure);
            } else if (failure instanceof InvalidInputError) {
                outcome.value = {confirmation: 'rejected', refresh: 'not-requested'};

                // Keep the feature's validated field diagnostic localized across
                // language changes. Other callers retain the common fallback.
                setError(failure);
            } else if (failure instanceof ApiFailure && failure.confirmedRejection) {
                outcome.value = {confirmation: 'rejected', refresh: 'not-requested'};

                // Operations may identify a known no-op as information without
                // replacing shared receipt timing, localized wording or placement.
                // The validated rejection still retains its honest outcome.
                const information = failure.problem && feedback?.rejectionInformation?.[failure.problem.code];
                if (information) setFeedbackInformation(information);
                else setError(failure);

                // A stale inline edit stays a draft. Refresh only the remote representation;
                // its mounted component still requires explicit review before adopting a new token.
                // A retired editor keeps the known rejection but cannot start another read.
                if (failure.status === 412 && ownsCommand()) {
                    try {
                        await refresh();
                    } catch {

                        // The known conflict remains visible when its reconciliation read fails.
                    }
                }
            } else {
                outcome.value = {confirmation: 'unknown', refresh: 'not-requested'};
                uncertain.value = true;
                notice.value = 'state.unknownOutcome';

                // Validated server text can explain an uncertain write without
                // proving rejection or permitting replay. Keep that diagnostic
                // durable; proxy/HTML/network exception text stays generic.
                if (failure instanceof ApiFailure && failure.safeDetail !== null) {
                    setError(failure, 'durable');
                }
            }
        } finally {
            pending.value = false;
            if (!context.isCurrent(scope)) {
                uncertain.value = false;
                setError(null);
                notice.value = null;
            }

            // Follow-up reads are part of the protected command lifetime. A known result
            // releases it now; uncertainty remains until explicit acknowledgement or a
            // committed departure, even when the submitting component already retired.
            if (!uncertain.value || !context.isCurrent(scope)) releaseProtection();
            finishUpdateCommand();
        }
        return confirmed ? result : undefined;
    }

    /**
     * Clear only this command's current error presentation descriptor through the feedback setter.
     * The command outcome, unknown-delivery flag, root status lease and feature draft remain unchanged.
     * Dismissing a visible alert therefore cannot acknowledge uncertainty, infer successful delivery
     * or enable replay of the original operation.
     */
    function dismissError(): void { setError(null); }

    /**
     * Clear only this command's current notice receipt through its compatibility surface.
     * This retires visible success/warning presentation without changing the admitted operation's outcome,
     * unknown-delivery state or retained protection. Feature drafts and read-query state stay with their
     * owners; dismissal is never a substitute for deliberate unknown-outcome acknowledgement.
     */
    function dismissNotice(): void { notice.value = null; }

    // Share the actual refs rather than copying their current values into another
    // reactive store. No write, draft or authority callback reaches presentation;
    // guarded read-only recovery delegates to this same command owner.
    const feedback: FrontendCommandPresentation = {error, transientError, errorRenewal, feedbackKind,
        notice, noticeKind, transientNotice, noticeRenewal, uncertain, errorReadError, noticeReadError,
        readRecoveryAction, reconcileRead, dismissError, dismissNotice};

    return {action, recoveryAction, pending, recovering, uncertain, reviewRequired, feedback, error, transientError, errorRenewal, feedbackKind,
        notice, noticeKind, transientNotice, noticeRenewal, outcome, setError, setInformation, setNotice,
        clearRecoveredError, setReadError, setReadNotice, run, reconcile, reconcileSafely, recover, acknowledge,
        mayLeave: protection.mayLeave, departureBusy: protection.departureBusy, localDepartureBusy: protection.localDepartureBusy,
        prepareDeparture: protection.prepareDeparture};
}
