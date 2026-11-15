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
 * Adds invoice-review corrections, rejection explanation and the historical REJECTED status.
 * Original invoice amount/description fields remain separate from optional corrected values; this schema
 * step does not approve, reject or recalculate an invoice itself. Reversal preflights retained status and
 * all retiring correction/rejection fields before its historical update/enum/drop sequence. Optional-table
 * handling supports the existing migration bootstrap without importing a live invoice enum definition.
 */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {addColumnIfNotExists, assertMigrationRollbackPreservesData, dropColumnIfExists} from '../modules/database/utils/migrations/schemaCommands';
import {tableExists} from '../modules/database/utils/migrations/metadata';

const TABLE = "event_invoices";

/**
 * Owns the historical invoice correction/rejection storage transition under its fixed TypeORM name.
 * The runner adds nullable evidence fields before expanding review vocabulary. Its reverse path refuses
 * nonrepresentable states or evidence, proving the older REJECTED-to-NEW statement affects no rows
 * rather than using that statement to erase a real review decision.
 */
export class AddInvoiceReviewHistory1787875200000 implements MigrationInterface {
    name = "AddInvoiceReviewHistory1787875200000";

    /**
     * Add corrected amount/description and rejection-reason columns before expanding the invoice status enum.
     * The supplied runner returns for an absent invoice table, conditionally adds nullable correction evidence
     * and retains NEW as the default while adding REJECTED in the recorded enum order. Original amounts,
     * descriptions and statuses are not explicitly rewritten; storage or DDL failures propagate.
     */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Retain the absent-table guard; add nullable original-preserving corrections before expanding review states.
        if (!await tableExists(queryRunner, TABLE)) return;

        await addColumnIfNotExists(queryRunner, TABLE, "corrected_amount", "decimal(10,2)", "NULL");
        await addColumnIfNotExists(queryRunner, TABLE, "corrected_description", "text", "NULL");
        await addColumnIfNotExists(queryRunner, TABLE, "rejection_reason", "text", "NULL");

        // The new review state becomes representable after its optional correction/rejection evidence fields exist.
        await queryRunner.query(`ALTER TABLE \`${TABLE}\`
            CHANGE \`status\` \`status\` enum ('NEW', 'APPROVED', 'REJECTED', 'CLOSED') NOT NULL DEFAULT 'NEW'`);
    }

    /**
     * Restore the earlier invoice vocabulary only when all states and correction evidence remain representable.
     * Use the supplied runner to preflight status and all three retiring fields before any mutation. The
     * historical rejected-to-new update is then empty, followed by enum contraction and reverse field removal;
     * real rejected invoices or retained correction/reason values reject instead of being overwritten.
     */
    public async down(queryRunner: QueryRunner): Promise<void> {

        // Inspect every retiring field before any status update or enum contraction.
        if (!await tableExists(queryRunner, TABLE)) return;
        await assertMigrationRollbackPreservesData(queryRunner, [
            {table: TABLE, column: 'status', predicate: "`status` IS NULL OR BINARY `status` NOT IN ('NEW', 'APPROVED', 'CLOSED')",
                reason: 'saved invoice review states require the expanded enum'},
            ...['corrected_amount', 'corrected_description', 'rejection_reason'].map(column => ({
                table: TABLE, column, predicate: `\`${column}\` IS NOT NULL`,
                reason: 'saved invoice correction or rejection evidence requires this schema',
            })),
        ]);

        // Admission proves that the historical rejected-to-new update changes no rows.
        await queryRunner.query(`UPDATE \`${TABLE}\` SET \`status\` = 'NEW' WHERE \`status\` = 'REJECTED'`);
        await queryRunner.query(`ALTER TABLE \`${TABLE}\`
            CHANGE \`status\` \`status\` enum ('NEW', 'APPROVED', 'CLOSED') NOT NULL DEFAULT 'NEW'`);
        await dropColumnIfExists(queryRunner, TABLE, "rejection_reason");
        await dropColumnIfExists(queryRunner, TABLE, "corrected_description");
        await dropColumnIfExists(queryRunner, TABLE, "corrected_amount");
    }
}
