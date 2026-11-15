/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 */

/**
 * Extends retained invoice review vocabulary with RETRACTED without deleting invoice history.
 * The upgrade changes only an existing status column whose enum has not already acquired that value.
 * Reversal refuses while any invoice still uses RETRACTED, then restores the frozen earlier vocabulary.
 * The finance feature owns retraction admission, settlement effects and user wording; this migration
 * performs no command replay, status conversion or financial recalculation.
 */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {tableExists} from '../modules/database/utils/migrations/metadata';

/**
 * Owns the historical invoice-status enum extension for retained retraction history.
 * Its stable TypeORM identity preserves the NEW default and prior status spelling. The supplied runner
 * keeps optional-table/already-expanded upgrade behavior, while reversal protects stored retractions
 * rather than coercing them into another review state.
 */
export class AddInvoiceRetraction1789689600000 implements MigrationInterface {
    name = "AddInvoiceRetraction1789689600000";

    /**
     * Append RETRACTED to an existing invoice status enum through the supplied migration runner.
     * Return for an absent table, missing status metadata or an enum already containing RETRACTED. Otherwise
     * execute the frozen nonnull NEW-default definition without changing any saved invoice state or amount;
     * inspection/DDL errors propagate rather than becoming an apparent successful retraction.
     */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Existing current-schema bootstrap needs no enum replacement; missing metadata retains the historical no-op.
        if (!await tableExists(queryRunner, "event_invoices")) return;
        const status = (await queryRunner.getTable("event_invoices"))?.findColumnByName("status");
        if (!status || status.enum?.includes("RETRACTED")) return;

        // Vocabulary expansion leaves all retained financial rows at their original status.
        await queryRunner.query("ALTER TABLE `event_invoices` MODIFY `status` enum('NEW','APPROVED','REJECTED','CLOSED','RETRACTED') NOT NULL DEFAULT 'NEW'");
    }

    /**
     * Restore the earlier invoice enum only after the supplied runner finds no RETRACTED row.
     * Return for an absent table; otherwise query retained retraction history and reject before ALTER when
     * any exists. The method neither clears that history nor recalculates invoices, and the original four
     * status values/default are restored only after admission with native database failures preserved.
     */
    public async down(queryRunner: QueryRunner): Promise<void> {
        if (!await tableExists(queryRunner, "event_invoices")) return;

        // MariaDB enum narrowing would discard the meaning of retained history;
        // fail before DDL instead of coercing or deleting those invoices.
        const [retracted] = await queryRunner.query("SELECT COUNT(*) AS count FROM `event_invoices` WHERE `status` = 'RETRACTED'");
        if (Number(retracted.count) > 0) {
            throw new Error("Cannot revert invoice retraction while retracted invoices exist. Preserve their history and use a compatible application version.");
        }
        await queryRunner.query("ALTER TABLE `event_invoices` MODIFY `status` enum('NEW','APPROVED','REJECTED','CLOSED') NOT NULL DEFAULT 'NEW'");
    }
}
