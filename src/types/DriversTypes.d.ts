/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type {EntityManager} from 'typeorm';
import type {DriversItem} from '../backend/modules/database/entities/drivers/DriversItem';
import type {DriversList} from '../backend/modules/database/entities/drivers/DriversList';
import type {PermView} from './PermissionTypes';
import type {DriversAssignment} from '../backend/modules/database/entities/drivers/DriversAssignment';

export type DriversItemPosition = {
    itemId: string;
    position: number;
};

export type DirectDriversAssignment = {
    kind: 'direct';
    body: any;
};

export type VersionedDriversAssignment = {
    kind: 'versioned';
    manager: EntityManager;
    item: DriversItem;
};

export type DriversManagementAction<T> = (manager: EntityManager, list: DriversList, permissions: PermView) => Promise<T>;

export type DriversAssignedCount = {
    assignedCount: number | null;
};

export type DriversItemCountRow = {
    itemId: string;
    cnt: string;
};

export type DriversAssignmentAction<T> = (manager: EntityManager, item: DriversItem | null, existing: DriversAssignment | null, count: number) => Promise<T>;

export type DriversSnapshotReader<T> = (manager: EntityManager, list: DriversList | null) => Promise<T>;

export type EnrichedDriversItem = DriversItem & {
    assignedCount: number;
    driverName: string;
};

export type DriversItemAssignee = {
    id: number,
    profileId: string,
    name: string,
}

/** Controller operations and versioned commands share the Drivers controller's method
 * policy. Page admission remains independent of each command's authority. */
export type DriversMethod = 'selfAssignment' | 'addItem' | 'reorderItems' | 'editDescription'
    | 'editHeader' | 'changeEvent' | 'managePermissions' | 'duplicate'
    | 'editItemTitle' | 'editItemDescription' | 'editItemCapacity'
    | 'editItemAttr' | 'deleteItem' | 'deleteAssignment';

/** The versioned adapter prepares its immutable receipt before the shared write
 * commits; direct domain callers can continue to consume the returned value. */
export type DriversCommandPreparation<Result> = (result: Result) => void;
