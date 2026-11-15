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
 * Maps submitted and organizer-entered invoice evidence used by finance review and own-history views.
 * Original amount/description remain distinct from corrections, rejection state and recorder attribution.
 * Proof metadata refers to separately managed files; finance operations own transitions and disclosure.
 */

import type {InvoiceStatus} from '../../../../../types/server/InvoicePoolTypes';

import {Column, Entity, JoinColumn, ManyToOne, RelationId,} from 'typeorm';
import {NumericBase} from '../abstract/tracking';
import {Profile} from '../user/Profile';
import {EventInvoicePool} from './EventInvoicePool';
import {EventRegistration} from './EventRegistration';
import {financeInvoiceStatuses} from '../../../../../common/generated/domainChoices';

/**
 * Stores a numeric invoice under its UUID pool with optional payer registration and recorder Profile.
 * Pool/registration deletion cascades the invoice; recorder deletion sets its optional link to null
 * while retained recorder-name text remains. Original submission, corrections and proof references
 * are storage evidence rather than commands to calculate shares or delete bytes.
 */
@Entity("event_invoices", {schema: "surveyor"})
export class EventInvoice extends NumericBase {
    @ManyToOne(() => EventInvoicePool, (pool) => pool.invoices, {onDelete: "CASCADE", onUpdate: "CASCADE"})
    @JoinColumn([{name: "pool_id", referencedColumnName: "id"}])
    pool!: EventInvoicePool;

    @RelationId((invoice: EventInvoice) => invoice.pool)
    poolId!: string;

    // Organizer entry may name the participant who paid, reusing their credit and own-history relationship.
    // Shared organizer costs leave this relation null; the independent recordedBy fields retain their creator audit.
    @ManyToOne(() => EventRegistration, {nullable: true, onDelete: "CASCADE", onUpdate: "CASCADE"})
    @JoinColumn([{name: "registration_id", referencedColumnName: "id"}])
    registration!: EventRegistration | null;

    @RelationId((invoice: EventInvoice) => invoice.registration)
    registrationId!: number | null;

    @ManyToOne(() => Profile, {nullable: true, onDelete: "SET NULL", onUpdate: "CASCADE"})
    @JoinColumn({name: "recorded_by_profile_id", referencedColumnName: "id", foreignKeyConstraintName: "FK_event_invoices_recorded_by_profile"})
    recordedByProfile?: Profile | null;

    @RelationId((invoice: EventInvoice) => invoice.recordedByProfile)
    recordedByProfileId?: string | null;

    // Keep creator attribution even if that profile is subsequently removed or renamed.
    @Column("varchar", {name: "recorded_by_name", length: 50, nullable: true})
    recordedByName?: string | null;

    @Column("decimal", {name: "amount", precision: 10, scale: 2})
    amount!: string;

    // Persist path and metadata for the uploaded proof (image or PDF)
    @Column("varchar", {name: "proof_path", length: 255, nullable: true})
    proofPath?: string | null;

    @Column("varchar", {name: "proof_name", length: 255, nullable: true})
    proofOriginalName?: string | null;

    @Column("varchar", {name: "proof_mime", length: 80, nullable: true})
    proofMimeType?: string | null;

    @Column("text", {name: "description", nullable: true})
    description?: string | null;

    // Organizers can correct submitted details without overwriting the participant's original entry.
    @Column("decimal", {name: "corrected_amount", precision: 10, scale: 2, nullable: true})
    correctedAmount?: string | null;

    @Column("text", {name: "corrected_description", nullable: true})
    correctedDescription?: string | null;

    @Column("text", {name: "rejection_reason", nullable: true})
    rejectionReason?: string | null;

    @Column("enum", {name: "status", enum: financeInvoiceStatuses, default: "NEW"})
    status!: InvoiceStatus;
}
