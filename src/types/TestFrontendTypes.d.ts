import type {components} from './api/v1';
import type {ActivityViewContent, ActivityViewWithActions} from './ActivityTypes';
import type {E2ECreateCase} from './TestDomainTypes';
import type {FrontendMetadataSnapshot, FrontendEventPickerSource} from './FrontendUiTypes';
import type {readVisiblePresentation} from '../../tests/keywords/e2eCoreKeywords';
import type {Locator} from '@playwright/test';
import type {Response, Request} from 'express';
import type {FrontendBootstrap, FrontendPreparedDocument} from './FrontendTypes';
import type {DOMWrapper} from '@vue/test-utils';

/** Mounted full-action fixtures retain their actual populated context while ordinary wire reads allow omissions. */
export type TestEventActionView = components['schemas']['EventView']
    & Required<Pick<components['schemas']['EventView'], 'capabilities' | 'hasInvoicePools'>>;

/** This fixture deliberately supplies the full role selector in addition to its real action context. */
export type TestActivityActionView = ActivityViewWithActions<ActivityViewContent
    & Required<Pick<components['schemas']['ActivityView'], 'allRoles'>>>;

/** Integrated Survey fixtures call the current live producer, which supplies its own complete ballot context. */
export type TestSurveyActionView = Awaited<ReturnType<typeof import('../backend/controller/surveyController').readSurvey>>['data'];

/** Test-only frontend fixtures and expected results; production declarations stay at their domain owners. */
export interface FrontendCoreHeldControlOperation {
    endpoint: string;
    method: 'PATCH' | 'PUT';
    status: number;
    activate(): Promise<unknown>;
}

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

export type FrontendContentLoadingHelp = components['schemas']['HelpPageData'];

export type FrontendContentLoadingRegion = components['schemas']['OverviewRegion'];

export type FrontendCoreMetadata = components['schemas']['PackingMetadata'];

export type FrontendCoreValues = {
    capacity?: number;
    enabled?: boolean;
    note?: string | null;
};

export type FrontendCoreSnapshot = FrontendMetadataSnapshot<FrontendCoreValues> & {
    entityType: 'fixture';
};

export type FrontendRefreshNavigationOptions = Awaited<ReturnType<FrontendEventPickerSource['search']>>;

export type FrontendDriversE2EKeywordsSettingsSurface = 'General' | 'General with image controls' | 'Linked event' | 'Access' | 'Administrators' | 'Actions';

export type FrontendDriversE2EKeywordsPresentation = Awaited<ReturnType<typeof readVisiblePresentation>>;

export type FrontendActivityAdvancedJob = {
    job: {
        id: string;
    };
};

export type TestHttpRequestAddress = {
    method: string;
    path: string;
};

export type FrontendActivityAdvancedWorkspaceAutoGenerationJob = {
    autoGenerationJob: {
        id: string;
    };
};

export type FrontendApiStateHelp = {
    help: components['schemas']['HelpPageData'];
};

export type FrontendApiCasesValueStatus = {
    value: number | string | null;
    status: number;
    saved?: number | null;
};

export type FrontendCoreCaptureStateOptionsViewportOnlyReachable = {
    viewportOnly?: boolean;
    reachable?: Locator[];
};

export type FrontendCoreOrdersItemIdPosition = {
    itemId: string;
    position: number;
};

export type FrontendCoreConfirmationsTypeMessage = {
    type: string;
    message: string;
    accepted: boolean;
};

export type FrontendCoreWritesMethodPath = {
    method: string;
    path: string;
    body: unknown;
};

export type FrontendEntityHeaderCompareHeaderResourcePathTitle = {
    path: string;
    title: string;
};

export type FrontendEventOrganizerOrganizerFixtureIdTitle = {
    id: string;
    title: string;
    path: string;
};

export type FrontendStartupDeliveriesDocumentsCommands = {
    documents: number;
    commands: number;
    nativeStyles: number;
    externalAssets: string[];
    fontAssets: string[];
};

export type FrontendStartupManifestFileName = {
    file: string;
    name?: string;
    isDynamicEntry?: boolean;
};

export type StartupDocumentRenderer = {
    initializeFrontendRenderer(): Promise<void>;
    prepareFrontend(response: Response, url: string, bootstrap: FrontendBootstrap): Promise<FrontendPreparedDocument>;
};

export type FrontendCommandRecoveryResolveWriteValueChanged = {
    changed: boolean;
};

export type FrontendContentLoadingMountedSkeletonPropsPage = {
    page?: boolean;
};

export type FrontendCoreResultTitle = {
    title: string;
};

export type FrontendEntityPresentationWritesPathPaused = {
    path: string;
    paused: boolean;
};

export type FrontendEntityPresentationInputPaused = {
    paused: boolean;
};

export type FrontendEventOrganizerWritesPathBody = {
    path: string;
    body: unknown;
};

export type FrontendEventPageDraftsControlValue = {
    control: Pick<DOMWrapper<HTMLInputElement>, 'element' | 'setValue'>;
    value: string;
};

export type FrontendEventRegistrationWritesMethodBody = {
    method: string;
    body: unknown;
};

export type FrontendHydrationDraftsCapturedUploadValue = {
    value: FormDataEntryValue | null;
};

