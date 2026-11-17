/**
 * Owns test-only domain scenarios, native-form adapters, created-resource handles and captured feature-command evidence.
 * Packing/Drivers/Activity/Event/Survey fixtures select real entity or generated input contracts while independently expected cases retain their own values and supported cohorts.
 * Native checkbox/indexed form fields deliberately differ from versioned wire input and are translated by the existing E2E creation adapter.
 * Types describe fixture organization only: executable factories/keywords own actual HTTP, database, browser and cleanup lifetimes, and no second domain implementation lives here.
 */

import type {
    ActivityAssignmentInputContract,
    ActivityCreateInputContract,
    DriversListViewContract,
    EntityEventChangeInputContract,
    PackingCreateInputContract,
    PermissionDefaultsPatchContract,
} from '../shared/ApiSchemas';
import type {ActivityAssignmentMode} from '../shared/ActivityRequirementTypes';
import type {coerceLimit} from '../../backend/modules/lib/util';
import type {buildDateTotals} from '../../backend/modules/lib/calendar';
import type {createAdvancedActivityForE2E} from '../../../tests/keywords/frontendActivityAdvancedE2EKeywords';


import type {Event} from '../../backend/modules/database/entities/event/Event';
import type {Survey} from '../../backend/modules/database/entities/surveys/Survey';
import type {SurveyCombination} from '../../backend/modules/database/entities/surveys/SurveyCombination';
import type {ActivityPlan} from '../../backend/modules/database/entities/activity/ActivityPlan';
import type {DriversList} from '../../backend/modules/database/entities/drivers/DriversList';
import type {PackingList} from '../../backend/modules/database/entities/packing/PackingList';
import type {EntityTarget, ObjectLiteral} from 'typeorm';
import type {ApiActor} from '../server/ApiServerTypes';
import type {DriversItem} from '../../backend/modules/database/entities/drivers/DriversItem';
import type {PackingItem} from '../../backend/modules/database/entities/packing/PackingItem';
import type {TestIdentifierRow} from './TestTypes';

/**
 * State an independent civil-date range, three offset witnesses and weekly partition expectations for one time zone.
 * Readonly tuples keep the fixture cohort stable while real calendar owners calculate the observed result.
 */
export interface CalendarRangeFixture {
    readonly zone: string;
    readonly days: readonly [
        string,
        string,
        string
    ];
    readonly offsets: readonly [
        number,
        number,
        number
    ];
    readonly weeks: readonly {
        readonly start: string;
        readonly days: readonly string[];
    }[];
}

/**
 * Infer the actual advanced Activity E2E factory's returned resource handles instead of copying its fixture result.
 */
export type ActivityCalendarFixture = Awaited<ReturnType<typeof createAdvancedActivityForE2E>>;

/**
 * Collect browser-observed civil-day labels, offsets and deadline/link wording for cross-zone presentation checks.
 */
export interface CalendarWording {
    browserZone: string;
    offsets: number[];
    days: {
        day: string;
        full: string;
        short: string;
        weekday: string;
    }[];
    deadlineEvent: string;
    deadlineBrowser: string;
    linkCreated: string;
    linkExpires: string;
}

/**
 * Name the generated Drivers list response used by fixtures, preserving canonical item and action fields.
 */
export type DriversTestView = DriversListViewContract;

/**
 * Reference one registration interval accepted by the real buildDateTotals function.
 */
export type DateTotalsFactoryRegistrationDateRange = Parameters<typeof buildDateTotals>[2][number];

/**
 * State an Event date range, actual accepted registration inputs and independently expected per-date totals.
 */
export interface DateTotalsCase {
    description: string;
    eventStart: string;
    eventEnd: string;
    registrations: DateTotalsFactoryRegistrationDateRange[];
    expectedTotals: ReturnType<typeof buildDateTotals>;
}

/**
 * Describe a native creation journey's title, entry path, selected form and expected detail text.
 * The generic form retains feature-specific fields; executable keywords own multipart adaptation, HTTP and created-resource discovery.
 */
