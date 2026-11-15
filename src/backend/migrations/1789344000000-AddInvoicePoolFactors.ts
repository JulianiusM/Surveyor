/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 */

/**
 * Introduces invoice assignment weights and pool calculation revision/staleness storage.
 * Assignment factors default to one; only the first introduction of the recalculation flag marks existing
 * closed pools stale. Previously calculated share/payment records remain untouched until explicit feature
 * calculation. Reversal preflights both table families for nondefault evidence before removing fields,
 * so saved weighting, revision or staleness is not silently reduced to predecessor behavior.
 */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {addColumnIfNotExists, assertMigrationRollbackPreservesData, dropColumnIfExists} from '../modules/database/utils/migrations/schemaCommands';
import {columnExists, tableExists} from '../modules/database/utils/migrations/metadata';

/**
 * Owns historical factor/recalculation metadata without recalculating or replacing saved settlements.
 * Its stable TypeORM identity and supplied runner preserve optional-table and first-introduction checks.
 * Shared guards require introduction defaults on reversal; native storage statements remain frozen
 * instead of borrowing current invoice calculation or entity definitions.
 */
export class AddInvoicePoolFactors1789344000000 implements MigrationInterface {
    name = "AddInvoicePoolFactors1789344000000";

    /**
     * Add unit assignment factors and zero revision/staleness defaults on each existing owner table.
     * The supplied runner checks whether needs_recalculation already existed before adding it and marks
     * closed pools stale only on first introduction. No shares, payment states or snapshots are recalculated;
     * existing fields are retained by conditional helpers and native inspection/DDL/update errors propagate.
     */
    public async up(queryRunner: QueryRunner): Promise<void> {
        if (await tableExists(queryRunner, "event_invoice_assignments")) {
            await addColumnIfNotExists(queryRunner, "event_invoice_assignments", "factor", "decimal(10,4)", "NOT NULL DEFAULT 1.0000");
        }

        // Pool staleness is initialized only when that flag first appears, retaining prior calculated evidence.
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

    /**
     * Remove factor and calculation metadata only after both owners retain their introduction defaults.
     * The supplied runner rejects null/nonunit factors and null/nonzero revisions or staleness before any
     * drop, then conditionally retires pool fields before assignment factor. Existing calculated shares and
     * payment states remain unchanged; saved newer calculation evidence refuses instead of being cleared.
     */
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

        // Assignment weights have their own owner table and are removed only after complete cross-owner admission.
        if (await tableExists(queryRunner, "event_invoice_assignments")) {
            await dropColumnIfExists(queryRunner, "event_invoice_assignments", "factor");
        }
    }
}
