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
 * Owns frozen migration column cloning, physical identifier-storage inspection and authored/historical DDL rendering.
 * Migration classes supply their existing runner and frozen inputs; these helpers preserve selected type/charset/collation,
 * generation/default/nullability distinctions without consulting current entity defaults. The shared migration-authored
 * identifier guard stays here beside its SQL rendering consumers and is exported only for internal sibling reuse.
 * Source queries execute only when called; no datasource, migration runner or application startup is created here.
 */

import type {QueryRunner, TableColumn} from 'typeorm';
import type {IdColumnMetadata, MigrationColumnStorage} from '../../../../../types/server/MigrationTypes';

/**
 * Quote one migration-authored SQL identifier using the existing ASCII name grammar.
 * Return its backtick-delimited form; names failing that grammar throw Error before a metadata query or DDL can use them.
 * This grammar admits identifiers only, never caller-supplied SQL expressions, database selection or user values.
 */
export function migrationIdentifier(value: string): string {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/u.test(value)) throw new Error('Unsupported migration identifier');
    return `\`${value}\``;
}

/**
 * Clone a physical parent column for the supplied child reference name and optional nullable lifetime.
 * Preserve its storage representation while clearing primary, unique, generated and default ownership on the clone.
 * Return a detached TableColumn without changing the parent or issuing DDL; callers still admit and create the relationship.
 */
export function migrationReferenceColumn(parent: TableColumn, name: string, nullable = false): TableColumn {

    // Keep the caller's relation lifetime independent of the parent's generated identity.
    const column = parent.clone();
    column.name = name;
    column.isPrimary = false;
    column.isUnique = false;
    column.isGenerated = false;
    column.generationStrategy = undefined;
    column.isNullable = nullable;
    column.default = undefined;
    return column;
}

/**
 * Read one named column's physical SQL type, character set and collation through the supplied migration runner.
 * Restrict metadata to that connection's selected schema and return the first row, or null when absent.
 * This historical reader retains database spelling instead of applying current entity defaults; query failures propagate.
 */
export async function getMigrationColumnEncoding(queryRunner: QueryRunner, table: string,
    column: string): Promise<IdColumnMetadata | null> {
    const rows: IdColumnMetadata[] = await queryRunner.query(`SELECT COLUMN_TYPE AS columnType,
        CHARACTER_SET_NAME AS characterSet, COLLATION_NAME AS collation
        FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`, [table, column]);
    return rows[0] ?? null;
}

/**
 * Render attributes from the supplied TableColumn under the physical-copy or authored-schema contract.
 * physical retains historical character metadata, generated expressions and escaped comments; emitNullability controls its NULL clause.
 * Return only the attribute suffix, retaining default/update/generation behavior; the caller owns the type, identifier and eventual DDL.
 */
function migrationColumnAttributes(column: TableColumn, physical: boolean, emitNullability: boolean): string {
    let definition = '';

    // Physical copies retain quoted metadata, comments and generated expressions.
    // Authored schema columns omit those historical-only additions and JSON character attributes.
    const character = physical || column.type !== 'json';
    const quote = physical ? '"' : '';
    if (character && column.charset) definition += ` CHARACTER SET ${quote}${column.charset}${quote}`;
    if (character && column.collation) definition += ` COLLATE ${quote}${column.collation}${quote}`;
    if (physical && column.asExpression) definition += ` AS (${column.asExpression}) ${column.generatedType ?? 'VIRTUAL'}`;
    if (emitNullability) definition += column.isNullable ? ' NULL' : ' NOT NULL';
    if (column.isGenerated && column.generationStrategy === 'increment') definition += ' AUTO_INCREMENT';
    if (physical && column.comment) {
        const comment = column.comment.replaceAll('\\', '\\\\').replaceAll("'", "''").replaceAll('\u0000', '');
        definition += ` COMMENT '${comment}'`;
    }
    if (column.default !== undefined && column.default !== null) definition += ` DEFAULT ${column.default}`;
    if (column.onUpdate) definition += ` ON UPDATE ${column.onUpdate}`;
    return definition;
}

/**
 * Render a frozen migration-authored column as a quoted identifier, declared type and shared authored attributes.
 * Retain enum members, length or precision and unsigned/nullability/default choices without reading a live entity or source column.
 * Return SQL definition text; unsafe column names retain identifier rejection, and execution remains the caller's responsibility.
 */
export function migrationSchemaColumnDefinition(column: TableColumn): string {

    // Use the migration's frozen declaration rather than resolving current entity or driver metadata.
    let type = column.type === 'json' ? 'JSON' : column.type;
    if (column.enum) type += `(${column.enum.map(value => `'${value}'`).join(', ')})`;
    else if (column.length) type += `(${column.length})`;
    else if (column.precision !== undefined && column.precision !== null) type += `(${column.precision})`;
    if (column.unsigned) type += ' UNSIGNED';
    return `${migrationIdentifier(column.name)} ${type}${migrationColumnAttributes(column, false, true)}`;
}

