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

export class AddInvoicePoolFactors1789344000000 implements MigrationInterface {
    name = "AddInvoicePoolFactors1789344000000";

    /** Add factor/revision metadata while preserving settled amounts. Only the
     * first introduction of the flag marks previously closed pools for recalculation. */
    public async up(queryRunner: QueryRunner): Promise<void> {
        if (await tableExists(queryRunner, "event_invoice_assignments")) {
            await addColumnIfNotExists(queryRunner, "event_invoice_assignments", "factor", "decimal(10,4)", "NOT NULL DEFAULT 1.0000");
        }
        if (await tableExists(queryRunner, "event_invoice_pools")) {

            // Preserve previously calculated shares and payment statuses during upgrades.
            const hasRecalculationFlag = await columnExists(queryRunner, "event_invoice_pools", "needs_recalculation");
            await addColumnIfNotExists(queryRunner, "event_invoice_pools", "needs_recalculation", "tinyint", "NOT NULL DEFAULT 0");
            await addColumnIfNotExists(queryRunner, "event_invoice_pools", "calculation_revision", "int unsigned", "NOT NULL DEFAULT 0");
            if (!hasRecalculationFlag) {
                await queryRunner.query("UPDATE `event_invoice_pools` SET `needs_recalculation` = 1 WHERE `status` = 'CLOSED'");
            }
        }
    }

    /** Remove factor/recalculation metadata while preserving calculated share rows. */
    public async down(queryRunner: QueryRunner): Promise<void> {

        // Inspect both owners before any drop; only unchanged introduction defaults carry no additional calculation evidence.
        await assertMigrationRollbackPreservesData(queryRunner, [
            {table: 'event_invoice_assignments', column: 'factor', predicate: '`factor` IS NULL OR `factor` <> 1',
                reason: 'saved assignment factors require this schema'},
            ...['calculation_revision', 'needs_recalculation'].map(column => ({
                table: 'event_invoice_pools', column, predicate: `\`${column}\` IS NULL OR \`${column}\` <> 0`,
                reason: 'saved calculation revision or staleness requires this schema',
            })),
        ]);

        // Reverse the added fields only on tables that exist; no settlement or
        // payment status is recalculated as a side effect of this rollback.
        if (await tableExists(queryRunner, "event_invoice_pools")) {
            await dropColumnIfExists(queryRunner, "event_invoice_pools", "calculation_revision");
            await dropColumnIfExists(queryRunner, "event_invoice_pools", "needs_recalculation");
        }
        if (await tableExists(queryRunner, "event_invoice_assignments")) {
            await dropColumnIfExists(queryRunner, "event_invoice_assignments", "factor");
        }
    }
}
