/**
 * Owns guarded historical UUID-encoding preparation and explicit real canonical conversion for permission fixtures.
 * Setup verifies the selected disposable schema and actual parent/child foreign keys before changing matching UUID
 * columns on one held QueryRunner.
 * Original definitions, foreign-key actions and driver-returned row values are retained and checked again during
 * restoration, including partial setup failure.
 * Reversible encoding closures retain their caller's assertions, exact restoration and runner release.
 * The separate migration entry converts already seeded fixture rows once, restores operator environment and
 * retains durable recovery evidence on a failed transition. It supplies no retry, automatic reversal or installed operation.
 */

import type {EntityTarget, ObjectLiteral, QueryRunner} from 'typeorm';
import type {TestValueCallback, TestValueFactory} from '../../src/types/tests/TestTypes';
import type {TestPermissionIdentityStoredColumn, TestPermissionIdentityReference, TestPermissionResourceColumnMetadata, TestPermissionSourceProjectionCollation} from '../../src/types/tests/TestPermissionTypes';
import {mkdtemp, rm, stat, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {expect, vi} from 'vitest';
import {CanonicalUuidPermissionStorage1794787200000} from '../../src/backend/migrations/1794787200000-CanonicalUuidPermissionStorage';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PermissionGroup} from '../../src/backend/modules/database/entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../../src/backend/modules/database/entities/permissions/PermissionGroupMember';
import {PermissionLink} from '../../src/backend/modules/database/entities/permissions/PermissionLink';
import {PermissionLinkPair} from '../../src/backend/modules/database/entities/permissions/PermissionLinkPair';
import {withIntegrationDatabaseFixture} from './database';
import {snapshotMigrationDatabase} from './migrationSnapshot';

// These are the exact permission-owned UUID parent/child pairs whose physical text encoding is exercised.
const identityOwners = [
    {parent: PermissionGroup, child: PermissionGroupMember, column: 'group_id'},
    {parent: PermissionLink, child: PermissionLinkPair, column: 'link_id'},
];

/** Treat only an absent manifest as safe preflight cleanup; unreadable recovery evidence must remain retained. */
function retainUnreadableUuidFixtureManifest(error: unknown): boolean {
    return !(error instanceof Error && 'code' in error && error.code === 'ENOENT');
}

/**
 * Supply exclusive disposable recovery evidence to a native UUID migration invocation.
 * Require the caller's already admitted test runner, retain inherited operator environment, and allocate
 * one exclusive manifest path with a disposable-fixture backup attestation. Rejection propagates unchanged;
 * callers own source snapshots, expected refusals and any subsequent deliberate fixture preparation.
 */
export async function withPermissionIdentityMigrationEvidence<Result>(runner: QueryRunner,
    action: TestValueFactory<Promise<Result>>): Promise<Result> {
    const database = process.env.TEST_DB_NAME ?? '';
    if (!/test/i.test(database) || await runner.getCurrentDatabase() !== database) {
        throw new Error('Permission identity conversion requires the selected disposable integration database');
    }
    const previousManifest = process.env.SURVEYOR_UUID_MANIFEST;
    const previousBackup = process.env.SURVEYOR_UUID_BACKUP_REFERENCE;
    const directory = await mkdtemp(join(tmpdir(), 'surveyor-permission-identity-'));
    const manifest = join(directory, 'schema.json');
    let completed = false;
    try {
        process.env.SURVEYOR_UUID_MANIFEST = manifest;
        process.env.SURVEYOR_UUID_BACKUP_REFERENCE = 'guarded-disposable-identity-fixture';
        const result = await action();
        completed = true;
        return result;
    } catch (error) {
        const table = error instanceof Error
            ? /^UUID migration unchanged-schema reconciliation failed for ([a-z0-9_]+);/u.exec(error.message)?.[1] : undefined;
        if (table) {

            // Keep actual post-DDL schema beside the original manifest before the caller restores its fixture.
            // This diagnostic contains no row values and never replaces or replays the failed conversion.
            try {
                const definition = await runner.query(`SHOW CREATE TABLE ${runner.dataSource.driver.escape(table)}`);
                await writeFile(join(directory, 'failed-schema.json'), JSON.stringify({table, definition}, null, 2), {flag: 'wx', mode: 0o600});
            } catch {
                process.stderr.write('UUID fixture post-DDL schema diagnostic unavailable; original conversion error retained\n');
            }
        }
        throw error;
    } finally {
        if (previousManifest === undefined) delete process.env.SURVEYOR_UUID_MANIFEST;
        else process.env.SURVEYOR_UUID_MANIFEST = previousManifest;
        if (previousBackup === undefined) delete process.env.SURVEYOR_UUID_BACKUP_REFERENCE;
        else process.env.SURVEYOR_UUID_BACKUP_REFERENCE = previousBackup;
        const retained = !completed && await stat(manifest).then(() => true, retainUnreadableUuidFixtureManifest);
        if (retained) process.stderr.write(`UUID fixture recovery manifest retained: ${manifest}\n`);
        else await rm(directory, {recursive: true, force: true});
    }
}

