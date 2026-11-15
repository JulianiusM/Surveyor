/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 */

/**
 * Introduces retained invoice calculation inputs, calculation-email preference and paid-credit storage.
 * The schema adds no invented snapshot for older settlements and leaves existing paid markers for the
 * feature's next explicit recalculation. Optional tables receive only their own fields. Reversal first
 * checks pools and shares together for retained snapshot, preference or credit evidence before removing
 * anything; no settlement calculation, payment mutation or email delivery is performed by this migration.
 */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {addColumnIfNotExists, assertMigrationRollbackPreservesData, dropColumnIfExists} from '../modules/database/utils/migrations/schemaCommands';
import {tableExists} from '../modules/database/utils/migrations/metadata';

/**
 * Owns the historical settlement snapshot/email/credit fields under a stable TypeORM identity.
 * The connected runner adds conditional columns with null snapshot, enabled email and zero-credit defaults.
 * The reverse path admits only those reconstructible defaults, preserving financial evidence rather than
 * creating a substitute snapshot or modifying a share to make older code accept it.
 */
export class AddInvoiceSettlementSnapshots1789430400000 implements MigrationInterface {
    name = "AddInvoiceSettlementSnapshots1789430400000";

    /**
     * Add zero payment-credit storage to existing shares and email/snapshot fields to existing pools.
     * Use the supplied runner and conditional helpers, leaving calculation_snapshot null rather than guessing
     * historical inputs. Existing paid flags and financial rows are not explicitly rewritten; an absent
     * owner table is skipped and native inspection/addition failures propagate through TypeORM.
     */
    public async up(queryRunner: QueryRunner): Promise<void> {
        if (await tableExists(queryRunner, "event_invoice_shares")) {

            // Existing paid markers retain their meaning until their first recalculation.
            await addColumnIfNotExists(queryRunner, "event_invoice_shares", "payment_credit_amount", "decimal(10,2)", "NOT NULL DEFAULT 0.00");
        }

        // Pool delivery preference and retained calculation inputs are separate from existing share payment markers.
        if (await tableExists(queryRunner, "event_invoice_pools")) {
            await addColumnIfNotExists(queryRunner, "event_invoice_pools", "send_calculation_emails", "tinyint", "NOT NULL DEFAULT 1");

            // Earlier releases did not retain the last calculated inputs; do not invent a baseline.
            await addColumnIfNotExists(queryRunner, "event_invoice_pools", "calculation_snapshot", "json", "NULL");
        }
    }

    /**
     * Retire the three settlement fields only after complete cross-owner no-loss admission.
     * The supplied runner rejects nonnull snapshots, null/disabled email choices and null/nonzero credits
     * before any drop, then conditionally removes pool fields before share credit. Saved settlements are
     * not recalculated or replaced and guard/database failures remain actual migration failures.
     */
    public async down(queryRunner: QueryRunner): Promise<void> {

        // Refuse across pools and shares before the first drop, retaining calculation inputs and paid-credit evidence together.
        await assertMigrationRollbackPreservesData(queryRunner, [
            {table: 'event_invoice_pools', column: 'calculation_snapshot', predicate: '`calculation_snapshot` IS NOT NULL',
                reason: 'saved calculation snapshots require this schema'},
            {table: 'event_invoice_pools', column: 'send_calculation_emails',
                predicate: '`send_calculation_emails` IS NULL OR `send_calculation_emails` <> 1',
                reason: 'saved email preferences require their policy setting'},
            {table: 'event_invoice_shares', column: 'payment_credit_amount',
                predicate: '`payment_credit_amount` IS NULL OR `payment_credit_amount` <> 0',
                reason: 'saved settlement credits require this schema'},
        ]);

        // Retain the historical pool-before-share removal order and conditional
        // table checks; this rollback does not invent a substitute snapshot.
        if (await tableExists(queryRunner, "event_invoice_pools")) {
            await dropColumnIfExists(queryRunner, "event_invoice_pools", "calculation_snapshot");
            await dropColumnIfExists(queryRunner, "event_invoice_pools", "send_calculation_emails");
        }
        if (await tableExists(queryRunner, "event_invoice_shares")) {
            await dropColumnIfExists(queryRunner, "event_invoice_shares", "payment_credit_amount");
        }
    }
}
