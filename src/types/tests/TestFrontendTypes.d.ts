/**
 * Owns mounted-client, source-SSR and browser-test observation contracts and controlled asynchronous seams.
 * Generated wire projections remain referenced directly; local records capture attempted requests, chosen controls, bootstrap output, geometry, delivery gates and intentionally malformed representations.
 * Complete action fixtures make their supplied context explicit without changing ordinary response omissions, and minimal DOM facades do not claim browser fidelity.
 * Feature-specific integration records belong to the domain test owner. These declarations perform no navigation, admission, backend persistence or command replay.
 */

import type {
    ActivityViewContract,
    ActivityRecommendationQueuedContract,
    ActivityRecommendationsContract,
    EventPickerOptionsContract,
    EventViewContract,
    HelpPageDataContract,
    OverviewRegionContract,
    PackingMetadataContract,
    PageEntryOutcomeContract,
} from '../shared/ApiSchemas';
import type {ActivityViewContent, ActivityViewWithActions} from '../server/ActivityTypes';
import type {CreatedResource, E2ECreateCase, E2ECreateForm} from './TestDomainTypes';
import type {FrontendMetadataSnapshot, FrontendEventPickerSource} from '../browser/FrontendUiTypes';
import type {readVisiblePresentation} from '../../../tests/keywords/presentation/inspection';
import type {Locator} from '@playwright/test';
import type {DOMWrapper} from '@vue/test-utils';

/** Mounted full-action fixtures retain their actual populated context while ordinary wire reads allow omissions. */
export type TestEventActionView = EventViewContract
    & Required<Pick<EventViewContract, 'capabilities' | 'hasInvoicePools'>>;

/** This fixture deliberately supplies the full role selector in addition to its real action context. */
export type TestActivityActionView = ActivityViewWithActions<ActivityViewContent
    & Required<Pick<ActivityViewContract, 'allRoles'>>>;

/** Integrated Survey fixtures call the current live producer, which supplies its own complete ballot context. */
export type TestSurveyActionView = Awaited<ReturnType<typeof import('../../backend/controller/surveyController').readSurvey>>['data'];

/**
 * Describe one mounted control, its expected method/endpoint and delivery status plus the real activation callback.
 * The scenario holds response delivery independently of the asynchronous interaction.
 */
export interface FrontendCoreHeldControlOperation {
    endpoint: string;
    method: 'PATCH' | 'PUT';
    status: number;

    /**
     * Trigger this scenario's actual mounted control associated with its recorded endpoint and HTTP method.
     * Return the interaction's asynchronous result while controlled delivery can remain pending independently.
     * The scenario observes blocking/completion; activating does not itself guarantee a successful command.
     */
    activate(): Promise<unknown>;
}

/**
 * Record the organizer keyword's projection of participant IDs and dietary choice strings together with observed totals.
 * The keyword maps the canonical participant response; this local flattened shape is not another wire response.
 */
export type FrontendEventOrganizerDietaryRead = {
    participants: {
        id: string;
        choices: string[];
    }[];
    totals: {
        key: string;
        count: number;
    }[];
};

/**
 * Name canonical Help page data returned through the mounted content-loading fixture.
 */
export type FrontendContentLoadingHelp = HelpPageDataContract;

/**
 * Name canonical Overview region data returned through the mounted content-loading fixture.
 */
export type FrontendContentLoadingRegion = OverviewRegionContract;

/**
 * Use canonical Packing metadata as the core editor fixture's saved comparison evidence.
 */
export type FrontendCoreMetadata = PackingMetadataContract;

/**
 * Supply optional numeric, boolean and nullable textual fields for generic mounted draft/recovery scenarios.
 */
export type FrontendCoreValues = {
    capacity?: number;
    enabled?: boolean;
    note?: string | null;
};

/**
 * Combine the actual metadata snapshot abstraction with this test's explicit fixture identity and controlled field values.
 */