export interface E2ECreateCase<TForm extends E2ECreateForm> {
    title: string;
    createPath: string;
    expectedViewText: string;
    expectedDetailTexts: string[];
    form: TForm;
}

/**
 * Combine actual Event content/date fields with the native form's lexical capacity/deadline and checked checkbox inputs.
 * The creation keyword translates these values rather than treating the fixture as versioned wire input.
 */
export interface E2EEventForm extends Pick<Event, 'title' | 'description' | 'startDate' | 'endDate' | 'location'> {
    maxParticipants: string;
    bindingDeadline: string;
    deadlineTz: string;
    requireDietaryInfo: 'on';
    allowDietComment: 'on';
}

/**
 * Combine Survey content with indexed native combination controls whose weekday/week values follow the actual entity fields.
 */
export interface E2ESurveyForm extends Pick<Survey, 'title' | 'description'> {
    'combinations[0][weekday]': SurveyCombination['weekday'];
    'combinations[0][week]': SurveyCombination['nthWeek'];
}

/**
 * Supply Activity content/dates plus the native form's serialized slots value for creation adaptation.
 */
export interface E2EActivityPlanForm extends Pick<ActivityPlan, 'title' | 'description' | 'startDate' | 'endDate'> {
    slots: string;
}

/**
 * Use the Drivers entity's actual title/description field types for the native creation fixture.
 */
export interface E2EDriversListForm extends Pick<DriversList, 'title' | 'description'> {
}

/**
 * Use Packing content fields and the native form's serialized items value for creation adaptation.
 */
export interface E2EPackingListForm extends Pick<PackingList, 'title' | 'description'> {
    items: string;
}

/**
 * Collect the feature-specific native creation forms accepted by the common E2E adapter; this is not a shared API request union.
 */
export type E2ECreateForm = E2EEventForm | E2ESurveyForm | E2EActivityPlanForm | E2EDriversListForm | E2EPackingListForm;

/**
 * Retain the saved resource's title, navigable path and identifier after the real fixture creates it.
 */
export interface CreatedResource {
    title: string;
    path: string;
    id: string;
}

/**
 * Expose the mounted Packing fixture's deliberate saved-data refresh as a separately awaitable operation.
 * It is read delivery and does not itself acknowledge or repeat a command.
 */
export type PackingManagementUiRefresh = {

    /**
     * Request the mounted Packing fixture's explicit saved-projection refresh.
     * Return a promise that the scenario may hold or reject to observe acknowledgement and draft recovery ordering.
     * A completed read is distinct from command persistence and must not cause automatic write replay.
     */
    refresh(): Promise<void>;
};

/**
 * Capture an attempted Packing command's nullable comparison token and untrusted payload for independent assertions.
 */
export type PackingManagementUiWritesTokenBody = {
    token: string | null;
    body: unknown;
};

/**
 * Capture a canonical defaults patch together with the nullable comparison token submitted by the mounted editor.
 */
export type PackingManagementUiWritesPatchToken = {
    patch: PermissionDefaultsPatchContract;
    token: string | null;
};

/**
 * Name the same captured command body/If-Match evidence used by the other Packing editor cases.
 * Field order is not a distinct contract; one shape now owns both observations.
 */
export type PackingManagementUiWritesBodyToken = PackingManagementUiWritesTokenBody;

/**
 * Capture the uploaded filename and nullable comparison token observed at the Packing request boundary.
 */
export type PackingManagementUiUploadsNameToken = {
    name: string;
    token: string | null;
};

/**
 * Retain the saved name/token observation through the existing Packing header-evidence shape.
 * The alias preserves its local fixture name without another independently editable field definition.
 */
export type PackingManagementUiSavedTokenName = PackingManagementUiUploadsNameToken;

/**
 * Retain canonical Packing creation data alongside the fixture image reference and expected textual bytes.
 */
export type PackingManagementUiSubmittedDataImage = {
    data: PackingCreateInputContract;
    image: string;
    bytes: string;
};

