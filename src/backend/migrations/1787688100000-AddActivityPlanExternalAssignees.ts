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
 * Adds Activity's stored opt-in for assigning Profiles outside the plan's ordinary participant set.
 * The historical flag defaults to disabled and is added only when the plan table exists. Reversal admits
 * only its reconstructible disabled value before removing the column, preserving any enabled policy.
 * TypeORM executes the schema step through its runner; actual external-assignment eligibility and
 * relationship checks remain in feature operations rather than this storage migration.
 */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {addColumnIfNotExists, assertMigrationRollbackPreservesData, dropColumnIfExists} from '../modules/database/utils/migrations/schemaCommands';
import {tableExists} from '../modules/database/utils/migrations/metadata';

const TABLE = "activity_plans";
const COLUMN = "allow_external_assignees";

/**
 * Owns the conditional allow_external_assignees column transition on Activity plans.
 * Its stable name retains the historical optional-table behavior and disabled default. Shared migration
 * helpers add/drop the field and enforce no-loss reversal; this class does not create assignments or
 * change any existing participant membership when the schema becomes available.
 */
export class AddActivityPlanExternalAssignees1787688100000 implements MigrationInterface {
    name = "AddActivityPlanExternalAssignees1787688100000";

    /**
     * Add Activity's disabled external-assignee flag through the supplied connected runner.
     * Return without DDL when activity_plans is absent; otherwise conditionally add nonnull tinyint storage
     * with default zero, retaining an already present column. No assignments or participant rows are changed,
     * and table inspection/addition failures propagate to TypeORM rather than being treated as absence.
     */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Preserve optional-table bootstrap and the original default for existing plans.
        if (!await tableExists(queryRunner, TABLE)) return;
        await addColumnIfNotExists(queryRunner, TABLE, COLUMN, "tinyint", "NOT NULL DEFAULT 0");
    }

    /**
     * Retire the external-assignee flag only when the existing plan table has no newer policy evidence.
     * The supplied runner returns for an absent table and otherwise rejects null or nonzero flag values
     * before conditional column removal. No enabled plan is silently disabled and no assignment is removed;
     * shared guard or DDL failures leave their actual migration error visible.
     */
    public async down(queryRunner: QueryRunner): Promise<void> {

        // Preserve optional-table bootstrap before dropping the added policy input.
        if (!await tableExists(queryRunner, TABLE)) return;
        await assertMigrationRollbackPreservesData(queryRunner, [
            {table: TABLE, column: COLUMN, predicate: '`allow_external_assignees` IS NULL OR `allow_external_assignees` <> 0',
                reason: 'enabled external assignment requires its policy setting'},
        ]);
        await dropColumnIfExists(queryRunner, TABLE, COLUMN);
    }
}
