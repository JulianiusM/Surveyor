/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {addColumnIfNotExists, assertMigrationRollbackPreservesData, dropColumnIfExists, tableExists} from '../modules/database/utils/migration-helper';

export class AddInvoiceSettlementSnapshots1789430400000 implements MigrationInterface {
    name = "AddInvoiceSettlementSnapshots1789430400000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        if (await tableExists(queryRunner, "event_invoice_shares")) {

            // Existing paid markers retain their meaning until their first recalculation.
            await addColumnIfNotExists(queryRunner, "event_invoice_shares", "payment_credit_amount", "decimal(10,2)", "NOT NULL DEFAULT 0.00");
        }
        if (await tableExists(queryRunner, "event_invoice_pools")) {
            await addColumnIfNotExists(queryRunner, "event_invoice_pools", "send_calculation_emails", "tinyint", "NOT NULL DEFAULT 1");

            // Earlier releases did not retain the last calculated inputs; do not invent a baseline.
            await addColumnIfNotExists(queryRunner, "event_invoice_pools", "calculation_snapshot", "json", "NULL");
        }
    }

    /** Remove snapshot/email/credit fields without replacing existing settlements. */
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
