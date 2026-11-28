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
 * Maps committed passenger places used by Drivers list viewing and joining/leaving workflows.
 * Each place belongs to a real ride offer and its containing list, attributed to one Profile.
 * Drivers operations and transactions retain passenger capacity, containment and permission checks.
 */

import {Entity, JoinColumn, ManyToOne, RelationId,} from 'typeorm';
import {DefaultNumericEntityItemAssignment} from '../abstract/resources';
import {DriversItem} from './DriversItem';
import {DriversList} from './DriversList';

/**
 * Stores a numeric Profile assignment referencing the UUID offer and Drivers-list root.
 * Removing the offer or list cascades the dependent place. Detaching Profile control preserves it.
 * The provider's separate offer ownership does not itself create a passenger assignment.
 */
@Entity("drivers_assignments", {schema: "surveyor"})
export class DriversAssignment extends DefaultNumericEntityItemAssignment {
    @RelationId((a: DriversAssignment) => a.item)
    itemId!: string;

    @ManyToOne(
        () => DriversItem,
        {onDelete: "CASCADE", onUpdate: "CASCADE"}
    )
    @JoinColumn([{name: "item_id", referencedColumnName: "id"}])
    item!: DriversItem;

    @RelationId((a: DriversAssignment) => a.entity)
    entityId!: string;

    @ManyToOne(
        () => DriversList,
        {onDelete: "CASCADE", onUpdate: "CASCADE"}
    )
    @JoinColumn([{name: "entity_id", referencedColumnName: "id"}])
    entity!: DriversList;
}
