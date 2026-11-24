/**
 * Defines private browser collaborators for the common application context, transport, scoped queries, actions, drafts and navigation delivery.
 * Generated Session/Problem/picker/localization contracts retain shared wire authority; these declarations add actual Vue refs, DOM control
 * leases, live callbacks and finite mounted presentation receipts. Distinct response currentness, new-read admission, automatic observation,
 * confirmed delivery and whole-page departure remain explicit so features reuse one owner without copying payloads, grants or command state.
 * The callback aliases preserve each caller's concrete values/results, while implementation and cleanup stay in their actual context,
 * query, transport, command, presentation and Router modules.
 */

import type {
    DeploymentViewContract,
    EntryNoticeContract,
    EventPickerOptionContract,
    EventPickerOptionsContract,
    EventPickerQueryContract,
    IdentityResultContract,
    PageEntryOutcomeContract,
    ProblemContract,
    SessionViewContract,
} from '../shared/ApiSchemas';
import type {HeadersOptions, Middleware} from 'openapi-fetch';

import type {ComputedRef, Ref, ComponentPublicInstance, ShallowRef} from 'vue';
import type {Query, QueryClient} from '@tanstack/vue-query';
import type {MessageKey, RichMessageKey, MessageParameters, Locale, LocalizationContext} from '../shared/LocalizationTypes';
import type {FrontendApi} from '../../frontend/app/transport/api';
import type {FrontendBootstrap, FrontendPageCompletion} from '../shared/FrontendTypes';
import type {i18n} from 'i18next';
import type {RouteLocationNormalized, NavigationFailure} from 'vue-router';

/**
 * Allow a parent to withdraw optional command context while a readable child and its local draft remain mounted.
 * The feature retains actual action admission; this presentation hint does not replace current server permission.
 */
export interface FrontendActionContextProps {
    actionsAvailable?: boolean;
}

/**
 * Bind an already mounted private child to its captured actor epoch/context and resource identity.
 * Currentness can survive temporary Session/locale readiness changes while the child retains independent reads and input.
 * This owner stores mount evidence only, without supplying first-mount admission or a copied protected projection.
 */
export interface FrontendMountedSource {

    /**
     * Receive the actual mounted component reference and capture actor/resource ownership only when its identity changes.
     * Repeated refs cannot transfer an old private child to a new actor; null releases the captured mount.
     * The child retains its independent query/draft and must still obtain current read/write admission.
     */
    bind(instance: unknown): void;

    /**
     * Return whether the captured mount still belongs to the same live resource and actor epoch/context.
     * Temporary Session revalidation and locale/readiness changes do not alone discard that mounted child.
     * True proves mount ownership only, without first-mount admission or permission to execute its commands.
     */
    current(): boolean;
}

/**
 * Describe one feature-supplied controlled checkbox value, visible label and optional submitted spelling.
 * The generic domain value remains distinct from inputValue when native serialization needs another string.
 */
export interface FrontendCheckboxChoice<Value extends string = string> {
    value: Value;
    label: string;
    inputValue?: string;
}

/**
 * Describe the runtime interception surface around the generated Fetch client without weakening its public typed methods.
 * Untrusted body/path/query/header inputs remain unknown structural values until existing transport admission validates them.
 * Serialization and middleware are caller/client collaborators, not another request schema or endpoint catalogue.
 */
export interface FrontendDispatchOptions extends Omit<RequestInit, 'body' | 'headers'> {
    params?: {header?: HeadersOptions; path?: object; query?: object};
    headers?: HeadersOptions;
    body?: unknown;

    /**
     * Serialize the supplied untrusted body with the current request Headers according to the generated client's actual seam.
     * The transport still validates the serialized request envelope before network dispatch.
     * This optional collaborator creates no new API schema and cannot select another actor or endpoint.
     */
    bodySerializer?: (body: unknown, headers: Headers) => unknown;
    middleware?: Middleware[];
}

/**
 * Inject current local review eligibility, release and optional post-inspection behavior into shared saved-data review.
 * The feature retains its draft and interpretation of a completed fresh read; the helper stores no saved row or retry policy.
 * Optional blocked state remains distinct from admission, so inspection cannot silently acknowledge an uncertain creation.
 */
export interface FrontendCommandReviewOptions {

    /**
     * Check the feature's current admission/lifetime for explicit saved-data inspection.
     * The common action additionally applies its existing pending/deadline guards before dispatch.
     * The predicate changes no row or acknowledgement and cannot prove an unknown creation failed.
     */
    eligible: () => boolean;

    /**
     * Release this selected review through the actual feature owner after its explicit acknowledgement/departure rules permit it.
     * The helper has no entered values to reset and no replacement command to dispatch.
     * The callback must retain the feature's existing disclosure and completed-versus-unknown outcome distinctions.
     */
    release: () => void;

    /**
     * Run the optional feature hook after protected reconciliation succeeds and inspection is recorded, passing that same reader.
     * Await the hook; its rejection propagates after inspection was recorded without replaying the original command.
     * The actual feature retains post-inspection interpretation and release rather than this hook supplying another saved-data owner.
     */
    afterInspect?: (readSaved: () => Promise<unknown>) => unknown | Promise<unknown>;

    /**
     * Optionally pause acknowledgement/release while the feature's current independent work is busy.
     * Inspection retains its separate eligibility and scoped recovery checks; this extra predicate guards only local release.
     * The getter owns no pending promise or saved outcome and does not discard the retained review.
     */
    blocked?: () => boolean;
}

/**
 * Describe public route loading geometry and labeling independently of records, grants or server counts.
 * The same declared page family selects SSR and cold-client placeholders; optional heading/action shapes do not disclose protected state.
 */
export interface FrontendLoadingSkeleton {
    variant?: 'lines' | 'form' | 'table' | 'cards' | 'article' | 'overview' | 'list-detail'
    | 'list-create' | 'packing-create' | 'survey' | 'survey-create' | 'activity' | 'activity-create'
    | 'event' | 'event-admin' | 'event-create' | 'identity'
    | 'login' | 'profile' | 'roster' | 'workflow' | 'guest';
    rows?: number;
    columns?: number;
    hideColumnOnMobile?: number;
    footer?: 'compact' | 'half' | 'two-thirds' | 'full';