export type FrontendCoreSnapshot = FrontendMetadataSnapshot<FrontendCoreValues> & {
    entityType: 'fixture';
};

/**
 * Infer picker search delivery from the actual browser source interface rather than copying pagination results.
 */
export type FrontendRefreshNavigationOptions = Awaited<ReturnType<FrontendEventPickerSource['search']>>;

/**
 * Freeze visible settings-surface labels explicitly covered by Drivers browser journeys.
 */
export type FrontendDriversE2EKeywordsSettingsSurface = 'General' | 'General with image controls' | 'Linked event' | 'Access' | 'Personal permissions' | 'Actions';

/**
 * Infer visible presentation observations from the real browser keyword's return contract.
 */
export type FrontendDriversE2EKeywordsPresentation = Awaited<ReturnType<typeof readVisiblePresentation>>;

/**
 * Observe the canonical queued recommendation job's ID after the scenario's real HTTP 202 receipt.
 * This intentionally partial observation does not redefine status/lifetime fields or implement a worker result.
 */
export type FrontendActivityAdvancedJob = {
    job: Pick<ActivityRecommendationQueuedContract['job'], 'id'>;
};

/**
 * Capture the observed HTTP method and path without recording or interpreting a request body.
 */
export type TestHttpRequestAddress = {
    method: string;
    path: string;
};

/**
 * Observe a known existing job ID from the canonical recommendation workspace projection.
 * NonNullable captures this case's assertion precondition; ordinary workspaces still retain their nullable production field.
 */
export type FrontendActivityAdvancedWorkspaceAutoGenerationJob = {
    autoGenerationJob: Pick<NonNullable<ActivityRecommendationsContract['autoGenerationJob']>, 'id'>;
};

/**
 * Retain the generated Help payload at the controlled API-state observation boundary.
 */
export type FrontendApiStateHelp = {
    help: HelpPageDataContract;
};

/**
 * Pair deliberately malformed or numeric input values with independently expected response status and optional saved value.
 */
export type FrontendApiCasesValueStatus = {
    value: number | string | null;
    status: number;
    saved?: number | null;
};

/**
 * Select viewport-only capture or explicit reachable Playwright locators for presentation evidence.
 */
export type FrontendCoreCaptureStateOptionsViewportOnlyReachable = {
    viewportOnly?: boolean;
    reachable?: Locator[];
};

/**
 * Capture one attempted reorder's item identity and submitted position for independent gesture assertions.
 */
export type FrontendCoreOrdersItemIdPosition = {
    itemId: string;
    position: number;
};

/**
 * Record a real confirmation's type, text and chosen acceptance outcome in the browser fixture.
 */
export type FrontendCoreConfirmationsTypeMessage = {
    type: string;
    message: string;
    accepted: boolean;
};

/**
 * Capture the observed command method, path and unknown payload without interpreting persistence success.
 */
export type FrontendCoreWritesMethodPath = {
    method: string;
    path: string;
    body: unknown;
};

/**
 * Retain a created resource's path/title for cross-feature header presentation comparisons.
 */
export type FrontendEntityHeaderCompareHeaderResourcePathTitle = {
    path: string;
    title: string;
};

/**
 * Reuse the shared created-resource fixture handle for each real child constructed by the organizer keyword.
 * The handle records saved identity, navigation path and fixture title rather than defining a separate domain API response.
 */
export type FrontendEventOrganizerOrganizerFixtureIdTitle = CreatedResource;

/**
 * Collect observed startup document/command/style counts and external/font URLs to detect unintended delivery.
 */
export type FrontendStartupDeliveriesDocumentsCommands = {
    documents: number;
    commands: number;
    nativeStyles: number;
    externalAssets: string[];
    fontAssets: string[];
};

/**
 * Select the installed manifest entry fields actually inspected by startup assertions, including optional dynamic-entry metadata.
 */
export type FrontendStartupManifestFileName = {
    file: string;
    name?: string;
    isDynamicEntry?: boolean;
};

