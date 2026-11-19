/**
 * Defines private server actor capture and finite assignment/admin/property/lifecycle/search route adapter contracts.
 * The shared factories admit current transport evidence and generated inputs, then invoke existing feature hooks without owning their business or transaction logic.
 * Generated operation maps supply all request/results; finite configuration matrices preserve unsupported feature routes and distinct receipt-preparation timings.
 * Request actors remain private hydrated identity evidence, while response wrappers carry only the selected public projection and optional ETag.
 * These contracts add no endpoint activation, permission evaluator, Session write, replay or replacement persistence owner.
 */

import type {ApiOperationMap} from '../shared/ApiSchemas';
import type {SessionLike} from './PermissionTypes';
import type {FrontendSessionIdentityEvidence} from './IdentityTypes';

import type {Request} from 'express';
import type {EntityType} from '../shared/UtilityTypes';
import type {ApiBodyNormalizer, ApiSuccessStatus, ApiResponseBody} from '../shared/ApiTypes';


/**
 * Carry the request's actual captured server identity plus current frontend-context generation.
 * The shared API actor reader rechecks stored generation and resolves account/guest/Profile control once, caching this plain actor on the request.
 * context:null preserves anonymous admission; this private Session-like shape is not a browser DTO or an independently frozen permission grant.
 */
export interface ApiActor extends SessionLike {
    context: string | null;
}

/** Immutable request-generation evidence captured before waiting; recognition includes non-identity Session state. */
export interface ApiSessionAdmissionEvidence {
    readonly sessionId: string;
    readonly identity: FrontendSessionIdentityEvidence;
    readonly recognized: boolean;
    readonly cookiePresent: boolean;
}


/**
 * Select only the existing Packing/Drivers self-membership and Activity combined assignment operations handled by the common transport factory.
 * This deliberately finite adapter list excludes organizer role management and retired role-specific URLs.
 * Each selected ID still obtains its exact request/result from the generated operation map and its command behavior from the actual feature hook.
 */
export type AssignmentOperation = 'assignPackingItem' | 'unassignPackingItem'
    | 'assignDriversItem' | 'unassignDriversItem' | 'setActivityAssignment';

/**
 * Select operation's authored successful JSON result from the generated API map.
 * The common assignment transport validates or prepares this exact shape at the feature's existing completion point.
 * The alias copies no list count, Activity acknowledgement or wire fields and does not establish that persistence or delivery succeeded.
 */
export type AssignmentResult<Operation extends AssignmentOperation> =
    ApiOperationMap[Operation]['responses'][200]['content']['application/json'];

/**
 * Select the actual JSON request body of one supported assignment operation, or undefined when it declares none.
 * Generated request admission precedes forwarding this value to the feature; desired list membership still comes from the distinct routed operation.
 * The conditional projection preserves body-free deletion without manufacturing an empty object or reimplementing accepted fields.
 */
export type AssignmentBody<Operation extends AssignmentOperation> = ApiOperationMap[Operation] extends {
    requestBody: {content: {'application/json': infer Body}};
} ? Body : undefined;

/**
 * Forward matched resource/item IDs, the actual captured actor and operation-specific generated body to one self-membership hook.
 * The common factory stringifies configured route parameters after transport validation and never selects the acting Profile from submitted input.
 * Controllers retain item/root containment, current command grants, capacity, role checks and the existing transaction.
 */
export interface AssignmentInput<Operation extends AssignmentOperation> {
    entityId: string;
    itemId: string;
    actor: ApiActor;
    body: AssignmentBody<Operation>;
}

/**
 * Bind one generated self-membership operation to its existing feature hook and response-preparation timing.
 * result preserves Packing's real result before transport validation; transaction lets Drivers prepare inside its existing write scope.
 * invariant prepares Activity's fixed acknowledgement before invoking the original combined assignment operation.
 * The factory creates no new lookup, authorization, Session write, transaction or replay through this configuration.
 */