    /** Match shared page headings without projecting any action authority. */
    balancedHeader?: boolean;
    headerActions?: boolean;
}

/**
 * Present an account or resource heading's supplied title and optional icon through shared responsive geometry.
 * The caller retains page identity and action composition; heading layout does not load or authorize data.
 */
export interface FrontendPageHeadingProps {
    title: string;
    icon?: string;
}

declare module 'vue-router' {

    /**
     * Augment actual Vue Router records with public loading geometry and Help-specific rendered-readiness context.
     * Matched route metadata selects placeholder/anchor behavior without carrying a protected payload or permission.
     * The route and Help renderer remain their actual owners rather than this augmentation creating navigation state.
     */
    interface RouteMeta {

        /** The declared page family owns both SSR and cold client placeholders. */
        loadingSkeleton?: FrontendLoadingSkeleton;

        /** Only a matched Help renderer supplies article/anchor readiness. */
        helpPage?: boolean;
    }
}

/**
 * Capture generated Session context/CSRF fields plus local actor epoch and selected locale for one request continuation.
 * The browser transport and read/command owners compare the applicable live actor/visit conditions before dispatch or adoption.
 * The scope is evidence carried by existing owners, not authenticated identity or server permission by itself.
 */
export type FrontendRequestScope = Pick<SessionViewContract, 'context' | 'csrfToken'> & {
    epoch: number;
    locale: string;
};

/**
 * Select only confirmed identity handoff information and the resulting actor context from the generated response.
 * The existing Session reader still obtains the complete admitted public identity projection after completion.
 * Workflow adapters cannot manufacture a Session payload from these limited confirmation fields.
 */
export type FrontendIdentityConfirmation = Pick<IdentityResultContract, 'personalLink' | 'emailDelivery'>
    & Partial<Pick<IdentityResultContract, 'redirect'>> & {
        session: Pick<SessionViewContract, 'context'>;
    };

/**
 * Supply optional live eligibility, operation-pending and independent blocking predicates to one mounted action.
 * The common owner combines them with initialization and scope lifetime at both rendering and deliberate dispatch.
 * Each feature keeps its existing command/read admission and actual outcome instead of copying those states here.
 */
export interface FrontendActionInputs {

    /**
     * Optionally return this operation's current feature eligibility; omission leaves that additional predicate open.
     * The common action also requires mounted initialization and no actual pending/block state.
     * This local input performs no server permission check or request dispatch.
     */
    eligible?(): boolean;

    /**
     * Optionally report whether this exact operation is currently pending; omission supplies false.
     * The common action uses it both for presentation and deliberate-dispatch exclusion.
     * Routine global Session checks or sibling commands are not automatically progress on this action.
     */
    pending?(): boolean;

    /**
     * Optionally report an independent current lock preventing another dispatch; omission supplies false.
     * The common action combines it with mounted initialization, eligibility and this operation's own pending state.
     * The getter starts or cancels no promise and supplies no command-confirmation verdict.
     */
    blocked?(): boolean;
}

/**
 * Expose reactive available/disabled/pending presentation plus a live deliberate-dispatch eligibility check.
 * The common action owner reads current inputs and retires future dispatch at scope disposal.
 * These derived flags describe the operation's actual local guards and cannot replace server validation or settle an existing promise.
 */
export interface FrontendActionState {
    available: ComputedRef<boolean>;
    disabled: ComputedRef<boolean>;
    pending: ComputedRef<boolean>;

    /**
     * Re-evaluate live action predicates, mounted lifetime and client initialization at deliberate dispatch.
     * The result avoids relying solely on cached rendered availability after final render or disposal.
     * False blocks new work without cancelling/replaying an already admitted operation or identifying its server result.
     */
    isAvailable(): boolean;
}

/**
 * Select the actual native control kinds supported by the common temporary pending-focus lease.
 * The owner retains the initiating node only; input values and the command/read lifetime remain with the feature.
 */
export type FrontendPendingFocusControl = HTMLButtonElement | HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/**
 * Supply the actual control/pending refs and current availability predicate to common focus restoration.
 * The lease can restore only that connected initiating control after native disabling completes and no other focus claim wins.
 * It stores no request, draft or permission state, and actor retirement releases the old node claim.
 */
export interface FrontendPendingFocusSource {
    element: Readonly<Ref<FrontendPendingFocusControl | null>>;
    pending: Readonly<Ref<boolean>>;

    /**
     * Check the actual control owner's current availability immediately before restoring an otherwise valid focus claim.
     * Native effective disabling, current pending state, connection and unclaimed body focus are checked separately.
     * This getter changes no operation state and cannot move focus to another control after the original node retires.
     */
    isAvailable(): boolean;
}

/**
 * Expose a real native/component control reference from a specialized field to the common focus owner.
 * Distinct feature directives and attributes remain on the actual control; the slot copies no field value or validation policy.
 */
export interface FrontendFormFieldControlSlot {

    /**
     * Receive the actual Element/component reference supplied by the specialized field, or null on release.
     * The field/common wrapper resolves its native control for the shared focus lifetime while retaining feature directives/attributes.
     * No field value, request or validation result is collected by this reference callback.
     */
    controlRef(control: Element | ComponentPublicInstance | null): void;
}

/**
 * Pair one actual admitted feature projection with its received nullable ETag for browser query/draft consumers.
 * The generic data remains generated or feature-selected; the envelope adds response evidence without owning another saved DTO.
 */
export interface FrontendRead<T> { data: T; etag: string | null; }

/**
 * Retain untrusted decoded data/error alongside the real Fetch Response and optional request cancellation.
 * Transport validation must admit status/context/content before a feature can use the decoded value; this shape itself grants no trust.
 */
export interface FrontendDecodedResponse {
    data?: unknown;
    error?: unknown;
    response: Response;
    signal?: AbortSignal;
}