/**
 * Pair a real TypeORM entity target with a minimally selected item identifier/description for free-text persistence checks.
 */
export type FreeTextLimitsItemsEntityItem = {
    entity: EntityTarget<ObjectLiteral>;
    item: {
        id: string | number;
        description?: string | null;
    };
};

/**
 * State the explicit NULL description expected after native/public Packing normalization.
 */
export type PackingPublicActionsNormalizedDescription = {
    description: null;
};

/**
 * Observe raw resource-type and identifier columns returned by a fixture query before interpreting ownership.
 */
export type TestResourceReferenceRow = {
    resourceType: string;
    resourceId: string;
};

/**
 * Capture the persisted file name and MIME evidence selected by shared routing scenarios.
 */
export type SharedEntityRoutingSavedNameMime = {
    name: string;
    mime: string;
};

/**
 * Retain the observed routed identity, actual API actor and query string at the shared command seam.
 */
export type SharedEntityRoutingObservedIdActor = {
    id: string;
    actor: ApiActor;
    query: string;
};

/**
 * Pair the admitted actor with canonical Activity assignment input when checking shared route delegation.
 */
export type SharedEntityRoutingCallsActorBody = {
    actor: ApiActor;
    body: ActivityAssignmentInputContract;
};

/**
 * Reuse the exact authored Event-association change input for E2E commands.
 * Both desired and expected nullable Event IDs retain the production contract instead of drifting in a test-only copy.
 */
export type E2eCoreKeywordsUpdateEntityEventForE2EDataEventIdExpectedEventId = EntityEventChangeInputContract;

/**
 * Select optional prepared assignments/recommendation state and a canonical creation-period projection for the advanced Activity fixture.
 */
export type AdvancedActivityFixtureOptions = {
    assigned?: boolean;
    secondAssigned?: boolean;
    recommendation?: boolean;
    period?: Pick<ActivityCreateInputContract, 'startDate' | 'endDate'>;
};

/**
 * Retain both selected slot IDs and both participant IDs for a deliberately prepared swap scenario.
 */
export type ActivitySwapFixtureSelection = {
    sourceSlotId: string;
    targetSlotId: string;
    profileId: string;
    counterpartId: string;
};

/**
 * Keep the prepared administrator's username and Profile identity together for real management scenarios.
 */
export type DriversAdministratorFixtureTarget = {
    username: string;
    profileId: string;
};

/**
 * State the independently expected participant label and covering source in sticky-participation assertions.
 */
export type SurveyStickyParticipantExpectation = {
    name: string;
    coveredBy: string;
};

/**
 * Collect one zone's input date range and actual calendar/creation/Activity/Event/timestamp wording observations.
 * The browser comparison scenario chooses independent expected values rather than using this record as a calendar algorithm.
 */
export type ActivityNativeCalendarCalendarComparisonsZoneStartDate = {
    zone: string;
    startDate: string;
    endDate: string;
    offset: number;
    projection: Array<{
        start: string;
        days: string[];
    }>;
    creation: string[][];
    activityDate: string;
    activityDay: string;
    eventFull: string;
    eventDate: string;
    timestamp: string;
};

/**
 * Freeze the validation, stale-evidence, authority and absence error codes covered by Packing editor recovery cases.
 */
export type TestPackingManagementUiCode = 'VALIDATION_FAILED' | 'PRECONDITION_FAILED' | 'FORBIDDEN' | 'NOT_FOUND';

/**
 * Select successful, denied, cooled-down or deliberately held command delivery in the mounted Packing fixture.
 */
export type TestPackingManagementUiOutcome = 'success' | 'denied' | 'cooldown' | 'held';

/**
 * Observe a real emitted SQL attempt and its array parameters inside the Packing concurrency fixture.
 * The observer may publish a milestone chosen by the scenario but performs no replacement query or result calculation.
 * Lock acquisition/completion and release/draining remain with the actual operation and fixture owner.
 */
