/**
 * Defines private server adapters for the common resource creation, entry, guest registration and document/versioned route factory.
 * The five actual feature configurations retain their generated API input/result contracts, business admission and original read/commit boundaries.
 * Response and lifecycle hooks preserve preprepared receipts and upload ownership, while renderer seeds carry only admitted request-local form/entry data.
 * Root/address and transport Profile policies remain explicit; public guest labels, ordinary entry, administration and duplication keep distinct admission.
 * Shared wire envelopes remain generated at the authored API owner, and these callback contracts implement no second identity or permission engine.
 */

import type {
    ActivityCreatedContract,
    ActivityViewContract,
    ApiOperationMap,
    DriversCreatedContract,
    DriversListViewContract,
    EntityCreationEntryContract,
    EntityResourceEntryContract,
    EntityCreationResultContract,
    EventCreatedContract,
    EventPickerOptionsContract,
    EventViewContract,
    GuestEntryContract,
    MutationResultContract,
    NormalizedActivityCreateInputContract,
    NormalizedActivityDuplicateContract,
    NormalizedDriversCreateInputContract,
    NormalizedDriversDuplicateContract,
    NormalizedEventCreateInputContract,
    NormalizedEventDuplicateContract,
    NormalizedPackingCreateInputContract,
    NormalizedPackingDuplicateContract,
    NormalizedPermissionCreationContextContract,
    PackingListViewContract,
    SurveyCreateContextContract,
    SurveyCreateInputContract,
    SurveyCreatedContract,
    SurveyDuplicateContract,
    SurveyViewContract,
} from '../shared/ApiSchemas';
import type {EntityType} from '../shared/UtilityTypes';
import type {ApiOperationId, PreparedApiJsonResponse} from '../shared/ApiTypes';
import type {Request, Response} from 'express';

import type {EntityBase, EntityViewAdmission} from './UserTypes';
import type {EntityManager} from 'typeorm';
import type {PermissionResourceReadSession, SessionLike} from './PermissionTypes';
import type {FrontendBootstrap} from '../shared/FrontendTypes';
import type {ApiSessionAdmissionEvidence} from './ApiServerTypes';
import type {ApiActor} from './ApiServerTypes';

/** Read the matched document's own resource view with the original stored Session admission. */
export type GuestFlowDocumentEntryReader = (id: string, view: EntityRouteView, actor: ApiActor,
    admission: ApiSessionAdmissionEvidence, registrationToken?: string) => Promise<GuestFlowResourceEntry>;

/** Read the existing administrator document when this host offers a distinct organizer entry. */
export type GuestFlowOrganizerEntryReader = (id: string, actor: PermissionResourceReadSession) => Promise<GuestFlowResourceEntry>;

/**
 * Select the already decoded multipart data member for the configured resource kind.
 * Generated operation validation precedes this factory cast; each feature's input remains its own authored API contract.
 * The wrapper retains no uploaded bytes, actor or permission decision.
 */
export type GuestFlowParsedInput<Type extends EntityType> = {
    data: GuestFlowSchemas[Type]['input'];
};

/**
 * Bind one declared generated operation to its actual result preparation and HTTP delivery callbacks.
 * The shared factory carries this adapter through the feature's existing commit/receipt stage instead of choosing a schema from result shape.
 * Preparation validates bytes; sending owns delivery only and does not turn a later I/O failure into transaction rollback.
 */
export interface GuestFlowResponse<Result> {
    operation: ApiOperationId;

    /**
     * Validate and prepare result for this adapter's declared operation using the actual Request context.
     * Return the existing immutable JSON delivery value for the feature's selected receipt stage before it is sent.
     * This callback sends no response, performs no business write and cannot supply authorization missing from the operation.
     */
    prepare(request: Request, result: Result): PreparedApiJsonResponse;

    /**
     * Deliver this operation's actual result to the supplied Express response, with an optional existing conditional ETag.
     * The shared transport validates the declared operation/status and owns response formatting and conditional delivery.
     * HTTP failure does not undo a committed feature operation or authorize automatic replay.
     */
    send(request: Request, response: Response, result: Result, etag?: string): void;
}

/**
 * Bind the finite current resource flows to their existing generated context, input, creation, duplication and detail contracts.
 * Packing's neutral creation contracts and the other features' own generated definitions remain distinct at one adapter map.
 * This is a deliberate route-operation binding, not a second application identity catalogue or permission/default implementation.
 */