/** Convert explicitly prepared historical rows through the same native migration used by the ordinary registry. */
export async function migratePermissionIdentityFixture(runner: QueryRunner): Promise<void> {
    await withPermissionIdentityMigrationEvidence(runner, () => new CanonicalUuidPermissionStorage1794787200000().up(runner));
}

/** Require real preflight refusal without a write, retaining every source row, definition and trigger even if the expected error differs. */
export async function expectPermissionIdentityMigrationRefusal(runner: QueryRunner, message = 'UUID migration refused'): Promise<void> {
    const before = await snapshotMigrationDatabase(runner);
    const queries = vi.spyOn(runner, 'query');
    try {
        await expect(migratePermissionIdentityFixture(runner)).rejects.toThrow(message);
        expect(queries.mock.calls.filter(([sql]) => /^\s*(?:CREATE|ALTER|DROP|UPDATE|INSERT|DELETE)\s/iu.test(sql))).toEqual([]);
    } finally {
        queries.mockRestore();
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    }
}

/**
 * Read one column's actual information_schema attributes on the supplied held runner.
 * Table and column names are bound data predicates, and exactly one metadata row is required before returning physical
 * type/charset/collation/nullability/default evidence.
 * The helper neither loads ORM assumptions nor changes the selected schema; the caller must already own the disposable
 * target.
 */
export async function readPermissionIdentityColumnStorage(runner: QueryRunner, table: string,
    column: string): Promise<TestPermissionResourceColumnMetadata> {
    const rows: TestPermissionResourceColumnMetadata[] = await runner.query(`SELECT COLUMN_TYPE AS type,
        CHARACTER_SET_NAME AS charset, COLLATION_NAME AS collation, IS_NULLABLE AS nullable,
        COLUMN_DEFAULT AS defaultValue, EXTRA AS extra, COLUMN_COMMENT AS comment FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`, [table, column]);
    expect(rows).toHaveLength(1);
    return rows[0]!;
}

/**
 * Run one assertion callback while selected permission parent/child UUID columns use the requested supported text
 * collation.
 * The caller's action receives this fixture's connected QueryRunner; optional parents select only the declared
 * Group/Link families.
 * The selected disposable schema is checked before setup, restoration always follows a started action, and tracked
 * lifetime includes restoration and runner release.
 */
export function withPermissionIdentityTextStorage(action: TestValueCallback<QueryRunner, Promise<void>>,
    collation: TestPermissionSourceProjectionCollation = 'utf8mb4_bin',
    parents: readonly EntityTarget<ObjectLiteral>[] = [PermissionGroup]): Promise<void> {

    /**
     * Own the connected runner and complete assertion/restoration lifetime of this encoding fixture.
     * Verify the disposable target before preparing columns, then await the caller's action and restoration before
     * releasing the connection.
     * Any setup, assertion or restoration failure rejects the registered fixture operation rather than allowing a
     * later schema writer to overlap it.
     */
    async function run(): Promise<void> {
        const runner = AppDataSource.createQueryRunner();
        try {
            await runner.connect();
            const database = process.env.TEST_DB_NAME ?? '';
            if (!/test/i.test(database) || await runner.getCurrentDatabase() !== database) {
                throw new Error('Permission identity fixture requires the selected disposable integration database');
            }
            const restore = await preparePermissionIdentityTextStorage(runner, collation, parents);
            try {
                await action(runner);
            } finally {
                await restore();
            }
        } finally {
            await runner.release();
        }
    }
    return withIntegrationDatabaseFixture(run)();
}

/**
 * Prepare reversible text encoding for the selected real permission UUID parent/child mappings on an already held
 * runner.
 * The supported collation and parent selection determine the bounded physical columns; selected-schema and actual FK
 * metadata are checked before changing them.
 * Return an async restoration function which callers must await before releasing the runner; partial setup failure
 * restores completed changes before rejecting.
 * Evidence preserves exact definitions/FKs and compares driver-returned row values, without claiming SQL-cast
 * temporal-byte coverage.
 */
