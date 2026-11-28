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
 * Owns common foreign-key comparisons, orphan probes and schema-wide name checks.
 * Callers supply the migration runner and frozen reference definitions.
 */

import type {QueryRunner, TableForeignKey} from 'typeorm';
import type {MigrationObjectRow} from '../../../../../types/server/MigrationTypes';
import {migrationIdentifier} from './columns';

/**
 * Check retained non-NULL child references for a missing parent through the supplied runner.
 * When parentExists is true, left-join the admitted parent/child identifiers; otherwise any retained child is unresolved.
 * Return one-counterexample existence without deleting or coercing rows; unsupported identifier grammar and database failures propagate.
 */
export async function migrationReferenceHasOrphans(queryRunner: QueryRunner, table: string,
    column: string, parent: string, parentColumn: string, parentExists = true): Promise<boolean> {

    // A missing parent table cannot be joined; every retained non-NULL child is then unresolved.
    const rows = parentExists
        ? await queryRunner.query(`SELECT 1 FROM ${migrationIdentifier(table)} child LEFT JOIN ${migrationIdentifier(parent)} parent
            ON parent.${migrationIdentifier(parentColumn)} = child.${migrationIdentifier(column)}
            WHERE child.${migrationIdentifier(column)} IS NOT NULL AND parent.${migrationIdentifier(parentColumn)} IS NULL LIMIT 1`)
        : await queryRunner.query(`SELECT 1 FROM ${migrationIdentifier(table)} WHERE ${migrationIdentifier(column)} IS NOT NULL LIMIT 1`);
    return rows.length > 0;
}

/** Detect an inbound FK owned outside the selected migration tables before their rows or tables are removed. */
export async function migrationTablesHaveExternalReferences(queryRunner: QueryRunner, tables: readonly string[]): Promise<boolean> {
    if (!tables.length) return false;

    // Metadata's text collation can equate different physical owners on a case-sensitive server.
    const names = tables.map(() => 'BINARY ?').join(', ');
    const references: unknown[] = await queryRunner.query(`SELECT 1 FROM information_schema.KEY_COLUMN_USAGE
        WHERE BINARY REFERENCED_TABLE_SCHEMA = BINARY DATABASE() AND BINARY REFERENCED_TABLE_NAME IN (${names})
        AND (BINARY TABLE_SCHEMA <> BINARY DATABASE() OR BINARY TABLE_NAME NOT IN (${names})) LIMIT 1`,
        [...tables, ...tables]);
    return references.length > 0;
}

/**
 * Normalize an optional FK action for semantic comparison by uppercasing it and defaulting absence to RESTRICT.
 * Map MariaDB's immediate NO ACTION spelling to RESTRICT while retaining every other action string.
 * This private projection compares metadata only; it neither validates a new action nor changes an installed constraint.
 */
function referenceAction(action: string | undefined): string {
    const value = (action ?? 'RESTRICT').toUpperCase();
    return value === 'NO ACTION' ? 'RESTRICT' : value;
}

/**
 * Compare supplied actual and expected FK mappings independently of their constraint names.
 * Require ordered child/parent columns, the allowed referenced table spelling and equivalent delete/update actions; database optionally bounds qualification.
 * Return a boolean without rewriting metadata or proving current row integrity, index suitability or schema-wide name ownership.
 */
export function sameMigrationForeignKey(actual: TableForeignKey, expected: TableForeignKey, database?: string): boolean {
    const targets = database ? [expected.referencedTableName, `${database}.${expected.referencedTableName}`] : [expected.referencedTableName];
    return actual.columnNames.join() === expected.columnNames.join()
        && targets.includes(actual.referencedTableName)
        && (!database || !actual.referencedDatabase || actual.referencedDatabase === database)
        && actual.referencedColumnNames.join() === expected.referencedColumnNames.join()
        && referenceAction(actual.onDelete) === referenceAction(expected.onDelete)
        && referenceAction(actual.onUpdate) === referenceAction(expected.onUpdate);
}

/**
 * Refuse incompatible schema-wide ownership of the supplied migration FK name before a table is changed.
 * Validate table/name identifiers and inspect selected-schema constraints for foreign keys on another table or a different kind on this table.
 * Resolve without mutation when the name is compatible or free; an ordinary supporting index is outside this constraint-name check.
 */
export async function assertMigrationForeignKeyNameAvailable(queryRunner: QueryRunner, table: string,
    name: string): Promise<void> {

    // Constraint names have schema-wide FK ownership; table-local metadata alone cannot detect every collision.
    migrationIdentifier(table);
    migrationIdentifier(name);
    const constraints = await queryRunner.query(`SELECT TABLE_NAME AS tableName, CONSTRAINT_TYPE AS kind
        FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = ?`,
        [name]) as Array<MigrationObjectRow>;
    if (constraints.some(constraint => constraint.kind === 'FOREIGN KEY' && constraint.tableName !== table
        || constraint.tableName === table && constraint.kind !== 'FOREIGN KEY')) {
        throw new Error(`Incompatible migration constraint name ${name}`);
    }
}
