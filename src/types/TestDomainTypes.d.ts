import type {coerceLimit} from '../backend/modules/lib/util';
import type {createAdvancedActivityForE2E} from '../../tests/keywords/frontendActivityAdvancedE2EKeywords';
import type {components} from './api/v1';
import type {EntityBase, Entity} from './UserTypes';
import type {buildDateTotals} from '../backend/modules/lib/util';
import type {Event} from '../backend/modules/database/entities/event/Event';
import type {Survey} from '../backend/modules/database/entities/surveys/Survey';
import type {SurveyCombination} from '../backend/modules/database/entities/surveys/SurveyCombination';
import type {ActivityPlan} from '../backend/modules/database/entities/activity/ActivityPlan';
import type {DriversList} from '../backend/modules/database/entities/drivers/DriversList';
import type {PackingList} from '../backend/modules/database/entities/packing/PackingList';
import type {ActivitySlot} from '../backend/modules/database/entities/activity/ActivitySlot';
import type {EntityTarget, ObjectLiteral} from 'typeorm';
import type {ApiActor} from './ApiTypes';
import type {DriversItem} from '../backend/modules/database/entities/drivers/DriversItem';
import type {PackingItem} from '../backend/modules/database/entities/packing/PackingItem';

/** Test-only domain fixtures and expected results; production declarations stay at their domain owners. */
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

export type ActivityCalendarFixture = Awaited<ReturnType<typeof createAdvancedActivityForE2E>>;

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

export type DriversTestView = components['schemas']['DriversListView'];

export interface DashboardEntityInput {
    surveys?: EntityBase[];
    activityPlans?: EntityBase[];
    packingLists?: EntityBase[];
    driversLists?: EntityBase[];
    events?: EntityBase[];
}

export interface DashboardEntityCase {
    description: string;
    dashboardEntities: DashboardEntityInput;
    expectedEntities: Entity[];
}

export type DateTotalsFactoryRegistrationDateRange = Parameters<typeof buildDateTotals>[2][number];

export interface DateTotalsCase {
    description: string;
    eventStart: string;
    eventEnd: string;
    registrations: DateTotalsFactoryRegistrationDateRange[];
    expectedTotals: ReturnType<typeof buildDateTotals>;
}

export interface E2ECreateCase<TForm extends E2ECreateForm> {
    title: string;
    createPath: string;
    expectedViewText: string;
    expectedDetailTexts: string[];
    form: TForm;
}

export interface E2EEventForm extends Pick<Event, 'title' | 'description' | 'startDate' | 'endDate' | 'location'> {
    maxParticipants: string;
    bindingDeadline: string;
    deadlineTz: string;
    requireDietaryInfo: 'on';
    allowDietComment: 'on';
}

export interface E2ESurveyForm extends Pick<Survey, 'title' | 'description'> {
    'combinations[0][weekday]': SurveyCombination['weekday'];
    'combinations[0][week]': SurveyCombination['nthWeek'];
}

export interface E2EActivityPlanForm extends Pick<ActivityPlan, 'title' | 'description' | 'startDate' | 'endDate'> {
    slots: string;
}

export interface E2EDriversListForm extends Pick<DriversList, 'title' | 'description'> {
}

export interface E2EPackingListForm extends Pick<PackingList, 'title' | 'description'> {
    items: string;
}

export type E2ECreateForm = E2EEventForm | E2ESurveyForm | E2EActivityPlanForm | E2EDriversListForm | E2EPackingListForm;

export interface ItemCase<TItem> {
    description: string;
    rows: Partial<TItem>[];
    expected: Partial<TItem>[];
}

export interface SurveyCase {
    description: string;
    combinations: Partial<SurveyCombination>[];
    expected: Partial<SurveyCombination>[];
}

export interface ActivityCase {
    description: string;
    slots: Partial<ActivitySlot>[];
    startDate: Date;
    endDate: Date;
    expectedDates: string[];
}

