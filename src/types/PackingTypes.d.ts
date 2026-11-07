/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy at http://www.apache.org/licenses/LICENSE-2.0
 */

import type {PackingItem} from '../backend/modules/database/entities/packing/PackingItem';
import type {EntityManager} from 'typeorm';
import type {PackingList} from '../backend/modules/database/entities/packing/PackingList';
import type {PermView} from './PermissionTypes';
import type {PackingAssignment} from '../backend/modules/database/entities/packing/PackingAssignment';

export type PackingInitialItems = {
    items: Partial<PackingItem>[];
    eventId: string | null;
};

export type PackingCopyItems = {
    items: Partial<PackingItem>[];
    eventId?: string | null;
};

export type DirectPackingAssignment = {
    kind: 'direct';
    body: any;
    acknowledgeMissing?: boolean;
};

export type VersionedPackingAssignment = {
    kind: 'versioned';
    manager: EntityManager;
    item: PackingItem;
};

export type PackingManagementAction<T> = (manager: EntityManager, list: PackingList, permissions: PermView) => Promise<T>;

export type PackingAssignedCount = {
    assignedCount: number;
};

export type PackingAssignmentAction<T> = (manager: EntityManager, item: PackingItem | null, existing: PackingAssignment | null, count: number) => Promise<T>;

export type PackingSnapshotReader<T> = (manager: EntityManager, list: PackingList | null) => Promise<T>;

/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy at http://www.apache.org/licenses/LICENSE-2.0
 */

/**
 * Direct controller calls, versioned commands and capability projections consult the
 * Packing controller's named methods. The names describe command authority;
 * display-only title/capacity grants remain a separate presentation contract.
 */
export type PackingMethod = 'selfAssignment' | 'addItem' | 'reorderItems' | 'editDescription'
    | 'editHeader' | 'changeEvent' | 'managePermissions' | 'duplicate'
    | 'editItemTitle' | 'editItemDescription' | 'editItemCapacity' | 'editItemRequired'
    | 'editItemAttr' | 'deleteItem' | 'deleteAssignment';
