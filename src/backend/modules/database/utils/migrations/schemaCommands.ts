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
 * Owns migration-authored schema commands, generated-column bookkeeping and retained-data rollback preflight.
 * Generic existence wrappers retain their current same-runner check/write order and native DDL failure/implicit-commit
 * behavior. Before a caller's rollback DDL, the separate supplied preservation predicates can refuse incompatible data;
 * this owner does not infer that passing them grants permission to discard other evidence. Physical column rendering
 * and complete FK-reference admission stay in sibling owners; importing this file starts no migration or SQL operation.
 */

import type {QueryRunner, Table, TableColumn} from 'typeorm';
import type {MigrationRollbackCheck} from '../../../../../types/server/MigrationTypes';
import {migrationIdentifier} from './columns';
import {columnExists, tableExists, constraintExists, indexExists} from './metadata';

/**
 * Refuse a caller's rollback before any write when the supplied historical predicates find evidence its older schema cannot represent.
 * Skip absent optional tables/columns, require every declared comparison column, and probe each nonempty bound predicate for one counterexample.
 * Resolve only after all checks, or throw with the supplied reason; this read-only preflight neither rewrites defaults nor authorizes discarding other data.
 */
export async function assertMigrationRollbackPreservesData(queryRunner: QueryRunner,
    checks: readonly MigrationRollbackCheck[]): Promise<void> {
    for (const check of checks) {

        // Missing optional historical tables/columns have no value to lose; partial comparison sources must be complete.
        const table = migrationIdentifier(check.table);
        if (check.column) migrationIdentifier(check.column);
        if (!await tableExists(queryRunner, check.table)) continue;
        if (check.column && !await columnExists(queryRunner, check.table, check.column)) continue;
        for (const dependency of check.dependencies ?? []) {
            migrationIdentifier(dependency);
            if (!await columnExists(queryRunner, check.table, dependency)) {
                throw new Error(`Cannot revert ${check.table}: missing preservation source ${dependency}`);
            }
        }

        // A single retained counterexample is enough to refuse. Values stay parameterized and all source rows stay untouched.
        if (!check.predicate.trim()) throw new Error('A migration preservation predicate is required');
        const rows = await queryRunner.query(`SELECT 1 FROM ${table} WHERE ${check.predicate} LIMIT 1`,
            [...check.parameters ?? []]);
        if (rows.length) throw new Error(`Cannot revert ${check.table}: ${check.reason}; preserve the data and use a compatible version or paired restore`);
    }
}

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
 * Record a generated column in TypeORM bookkeeping after the caller's native ADD/CREATE DDL.
 * Resolve the historical table and schema on queryRunner, then insert its generated expression into the configured metadata table.
 * Undefined optional schema/expression values retain database defaults; the caller chooses when recording is required and failures propagate after prior DDL.
 */
