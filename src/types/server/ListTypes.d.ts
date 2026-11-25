/**
 * Owns private Packing/Drivers view composition, metadata variants, membership snapshots and shared read/item-command protocols.
 * Generated schemas remain the sole public request/response owner; finite row maps retain each family's actual ORM classes and held managers.
 * Content/appearance and independently supplied command controls preserve separate disclosure and authority, with complete counts and ordered assignment handles.
 * Direct, versioned mixed-metadata and description-only commands retain their actual validation, locks, comparison and precommit response boundaries.
 * The shared callbacks inject existing feature policy, projection and persistence behavior without creating another transaction, grant engine or runtime implementation.
 */

import type {
    ApiSchemaMap,
    BasicEntityMetadataPatchContract,
    DriversMetadataContract,
    MutationResultContract,
    PackingItemViewContract,
    PackingListViewContract,
    PackingMetadataContract,
    PackingItemPatchContract,
    DriversItemPatchContract,
    PackingNewItemContract,
    DriversNewItemContract,
} from '../shared/ApiSchemas';
import type {DirectPackingAssignment} from './PackingTypes';
import type {DirectDriversAssignment} from './DriversTypes';
import type {EntityBase} from './UserTypes';
import type {SessionLike, PermissionListContent} from './PermissionTypes';
import type {ApiCommandPreparation} from '../shared/ApiTypes';
import type {ApiSessionAdmissionEvidence} from './ApiServerTypes';
import type {ArchiveTarget} from './ArchiveTypes';
import type {Request} from 'express';

import type {EntityManager} from 'typeorm';
import type {PackingList} from '../../backend/modules/database/entities/packing/PackingList';
import type {DriversList} from '../../backend/modules/database/entities/drivers/DriversList';
import type {PackingItem} from '../../backend/modules/database/entities/packing/PackingItem';
import type {DriversItem} from '../../backend/modules/database/entities/drivers/DriversItem';
import type {PackingAssignment} from '../../backend/modules/database/entities/packing/PackingAssignment';
import type {DriversAssignment} from '../../backend/modules/database/entities/drivers/DriversAssignment';

/**
 * Select the existing Packing and Drivers families supported by shared list workflows.
 * This deliberately finite adapter scope excludes other application root kinds; the row maps below choose each family's actual ORM classes.
 * The discriminator is server coordination input, not an independent public root-identity catalogue or permission grant.
 */
export type ListType = 'packing' | 'drivers';

/** Existing item mutation identities whose list writers prepare a MutationResult before commit. */
export type PreparedListMutationOperation = `update${'Packing' | 'Drivers'}Item`
    | `delete${'Packing' | 'Drivers'}${'Item' | 'Assignment'}` | `reorder${'Packing' | 'Drivers'}Items`;

/** Forward the validated request, original Session and receipt boundary to a guarded list command. */
export type PreparedListMutationExecution = (request: Request, admission: ApiSessionAdmissionEvidence,
    prepare: ApiCommandPreparation<MutationResultContract>) => Promise<MutationResultContract>;

/** A native list deletion returns its prior image only after using the caller's held manager. */
export type PreparedListDeletion = (root: ArchiveTarget, session: SessionLike, manager: EntityManager) => Promise<string | undefined>;

/**
 * Select the actual generated full list-view contract for the supplied finite feature family.
 * Live and prepared normalized readers keep their own admission/source lifetimes but publish through the same authored wire owner.
 * Choosing a schema structurally does not activate a route, disclose every field or imply command controls are present.
 */
export type ListViewFor<Type extends ListType> = ApiSchemaMap[Type extends 'packing' ? 'PackingListView' : 'DriversListView'];

/**
 * Select the generated visible item-row contract belonging to one Packing or Drivers view.
 * Packing quantity/Everyone and Drivers driver/passenger presentation retain their different authored fields.
 * Content readers and action owners compose this canonical row rather than copying its browser/server shape.
 */
export type ListItemViewFor<Type extends ListType> = ApiSchemaMap[Type extends 'packing' ? 'PackingItemView' : 'DriversItemView'];

/**
 * Require the existing optional capability and edit-token fields on an actual generated item view.
 * The live command-presentation owner supplies those controls after its own admission; ordinary content alone cannot invent them.
 * This composition preserves feature-specific row information and does not turn a displayed token into future write authority.
 */
export type ListItemViewWithActions<Type extends ListType> = ListItemViewFor<Type>
    & Required<Pick<ListItemViewFor<Type>, 'capabilities' | 'editToken'>>;

/**
 * Compose a generated list view with required root controls/order token and action-bearing item rows.
 * Replace the items array explicitly so one concrete array signature carries both ordinary information and the independently supplied controls.
 * The actual producer retains row order, disclosure and current legacy command admission rather than these required fields granting permission.
 */
export type ListViewWithActions<Type extends ListType> = Omit<ListViewFor<Type>, 'items'>
    & {items: ListItemViewWithActions<Type>[]}
    & Required<Pick<ListViewFor<Type>, 'capabilities' | 'orderToken'>>;