/**
 * Select the actual renderer initialization and document-preparation methods for the installed-build startup fixture.
 * Initialization awaits renderer readiness; preparation takes its real Express response, URL and bootstrap and returns HTML without sending it.
 * The type-only module query keeps parameters, asynchronous results and failure contracts aligned without loading renderer code in a browser fixture.
 */
export type StartupDocumentRenderer = Pick<typeof import('../../backend/modules/frontend/renderer'),
    'initializeFrontendRenderer' | 'prepareFrontend'>;

/**
 * Retain the controlled command result's changed flag when observing confirmed-write recovery ordering.
 */
export type FrontendCommandRecoveryResolveWriteValueChanged = {
    changed: boolean;
};

/**
 * Expose the optional page-level presentation input observed by the mounted skeleton fixture.
 */
export type FrontendContentLoadingMountedSkeletonPropsPage = {
    page?: boolean;
};

/**
 * Select a controlled created-result title used by generic frontend operation fixtures.
 */
export type FrontendCoreResultTitle = {
    title: string;
};

/**
 * Record an observed presentation command path and whether its delivery was deliberately paused.
 */
export type FrontendEntityPresentationWritesPathPaused = {
    path: string;
    paused: boolean;
};

/**
 * Select deliberately paused input delivery for a mounted entity-presentation scenario.
 */
export type FrontendEntityPresentationInputPaused = {
    paused: boolean;
};

/**
 * Capture organizer command paths and unknown submitted bodies without constructing expected persistence results.
 */
export type FrontendEventOrganizerWritesPathBody = {
    path: string;
    body: unknown;
};

/**
 * Pair an actual mounted input wrapper's element/setValue seam with the lexical value a draft scenario enters.
 */
export type FrontendEventPageDraftsControlValue = {
    control: Pick<DOMWrapper<HTMLInputElement>, 'element' | 'setValue'>;
    value: string;
};

/**
 * Capture registration command methods and bodies for independent submission assertions.
 */
export type FrontendEventRegistrationWritesMethodBody = {
    method: string;
    body: unknown;
};

/**
 * Observe the actual nullable FormData entry captured at a hydration upload boundary.
 */
export type FrontendHydrationDraftsCapturedUploadValue = {
    value: FormDataEntryValue | null;
};

/**
 * Retain the canonical page-entry decision returned by a fresh navigation read.
 */
export type FrontendPageEntryFreshEntryVisitReadEntry = {
    entry: PageEntryOutcomeContract;
};

/**
 * Capture refresh-navigation command path, method and payload to detect unintended write replay.
 */
export type FrontendRefreshNavigationWritesPathMethod = {
    path: string;
    method: string;
    body: unknown;
};

/**
 * Retain canonical picker items and the selected actual item in this fixture's deliberately terminal page.
 */
export type FrontendRefreshNavigationAuthorityItemsSelected = {
    items: EventPickerOptionsContract['items'];
    selected: EventPickerOptionsContract['items'][number];
    nextCursor: null;
};

/**
 * Expose only the Happy DOM navigation settings inspected by the shell fixture; this is not application navigation state.
 */
export type FrontendShellNavigationHappyDOM = {
    happyDOM: {
        settings: {
            navigation: Record<string, boolean>;
        };
    };
};

/**
 * Record an asset probe's path, actual response status and content type during development delivery checks.
 */
export type FrontendDevelopmentAssetsPathStatus = {
    path: string;
    status: number;
    contentType: string;
};

/**
 * Expose a manually released promise ordering one document-feedback delivery phase.
 * It controls the fixture's observation boundary without establishing a business commit.
 */
export interface DocumentFeedbackGate {
    promise: Promise<void>;

    /**
     * Release this document-feedback scenario's controlled void promise.
     * The gate orders its selected before/after delivery phase without dispatching another request.
     * Resolution changes neither the command's business outcome nor the original document's actor/destination binding.
     */
    resolve(): void;
}