/**
 * Render the supplied cloned column using the actual selected-schema type of table.sourceColumn.
 * Require exactly one physical type row so numeric widths and ZEROFILL survive, then append the clone's physical attributes.
 * Omit nullability only for MariaDB generated columns; return definition text or propagate metadata/refusal errors before any DDL.
 */
export async function migrationColumnDefinition(queryRunner: QueryRunner, table: string,
    sourceColumn: string, column: TableColumn): Promise<string> {

    // Read the complete stored type before writing: normalized ORM metadata
    // alone cannot preserve numeric display width or a ZEROFILL attribute.
    const rows = await queryRunner.query(`SELECT COLUMN_TYPE AS columnType FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`, [table, sourceColumn]);
    if (rows.length !== 1 || typeof rows[0].columnType !== 'string') {
        throw new Error(`Missing migration column metadata for ${table}.${sourceColumn}`);
    }

    // MariaDB excludes NULL/NOT NULL on generated columns. Ordinary reference
    // clones and nullable registration changes retain their selected nullability.
    const emitNullability = !(queryRunner.dataSource.options.type === 'mariadb' && column.asExpression
        && ['VIRTUAL', 'STORED'].includes(column.generatedType ?? 'VIRTUAL'));
    return `${migrationIdentifier(column.name)} ${rows[0].columnType}${migrationColumnAttributes(column, true, emitNullability)}`;
}

/**
 * Read and admit one selected-schema identifier column's complete physical storage through queryRunner.
 * Return null for absence; otherwise require an unambiguous supported text, binary, integer or UUID type with coherent character/nullability metadata.
 * Return normalized comparison fields, preserving defaults and extra attributes for later admission; never alter rows.
 */
export async function getMigrationColumnStorage(queryRunner: QueryRunner, table: string,
    column: string): Promise<MigrationColumnStorage | null> {

    // Check table and column names before reading metadata on the selected runner.
    migrationIdentifier(table);
    migrationIdentifier(column);
    const rows = await queryRunner.query(`SELECT COLUMN_TYPE AS columnType,
        CHARACTER_SET_NAME AS characterSet, COLLATION_NAME AS collation,
        IS_NULLABLE AS nullable, EXTRA AS extra, COLUMN_DEFAULT AS defaultValue
        FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [table, column]);

    // Absence remains separate from ambiguous or unsupported physical evidence.
    if (!rows.length) return null;
    if (rows.length !== 1) throw new Error('Ambiguous migration column metadata');
    const row = rows[0];
    const columnType = String(row.columnType).toLowerCase().replace(/\s+/gu, ' ').trim();
    const text = /^(?:var)?char\([1-9][0-9]*\)$/u.test(columnType);
    const binary = /^(?:var)?binary\([1-9][0-9]*\)$/u.test(columnType);
    const integer = /^(?:tinyint|smallint|mediumint|int|bigint)(?:\([1-9][0-9]*\))?(?: unsigned)?(?: zerofill)?$/u.test(columnType);
    if (!text && !binary && !integer && columnType !== 'uuid') {
        throw new Error(`Unsupported identifier storage for ${table}.${column}`);
    }

    // Character storage requires an admitted encoding and collation.
    if (text) {
        if (typeof row.characterSet !== 'string' || typeof row.collation !== 'string'
            || !/^[A-Za-z0-9_]+$/u.test(row.characterSet) || !/^[A-Za-z0-9_]+$/u.test(row.collation)) {
            throw new Error(`Missing or unsupported character storage for ${table}.${column}`);
        }
    } else if (row.characterSet !== null || row.collation !== null) {
        throw new Error(`Unexpected character attributes for ${table}.${column}`);
    }
    if (!['YES', 'NO'].includes(row.nullable)) throw new Error('Missing migration column nullability');
    return {columnType, characterSet: row.characterSet, collation: row.collation,
        isNullable: row.nullable === 'YES', extra: String(row.extra ?? ''), defaultValue: row.defaultValue};
}

/**
 * Resolve a supplied frozen column's effective length using its explicit length first, then this runner's driver default.
 * Return an empty string when neither declares a length, preserving the migration's omitted-length behavior.
 * No schema lookup, entity default, column mutation or SQL execution occurs.
 */
export function migrationColumnLength(queryRunner: QueryRunner, column: TableColumn): string {
    return column.length || queryRunner.dataSource.driver.dataTypeDefaults[column.type]?.length?.toString() || '';
}

/**
 * Normalize a supplied TableColumn default for comparison with historical metadata.
 * Return undefined for null or the literal NULL sentinel, unwrap quoted canonical integer defaults, and retain other values or SQL expressions unchanged.
 * This comparison projection neither evaluates expressions nor changes the authored column or database default.
 */
export function migrationColumnDefault(column: TableColumn): unknown {
    const value: unknown = column.default;
    if (value === null || value === 'NULL') return undefined;
    return typeof value === 'string' && /^'-?(?:0|[1-9][0-9]*)'$/.test(value) ? value.slice(1, -1) : value;
}
