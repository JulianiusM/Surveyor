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
    DriversMetadataPatchContract,
    EntityDescriptionBaselineContract,
    ListItemOrderInputContract,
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
import type {Event} from '../../backend/modules/database/entities/event/Event';
import type {PermView, SessionLike, PermissionListContent} from './PermissionTypes';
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
 * Constrain a shared list read's actual root to common metadata plus optional archive and loaded Event facts.
 * Concrete Packing/Drivers read adapters supply their real ORM row under the existing read snapshot.
 * The optional relation is source data for independently admitted settings/lifecycle presentation, not proof of parent Read or command permission.
 */
export type ListReadRoot = EntityBase & {
    archivedAt?: Date | null;
    event?: Event | null;
};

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
 * Pair only individually admitted item values with their matching editable-field names.
 * Partial values preserve fields deliberately omitted by the current method policy, while key names remain tied to the supplied Values vocabulary.
 * The shared projector visits the actual feature's ordered canonical fields; comparison/write owners still recheck authority and submitted fields.
 */
export type ListItemEditProjection<Values extends object> = {
    values: Partial<Values>;
    editableFields: (keyof Values & string)[];
};

/**
 * Reuse the generated changed-result contract for shared item edit, deletion and reorder acknowledgements.
 * The existing controller computes whether an admitted operation actually changed persistence, including reviewed order no-ops.
 * This alias creates no second wire shape, transaction or promise that the later response reached its caller.
 */
export type ListMutationOutcome = MutationResultContract;

/**
 * Reuse the generated complete ordered item-ID input for versioned list reordering.
 * The shared workflow validates its captured order against every locked current item after method authority and comparison checks.
 * The type preserves the required mutable array without implementing uniqueness, root containment or runtime validation itself.
 */
export type ListItemSet = ListItemOrderInputContract;

/**
 * Decide one canonical item field's edit eligibility from the supplied current feature permission view.
 * Return the feature's existing method/fallback outcome while the shared projector keeps values and editable-field order aligned.
 * This callback loads no source, changes no policy and cannot infer command authority from a visible title or capacity.
 */
export type ListItemEditFieldPredicate<Values extends object> = (permissions: PermView, field: keyof Values & string) => boolean;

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

/**
 * Map each supported list family to its actual generated sparse metadata input.
 * Packing uses the common basic patch, while Drivers retains its separately authored additional property support.
 * Omission and explicit clearing remain generated contract semantics, followed by existing feature admission and persistence.
 */
export interface ListMetadataPatches {
    packing: BasicEntityMetadataPatchContract;
    drivers: DriversMetadataPatchContract;
}

/** Bounded normalized editor values and existing field comparison, without parent or archive disclosure. */
export interface PermissionListMetadataBaseline {
    readonly values: BasicEntityMetadataPatchContract;
    readonly editToken: string;
    readonly view: ListMetadataViews[ListType];
}

/**
 * Pair a family-specific admitted metadata projection with its actual conditional-read ETag.
 * The existing metadata owner hashes projected values and current lifecycle/association context on the caller's manager.
 * This result is prepared before any supplied command completion and creates no new authorization or field-comparison scheme.
 */
export interface ListMetadataResult<Type extends ListType> {
    data: ListMetadataViews[Type];
    etag: string;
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
 * Select the versioned mixed-property path with captured actor, optional If-Match and precommit result preparation.
 * The metadata owner retains coordinated parent/root locks, current field admission and comparison of submitted fields only.
 * prepare receives the resulting metadata/ETag while the existing transaction can still roll back, without a later page read redefining the save.
 */
export interface VersionedListMetadataContext<Type extends ListType> {
    kind: 'versioned';
    ifMatch?: string;
    session: SessionLike;

    /**
     * Prepare the exact resulting family metadata and ETag before the existing versioned transaction commits.
     * The caller may validate/serialize its reply while failure can still roll back the write; no replacement snapshot is opened.
     * Completion is response preparation only and does not prove bytes were delivered or grant another edit.
     */
    prepare?: (result: ListMetadataResult<Type>) => void;
}

/**
 * Select the independently grantable description command without broader root-property or Profile admission.
 * Its captured actor/token and feature method predicate are interpreted inside the existing coordinated write scope.
 * The response/token contain only description evidence, and optional preparation finishes before commit without exposing parent/archive fields.
 */
export interface DescriptionListMetadataContext {
    kind: 'description';
    ifMatch?: string;
    session: SessionLike;

    /**
     * Decide the existing editDescription method from this command's current permission view.
     * The shared owner invokes it within the established write scope and rejects false before applying the description patch.
     * The fixed method argument excludes other commands; the predicate supplies neither source data nor broader property/page authority.
     */
    mayPerform(permissions: PermView, method: 'editDescription'): boolean;

