/**
 * Defines private server contracts for legacy resource property projection, locked mutation completion, header transport and common ORM relations.
 * Feature/controller adapters use these boundaries to retain individual field/command grants, private parent omissions, comparison order and existing receipt timing.
 * Generated schemas own public metadata/result vocabularies; server persistence rows and callback managers stay private instead of becoming browser wire definitions.
 * Related list-specific read/item protocols live with the List declaration owner, while DOM control protocols belong to the browser Entity owner.
 * The relation compositions describe existing inheritance/mappings without performing loads, permission decisions or persistence.
 */

import type {BasicEntityMetadataPatchContract, EventMetadataContract, MutationResultContract} from '../shared/ApiSchemas';


/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License").
 * You may obtain a copy at http://www.apache.org/licenses/LICENSE-2.0
 */

import type {EntityType} from '../shared/UtilityTypes';
import type {ArchiveTarget, ArchivePresentation} from './ArchiveTypes';
import type {EntityManager} from 'typeorm';
import type {Request} from 'express';

import type {EntityAdministratorReviewOrder, SessionLike} from './PermissionTypes';

import type {ApiOperationId} from '../shared/ApiTypes';
import type {ApiActor, ApiSessionAdmissionEvidence} from './ApiServerTypes';

import type {BaseEntity} from '../../backend/modules/database/entities/abstract/resources';
import type {BaseEntityItem} from '../../backend/modules/database/entities/abstract/tracking';
import type {DefaultNumericEntityItemAssignment} from '../../backend/modules/database/entities/abstract/resources';
import type {DefaultUuidEntityItemAssignment} from '../../backend/modules/database/entities/abstract/resources';
import type {NumericProfileBase} from '../../backend/modules/database/entities/abstract/profiles';
import type {UuidProfileBase} from '../../backend/modules/database/entities/abstract/profiles';

/**
 * Select the legacy property projector's page-control or independently granted method surface.
 * Page projection retains its Profile requirement; method baselines can expose individually granted fields without broader page access.
 * The scope chooses disclosure rules only and is never a replacement for the current feature permission view.
 */

export type EntityPropertyFieldScope = 'page' | 'method';

/**
 * Reuse the generated Event metadata editable-field vocabulary for the complete shared legacy property surface.
 * Undated roots use their own smaller title/description subset, while dated/Event adapters own the additional admitted fields.
 * Referencing the authored finite vocabulary prevents server field names from drifting away from the shared API definitions.
 */
export type EntityPropertyField = EventMetadataContract['editableFields'][number];

/**
 * Describe the shared legacy root-property projection assembled from current feature grants and the supplied source row.
 * Values and editableFields expose only admitted fields; command, export, header and association controls retain independent actor/method requirements.
 * currentEvent can retain an ID without private labels/dates or navigation: omission here remains distinct from versioned Settings' nullable mapping.
 * URLs and render flags describe this projection, not evidence a later command may accept as authorization.
 */
export interface EntityPropertyPresentation {
    entityType: EntityType;
    id: string;
    updateUrl: string;
    eventUrl?: string;
    exportUrl?: string;
    exportLabel?: string;
    values: Partial<Record<EntityPropertyField, string | number | boolean | null>>;
    editableFields: EntityPropertyField[];
    canEditProperties: boolean;
    canLinkEvent: boolean;
    canEditHeader: boolean;
    canDuplicate: boolean;
    duplicateRequiresAccount?: true;
    canDelete: boolean;
    canManagePermissions: boolean;

    /** Identity is needed for optimistic concurrency; labels require parent disclosure authority. */
    currentEvent: {id: string; title?: string; startDate?: string; endDate?: string; url?: string} | null;
}

/**
 * Reuse the generated sparse title/description metadata input for shared undated-root projection and normalization.
 * An omitted key carries no proposed change; description:null explicitly clears it after the owning normalizer accepts the input.
 * The feature still owns current field admission and persistence rather than this structural type granting permission.
 */
export type BasicEntityPropertyValues = BasicEntityMetadataPatchContract;