/**
 * Select whether an explicit required query-family refresh may legitimately find no registered dependency.
 * Required authority reads still need actual dispatch; optional confirmed dependents may permit an empty selection without inventing freshness.
 */
export interface FrontendQueryRefreshOptions {
    allowEmpty?: boolean;
}

/**
 * Name the actual next observer delay or false suspension chosen by existing read retry/visibility policy.
 */
export type FrontendQueryRefreshInterval = number | false;

/**
 * Select a registered query's real key/state for snapshot retention instead of copying its response.
 * The cache owner controls registration/lifetime; feature policy still fences actor/resource eligibility and denial.
 */
export type FrontendRetainedQuery<T> = Pick<Query<T>, 'queryKey' | 'state'>;

/**
 * Provide an owning observer's current dispatch eligibility for the supplied canonical query key.
 * The cache refresh owner checks each actual observer without storing DTOs, grants or feature draft fields.
 */
export interface FrontendQueryReadPolicy {

    /**
     * Return the owning observer's current dispatch eligibility for the supplied complete query key.
     * The shared refresh owner checks this actual observer when a confirmed command names read dependencies.
     * The predicate carries no DTO, grant or draft value and cannot turn a retained cache hit into a fresh read.
     */
    mayRead(key: readonly unknown[]): boolean;
}

/**
 * Expose one mounted key visit's automatic enabled predicate and its live read-policy metadata.
 * Terminal read rejection can pause observation while explicit Retry consults current admission/deadline separately.
 * This contract owns no successful-read receipt or duplicate request state.
 */
export interface FrontendQueryAdmission {
    enabled: ComputedRef<boolean>;
    meta: {surveyorRead: FrontendQueryReadPolicy};
}

/**
 * Read the authorized binary image for the supplied resource id, captured scope and AbortSignal.
 * The feature selects its real endpoint; the common image owner fences actor/version lifetime and disposes object URLs.
 * Rejections preserve transport admission and never turn a stored path or visible header into image permission.
 */
export type FrontendImageRead = (id: string, scope: FrontendRequestScope, signal: AbortSignal) => Promise<Blob>;

/**
 * Expose the common authorized image owner's current object URL and explicit recovery read.
 * Ordinary same-version resource refresh can recover a missing image without replacing a healthy URL or another in-flight read.
 * The owner retains cancellation/disposal while the feature supplies its actual binary admission endpoint.
 */
export interface FrontendAuthorizedImage {
    source: Ref<string | null>;

    /**
     * Attempt the existing admitted missing-image read when no healthy URL or active request already owns this image lifetime.
     * Capture actor/resource/version and honor current admission/deadline before dispatch; an existing request causes no duplicate read.
     * Failures remain silently retained by the image recovery owner rather than rejecting this promise; no header or upload draft changes.
     */
    refresh(): Promise<void>;
}

/**
 * Perform the existing scoped read selected for command recovery using the supplied live currentness predicate.
 * The owner checks actor/document/mounted lifetime around asynchronous work before adopting evidence or feedback.
 * This operation repeats no write, clears no draft by itself and supplies no automatic acknowledgement of uncertain creation.
 */
export type FrontendRecoveryRead = (scope: FrontendRequestScope, isCurrent: () => boolean) => Promise<unknown>;

/**
 * Project a validated known generated Problem into a safe catalog message key when this feature has specific wording.
 * Return undefined to preserve the shared diagnostic fallback; arbitrary parser/exception text remains outside display.
 * This callback neither validates a response nor changes current command confirmation.
 */
export type FrontendProblemPresentation = (problem: ProblemContract) => MessageKey | undefined;

/**
 * Select the generic feature values object's string field names for common metadata comparison/review.
 */
export type FrontendMetadataField<TValues extends object> = Extract<keyof TValues, string>;

/**
 * Pair actual feature metadata values with the currently admitted editable field names.
 * The shared draft reconciles this projection while the generated feature contract retains accepted wire values and authority.
 */
export interface FrontendMetadataSnapshot<TValues extends object> {
    values: TValues;
    editableFields: FrontendMetadataField<TValues>[];
}

/**
 * Provide optional type-preserving per-field normalization for common comparison and sparse PATCH meaning.
 * Absent policies use identity comparison; each feature owns any supplied normalization rule.
 * The mapping performs no write or permission evaluation and must preserve the selected field's declared value type.
 */
export type FrontendMetadataFieldPolicy<TValues extends object> = {
    readonly [TField in keyof TValues]?: (value: TValues[TField]) => TValues[TField];
};

/**
 * Expose one existing confirmed-command delivery receipt through initial navigation and deliberate read/navigation recovery.
 * Captured actor/origin, target, safe notice and actual retry state survive the owning route's remount without retaining submitted input.
 * The receipt owns its finite delivery slot; no recovery operation repeats the confirmed write.
 */
export interface FrontendConfirmedNavigation {
    pending: Ref<boolean>;

    /** Existing shared receipt capacity, not another command/permission lock. */
    available: ComputedRef<boolean>;
    retryAction: FrontendActionState;
    fallbackRetryAction: FrontendActionState;
    retryAt: ComputedRef<number | undefined>;
    fallbackRetryAt: ComputedRef<number | undefined>;
    target: ComputedRef<string | null>;
    notice: ComputedRef<EntryNoticeContract | null>;
    fallbackTarget: ComputedRef<string | null>;

    /** The shell observes the existing receipt across every mounted origin.
     * Recovery repeats reads/navigation only; it never repeats the command. */
    recoveryTarget: ComputedRef<string | null>;
    recoveryAction: FrontendActionState;
    recoveryRetryAt: ComputedRef<number | undefined>;
    recoveryReadError: ComputedRef<Error | null>;

    /**
     * Deliver the confirmed destination under optional captured scope/origin with safe notice and explicit Session/read-family dependencies.
     * The existing receipt holds the finite delivery slot and returns whether current navigation was adopted.
     * Failure retains read/navigation recovery rather than making the confirmed mutation repeatable.
     */
    navigate(destination: string, scope?: FrontendRequestScope, origin?: string,
        notice?: EntryNoticeContract | null, refreshSession?: boolean,
        readFamilies?: readonly (readonly unknown[])[]): Promise<boolean>;

