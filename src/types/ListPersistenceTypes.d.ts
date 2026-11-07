import type {PackingList} from '../backend/modules/database/entities/packing/PackingList';
import type {DriversList} from '../backend/modules/database/entities/drivers/DriversList';
import type {PackingItem} from '../backend/modules/database/entities/packing/PackingItem';
import type {DriversItem} from '../backend/modules/database/entities/drivers/DriversItem';
import type {PackingAssignment} from '../backend/modules/database/entities/packing/PackingAssignment';
import type {DriversAssignment} from '../backend/modules/database/entities/drivers/DriversAssignment';
import type {EntityManager} from 'typeorm';

/** Select concrete persisted list rows while keeping repository targets private to DBAL. */
export type ListPersistenceType = 'packing' | 'drivers';

export interface ListRootRows {packing: PackingList; drivers: DriversList}

export interface ListItemRows {packing: PackingItem; drivers: DriversItem}

export interface ListAssignmentRows {packing: PackingAssignment; drivers: DriversAssignment}

export type ListRootAction<Type extends ListPersistenceType, Result> = (manager: EntityManager, root: ListRootRows[Type] | null) => Promise<Result>;

export type ListItemRootReference = {
    id: string;
    entityId: string;
};
