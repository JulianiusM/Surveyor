/**
 * Owns the document bootstrap and prepared-render contracts shared by Express SSR and Vue hydration.
 * Admitted feature projections, one-time identity feedback and initial page outcomes cross this boundary
 * together so the first browser render matches the delivered document. API payloads remain generated aliases;
 * request objects, database records and browser-only command/query collaborators stay at private owners.
 */

import type {
    EntryNoticeContract,
    EventPickerOptionContract,
    EventResourceEntryContract,
    GuestEntryContract,
    HelpPageDataContract,
    OverviewRegionContract,
    NormalizedActivityDuplicateContract,
    NormalizedDriversDuplicateContract,
    NormalizedEventDuplicateContract,
    NormalizedPackingDuplicateContract,
    NormalizedPermissionCreationContextContract,
    PageEntryOutcomeContract,
    PasswordResetCheckContract,
    ProblemContract,
    SessionViewContract,
    SurveyCreateContextContract,
    SurveyDuplicateContract,
} from './ApiSchemas';
import type {MessageKey} from './LocalizationTypes';
import type {EntityType} from './UtilityTypes';

/** Packing admission has its own HTTP outcomes, independently of API problem statuses. */
export type PackingPageError = 'packing.notFound' | 'packing.eventRegistrationRequired' | 'common.notAllowed';

/** A confirmed message result belongs to one actor and canonical destination;
 * it scopes the in-memory SPA completion receipt independently of later admission. */
export interface FrontendPageCompletion {
    context: SessionViewContract['context'];
    destination: string;
    messageKey: MessageKey;
    kind: 'success' | 'info';
}

/** Existing one-time guest-link flash data is admitted only for its committed identity context. */
export interface FrontendGuestLinkHandoff {
    context: string;
    personalLink: string;
}

/** A document identity command prepares this redirect before its final persistence. */
export interface FrontendIdentityRedirect {
    readonly status: 303;
    readonly destination: string;
}

/**
 * Name a landing shortcut using the application's sole resource-root identity vocabulary.
 * A document chooses once and hydration reuses that value; the browser owns an exhaustive creation-route adapter.
 * The identity itself grants no creation authority and introduces no second list of supported root names.
 */
export type FrontendLandingQuickCreate = EntityType;

/** Initial private identity presentation shares the mounted workflow's markup.
 * Tokens never enter URL/query caches and cannot confer backend authority. */
export type FrontendProfileWorkflow = {
    kind: 'token';
    token: string;
} | {
    kind: 'entry';
} | {
    kind: 'deactivate';
    value: string;
} | {
    kind: 'delete-account';
    value: string;
};

/** Escaped document presentation, supplied by the server's outcome owner rather than URL text. */
export type FrontendCommonPage = {

    /** Known parameter-free outcomes retranslate without treating arbitrary detail as a key. */
    messageKey?: MessageKey;
} & ({
    kind: 'message';
    severity: 'info' | 'success' | 'warning' | 'error';
    message: string;
    status?: number;
} | {
    kind: 'error';
    message: string;
    status: number;

    /** The document adapter admits diagnostics only in development. */
    stack?: string;
});

/** Request-safe renderer input. API payload shapes belong exclusively to the generated contract. */
export interface FrontendBootstrap {
    session: SessionViewContract;
    landing?: {quickCreate: FrontendLandingQuickCreate};
    commonPage?: FrontendCommonPage;

    /** One initial document/actor owns its private token or empty workflow form. */
    profileWorkflow?: FrontendProfileWorkflow;

    /** The initial document and SPA navigation consume the same server-owned admission decision. */
    pageEntry?: PageEntryOutcomeContract;

    /** One-time redirect feedback, rendered before and after hydration. */
    pageNotice?: EntryNoticeContract;

    /** An explicitly supplied completion is consumed once by the shared context owner. */
    pageCompletion?: FrontendPageCompletion;
    help?: HelpPageDataContract;

    /** Initial reset-link admission shares its successful or denied API contract with Vue navigation. */
    passwordReset?: PasswordResetCheckContract | ProblemContract;

    /** Local-account setting denials on initial identity pages use the same localized API errors. */
    identityProblem?: ProblemContract;
    identityFeedback?: MessageKey;
    guestEntry?: GuestEntryContract;
    packingError?: PackingPageError;

    /** Only admitted creation/duplication forms receive these public form definitions and copied values. */
    packingCreateContext?: NormalizedPermissionCreationContextContract;

    /** An initial event query is resolved by the shared selection owner before drafting. */
    packingSelectedEvent?: EventPickerOptionContract | null;
    packingDuplicate?: NormalizedPackingDuplicateContract;

    /** Drivers shares guest admission and form definitions; copied lists contain no rides. */
    driversCreateContext?: NormalizedPermissionCreationContextContract;
    driversSelectedEvent?: EventPickerOptionContract | null;
    driversDuplicate?: NormalizedDriversDuplicateContract;

    /** Standalone Survey forms copy recurring choices without ballots or image bytes. */
    surveyCreateContext?: SurveyCreateContextContract;
    surveyDuplicate?: SurveyDuplicateContract;

    /** Activity duplication copies dated slots without assignments or review history. */
    activityCreateContext?: NormalizedPermissionCreationContextContract;
    activitySelectedEvent?: EventPickerOptionContract | null;
    activityDuplicate?: NormalizedActivityDuplicateContract;

    /** Event document admission never carries the complete invoice aggregate. */
    eventEntry?: EventResourceEntryContract;
    eventCreateContext?: NormalizedPermissionCreationContextContract;
    eventDuplicate?: NormalizedEventDuplicateContract;
    personalLink?: string;

    /** Controller-projected regions hydrate under their ordinary identity-scoped query keys. */
    overview?: OverviewRegionContract[];
    initialUrl?: string;
}

export interface FrontendRenderResult {
    html: string;
    title: string;

    /** Escaped for the contents of an application/json script element. */
    state: string;

    /** Shared route/admission classification identifies content awaiting client initialization. */
    javascriptRequired: boolean;

    /** Compiler-derived names of the already resolved route components. These are
     * optional public asset hints only; they admit no route, data or interaction. */
    routeComponentNames?: readonly string[];
}

/** The complete SSR document already exists; its owning response only sends these immutable bytes. */
export interface FrontendPreparedDocument {
    readonly html: string;
}

/** A page entry denial exposes only its HTTP status to projection retirement. */
export interface FrontendResponseStatus {
    readonly status: number;
}
