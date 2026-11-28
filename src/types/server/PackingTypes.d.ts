/**
 * Owns private Packing creation/copy rows, direct-versus-versioned assignment contexts and persistence callbacks.
 * Packing operations pass partial item rows and Event linkage into their existing creation/duplicate workflows,
 * while locked callers retain the actual list/item, manager, assignment and capacity snapshot. Shared API contracts
 * own public request and response shapes.
 */

/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy at http://www.apache.org/licenses/LICENSE-2.0
 */

import type {PackingItem} from '../../backend/modules/database/entities/packing/PackingItem';
import type {EntityManager} from 'typeorm';
import type {PackingList} from '../../backend/modules/database/entities/packing/PackingList';
import type {PackingAssignment} from '../../backend/modules/database/entities/packing/PackingAssignment';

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

/**
 * Decide a Packing membership operation from one locked item, this Profile's existing assignment and current count.
 * Missing root/item discovery supplies null item, null existing and zero count; a present item with no personal
 * assignment still supplies existing as null. Keep capacity decisions and persistence on manager, returning T or
 * rejecting through the existing transaction while the controller retains actual assign/unassign command admission.
 */
export type PackingAssignmentAction<T> = (manager: EntityManager, item: PackingItem | null, existing: PackingAssignment | null, count: number) => Promise<T>;

/**
 * Assemble a Packing read projection from the repeatable-read manager and selected root, which may be absent.
 * Resolve T after delegated item/count/membership and permission reads use that same manager; the controller chooses
 * how a null root or denied information becomes an outcome. Rejection propagates through the read transaction and
 * no visible row, cached assignment or count substitutes for separate field or command grants.
 */
export type PackingSnapshotReader<T> = (manager: EntityManager, list: PackingList | null) => Promise<T>;
