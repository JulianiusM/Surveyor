/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 */

/**
 * Widens the declared Activity, Drivers, Packing, Survey and dietary free-text storage fields.
 * The frozen inventory distinguishes TEXT descriptions from varchar(4000) dietary additional information;
 * it does not define a universal input-validation limit for those feature operations. Only present
 * columns are altered and nullable values remain representable. Reversal checks every present owner for
 * content exceeding 255 characters before narrowing any column, preserving long text rather than truncating it.
 */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {columnExists} from '../modules/database/utils/migrations/metadata';

const columns = [
    {table: "activity_roles", column: "description", type: "text"},
    {table: "activity_slots", column: "description", type: "text"},
    {table: "drivers_items", column: "description", type: "text"},
    {table: "packing_items", column: "description", type: "text"},
    {table: "survey_combinations", column: "description", type: "text"},
    {table: "event_registration_dietary", column: "additional_info", type: "varchar(4000)"},
];

/**
 * Owns the historical free-text widening and complete-before-DDL downgrade admission.
 * TypeORM supplies the runner; the local inventory retains each field's target type independently of
 * current entities or API validators. The down path restores nullable varchar(255) only when all affected
 * values fit, without clearing text or relying on rollback of already committed schema statements.
 */
export class IncreaseFreeTextLimits1789776000000 implements MigrationInterface {
    name = "IncreaseFreeTextLimits1789776000000";

    /**
     * Widen only the inventory's existing columns to their declared nullable TEXT or varchar(4000) type.
     * The supplied runner skips absent columns and executes explicit ALTER statements in frozen order.
     * No form limit, label or text normalization is introduced here; saved values are not explicitly updated,
     * and native conversion/DDL errors remain visible rather than triggering an automatic truncation repair.
     */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Absent feature tables/columns are left alone; the inventory owns which
        // historical varchar fields receive the wider storage type.
        for (const {table, column, type} of columns) {
            if (!await columnExists(queryRunner, table, column)) continue;
            await queryRunner.query(`ALTER TABLE \`${table}\` MODIFY \`${column}\` ${type} NULL`);
        }
    }

    /**
     * Restore nullable varchar(255) after every present affected column passes the full length preflight.
     * Use the supplied runner to look for CHAR_LENGTH above 255 across the whole inventory before issuing
     * any narrowing ALTER. Missing columns are skipped in both phases; long content rejects without deletion
     * or truncation, and a later DDL failure retains the database's actual partial-schema outcome.
     */
    public async down(queryRunner: QueryRunner): Promise<void> {

        // MariaDB DDL commits implicitly. Check every column before narrowing any of them.
        for (const {table, column} of columns) {
            if (!await columnExists(queryRunner, table, column)) continue;
            const rows = await queryRunner.query(
                `SELECT 1 FROM \`${table}\` WHERE CHAR_LENGTH(\`${column}\`) > 255 LIMIT 1`,
            );
            if (rows.length) {
                throw new Error(`Cannot revert free-text limits: ${table}.${column} contains more than 255 characters. Preserve the longer content and use a compatible application version.`);
            }
        }

        // Every present field passed before this first narrowing statement; no saved content is shortened by a backfill.
        for (const {table, column} of columns) {
            if (!await columnExists(queryRunner, table, column)) continue;
            await queryRunner.query(`ALTER TABLE \`${table}\` MODIFY \`${column}\` varchar(255) NULL`);
        }
    }
}
