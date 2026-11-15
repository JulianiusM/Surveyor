/**
 * Owns private Vue command/read-feedback presentation, safe field projection and rich-message component contracts.
 * Command/query owners supply retained receipts, causal Error identity, successful-read timestamps and retry
 * admission; notices render those live sources without another saved data, request or command store. The shared
 * generated localization/input contracts retain catalog nodes, parameters and field identities. These declarations
 * keep caller action ownership separate from notice placement/expiry/disclosure and contain no endpoint or mutation policy.
 */

import type {FrontendPlainMessageKey, FrontendActionState} from './FrontendUiTypes';
import type {Ref, VNode} from 'vue';
import type {RichMessageKey, MessageParameters, MessageKey, MessageNodes} from '../shared/LocalizationTypes';

/** Feature-owned field identity for safe generated-input feedback. Draft values
 * and parser text are deliberately absent; collection positions identify controls. */
export type FrontendInputField = import('../shared/InputValidationTypes').InputFieldIdentity<FrontendPlainMessageKey>;

/**
 * Present an existing operation's localized action label and optional shared action state inside a notice.
 * The caller retains the click handler, initialization/admission, pending lock and retry policy; class changes layout only.
 * Rendering this descriptor starts no request and acknowledges no retained command outcome.
 */
export interface FrontendNoticeAction {

    /** Omitted when the existing action uses only shared initialization and its handler's guards. */
    state?: FrontendActionState;
    label: string;

    /** Existing callers distinguish ordinary and compact notice buttons. */
    class?: string;
}

/**
 * Retain a safe plain message identity and the exact causal read Error for existing failed-refresh feedback.
 * The query remains owner of data, successful-read time and retry deadline, and the registry matches causal identity rather than wording.
 * This descriptor supplies no submitted values, automatic retry or new failure classification.
 */
export interface FrontendReadFailureDescriptor {
    messageKey: FrontendPlainMessageKey;
    readError: Error;
}

/**
 * Read one mounted notice's current causal Error, common-surface role, visibility and actual read-time metadata.
 * The presentation registry coordinates duplicate views only for the same causal failure and can borrow live ordinary-query metadata.
 * These getters retain no query payload, request lifetime or recovery callback and cannot manufacture successful freshness.
 */
export interface FrontendNoticePresentationSource {

    /**
     * Return the currently retained causal read Error, or no error, from its actual notice/query owner.
     * Exact underlying Error identity joins duplicate presentation; equal wording does not make failures identical.
     * This getter fetches no data and does not clear diagnostics, deadlines or command uncertainty.
     */
    readError(): Error | null | undefined;

    /**
     * Report whether this notice occupies the shared command/delivery presentation rather than an ordinary query surface.
     * The presentation registry uses the role only to coordinate the same retained causal read failure.
     * It grants no priority to unrelated errors and creates no new recovery or command owner.
     */
    common(): boolean;

    /**
     * Report whether this mounted notice's actual node is currently presented under its existing disclosure/geometry rules.
     * The registry uses this live evidence to suppress only a duplicate view of the same causal Error.
     * Visibility is presentation evidence, not viewport attention, read success or backend admission.
     */
    presented(): boolean;

    /**
     * Return the actual readable source's successful-read timestamp when one is available for this failure presentation.
     * A common notice may borrow this live metadata from the matched ordinary query surface.
     * The getter manufactures no freshness from command confirmation, pending work or a failed read.
     */
    lastUpdatedAt(): number | undefined;

    /**
     * Return the read owner's current displayed server retry deadline, or undefined when no unavailable deadline applies.
     * The existing read/cooldown owner retains its timer and action admission; this supplies presentation metadata only.
     * Calling the getter neither schedules a request nor changes a failure or uncertain write outcome.
     */
    retryAt(): number | undefined;
}

/**
 * Expose the command owner's existing read-only feedback descriptors, renewal identities and delivery/uncertainty presentation.
 * The common renderer can dismiss a descriptor or deliberately reconcile its still-owned causal read through the injected methods.
 * Draft fields, endpoints, write callbacks and actual outcome authority remain with the command rather than this presentation interface.
 */
export interface FrontendCommandPresentation {
    error: Readonly<Ref<string | null>>;
    transientError: Readonly<Ref<boolean>>;
    errorRenewal: Readonly<Ref<unknown>>;
    feedbackKind: Readonly<Ref<'danger' | 'info' | 'success'>>;
    notice: Readonly<Ref<FrontendPlainMessageKey | null>>;
    noticeKind: Readonly<Ref<'success' | 'warning'>>;
    transientNotice: Readonly<Ref<boolean>>;
    noticeRenewal: Readonly<Ref<unknown>>;
    uncertain: Readonly<Ref<boolean>>;
    errorReadError: Readonly<Ref<Error | null>>;
    noticeReadError: Readonly<Ref<Error | null>>;

    /** Read recovery uses the same command owner and never repeats a write or
     * acknowledges an uncertain creation. Ordinary feature actions remain explicit. */
    readRecoveryAction: FrontendActionState;

