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
 * Maps the Drivers-list root used for browsing offers, coordinating passengers and linking an Event.
 * Shared resource metadata and ownership come from the root family; offers and passenger places
 * remain independently mapped collections. Drivers feature operations admit actions and choose Event
 * associations; DBAL services supply locked reads, transactions and persistence.
 */

import {Entity, JoinColumn, ManyToOne, OneToMany, RelationId,} from 'typeorm';
import {DefaultEntity} from '../abstract/resources';
import {Event} from '../event/Event';
import {DriversAssignment} from './DriversAssignment';
import {DriversItem} from './DriversItem';

/**
 * Stores a UUID list with an optional actual Event relation and its offers/assignments.
 * The Event foreign key cascades deletion and updates. Loading these collections neither joins
 * a passenger nor copies Event permission state into the list.
 */
@Entity("drivers_lists", {schema: "surveyor"})
export class DriversList extends DefaultEntity {
    @RelationId((r: DriversList) => r.event)
    eventId?: string;

    @ManyToOne(() => Event, {onDelete: "CASCADE", onUpdate: "CASCADE"})
    @JoinColumn([{name: "event_id", referencedColumnName: "id"}])
    event?: Event;

    @OneToMany(() => DriversItem, (item) => item.entity)
    items: DriversItem[];

    @OneToMany(() => DriversAssignment, (assignment) => assignment.entity)
    assignments: DriversAssignment[];
}