export interface CreatedResource {
    title: string;
    path: string;
    id: string;
}

export type PackingManagementUiRefresh = {
    refresh(): Promise<void>;
};

export type PackingManagementUiWritesTokenBody = {
    token: string | null;
    body: unknown;
};

export type PackingManagementUiWritesPatchToken = {
    patch: components['schemas']['PermissionDefaultsPatch'];
    token: string | null;
};

export type PackingManagementUiWritesBodyToken = {
    body: unknown;
    token: string | null;
};

export type PackingManagementUiUploadsNameToken = {
    name: string;
    token: string | null;
};

export type PackingManagementUiSavedTokenName = {
    token: string | null;
    name: string;
};

export type PackingManagementUiSubmittedDataImage = {
    data: components['schemas']['PackingCreateInput'];
    image: string;
    bytes: string;
};

export type FreeTextLimitsItemsEntityItem = {
    entity: EntityTarget<ObjectLiteral>;
    item: {
        id: string | number;
        description?: string | null;
    };
};

export type PackingPublicActionsNormalizedDescription = {
    description: null;
};

export type TestResourceReferenceRow = {
    resourceType: string;
    resourceId: string;
};

export type SharedEntityRoutingSavedNameMime = {
    name: string;
    mime: string;
};

export type SharedEntityRoutingObservedIdActor = {
    id: string;
    actor: ApiActor;
    query: string;
};

export type SharedEntityRoutingCallsActorBody = {
    actor: ApiActor;
    body: components['schemas']['ActivityAssignmentInput'];
};

export type E2eCoreKeywordsUpdateEntityEventForE2EDataEventIdExpectedEventId = {
    eventId: string | null;
    expectedEventId: string | null;
};

export type AdvancedActivityFixtureOptions = {
    assigned?: boolean;
    secondAssigned?: boolean;
    recommendation?: boolean;
    period?: Pick<components['schemas']['ActivityCreateInput'], 'startDate' | 'endDate'>;
};

export type ActivitySwapFixtureSelection = {
    sourceSlotId: string;
    targetSlotId: string;
    profileId: string;
    counterpartId: string;
};

export type DriversAdministratorFixtureTarget = {
    username: string;
    profileId: string;
};

export type SurveyStickyParticipantExpectation = {
    name: string;
    coveredBy: string;
};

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

export type TestPackingManagementUiCode = 'VALIDATION_FAILED' | 'PRECONDITION_FAILED' | 'FORBIDDEN' | 'NOT_FOUND';

export type TestPackingManagementUiOutcome = 'success' | 'denied' | 'cooldown' | 'held';

export type TestPackingCoexistenceOnQuery = (query: string, parameters: unknown[] | undefined) => void;

export type TestPackingCoexistenceMode = 'read' | 'write';

export type TestPackingPublicActionsKind = 'stored' | 'stateless';

export type TestSharedEntityRoutingStage = 'preflight' | 'reject-operation' | 'completed-operation';

export type TestDriversListItemResult = [
    listId: string,
    item: DriversItem
];

export type TestPackingListItemResult = [
    listId: string,
    item: PackingItem
];

export type TestSurveyCombinationsResult = [
    surveyId: string,
    combinations: SurveyCombination[]
];

export type TestActivityLinkedRecommendationsMode = 'FREE' | 'REQUIRED';


export interface PublicPageCase {
    description: string;
    path: string;
    expectedStatus: number;
    expectedText: string;
    textMatch: 'contains' | 'exact';
}


export interface QueryLimitCase {
    description: string;
    input: Parameters<typeof coerceLimit>[0];
    defaultLimit?: Parameters<typeof coerceLimit>[1];
    maxLimit?: Parameters<typeof coerceLimit>[2];
    expectedLimit: ReturnType<typeof coerceLimit>;
}


export type EntityArchivalCountPrimaryLockWaitersInfo = {Info: string | null};


export type E2eCoreKeywordsEntitySettingsHeadersForE2ESettingsToken = {settingsToken: string};
