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
 * Owns migration-schema existence, engine, index, primary-key and CHECK metadata observation.
 * The caller supplies its existing QueryRunner; DATABASE() and current bound table/column/index values retain the
 * original selected-schema scope, ordering and driver-specific physical checks. These readers return actual rows or
 * existing finite comparisons rather than deciding a feature migration or changing schema/data. Column rendering,
 * reference admission and DDL remain separate sibling responsibilities. No connection or metadata query starts on import.
 */

import type {QueryRunner} from 'typeorm';
import type {
    MigrationCheckMetadata, MigrationCheckRow, MigrationEngineRow, MigrationPrimaryColumnRow, MigrationIndexColumnRow
} from '../../../../../types/server/MigrationTypes';
import {migrationIdentifier} from './columns';

/**
 * Read actual storage-engine rows for the supplied table names in queryRunner's selected schema.
 * Bind the names as values and return the database rows unchanged; missing tables remain absent and query failures propagate.
 * The caller decides whether the returned cohort is complete and its engines support the intended reference operation.
 */
export async function getMigrationTableEngines(queryRunner: QueryRunner, tables: readonly string[]): Promise<MigrationEngineRow[]> {

    // Read physical engines on the caller's connection instead of inferring transactional support from entities.
    return queryRunner.query(`SELECT TABLE_NAME AS tableName, ENGINE AS engine FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (${tables.map(() => '?').join(',')})`, [...tables]);
}

/**
 * Check whether any supplied named index on the exact table has a physical prefix component.
 * Read selected-schema statistics with bound table/index names and return true when one matching row has SUB_PART.
 * This narrow probe does not validate complete index shape or change an index; query errors remain visible to the migration.
 */
export async function migrationIndexesHavePrefixes(queryRunner: QueryRunner, table: string,
    indexes: readonly string[]): Promise<boolean> {

    // Query physical prefix lengths that TypeORM's hydrated index metadata does not retain.
    const rows = await queryRunner.query(`SELECT INDEX_NAME FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND BINARY TABLE_NAME = BINARY ?
            AND INDEX_NAME IN (${indexes.map(() => '?').join(',')}) AND SUB_PART IS NOT NULL LIMIT 1`, [table, ...indexes]);
    return rows.length > 0;
}

/**
 * Compare one named physical index against the supplied complete ascending column sequence and uniqueness choice.
 * Validate identifiers, reject an empty expected sequence, then read actual components in index-ordinal order.
 * Return false for missing, extra, prefix, expression or non-BTREE/direction mismatches, retaining the caller's original migration path.
 */
export async function migrationIndexMatches(queryRunner: QueryRunner, table: string, index: string,
    columns: readonly string[], unique: boolean): Promise<boolean> {
    migrationIdentifier(table);
    migrationIdentifier(index);
    for (const column of columns) migrationIdentifier(column);
    if (!columns.length) return false;

    // ORM TableIndex hydration omits prefix lengths and does not explicitly order
    // every driver's metadata rows. Read all components with their real ordinals.
    const rows: MigrationIndexColumnRow[] = await queryRunner.query(`SELECT COALESCE(COLUMN_NAME, '') AS columnName,
        NON_UNIQUE AS nonUnique, SUB_PART AS prefixLength, COLLATION AS direction, INDEX_TYPE AS indexType
        FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND BINARY TABLE_NAME = BINARY ?
            AND INDEX_NAME = ? ORDER BY SEQ_IN_INDEX`, [table, index]);
    return rows.length === columns.length && rows.every((row, ordinal) => row.columnName === columns[ordinal]
        && Number(row.nonUnique) === (unique ? 0 : 1) && row.prefixLength === null
        && row.direction === 'A' && row.indexType === 'BTREE');
}

/**
 * Read the named table's actual primary-key columns from selected-schema index statistics.
 * Return their names in SEQ_IN_INDEX order rather than ORM Table.columns order; no primary key yields an empty array.
 * The result supplies historical comparison evidence only, and database failures propagate without schema changes.
 */
export async function getMigrationPrimaryColumns(queryRunner: QueryRunner, table: string): Promise<string[]> {

    // The physical ordinal is authoritative even when ORM column hydration uses another order.
    const rows: MigrationPrimaryColumnRow[] = await queryRunner.query(`SELECT COLUMN_NAME AS columnName
        FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND BINARY TABLE_NAME = BINARY ?
            AND INDEX_NAME = 'PRIMARY' ORDER BY SEQ_IN_INDEX`, [table]);
    return rows.map(row => row.columnName);
}

/**
 * Read actual CHECK definitions for the supplied tables in this runner's selected schema, using context in refusal diagnostics.
 * First discover constraint owners; if none exist, return empty without querying optional CHECK_CONSTRAINTS metadata.
 * Require exactly one nonempty clause for each real owner, retaining table-qualified ownership where engines permit repeated names; incomplete metadata throws.
 */