export type AssignmentCommand<Operation extends AssignmentOperation> = {
    operation: Operation;
} & ({
    delivery: 'result';

    /**
     * Execute the existing result-first self-membership hook with matched IDs, captured actor and generated body.
     * Return its actual generated result or failure; the common factory validates/sends only after this hook completes.
     * This branch preserves Packing's existing post-operation response-validation boundary and promises no rollback on later delivery failure.
     */
    execute: (input: AssignmentInput<Operation>) => Promise<AssignmentResult<Operation>>;
} | {
    delivery: 'transaction';

    /**
     * Execute the existing transactional self-membership hook with input and the supplied generated-result preparation callback.
     * Drivers chooses its actual preparation point under its existing transaction, so preparation failure can still reject that write.
     * Return normal completion/failure without opening a second transaction; the factory later sends only the captured reply bytes.
     */
    execute: (input: AssignmentInput<Operation>, prepare: (data: AssignmentResult<Operation>) => void) => Promise<unknown>;
} | {
    delivery: 'invariant';
    result: AssignmentResult<Operation>;

    /**
     * Execute Activity's original combined assignment hook after its configured invariant result has been prepared.
     * The generated input retains actual join/leave and optional-role intent, while the feature owns current capacity/role failures and persistence order.
     * The unknown completion value is not a new result DTO, and preparing the invariant alone does not confirm a saved assignment.
     */
    execute: (input: AssignmentInput<Operation>) => Promise<unknown>;
});

/**
 * Configure the actual shared assignment URL, resource/item parameter names and optional transport Profile prerequisite.
 * The router uses these names to capture validated IDs; feature hooks still decide resource scope, actor eligibility and actual membership intent.
 * The path strings register existing endpoints rather than choosing a controller from submitted input or resurrecting retired URLs.
 */
export interface AssignmentRouteParameters {
    path: string;
    entityParameter: string;
    itemParameter: string;
    requireProfile: boolean;
}

/**
 * Pair the existing list PUT assignment and DELETE unassignment hooks on one configured URL.
 * Assign and Unassign retain their distinct generated request/result identities while sharing parameter names and transport actor admission.
 * The concrete Packing/Drivers hooks retain their original count, capacity, idempotence and completion behavior.
 */
export interface AssignmentRoutePair<Assign extends ListAssignOperation,
    Unassign extends ListUnassignOperation> extends AssignmentRouteParameters {
    assign: AssignmentCommand<Assign>;
    unassign: AssignmentCommand<Unassign>;
}

/**
 * Configure Activity's existing combined self-membership/optional-role operation on its single route.
 * The generated body expresses the admitted join/leave and optional named-role intent; the feature retains all current role/capacity checks.
 * This interface does not add organizer role management or separate take-role/leave-role endpoints.
 */
export interface AssignmentRoleRoute extends AssignmentRouteParameters {
    command: AssignmentCommand<'setActivityAssignment'>;
}

/**
 * Narrow the assignment factory's finite operation vocabulary to actual Packing/Drivers assignment commands.
 * The list route pair uses this side for its existing PUT desired-membership operation and exact generated result.
 * The type creates no additional command, method grant or automatic selection of an acting Profile.
 */
export type ListAssignOperation = Extract<AssignmentOperation, 'assignPackingItem' | 'assignDriversItem'>;

/**
 * Narrow the existing assignment operation vocabulary to actual Packing/Drivers unassignment commands.
 * The list route pair binds this side to DELETE on the same configured item URL, preserving body-free generated input where authored.
 * The controller still owns membership scoping, historical duplicate removal and its original result/preparation boundary.
 */
export type ListUnassignOperation = Extract<AssignmentOperation, 'unassignPackingItem' | 'unassignDriversItem'>;


/**
 * Bind each supported resource family to its existing administrator, property, association, lifecycle and Profile-search operation IDs.
 * The deliberate finite adapter matrix keeps Survey's unsupported administration/association/search and Event's separate metadata workflow as never.
 * Bodies and replies still derive from the generated API map; the matrix maps domain hooks without duplicating schemas or creating endpoint/business implementations.
 */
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

