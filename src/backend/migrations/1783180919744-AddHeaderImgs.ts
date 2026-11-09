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

import {MigrationInterface, QueryRunner} from 'typeorm';
import {addColumnIfNotExists, assertMigrationRollbackPreservesData, dropColumnIfExists} from '../modules/database/utils/migration-helper';

export class AddHeaderImgs1783180919744 implements MigrationInterface {
    name = 'AddHeaderImgs1783180919744'

    /** Add optional header storage to the five existing entity roots. */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Keep the historical table order; conditional addition also tolerates a
        // column already installed by an earlier schema preparation.
        const tables = [
            "drivers_lists",
            "packing_lists",
            "events",
            "activity_plans",
            "surveys",
        ];

        for (const table of tables) {
            await addColumnIfNotExists(queryRunner, table, "header_img", "varchar(255)", "NULL");
        }
    }

    /** Remove unused header columns only when every feature root can retain all saved data. */
    public async down(queryRunner: QueryRunner): Promise<void> {

        // Check every root before the first drop; a later populated feature must not leave a partially reversed schema.
        const tables = [
            "surveys",
            "activity_plans",
            "events",
            "packing_lists",
            "drivers_lists",
        ];

        await assertMigrationRollbackPreservesData(queryRunner, tables.map(table => ({
            table, column: 'header_img', predicate: '`header_img` IS NOT NULL',
            reason: 'saved header references require this schema',
        })));

        for (const table of tables) {
            await dropColumnIfExists(queryRunner, table, "header_img");
        }
    }
}
