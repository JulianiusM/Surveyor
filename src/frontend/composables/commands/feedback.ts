/**
 * Owns reusable presentation behavior for command outcomes and failed reads throughout the Vue application.
 * Feature command/read owners supply semantic message identities, validated failures and live source getters;
 * this module localizes them at render time, exposes server cooldown availability, starts transient receipt
 * expiry only after actual disclosure, and joins duplicate read notices by causal Error identity. Timers,
 * DOM observers and page-cache listeners belong to mounted presentation lifetimes. No helper retries a
 * request, replays a command, copies protected query data or promotes arbitrary exception text to a notice.
 */


import type {ProblemContract, SafeProblemDetailsContract} from '../../../types/shared/ApiSchemas';
import type {FrontendNoticeLifetime as NoticeLifetime, FrontendNoticePresentationSource, FrontendReadFailureDescriptor, FrontendFeedbackKind, FrontendFeedbackLifetime, FrontendReadErrorGetter} from '../../../types/browser/FrontendFeedbackTypes';
import type {ComputedRef, InjectionKey, Ref} from 'vue';
import type {LocalizationContext, MessageKey} from '../../../types/shared/LocalizationTypes';

import type {FrontendContext, FrontendPlainMessageKey, FrontendProblemPresentation, FrontendValueGetter, FrontendVoidCallback} from '../../../types/browser/FrontendUiTypes';
import {computed, onBeforeUnmount, onMounted, onUpdated, ref, shallowReactive, shallowRef, toRaw, watch} from 'vue';
import {useFrontend, canRetryRead} from '../../app/context';
import {ApiFailure} from '../../app/transport/errors';
import {InvalidInputError} from '../../app/transport/errors';
import {validateProblem} from '../../../../.generated/api/v1/browser/validateProblem.mjs';
import {formatFieldDiagnostic, formatInputDiagnostic} from '../../../common/localization/inputValidation';

// One shared lifetime governs transient receipts in the shell and its dialogs.
const transientNoticeLifetimeMs = 10_000;

/** Presentation scope supplied by the shell and overridden by the shared dialog.
 * It contains no command state: every receipt stays with its existing owner. */
export const noticeTargetKey: InjectionKey<Readonly<Ref<HTMLElement | null>>> = Symbol('frontend.notice-target');

/**
 * Expose a computed retry-availability flag for the caller's current read-error getter.
 * Observe server-provided ApiFailure deadlines and schedule bounded browser wakeups after mount;
 * SSR creates no timers, and error replacement/unmount retires the previous wakeup. Becoming available
 * does not execute a GET: the read owner still admits and performs every explicit retry.
 */
export function useReadRetry(error: FrontendReadErrorGetter) {
    const deadlineReady = ref(canRetryRead(error()));
    const available = computed(() => deadlineReady.value && canRetryRead(error()));
    let mounted = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    /**
     * Recompute availability from the current error and replace this owner's previous deadline timer.
     * Only a mounted, currently unavailable ApiFailure with a concrete retryAt schedules another wakeup;
     * signed-32-bit delay clamping handles distant deadlines without timer overflow. This callback may
     * reschedule itself until the server deadline expires and never changes the retained error or sends a request.
     */
    function scheduleDeadline(): void {
        clearDeadline();
        const failure = error();
        deadlineReady.value = canRetryRead(failure);

        // SSR never creates timers. Mounted clients wake once at the server deadline,
        // without starting a GET or inventing a different backoff policy.
        if (mounted && !deadlineReady.value && failure instanceof ApiFailure && failure.retryAt !== null) {

            // Browser timers use a signed 32-bit delay. A long server deadline must
            // remain closed and wake in bounded steps instead of overflowing into a loop.
            const delay = Math.min(2_147_483_647, Math.max(0, failure.retryAt - Date.now()) + 1);
            timer = setTimeout(scheduleDeadline, delay);
        }
    }

    /**
     * Cancel the currently recorded server-deadline wakeup, when present, and clear its handle.
     * Repeated cleanup is harmless and is shared by deadline replacement and component retirement.
     * The error getter and availability state remain with their existing owners; no retry is acknowledged.
     */
    function clearDeadline(): void {
        if (timer !== undefined) clearTimeout(timer);
        timer = undefined;
    }

    watch(error, scheduleDeadline, {flush: 'sync'});
    onMounted(() => { mounted = true; scheduleDeadline(); });
    onBeforeUnmount(() => { mounted = false; clearDeadline(); });
    return available;
}