    /**
     * Deliberately retry this command receipt's still-owned causal read through its existing protected recovery path.
     * Return actual reconciliation success while retiring only matching stale load feedback when appropriate.
     * The action honors admission/cooldown and never repeats a write or acknowledges unknown creation.
     */
    reconcileRead(): Promise<boolean>;

    /**
     * Dismiss only the current command error presentation descriptor through its existing feedback owner.
     * Retained outcome, unknown-delivery flag, draft and root status protection remain independent.
     * Alert dismissal supplies no successful-read, rollback or command-replay evidence.
     */
    dismissError(): void;

    /**
     * Dismiss only the current success/warning notice presentation while preserving operation outcome and protection.
     * Query state, unfinished input and unknown delivery retain their original owners.
     * This local presentation callback neither retries a read/write nor acknowledges ambiguous persistence.
     */
    dismissNotice(): void;
}

/**
 * Describe a feature's explicit review action for an uncertain creation without owning the underlying command.
 * The caller supplies whether review is required, safe wording and the actual read/review action state.
 * The common paragraph/button rendering emits intent only; it never acknowledges or retries a possibly completed creation.
 */
export interface FrontendCreationReviewPresentation {
    required: boolean;
    message: FrontendPlainMessageKey;
    state: FrontendActionState;
    paragraphClass?: string;
}

/**
 * Compose selected parts of one existing command presentation with optional read-time metadata and a caller-owned action.
 * The renderer places transient notices, durable read failure and uncertainty under their original receipts and current disabled state.
 * An optional creation-review descriptor controls its distinct review affordance, without creating another command or draft owner.
 */
export interface CommandFeedbackProps {
    feedback: FrontendCommandPresentation;
    part?: 'all' | 'error' | 'notice' | 'uncertain';
    disabled?: boolean;
    noMargin?: boolean;
    errorKind?: 'danger' | 'info' | 'success';
    noticeLastUpdatedAt?: number;
    noticeRetryAt?: number;
    noticeReadError?: Error | null;
    unknownMessage?: FrontendPlainMessageKey;
    action?: FrontendNoticeAction;
    creationReview?: FrontendCreationReviewPresentation;
}

/**
 * Retain one mounted notice element, its renewal identity and optional transient-expiry timer.
 * The notice lifetime owner disposes the timer/listeners when that actual presentation retires and distinguishes a renewed message
 * from the previous expiry. Expiry dismisses presentation only, preserving command outcomes and query recovery state.
 */
export type FrontendNoticeLifetime = {element: HTMLElement; renewal: unknown; timer?: ReturnType<typeof setTimeout>};


/**
 * Project a generated validator path/rule into a safe feature field/visible row identity or existing plain message key.
 * Return undefined to let shared generated-diagnostic fallback apply; submitted values and parser prose never become display text.
 * The transport consumes this immediately before validator errors may be reused, while validation/normalization remain separate.
 */
export type FrontendInputFieldProjector = (path: string, error: import('ajv').ErrorObject) => FrontendInputField | FrontendPlainMessageKey | undefined;

/**
 * Read the caller's current retained Error or null for reactive shared retry/deadline presentation.
 * The actual read owner supplies error replacement and command/query lifetime; the getter copies no failure store.
 * Observing it starts no GET, changes no retry policy and grants no acknowledgement of unknown delivery.
 */
export type FrontendReadErrorGetter = () => Error | null;

/**
 * Reuse the command presentation owner's existing feedback severity vocabulary for rendered notice selection.
 */
export type FrontendFeedbackKind = FrontendCommandPresentation['feedbackKind']['value'];

/**
 * Select whether a feedback descriptor is transient presentation or durable recovery information.
 */
export type FrontendFeedbackLifetime = 'transient' | 'durable';

/**
 * Select the two catalog identities for ordinary stale data and confirmed-save/following-read failure notices.
 */
export type FrontendReadNoticeKey = Extract<FrontendPlainMessageKey, 'state.stale' | 'state.savedRefreshFailed'>;

/**
 * Select the catalog identities used to label actual successful-refresh and currently displayed retry-deadline times.
 */
export type FrontendNoticeTimeKey = Extract<import('../shared/LocalizationTypes').MessageKey, 'state.lastSuccessfulRefresh' | 'state.retryAvailableAt'>;

/**
 * Retain a command success/warning notice identity, transient policy and optional causal read Error.
 * The command feedback owner assigns renewal and dismissal separately; equal notice text does not merge unrelated failures.
 * This descriptor contains no saved payload or mutation callback, and clearing it does not acknowledge uncertain delivery.
 */
export interface FrontendCommandNotice {
    key: FrontendPlainMessageKey;
    kind: 'success' | 'warning';
    transient: boolean;
    readError?: Error;
}