    /**
     * Deliberately retry this receipt's selected destination read/navigation when its actual retry action is available.
     * Use the retained actor/origin and original dependency/notice context rather than collecting another payload.
     * Return actual adoption success; no path repeats the confirmed command.
     */
    retry(): Promise<boolean>;

    /**
     * Deliberately retry the existing fallback destination's protected delivery under its own action/deadline.
     * The retained receipt keeps actor/origin and dependency ownership across failed lazy navigation.
     * Return actual navigation adoption without changing command confirmation or replaying a write.
     */
    retryFallback(): Promise<boolean>;

    /**
     * Retry the shell-visible retained confirmed-delivery recovery through its existing common action.
     * The receipt may outlive its original mounted editor but still rechecks the captured actor/visit before work.
     * Return actual delivery success and preserve failures without resubmitting the original mutation.
     */
    retryRecovery(): Promise<boolean>;
}

/**
 * Select the authored denied branch of page entry for safe admission presentation and retirement.
 */
export type FrontendPageEntryDenial = Extract<PageEntryOutcomeContract, {kind: 'denied'}>;

/**
 * Inject a feature's actual entry read, canonical key, optional admitted initial envelope and denial dependency cleanup.
 * The shared owner fences actor, route, locale and mounted read generations without manufacturing a typed wire outcome from failure.
 * Only a validated denial status crosses cleanup; ordinary network/read failures keep their separate retry presentation.
 */
export interface FrontendPageEntrySource<T extends {entry: PageEntryOutcomeContract}> {
    key: ComputedRef<readonly unknown[]>;
    enabled?: ComputedRef<boolean>;

    /**
     * Read the feature's generated entry envelope under captured scope and the actual query AbortSignal.
     * The common owner checks current actor/route/locale before adopting the supplied T outcome and any feature context.
     * Read failure keeps its real diagnostic and does not fabricate a typed denied or render response.
     */
    read(scope: FrontendRequestScope, signal: AbortSignal): Promise<T>;
    initial?: T;

    /**
     * Optionally retire the feature-selected dependencies for the validated denial status and captured scope.
     * The enclosing admission owner distinguishes actual denial from ordinary failed reads before invoking this hook.
     * The callback receives no protected DTO and performs no credential consumption or permission mutation.
     */
    onDenied?(entry: {readonly status: number}, scope: FrontendRequestScope): Promise<void>;
}

/**
 * Join an optional feature form's live dirty/busy/uncertain state to the existing whole-page command/departure owner.
 * The feature retains actual values and resets only after accepted navigation or confirmed form completion.
 * Recovery eligibility can admit Session bootstrap separately from ordinary resource read readiness.
 */
export interface FrontendCommandDraft {

    /**
     * Read whether the feature currently owns unsaved local input requiring ordinary departure consent.
     * The command/departure owner reads this live predicate instead of copying entered fields or a registration-time snapshot.
     * Dirty state supplies no persistence verdict for an uncertain request.
     */
    dirty(): boolean;

    /**
     * Optionally expose feature-owned work that should prevent departure while this form's existing lifecycle is busy.
     * The shared owner also accounts for its actual command/recovery state independently.
     * The getter cancels no operation and does not release input when a read or write is merely dispatched.
     */
    busy?(): boolean;

    /**
     * Optionally expose another existing feature-owned unresolved outcome to whole-page departure review.
     * The actual owner retains that command's evidence and deliberate acknowledgement rules.
     * This status hook stores no submitted fields and cannot authorize automatic mutation replay.
     */
    uncertain?(): boolean;
    unknownMessage: MessageKey;
    problemKey?: FrontendProblemPresentation;

    /**
     * Optionally admit this feature's explicit recovery path using its actual current lifetime/read prerequisites.
     * Session/bootstrap recovery can establish read admission itself, so it need not borrow a resource read barrier.
     * The common action still applies pending/deadline guards and never uses this predicate to acknowledge unknown persistence.
     */
    recoveryEligible?(): boolean;
}

/**
 * Expose only current busy/dirty and optional unknown-outcome wording to whole-page departure aggregation.
 * A retired editor's retained command can keep status protection without preserving entered fields or old edit authority.
 */
export interface FrontendDraftState {
    busy: boolean;
    dirty: boolean;
    unknownMessage: MessageKey | null;
}

/**
 * Keep command persistence confirmation and its following read/delivery result as separate finite states.
 * Editors distinguish confirmed-save/failed-refresh from rejection or uncertainty instead of reopening a possibly completed write.
 */
export interface FrontendCommandOutcome {
    confirmation: 'pending' | 'confirmed' | 'rejected' | 'unknown' | 'obsolete';
    refresh: 'not-requested' | 'pending' | 'succeeded' | 'failed';
}

/**
 * Select authored plain catalog messages requiring neither scalar parameters nor rich node bindings.
 * Features can pass complete safe notice identities without leaving unresolved placeholders or routing rich messages through plain feedback.
 */
export type FrontendPlainMessageKey = {
    [TKey in MessageKey]: TKey extends RichMessageKey ? never : {} extends MessageParameters[TKey] ? TKey : never;
}[MessageKey];

/**
 * Select safe success/rejection-information wording through the common feedback lifecycle.
 * Null success keeps deliberate maintenance silent, omission retains ordinary success wording, and unrelated failures keep actual error semantics.
 */
export interface FrontendCommandFeedback {

    /** Null keeps successful maintenance silent; omission retains the ordinary saved notice. */
    success?: FrontendPlainMessageKey | null;

    /** Explicit known no-op rejections may be information. Unknown failures,
     * unrelated server codes and command confirmation retain their own semantics. */
    rejectionInformation?: Partial<Record<ProblemContract['code'], FrontendPlainMessageKey>>;
}

/**
 * Reuse the generated neutral Event discovery request parameters across feature-specific chooser endpoints.
 */