/**
 * Pair a before/after document phase with distinct arrival and release gates owned by that scenario.
 */
export type FrontendDocumentFeedbackGatesPhaseArrived = {
    phase: 'before' | 'after';
    arrived: DocumentFeedbackGate;
    release: DocumentFeedbackGate;
};





/**
 * Choose explicit selectors or whole-page observation and record whether a generated token is included in browser evidence.
 */
export type BrowserPresentationSelection = {
    selectors: string[] | null;
    generatedToken: boolean;
    omitSurfaceTextSelector?: string;
};

/**
 * Pass the actual Activity path and prepared day count to the browser rules-opening keyword.
 */
export type FrontendActivityAdvancedE2EKeywordsOpenActivityRulesForE2EPlanPathDays = {
    path: string;
    days: number;
};

/**
 * Expose a manually released promise used to hold actual browser response or source-module delivery.
 * The consuming scenario owns route interception, removal and pending browser operations; the promise gate itself only signals.
 */
export type FrontendDynamicKeywordsCreateBrowserReadGatePromiseRelease = {
    promise: Promise<void>;

    /**
     * Resolve this gate's promise when the consuming scenario chooses to release held browser delivery.
     * The same signal can order a source module or a response; it performs no route continuation, cancellation or body fabrication.
     * The scenario separately owns interception cleanup and settlement of its actual browser operations.
     */
    release: () => void;
};

/**
 * Select the optional wide Survey fixture used for a specific browser layout journey.
 */
export type FrontendSurveyE2EKeywordsCreateFrontendSurveyFixtureOptionsWide = {
    wide?: boolean;
};

/**
 * Configure deliberately varied command headers, cookie, language and context evidence for API-problem admission tests.
 */
export type FrontendApiProblemsRequestOptionsHeaderCookie = {
    header?: string;
    cookie?: unknown;
    languages?: string[];
    context?: string;
};

/**
 * Describe the controlled HTTP response status/type/headers/body emitted by a frontend transport fixture.
 */
export type TestHttpResponseDefinition = {
    status?: number;
    type?: string;
    headers: Record<string, string>;
    body?: unknown;
};

/**
 * Retain the actual Fetch Request observed by the frontend contract fixture.
 */
export type FrontendContractsOnRequestRequest = {
    request: globalThis.Request;
};

/**
 * Select an authored schema's optional required-field list for generator/contract observation.
 */
export type FrontendContractsSchemaRequired = {
    required?: string[];
};

/**
 * Select the operation identity supplied to the generator fixture's input mutation.
 */
export type FrontendGenerationInputInputOperationId = {
    operationId: string;
};

/**
 * Record the generation fixture's measured elapsed milliseconds and observed lifecycle event label.
 */
export type FrontendGenerationTraceElapsedMsEvent = {
    elapsedMs: number;
    event: string;
};

/**
 * Select optional IPC message fields from the real generation watcher child before narrowing its event.
 */
export type FrontendGenerationReceiveWatcherGateMessageKindScript = {
    kind?: string;
    script?: string;
    code?: number;
};

/**
 * Reference the actual generated locale manifest module's default export retained while a localization fixture restores its mock.
 */
export type HelpLocalizationOriginalDefault = {
    default: typeof import('../../common/localization/generated/manifest.json');
};

/** Fixture-specific subsets and controllable outcomes do not replace the application contracts. */
export type TestHeaderResourceType = 'event' | 'packing';

/**
 * Select successful or failed Activity detail delivery in a controlled mounted scenario.
 */
export type TestFrontendActivityDetailStatus = 'success' | 'error';

/**
 * Select account and guest presentation witnesses without replacing the complete application identity vocabulary.
 */
export type TestFrontendCommonPresentationKind = 'account' | 'guest';

/**
 * Select HTML, malformed or mismatched read representations explicitly exercised by editor recovery cases.
 */
export type TestFrontendEditorRepresentation = 'html' | 'malformed' | 'mismatched';