/**
 * Select the existing title/description property names from their single generated sparse-value owner.
 * Shared Packing/Drivers metadata projection and write admission use the same keys in their fixed feature order.
 * A key's structural presence does not satisfy its actual legacy field grant or a comparison precondition.
 */
export type BasicEntityPropertyField = keyof BasicEntityPropertyValues;

/**
 * Name the same generated sparse basic-property input at the existing shared normalization/write boundary.
 * This alias preserves omission, explicit clearing and required scalar kinds without creating a second request shape.
 * Controllers retain native Joi diagnostics or versioned generated admission before the common metadata owner persists it.
 */
export type BasicEntityPropertyPatch = BasicEntityPropertyValues;

/**
 * Report the changed flag and actual resulting lifecycle row from a locked root/association operation.
 * The readonly properties prevent reassignment through this interface; they do not deep-freeze the underlying root facts.
 * Feature completion uses the result on the held manager before commit, keeping response evidence tied to the write rather than a later page read.
 */
export interface EntityMutationOutcome {
    readonly root: ArchiveTarget;
    readonly changed: boolean;
}

/**
 * Inject a feature-owned result preparation step into the existing locked root/association mutation.
 * The callback receives the same manager and resulting outcome, and may return synchronously or asynchronously before that transaction commits.
 * Failure therefore remains inside the existing rollback boundary; even an intentional undefined Result is a valid prepared value.
 */
export interface EntityMutationCompletion<Result> {

    /**
     * Prepare Result from the supplied held manager and actual resulting root/changed outcome.
     * The feature may validate/serialize its intended reply while the existing mutation can still roll back; return that exact value or reject.
     * Do not reopen a postcommit read or infer successful response delivery from this preparation callback.
     */
    prepare(manager: EntityManager, outcome: EntityMutationOutcome): Result | Promise<Result>;
}

/**
 * Retain the direct reassociation adapter's postcommit archival appearance, changed flag and optional navigation choice.
 * archive may be absent from the later presentation lookup, while redirectUrl is supplied when the resulting root is no longer view-admitted.
 * Versioned callers may instead inject precommit completion; this direct result is deliberately not the generated changed/canView wire DTO.
 */
export interface EntityEventChangeResult {
    archive: ArchivePresentation | undefined;
    redirectUrl: string | undefined;
    changed: boolean;
}

/**
 * Choose a feature's comparison identity and optional existing token-preparation path for audience defaults.
 * comparisonId can retain loaded physical identity separately from query/write references; the shared token owner normalizes typed UUID components.
 * An injected prepareToken preserves Event's existing subsequent Settings/token read rather than introducing another policy or transaction owner.
 */
export interface EntityDefaultReviewOptions {
    comparisonId?: string;

    /**
     * Prepare the feature-selected current comparison token after the existing audience-default read.
     * The callback closes over its actual resource/session/optional manager and preserves its established Settings-read order.
     * Return the token or propagate failure without introducing a replacement transaction or granting permission from the token.
     */
    prepareToken?: () => Promise<string>;
}

/**
 * Preserve a feature's selected comparison identity and existing Profile-versus-review diagnostic order.
 * The canonical private review-order owner keeps ordinary Profile-first behavior distinct from Activity's explicit review-first path.
 * These options alter neither actual actor/method authority nor absent-versus-zero grant semantics and open no transaction.
 */
export interface EntityAdministratorReviewOptions {
    comparisonId?: string;
    reviewOrder?: EntityAdministratorReviewOrder;
}

/**
 * Select existing generated API operation IDs whose authored names identify header uploads.
 * Common route configuration uses the exact operation for request decoding, response validation and declared metadata.
 * The name selection creates no endpoint and supplies no image, Profile or feature-command admission.
 */

export type EntityHeaderUploadOperation = Extract<ApiOperationId, `upload${string}Header`>;

/**
 * Select existing generated API operation IDs whose authored names identify header deletion.
 * The shared binary-update router validates that chosen deletion operation before invoking the existing feature command.
 * Unlike upload, removal has no new byte-receiving preflight or file input; feature authority and receipt timing remain independent.
 */
export type EntityHeaderDeleteOperation = Extract<ApiOperationId, `delete${string}Header`>;

