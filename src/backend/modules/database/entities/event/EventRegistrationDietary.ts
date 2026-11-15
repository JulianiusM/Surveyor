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
 * Maps saved dietary choices and additional notes within an Event registration.
 * The API-authored finite vocabulary is reused for ORM storage and UI options. Insert/update hooks
 * normalize only a present choice; registration operations own information admission and note validation.
 */

import {BeforeInsert, BeforeUpdate, Column, Entity, Index, JoinColumn, ManyToOne, RelationId} from 'typeorm';
import type {DIETARY} from '../../../../../types/server/EventTypes';
import {NumericBase} from '../abstract/tracking';
import {EventRegistration} from './EventRegistration';
import {eventDietaryChoices} from '../../../../../common/generated/domainChoices';

/**
 * Stores a numeric row unique by registration and choice, with optional long-form additional information.
 * The registration relation cascades deletion. The normalization hook preserves separate free text
 * and rejects unsupported enum values before persistence.
 */
@Entity("event_registration_dietary", {schema: "surveyor"})
@Index("uk_registration_choice", ["registration", "choice"], {unique: true})
export class EventRegistrationDietary extends NumericBase {
    @Column("simple-enum", {
        name: "choice",
        enum: eventDietaryChoices
    })
    choice!: DIETARY;

    @Column("varchar", {name: "additional_info", nullable: true, length: 4000})
    additionalInfo?: string | null;

    @RelationId((a: EventRegistrationDietary) => a.registration)
    registrationId!: number;

    @ManyToOne(() => EventRegistration, r => r.dietaryChoices, {onDelete: "CASCADE"})
    @JoinColumn([{name: "registration_id", referencedColumnName: "id"}])
    registration!: EventRegistration;

    /**
     * Normalize this row's present choice before insertion or update, using the shared authored enum.
     * With no method arguments, the hook reads this.choice, uppercases its string representation and
     * replaces it only after membership succeeds. Nullish values remain untouched; an unknown value
     * raises Error before persistence. additionalInfo stays exact and is never normalized with the choice.
     */
    @BeforeInsert()
    @BeforeUpdate()
    private normalizeChoice() {

        // Keep free-form additional information separate; only the enum spelling
        // is canonicalized by this storage hook.
        const v = this.choice;
        if (v != null) {

            // Admit the canonical enum spelling before replacing the saved value or exposing it to ORM writes.
            const up = String(v).toUpperCase() as DIETARY;
            if (!eventDietaryChoices.includes(up)) {
                throw new Error(`Invalid dietary choice: ${v}`);
            }
            this.choice = up;
        }
    }
}