/**
 * Select the existing non-never operation identities carried by the finite resource-to-adapter map.
 * Common handler generics use this set for generated admission and reply typing while each route configuration retains its concrete family/operation.
 * Selecting an identity performs no dispatch, grant evaluation, request parsing or runtime lookup.
 */
export type AdminApiOperation = AdminApiOperations[EntityType][keyof AdminApiOperations[EntityType]];

/**
 * Select the chosen operation's authored successful 200 response body through the shared API response helper.
 * The common read/command handler validates this exact projection or prepares its immutable bytes at the existing feature-selected point.
 * No private ORM row, arbitrary error data or separately copied wire result is introduced by this alias.
 */
export type AdminApiResult<Operation extends AdminApiOperation> = ApiResponseBody<Operation, Extract<ApiSuccessStatus<Operation>, 200>>;

/**
 * Select the chosen operation's authored request-media payload, preserving undefined for body-free commands.
 * The common transport admits the actual media and generated schema before passing that value to the feature hook.
 * The projection copies no property/default/administrator shape and supplies no current actor or command authority.
 */
export type AdminApiBody<Operation extends AdminApiOperation> = ApiOperationMap[Operation] extends {requestBody: {content: infer Content}}
    ? Content[keyof Content] : undefined;

/**
 * Carry one shared handler's stringified resource/selected-Profile parameters, captured actor, admitted body/query and optional If-Match.
 * Only operations which declare a selected Profile use profileId; the universal adapter also stringifies an absent unused parameter instead of inventing a Profile lookup.
 * The chosen feature hook retains actual scope, method admission and comparison semantics without receiving Express response ownership.
 */
export interface AdminApiInput<Operation extends AdminApiOperation> {
    id: string;
    profileId: string;
    actor: SessionLike;
    body: AdminApiBody<Operation>;
    query: Request['query'];
    ifMatch?: string;
    originalSession?: ApiSessionAdmissionEvidence;
}

/**
 * Pair an actual selected wire projection with the optional ETag produced by that same read or command.
 * The shared response owner applies the supplied conditional-read evidence only after the feature has admitted/projected its data.
 * The wrapper adds no source read, permission, command comparison or proof that HTTP delivery completed.
 */
export interface AdminApiRepresentation<Result> {
    data: Result;
    etag?: string;
}

/**
 * Configure an existing operation read with its transport Profile prerequisite and actual feature projection callback.
 * The shared handler admits current context, validates the declared request, invokes read once and validates/delivers its data plus optional ETag.
 * The controller remains responsible for resource/method authority, source lifetime and private-field selection.
 */
export interface AdminApiRead<Operation extends AdminApiOperation> {
    operation: Operation;
    requireProfile: boolean;

    /**
     * Read and project the chosen operation from its admitted universal input through the actual feature owner.
     * Return that operation's generated data and optional current ETag after current resource/method admission on its existing source lifetime.
     * Propagate its real failure without sending HTTP, broadening fields or opening a replacement common transaction.
     */
    read(input: AdminApiInput<Operation>): Promise<AdminApiRepresentation<AdminApiResult<Operation>>>;
}

/**
 * Configure one existing administrator/property/association/lifecycle command and its feature-specific response timing.
 * Optional normalization keeps its established place after media admission and before generated body validation.
 * result validates a real completed result; controller lets the feature prepare a reply at its original write boundary and optionally return an ETag.
 * invariant validates fixed reply bytes before the original operation. The common factory opens no transaction and cannot strengthen those different rollback/delivery contracts.
 */
