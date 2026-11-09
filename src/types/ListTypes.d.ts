import type {EntityBase} from './UserTypes';
import type {Event} from '../backend/modules/database/entities/event/Event';
import type {PermView, SessionLike, PermissionListContent} from './PermissionTypes';
import type {components} from './api/v1';
import type {EntityManager} from 'typeorm';
import type {PackingList} from '../backend/modules/database/entities/packing/PackingList';
import type {DriversList} from '../backend/modules/database/entities/drivers/DriversList';
import type {PackingItem} from '../backend/modules/database/entities/packing/PackingItem';
import type {DriversItem} from '../backend/modules/database/entities/drivers/DriversItem';
import type {PackingAssignment} from '../backend/modules/database/entities/packing/PackingAssignment';
import type {DriversAssignment} from '../backend/modules/database/entities/drivers/DriversAssignment';

/** List Metadata contracts. */

export type ListType = 'packing' | 'drivers';

/** Existing generated views remain the wire owner for both legacy and normalized readers. */
export type ListViewFor<Type extends ListType> = components['schemas'][Type extends 'packing' ? 'PackingListView' : 'DriversListView'];

export type ListItemViewFor<Type extends ListType> = components['schemas'][Type extends 'packing' ? 'PackingItemView' : 'DriversItemView'];

/** A supplied complete action context adds controls without changing which ordinary information was admitted. */
export type ListItemViewWithActions<Type extends ListType> = ListItemViewFor<Type>
    & Required<Pick<ListItemViewFor<Type>, 'capabilities' | 'editToken'>>;

export type ListViewWithActions<Type extends ListType> = Omit<ListViewFor<Type>, 'items'>
    & {items: ListItemViewWithActions<Type>[]}
    & Required<Pick<ListViewFor<Type>, 'capabilities' | 'orderToken'>>;

/** Same-root appearance is ordinary content; parent facts are supplied only by their separately admitted owner. */
export type ListViewAppearance = Pick<components['schemas']['PackingListView'], 'headerUrl' | 'headerVersion' | 'archived'>
    & Partial<Pick<components['schemas']['PackingListView'], 'inheritedArchived' | 'currentEventId' | 'currentEventUrl'>>;

/** Optional command presentation comes from the actual action owner on the content snapshot, never inferred here. */
export interface ListViewActions<Type extends ListType> {
    capabilities: NonNullable<ListViewFor<Type>['capabilities']>;
    orderToken: string;
    items: ReadonlyMap<string, ListItemViewActions<Type>>;
}

export interface ListItemViewActions<Type extends ListType> {
    capabilities: NonNullable<ListItemViewFor<Type>['capabilities']>;
    editToken: string;

    /** Handles follow the exact visible passenger/assignee row order; source projection never creates them. */
    assignmentIds: readonly (string | null)[];
}

/** A source reader prepares appearance and content on one snapshot without disclosing a private parent. */
export interface ListContentPresentation {
    content: PermissionListContent;
    appearance: ListViewAppearance;
}

export type ListReadRoot = EntityBase & {
    archivedAt?: Date | null;
    event?: Event | null;
};

export type ListReadItem = {
    id: string;
    pos: number;
};

export type ListItemEditProjection<Values extends object> = {
    values: Partial<Values>;
    editableFields: (keyof Values & string)[];
};

export type ListMutationOutcome = {
    changed: boolean;
};

export type ListItemSet = {
    itemIds: string[];
};

export type ListItemEditFieldPredicate<Values extends object> = (permissions: PermView, field: keyof Values & string) => boolean;

export type ListRoot = EntityBase & {archivedAt?: Date | null; event?: {archivedAt?: Date | null} | null};

/** Wire projections remain owned by the authored feature schemas. */
export interface ListMetadataViews {
    packing: components['schemas']['PackingMetadata'];
    drivers: components['schemas']['DriversMetadata'];
}

export interface ListMetadataPatches {
    packing: components['schemas']['BasicEntityMetadataPatch'];
    drivers: components['schemas']['DriversMetadataPatch'];
}

export interface ListMetadataResult<Type extends ListType> {
    data: ListMetadataViews[Type];
    etag: string;
}

/** Direct callers keep their captured association and root-only persistence scope. */
export interface DirectListMetadataContext {
    kind: 'direct';
    expectedEventId?: string | null;
}

export interface VersionedListMetadataContext<Type extends ListType> {
    kind: 'versioned';
    ifMatch?: string;
    session: SessionLike;
    prepare?: (result: ListMetadataResult<Type>) => void;
}

export interface DescriptionListMetadataContext {
    kind: 'description';
    ifMatch?: string;
    session: SessionLike;
    mayPerform(permissions: PermView, method: 'editDescription'): boolean;
    prepare?: (result: components['schemas']['EntityDescriptionBaseline']) => void;
}

export type ListMetadataContext<Type extends ListType> = DirectListMetadataContext
    | VersionedListMetadataContext<Type> | DescriptionListMetadataContext;

/** List Membership contracts. */

/** The existing DBAL lock owner supplies one current membership/capacity snapshot. */
export interface ListMembershipSnapshot<Type extends ListType> {
    manager: EntityManager;
    item: ListItemRows[Type];
    existing: ListAssignmentRows[Type] | null;
    count: number;
}

export type ListMembershipReference = {itemId: string; profileId: string};

export type ListMembershipTransport = 'direct' | 'versioned';

export interface ListRootRows {packing: PackingList; drivers: DriversList}

export interface ListItemRows {packing: PackingItem; drivers: DriversItem}

export interface ListAssignmentRows {packing: PackingAssignment; drivers: DriversAssignment}

export type ListRootAction<Type extends ListType, Result> = (manager: EntityManager, root: ListRootRows[Type] | null) => Promise<Result>;

export type ListItemRootReference = {
    id: string;
    entityId: string;
};