/**
 * Return deliberate ordinary action or uncertain-creation review clicks to their actual caller handlers.
 * The initiating MouseEvent preserves source/focus context while shared action owners enforce current admission and pending locks.
 * An emitted event by itself repeats no read/write and changes no command verdict.
 */
export type CommandFeedbackEmits = {
    action: [
        source: MouseEvent
    ];
    reviewCreation: [
        source: MouseEvent
    ];
};

/**
 * Present a full-page outcome's resolved message, severity, optional transient renewal and explicit Home destination.
 * Recoverable admission reads can attach their actual causal Error, retry deadline and caller-owned action to the same layout.
 * The admitted presenter chooses heading-only versus message-body rendering; these props establish neither read success nor identity.
 */
export type PageMessageProps = {
    kind: 'info' | 'success' | 'warning' | 'error';
    message: string;

    // Some message severities supply a heading without an alert body.
    // The admitted presenter selects that shape without changing notice lifetimes.
    displayMessage?: boolean;
    transient?: boolean;
    renewal?: unknown;

    // Recoverable admission reads can keep this Error/Home layout while
    // the same notice owns their safe diagnostic and server retry deadline.
    retryAt?: number;
    readError?: Error | null;
    action?: FrontendNoticeAction;

    // Common document messages return Home to the landing page. Existing feature
    // outcomes retain their established Overview destination unless explicitly supplied.
    homeUrl?: string;
};

/**
 * Return the full-page message's deliberate action click with its initiating MouseEvent.
 * The parent retains admission, deadline and actual recovery/navigation dispatch rather than the layout interpreting an error.
 * Emitting this intent does not reset the page's local draft or acknowledge a command outcome.
 */
export type PageMessageEmits = {
    action: [
        source: MouseEvent
    ];
};

/**
 * Select an authored rich catalog message and its generated scalar parameter shape.
 * The corresponding named Vue slots supply declared nodes separately, keeping safe scalar interpolation and node rendering distinct.
 * The renderer validates catalog/node bindings rather than accepting arbitrary HTML or replacing the common localization owner.
 */
export type RichMessageProps<TKey extends RichMessageKey> = {
    message: TKey;
    parameters: MessageParameters[TKey];
};

/**
 * Present the caller's safe notice, severity, placement, renewal and optional current read diagnostics/time metadata.
 * The common notice owns visual expiry/disclosure and live-region layout while the caller retains command/read/action admission.
 * Notification placement uses the nearest existing host; hosted shell receipts avoid a second announcement, and expiry changes no outcome.
 */
export type StatusNoticeProps = {
    kind?: 'info' | 'warning' | 'danger' | 'success' | 'secondary';
    noMargin?: boolean;
    marginBottom?: 0 | 3 | 4;
    transient?: boolean;

    // The shell's own initial receipts already occupy its shared host on SSR.
    // Descendant commands use notification to reach their nearest injected host.
    placement?: 'content' | 'notification' | 'hosted';
    disabled?: boolean;
    renewal?: unknown;
    notice?: MessageKey | null;

    // Only a retained, readable projection supplies this successful-read receipt.
    // Pending/failed reads and command confirmation never manufacture freshness.
    lastUpdatedAt?: number;

    // The read owner passes its existing server deadline only while retry is closed.
    // This notice presents that decision without starting another timer or request.
    retryAt?: number;

    // A current read can add its validated issue to the generic stale/cold warning.
    // The transport remains the trust boundary; arbitrary exception text is hidden.
    readError?: Error | null;

    // Existing plain notices may deliberately omit a live-region role. Undefined
    // keeps the shared feedback default; null preserves that caller's semantics.
    role?: 'alert' | 'status' | null;

    // The caller retains dispatch, admission and cooldown. Only the repeated
    // in-notice action layout belongs here, before the read diagnostics below.
    action?: FrontendNoticeAction;
};

/**
 * Report explicit notice dismissal or its caller-owned action click to the parent.
 * The MouseEvent retains the action source, while dismissal releases only presentation under its existing renewal/lifetime owner.
 * Neither event acknowledges command uncertainty, retries a write or manufactures a successful read.
 */
export type StatusNoticeEmits = {
    dismiss: [
    ];
    action: [
        source: MouseEvent
    ];
};

/**
 * Pair a formatted successful-read or retry-deadline label with its machine-readable time element value.
 * The notice derives both from caller-owned validated timestamps and current localization; it does not create another retry timer.
 * Missing or invalid time evidence yields no such projection rather than claiming current freshness.
 */
export type StatusNoticeReadTimeDatetimeLabel = {
    datetime: string;
    label: string;
};

/**
 * Supply authored Vue node renderers only for the shared catalog's declared node names of this rich message key.
 * Each zero-argument slot returns its VNodes; scalar parameters remain the separate generated message-parameter input.
 * Runtime node checks still reject undeclared/missing bindings, and these slots introduce no independent HTML/catalog parser.
 */
export type RichMessageSlots<TKey extends RichMessageKey> = {
    [TNode in MessageNodes[TKey]]: () => VNode[];
};