export type FrontendPageEntryFreshEntryVisitReadEntry = {
    entry: components['schemas']['PageEntryOutcome'];
};

export type FrontendRefreshNavigationWritesPathMethod = {
    path: string;
    method: string;
    body: unknown;
};

export type FrontendRefreshNavigationAuthorityItemsSelected = {
    items: components['schemas']['EventPickerOptions']['items'];
    selected: components['schemas']['EventPickerOptions']['items'][number];
    nextCursor: null;
};

export type FrontendShellNavigationHappyDOM = {
    happyDOM: {
        settings: {
            navigation: Record<string, boolean>;
        };
    };
};

export type FrontendDevelopmentAssetsPathStatus = {
    path: string;
    status: number;
    contentType: string;
};

export interface DocumentFeedbackGate {
    promise: Promise<void>;
    resolve(): void;
}

export type FrontendDocumentFeedbackGatesPhaseArrived = {
    phase: 'before' | 'after';
    arrived: DocumentFeedbackGate;
    release: DocumentFeedbackGate;
};

export type PackingManagementApiRemovalsPathPersisted = {
    path: string;
    persisted: string | null | undefined;
};

export type PackingManagementApiCasesValueSaved = {
    value: number | string | null;
    saved?: number | null;
};

export type RetainedOutputAuthorizationErrorStatusCode = {
    status?: number;
    code?: string;
};

export type RetainedOutputAuthorizationSid = {
    sid: string;
};

export type BrowserPresentationSelection = {
    selectors: string[] | null;
    generatedToken: boolean;
};

export type FrontendActivityAdvancedE2EKeywordsOpenActivityRulesForE2EPlanPathDays = {
    path: string;
    days: number;
};

export type FrontendDynamicKeywordsCreateBrowserReadGatePromiseRelease = {
    promise: Promise<void>;
    release: () => void;
};

export type FrontendSurveyE2EKeywordsCreateFrontendSurveyFixtureOptionsWide = {
    wide?: boolean;
};

export type FrontendApiProblemsRequestOptionsHeaderCookie = {
    header?: string;
    cookie?: unknown;
    languages?: string[];
    context?: string;
};

export type TestHttpResponseDefinition = {
    status?: number;
    type?: string;
    headers: Record<string, string>;
    body?: unknown;
};

export type FrontendContractsOnRequestRequest = {
    request: globalThis.Request;
};

export type FrontendContractsSchemaRequired = {
    required?: string[];
};

export type FrontendGenerationInputInputOperationId = {
    operationId: string;
};

export type FrontendGenerationTraceElapsedMsEvent = {
    elapsedMs: number;
    event: string;
};

export type FrontendGenerationReceiveWatcherGateMessageKindScript = {
    kind?: string;
    script?: string;
    code?: number;
};

export type HelpLocalizationOriginalDefault = {
    default: typeof import('../../src/common/localization/generated/manifest.json');
};

/** Fixture-specific subsets and controllable outcomes do not replace the application contracts. */
export type TestHeaderResourceType = 'event' | 'packing';

export type TestFrontendActivityDetailStatus = 'success' | 'error';

export type TestFrontendCommonPresentationKind = 'account' | 'guest';

export type TestFrontendEditorRepresentation = 'html' | 'malformed' | 'mismatched';

export type TestFrontendPageEntryDecision = 'render' | 'redirect' | 'denied';

export type TestFrontendRefreshNavigationRepresentation = 'html' | 'malformed' | 'mismatched' | 'future';

export type TestFrontendRefreshNavigationPhase = 'ready' | 'reject' | 'held';

export type TestFrontendRefreshNavigationKind = 'next' | 'previous' | 'retry';

export type TestFrontendRefreshNavigationStage = 'healthy' | 'denied' | 'limited' | 'recovering';

export type TestFrontendResourceRouteLocale = 'en' | 'de';

export type TestFrontendDocumentFeedbackPhase = 'before' | 'after';

export type TestWorkflowHttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export type TestUncheckedApiDispatch = (method: string, path: string, options: unknown) => Promise<unknown>;

export type TestFrontendEntryAdmissionDone<StoredType> = (error: unknown, session: StoredType) => void;

export type TestFrontendLocalizationRich = (key: string, parameters: Record<string, unknown>) => unknown;

export type TestFrontendLocalizationCall = (key: string, parameters?: Record<string, unknown>) => string;

export interface InputLike extends Pick<HTMLInputElement, 'value' | 'checked'> {}

export interface RowLike {
    querySelector<T>(selector: string): T | null;
}

export interface TableLike {
    querySelectorAll(selector: string): RowLike[];
}

export type TestPausedNetworkRequest = {requestId: string; responseStatusCode?: number};

export type TestLocaleProjection = {locale: string};

/** Select only real records consumed by an organizer browser journey. */
export interface FrontendEventOrganizerFixtureOptions {
    children?: readonly E2ECreateCase[];
    attendance?: boolean;
    links?: boolean;
    dateWording?: boolean;
}

export type TestCrossApplicationLifecycleRootFamily = 'packing' | 'activity';

/** Preserve the actual Playwright handle and its absent-element result. */
export type TestFrontendElementHandle = Awaited<ReturnType<Locator['elementHandle']>> | null;
