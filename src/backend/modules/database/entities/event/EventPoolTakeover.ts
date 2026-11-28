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
 * Maps pool-local agreements by which one registration pays another registration's share.
 * These agreements are calculation inputs rather than payments or changed attendance identity.
 * Finance operations own payer/beneficiary eligibility, reassignment and resulting calculations.
 */

import {Entity, Index, JoinColumn, ManyToOne, RelationId} from 'typeorm';
import {NumericBase} from '../abstract/tracking';
import {EventInvoicePool} from './EventInvoicePool';
import {EventRegistration} from './EventRegistration';

/**
 * Stores a numeric agreement unique by pool and beneficiary registration.
 * Pool, payer and beneficiary foreign keys retain cascading lifetimes. Uniqueness prevents
 * simultaneous payer definitions for one beneficiary within the same pool.
 */
@Index("uniq_pool_beneficiary", ["pool", "beneficiaryRegistration"], {unique: true})
@Entity("event_pool_takeovers", {schema: "surveyor"})
export class EventPoolTakeover extends NumericBase {
    @ManyToOne(() => EventInvoicePool, (pool) => pool.takeovers, {onDelete: "CASCADE", onUpdate: "CASCADE"})
    @JoinColumn([{name: "pool_id", referencedColumnName: "id"}])
    pool!: EventInvoicePool;

    @RelationId((takeover: EventPoolTakeover) => takeover.pool)
    poolId!: string;

    @ManyToOne(() => EventRegistration, {onDelete: "CASCADE", onUpdate: "CASCADE"})
    @JoinColumn([{name: "payer_registration_id", referencedColumnName: "id"}])
    payerRegistration!: EventRegistration;

    @RelationId((takeover: EventPoolTakeover) => takeover.payerRegistration)
    payerRegistrationId!: number;

    @ManyToOne(() => EventRegistration, {onDelete: "CASCADE", onUpdate: "CASCADE"})
    @JoinColumn([{name: "beneficiary_registration_id", referencedColumnName: "id"}])
    beneficiaryRegistration!: EventRegistration;

    @RelationId((takeover: EventPoolTakeover) => takeover.beneficiaryRegistration)
    beneficiaryRegistrationId!: number;
}
