/**
 * Owns private Drivers item/assignment projections and direct-versus-versioned operation inputs.
 * Controllers and DBAL consumers pass already selected list/item rows, current assignment counts and manager scope
 * through these callbacks while the Drivers feature retains method-grant decisions. Reorder/assignee projections
 * describe actual persisted identities; generated wire contracts remain at their shared owner, and no declaration
 * here grants page admission or introduces a second assignment/transaction implementation.
 */

import type {ApiCommandPreparation} from '../shared/ApiTypes';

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
import type {VersionedListItemContext} from './ListTypes';
import type {DriversItem} from '../../backend/modules/database/entities/drivers/DriversItem';
import type {DriversList} from '../../backend/modules/database/entities/drivers/DriversList';
import type {PermView} from './PermissionTypes';
import type {DriversAssignment} from '../../backend/modules/database/entities/drivers/DriversAssignment';

export type DriversItemPosition = {
    itemId: string;
    position: number;
};

export type DirectDriversAssignment = {
    kind: 'direct';
    body: any;
};

/**
 * Select the common versioned locked-item context for an actual Drivers item.
 * The sparse item-patch adapter supplies the existing transaction manager and selected offered ride; direct body input remains separate.
 * The shared list owner supplies this exact structure once, without changing driver capacity, command authority, locks or public request shapes.
 */
export type VersionedDriversAssignment = VersionedListItemContext<'drivers'>;

/**
 * Run the selected Drivers management operation with the current list and permission view after root/parent locking.
 * Use the supplied manager for delegated reads/writes and decide the actual named command from permissions; this
 * callback receives a required list because the controller has already handled missing/invalid root context.
 * Resolve T or reject through the established write scope without creating a separate transaction or actor grant.
 */
export type DriversManagementAction<T> = (manager: EntityManager, list: DriversList, permissions: PermView) => Promise<T>;

export type DriversAssignedCount = {
    assignedCount: number | null;
};

export type DriversItemCountRow = {
    itemId: string;
    cnt: string;
};

/**
 * Decide the Drivers membership operation from the DBAL's locked offered ride, personal assignment and current count.
 * item may be null after a missing/deleted ride; existing is null when this Profile has no matching assignment.
 * Use manager for persistence and count for the existing capacity decision, returning T or rejecting through that
 * transaction. The snapshot does not itself choose assignment/unassignment permission or publish passenger rows.
 */
export type DriversAssignmentAction<T> = (manager: EntityManager, item: DriversItem | null, existing: DriversAssignment | null, count: number) => Promise<T>;

/**
 * Assemble one Drivers read result from a repeatable-read manager and its selected root, which may be null.
 * Keep delegated roster/content/permission reads on that manager so T describes the same source snapshot; the
 * controller owns missing-root and information-admission outcomes. Resolve T or propagate a read failure without
 * treating the presence of a list row as page, field or assignment-command permission.
 */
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