export async function recordMigrationGeneratedColumn(queryRunner: QueryRunner, table: Table | string,
    column: TableColumn): Promise<void> {

    // Resolve the same historical target rather than recording an entity name
    // from today's application metadata or inventing another schema owner.
    const target = queryRunner.dataSource.driver.parseTableName(table);
    const schema = target.database ?? await queryRunner.getCurrentDatabase();
    const schemaValue = schema === undefined ? 'DEFAULT' : '?';
    const expressionValue = column.asExpression === undefined ? 'DEFAULT' : '?';
    await queryRunner.query(`INSERT INTO ${migrationMetadataPath(queryRunner)}
        (\`database\`, \`schema\`, \`table\`, \`type\`, \`name\`, \`value\`)
        VALUES (DEFAULT, ${schemaValue}, ?, ?, ?, ${expressionValue})`,
        [...(schema === undefined ? [] : [schema]), target.tableName, 'GENERATED_COLUMN', column.name,
        ...(column.asExpression === undefined ? [] : [column.asExpression])]);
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
 * The caller must prove retention/dependency safety first; this unconditional command performs no existence or data-loss preflight.
 */
export async function dropColumn(queryRunner: QueryRunner, table: string, column: string) {
    return await queryRunner.query(`ALTER TABLE \`${table}\`
        DROP COLUMN \`${column}\``);
}

/**
 * Drop the migration-selected column only when this runner's selected-schema metadata reports it present.
 * Retain the same-runner check followed by the existing DROP, returning its result or undefined when absent.
 * This idempotent guard does not prove safe data loss or replace the caller's rollback-preservation and dependency checks.
 */
export async function dropColumnIfExists(queryRunner: QueryRunner, table: string, column: string) {

    // An absent column remains a no-op rather than an unconditional DDL failure.
    if (await columnExists(queryRunner, table, column)) {
        return await dropColumn(queryRunner, table, column);
    }
}

/**
 * Execute the supplied migration-authored named constraint definition on table.
 * Return queryRunner's native ALTER result or rejection, retaining the caller's definition text and operation order.
 * This unconditional primitive does not inspect name ownership, existing mappings or row validity before the database applies its own rules.
 */
export async function createConstraint(queryRunner: QueryRunner, table: string, constraint: string, definition: string) {
    return await queryRunner.query(`ALTER TABLE \`${table}\`
        ADD CONSTRAINT \`${constraint}\` ${definition}`);
}

/**
 * Create the supplied migration-authored named constraint only when its selected-schema metadata entry is absent.
 * Check and execute through the same runner, returning the native result or undefined for an existing name.
 * An existing name is not validated for mapping compatibility here; callers own that admission and any retained-data proof.
 */
export async function createConstraintIfNotExists(queryRunner: QueryRunner, table: string, constraint: string, definition: string) {

    // Definition text is owned by the migration; this helper changes no validation policy.
    if (!await constraintExists(queryRunner, table, constraint)) {
        return await createConstraint(queryRunner, table, constraint, definition);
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

/**
 * Drop the supplied migration-selected FK only when the same connection reports its named constraint present.
 * Retain the existing metadata check followed by DROP FOREIGN KEY and return its result, or undefined when absent.
 * The guard does not prove constraint kind or authorize changed lifetimes; caller decisions and native errors remain unchanged.
 */
export async function dropFkConstraintIfExists(queryRunner: QueryRunner, table: string, constraint: string) {

    // The guard and DDL use the same runner and retain the caller's operation order.
    if (await constraintExists(queryRunner, table, constraint)) {
        return await dropFkConstraint(queryRunner, table, constraint);
    }
}

/**
 * Create the supplied nonunique migration index only when its name is absent on table in the selected schema.
 * Retain the same-runner check and migration-authored columns expression, returning the native CREATE result or undefined.
 * Existing index shape is left unchanged; callers separately admit compatibility, and database/index failures propagate.
 */
export async function createIndexIfNotExists(queryRunner: QueryRunner, table: string, index: string, columns: string) {

    // Identifiers/column expressions remain migration-authored; existing indexes are retained.
    if (!await indexExists(queryRunner, table, index)) {
        return await queryRunner.query(`CREATE INDEX \`${index}\` ON \`${table}\` (${columns})`);
    }
}

/**
 * Create the requested unique migration index only when its selected-schema name is absent on table.
 * Forward the migration-authored columns expression to the same runner, retaining database duplicate-data and DDL failures.
 * Return its native result or undefined when present without inspecting or replacing an existing index definition.
 */
export async function createUniqueIndexIfNotExists(queryRunner: QueryRunner, table: string, index: string, columns: string) {

    // Preserve existing data/constraint failure behavior by delegating the same DDL.
    if (!await indexExists(queryRunner, table, index)) {
        return await queryRunner.query(`CREATE UNIQUE INDEX \`${index}\` ON \`${table}\` (${columns})`);
    }
}

/**
 * Drop the supplied migration-selected index only when its name exists on table in this runner's selected schema.
 * Return the native DROP result or undefined for absence, retaining the metadata-check/write order and caller-owned migration sequence.
 * The helper performs no dependency or retained-data admission and propagates database failure without retry or replacement.
 */
export async function dropIndexIfExists(queryRunner: QueryRunner, table: string, index: string) {

    // Missing metadata retains the old idempotent no-op path.
    if (await indexExists(queryRunner, table, index)) {
        return await queryRunner.query(`DROP INDEX \`${index}\` ON \`${table}\``);
    }
}