export async function preparePermissionIdentityTextStorage(runner: QueryRunner,
    collation: TestPermissionSourceProjectionCollation = 'utf8mb4_bin',
    parents: readonly EntityTarget<ObjectLiteral>[] = [PermissionGroup]): Promise<TestValueFactory<Promise<void>>> {
    const database = process.env.TEST_DB_NAME ?? '';
    if (!/test/i.test(database) || await runner.getCurrentDatabase() !== database) {
        throw new Error('Permission identity fixture requires the selected disposable integration database');
    }
    const selected = identityOwners.filter(owner => parents.includes(owner.parent));
    if (!selected.length || selected.length !== new Set(parents).size) throw new Error('Unsupported permission UUID fixture owner');
    const metadata = selected.flatMap(owner => [AppDataSource.getMetadata(owner.parent), AppDataSource.getMetadata(owner.child)]);
    const tables = await runner.getTables(metadata.map(table => table.tablePath));
    const originals: TestPermissionIdentityStoredColumn[] = [];
    const references: TestPermissionIdentityReference[] = [];
    for (const owner of selected) {
        const parent = tables.find(table => table.name === AppDataSource.getMetadata(owner.parent).tableName);
        const child = tables.find(table => table.name === AppDataSource.getMetadata(owner.child).tableName);
        const parentId = parent?.findColumnByName('id');
        const childId = child?.findColumnByName(owner.column);
        if (!parent || !child || !parentId || !childId) throw new Error('Permission fixture requires actual parent and child columns');
        const keys = child.foreignKeys.filter(key => key.referencedTableName === parent.name);

        // Refuse an earlier fixture's incomplete FK removal before changing either side.
        expect(keys).toHaveLength(1);
        expect(keys[0]).toMatchObject({columnNames: [owner.column], referencedColumnNames: ['id'],
            onDelete: 'CASCADE', onUpdate: 'CASCADE'});
        references.push({table: child, key: keys[0]!.clone()});
        originals.push({table: parent, column: parentId.clone()}, {table: child, column: childId.clone()});
    }
    const changed: TestPermissionIdentityStoredColumn[] = [];
    const dropped: TestPermissionIdentityReference[] = [];
    const definitions = new Map<string, string>();
    const retained = new Map<string, string[]>();
    const originalStorage = new Map<TestPermissionIdentityStoredColumn, TestPermissionResourceColumnMetadata>();
    const originalForeignKeys = new Map(tables.map(table => [table.name,
    table.foreignKeys.map(key => key.clone()).sort((left, right) => (left.name ?? '').localeCompare(right.name ?? ''))]));

    // Preserve exact native/text definitions, character attributes and all existing rows.
    for (const table of tables) {
        const identifier = runner.dataSource.driver.escape(table.name);
        const [definition] = await runner.query(`SHOW CREATE TABLE ${identifier}`) as Array<Record<string, string>>;
        definitions.set(table.name, definition!['Create Table']!);
        const rows = await runner.query(`SELECT * FROM ${identifier}`) as Array<Record<string, unknown>>;
        retained.set(table.name, rows.map(row => JSON.stringify(row)).sort());
    }
    for (const original of originals) originalStorage.set(original,
        await readPermissionIdentityColumnStorage(runner, original.table.name, original.column.name));

    /**
     * Restore the original column definitions and foreign keys captured by this preparation invocation.
     * The closure tracks completed drops/changes so partial setup can unwind in reverse column order, then verifies
     * restored metadata and driver-returned row values.
     * It must finish on the same held runner before another fixture or teardown touches the schema.
     */
    async function restore(): Promise<void> {

        // Remove any recreated FK before restoring every changed column, including partially completed setup.
        for (const {table, key} of dropped) {
            const current = await runner.getTable(table.name);
            const existing = current?.foreignKeys.find(candidate => candidate.name === key.name);
            if (existing) await runner.dropForeignKey(table.name, existing);
        }
        for (const original of [...changed].reverse()) {
            const table = runner.dataSource.driver.escape(original.table.name);
            const column = runner.dataSource.driver.escape(original.column.name);
            const definition = definitions.get(original.table.name)!.split('\n')
                .map(line => line.trim()).find(line => line.startsWith(`${column} `))!.replace(/,$/, '');
            await runner.query(`ALTER TABLE ${table} MODIFY ${definition}`);
        }
        for (const {table, key} of dropped) await runner.createForeignKey(table.name, key);
        for (const original of originals) {
            expect(await readPermissionIdentityColumnStorage(runner, original.table.name, original.column.name)).toEqual(originalStorage.get(original));
        }
        for (const table of tables) {
            const current = await runner.getTable(table.name);
            const foreignKeys = current!.foreignKeys.map(key => key.clone())
                .sort((left, right) => (left.name ?? '').localeCompare(right.name ?? ''));
            expect(foreignKeys).toEqual(originalForeignKeys.get(table.name));
            const identifier = runner.dataSource.driver.escape(table.name);
            const rows = await runner.query(`SELECT * FROM ${identifier}`) as Array<Record<string, unknown>>;
            expect(rows.map(row => JSON.stringify(row)).sort()).toEqual(retained.get(table.name));
        }
    }
    try {

        // Real FK metadata and matching physical columns remain authoritative throughout the fixture.
        for (const reference of references) {
            await runner.dropForeignKey(reference.table.name, reference.key);
            dropped.push(reference);
        }
        for (const original of originals) {
            const table = runner.dataSource.driver.escape(original.table.name);
            const column = runner.dataSource.driver.escape(original.column.name);

            // Native changeColumn drops/re-adds a changed type; MODIFY preserves retained IDs and tracking.
            await runner.query(`ALTER TABLE ${table} MODIFY ${column} varchar(36) CHARACTER SET utf8mb4 COLLATE ${collation} NOT NULL`);
            changed.push(original);
        }
        for (const {table, key} of references) await runner.createForeignKey(table.name, key);
        for (const original of originals) {
            expect(await readPermissionIdentityColumnStorage(runner, original.table.name, original.column.name))
                .toMatchObject({type: 'varchar(36)', charset: 'utf8mb4', collation, nullable: 'NO'});
        }
    } catch (error) {
        await restore();
        throw error;
    }
    return restore;
}
