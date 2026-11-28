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
 * Maps saved Event attendance used by participant views, Activity calculations and financial attribution.
 * A Profile's arrival/departure dates and dietary rows are persisted facts. Event feature operations
 * apply registration capacity and deadline rules inside DBAL-managed transactions; the row itself
 * supplies no admission decision.
 */

import {Column, Entity, JoinColumn, ManyToOne, OneToMany, RelationId} from 'typeorm';
import {NumericProfileBase} from '../abstract/profiles';
import {Event} from './Event';
import {EventRegistrationDietary} from './EventRegistrationDietary';

/**
 * Stores a numeric Profile-attributed registration linked to its actual Event.
 * The Event foreign key cascades deletion and updates; dietary choices are separate children
 * whose saves may cascade through this relation. Finance references this numeric registration identity.
 */
@Entity("event_registrations", {schema: "surveyor"})
export class EventRegistration extends NumericProfileBase {
    @Column("date", {name: "arrival_date"})
    arrivalDate!: string;

    @Column("date", {name: "departure_date"})
    departureDate!: string;

    @RelationId((r: EventRegistration) => r.event)
    eventId!: string;

    @ManyToOne(() => Event, {onDelete: "CASCADE", onUpdate: "CASCADE"})
    @JoinColumn([{name: "event_id", referencedColumnName: "id"}])
    event!: Event;

    @OneToMany(() => EventRegistrationDietary, d => d.registration, {cascade: true})
    dietaryChoices!: EventRegistrationDietary[];
}
