/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {
    addColumnIfNotExists, assertMigrationRollbackPreservesData, columnExists, dropColumnIfExists, tableExists,
} from '../modules/database/utils/migration-helper';

export class AddInvoiceShareRounding1789516800000 implements MigrationInterface {
    name = "AddInvoiceShareRounding1789516800000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        if (!await tableExists(queryRunner, "event_invoice_pools")) return;
        const alreadyAdded = await columnExists(queryRunner, "event_invoice_pools", "round_up_shares");
        await addColumnIfNotExists(queryRunner, "event_invoice_pools", "round_up_shares", "tinyint", "NOT NULL DEFAULT 1");
        if (!alreadyAdded) {

            // Preserve settlement records and their original snapshot until an explicit calculation.
            await queryRunner.query("UPDATE `event_invoice_pools` SET `needs_recalculation` = 1, `calculation_revision` = `calculation_revision` + 1 WHERE `status` = 'CLOSED'");
        }
    }

    /** Remove the rounding option without recalculating saved settlement results. */
    public async down(queryRunner: QueryRunner): Promise<void> {

        // Only the introduction default can be reconstructed without changing a saved financial choice.
        await assertMigrationRollbackPreservesData(queryRunner, [
            {table: 'event_invoice_pools', column: 'round_up_shares', predicate: '`round_up_shares` IS NULL OR `round_up_shares` <> 1',
                reason: 'saved rounding preferences require their policy setting'},
        ]);

        // Only the option belongs to this rollback; existing revision/staleness
        // metadata and previously calculated shares retain their current values.
        if (await tableExists(queryRunner, "event_invoice_pools")) {
            await dropColumnIfExists(queryRunner, "event_invoice_pools", "round_up_shares");
        }
    }
}