/**
 * Select same-root header/archive presentation and optional independently admitted parent appearance from the existing wire owner.
 * Packing and Drivers share these exact field kinds; absent parent fields preserve source/privacy omission rather than inferring no relationship.
 * Content readers supply this appearance only from their actual admitted snapshot and perform no parent discovery through this type.
 */
export type ListViewAppearance = Pick<PackingListViewContract, 'headerUrl' | 'headerVersion' | 'archived'>
    & Partial<Pick<PackingListViewContract, 'inheritedArchived' | 'currentEventId' | 'currentEventUrl'>>;

/**
 * Carry independently prepared root capabilities/order evidence and item-ID-keyed action presentation.
 * The actual action owner supplies this context alongside ordinary content, preserving the same manager and command-specific policy.
 * The map does not determine which item information is visible and grants nothing to a later submitted command.
 */
export interface ListViewActions<Type extends ListType> {
    capabilities: NonNullable<ListViewFor<Type>['capabilities']>;
    blockedActions?: PackingListViewContract['blockedActions'];
    orderToken: string;
    items: ReadonlyMap<string, ListItemViewActions<Type>>;
}

/**
 * Carry one visible item's independently supplied capabilities, edit token and aligned assignment handles.
 * assignmentIds follows exact visible passenger/assignee row order, including explicit null handles where no action identity is supplied.
 * The content projector consumes this evidence without deriving removal rights or assignment IDs from names/counts.
 */
export interface ListItemViewActions<Type extends ListType> {
    capabilities: NonNullable<ListItemViewFor<Type>['capabilities']>;
    blockedActions?: PackingItemViewContract['blockedActions'];
    editToken: string;

    /** Handles follow the exact visible passenger/assignee row order; source projection never creates them. */
    assignmentIds: readonly (string | null)[];
}

/**
 * Pair one complete permission-admitted list content projection with its same-snapshot appearance.
 * Prepared normalized readers supply raw admitted content before generated feature presentation; live legacy action projection remains separate.
 * The bundle preserves complete counts and separately gated assignee information without disclosing a private parent through appearance.
 */
export interface ListContentPresentation {
    content: PermissionListContent;
    appearance: ListViewAppearance;
}

/**
 * Retain the actual list rows alongside their permitted content only inside the held read callback.
 * The normalized action projector checks finite item ownership and matches visible assignment handles
 * against these same-snapshot rows. This private bundle is never itself serialized or retained as
 * command authority; later writes must re-admit their actor, resource and current permission sources.
 */
export interface ListPermissionPresentation<Type extends ListType> extends ListContentPresentation {
    root: ListRootRows[Type];
    source: {
        items: readonly ListItemRows[Type][];
        assignments: readonly ListAssignmentRows[Type][];
    };
}

/**
 * Retain the minimal persisted item identity and position required by generic list read/order workflows.
 * Concrete feature rows may carry more data, but method-only order baselines expose only this ID/position evidence.
 * The shape performs no sorting, completeness validation or item-field disclosure on its own.
 */
export type ListReadItem = {
    id: string;
    pos: number;
};

/**
 * Constrain shared root metadata projection to existing basic fields and optional direct/parent archive timestamps.
 * Only the parent archival fact needed by this projector is required; a full Event relation is unnecessary for this boundary.
 * The feature supplies actual relationship/snapshot evidence and separately handles private parent labels, navigation and management authority.
 */
export type ListRoot = EntityBase & {archivedAt?: Date | null; event?: {archivedAt?: Date | null} | null};

/**
 * Map each supported list family to its single generated root-metadata output contract.
 * Packing and Drivers share basic title/description projection but keep their authored feature-specific response shapes.
 * The map selects a type only; the metadata owner still applies current field admission and comparison context.
 */
export interface ListMetadataViews {
    packing: PackingMetadataContract;
    drivers: DriversMetadataContract;
}

/** Bounded normalized editor values and existing field comparison, without parent or archive disclosure. */
export interface PermissionListMetadataBaseline {
    readonly values: BasicEntityMetadataPatchContract;
    readonly editToken: string;
    readonly view: ListMetadataViews[ListType];
}

/**
 * Select the native/direct metadata path with its optional captured expected Event relationship.
 * Omitting expectedEventId retains the old no-comparison path; null explicitly means the captured root was standalone.
 * The shared owner keeps root-only locking and native diagnostics rather than importing versioned parent locks or response preparation.
 */
export interface DirectListMetadataContext {
    kind: 'direct';
    expectedEventId?: string | null;
}

/**
 * Carry the DBAL's actual held manager, current item, optional personal assignment and complete current assignment count.
 * The owning transaction has already coordinated its existing root/item/Profile scope; the membership feature decides capacity and admitted intent.
 * Counts remain independent of passenger/assignee disclosure, and a null existing row means no matching personal assignment rather than no other members.
 */
export interface ListMembershipSnapshot<Type extends ListType> {
    manager: EntityManager;
    item: ListItemRows[Type];
    existing: ListAssignmentRows[Type] | null;
    count: number;
}

