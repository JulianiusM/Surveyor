/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 */

/**
 * Adds invoice-pool share-rounding preference while retaining previously saved settlement results.
 * Only the first addition of the enabled-by-default option marks closed pools stale and increments their
 * calculation revision; rerunning an already added field does not repeat that update. Reversal admits only
 * the original enabled preference before removing its field and leaves revision/staleness history intact.
 * Actual rounded allocation remains with finance calculation rather than this schema transition.
 */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {addColumnIfNotExists, assertMigrationRollbackPreservesData, dropColumnIfExists} from '../modules/database/utils/migrations/schemaCommands';
import {columnExists, tableExists} from '../modules/database/utils/migrations/metadata';

/**
 * Owns the historical round_up_shares field and first-introduction staleness signal.
 * The stable migration name and supplied runner preserve the distinction between adding the option and
 * recalculating financial rows. No-loss rollback checks the preference itself, while previously calculated
 * shares, snapshots and calculation metadata remain outside this migration's removal scope.
 */
export class AddInvoiceShareRounding1789516800000 implements MigrationInterface {
    name = "AddInvoiceShareRounding1789516800000";

    /**
     * Add enabled share rounding on an existing pool table through the supplied migration runner.
     * Observe column existence before conditional addition; only a newly introduced option marks CLOSED
     * pools for recalculation and increments their revisions. Return for an absent table, retain all saved
     * share/snapshot values, and propagate inspection/DDL/update errors without automatically recalculating.
     */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Observe introduction before addition so a retry cannot repeat the closed-pool revision update.
        if (!await tableExists(queryRunner, "event_invoice_pools")) return;
        const alreadyAdded = await columnExists(queryRunner, "event_invoice_pools", "round_up_shares");
        await addColumnIfNotExists(queryRunner, "event_invoice_pools", "round_up_shares", "tinyint", "NOT NULL DEFAULT 1");

        if (!alreadyAdded) {

            // Preserve settlement records and their original snapshot until an explicit calculation.
            await queryRunner.query("UPDATE `event_invoice_pools` SET `needs_recalculation` = 1, `calculation_revision` = `calculation_revision` + 1 WHERE `status` = 'CLOSED'");
        }
    }

    /**
     * Remove the rounding option only while every present value retains its enabled introduction default.
     * The supplied runner preflights null/nonunit choices before conditional removal from an existing table.
     * No preference is forced to true and no share is recalculated; revision and staleness fields keep their
     * current values, with refusal or database failure visible to the TypeORM caller.
     */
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