export type FrontendEventPickerQuery = EventPickerQueryContract;

/**
 * Reuse the generated admitted Event discovery option rather than copying its fields in each selector.
 */
export type FrontendEventPickerOption = EventPickerOptionContract;

/**
 * Represent a current relationship's admitted ID with possibly unreadable title and optional archived presentation.
 * Discovery choices still require titles; retaining a local selected ID does not disclose a missing/denied label or establish attachment authority.
 */
export type FrontendEventPickerSelection = Pick<FrontendEventPickerOption, 'id'>
    & {title: FrontendEventPickerOption['title'] | null}
    & Partial<Pick<FrontendEventPickerOption, 'archived'>>;

/**
 * Inject a feature's actual Event discovery read and canonical page/filter query families into the common chooser.
 * The parent retains endpoint, current relationship and association draft; the chooser owns bounded search/page presentation.
 */
export interface FrontendEventPickerSource {

    /**
     * Read admitted Event options for the generated query under captured scope and optional cancellation.
     * The feature selects its actual discovery endpoint; the chooser fences current family/page generation before adoption.
     * The result supplies permitted labels/paging only and cannot authorize an eventual relationship write.
     */
    search(query: FrontendEventPickerQuery, scope: FrontendRequestScope, signal?: AbortSignal): Promise<EventPickerOptionsContract>;

    /**
     * Build the feature's canonical discovery-page key for actor context, locale, filter signature and exact query parameters.
     * The shared chooser uses this identity for actual page observation and retirement rather than parsing tuple offsets.
     * The getter loads no data and supplies no association authority from a warm key.
     */
    pageKey(context: string | null | undefined, locale: string, filters: string, parameters: FrontendEventPickerQuery): readonly unknown[];

    /**
     * Build the canonical discovery family for actor context, locale and the supplied filter signature.
     * The chooser uses it to retire obsolete pages and distinguish retained confirmed evidence after filter/actor replacement.
     * The key contains no response payload and grants no right to reveal a selected Event label.
     */
    filterKey(context: string | null | undefined, locale: string, filters: string): readonly unknown[];
}

/**
 * Supply one admitted card's explicit feature navigation, image and current lifecycle/removal presentation bindings.
 * The card consumes this bounded adapter without selecting an endpoint from its kind or importing another feature's API.
 * Optional write/delivery-slot guards keep navigation distinct from pending/unknown mutation state.
 */
export interface FrontendEntityCardInteraction {
    clientNavigation: boolean;
    lifecycle?: boolean;
    readHeader?: FrontendImageRead;
    duplicateUrl?: string;

    /** The owning collection identifies this Delete independently of sibling locks. */
    removePending?: boolean;

    /** Only the selected card's menu gesture presents the shared command's progress. */
    menuPending?: boolean;

    /** A retained confirmed destination pauses only another permanent deletion. */
    removeDisabled?: boolean;

    /** Optional collection freshness policy pauses mutations while preserving navigation. */
    writesDisabled?: boolean;
}

/**
 * Coordinate application reload with live mounted/initial drafts and retained command guards.
 * The existing owner observes deployment/chunk failure and retains only its automatic-attempt marker, never entered values or old assets.
 * Explicit recovery remains guarded; disposal closes future reload dispatch and releases guard references without cancelling application commands.
 */
export interface FrontendUpdateCoordinator {
    available: Ref<boolean>;
    incompatible: Ref<boolean>;

    /**
     * Register the caller's live reload-safety predicate and return its exact cleanup callback.
     * Draft/control owners retain actual fields and pending/unknown interpretation; the coordinator aggregates only their current guard results.
     * Removing a registration changes no command outcome or saved state.
     */
    registerGuard(guard: () => boolean): () => void;

    /**
     * Acquire the existing update coordinator's temporary command guard and return its release callback.
     * The admitted operation retains real settlement and must release this guard at its own boundary.
     * The lease blocks reload without owning the payload, cancelling work or deciding whether persistence succeeded.
     */
    commandStarted(): () => void;

    /**
     * Observe the current generated deployment identity for compatibility/reload presentation.
     * The coordinator applies its existing automatic-attempt marker and live guards before any reload decision.
     * Observation itself restores no draft, writes no preference and grants no API compatibility bypass.
     */
    observe(deployment: DeploymentViewContract): void;

    /**
     * Record a lazy delivery failure through the existing update/recovery owner.
     * Current guards and automatic-attempt rules still decide whether reload is permitted.
     * The signal classifies no feature command outcome and cannot discard entered fields or retry a mutation.
     */
    chunkFailed(): void;

    /**
     * Request the existing guarded automatic/ordinary reload path and report whether it was admitted.
     * Live draft/command guards and the owner's attempt marker remain authoritative for this presentation operation.
     * False leaves the current document in place without cancelling commands or copying old assets.
     */
    requestReload(): boolean;

    /**
     * Request deliberate recovery reload, including a startup failure or previously consumed automatic marker.
     * Current live draft/command guards still apply before leaving the document.
     * Return actual admission without treating elapsed time or a previous failed delivery as permission to discard input.
     */
    requestRecoveryReload(): boolean;

    /**
     * Permanently close this update owner to reload dispatch and release its registered guard references.
     * Already queued microtasks can still run but observe the disposed fence; admitted operations retain their own settlement/cleanup.
     * Disposal performs no reload, cancellation, mutation replay or saved-state restoration.
     */
    dispose(): void;
}

/**
 * Expose the actual application/SSR request's Session, transport, query, localization and presentation owners to feature consumers.
 * Captured scopes, bootstrap read readiness and actor/locale transitions remain coordinated here; mounted drafts and command outcomes
 * keep their own lifetimes. Methods distinguish response currentness, new-read admission, automatic observation and confirmed identity adoption
 * so a warm query, temporary Session check or visible component cannot manufacture renewed authority.
 */
export interface FrontendContext {
    api: FrontendApi;
    bootstrap: FrontendBootstrap;
    browser: boolean;
    queryClient: QueryClient;
    session: ShallowRef<SessionViewContract | null>;
    epoch: Ref<number>;
    locale: Ref<Locale>;
    visible: Ref<boolean>;
    hydrated: Ref<boolean>;