/**
 * Reuse the authored changed-result wire shape returned or prepared by existing header mutations.
 * Some features prepare it inside their controller, others validate the real result after writing, and Activity prepares its invariant before writing.
 * The structural alias cannot strengthen those distinct completion/rollback contracts or imply successful response delivery.
 */
export type EntityHeaderMutationResult = MutationResultContract;

/**
 * Carry the matched resource ID, captured transport actor, optional new upload and If-Match value into a feature's header operation.
 * Deletion supplies file:undefined; upload supplies this request's Multer file rather than the old stored header path.
 * The feature rechecks its actual command and comparison rules, while HTTP retains ownership of an uncommitted request upload.
 */
export interface EntityHeaderCommandInput {
    id: string;
    actor: SessionLike;
    file: Express.Multer.File | undefined;
    ifMatch: string | undefined;
    originalSession?: ApiSessionAdmissionEvidence;
}

/**
 * Select the existing feature-specific header execution and receipt-preparation timing with a finite discriminator.
 * after-write preserves Packing/Event's real result validation after the operation; controller lets Drivers/Survey choose their preparation point.
 * before-write preserves Activity's invariant acknowledgement prepared before its unchanged operation, without adding a transaction.
 * All branches receive the same captured input; file ownership transfers on command completion before delivery, not from a fabricated saved result.
 */
export type EntityHeaderCommand = {
    receipt: 'after-write';

    /**
     * Execute the existing after-write feature command with captured id, actor, optional upload and comparison input.
     * Return its actual changed-result or reject; the common router marks upload transfer after completion, then validates/delivers that real result.
     * This branch intentionally preserves validation after writing and cannot promise rollback on a later serialization or delivery failure.
     */
    execute(input: EntityHeaderCommandInput): Promise<EntityHeaderMutationResult>;
} | {
    receipt: 'controller';

    /**
     * Execute the existing controller-owned header command with captured input and the provided result preparation callback.
     * The feature selects its actual preparation point: Drivers under its transaction, Survey before its existing image swap.
     * Resolve after its operation completes or reject through that owner; prepare supplies response evidence, not an extra write or authority grant.
     */
    execute(input: EntityHeaderCommandInput, prepare: (result: EntityHeaderMutationResult) => void): Promise<unknown>;
} | {
    receipt: 'before-write';

    /**
     * Execute Activity's existing header command after the common router has prepared its invariant changed acknowledgement.
     * Use the captured id/actor/upload/comparison values and return completion without manufacturing a result DTO or new transaction.
     * The feature retains current command and image-swap failures; preparing the invariant alone is not persistence or delivery success.
     */
    execute(input: EntityHeaderCommandInput): Promise<void>;
};

/**
 * Bind one existing feature's matched route parameter and generated upload/delete operations to the shared header router.
 * requireProfile selects the transport's existing actor prerequisite, while admitUpload rejects forbidden uploads before bytes reach disk.
 * command retains actual feature authority, comparisons, persistence/image-swap and receipt timing; the common route creates no new business operation.
 */
export interface EntityHeaderUpdateConfig {
    parameter: 'listId' | 'eventId' | 'surveyId' | 'planId';
    uploadOperation: EntityHeaderUploadOperation;
    deleteOperation: EntityHeaderDeleteOperation;
    requireProfile: boolean;
    captureOriginalSession?: true;

    /**
     * Check the feature's existing upload prerequisite for the matched id and captured actor before receiving bytes.
     * The actual adapter supplies its independently authorized header baseline or Survey-specific write preflight and may reject normally.
     * The later command retains current authority and comparison checks; this preflight neither grants image Read nor performs the mutation.
     */
    admitUpload(id: string, actor: SessionLike, originalSession?: ApiSessionAdmissionEvidence): Promise<unknown>;
    command: EntityHeaderCommand;
}

/**
 * Read an internally stored header path for the matched resource id and captured current Session-like actor.
 * The injected live feature or prepared normalized reader owns resource Read admission and its actual missing/denied outcome.
 * Binary middleware later applies its lexical storage guard and delivery checks; this callback returns no public DTO and proves no physical file containment.
 */
export type EntityHeaderPathReader = (id: string, actor: ApiActor) => Promise<string>;