/**
 * Select item/Profile references from an already loaded admitted assignment collection for selfAssigned presentation.
 * The shared marker projector compares Profile UUID values, folds duplicate item identities and leaves physical rows unchanged.
 * The caller retains list containment and disclosure; this projection supplies no lock, capacity decision, account control or membership command.
 */
export type ListMembershipReference = {itemId: string; profileId: string};

/**
 * Distinguish the existing direct/form and versioned membership/item adapter semantics.
 * The shared membership owner preserves their established absent-row acknowledgements, capacity errors and result interpretation.
 * This transport choice supplies no authority and cannot replace the locked item/count evidence or generated request validation.
 */
export type ListMembershipTransport = 'direct' | 'versioned';

/**
 * Map each finite list family to its actual persisted root entity class.
 * Shared read/metadata/membership callbacks retain the concrete row, decorated relationships and physical key spelling through this selection.
 * The map introduces no repository factory, source query or duplicate ORM implementation.
 */
export interface ListRootRows {packing: PackingList; drivers: DriversList}

/**
 * Map each finite list family to its existing persisted item class.
 * The generic locked-item context and shared callbacks select Packing quantity/Everyone rows or Drivers offered rides from this one owner.
 * Physical schema, capacity fields and concrete ORM inheritance remain with those actual classes.
 */
export interface ListItemRows {packing: PackingItem; drivers: DriversItem}

/**
 * Map each finite list family to its actual Profile assignment entity class.
 * Membership/management callbacks retain the existing numeric assignment handle, item binding and Profile relation for the chosen feature.
 * This selection performs no eager relation load, personal membership check or permission decision.
 */
export interface ListAssignmentRows {packing: PackingAssignment; drivers: DriversAssignment}

/**
 * Bound scalar evidence for one requested-root assignment and its real joined item.
 * Held command lookup needs no item content, roster, tracking or target Profile/account data.
 * Actual stored FKs remain distinct from the joined item's identity for mechanical source validation.
 */
export interface ListAssignmentSourceReference extends Pick<PackingAssignment, 'id' | 'entityId' | 'itemId'> {
    readonly joinedItemId: PackingItem['id'];
    readonly itemEntityId: PackingItem['entityId'];
}

/** Existing finite generated sparse item inputs, without a second numeric or field vocabulary. */
export interface ListItemPatches {packing: PackingItemPatchContract; drivers: DriversItemPatchContract}

/** Existing generated complete initial payloads; Add has its own admission rather than every later edit permission. */
export interface ListNewItems {packing: PackingNewItemContract; drivers: DriversNewItemContract}

/** Only actual item creation columns cross the shared writer boundary; ORM relationships are not copied. */
export interface ListItemCreationFields {
    packing: Partial<Pick<PackingItem, 'id' | 'title' | 'description' | 'maxAssignees' | 'pos' | 'requiredByAll'>>;
    drivers: Partial<Pick<DriversItem, 'id' | 'title' | 'description' | 'maxAssignees' | 'pos'>>;
}

/** Preserve the established direct/ordered creation position variants on an optional caller-owned transaction. */
export interface ListItemCreationOptions {
    readonly transport: ListMembershipTransport;
    readonly manager?: EntityManager;
    readonly position?: number;
}

/** Existing direct collector contracts retain Packing's distinct vanished-flag acknowledgement. */
export interface ListDirectItemContexts {packing: DirectPackingAssignment; drivers: DirectDriversAssignment}

/** Direct transport and held-item versioned writers share persistence while retaining their actual completion contracts. */
export type ListItemPatchContext<Type extends ListType> = ListDirectItemContexts[Type] | VersionedListItemContext<Type>;

/**
 * Run a supplied operation with the existing manager and current selected root, which may be absent.
 * The DBAL owns its actual root lock/transaction; the feature decides missing-root diagnostics, command admission and delegated reads/writes.
 * Resolve Result or reject through that same scope without creating another transaction or treating a source row as authority.
 */
export type ListRootAction<Type extends ListType, Result> = (manager: EntityManager, root: ListRootRows[Type] | null) => Promise<Result>;

/**
 * Retain the item's actual identity and physical parent FK for the existing membership-removal predicate.
 * A direct removal reads this minimal row without adding a transaction or root/Profile lock; versioned removal can reuse its caller's held item.
 * The DBAL validates the requested item identity and parent presence before scoping deletion, without exposing item content or deciding permission/capacity.
 */
export type ListItemRootReference = {
    id: string;
    entityId: string;
};

/**
 * Carry one existing versioned operation's held manager and concrete selected item without copying this seam per feature.
 * Packing/Drivers item-patch adapters and shared command callbacks use their actual finite item mapping; direct body/redisplay input remains separate.
 * The context adds no lock or authority by itself: callers retain current scope, field admission and existing numeric persistence/no-op handling.
 */
export interface VersionedListItemContext<Type extends ListType> {
    kind: 'versioned';
    manager: EntityManager;
    item: ListItemRows[Type];
}
