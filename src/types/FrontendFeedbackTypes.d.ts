import type {FrontendPlainMessageKey, FrontendActionState} from './FrontendUiTypes';
import type {Ref, VNode} from 'vue';
import type {RichMessageKey, MessageParameters, MessageKey, MessageNodes} from './LocalizationTypes';

/** Feature-owned field identity for safe generated-input feedback. Draft values
 * and parser text are deliberately absent; collection positions identify controls. */
export interface FrontendInputField {
    label: FrontendPlainMessageKey;
    row?: {label: FrontendPlainMessageKey; number: number; day?: string};
}

/** A notice presents an existing operation's action without owning its admission or retry policy. */
export interface FrontendNoticeAction {

    /** Omitted when the existing action uses only shared initialization and its handler's guards. */
    state?: FrontendActionState;
    label: string;

    /** Existing callers distinguish ordinary and compact notice buttons. */
    class?: string;
}

/** An existing error receipt may retain only the failed read's identity.
 * The query remains the owner of its data, freshness and retry deadline. */
export interface FrontendReadFailureDescriptor {
    messageKey: FrontendPlainMessageKey;
    readError: Error;
}

/** Mounted notice prop readers coordinate presentation only. They retain no
 * query state, request lifetime, submitted values or recovery callback. */
export interface FrontendNoticePresentationSource {
    readError(): Error | null | undefined;
    common(): boolean;
    presented(): boolean;
    lastUpdatedAt(): number | undefined;
    retryAt(): number | undefined;
}

/** Read-only presentation of the command owner's existing receipts and status.
 * No draft, endpoint, mutation callback or authorization crosses this boundary. */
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
    reconcileRead(): Promise<boolean>;
    dismissError(): void;
    dismissNotice(): void;
}

/** Features retain whether an uncertain creation needs review, its wording and
 * the read action. Feedback shares only the repeated paragraph/button rendering;
 * an emitted review request never acknowledges or retries a command itself. */
export interface FrontendCreationReviewPresentation {
    required: boolean;
    message: FrontendPlainMessageKey;
    state: FrontendActionState;
    paragraphClass?: string;
}

/** Shared presentation keeps transient notifications and durable recovery with one receipt owner. */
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

export type FrontendNoticeLifetime = {element: HTMLElement; renewal: unknown; timer?: ReturnType<typeof setTimeout>};

/** Callers project safe fields and read receipts; feedback owns only their presentation contract. */

export type FrontendInputFieldProjector = (path: string, error: import('ajv').ErrorObject) => FrontendInputField | FrontendPlainMessageKey | undefined;

export type FrontendReadErrorGetter = () => Error | null;

export type FrontendFeedbackKind = FrontendCommandPresentation['feedbackKind']['value'];

export type FrontendFeedbackLifetime = 'transient' | 'durable';

export type FrontendReadNoticeKey = Extract<FrontendPlainMessageKey, 'state.stale' | 'state.savedRefreshFailed'>;

export type FrontendNoticeTimeKey = Extract<import('./LocalizationTypes').MessageKey, 'state.lastSuccessfulRefresh' | 'state.retryAvailableAt'>;

export interface FrontendCommandNotice {
    key: FrontendPlainMessageKey;
    kind: 'success' | 'warning';
    transient: boolean;
    readError?: Error;
}

export type CommandFeedbackEmits = {
    action: [
        source: MouseEvent
    ];
    reviewCreation: [
        source: MouseEvent
    ];
};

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

export type PageMessageEmits = {
    action: [
        source: MouseEvent
    ];
};

export type RichMessageProps<TKey extends RichMessageKey> = {
    message: TKey;
    parameters: MessageParameters[TKey];
};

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

export type StatusNoticeEmits = {
    dismiss: [
    ];
    action: [
        source: MouseEvent
    ];
};

export type StatusNoticeReadTimeDatetimeLabel = {
    datetime: string;
    label: string;
};

export type RichMessageSlots<TKey extends RichMessageKey> = {
    [TNode in MessageNodes[TKey]]: () => VNode[];
};
