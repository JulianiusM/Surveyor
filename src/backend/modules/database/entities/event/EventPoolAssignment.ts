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
 * Maps the participation settings consumed by invoice-pool calculations and enrollment editing.
 * A registration's weight factor and exemption choice are inputs, distinct from saved calculated
 * shares, settlement state and payer takeovers. Finance operations validate and interpret those inputs.
 */

import {Column, Entity, JoinColumn, ManyToOne, RelationId} from 'typeorm';
import {NumericBase} from '../abstract/tracking';
import {EventInvoicePool} from './EventInvoicePool';
import {EventRegistration} from './EventRegistration';

/**
 * Stores a numeric link between one pool and registration, both with cascading relations.
 * Factor zero removes shared-weight contribution; exemption skips automatic share calculation
 * without erasing independently applicable manual surcharges.
 */
@Entity("event_invoice_assignments", {schema: "surveyor"})
export class EventPoolAssignment extends NumericBase {
    @ManyToOne(() => EventInvoicePool, (pool) => pool.assignments, {onDelete: "CASCADE", onUpdate: "CASCADE"})
    @JoinColumn([{name: "pool_id", referencedColumnName: "id"}])
    pool!: EventInvoicePool;

    // Keep raw relation ids handy for lightweight queries and tests
    @RelationId((assignment: EventPoolAssignment) => assignment.pool)
    poolId!: string;

    @ManyToOne(() => EventRegistration, {onDelete: "CASCADE", onUpdate: "CASCADE"})
    @JoinColumn([{name: "registration_id", referencedColumnName: "id"}])
    registration!: EventRegistration;

    @RelationId((assignment: EventPoolAssignment) => assignment.registration)
    registrationId!: number;

    // Multiplies this participant's distribution weight; zero skips the shared portion.
    @Column("decimal", {
        name: "factor",
        precision: 10,
        scale: 4,
        default: "1.0000",
        transformer: {to: (value: number) => value, from: Number},
    })
    factor!: number;

    // Exempt participants skip automatic share calculation but still allow manual surcharges
    @Column("tinyint", {
        name: "is_exempt",
        default: 0
    })
    isExempt!: boolean;
}
