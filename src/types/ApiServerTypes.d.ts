import type {SessionLike} from './PermissionTypes';
import type {operations} from './api/v1';
import type {Request} from 'express';
import type {EntityType} from './UtilTypes';
import type {ApiSuccessStatus, ApiResponseBody} from './ApiTypes';

/** Server request actors and shared API route adapters; transport contracts retain their browser-safe owner. */

/** Identity admitted once for a request. It is never replaced midway through a command. */
export interface ApiActor extends SessionLike {
    context: string | null;
}

/** Assignment Flow contracts. */

/** The restored transport factory handles self membership only, never organizer role management. */
export type AssignmentOperation = 'assignPackingItem' | 'unassignPackingItem'
    | 'assignDriversItem' | 'unassignDriversItem' | 'setActivityAssignment';

/** Generated operation contracts remain the single owner of accepted bodies and returned data. */
export type AssignmentResult<Operation extends AssignmentOperation> =
    operations[Operation]['responses'][200]['content']['application/json'];

export type AssignmentBody<Operation extends AssignmentOperation> = operations[Operation] extends {
    requestBody: {content: {'application/json': infer Body}};
} ? Body : undefined;

/** Domain hooks receive admitted values, with no Express response or request lifecycle to duplicate. */
export interface AssignmentInput<Operation extends AssignmentOperation> {
    entityId: string;
    itemId: string;
    actor: ApiActor;
    body: AssignmentBody<Operation>;
}

/** Preserve the selected feature's established preparation boundary rather than strengthening its writes. */
export type AssignmentCommand<Operation extends AssignmentOperation> = {
    operation: Operation;
} & ({
    delivery: 'result';
    execute: (input: AssignmentInput<Operation>) => Promise<AssignmentResult<Operation>>;
} | {
    delivery: 'transaction';
    execute: (input: AssignmentInput<Operation>, prepare: (data: AssignmentResult<Operation>) => void) => Promise<unknown>;
} | {
    delivery: 'invariant';
    result: AssignmentResult<Operation>;
    execute: (input: AssignmentInput<Operation>) => Promise<unknown>;
});

/** Route identifiers and profile admission are transport configuration; controllers retain scoped authorization. */
export interface AssignmentRouteParameters {
    path: string;
    entityParameter: string;
    itemParameter: string;
    requireProfile: boolean;
}

/** List adapters use separate desired-membership methods on the same existing URL. */
export interface AssignmentRoutePair<Assign extends ListAssignOperation,
    Unassign extends ListUnassignOperation> extends AssignmentRouteParameters {
    assign: AssignmentCommand<Assign>;
    unassign: AssignmentCommand<Unassign>;
}

/** Activity's one existing command combines joining/leaving with optional named-role selection. */
export interface AssignmentRoleRoute extends AssignmentRouteParameters {
    command: AssignmentCommand<'setActivityAssignment'>;
}

export type ListAssignOperation = Extract<AssignmentOperation, 'assignPackingItem' | 'assignDriversItem'>;

export type ListUnassignOperation = Extract<AssignmentOperation, 'unassignPackingItem' | 'unassignDriversItem'>;

/** Admin Api contracts. */

/** Existing generated endpoints remain bound to their actual feature contracts. */
export interface AdminApiOperations {
    packing: {
        adminBaseline: 'getPackingAdminBaseline'; addAdmin: 'addPackingAdmin';
        updateAdmin: 'updatePackingAdmin'; removeAdmin: 'deletePackingAdmin';
        metadata: 'getPackingMetadata'; updateMetadata: 'updatePackingMetadata'; event: 'changePackingEvent';
        archive: 'archivePackingList'; restore: 'restorePackingList'; automatic: never; search: 'searchPackingProfiles';
    };
    drivers: {
        adminBaseline: 'getDriversAdminBaseline'; addAdmin: 'addDriversAdmin';
        updateAdmin: 'updateDriversAdmin'; removeAdmin: 'deleteDriversAdmin';
        metadata: 'getDriversMetadata'; updateMetadata: 'updateDriversMetadata'; event: 'changeDriversEvent';
        archive: 'archiveDriversList'; restore: 'restoreDriversList'; automatic: never; search: 'searchDriversProfiles';
    };
    survey: {
        adminBaseline: never; addAdmin: never; updateAdmin: never; removeAdmin: never;
        metadata: 'getSurveyMetadata'; updateMetadata: 'updateSurveyMetadata'; event: never;
        archive: 'archiveSurvey'; restore: 'restoreSurvey'; automatic: never; search: never;
    };
    activity: {
        adminBaseline: 'getActivityAdminBaseline'; addAdmin: 'addActivityAdmin';
        updateAdmin: 'updateActivityAdmin'; removeAdmin: 'deleteActivityAdmin';
        metadata: 'getActivityMetadata'; updateMetadata: 'updateActivityMetadata'; event: 'updateActivityEvent';
        archive: 'archiveActivityPlan'; restore: 'restoreActivityPlan'; automatic: 'setActivityAutomaticArchival'; search: 'searchActivityProfiles';
    };
    event: {
        adminBaseline: 'getEventAdminBaseline'; addAdmin: 'addEventAdmin';
        updateAdmin: 'updateEventAdmin'; removeAdmin: 'deleteEventAdmin';
        metadata: never; updateMetadata: never; event: never;
        archive: 'archiveEvent'; restore: 'restoreEvent'; automatic: 'setEventAutomaticArchival'; search: 'searchEventProfiles';
    };
}