    /**
     * Prepare only the admitted resulting description and its field comparison token before commit.
     * The caller can validate its narrow reply while the description write can still roll back on failure.
     * No root title, parent/archive context, response delivery or separate transaction is introduced by this callback.
     */
    prepare?: (result: EntityDescriptionBaselineContract) => void;
}

/**
 * Keep direct native, versioned mixed-property and independent description commands as explicit variants.
 * The discriminator preserves their different validation, lock, authority, comparison and result-preparation boundaries.
 * Callers select an existing path deliberately; a shared type does not strengthen native writes or activate another permission engine.
 */
export type ListMetadataContext<Type extends ListType> = DirectListMetadataContext
    | VersionedListMetadataContext<Type> | DescriptionListMetadataContext;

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

/**
 * Name only the existing root methods needed by shared list description/order/header/settings read workflows.
 * Packing and Drivers supply their own policy interpretation for these finite adapter operations.
 * This scope deliberately omits unrelated feature methods and does not invent a shared permission hierarchy or broader page admission.
 */
export type ListReadMethod = 'reorderItems' | 'editDescription' | 'managePermissions'
    | 'editHeader' | 'changeEvent' | 'duplicate';

/**
 * Inject each list feature's actual snapshot, root/Profile guards, method policy and comparison/projection adapters.
 * Shared controller workflows keep reads on that manager while choosing their specific field/method/page prerequisites.
 * Root and item generic parameters preserve concrete feature rows; callbacks do not create replacement permission, persistence or receipt owners.
 */
export interface ListReadOperations<Root extends EntityBase, Item extends ListReadItem, Description> {

    /**
     * Read the matched root id through the feature's existing repeatable-read adapter and invoke read on its manager.
     * The callback receives the concrete current root or null and returns Result after all delegated reads use that same source lifetime.
     * Propagate its actual failure; the shared workflow still decides root absence, field/method/page admission and response projection.
     */
    withSnapshot<Result>(id: string, read: (manager: EntityManager, root: Root | null) => Promise<Result>): Promise<Result>;

    /**
     * Require the current snapshot row supplied by withSnapshot and return that same concrete root.
     * The feature retains its actual missing-root problem instead of the generic controller inventing an empty list.
     * This guard performs no query or grant check and cannot authorize content merely because a row exists.
     */
    requireRoot(root: Root | null): Root;

    /**
     * Require the feature's existing API Profile prerequisite from the supplied captured Session-like actor.
     * Return its actual Profile ID or preserve the normal admission failure before workflows which explicitly need that prerequisite read data.
     * Independent description/header/item baselines keep their own entry rules and do not gain Profile admission from this callback's presence.
     */
    requireProfile(session: SessionLike): string;

    /**
     * Interpret one supplied finite root method using the feature's current legacy permission view.
     * Return its actual method/fallback result; shared workflows choose whether this operation requires that method before projection.
     * No source read, policy mutation or blanket page/content grant follows from the predicate itself.
     */
    mayPerform(permissions: PermView, method: ListReadMethod): boolean;

    /**
     * Project the already admitted root's current description and actor-bound field token.
     * The actual feature adapter supplies its existing description/token domain without querying a second root or exposing other settings.
     * The enclosing workflow checks editDescription first; the returned baseline is comparison evidence, not future write authority.
     */
    descriptionBaseline(root: Root, session: SessionLike): Description;

    /**
     * Read the owning root's current ordered item rows on the supplied snapshot manager.
     * The feature retains its actual item query and concrete Item row type, while method-only order workflows later select IDs/positions only.
     * This callback does not disclose every item field or apply a new item-command grant on behalf of the caller.
     */
    items(manager: EntityManager, id: string): Promise<Item[]>;

    /**
     * Hash the supplied current root and ordered item evidence with the captured actor through the feature's existing token owner.
     * Reads and writes retain the same domain, identity and order values for optimistic comparison.
     * Token construction performs no query, row lock, reorder or permission admission.
     */
    orderToken(root: Root, items: Item[], session: SessionLike): string;
}

/**
 * Inject feature differences into shared versioned item baseline, sparse edit, deletion, order and assignment-removal workflows.
 * The common controller retains actual root/item containment, command/field admission and comparison ordering under existing locks.
 * Callbacks preserve concrete rows, feature token inputs and original DBAL behavior; outer feature operations own transaction scope and response preparation.
 */
export interface ListItemCommandOperations<Type extends ListType, Patch extends object, Values extends object> {
    readonly type: Type;

    /**
     * Decide one submitted sparse Patch field using the feature's current item method/fallback grants.
     * The shared write checks every submitted key before comparison or persistence, independently of visible information fields.
     * Return false for a refused field without granting other fields or modifying the item.
     */
    mayEditField(permissions: PermView, field: keyof Patch): boolean;

