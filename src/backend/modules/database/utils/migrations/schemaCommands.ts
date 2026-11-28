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
 * Owns migration-authored schema commands and table metadata cleanup. Existence guards use the same runner as
 * their DDL. Physical column rendering and FK-reference admission stay in sibling modules.
 */

import type {QueryRunner} from 'typeorm';
import {migrationIdentifier} from './columns';
import {columnExists, tableExists} from './metadata';

/**
 * Build the configured TypeORM metadata-table path for this runner's generated-column bookkeeping.
 * Quote the optional configured database and metadata table as separate identifiers, escaping embedded backticks while preserving literal punctuation.
 * Return SQL path text without changing the selected historical schema or issuing a metadata write.
 */
function migrationMetadataPath(queryRunner: QueryRunner): string {

    // Native bookkeeping uses the configured metadata-table database, which
    // remains distinct from the generated column's selected historical schema.
    const options = queryRunner.dataSource.options;
    const database = 'database' in options && typeof options.database === 'string' ? options.database : undefined;
    return [...(database ? [database] : []), queryRunner.dataSource.metadataTableName]
        .map(part => `\`${part.replaceAll('`', '``')}\``).join('.');
}

/**
 * Drop the named migration-owned table using its actual current metadata and established FK, index, then table order.
 * Require the table, retain native generated-column bookkeeping cleanup and use the same selected schema/configured metadata owner.
 * Each DDL may commit before a later failure; return only after cleanup, without substituting one atomic DROP or inferring data-loss authorization.
 */
export async function dropMigrationTable(queryRunner: QueryRunner, name: string): Promise<void> {

    // Public getTable reloads physical metadata, including after earlier raw DDL;
    // no cached pre-migration dependency list supplies authority for these drops.
    const table = await queryRunner.getTable(name);
    if (!table) throw new Error(`Missing migration table ${name}`);
    const generated = table.columns.filter(column => column.generatedType);
    const schema = generated.length ? await queryRunner.getCurrentDatabase() : undefined;

    // These separate writes preserve the native drop's committed DDL prefix;
    // replacing it with one DROP TABLE would change partial-failure behavior.
    for (const key of table.foreignKeys) await dropFkConstraint(queryRunner, name, key.name!);
    for (const index of table.indices) {
        await queryRunner.query(`DROP INDEX \`${index.name}\` ON ${migrationIdentifier(name)}`);
    }
    await queryRunner.query(`DROP TABLE ${migrationIdentifier(name)}`);

    // Only generated columns require ORM bookkeeping; the migration's own
    // tables have none, but already-present schema still keeps this old cleanup.
    if (generated.length) {
        for (const column of generated) {
            await queryRunner.query(`DELETE FROM ${migrationMetadataPath(queryRunner)} WHERE \`type\` = ? AND \`name\` = ?
                ${schema ? 'AND `schema` = ?' : ''} AND \`table\` = ?`,
                ['GENERATED_COLUMN', column.name, ...(schema ? [schema] : []), name]);
        }
    }
}

/**
 * Execute the migration-authored ADD COLUMN for table/column using its declared type and optional parameter text.
 * Return the same runner's native query result or rejection; definition fragments remain trusted migration input rather than request values.
 * This unconditional command performs no existence, compatibility or retained-data admission and preserves native DDL commit behavior.
 */
export async function addColumn(queryRunner: QueryRunner, table: string, column: string, type: string, params: string = '') {
    return await queryRunner.query(`ALTER TABLE \`${table}\`
        ADD \`${column}\` ${type} ${params}`);
}

/**
 * Add the supplied migration-authored column definition only when selected-schema metadata reports it absent.
 * Use the same runner for the existence check and existing ADD command, forwarding optional parameter text unchanged.
 * Return its query result or undefined for an existing column; no shape repair, alternate schema or failure retry is introduced.
 */
export async function addColumnIfNotExists(queryRunner: QueryRunner, table: string, column: string, type: string, params?: string) {

    // Reuse this same runner for the existence check and the existing DDL operation.
    if (!await columnExists(queryRunner, table, column)) {
        return await addColumn(queryRunner, table, column, type, params);
    }
}

/**
 * Execute the migration-selected DROP COLUMN on table through the supplied runner.
 * Return the native query result or rejection with its existing implicit-commit behavior.
 * The caller owns the disposition of removed values and any necessary dependency checks.
 */
export async function dropColumn(queryRunner: QueryRunner, table: string, column: string) {
    return await queryRunner.query(`ALTER TABLE \`${table}\`
        DROP COLUMN \`${column}\``);
}

/**
 * Drop the migration-selected column only when this runner's selected-schema metadata reports it present.
 * Retain the same-runner check followed by the existing DROP, returning its result or undefined when absent.
 * The caller owns the disposition of removed values and any necessary dependency checks.
 */
export async function dropColumnIfExists(queryRunner: QueryRunner, table: string, column: string) {

    // An absent column remains a no-op rather than an unconditional DDL failure.
    if (await columnExists(queryRunner, table, column)) {
        return await dropColumn(queryRunner, table, column);
    }
}

/**
 * Execute the migration-selected DROP FOREIGN KEY for the named constraint on table.
 * Return the same runner's native ALTER result or rejection, preserving its existing DDL commit behavior.
 * The caller owns existence, dependency and retained-reference decisions; this unconditional primitive does not delete rows or select another schema.
 */
export async function dropFkConstraint(queryRunner: QueryRunner, table: string, constraint: string) {
    return await queryRunner.query(`ALTER TABLE \`${table}\`
        DROP FOREIGN KEY \`${constraint}\``);
}
