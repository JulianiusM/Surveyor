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
 * Owns complete physical-reference admission, structural retirement checks and admitted FK application.
 * Frozen migration callers retain stopped-writer/procedure responsibility. These existing operations inspect engines,
 * parent keys, storage, names, orphans and structural dependencies before additive/alignment work, preserving populated
 * compatible values and completed DDL prefixes rather than promising transactional rollback. The same runner and
 * historical mappings remain authoritative; no current entity conversion, row deletion or permission activation is added.
 */

import {TableForeignKey} from 'typeorm';
import type {QueryRunner, Table} from 'typeorm';
import type {MigrationColumnStorage, MigrationObjectRow, MigrationReference, MigrationReferencePlan} from '../../../../../types/server/MigrationTypes';
import {migrationIdentifier, getMigrationColumnStorage, sameMigrationColumnStorage} from './columns';
import {getMigrationTableEngines} from './metadata';
import {createConstraint} from './schemaCommands';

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
 * Inspect all child-table FKs touching reference.column or the requested FK name against the admitted parent mapping.
 * Use database for qualification and retain an existing action when the caller intentionally supplies no replacement action.
 * Return whether a compatible FK is present; throw on any conflicting mapping before a table write, without modifying metadata.
 */
function inspectReferenceConstraints(table: Table, reference: MigrationReference, database: string): boolean {

    // A reused requested name can conflict even when its existing FK does not touch this child column.
    const expected = reference.foreignKey;
    let present = false;
    for (const key of table.foreignKeys) {
        const usesColumn = key.columnNames.includes(reference.column);
        if (!usesColumn && key.name !== expected?.name) continue;
        const target = new TableForeignKey({columnNames: [reference.column], referencedTableName: reference.referencedTable,
            referencedColumnNames: [reference.referencedColumn], onDelete: expected?.onDelete ?? key.onDelete,
            onUpdate: expected?.onUpdate ?? key.onUpdate});
        if (!sameMigrationForeignKey(key, target, database)) {
            throw new Error(`Incompatible existing reference for ${reference.table}.${reference.column}`);
        }
        present = true;
    }
    return present;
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

/**
 * Refuse structural dependencies that would make retiring the supplied column unproved.
 * Require actual table/column metadata, then inspect primary/generated/unique/composite, CHECK, generated-sibling, incoming-FK and prefix-index dependencies.
 * Resolve only after these checks; callers must separately prove retained-value preservation or emptiness before their own DDL, and no mutation occurs here.
 */
export async function assertMigrationColumnCanBeRetired(queryRunner: QueryRunner, table: string,
    column: string): Promise<void> {

    // Inspect identity and loaded index dependencies before probing physical dependencies omitted by the driver.
    migrationIdentifier(table);
    migrationIdentifier(column);
    const metadata = await queryRunner.getTable(table);
    const field = metadata?.findColumnByName(column);
    if (!metadata || !field) throw new Error(`Missing retiring-column metadata for ${table}.${column}`);
    if (field.isPrimary || field.isGenerated || field.asExpression
        || metadata.uniques.some(index => index.columnNames.includes(column))
        || metadata.indices.some(index => index.columnNames.includes(column) && (index.isUnique || index.columnNames.length !== 1))) {
        throw new Error(`Unsupported retiring-column dependencies on ${table}.${column}`);
    }

    // The installed MySQL driver does not load CHECK constraints. Generated
    // dependencies can live in another column, so inspect real schema metadata.
    const checks = await queryRunner.query(`SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_TYPE = 'CHECK' LIMIT 1`, [table]);
    const generated = await queryRunner.query(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COALESCE(GENERATION_EXPRESSION, '') <> '' LIMIT 1`, [table]);
    const incoming = await queryRunner.query(`SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE
        WHERE REFERENCED_TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME = ? AND REFERENCED_COLUMN_NAME = ? LIMIT 1`, [table, column]);
    const prefixes = await queryRunner.query(`SELECT INDEX_NAME FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? AND SUB_PART IS NOT NULL LIMIT 1`, [table, column]);
    if (checks.length || generated.length || incoming.length || prefixes.length) {
        throw new Error(`Unproved CHECK, generated, prefix-index or incoming reference dependency on ${table}.${column}`);
    }
}

/**
 * Admit physical alignment of an existing incompatible child reference only when it is structurally safe and empty.
 * Reject identity/generated/default/extra attributes and existing FKs, then reuse retirement dependency checks and probe for a non-NULL retained value.
 * Resolve without coercion or deletion; any unsupported dependency or populated row throws before the caller may change storage.
 */
async function admitEmptyReferenceAlignment(queryRunner: QueryRunner, reference: MigrationReference,
    child: MigrationColumnStorage, table: Table): Promise<void> {

    // Empty values alone do not justify changing a generated, defaulted or already constrained reference column.
    const column = table.findColumnByName(reference.column);
    if (!column || column.isPrimary || column.isGenerated || column.asExpression || child.extra
        || child.defaultValue !== null && child.defaultValue !== 'NULL') {
        throw new Error(`Cannot safely align existing ${reference.table}.${reference.column}`);
    }
    if (table.foreignKeys.some(key => key.columnNames.includes(reference.column))) {
        throw new Error(`Existing constraint prevents empty reference alignment on ${reference.table}.${reference.column}`);
    }

    // Reuse the same actual-schema dependency admission as verified retirement;
    // neither a computed sibling nor an unloaded CHECK may hide a coercion path.
    await assertMigrationColumnCanBeRetired(queryRunner, reference.table, reference.column);
    const populated = await queryRunner.query(`SELECT 1 FROM ${migrationIdentifier(reference.table)}
        WHERE ${migrationIdentifier(reference.column)} IS NOT NULL LIMIT 1`);
    if (populated.length) throw new Error(`Populated incompatible reference ${reference.table}.${reference.column}`);
}

/**
 * Require the selected child and parent tables to use InnoDB and the parent identifier to have a complete one-column unique key.
 * Inspect real engine/index metadata because ORM hydration omits prefix details, then load the child Table on the same runner.
 * Return that table or throw for missing/unsupported evidence before reference DDL; data and schema remain unchanged.
 */
async function requireReferenceTable(queryRunner: QueryRunner, reference: MigrationReference): Promise<Table> {

    // FK admission needs real transactional tables and a full parent key, including when ORM metadata omits prefixes.
    const engines = await getMigrationTableEngines(queryRunner, [reference.table, reference.referencedTable]);
    const expected = new Set([reference.table, reference.referencedTable]);
    if (engines.length !== expected.size || engines.some(row => row.engine?.toLowerCase() !== 'innodb')) {
        throw new Error(`Missing or unsupported reference table engine for ${reference.table}.${reference.column}`);
    }
    const unique = await queryRunner.query(`SELECT INDEX_NAME FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND NON_UNIQUE = 0
        GROUP BY INDEX_NAME HAVING COUNT(*) = 1 AND MAX(COLUMN_NAME) = ? AND MAX(SUB_PART) IS NULL`,
        [reference.referencedTable, reference.referencedColumn]);
    if (!unique.length) throw new Error(`Parent identifier lacks a complete unique key for ${reference.table}.${reference.column}`);
    const table = await queryRunner.getTable(reference.table);
    if (!table) throw new Error(`Missing reference child table ${reference.table}`);
    return table;
}

/**
 * Admit the complete supplied reference set before any DDL, using one selected schema and actual historical metadata.
 * Validate distinct identities, parent storage/engines/uniqueness, existing FK mappings and child compatibility; only empty safe mismatches may align.
 * Return ordered add/preserve/align plans or reject incomplete/orphaned/conflicting evidence; writers must be stopped by the caller's migration procedure.
 */
export async function prepareMigrationReferences(queryRunner: QueryRunner,
    references: readonly MigrationReference[]): Promise<MigrationReferencePlan[]> {

    // Bind the whole preflight to an actual selected schema before admitting any individual reference.
    const [context] = await queryRunner.query('SELECT DATABASE() AS selectedDatabase');
    if (typeof context?.selectedDatabase !== 'string' || !context.selectedDatabase) throw new Error('No selected migration schema');
    const plans: MigrationReferencePlan[] = [];
    const seen = new Set<string>();
    for (const reference of references) {

        // Resolve all parents/children and metadata before allowing additive DDL.
        for (const name of [reference.table, reference.column, reference.referencedTable, reference.referencedColumn]) migrationIdentifier(name);
        if (reference.foreignKey) migrationIdentifier(reference.foreignKey.name);
        const key = `${reference.table}.${reference.column}`;
        if (seen.has(key)) throw new Error(`Repeated migration reference ${key}`);
        seen.add(key);

        // Parent representation, real key shape and installed FK mappings are all prerequisites for a child plan.
        const storage = await getMigrationColumnStorage(queryRunner, reference.referencedTable, reference.referencedColumn);
        if (!storage) throw new Error(`Missing migration reference metadata for ${key}`);
        const table = await requireReferenceTable(queryRunner, reference);
        const foreignKeyPresent = inspectReferenceConstraints(table, reference, context.selectedDatabase);
        if (reference.foreignKey) {
            await assertMigrationForeignKeyNameAvailable(queryRunner, reference.table, reference.foreignKey.name);
        }

        // Preserve compatible storage; only a separately proved empty, dependency-free mismatch may be aligned.
        const child = await getMigrationColumnStorage(queryRunner, reference.table, reference.column);
        let action: MigrationReferencePlan['action'] = 'add';
        if (child) {
            action = sameMigrationColumnStorage(child, storage) ? 'preserve' : 'align';
            if (action === 'align') await admitEmptyReferenceAlignment(queryRunner, reference, child, table);
            else {

                // Existing FKs may have been installed while checks were disabled.
                if (await migrationReferenceHasOrphans(queryRunner, reference.table, reference.column,
                    reference.referencedTable, reference.referencedColumn)) throw new Error(`Unresolved reference ${key}`);
            }
        }
        plans.push({reference, storage, action, foreignKeyPresent});
    }
    return plans;
}

/**
 * Revalidate supplied admitted reference plans on queryRunner before applying their additive or empty-column alignment DDL.
 * Reject changed parent storage, preserve compatible existing columns, then recheck complete physical columns and rows before adding missing FKs.
 * Retain completed DDL prefixes and native failure behavior without row deletion or populated-column coercion; this is not a rollback transaction.
 */
export async function applyMigrationReferences(queryRunner: QueryRunner,
    admitted: readonly MigrationReferencePlan[]): Promise<void> {

    // Rebuild every plan immediately before writes so the earlier admission is not treated as a permanent guarantee.
    const plans = await prepareMigrationReferences(queryRunner, admitted.map(plan => plan.reference));
    for (let index = 0; index < plans.length; index++) {
        if (!sameMigrationColumnStorage(plans[index]!.storage, admitted[index]!.storage)) throw new Error('Referenced storage changed after migration preflight');
    }

    // No primary, unique, generated or default attribute is copied from parents.
    for (const plan of plans) {
        if (plan.action === 'preserve') continue;
        const operation = plan.action === 'add' ? 'ADD COLUMN' : 'MODIFY COLUMN';
        await queryRunner.query(`ALTER TABLE ${migrationIdentifier(plan.reference.table)} ${operation}
            ${migrationIdentifier(plan.reference.column)} ${plan.storage.definition} NULL`);
    }

    // Recheck new physical columns and all rows before installing missing FKs.
    const completed = await prepareMigrationReferences(queryRunner, plans.map(plan => plan.reference));
    for (const plan of completed) {
        const constraint = plan.reference.foreignKey;
        if (!constraint || plan.foreignKeyPresent) continue;
        await createConstraint(queryRunner, plan.reference.table, constraint.name,
            `FOREIGN KEY (${migrationIdentifier(plan.reference.column)}) REFERENCES ${migrationIdentifier(plan.reference.referencedTable)}
            (${migrationIdentifier(plan.reference.referencedColumn)}) ON DELETE ${constraint.onDelete} ON UPDATE ${constraint.onUpdate}`);
    }
}