/**
 * Project the current ApiFailure retryAt only while the supplied availability ref remains false.
 * Return undefined for other errors, absent deadlines or an available retry; this is display metadata
 * for the read-state notice. The caller's existing availability timer provides reactivity at expiry,
 * so this projection creates no timer, mutates no failure and initiates no read.
 */
export function useReadRetryAt(error: FrontendReadErrorGetter, available: Readonly<Ref<boolean>>): ComputedRef<number | undefined> {
    return computed(() => {
        const failure = error();
        return !available.value && failure instanceof ApiFailure && failure.retryAt !== null
            ? failure.retryAt : undefined;
    });
}

/**
 * Test whether the supplied notice element is connected, outside explicitly hidden ancestors and has layout rectangles.
 * This combines disclosure attributes/classes with actual geometry before transient expiry begins.
 * The predicate reads the current DOM only; it does not prove viewport intersection, user attention or
 * request admission, and it never changes focus, styles or the element's lifetime.
 */
export function isElementVisible(element: HTMLElement): boolean {
    return element.isConnected
        && !element.closest('[hidden], .d-none, [aria-hidden="true"]') && !!element.getClientRects().length;
}

/**
 * Attach one ten-second visible lifetime to the caller's mounted transient receipt element.
 * The transient getter distinguishes durable warnings/progress; renewal identifies a new semantic receipt
 * even when its translated text is identical. Hidden receipts wait for disclosure, and ordinary locale or
 * DOM updates preserve an existing deadline. Dismiss is called only for the still-current receipt;
 * unmount/page-cache pause releases this owner's timers and observers without disposing command state.
 */
export function useTransientNotice(element: Ref<HTMLElement | null>, transient: FrontendValueGetter<boolean>,
    renewal: FrontendValueGetter<unknown>, dismiss: FrontendVoidCallback): void {
    let mounted = false;
    let paused = false;
    let listening = false;
    let observer: MutationObserver | undefined;
    let lifetime: NoticeLifetime | undefined;

    /**
     * Disconnect and forget the transient receipt's current MutationObserver, if one exists.
     * This idempotent cleanup is used before rebinding DOM observation and on pause/unmount.
     * It does not clear the receipt timer by itself, because movement/translation may preserve that lifetime.
     */
    function stopObservation(): void {
        observer?.disconnect();
        observer = undefined;
    }

    /**
     * Cancel this receipt's scheduled expiry and forget its lifetime identity.
     * Cleanup is local to this notice and cannot cancel another owner's receipt or mutate its command result.
     * Pause, retirement and replacement use this operation; a later eligible disclosure may create a fresh lifetime.
     */
    function cancelLifetime(): void {

        // This receipt owns its timer directly. Retiring it cannot cancel another
        // notice's interval or depend on a DOM observer's global registry.
        if (lifetime?.timer !== undefined) clearTimeout(lifetime.timer);
        lifetime = undefined;
    }

    /**
     * Rebind DOM visibility observation to the current mounted transient receipt and lifecycle listeners.
     * SSR, paused/unmounted owners, durable notices and missing elements retire the scheduled lifetime.
     * A changed element or renewal value starts a different receipt, while ordinary translation/movement
     * retains its existing deadline. The observer watches disclosure changes and never performs network work.
     */
    function observeNotice(): void {
        stopObservation();
        setLifecycleListeners(mounted && transient());

        // SSR and durable progress/warnings never schedule transient dismissals.
        if (!mounted || paused || !transient() || !element.value) {
            cancelLifetime();
            return;
        }

        // Reactive translation and movement into the shared host belong to the
        // same outcome. Only a new semantic receipt may renew its deadline.
        if (lifetime && (lifetime.element !== element.value || !Object.is(lifetime.renewal, renewal()))) cancelLifetime();

        // Vue owns this node and its ancestors, including disclosure, relocation
        // and the receipt's timer. No other feedback owner can remove or renew it.
        observer = new MutationObserver(refreshVisibility);
        observer.observe(document.body, {subtree: true, childList: true,
            attributes: true, attributeFilter: ['class', 'style', 'hidden', 'role', 'aria-hidden']});
        refreshVisibility();
    }

    /**
     * Start expiry once the current mounted, unpaused transient element has actual visible geometry.
     * Hidden or absent nodes wait without a timer. An existing lifetime, including one whose timer has
     * already fired, is retained until explicit renewal/retirement so a subsequent DOM mutation cannot
     * reschedule dismissal of the same completed receipt.
     */
    function refreshVisibility(): void {
        const target = element.value;
        if (!mounted || paused || !transient() || !target || !isElementVisible(target)) return;
        if (!lifetime) {
            const started: NoticeLifetime = {element: target, renewal: renewal()};
            lifetime = started;
            started.timer = setTimeout(expireReceipt, transientNoticeLifetimeMs);

            /**
             * Complete the captured receipt's timer without forgetting its already-expired lifetime.
             * Call the supplied dismiss callback only if the component remains mounted, unpaused, transient and
             * still owns the exact same lifetime and renewal identity. A replaced or retired receipt therefore
             * cannot be dismissed by an older timer; command state is never inferred from elapsed presentation time.
             */
            function expireReceipt(): void {

                // Retain the expired receipt until renewal/retirement, so a later
                // DOM change cannot schedule the same completed outcome again.
                started.timer = undefined;
                if (mounted && !paused && lifetime === started && transient()
                    && Object.is(started.renewal, renewal())) dismiss();
            }
        }
    }

    /**
     * Add or remove this transient presentation's pagehide/pageshow handlers exactly when enabled changes.
     * The handlers exist only while mounted transient feedback requires them, avoiding duplicate listeners
     * on rerenders. Removing listeners affects browser-cache observation only, leaving receipt cancellation
     * to its explicit timer owner and leaving all read/command lifetimes untouched.
     */
    function setLifecycleListeners(enabled: boolean): void {
        if (enabled === listening) return;
        listening = enabled;
        if (enabled) {
            window.addEventListener('pagehide', pauseNotice);
            window.addEventListener('pageshow', resumeNotice);
        } else {
            window.removeEventListener('pagehide', pauseNotice);
            window.removeEventListener('pageshow', resumeNotice);
        }
    }

    /**
     * Suspend this presentation on pagehide and release its DOM observer and expiry timer.
     * The retained component can resume after a persisted page-cache restoration without accumulating
     * old listeners/timers. Pausing clears no feature receipt, changes no draft and never acknowledges a command.
     */
    function pauseNotice(): void {
        paused = true;
        stopObservation();
        cancelLifetime();
    }

    /**
     * Resume observation only for a persisted pageshow restoration of this browser document.
     * Clear the local pause fence and re-evaluate the current receipt's eligibility and actual disclosure.
     * An ordinary non-persisted event is ignored; the helper performs no refresh or command replay on return.
     */
    function resumeNotice(event: PageTransitionEvent): void {
        if (!event.persisted) return;
        paused = false;
        observeNotice();
    }

    // A repeated outcome can have identical text. Its owning receipt still renews
    // feedback, independently of unrelated changes or another component's message.
    watch(() => [element.value, transient(), renewal()], observeNotice, {flush: 'post'});
    onMounted(() => {
        mounted = true;
        observeNotice();
    });
    onBeforeUnmount(() => {
        mounted = false;
        stopObservation();
        cancelLifetime();
        setLifecycleListeners(false);
    });
}

