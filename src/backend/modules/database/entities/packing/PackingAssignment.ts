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

/**
 * Maps shared Packing responsibilities used by list counters and participant contribution controls.
 * Each assignment attributes an actual list/item pair to a Profile. This persisted responsibility
 * is separate from the browser's personal Packed checklist; feature transactions own admission.
 */

import {Entity, JoinColumn, ManyToOne, RelationId,} from 'typeorm';
import {DefaultNumericEntityItemAssignment} from '../abstract/resources';
import {PackingItem} from './PackingItem';
import {PackingList} from './PackingList';

/**
 * Stores a numeric Profile assignment with UUID item and containing-list foreign keys.
 * Profile, item and root deletion retain their existing cascades. The row records shared
 * responsibility rather than whether this browser has marked an item packed.
 */
@Entity("packing_assignments", {schema: "surveyor"})
export class PackingAssignment extends DefaultNumericEntityItemAssignment {
    @RelationId((a: PackingAssignment) => a.entity)
    entityId!: string;

    @RelationId((a: PackingAssignment) => a.item)
    itemId!: string;

    @ManyToOne(
        () => PackingItem,
        {onDelete: "CASCADE", onUpdate: "CASCADE"}
    )
    @JoinColumn([{name: "item_id", referencedColumnName: "id"}])
    item!: PackingItem;

    @ManyToOne(
        () => PackingList,
        {onDelete: "CASCADE", onUpdate: "CASCADE"}
    )
    @JoinColumn([{name: "entity_id", referencedColumnName: "id"}])
    entity!: PackingList;
}