export type AdminApiCommand<Operation extends AdminApiOperation> = {
    operation: Operation;
    requireProfile: boolean;
    captureOriginalSession?: true;

    /**
     * Normalize the actual decoded request body at this operation's established transport position.
     * The shared request validator invokes this only after media admission, then applies the generated closed-shape validator to its result.
     * Preserve the feature's omission/trim/clear semantics; this callback performs no persistence, actor selection or permission grant.
     */
    normalize?: ApiBodyNormalizer;
} & ({
    delivery: 'result';

    /**
     * Execute the result-first command with the admitted body/query, actual actor, matched IDs and optional comparison token.
     * Return its real generated projection/ETag or reject; the shared factory validates/delivers that completed value afterward.
     * The branch preserves the original operation boundary and supplies no new rollback promise if response validation or sending later fails.
     */
    execute(input: AdminApiInput<Operation>): Promise<AdminApiRepresentation<AdminApiResult<Operation>>>;
} | {
    delivery: 'controller';

    /**
     * Execute the controller-owned command with admitted input and the supplied generated-result preparation callback.
     * The feature chooses its existing lock/write preparation point and can return an ETag for application only after completion.
     * Resolve that optional metadata or reject through the actual operation; the factory captures bytes without adding a transaction, missing-callback error or replay.
     */
    execute(input: AdminApiInput<Operation>, prepare: (result: AdminApiResult<Operation>) => void): Promise<{etag?: string} | void>;
} | {
    delivery: 'invariant';
    result: AdminApiResult<Operation>;

    /**
     * Execute the existing command after the factory has validated/serialized its configured invariant reply.
     * The feature retains its original current authority, operation order, persistence and failures; the callback returns no selected result projection.
     * Only successful completion leads to delivery, and invariant preparation does not itself prove a saved mutation.
     */
    execute(input: AdminApiInput<Operation>): Promise<unknown>;
});

/**
 * Bind a supported non-Survey resource to its existing selected-administrator baseline and add/update/remove commands.
 * The common router registers the established URL family using parameter and exact generated operations from the finite map.
 * Controllers retain Profile eligibility, current permission management, grant comparison, diagnostic order and write/preparation scope.
 */
export interface EntityAdminApiConfiguration<Type extends Exclude<EntityType, 'survey'>> {
    entityType: Type;
    parameter: string;
    baseline: AdminApiRead<AdminApiOperations[Type]['adminBaseline']>;
    add: AdminApiCommand<AdminApiOperations[Type]['addAdmin']>;
    update: AdminApiCommand<AdminApiOperations[Type]['updateAdmin']>;
    remove: AdminApiCommand<AdminApiOperations[Type]['removeAdmin']>;
}

/**
 * Bind an existing resource's archive/restore commands and its optional independently supported automatic-archive command.
 * The common router registers only supplied operations; absence preserves unsupported scheduling instead of manufacturing a feature capability.
 * Shared archive rules and controller/DBAL owners retain current authority, locks, private placement separation and response timing.
 */
export interface EntityArchiveApiConfiguration<Type extends EntityType> {
    entityType: Type;
    parameter: string;
    archive: AdminApiCommand<AdminApiOperations[Type]['archive']>;
    restore: AdminApiCommand<AdminApiOperations[Type]['restore']>;
    automatic?: AdminApiCommand<AdminApiOperations[Type]['automatic']>;
}

/**
 * Bind the shared property router to a non-Event resource's actual metadata read/update and optional Event-association command.
 * Survey omits association, while Event retains its distinct metadata adapter outside this factory.
 * Feature normalization, current field/method grants, parent/root coordination and receipt boundaries remain with the configured operation hooks.
 */
export interface EntityPropertyApiConfiguration<Type extends Exclude<EntityType, 'event'>> {
    entityType: Type;
    parameter: string;
    read: AdminApiRead<AdminApiOperations[Type]['metadata']>;
    update: AdminApiCommand<AdminApiOperations[Type]['updateMetadata']>;
    event?: AdminApiCommand<AdminApiOperations[Type]['event']>;
}

/**
 * Bind one supported non-Survey resource's existing scoped Profile-search read and matched resource parameter.
 * The common router admits current context and generated query before its shared per-IP limiter, then reuses the same captured actor for the feature read.
 * The controller retains resource scope and subject eligibility; this configuration creates no unrestricted account directory or independent search budget.
 */
export interface UserSearchApiConfiguration<Type extends Exclude<EntityType, 'survey'>> {
    entityType: Type;
    parameter: string;
    search: AdminApiRead<AdminApiOperations[Type]['search']>;
}