/**
 * Render an already transport-validated known Problem or safe future-problem detail with the supplied locale context.
 * Unknown schema variants retain their safe detail verbatim. Known validation diagnostics prefer structural
 * field/rule formatting; otherwise an optional feature selector chooses a key before the Problem's own key
 * and parameters are translated. No unvalidated code, guessed key or exception HTML drives behavior.
 */
export function problemMessage(messages: LocalizationContext,
    problem: ProblemContract | SafeProblemDetailsContract,
    presentation?: FrontendProblemPresentation): string {
    if (!validateProblem(problem)) return problem.detail;

    // Known structural failures retain safe field/rule identities. Reformat at
    // display time so an existing rejected draft follows a later locale change.
    if (problem.code === 'VALIDATION_FAILED') {
        const diagnostic = problem.fieldErrors?.find(error => error.diagnostic)?.diagnostic;
        if (diagnostic) return formatFieldDiagnostic(messages, diagnostic);
    }

    // Structural validation precedes operation-specific selection. A future problem
    // must never acquire known behavior just because its unvalidated code resembles one.
    const key = presentation?.(problem);
    return key ? messages.t(key) : messages.t(problem.messageKey, problem.params);
}

/**
 * Return safe explanatory text for an ApiFailure using its validated Problem or retained safeDetail.
 * Absent errors and other Error subclasses return null, leaving the read-state renderer's generic warning
 * in charge. The supplied localization context formats known semantic identities at display time; raw
 * network exception text and malformed response payloads are never published through this function.
 */
export function readFailureMessage(messages: LocalizationContext, error?: Error | null): string | null {
    if (!(error instanceof ApiFailure)) return null;
    return error.problem ? problemMessage(messages, error.problem) : error.safeDetail;
}

