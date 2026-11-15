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
 * Introduces Activity plan stay-duration rules used to map stay days to required shift counts.
 * The upgrade creates/completes the historical table, installs its per-plan/day unique key and adds the
 * plan reference when the parent exists and no matching reference is installed. Child UUID storage is
 * aligned with actual parent metadata before that missing FK is created. Reversal refuses any saved rule
 * before dropping the table; requirement calculation and form admission remain with the Activity feature.
 */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {
    addColumnIfNotExists, assertMigrationRollbackPreservesData, createConstraintIfNotExists,
    createUniqueIndexIfNotExists
} from '../modules/database/utils/migrations/schemaCommands';
import {getMigrationColumnEncoding, migrationUuidStorageDefinition} from '../modules/database/utils/migrations/columns';
import {tableExists} from '../modules/database/utils/migrations/metadata';
import type {MigrationCountRow} from '../../types/server/MigrationTypes';

const TABLE = "activity_plan_stay_requirements";
const PLAN_TABLE = "activity_plans";

/**
 * Align the stay-rule entity_id column with the actual Activity plan ID storage read through queryRunner.
 * Require parent metadata and reuse the shared validated UUID/text/binary definition, including text
 * charset/collation, before issuing the historical required-column ALTER. Missing or unsupported metadata
 * throws; this helper does not add the FK, reinterpret identifiers or copy primary/default attributes.
 */
async function alignEntityIdWithActivityPlan(queryRunner: QueryRunner): Promise<void> {
    const planId = await getMigrationColumnEncoding(queryRunner, PLAN_TABLE, 'id');
    if (!planId) throw new Error('Activity plan ID metadata is missing');
    const definition = migrationUuidStorageDefinition(planId, 'Activity plan');

    // Keep the historical unconditional alignment and required child column.
    await queryRunner.query(`ALTER TABLE \`${TABLE}\`
        MODIFY \`entity_id\` ${definition} NOT NULL`);
}

/**
 * Owns historical stay-rule table creation, conditional completion and guarded retirement.
 * The stable migration identity preserves integer row keys, microsecond tracking, required counts and
 * plan/day uniqueness. The supplied runner retains actual parent UUID encoding and cascading reference
 * behavior; this class neither invents stay rules nor derives required shifts from current registrations.
 */
export class AddActivityPlanStayRequirements1787688000000 implements MigrationInterface {
    name = "AddActivityPlanStayRequirements1787688000000";

    /**
     * Create or conditionally complete the stay-rule table using the supplied migration runner.
     * Add missing historical columns, inspect installed plan references, align child storage only for an
     * existing parent with no matching FK, then ensure per-plan/day uniqueness and that missing cascade.
     * Existing rows are not backfilled or recalculated; helper/DDL failures propagate and partial DDL may remain.
     */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Create the historical owner shape when absent; the conditional additions below complete interrupted setup.
        await queryRunner.query(`CREATE TABLE IF NOT EXISTS \`${TABLE}\` (
            \`id\` int NOT NULL AUTO_INCREMENT,
            \`stay_days\` smallint NOT NULL,
            \`required_shifts\` smallint NOT NULL,
            \`entity_id\` varchar(36) NOT NULL,
            \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
            \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
            PRIMARY KEY (\`id\`)
        ) ENGINE=InnoDB`);

        // Conditionally add missing historical columns; existing rows and later index/FK requirements
        // retain their own DDL constraints.
        await addColumnIfNotExists(queryRunner, TABLE, "id", "int", "NOT NULL AUTO_INCREMENT PRIMARY KEY FIRST");
        await addColumnIfNotExists(queryRunner, TABLE, "stay_days", "smallint", "NOT NULL");
        await addColumnIfNotExists(queryRunner, TABLE, "required_shifts", "smallint", "NOT NULL");
        await addColumnIfNotExists(queryRunner, TABLE, "entity_id", "varchar(36)", "NOT NULL");
        await addColumnIfNotExists(queryRunner, TABLE, "created_at", "timestamp(6)", "NOT NULL DEFAULT CURRENT_TIMESTAMP(6)");
        await addColumnIfNotExists(
            queryRunner,
            TABLE,
            "updated_at",
            "timestamp(6)",
            "NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)",
        );

        // Existing parent references preserve their installed encoding; only a missing relation needs storage alignment.
        const existingPlanForeignKeys: Array<MigrationCountRow> = await queryRunner.query(`
            SELECT COUNT(*) AS count
            FROM information_schema.KEY_COLUMN_USAGE
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = ?
              AND COLUMN_NAME = 'entity_id'
              AND REFERENCED_TABLE_NAME = '${PLAN_TABLE}'
              AND REFERENCED_COLUMN_NAME = 'id'
        `, [TABLE]);

        const hasPlanTable = await tableExists(queryRunner, PLAN_TABLE);
        const hasPlanForeignKey = Number(existingPlanForeignKeys[0]?.count ?? 0) > 0;
        if (hasPlanTable && !hasPlanForeignKey) {
            await alignEntityIdWithActivityPlan(queryRunner);
        }

        // Rule uniqueness belongs to the plan/day pair independently of whether the optional parent table is present.
        await createUniqueIndexIfNotExists(
            queryRunner,
            TABLE,
            "uk_activity_plan_stay_days",
            "\`entity_id\`, \`stay_days\`",
        );

        if (hasPlanTable && !hasPlanForeignKey) {
            await createConstraintIfNotExists(
                queryRunner,
                TABLE,
                "fk_activity_plan_stay_requirement_plan",
                "FOREIGN KEY (`entity_id`) REFERENCES `activity_plans` (`id`) ON DELETE CASCADE ON UPDATE CASCADE",
            );
        }
    }

    /**
     * Remove the stay-rule table only after the supplied runner proves no saved requirement row remains.
     * The shared no-loss guard checks the complete present table before DROP TABLE IF EXISTS, preserving
     * rows rather than deleting them to fit the predecessor. An absent table is tolerated by the schema
     * helpers; no Activity plan, registration or computed requirement is changed by this reversal.
     */
    public async down(queryRunner: QueryRunner): Promise<void> {

        // The predecessor has no representation for these rules; refuse before dropping their owner table.
        await assertMigrationRollbackPreservesData(queryRunner, [
            {table: TABLE, predicate: '1 = 1', reason: 'saved stay requirements require their owner table'},
        ]);
        await queryRunner.query(`DROP TABLE IF EXISTS \`${TABLE}\``);
    }
}