    /**
     * Read the matched item id on the caller's supplied manager using the feature's existing item lookup.
     * Return its concrete row or null; the shared baseline owner then verifies actual root containment and field admission.
     * This lookup adds no transaction, command grant or independent parent selection.
     */
    item(manager: EntityManager, id: string): Promise<ListItemRows[Type] | null>;

    /**
     * Project the supplied actual item into the feature's admitted Values and matching editable-field names.
     * The existing feature field policy keeps omitted protected values out of both the baseline and comparison input.
     * The shared workflow retains current item/root permission construction and does not infer mutation rights from the projected fields alone.
     */
    projectItem(item: ListItemRows[Type], permissions: PermView): {values: Values; editableFields: (keyof Values & string)[]};

    /**
     * Prepare the feature's existing item field token from the supplied root, actual item, actor and admitted Values.
     * Baseline and locked write use the same feature domain and value subset, preserving original identity spellings and current permission context.
     * This pure comparison projection reads no replacement source and supplies no command admission.
     */
    itemToken(root: ListRootRows[Type], item: ListItemRows[Type], session: SessionLike, values: Values): string;

    /**
     * Apply accepted sparse Patch fields to itemId through the existing feature operation and versioned held-item context.
     * The context carries the same manager and concrete current item; the shared controller has already checked containment, field grants and comparison.
     * Return the actual changed flag or reject through the existing transaction, preserving feature numeric/assignment rules and no-op behavior.
     */
    applyPatch(itemId: string, fields: Patch, context: VersionedListItemContext<Type>): Promise<boolean>;

    /**
     * Project the feature's actual remove-item and remove-assignment method decisions from current item permissions.
     * The shared locked delete paths inspect the corresponding result before persistence; these booleans do not substitute for fresh authority in another command.
     * The callback reads no roster, changes no policy and creates no deletion effect by itself.
     */
    capabilities(permissions: PermView): {removeItem: boolean; removeAssignments: boolean};

    /**
     * Delete the admitted actual itemId through its existing feature operation on the held manager.
     * The common workflow has already verified root scope and removeItem authority; concrete entity cascades stay with the feature/DBAL.
     * Return the existing completion result or failure without opening another transaction or preparing an unrelated response.
     */
    deleteItem(itemId: string, manager: EntityManager): Promise<unknown>;

    /**
     * Decide the root's existing reorderItems method from the supplied current permission view.
     * The common reorder path requires this independent method before reading/comparing the complete current order.
     * The fixed method argument supplies no item edit/delete grant or implicit page admission.
     */
    mayPerform(permissions: PermView, method: 'reorderItems'): boolean;

    /**
     * Read this root id's concrete ordered items on the held manager, taking the existing item locks when lock is true.
     * The shared reorder command requests that locked complete set before token comparison and exact full-order validation.
     * Preserve feature query ordering and physical root scope; no row title or assignment disclosure is implied by loading the set.
     */
    items(manager: EntityManager, id: string, lock: boolean): Promise<ListItemRows[Type][]>;

    /**
     * Prepare the existing feature order token from the current root, complete ordered items and captured actor.
     * The shared command compares it before validating/reordering the submitted complete ID set, matching its read baseline owner.
     * This pure callback persists no positions and creates no independent lock or permission decision.
     */
    orderToken(root: ListRootRows[Type], items: ListItemRows[Type][], session: SessionLike): string;

    /**
     * Persist the accepted dense itemId/position sequence for this root through the feature's existing DBAL operation.
     * The enclosing shared workflow holds root/item coordination and invokes this only for an actually changed reviewed order.
     * Retain the feature's established sequential or concurrent per-row writes on manager; direct partial-order semantics stay outside this path.
     */
    reorder(id: string, order: {itemId: string; position: number}[], manager: EntityManager): Promise<unknown>;

    /**
     * Read the validated numeric assignment handle on the held manager using the feature's actual assignment lookup.
     * Return its concrete assignment/item relation or null; the shared removal workflow checks root containment and locks the actual item next.
     * No assignment authority, passenger disclosure or replacement parent lookup is supplied by this existence read.
     */
    assignment(id: number, manager: EntityManager): Promise<ListAssignmentRows[Type] | null>;

    /**
     * Remove the admitted assignment's existing string-form numeric handle on the same held manager.
     * The shared workflow has already validated handle syntax, actual root/item scope and the feature's removeAssignments grant.
     * Preserve the original feature deletion operation and failure rather than inventing a count, capacity decision or separate commit.
     */
    deleteAssignment(id: string, manager: EntityManager): Promise<unknown>;
}