/**
 * Use the canonical page-entry discriminator for the controlled source response; the fixture does not redeclare admission choices.
 */
export type TestFrontendPageEntryDecision = PageEntryOutcomeContract['kind'];

/**
 * Select normal, malformed, mismatched and future-version responses for refresh-navigation compatibility coverage.
 */
export type TestFrontendRefreshNavigationRepresentation = 'html' | 'malformed' | 'mismatched' | 'future';

/**
 * Choose ready, rejected or held read delivery for the controlled refresh-navigation fixture.
 */
export type TestFrontendRefreshNavigationPhase = 'ready' | 'reject' | 'held';

/**
 * Select next-page, previous-page or explicit retry interaction in the navigation scenario.
 */
export type TestFrontendRefreshNavigationKind = 'next' | 'previous' | 'retry';

/**
 * Name the fixture's healthy, denied, limited and recovering stages independently of production query state.
 */
export type TestFrontendRefreshNavigationStage = 'healthy' | 'denied' | 'limited' | 'recovering';

/**
 * Freeze English and German route-reload witnesses; adding a production locale does not silently expand this case matrix.
 */
export type TestFrontendResourceRouteLocale = 'en' | 'de';

/**
 * Name the before/after delivery phases explicitly intercepted by document-feedback scenarios.
 */
export type TestFrontendDocumentFeedbackPhase = 'before' | 'after';

/**
 * Select the four request methods exercised by the test workflow adapter, not the complete HTTP method vocabulary.
 */
export type TestWorkflowHttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

/**
 * Invoke the actual API client through an intentionally unchecked method/path/options seam.
 * Allow malformed runtime input to reach production-generated admission instead of being excluded by fixture types.
 * The returned promise preserves validation/delivery failure; this alias is test-only and must not weaken the public client contract.
 */
export type TestUncheckedApiDispatch = (method: string, path: string, options: unknown) => Promise<unknown>;

/**
 * Complete the controlled Session-store admission callback with its error and selected StoredType value.
 * The fixture supplies the exact callback outcome while production middleware retains its completion and error ordering.
 * This signature performs no Session write or authority check and cannot acknowledge a pending operation on its own.
 */
export type TestFrontendEntryAdmissionDone<StoredType> = (error: unknown, session: StoredType) => void;

/**
 * Call the actual translator's rich method through an intentionally unchecked test-only key/parameter signature.
 * This admits malformed inputs to production runtime validation; the actual translator owns the result and any rejection.
 * The cast does not replace generated public localization typing or provide a fixture-selected translation.
 */
export type TestFrontendLocalizationRich = (key: string, parameters: Record<string, unknown>) => unknown;

/**
 * Call the actual translator's plain method with deliberately unchecked keys and optional named parameters.
 * Malformed inputs reach the production catalogue and parameter guards, preserving their actual string results and thrown failures.
 * This test-only cast leaves the generated public translation contract intact and implements no substitute translator.
 */
export type TestFrontendLocalizationCall = (key: string, parameters?: Record<string, unknown>) => string;

/**
 * Retain the intercepted browser request ID and optional delivered response status used to release a paused request.
 */
export type TestPausedNetworkRequest = {requestId: string; responseStatusCode?: number};

/**
 * Select an observed locale string when a fixture needs no complete Session or translation catalogue.
 */
export type TestLocaleProjection = {locale: string};

/** Select only real records consumed by an organizer browser journey. */
export interface FrontendEventOrganizerFixtureOptions {
    children?: readonly E2ECreateCase<E2ECreateForm>[];
    attendance?: boolean;
    links?: boolean;
    dateWording?: boolean;
}

/**
 * Select the Packing and Activity root families explicitly exercised by cross-application lifecycle regression cases.
 */
export type TestCrossApplicationLifecycleRootFamily = 'packing' | 'activity';

/** Preserve the actual Playwright handle and its absent-element result. */
export type TestFrontendElementHandle = Awaited<ReturnType<Locator['elementHandle']>> | null;