export type AdminApiOperation = AdminApiOperations[EntityType][keyof AdminApiOperations[EntityType]];

export type AdminApiResult<Operation extends AdminApiOperation> = ApiResponseBody<Operation, Extract<ApiSuccessStatus<Operation>, 200>>;

export type AdminApiBody<Operation extends AdminApiOperation> = operations[Operation] extends {requestBody: {content: infer Content}}
    ? Content[keyof Content] : undefined;

/** Only already validated transport values cross into a named business hook. */
export interface AdminApiInput<Operation extends AdminApiOperation> {
    id: string;
    profileId: string;
    actor: SessionLike;
    body: AdminApiBody<Operation>;
    query: Request['query'];
    ifMatch?: string;
}

/** ETags are delivered after the same read/command that produced their wire data. */
export interface AdminApiRepresentation<Result> {
    data: Result;
    etag?: string;
}

export interface AdminApiRead<Operation extends AdminApiOperation> {
    operation: Operation;
    requireProfile: boolean;
    read(input: AdminApiInput<Operation>): Promise<AdminApiRepresentation<AdminApiResult<Operation>>>;
}

/** The original command determines when response bytes can still reject a write. */
export type AdminApiCommand<Operation extends AdminApiOperation> = {
    operation: Operation;
    requireProfile: boolean;
    normalize?: (body: unknown) => unknown;
} & ({
    delivery: 'result';
    execute(input: AdminApiInput<Operation>): Promise<AdminApiRepresentation<AdminApiResult<Operation>>>;
} | {
    delivery: 'controller';
    execute(input: AdminApiInput<Operation>, prepare: (result: AdminApiResult<Operation>) => void): Promise<{etag?: string} | void>;
} | {
    delivery: 'invariant';
    result: AdminApiResult<Operation>;
    execute(input: AdminApiInput<Operation>): Promise<unknown>;
});

/** Four features retain administrator management; Survey deliberately has none. */
export interface EntityAdminApiConfiguration<Type extends Exclude<EntityType, 'survey'>> {
    entityType: Type;
    parameter: string;
    baseline: AdminApiRead<AdminApiOperations[Type]['adminBaseline']>;
    add: AdminApiCommand<AdminApiOperations[Type]['addAdmin']>;
    update: AdminApiCommand<AdminApiOperations[Type]['updateAdmin']>;
    remove: AdminApiCommand<AdminApiOperations[Type]['removeAdmin']>;
}

/** Lifecycle route composition never changes a controller's scheduling support. */
export interface EntityArchiveApiConfiguration<Type extends EntityType> {
    entityType: Type;
    parameter: string;
    archive: AdminApiCommand<AdminApiOperations[Type]['archive']>;
    restore: AdminApiCommand<AdminApiOperations[Type]['restore']>;
    automatic?: AdminApiCommand<AdminApiOperations[Type]['automatic']>;
}

/** The historical property composer excludes Event's distinct metadata workflow. */
export interface EntityPropertyApiConfiguration<Type extends Exclude<EntityType, 'event'>> {
    entityType: Type;
    parameter: string;
    read: AdminApiRead<AdminApiOperations[Type]['metadata']>;
    update: AdminApiCommand<AdminApiOperations[Type]['updateMetadata']>;
    event?: AdminApiCommand<AdminApiOperations[Type]['event']>;
}

/** Discovery keeps feature scope and one shared per-IP budget without a global user list. */
export interface UserSearchApiConfiguration<Type extends Exclude<EntityType, 'survey'>> {
    entityType: Type;
    parameter: string;
    search: AdminApiRead<AdminApiOperations[Type]['search']>;
}