    /** Initial features may mount before initialization succeeds; this releases
     * only their skeleton, never JS control/read readiness or request authority. */
    initialContentReady: Ref<boolean>;
    ready: Ref<boolean>;

    /** Session revalidation pauses new reads without unmounting admitted presentation
     * or drafts. Only a current successful bootstrap restores this admission. */
    readsReady: Readonly<Ref<boolean>>;

    /** The existing bootstrap owner keeps one current read receipt. Actor retirement
     * clears its error, deadline and successful timestamp together. */
    sessionRead: Readonly<ShallowRef<{error: Error | null; updatedAt?: number; pending: boolean}>>;
    notice: Ref<MessageKey | null>;
    pageNotice: Ref<EntryNoticeContract | null>;
    pageCompletion: Ref<FrontendPageCompletion | null>;
    personalLink: Ref<string | null>;
    messages: ComputedRef<LocalizationContext>;
    i18next: i18n;
    pageTitle: Ref<string>;
    updates: FrontendUpdateCoordinator;

    /**
     * Capture the current Session context/CSRF, actor epoch and selected locale for one request continuation.
     * The returned scalars are detached from later reactive replacements so actual owners can fence dispatch/adoption.
     * Capture itself performs no read, authenticates no actor and grants no server operation.
     */
    capture(): FrontendRequestScope;

    /**
     * Return the admitted bootstrap only when url still belongs to its captured initial actor/document visit.
     * Warm SPA visits cannot borrow a different initial document's data; feature callers separately enforce any locale-specific seed rules.
     * The lookup performs no read and does not renew authority from a retained initial payload.
     */
    initialDocumentFor(url: string): FrontendBootstrap | undefined;

    /**
     * Retire the bootstrap's initial-document association after committed navigation, optionally recording its destination.
     * The existing context owner releases only matching initial presentation evidence.
     * This method clears no independent feature draft and performs no request or identity change.
     */
    retireInitialDocument(destination?: string): void;

    /**
     * Register a mounted admission renderer's live route and static-outcome predicate for the captured actor/visit.
     * Return cleanup for that registration while the actual query retains its payload and failure evidence.
     * The registry contributes presentation only and cannot manufacture page/read authority.
     */
    registerPageOutcome(route: Readonly<Ref<string>>, isStatic: () => boolean): () => void;

    /**
     * Determine whether this actor/destination presents a confirmed completion, admitted initial message/denial or mounted static classification.
     * Read actual current presentation predicates; ordinary field feedback cannot classify an interactive form as a static document.
     * This check reads no protected payload and does not navigate or restore an obsolete admission result.
     */
    hasStaticPageOutcome(route: Pick<RouteLocationNormalized, 'meta' | 'fullPath'>): boolean;

    /**
     * Require startup gating only when the supplied matched route declares javascriptRequired and has no current admitted static outcome.
     * Static messages and denials remain readable while client initialization proceeds.
     * The predicate selects presentation readiness only, without authorizing a read or exposing bootstrap data.
     */
    requiresClientInitialization(route: Pick<RouteLocationNormalized, 'meta' | 'fullPath'>): boolean;

    /**
     * Compare captured scope with the live undisposed ready context's actor epoch/context and, optionally, selected locale.
     * Locale comparison is opt-in so actor-owned confirmed results can survive presentation-language changes.
     * Currentness does not itself require new-read readiness, visibility or hydration and proves no backend permission.
     */
    isCurrent(scope: FrontendRequestScope, checkLocale?: boolean): boolean;

    /**
     * Check new-read readiness plus optional captured actor/locale scope through the existing context owner.
     * Temporary Session revalidation can pause dispatch while mounted readable data, drafts and admitted commands keep their lifetimes.
     * A closed gate is not a rejected command or proof that its write did not commit.
     */
    mayRead(scope?: FrontendRequestScope, checkLocale?: boolean): boolean;

    /**
     * Check this query key's automatic observation admission, including its actual terminal-error policy.
     * The current fetching/firstRead exceptions keep their existing semantics; explicit Retry uses its separate read/deadline path.
     * The predicate dispatches no request and derives no fresh evidence from cached data.
     */
    mayObserve(key: readonly unknown[], firstRead?: boolean): boolean;

    /**
     * Read and reconcile the actual public Session through the common bootstrap owner, optionally forcing fresh dispatch.
     * The owner serializes/coalesces applicable work and fences actor replacement before adopting current identity/read readiness.
     * Failures preserve actual bootstrap recovery evidence rather than accepting a forged Session from a workflow response.
     */
    refreshSession(fresh?: boolean): Promise<void>;

    /**
     * Adopt the supplied confirmed identity handoff through the existing guarded Session refresh/delivery owner.
     * Only the limited generated confirmation crosses this boundary; the real reader supplies complete resulting Session authority.
     * Confirmed identity change cannot be safely replayed because a following read or navigation failed.
     */
    acceptIdentity(result: FrontendIdentityConfirmation): Promise<void>;

    /**
     * Register a live feature predicate governing deliberate identity departure and return its exact removal callback.
     * The feature keeps entered values and pending/unknown interpretation while the context aggregates current consent.
     * Registration/removal changes no Session or command outcome.
     */
    registerIdentityGuard(guard: () => boolean): () => void;

    /**
     * Ask the currently registered draft/command guards whether deliberate identity departure is allowed.
     * The actual guards can request their existing explicit consent and reject busy work.
     * This method changes no identity itself and does not treat a retained failure or elapsed time as permission.
     */
    mayChangeIdentity(): boolean;

    /**
     * Change the selected locale through the existing preference/catalog/query coordination owner.
     * The context retains serialized locale work, actor fences and feature-specific localized-read invalidation.
     * The promise preserves real failure without remounting independent entered drafts or inventing saved preference success.
     */
    changeLocale(locale: Locale): Promise<void>;

