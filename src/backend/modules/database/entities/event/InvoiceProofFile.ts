/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Maps proof-file ownership that must survive invoice, registration and Event deletion cascades.
 * Staging, attachment, retry and quarantine metadata let proof operations reconcile physical files
 * without a cascading foreign key to business records. The proof feature owns byte access,
 * state transitions, recovery and deletion; this mapping performs none of those operations.
 */

import {Column, Entity, Index, PrimaryColumn} from 'typeorm';
import {TrackedBase} from '../abstract/tracking';
import type {InvoiceProofFileState} from '../../../../../types/server/InvoicePoolTypes';

/**
 * Stores a tracked path-hash identity and the current proof ownership/recovery state.
 * Optional owner tokens, retry time and quarantine manifest/path fields retain their distinct
 * lifetimes. A business-row cascade cannot erase this record and silently orphan its file.
 */
@Entity('invoice_proof_files', {schema: 'surveyor'})
@Index('idx_invoice_proof_files_scan', ['state', 'retryAt'])
export class InvoiceProofFile extends TrackedBase {
    @PrimaryColumn('char', {name: 'id', length: 64})
    id!: string;

    @Column('varchar', {name: 'path', length: 255})
    path!: string;

    @Column('varchar', {name: 'state', length: 16, default: 'STAGED'})
    state!: InvoiceProofFileState;

    @Column('char', {name: 'owner_token', length: 36, nullable: true})
    ownerToken!: string | null;

    @Column('int', {name: 'attempts', unsigned: true, default: 0})
    attempts!: number;

    @Column('datetime', {name: 'retry_at', nullable: true})
    retryAt!: Date | null;

    @Column('varchar', {name: 'quarantine_path', length: 255, nullable: true})
    quarantinePath!: string | null;

    @Column('char', {name: 'manifest_id', length: 64, nullable: true})
    manifestId!: string | null;

    @Column('datetime', {name: 'quarantined_at', nullable: true})
    quarantinedAt!: Date | null;
}