export interface GuestFlowSchemas {
    packing: {
        context: NormalizedPermissionCreationContextContract;
        input: NormalizedPackingCreateInputContract;
        created: EntityCreationResultContract;
        duplicate: NormalizedPackingDuplicateContract;
        detail: PackingListViewContract;
    };
    drivers: {
        context: NormalizedPermissionCreationContextContract;
        input: NormalizedDriversCreateInputContract;
        created: DriversCreatedContract;
        duplicate: NormalizedDriversDuplicateContract;
        detail: DriversListViewContract;
    };
    survey: {
        context: SurveyCreateContextContract;
        input: SurveyCreateInputContract;
        created: SurveyCreatedContract;
        duplicate: SurveyDuplicateContract;
        detail: SurveyViewContract;
    };
    activity: {
        context: NormalizedPermissionCreationContextContract;
        input: NormalizedActivityCreateInputContract;
        created: ActivityCreatedContract;
        duplicate: NormalizedActivityDuplicateContract;
        detail: ActivityViewContract;
    };
    event: {
        context: NormalizedPermissionCreationContextContract;
        input: NormalizedEventCreateInputContract;
        created: EventCreatedContract;
        duplicate: NormalizedEventDuplicateContract;
        detail: EventViewContract;
    };
}

/**
 * Reuse the shared generated resource-entry envelope for document composition and typed navigation reads.
 * The page outcome and nullable intentionally public guest label remain separate from protected resource detail and command capability.
 * The actual feature flow admits each branch without this declaration granting entry or changing identity.
 */
export type GuestFlowResourceEntry = EntityResourceEntryContract;

/**
 * Reuse the shared creation-entry outcome and optional selected-Event envelope while retaining the feature's concrete Context type.
 * Nonrender entry outcomes carry context:null; rendered forms retain Context, and selectedEvent stays optional/nullable under configured requested-seed semantics.
 * The envelope describes form preparation only, without creating a resource or persisting an Event relationship.
 */
export interface GuestFlowCreateEntry<Context> extends Omit<EntityCreationEntryContract, 'context'> {
    context: Context | null;
}

/**
 * Carry the feature controller's precommit receipt preparation into common creation transport.
 * The callback creates no second transaction and sends no response by itself.
 */
export interface GuestFlowCreationLifecycle<Type extends EntityType> {

    /**
     * Prepare the actual created result through the configured response adapter at the controller's existing boundary.
     * The controller supplies its generated feature result before its selected commit/delivery stage completes.
     * The callback creates no second transaction and sends no response by itself.
     */
    prepare(result: GuestFlowSchemas[Type]['created']): void;

}

/**
 * Configure one existing resource domain's reads, admission, creation/deletion hooks and document/API adapters for the shared HTTP factory.
 * Root/address policies preserve stored versus requested keys, optional held managers, intentional transport Profile prerequisites and actual receipt/image stages.
 * Generated operation bindings select each wire contract; the feature retains business permission, commit order and private projections.
 * Document seed callbacks mutate only the request-local frontend bootstrap, while the shared factory owns routing, decoding and response transport.
 */
export interface GuestFlowConfig<Type extends EntityType, Root extends EntityBase> {
    entityType: Type;
    parameter: string;
    apiPath: string;

    /**
     * Read the supplied resource identity through this feature's existing DBAL owner, returning its actual Root or null.
     * The factory uses this hook for public guest labels and any configured document preload; this lookup alone proves no operation permission.
     * Stored versus requested addressing remains an explicit neighboring policy rather than an identity rewrite inside the callback.
     */
    loadRoot(id: string): Promise<Root | null>;

    /**
     * Run operation with the actual Root or null and the feature's existing optional EntityManager lifetime.
     * Packing, Drivers and Event retain their read snapshot; direct feature readers may supply no manager.
     * The hook preserves that established boundary instead of promising a universal transaction or starting a second permission/read engine.
     */
    withRoot<Result>(id: string, operation: (root: Root | null, manager?: EntityManager) => Promise<Result>): Promise<Result>;

    /**
     * Decide this actual Root's ordinary document-entry branch for actor using the optional feature-supplied manager.
     * Return the existing render/guest/Event-registration-required result before protected detail is seeded.
     * Current finite feature rules remain theirs; this callback does not activate normalized Read or grant administration from entry.
     */
    pageAdmission(root: Root, actor: SessionLike, manager?: EntityManager): Promise<EntityViewAdmission>;

    /**
     * Optionally admit the administration view for this Root and actor on its existing manager.
     * The current Event adapter delegates its actual administration method grant on the held read snapshot.
     * Absence leaves the factory's feature configuration unchanged rather than inventing another general manager permission.
     */
    adminAdmission?(root: Root, actor: SessionLike, manager?: EntityManager): Promise<boolean>;
    detailAddress: 'stored' | 'requested';
    guestAddress: 'stored' | 'requested';

    /** Transport identity prerequisites are separate from each operation's actual permission admission. */
    profiles: {detail: boolean; duplicate: boolean; header: boolean};

