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

/** Extend the historical invoice-pool distribution enum with nights-based calculation.
 * Rollback refuses distributions absent from the earlier enum without converting or recalculating saved settlements. */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {assertMigrationRollbackPreservesData} from '../modules/database/utils/migration-helper';

export class AddNightBasedInvoiceDist1785039317554 implements MigrationInterface {
    name = 'AddNightBasedInvoiceDist1785039317554'

    /** Permit the nights distribution while retaining equal distribution as the default. */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Keep existing distribution choices and the default while adding the third stored value.
        await queryRunner.query(`ALTER TABLE \`event_invoice_pools\`
            CHANGE \`distribution_method\` \`distribution_method\` enum ('EQUAL', 'TIME_BASED', 'NIGHTS') NOT NULL DEFAULT 'EQUAL'`);
    }

    /** Restore the earlier two-choice enum without changing the historical SQL transition. */
    public async down(queryRunner: QueryRunner): Promise<void> {

        // Explicit admission avoids driver/SQL-mode dependent coercion when narrowing a populated enum.
        await assertMigrationRollbackPreservesData(queryRunner, [
            {table: 'event_invoice_pools', column: 'distribution_method',
                predicate: "`distribution_method` IS NULL OR BINARY `distribution_method` NOT IN ('EQUAL', 'TIME_BASED')",
                reason: 'saved distribution methods require the expanded enum'},
        ]);

        await queryRunner.query(`ALTER TABLE \`event_invoice_pools\`
            CHANGE \`distribution_method\` \`distribution_method\` enum ('EQUAL', 'TIME_BASED') NOT NULL DEFAULT 'EQUAL'`);
    }

}