/** Admit a request-specific actor or original Session before returning an internal header path for the shared transport. */
export type EntityHeaderRequestPathReader = (id: string, request: Request) => Promise<string>;

/**
 * Mark transfer of this request upload after the selected feature command has completed successfully.
 * The HTTP adapter uses this no-argument notification before response delivery so a later serialization/stream failure does not discard retained new bytes.
 * It is an ownership marker, not a transaction commit operation, old-file cleanup engine or independent persistence verdict.
 */
export type EntityHeaderCommitCallback = () => void;

/**
 * Expose the item collection expected by shared resource-root ORM inheritance.
 * Concrete Activity/list roots supply decorated relations and actual item identity branches; BaseEntityItem carries common title/tracking facts.
 * This relation signature neither loads the collection nor implies item visibility, membership or mutation authority.
 */

export interface ChildItemRelation {
    items: BaseEntityItem[];
}

/**
 * Expose the Profile-attributed assignment collection expected by shared root/item ORM inheritance.
 * The retained assignment spelling names the existing contract; actual numeric or UUID assignment rows provide their concrete relationships.
 * Collection presence supplies no assignee disclosure, assignment-command grant or automatic database load.
 */
export interface ChildAssigmentRelation {
    assignments: EntityItemAssignment[];
}

/**
 * Compose the existing child-item and child-assignment collections required by DefaultEntity roots.
 * Activity and list subclasses provide concrete ORM mappings while the common base supplies only compatible relation names.
 * This empty composition intentionally inherits both canonical contracts rather than copying their collection fields.
 */
export interface DefaultRelationEntity extends ChildItemRelation, ChildAssigmentRelation {
}

/**
 * Require a dependent row's physical resource FK and its concrete resource-root relation.
 * Activity requirements, roles, text and shared item/assignment bases implement these names with their own decorated columns and cascades.
 * The relation describes persistence structure only; it does not resolve a request root, prove containment or authorize parent access.
 */
export interface ParentEntityRelation {
    entityId: string;
    entity: BaseEntity;
}

/**
 * Require the physical item FK and common item relation for one dependent ORM row.
 * ItemId preserves the concrete UUID or numeric schema branch, with UUID string as the default used by slot-role offers.
 * Concrete entities retain their actual relationship decorators/cascades; this signature adds no lookup, assignment or source admission.
 */
export interface ParentItemRelation<ItemId extends string | number = string> {
    itemId: ItemId;
    item: BaseEntityItem;
}

/**
 * Compose a resource parent and assignment children for the shared numeric/UUID Profile-owned item bases.
 * Concrete feature items retain their actual root and assignment mappings rather than a second implementation being copied here.
 * The composition supplies common relation names, not eager loading, field visibility or command authority.
 */
export interface DefaultItemRelationEntity extends ParentEntityRelation, ChildAssigmentRelation {
}

/**
 * Compose the resource and item references of a Profile-attributed assignment row.
 * ItemId flows through the existing numeric or UUID item branch while each concrete entity supplies decorated parent/item relations.
 * This contract preserves physical storage compatibility and performs no membership, capacity or permission decision.
 */
export interface DefaultItemAssignmentRelationEntity<ItemId extends string | number = string>
    extends ParentEntityRelation, ParentItemRelation<ItemId> {
}

/**
 * Select the existing numeric or UUID Profile-attributed entity branches accepted by generic assignment collections.
 * Their shared attribution and tracking are structural inputs; concrete assignments add feature-specific root/item relationships.
 * The union creates no new persistence base or public assignee shape and cannot choose a database identity branch at runtime.
 */
export type EntityItemAssignment = NumericProfileBase | UuidProfileBase;

/**
 * Name the existing root/item assignment bases across numeric and UUID record identities.
 * The retained broad item-key parameter covers both existing UUID list/Activity items and numeric Survey combinations.
 * Concrete entities retain their stricter schema branches; this alias supplies no extra command, mapping or migration implementation.
 */
export type DefaultEntityItemAssignment = DefaultNumericEntityItemAssignment<string | number> | DefaultUuidEntityItemAssignment<string | number>;