export type TestPackingCoexistenceOnQuery = (query: string, parameters: unknown[] | undefined) => void;

/**
 * Choose a controlled read or write transaction in the real Packing coexistence fixture.
 */
export type TestPackingCoexistenceMode = 'read' | 'write';

/**
 * Distinguish stored-Session and stateless actor witnesses exercised by public Packing actions.
 */
export type TestPackingPublicActionsKind = 'stored' | 'stateless';

/**
 * Name the observed preflight, rejected-operation and completed-operation milestones in shared routing scenarios.
 */
export type TestSharedEntityRoutingStage = 'preflight' | 'reject-operation' | 'completed-operation';

/**
 * Return the created Drivers list identifier and actual item in explicitly labelled fixture tuple positions.
 */
export type TestDriversListItemResult = [
    listId: string,
    item: DriversItem
];

/**
 * Return the created Packing list identifier and actual item in explicitly labelled fixture tuple positions.
 */
export type TestPackingListItemResult = [
    listId: string,
    item: PackingItem
];

/**
 * Return the created Survey identifier and actual combinations together for a consuming scenario.
 */
export type TestSurveyCombinationsResult = [
    surveyId: string,
    combinations: SurveyCombination[]
];

/**
 * Pair a real public path with independently expected HTTP status and exact-or-contained visible text.
 */
export interface PublicPageCase {
    description: string;
    path: string;
    expectedStatus: number;
    expectedText: string;
    textMatch: 'contains' | 'exact';
}

/**
 * Reference the real limit parser's input/options while stating the independently expected numeric limit.
 */
export interface QueryLimitCase {
    description: string;
    input: Parameters<typeof coerceLimit>[0];
    defaultLimit?: Parameters<typeof coerceLimit>[1];
    maxLimit?: Parameters<typeof coerceLimit>[2];
    expectedLimit: ReturnType<typeof coerceLimit>;
}

/**
 * Observe the nullable process-list SQL text used to identify the fixture's actual lock waiters.
 */
export type EntityArchivalCountPrimaryLockWaitersInfo = {Info: string | null};

/**
 * Retain the settings token read by the E2E header adapter; the executable keyword still supplies actor and CSRF evidence.
 */
export type E2eCoreKeywordsEntitySettingsHeadersForE2ESettingsToken = {settingsToken: string};

/**
 * Pair an attachment-removal API path with the expected persisted nullable/absent filename in the integration matrix.
 */
export type PackingManagementApiRemovalsPathPersisted = {
    path: string;
    persisted: string | null | undefined;
};

/**
 * Pair deliberately varied incoming Packing values with an optional independently expected saved numeric value.
 */
export type PackingManagementApiCasesValueSaved = {
    value: number | string | null;
    saved?: number | null;
};

/**
 * Describe the finite parent model in the disposable UUID ORM compatibility graph.
 * Ordinary reads expose real eager/lazy relationships and separate RelationId projections; the
 * fixture also deliberately exercises TypeORM's loadAllRelationIds projection of those relationships.
 */
export interface TestUuidOrmParent extends TestIdentifierRow {
    label: string;
    children: Promise<TestUuidOrmChild[]>;
    detail?: TestUuidOrmDetail | null;
    tags: TestUuidOrmTag[];
    childIds: string[];
    detailId?: string | null;
    tagIds: string[];
}

/** One nullable many-to-one relationship and its scalar ID in the real disposable ORM fixture. */
export interface TestUuidOrmChild extends TestIdentifierRow {
    parent?: TestUuidOrmParent | null;
    parentId?: string | null;
}

/** One required owning one-to-one relationship and its scalar ID in the real disposable ORM fixture. */
export interface TestUuidOrmDetail extends TestIdentifierRow {
    parent?: TestUuidOrmParent;
    parentId: string;
}

/** The inverse lazy many-to-many relationship and its independent scalar-ID collection. */
export interface TestUuidOrmTag extends TestIdentifierRow {
    parents: Promise<TestUuidOrmParent[]>;
    parentIds: string[];
}
