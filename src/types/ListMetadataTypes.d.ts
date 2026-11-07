import type {EntityBase} from './UserTypes';
import type {Event} from '../backend/modules/database/entities/event/Event';
import type {PermView, SessionLike} from './PermissionTypes';
import type {components} from './api/v1';
import type {ListPersistenceType} from './ListPersistenceTypes';

export type ListType = 'packing' | 'drivers';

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

export interface ListMetadataResult<Type extends ListPersistenceType> {
    data: ListMetadataViews[Type];
    etag: string;
}

/** Direct callers keep their captured association and root-only persistence scope. */
export interface DirectListMetadataContext {
    kind: 'direct';
    expectedEventId?: string | null;
}

export interface VersionedListMetadataContext<Type extends ListPersistenceType> {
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

export type ListMetadataContext<Type extends ListPersistenceType> = DirectListMetadataContext
    | VersionedListMetadataContext<Type> | DescriptionListMetadataContext;
