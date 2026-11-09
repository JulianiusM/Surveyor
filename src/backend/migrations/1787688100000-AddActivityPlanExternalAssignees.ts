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

/** Add the historical Activity external-assignee policy flag with its disabled default.
 * The migration changes storage only; current Activity operations interpret and enforce eligibility. */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {
    addColumnIfNotExists, assertMigrationRollbackPreservesData, dropColumnIfExists, tableExists,
} from '../modules/database/utils/migration-helper';

const TABLE = "activity_plans";
const COLUMN = "allow_external_assignees";

export class AddActivityPlanExternalAssignees1787688100000 implements MigrationInterface {
    name = "AddActivityPlanExternalAssignees1787688100000";

    /** Add the default-disabled flag only when the Activity table exists. */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Preserve optional-table bootstrap and the original default for existing plans.
        if (!await tableExists(queryRunner, TABLE)) return;
        await addColumnIfNotExists(queryRunner, TABLE, COLUMN, "tinyint", "NOT NULL DEFAULT 0");
    }

    /** Remove the historical external-assignee flag from an existing Activity table. */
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