    /**
     * Project the prepared ordinary detail through the common permission reader. The route supplies
     * a verified reader and its generated query; the feature owns only its source and projection.
     */
    ordinaryDetail(id: string, session: PermissionResourceReadSession, query: Readonly<Record<string, unknown>>):
        Promise<GuestFlowSchemas[Type]['detail']>;

    /**
     * Return this feature's existing form definitions for an already admitted creation-entry branch.
     * The generated Context remains feature-specific and may be empty where the actual feature has no additional definitions.
     * This read creates no resource and supplies no creation authority on its own.
     */
    formContext?(): GuestFlowSchemas[Type]['context'];

    /**
     * Optionally return initial form context after this feature's actual account/creation admission for actor.
     * The separate versioned create-context route validates transport input before invoking the hook.
     * Its omission means no such configured route, not a fallback context or relaxed creation requirement.
     */
    readCreateContext?(actor: SessionLike): GuestFlowSchemas[Type]['context'];

    /** Bind prebirth reads to the command's original Session evidence when the host uses normalized policies. */
    readPreparedCreateEntry?(admission: ApiSessionAdmissionEvidence, returnTo?: unknown,
        eventId?: unknown): Promise<GuestFlowCreateEntry<GuestFlowSchemas[Type]['context']>>;

    /**
     * Enforce this feature's existing creation prerequisite for the captured actor before multipart upload allocation.
     * Reject through the current controller boundary when the actor is ineligible; successful return carries no copied permission state.
     * Actual input validation and feature persistence still occur later through their own owners.
     */
    requireCreation(actor: SessionLike): void;

    /**
     * Optionally read the feature's real admitted Event discovery result for unknown query input and captured actor.
     * The feature's existing picker owner validates filters, selection, cursor and disclosed labels before transport sends its generated envelope.
     * The hook creates no association or general Event-page authority from a visible choice.
     */
    searchEvents?(query: unknown, actor: SessionLike, admission: ApiSessionAdmissionEvidence): Promise<EventPickerOptionsContract>;

    /**
     * Execute this feature's existing creation operation once with generated input, optional received image and captured actor.
     * Use the supplied lifecycle callbacks only at the controller's established receipt/image boundaries, returning its actual created result.
     * The factory preserves configured ownership/commit ordering and does not infer rollback, delete a created root or replay uncertain work.
     */
    create(input: GuestFlowSchemas[Type]['input'], file: Express.Multer.File | undefined, actor: SessionLike,
        lifecycle: GuestFlowCreationLifecycle<Type>, admission: ApiSessionAdmissionEvidence): Promise<GuestFlowSchemas[Type]['created']>;
    creation: {
        imageOwnership: 'success' | 'controller-entry';
        receipt: 'after-success' | 'controller';
        location: boolean;
    };

    /**
     * Read a controller-authorized duplication draft for id and actor with optional initial Event context.
     * Duplication keeps its independent grant and public form projection rather than borrowing detail or account-only creation admission.
     * Return only the generated copy surface; this read creates no resource, image or relationship.
     */
    duplicate(id: string, actor: ApiActor, eventId: unknown, admission: ApiSessionAdmissionEvidence): Promise<GuestFlowSchemas[Type]['duplicate']>;

    /**
     * Read this resource's actual protected feature projection for id, actor, optional detail/admin intent and query.
     * Return generated data with an optional existing ETag only after the feature's own admission and private-field selection.
     * The factory may deliver a conditional response but cannot treat an ETag or entry label as permission to bypass the read.
     */
    detail(id: string, actor: SessionLike, view?: EntityDetailView, query?: Readonly<Record<string, unknown>>): Promise<{data: GuestFlowSchemas[Type]['detail']; etag?: string}>;

    /**
     * Resolve this resource's admitted internal header path for id and captured actor through its actual controller.
     * The common binary adapter separately applies the configured directory's lexical working-directory guard and readability check, without realpath/symlink proof.
     * The returned string is internal source input, not a public path field or an editing grant.
     */
    header(id: string, actor: SessionLike): Promise<string>;