    /**
     * Close a currently ready actor after validated identity loss, retire its private evidence and request actual Session recovery.
     * Already closed contexts avoid another epoch advance; the bootstrap owner retains background failure/deadline presentation.
     * Private presentation stays closed until admitted recovery, while command settlement remains separate and no write is replayed.
     */
    invalidateIdentity(): void;

    /**
     * Start this browser context's existing visibility/cross-tab/session revalidation subscriptions and return cleanup.
     * SSR retains its declared inert lifecycle; the actual context owns refresh admission and current actor/locale reconciliation.
     * The disposer releases subscriptions without treating a routine Session check as progress on every feature action.
     */
    start(): () => void;
}

/**
 * Choose which Router transition boundary retains pending presentation while supplying callbacks for every observed start/outcome.
 * Scope filters the destination/pending indicator only; feature read retirement, locale synchronization and feedback keep their own callback rules.
 */
export interface FrontendPageNavigationOptions {
    scope?: 'all' | 'document' | 'path';

    /**
     * Observe the supplied actual Router origin and destination for every start, including transitions outside the pending-indicator scope.
     * The feature chooses which reads/presentation to pause using its own rules; scope does not filter this callback.
     * The observer itself creates no draft snapshot, authority change or command cancellation.
     */
    started?(to: RouteLocationNormalized, from: RouteLocationNormalized): void;

    /**
     * Observe every forwarded navigation outcome with destination, optional origin and available failure evidence, independently of pending scope.
     * Delivery errors may carry destination alone; the feature retains reconciliation policy, and older outcomes must not clear a newer target.
     * Completion of lazy delivery is not proof that a resource command committed or a page read is authorized.
     */
    finished?(to: RouteLocationNormalized, from?: RouteLocationNormalized, failure?: NavigationFailure | void): void;
}

/**
 * Expose the currently observed lazy delivery destination, live pending state and registration cleanup.
 * Each caller selects path/document/all-transition scope; cancelled or failed older navigation cannot clear a newer target.
 */
export interface FrontendPageNavigation {
    destination: Readonly<ShallowRef<RouteLocationNormalized | undefined>>;

    /**
     * Return whether this observer currently owns selected lazy delivery still awaiting completion.
     * The value follows its path/document/all-transition boundary and current target identity.
     * The getter schedules no navigation/read and owns no feature command pending state.
     */
    pending(): boolean;

    /**
     * Release this navigation observer's Router subscriptions and current local target at owner retirement.
     * Actual Router operations and feature command/read settlement keep their existing owners.
     * Cleanup starts no fallback navigation, request or mutation replay.
     */
    dispose(): void;
}

/**
 * Supply the mounted page's actual destination/readiness refs to the shared scroll-readiness handoff.
 * The registration carries no query payload, permission or saved scroll position.
 */
export interface FrontendPageReadinessSource {
    destination: Readonly<Ref<string>>;
    ready: Readonly<Ref<boolean>>;
}

/**
 * Wait for the exact committed Router visit's matching renderer before history/anchor scrolling.
 * Source release, superseded visits and application disposal resolve pending waits false and release subscriptions.
 * This registry owns no read admission, feature data or saved scroll position.
 */
export interface FrontendPageReadiness {

    /**
     * Register the mounted page's actual destination/readiness refs and return cleanup scoped to that registration.
     * An obsolete page cannot unregister its successor; release cancels waits that otherwise depend on retired rendering.
     * The registry copies no query data and supplies no admission from a true local readiness ref.
     */
    register(source: FrontendPageReadinessSource): () => void;

    /**
     * Await rendering for the supplied exact committed RouteLocationNormalized visit.
     * Return true only for that still-current matching ready renderer; replacement, source release or disposal returns false.
     * The wait owns subscriptions only and performs no scrolling, data read or history mutation itself.
     */
    wait(destination: RouteLocationNormalized): Promise<boolean>;

    /**
     * Retire the application readiness registry and resolve pending waits false while releasing subscriptions/refs.
     * Feature data and actual Router navigation are not cancelled or reconstructed here.
     * No disposed wait can be satisfied by a later visit sharing the same textual URL.
     */
    dispose(): void;
}

/**
 * Infer the common chooser's result directly from the injected discovery source's actual asynchronous return type.
 */
export type EventPickerOptions = Awaited<ReturnType<FrontendEventPickerSource['search']>>;

/**
 * Aggregate live child draft readers and status-only retained commands for whole-page departure decisions.
 * Explicit consent is represented by a release lease through command delivery; retained command status can survive editor retirement.
 * No form values or stale edit authority are copied into the root owner.
 */
export interface FrontendDraftOwner {

    /**
     * Register a child reader that returns its current status-only draft state and return exact unregister cleanup.
     * The root asks it at departure time rather than retaining field values or a registration-time dirty snapshot.
     * Unregistering the child does not release a separately retained command-status lease.
     */
    register(read: () => FrontendDraftState): () => void;

    /** Report the existing whole-page pending guard without requesting or consuming consent. */
    departureBusy(): boolean;

    /**
     * Obtain current whole-page consent for a deliberate command/navigation departure and return its finite release lease.
     * An unavailable/busy/rejected decision returns undefined; accepted consent lasts through the first delivery attempt.
     * The lease copies no entered fields and does not acknowledge unknown command persistence.
     */
    prepareDeparture(): (() => void) | undefined;

    /**
     * Retain the supplied command status reader, captured scope/origin and optional departure cleanup after its editor retires.
     * Return a release callback for this exact lease while pending/unknown work keeps whole-page protection.
     * No submitted values, stale edit authority or replacement mutation are retained by this status-only owner.
     */
    retainCommand(read: () => FrontendDraftState, scope: FrontendRequestScope, onDeparture?: () => void): () => void;
}

/**
 * Retain one admitted command's live status reader, captured scope, origin and optional departure callback.
 * The whole-page owner preserves pending/unknown protection after its editor retires without retaining submitted fields or replaying work.
 */
export interface FrontendRetainedCommand {