/**
 * Create localized feedback state for one mounted form/command owner with an optional known-Problem selector.
 * Retain semantic keys, generated-input diagnostics or transport failures rather than freezing translations;
 * expose causal read identity, severity, renewal and transient/durable lifetime separately. Setters create
 * receipts explicitly, and recovered-error cleanup cannot erase another operation's unrelated rejection.
 * This state owns presentation only and neither retries reads nor decides whether a write succeeded.
 */
export function useFeedbackError(presentation?: FrontendProblemPresentation) {
    const {messages} = useFrontend();
    const descriptor = shallowRef<MessageKey | ApiFailure | InvalidInputError | FrontendReadFailureDescriptor | null>(null);
    const readError = computed(() => {
        const value = descriptor.value;
        return value && typeof value === 'object' && 'readError' in value ? value.readError : null;
    });
    const transientError = ref(true);
    const errorRenewal = ref(0);
    const feedbackKind = ref<FrontendFeedbackKind>('danger');

    // Translate the retained semantic descriptor at render time. Locale changes
    // alter text only; setError remains the owner of a new feedback receipt and
    // its transient/durable lifetime, including repeated identical rejections.
    const error = computed(() => {
        const value = descriptor.value;
        if (value === null) return null;
        if (typeof value === 'string') return messages.value.t(value);
        if ('readError' in value) return messages.value.t(value.messageKey);
        if (value instanceof InvalidInputError) return inputFailureMessage(messages.value, value);
        return value.problem ? problemMessage(messages.value, value.problem, presentation) : value.message;
    });

    /**
     * Replace this owner's retained descriptor with a message key, validated failure, generated-input error or null.
     * Increment renewal even for identical values, apply the requested transient/durable lifetime and reset
     * severity to danger. Translation remains computed from the current locale; clearing a descriptor
     * affects only this feedback receipt and does not reconcile a command or release its draft.
     */
    function setError(value: MessageKey | ApiFailure | InvalidInputError | null, lifetime: FrontendFeedbackLifetime = 'transient'): void {
        descriptor.value = value;

        // Repeated validation/no-op feedback can have identical text. Its new
        // receipt still starts a complete dismissal interval.
        errorRenewal.value++;
        transientError.value = lifetime === 'transient';
        feedbackKind.value = 'danger';
    }

    /**
     * Retain a durable localized read-warning key together with its causal Error identity when available.
     * Unknown non-Error rejections keep the safe warning but cannot participate in same-failure joins.
     * Only the key and original Error reference are retained: query contents, cooldown policy and retry
     * execution remain with the read/transport owners.
     */
    function setReadError(messageKey: FrontendPlainMessageKey, failure: unknown): void {
        setError(messageKey, 'durable');

        // Non-Error rejections keep the safe warning but cannot claim another
        // read notice merely because its error is also absent or malformed.
        if (failure instanceof Error) descriptor.value = {messageKey, readError: failure};
    }

    /**
     * Publish the supplied plain message key as a new transient informational receipt.
     * Use the shared setter so repeated identical no-op feedback renews its presentation lifetime and
     * tracks locale changes. This reports a caller-classified form outcome and never implies a server write.
     */
    function setInformation(value: FrontendPlainMessageKey): void {
        setError(value);
        feedbackKind.value = 'info';
    }

    /**
     * Publish the supplied caller-confirmed plain message key as a transient success receipt.
     * The shared setter provides renewal and locale-sensitive rendering, after which severity becomes success.
     * The caller supplies confirmation of the inline save; this presentation helper does not infer delivery
     * from optimistic fields, elapsed time or a successful follow-up read.
     */
    function setSuccess(value: FrontendPlainMessageKey): void {
        setError(value);
        feedbackKind.value = 'success';
    }

    /**
     * Clear the current feedback descriptor only when it matches the caller's recovered message/failure identity.
     * Direct descriptors compare by reference/value; durable read descriptors may match their message key.
     * An unrelated validation error or command conflict remains visible, so recovery of one read cannot
     * indiscriminately reset another operation's feedback.
     */
    function clearRecoveredError(value: MessageKey | ApiFailure): void {

        // A successful read must not erase another operation's validation or conflict.
        const current = descriptor.value;
        if (current === value || current && typeof current === 'object'
            && 'readError' in current && current.messageKey === value) setError(null);
    }
    return {error, transientError, errorRenewal, feedbackKind, readError,
        setError, setReadError, setInformation, setSuccess, clearRecoveredError};
}

/**
 * Format a generated-input rejection using safe structural diagnostic metadata and visible field labels.
 * When no diagnostic exists, translate the retained message key or the generic validation key.
 * The supplied locale context is evaluated at render time; no rejected body, selected file contents
 * or arbitrary exception detail is copied into feedback by this formatter.
 */