export async function getMigrationChecks(queryRunner: QueryRunner, tables: readonly string[], context = 'migration'): Promise<MigrationCheckRow[]> {

    // Discover real CHECK owners before requiring clause metadata that some historical schemas never need.
    const placeholders = tables.map(() => '?').join(',');
    const owners: Omit<MigrationCheckRow, 'clause'>[] = await queryRunner.query(`SELECT TABLE_NAME AS tableName,
        CONSTRAINT_NAME AS constraintName FROM information_schema.TABLE_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_TYPE = 'CHECK' AND TABLE_NAME IN (${placeholders})`, [...tables]);
    if (!owners.length) return [];
    const rows: MigrationCheckMetadata[] = await queryRunner.query(`SELECT metadataCheck.*, constraintOwner.TABLE_NAME AS ownerTable
        FROM information_schema.TABLE_CONSTRAINTS constraintOwner INNER JOIN information_schema.CHECK_CONSTRAINTS metadataCheck
            ON metadataCheck.CONSTRAINT_SCHEMA = constraintOwner.CONSTRAINT_SCHEMA
                AND metadataCheck.CONSTRAINT_NAME = constraintOwner.CONSTRAINT_NAME
        WHERE constraintOwner.CONSTRAINT_SCHEMA = DATABASE() AND constraintOwner.CONSTRAINT_TYPE = 'CHECK'
            AND constraintOwner.TABLE_NAME IN (${placeholders})`, [...tables]);

    // Some engines allow repeated check names. Never borrow another table's clause.
    const checks = rows.filter(row => row.TABLE_NAME === undefined || row.TABLE_NAME === row.ownerTable)
        .map(row => ({tableName: row.ownerTable, constraintName: row.CONSTRAINT_NAME, clause: row.CHECK_CLAUSE}));
    for (const owner of owners) {
        const definitions = checks.filter(check => check.tableName === owner.tableName && check.constraintName === owner.constraintName);
        if (definitions.length !== 1 || typeof definitions[0]!.clause !== 'string' || !definitions[0]!.clause.trim()) {
            throw new Error(`Incomplete ${context} CHECK definition on ${owner.tableName}.${owner.constraintName}`);
        }
    }
    return checks;
}

/**
 * Test whether table.column exists in queryRunner's currently selected schema.
 * Bind both names in information_schema and return whether its metadata count is positive.
 * No application row, fallback database or schema write participates; database errors propagate to the migration.
 */
export async function columnExists(
    queryRunner: QueryRunner,
    table: string,
    column: string
): Promise<boolean> {

    // Bind object names as metadata values rather than interpolating a target schema.
    const result = await queryRunner.query(
        `
            SELECT COUNT(*) as count
            FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = ?
              AND COLUMN_NAME = ?
        `,
        [table, column]
    );

    return result[0].count > 0;
}

/**
 * Test one named constraint on table in the supplied runner's selected schema.
 * Bind table and constraint as metadata values and return whether the count is positive.
 * This is an existence guard, not proof of matching columns, actions or constraint kind; no write occurs and query failures propagate.
 */
export async function constraintExists(
    queryRunner: QueryRunner,
    table: string,
    constraint: string
): Promise<boolean> {

    // Restrict information_schema to DATABASE() before answering the migration guard.
    const result = await queryRunner.query(
        `
            SELECT COUNT(*) as count
            FROM information_schema.TABLE_CONSTRAINTS
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = ?
              AND CONSTRAINT_NAME = ?
        `,
        [table, constraint]
    );

    return result[0].count > 0;
}

/**
 * Test the supplied table name in queryRunner's current schema through information_schema.
 * Return whether its bound-name metadata count is positive without selecting application records or a fallback database.
 * The check neither admits table shape nor creates it; connection and query errors propagate.
 */
export async function tableExists(
    queryRunner: QueryRunner,
    table: string
): Promise<boolean> {

    // The caller's selected connection owns the target; no fallback database is used.
    const result = await queryRunner.query(
        `
            SELECT COUNT(*) as count
            FROM information_schema.TABLES
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = ?
        `,
        [table]
    );

    return result[0].count > 0;
}

/**
 * Test whether the supplied index name occurs on table in this runner's selected schema.
 * Bind both metadata names and return whether the count is positive, without comparing column order, uniqueness or prefixes.
 * No index is created or dropped by this guard; callers own shape admission and the subsequent operation.
 */
export async function indexExists(
    queryRunner: QueryRunner,
    table: string,
    index: string
): Promise<boolean> {

    // Bound table/index metadata values keep this guard local to DATABASE().
    const result = await queryRunner.query(
        `
            SELECT COUNT(*) as count
            FROM information_schema.STATISTICS
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = ?
              AND INDEX_NAME = ?
        `,
        [table, index]
    );

    return result[0].count > 0;
}
