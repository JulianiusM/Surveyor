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
 * Extends the historical Event invoice-pool distribution vocabulary with nights-based allocation.
 * The schema retains EQUAL as its default alongside existing TIME_BASED values; financial calculation
 * and settlement creation stay with the invoice feature. Reversal admits only values representable by
 * the earlier two-choice enum and never recalculates saved pools to make them fit. TypeORM invokes this
 * frozen explicit DDL through the normal migration registry and settings-aware wrapper.
 */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {assertMigrationRollbackPreservesData} from '../modules/database/utils/migrations/schemaCommands';

/**
 * Owns the invoice-pool distribution enum transition that first permits NIGHTS.
 * Its stable identity keeps historical enum spelling/defaults separate from current runtime definitions.
 * The migration runner executes the supplied schema statements, while the shared rollback guard refuses
 * nonrepresentable stored distributions before narrowing can coerce or discard them.
 */
export class AddNightBasedInvoiceDist1785039317554 implements MigrationInterface {
    name = 'AddNightBasedInvoiceDist1785039317554'

    /**
     * Expand distribution_method to EQUAL, TIME_BASED and NIGHTS using the supplied connected runner.
     * Preserve the nonnull column and EQUAL default without changing existing pool choices or recalculating
     * shares. This permits later feature writes to store nights-based intent but supplies no eligibility
     * decision itself; database DDL failures propagate through the migration workflow.
     */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Keep existing distribution choices and the default while adding the third stored value.
        await queryRunner.query(`ALTER TABLE \`event_invoice_pools\`
            CHANGE \`distribution_method\` \`distribution_method\` enum ('EQUAL', 'TIME_BASED', 'NIGHTS') NOT NULL DEFAULT 'EQUAL'`);
    }

    /**
     * Narrow distribution_method to its earlier two values after an explicit retained-data check.
     * The supplied runner rejects null or exact non-EQUAL/non-TIME_BASED evidence before issuing ALTER TABLE,
     * so SQL-mode coercion cannot silently convert NIGHTS pools. Preserve the historical nonnull/default DDL;
     * no pool is rewritten and guard/database failures remain visible to the migration caller.
     */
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