    /**
     * Execute the existing permanent-delete operation for id and actor with its configured prepared-result callback.
     * Return the actual generated mutation result while preserving the feature's before-command/controller/after-success receipt stage.
     * The callback adds no archive behavior, separate transaction, file compensation or mutation replay.
     */
    remove(id: string, actor: SessionLike, prepare: (result: MutationResultContract) => void): Promise<MutationResultContract>;
    deletion: {profile: boolean; receipt: 'before-command' | 'controller' | 'after-success'};
    operations: {
        createEntry: GuestFlowResponse<GuestFlowCreateEntry<GuestFlowSchemas[Type]['context']>>;
        resourceEntry: GuestFlowResponse<GuestFlowResourceEntry>;
        createContext?: GuestFlowResponse<GuestFlowSchemas[Type]['context']>;
        events?: GuestFlowResponse<EventPickerOptionsContract>;
        create: GuestFlowResponse<GuestFlowSchemas[Type]['created']>;
        duplicate: GuestFlowResponse<GuestFlowSchemas[Type]['duplicate']>;
        detail: GuestFlowResponse<GuestFlowSchemas[Type]['detail']>;
        remove: GuestFlowResponse<MutationResultContract>;
        guest: GuestFlowResponse<GuestEntryContract>;
        registerGuest: 'registerPackingGuest' | 'registerDriversGuest' | 'registerSurveyGuest' | 'registerActivityGuest' | 'registerEventGuest';
        header: 'getPackingHeader' | 'getDriversHeader' | 'getSurveyHeader' | 'getActivityHeader' | 'getEventHeader';
    };
    document: {
        preload: boolean;
        admin: boolean;
        duplicatePageEntry: boolean;

        /**
         * Copy the admitted creation-entry context and optional selected Event into this request-local frontend bootstrap.
         * Each configured feature assigns only its own generated form seed after the shared page outcome permits rendering.
         * This callback persists no relationship, creates no resource and cannot replace creation POST admission.
         */
        seedCreate(state: FrontendBootstrap, result: GuestFlowCreateEntry<GuestFlowSchemas[Type]['context']>): void;

        /**
         * Copy this feature's already authorized generated duplicate draft into the request-local frontend bootstrap.
         * The actual duplication owner has selected its public form fields before the document adapter invokes this seed.
         * No new entity, copied file or stored association is created by assigning the renderer input.
         */
        seedDuplicate(state: FrontendBootstrap, result: GuestFlowSchemas[Type]['duplicate']): void;

        /**
         * Optionally retain the already admitted resource-entry envelope in this request-local frontend bootstrap.
         * The actual Event document uses its entry/guest outcome while other configured flows keep their ordinary guest seed path.
         * This callback carries no protected detail row and performs no read, Session change or permission decision.
         */
        seedResource?(state: FrontendBootstrap, result: GuestFlowResourceEntry): void;

        /**
         * Optionally translate a duplication failure through the feature's existing document-error presentation boundary.
         * The current Packing adapter recognizes its established localized not-found/forbidden outcomes and preserves other errors.
         * Return the throwable to the document factory without changing API status contracts, command results or source authority.
         */
        duplicateError?(error: unknown): unknown;
    };
}

/**
 * Expose the configured resource's common creation, ordinary/admin/guest admission and public guest-label readers to both HTTP surfaces.
 * The factory delegates actual Root lifetime and feature admission to config rather than carrying protected detail in an entry result.
 * These reads create no identity/resource, consume no registration token and activate no normalized permission cutover.
 */
export interface GuestFlow<Type extends EntityType, Root extends EntityBase> {
    config: GuestFlowConfig<Type, Root>;

    /**
     * Prepare account/login creation entry for actor and a validated safe return target, with optional requested Event form context.
     * Return the actual page outcome, feature context only for render and optional selectedEvent only under configured requested-context semantics.
     * No resource, identity or Event relationship is created, and rejected Event choices disclose no protected label.
     */
    readCreateEntry(actor: SessionLike, returnTo?: unknown, eventId?: unknown,
        admission?: ApiSessionAdmissionEvidence): Promise<GuestFlowCreateEntry<GuestFlowSchemas[Type]['context']>>;

    /**
     * Read existence and the requested detail/admin/guest entry branch for id and captured actor under the configured Root lifetime.
     * Preserve public guest handling before feature admission and Event's separate administration grant; regToken is carried opaquely in navigation only.
     * Return no protected detail payload and consume no registration capability or identity operation.
     */
    readResourceEntry(id: string, view: EntityRouteView, actor: SessionLike, regToken?: string): Promise<GuestFlowResourceEntry>;

    /**
     * Read only the existing resource's public id/title for shared guest registration presentation, rejecting a missing Root.
     * Return the loaded Root's stored identity without ordinary detail projection; configured guestAddress applies separately to the resource-entry branch.
     * This label read creates no Guest/Session, sends no mail and consumes no registration token.
     */
    readGuestEntry(id: string): Promise<GuestEntryContract>;
}

/**
 * Select the generated resource-entry intent vocabulary from the actual Event operation query contract.
 * Shared factories use these same detail/admin/guest branches instead of maintaining another copied finite union.
 */
export type EntityRouteView = ApiOperationMap['getEventResourceEntry']['parameters']['query']['view'];

/**
 * Select resource detail or administration intent from the shared entry vocabulary, excluding the separate public guest branch.
 * Feature detail readers retain their own admission and may apply their existing default when no view was supplied.
 */
export type EntityDetailView = Exclude<EntityRouteView, 'guest'>;
