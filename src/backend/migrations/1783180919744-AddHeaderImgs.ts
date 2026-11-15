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
 * Adds stored header-image references to the five existing resource roots used by shared header presentation.
 * The upgrade conditionally adds nullable path columns, preserving existing roots and any already prepared
 * column. Reversal checks every affected root for retained header values before dropping any column.
 * This historical schema migration performs no upload, filesystem cleanup or content validation; TypeORM
 * loads it through the generated migration registry and the settings-aware operational wrapper.
 */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {addColumnIfNotExists, assertMigrationRollbackPreservesData, dropColumnIfExists} from '../modules/database/utils/migrations/schemaCommands';

/**
 * Owns the historical header_img schema transition for Drivers, Packing, Event, Activity and Survey roots.
 * Its stable TypeORM name and table order describe one upgrade/reversal, while shared migration guards
 * provide conditional schema access and no-loss admission. Header bytes and their feature lifecycle remain
 * outside this class; a populated reference prevents reversal rather than being cleared to fit older code.
 */
export class AddHeaderImgs1783180919744 implements MigrationInterface {
    name = 'AddHeaderImgs1783180919744'

    /**
     * Add nullable varchar(255) header_img columns to the five roots using the supplied migration runner.
     * Visit the historical table order and delegate conditional addition so a column prepared earlier is retained.
     * No saved row or image file is copied or deleted, and existing column definitions are not normalized here.
     * Schema/helper failures propagate; the method does not certify that earlier DDL was rolled back.
     */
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

        // Conditional additions preserve any header column already prepared by the documented schema bootstrap.
        for (const table of tables) {
            await addColumnIfNotExists(queryRunner, table, "header_img", "varchar(255)", "NULL");
        }
    }

    /**
     * Retire the five header_img columns only after the supplied runner proves every present value is null.
     * Preflight the complete reverse-order table list before the first drop so a later populated root cannot
     * produce a partially admitted reversal. Conditional drops then remove unused storage without filesystem
     * work; retained references or database errors reject rather than discard user state.
     */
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

        // Every retained root has passed admission; remove only the now-unused path storage in historical reverse order.
        for (const table of tables) {
            await dropColumnIfExists(queryRunner, table, "header_img");
        }
    }
}