    /**
     * Read this retained command's current busy/dirty/unknown wording from its actual settlement owner.
     * The root aggregates status after editor retirement without keeping its submitted fields.
     * The getter supplies no fresh read, permission or automatic acknowledgement of delivery.
     */
    read: () => FrontendDraftState;
    scope: FrontendRequestScope;
    origin: string;

    /**
     * Optionally release this retained command's caller-owned departure coordination when its actual root/visit rules require it.
     * The callback belongs to the admitted command receipt rather than a replacement feature draft.
     * It changes no persistence verdict and must not replay the original operation.
     */
    onDeparture?: () => void;
}

/**
 * Remember one chooser page's requested cursor and local displayed page number for explicit Back navigation.
 * This history supplies no current data, admitted label or permission to reuse an obsolete filter family.
 */
export type EventPickerHistoryCursorNumber = {cursor: string | undefined; number: number};

/**
 * Identify the deliberate next/previous/retry chooser control and local request generation owning pending presentation.
 * Automatic reads and newer gestures cannot borrow that initiating control's focus/spinner lifetime.
 */
export type EventPickerPendingActionKindGeneration = {kind: 'next' | 'previous' | 'retry'; generation: number};

/**
 * Capture a chooser read's generation, navigation direction, requested cursor and intended page number.
 * The actual current result reconciles this receipt before history/page presentation changes, without copying another options payload.
 */
export type EventPickerCompletedReadGenerationDirection = {generation: number; direction: FrontendEventPickerNavigation; cursor: string | undefined; page: number};

/**
 * Retain the last admitted chooser page and successful-read timestamp under its exact actor/filter family signature.
 * The chooser may keep readable same-family evidence through ordinary failures; family replacement/denial retires it rather than implying fresh authority.
 */
export type EventPickerConfirmedPageFamilyResult = {family: string; result: EventPickerOptions; updatedAt: number};

/**
 * Record the committed origin associated with one explicit whole-page departure-consent lease.
 * The root owner releases that finite consent separately from retained pending/unknown command status.
 */
export type CommandUseDraftProtectionOrigin = {origin: string};

/**
 * Perform one caller-selected synchronous signal or cleanup without arguments or a result.
 * The actual registering owner decides when it runs and whether release is idempotent.
 * This common signature supplies no scheduling, error translation or independent resource lifetime.
 */

export type FrontendVoidCallback = () => void;

/**
 * Read the caller's current Value without arguments or a copied state mirror.
 * Consumers retain actual reactive/lifetime ownership and decide whether the result is current for their operation.
 * The signature performs no caching, dispatch or permission inference.
 */
export type FrontendValueGetter<Value> = () => Value;

/**
 * Perform the caller-selected zero-argument asynchronous operation and return its actual Result.
 * The concrete command/read owner retains admission, error and settlement behavior.
 * This signature creates no retry, cancellation or automatic completion policy.
 */
export type FrontendAsyncOperation<Result = unknown> = () => Promise<Result>;

/**
 * Perform one caller-selected asynchronous operation under the supplied captured request scope.
 * The feature chooses its real generated read/write and Result while shared command owners classify actual settlement.
 * The signature grants no current authority or permission to replay an operation after unknown delivery.
 */
export type FrontendScopedOperation<Result = unknown> = (scope: FrontendRequestScope) => Promise<Result>;

/**
 * Construct the feature's Adapter using the actual common frontend API client supplied by its context owner.
 * Feature constructors retain their generated operation bindings while the application reuses the appropriate adapter lifetime.
 * This type contains no endpoint selection, transport implementation or independent Session state.
 */
export type FrontendFeatureApiConstructor<Adapter> = new (api: FrontendApi) => Adapter;

/**
 * Decide whether the supplied registered Query belongs to this consumer's eligible actor/resource family.
 * The cache helper still enforces its own actual registration/data/denial rules.
 * The predicate mutates no query, starts no request and cannot confer command authority from retained data.
 */
export type FrontendQueryEligibility<T> = (query: Query<T>) => boolean;

/**
 * Receive the actual successful read action's data and registered query successful-read timestamp.
 * The observation helper excludes manual cache aliases and forwards only the selected current exact key.
 * The feature receiver still owns actor/resource/command adoption and stores no second successful-query registry here.
 */
export type FrontendQueryReadObserver<T> = (data: T, updatedAt: number) => void;

/**
 * Keep generated request validators in their actual parameter, optional body and header positions.
 * Fetch and XHR admission load this same tuple before dispatch; null means the declared operation has no body validator.
 */
export type FrontendDispatchValidators<Validator> = [Validator, Validator | null, Validator];

/**
 * Report transferred loaded bytes, measurable total or null, and optional transport-complete evidence for one upload.
 * The feature owns progress presentation while generated response admission still establishes actual application confirmation.
 * Byte completion alone never resets selected proof input or permits another upload of uncertain delivery.
 */
export type FrontendUploadProgress = (loaded: number, total: number | null, complete?: boolean) => void;

/**
 * Check the concrete owner's current read-dispatch eligibility for the supplied captured scope.
 * The caller retains actor/lifetime policy and any stricter locale/document checks.
 * The predicate performs no request or mutation and does not classify an earlier command's outcome.
 */
export type FrontendScopeReadPredicate = (scope: FrontendRequestScope) => boolean;

/**
 * Report the published delayed string after the common component-local debounce timer settles.
 * The caller retains immediate draft, disclosure and actual query admission/generation rules.
 * Settlement itself schedules no request and can occur even when the resulting string equals an earlier published value.
 */
export type FrontendDebouncedSettlement = (value: string) => void;

/**
 * Select the authored image or proof multipart part name used by the existing common upload serializer.
 */
export type FrontendBinaryResourceKind = 'image' | 'proof';

/**
 * Identify the chooser's reset, forward, backward or current-selection read reconciliation purpose.
 */
export type FrontendEventPickerNavigation = 'reset' | 'next' | 'previous' | 'current';

/**
 * Select only explicit forward/backward page gestures from the chooser's existing navigation vocabulary.
 */
export type FrontendEventPickerPageDirection = Extract<FrontendEventPickerNavigation, 'next' | 'previous'>;
