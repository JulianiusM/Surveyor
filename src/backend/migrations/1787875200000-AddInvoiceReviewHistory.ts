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

/** Add invoice correction/rejection evidence and the historical rejected status.
 * Rollback refuses rejected states and correction evidence that the earlier schema cannot retain. */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {
    addColumnIfNotExists, assertMigrationRollbackPreservesData, dropColumnIfExists, tableExists,
} from '../modules/database/utils/migration-helper';

const TABLE = "event_invoices";

export class AddInvoiceReviewHistory1787875200000 implements MigrationInterface {
    name = "AddInvoiceReviewHistory1787875200000";

    /** Add correction fields and expand the existing invoice status enum. */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Retain the absent-table guard; add nullable original-preserving corrections before expanding review states.
        if (!await tableExists(queryRunner, TABLE)) return;

        await addColumnIfNotExists(queryRunner, TABLE, "corrected_amount", "decimal(10,2)", "NULL");
        await addColumnIfNotExists(queryRunner, TABLE, "corrected_description", "text", "NULL");
        await addColumnIfNotExists(queryRunner, TABLE, "rejection_reason", "text", "NULL");
        await queryRunner.query(`ALTER TABLE \`${TABLE}\`
            CHANGE \`status\` \`status\` enum ('NEW', 'APPROVED', 'REJECTED', 'CLOSED') NOT NULL DEFAULT 'NEW'`);
    }

    /** Restore the older schema only when all invoice states and evidence remain representable. */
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
