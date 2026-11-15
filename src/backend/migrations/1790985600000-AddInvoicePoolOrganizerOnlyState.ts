/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 */

/**
 * Adds ORGANIZER_ONLY as an independent invoice-pool state while retaining OPEN/CLOSED history.
 * The migration changes existing enum vocabulary without opening participant submissions or calculating
 * a pool; finance operations interpret the new state. An already expanded or absent schema needs no
 * upgrade DDL. Reversal refuses any pool still using organizer-only access before restoring the prior
 * enum, preserving invoices, shares, snapshots and revision evidence rather than converting their meaning.
 */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {tableExists} from '../modules/database/utils/migrations/metadata';

/**
 * Owns the historical organizer-only invoice-pool enum extension under a stable TypeORM identity.
 * The supplied runner retains OPEN as the default and preserves current rows on upgrade. The reverse
 * path requires no remaining ORGANIZER_ONLY pool, leaving the intentional choice of another state to
 * feature operations rather than reopening submissions as an implicit downgrade side effect.
 */
export class AddInvoicePoolOrganizerOnlyState1790985600000 implements MigrationInterface {
    name = "AddInvoicePoolOrganizerOnlyState1790985600000";

    /**
     * Expand an existing invoice-pool status enum only when ORGANIZER_ONLY is not already present.
     * The supplied runner returns for an absent table or missing status metadata, otherwise executes the
     * frozen OPEN-default/nonnullable definition. No pool state or financial data is updated and no
     * participant-access grant is created here; inspection and DDL failures propagate through TypeORM.
     */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Bootstrap may already contain the final enum; missing tables follow the established migration pattern.
        if (!await tableExists(queryRunner, "event_invoice_pools")) return;
        const status = (await queryRunner.getTable("event_invoice_pools"))?.findColumnByName("status");
        if (!status) return;
        if (status.enum?.includes("ORGANIZER_ONLY")) return;

        // Append the new state while preserving the existing values and OPEN creation default.
        // This migration changes schema only; no submission access or financial data is rewritten.
        await queryRunner.query("ALTER TABLE `event_invoice_pools` MODIFY `status` enum('OPEN','CLOSED','ORGANIZER_ONLY') NOT NULL DEFAULT 'OPEN'");
    }

    /**
     * Restore OPEN/CLOSED vocabulary only after the supplied runner finds no organizer-only pool.
     * An absent table returns without work; a retained ORGANIZER_ONLY state rejects before ALTER so the
     * migration cannot silently reopen submissions or force calculation. Other records and financial evidence
     * remain unchanged, with the frozen earlier default and native database failure behavior preserved.
     */
    public async down(queryRunner: QueryRunner): Promise<void> {
        if (!await tableExists(queryRunner, "event_invoice_pools")) return;

        // Refuse to silently reopen participant submissions or calculate pools as a side effect of a downgrade.
        const [restricted] = await queryRunner.query("SELECT COUNT(*) AS count FROM `event_invoice_pools` WHERE `status` = 'ORGANIZER_ONLY'");
        if (Number(restricted.count) > 0) {
            throw new Error("Cannot remove the organizer-only invoice pool state while pools still use it. Open participant invoices or calculate and close those pools first.");
        }

        // Existing OPEN/CLOSED records and all their invoices, shares, snapshots, and revisions remain intact.
        await queryRunner.query("ALTER TABLE `event_invoice_pools` MODIFY `status` enum('OPEN','CLOSED') NOT NULL DEFAULT 'OPEN'");
    }
}