function inputFailureMessage(messages: LocalizationContext, error: InvalidInputError): string {
    if (!error.diagnostic) return messages.t(error.messageKey ?? 'api:errors.VALIDATION_FAILED');
    return formatInputDiagnostic(messages, error.diagnostic);
}

// Each application/request has its own presentation readers. Mounted components
// remain the owners of their props; this set copies no request or query state.
const presentations = new WeakMap<FrontendContext, Set<FrontendNoticePresentationSource>>();

/**
 * Register live notice presentation getters within one FrontendContext and derive duplicate-read rendering.
 * A mounted common notice may represent an ordinary notice only when both retain the same actual Error
 * identity and the common node is currently presented. Sources retain their own data/freshness/deadline
 * getters; this registry copies no query state. Null contexts and SSR register no mounted readers, and
 * unmount releases this component's observation and registration without touching another notice.
 */
export function useNoticePresentation(context: FrontendContext | null, source: FrontendNoticePresentationSource) {
    let entries = context ? presentations.get(context) : undefined;
    if (context && !entries) {
        entries = shallowReactive(new Set<FrontendNoticePresentationSource>());
        presentations.set(context, entries);
    }
    const readers = entries;
    const visible = ref(false);
    let observer: MutationObserver | undefined;
    let mounted = false;
    const presentation: FrontendNoticePresentationSource = {...source, 

    /**
     * Read this registered notice's reactive presentation visibility for sibling notice selection.
     * The value is maintained by this component's common/read-error/disclosure checks, not by another source.
     * It carries presentation evidence only and cannot establish successful reads, authorization or command status.
     */
    presented: () => visible.value};

    /**
     * Update this registration's visible flag from its live common, causal-error and presented getters.
     * Only a common notice with an actual Error can serve as the duplicate presentation owner.
     * The function observes current renderer/geometry evidence without fetching data or changing receipt identity.
     */
    function refreshVisibility(): void {
        visible.value = source.common() && source.readError() instanceof Error && source.presented();
    }

    /**
     * Disconnect this registration's disclosure observer and remove its resize listener, when browser-side.
     * This idempotent cleanup precedes rebinding and runs at unmount, preventing retired nodes from
     * continuing to publish visibility. It neither removes other registrations nor clears their retained errors.
     */
    function stopObservation(): void {
        observer?.disconnect();
        observer = undefined;
        if (typeof window !== 'undefined') window.removeEventListener('resize', refreshVisibility);
    }

    /**
     * Re-evaluate current visibility and observe disclosure/resize changes for an eligible mounted common notice.
     * Missing errors, ordinary notices and unmounted/SSR owners retain no DOM observer. The observer
     * watches hidden ancestors and closed disclosures outside Vue props, retaining only presentation
     * visibility; it cannot initiate a GET or confer authority on cached data.
     */
    function observeVisibility(): void {
        stopObservation();
        refreshVisibility();
        if (!mounted || !source.common() || !(source.readError() instanceof Error)) return;

        // Scope this bounded observer to this mounted common presentation. It
        // retains only DOM visibility, and retires with the notice component.
        observer = new MutationObserver(refreshVisibility);
        observer.observe(document.documentElement, {attributes: true, childList: true, subtree: true,
            attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'open']});
        window.addEventListener('resize', refreshVisibility);
    }

    // SSR does not publish mounted UI readers or cross a request boundary. The
    // initial common node reserves its own space before hydration registers it.
    onMounted(() => { mounted = true; readers?.add(presentation); observeVisibility(); });
    onUpdated(refreshVisibility);
    watch([source.common, source.readError], observeVisibility, {flush: 'post'});
    onBeforeUnmount(() => { mounted = false; stopObservation(); readers?.delete(presentation); });

    /**
     * Compare a candidate notice with this source using the underlying actual Error object identity.
     * Vue wrappers are removed with toRaw so reactive presentation does not split the same causal failure.
     * Missing/non-Error values and merely equal messages do not join, preserving independent failures
     * and preventing an unrelated common notice from hiding this source.
     */
    function sameFailure(candidate: FrontendNoticePresentationSource): boolean {
        const failure = source.readError();
        return failure instanceof Error && toRaw(candidate.readError()) === toRaw(failure);
    }

    const duplicate = computed(() => !source.common() && !!readers
        && [...readers].some(candidate => candidate !== presentation && candidate.common()
            && candidate.presented() && sameFailure(candidate)));
    const readPresentation = computed(() => source.common() && readers
        ? [...readers].find(candidate => candidate !== presentation && !candidate.common() && sameFailure(candidate))
        : undefined);
    return {duplicate, readPresentation};
}
