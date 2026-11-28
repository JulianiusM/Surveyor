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
 * Maps saved participant balances produced by finance calculations and consumed by settlement views.
 * Base shares, adjustments, invoice credits and carried signed payment credits remain separate
 * components. Finance operations decide recalculation, paid-state changes and notification timing.
 */

import {Column, Entity, JoinColumn, ManyToOne, RelationId} from 'typeorm';
import {currencyTransformer} from '../../transformers';
import {NumericBase} from '../abstract/tracking';
import {EventInvoicePool} from './EventInvoicePool';
import {EventRegistration} from './EventRegistration';

/**
 * Stores a numeric calculated balance for an actual pool and registration, both with cascading relations.
 * Signed shareAmount may represent a payment due or a payout; isPaid/paidAt record separate settlement
 * state. Loading this row neither recalculates costs nor creates a payment event.
 */
@Entity("event_invoice_shares", {schema: "surveyor"})
export class EventInvoiceShare extends NumericBase {
    @ManyToOne(() => EventInvoicePool, (pool) => pool.shares, {onDelete: "CASCADE", onUpdate: "CASCADE"})
    @JoinColumn([{name: "pool_id", referencedColumnName: "id"}])
    pool!: EventInvoicePool;

    @RelationId((share: EventInvoiceShare) => share.pool)
    poolId!: string;

    @ManyToOne(() => EventRegistration, {onDelete: "CASCADE", onUpdate: "CASCADE"})
    @JoinColumn([{name: "registration_id", referencedColumnName: "id"}])
    registration!: EventRegistration;

    @RelationId((share: EventInvoiceShare) => share.registration)
    registrationId!: number;

    @Column("decimal", {
        name: "base_share_amount",
        precision: 10,
        scale: 2,
        transformer: currencyTransformer,
    })
    baseShareAmount!: number;

    @Column("decimal", {
        name: "extra_amount",
        precision: 10,
        scale: 2,
        default: "0.00",
        transformer: currencyTransformer
    })
    extraAmount!: number;

    // Amount of the participant's own invoices credited against their share
    @Column("decimal", {
        name: "invoice_credit_amount",
        precision: 10,
        scale: 2,
        default: "0.00",
        transformer: currencyTransformer,
    })
    invoiceCreditAmount!: number;

    // Signed payments already carried into this calculation; negative amounts are payouts.
    @Column("decimal", {
        name: "payment_credit_amount",
        precision: 10,
        scale: 2,
        default: "0.00",
        transformer: currencyTransformer,
    })
    paymentCreditAmount!: number;

    // Remaining amount after invoice credits and payments from previous calculations.
    @Column("decimal", {name: "share_amount", precision: 10, scale: 2, transformer: currencyTransformer})
    shareAmount!: number;

    @Column("text", {name: "note", nullable: true})
    note?: string | null;

    @Column("tinyint", {
        name: "is_paid",
        default: 0
    })
    isPaid!: boolean;

    @Column("timestamp", {name: "paid_at", nullable: true})
    paidAt?: Date | null;
}
