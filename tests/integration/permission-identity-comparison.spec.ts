/**
 * Exercises shared UUID and exact-text SQL comparison against real driver-native and mixed-collation columns.
 * A connection-only guarded fixture holds one QueryRunner and its uniquely named temporary table; it
 * never synchronizes or clears application rows. Explicit truth vectors distinguish UUID case folding
 * from exact opaque text, SQL NULL, Unicode/accent/case and significant trailing spaces. Column-pair
 * and bound-parameter matrices also compare canonical byte keys needed by grouping/source transport.
 * Expected truth values stay independent of SQL helpers and physical collation equality. Tracked hooks
 * and teardown retain the temporary table/connection lifetime on failure; no installed schema is changed.
 */

import type {QueryRunner} from 'typeorm';
import type {TestPermissionIdentityColumn, TestPermissionIdentityColumnPair, TestPermissionIdentityComparisonCase, TestPermissionIdentityComparisonRow, TestPermissionIdentityComparisonKind, TestPermissionIdentityKeysRow, TestPermissionIdentityTargetRow} from '../../src/types/tests/TestPermissionTypes';
import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, describe, expect, it} from 'vitest';
import {AppDataSource, initDataSource} from '../../src/backend/modules/database/dataSource';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {sqlTextEqual, sqlUuidEqual, sqlUuidKey} from '../../src/backend/modules/database/utils/textComparison';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, withIntegrationDatabaseFixture,
} from '../support/database';

const table = `permission_identity_${randomUUID().replaceAll('-', '')}`;
const uuid = 'a1234567-b89c-4def-a123-456789abcdef';
const otherUuid = 'a1234567-b89c-4def-a123-456789abcdee';
let runner: QueryRunner;
let created = false;

const uuidCases: readonly TestPermissionIdentityComparisonCase[] = [
    {label: 'equal UUID', left: uuid, right: uuid, expected: 1},
    {label: 'UUID case', left: uuid.toUpperCase(), right: uuid, expected: 1},
    {label: 'different UUID', left: uuid, right: otherUuid, expected: 0},
    {label: 'NULL left UUID', left: null, right: uuid, expected: null},
    {label: 'NULL right UUID', left: uuid, right: null, expected: null},
    {label: 'two NULL UUIDs', left: null, right: null, expected: null},
];

// Expected truth is the logical contract, independent of the old SQL renderer and physical collation equality.
const textCases: readonly TestPermissionIdentityComparisonCase[] = [
    {label: 'UUID-looking text exact', left: uuid, right: uuid, expected: 1},
    {label: 'UUID-looking text case is distinct', left: uuid.toUpperCase(), right: uuid, expected: 0},
    {label: 'different UUID-looking text', left: uuid, right: otherUuid, expected: 0},
    {label: 'NULL left text', left: null, right: uuid, expected: null},
    {label: 'NULL right text', left: uuid, right: null, expected: null},
    {label: 'two NULL text values', left: null, right: null, expected: null},
    {label: 'opaque exact', left: 'Retained-Root', right: 'Retained-Root', expected: 1},
    {label: 'opaque case is distinct', left: 'Retained-Root', right: 'retained-root', expected: 0},
    {label: 'accent is distinct', left: 'Retained-é', right: 'Retained-e', expected: 0},
    {label: 'Unicode exact', left: 'Røöt-Ä-漢', right: 'Røöt-Ä-漢', expected: 1},
    {label: 'Unicode case is distinct', left: 'Røöt-Ä-漢', right: 'røöt-ä-漢', expected: 0},
    {label: 'trailing space is distinct', left: 'Retained', right: 'Retained ', expected: 0},
    {label: 'matching trailing spaces', left: 'Retained ', right: 'Retained ', expected: 1},
    {label: 'UUID trailing space is distinct', left: uuid, right: `${uuid} `, expected: 0},
    {label: 'empty exact', left: '', right: '', expected: 1},
    {label: 'empty and space are distinct', left: '', right: ' ', expected: 0},
    {label: 'punctuation exact', left: 'Root:a|b[]', right: 'Root:a|b[]', expected: 1},
    {label: 'quoted controls exact', left: "Root'\\\n\u0000", right: "Root'\\\n\u0000", expected: 1},
    {label: 'non-UUID case is distinct', left: 'z1234567-b89c-4def-a123-456789abcdef', right: 'Z1234567-B89C-4DEF-A123-456789ABCDEF', expected: 0},
];

/**
 * Replace rows only in this held runner's owned temporary table with explicit left/right truth vectors.
 * Choose the shared UUID or exact-text expression for the selected physical column pair and retain row order.
 * Compare every labelled expected result, preserving SQL NULL and normalizing driver numeric representations.
 * Neither the expression implementation nor a mocked equality oracle supplies the expected truth.
 */
async function compareMany(left: TestPermissionIdentityColumn, right: TestPermissionIdentityColumn,
    fixtures: readonly TestPermissionIdentityComparisonCase[], kind: TestPermissionIdentityComparisonKind): Promise<void> {
    await runner.manager.createQueryBuilder().delete().from(table).execute();
    await runner.manager.createQueryBuilder().insert().into(table, ['id', left, right])
        .values(fixtures.map((fixture, index) => ({id: index + 1, [left]: fixture.left, [right]: fixture.right}))).execute();

    // Run the production logical comparator on real columns, then compare each independent truth in fixture order.
    const equal = kind === 'uuid' ? sqlUuidEqual : sqlTextEqual;
    const rows = await runner.manager.createQueryBuilder().select(equal(`identity.${left}`, `identity.${right}`), 'matched')
        .from(table, 'identity').orderBy('identity.id')
        .getRawMany<TestPermissionIdentityComparisonRow>();
    expect(rows).toHaveLength(fixtures.length);
    for (const [index, fixture] of fixtures.entries()) {
        const matched = rows[index]!.matched;
        expect(matched === null ? null : Number(matched), `${left}/${right} ${kind}: ${fixture.label}`).toBe(fixture.expected);
    }
}

/**
 * Populate one actual column from the left values and compare every right value as a bound SQL parameter.
 * One labelled aggregate selects each fixture row without dropping SQL NULL semantics; the selected
 * UUID/exact-text helper remains production code. Inspect every independent expected result after the
 * real query, preserving mixed driver column and parameter-encoding behavior.
 */
async function compareBoundMany(column: TestPermissionIdentityColumn,
    fixtures: readonly TestPermissionIdentityComparisonCase[], kind: TestPermissionIdentityComparisonKind): Promise<void> {
    await runner.manager.createQueryBuilder().delete().from(table).execute();
    await runner.manager.createQueryBuilder().insert().into(table, ['id', column])
        .values(fixtures.map((fixture, index) => ({id: index + 1, [column]: fixture.left}))).execute();

    // Each aggregate isolates its own row while the right value stays bound through the driver's parameter path.
    const equal = kind === 'uuid' ? sqlUuidEqual : sqlTextEqual;
    const query = runner.manager.createQueryBuilder().from(table, 'identity');
    for (const [index, fixture] of fixtures.entries()) {
        query.addSelect(`MAX(CASE WHEN identity.id = :row${index} THEN ${equal(`identity.${column}`, `:key${index}`)} END)`, `matched${index}`)
            .setParameter(`row${index}`, index + 1).setParameter(`key${index}`, fixture.right);
    }

    // Require the aggregate row and retain SQL NULL rather than coercing it into a false or missing result.
    const row = await query.getRawOne<Record<string, unknown>>();
    expect(row).toBeDefined();
    for (const [index, fixture] of fixtures.entries()) {
        const matched = row![`matched${index}`];
        expect(matched === null ? null : Number(matched), `${column}/bound ${kind}: ${fixture.label}`).toBe(fixture.expected);
    }
}

/**
 * Admit the test database name, initialize a connection and verify this runner's exact current database.
 * Read actual Profile primary-column metadata to choose the supported native UUID or binary varchar fixture.
 * Create one uniquely named temporary table with UUID and mixed UTF8/UCS2 comparison columns, retaining
 * the runner until teardown. No application synchronization, data reset or installed-column rewrite occurs.
 */
async function prepareIdentityComparisonFixture(): Promise<void> {
    if (!/test/i.test(process.env.TEST_DB_NAME ?? '')) throw new Error('Identity comparison requires a disposable test database');

    // This connection-only suite never synchronizes or clears the application schema.
    await initDataSource();
    runner = AppDataSource.createQueryRunner();
    await runner.connect();
    const target: TestPermissionIdentityTargetRow[] = await runner.query('SELECT DATABASE() AS name');
    expect(target).toEqual([{name: process.env.TEST_DB_NAME}]);
    const type = AppDataSource.driver.normalizeType(AppDataSource.getMetadata(Profile).primaryColumns[0]!);
    if (type !== 'uuid' && type !== 'varchar') throw new Error(`Unsupported driver UUID fixture storage: ${type}`);
    const uuidDefinition = type === 'uuid' ? 'uuid' : 'varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin';

    // A temporary table belongs only to this held runner, including on a failed assertion.
    await runner.query(`CREATE TEMPORARY TABLE \`${table}\` (
        id int PRIMARY KEY,
        uuid_left ${uuidDefinition} NULL, uuid_right ${uuidDefinition} NULL,
        utf8_bin varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        utf8_ci varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci NULL,
        ucs2_ci varchar(128) CHARACTER SET ucs2 COLLATE ucs2_general_ci NULL
    ) ENGINE=InnoDB`);
    created = true;
}

/**
 * Register independent UUID-value and opaque exact-text truth vectors on actual driver and text column types.
 * The shared hook owns one connection-local temporary table; nested factories select ordered collation pairs
 * or bound-parameter columns while cases retain independently stated equality and NULL expectations.
 * Definition performs no SQL itself, changes no application schema or collation defaults, and preserves guarded runner cleanup.
 */
describe('UUID values and exact text on actual driver column types', () => {
    beforeAll(

        /**
         * Invoke named connection/temporary-table preparation through the tracked integration lifetime owner.
         * Await actual completion under the existing hook budget before any truth-vector matrix writes rows.
         * The hook does not change SQL mode, collation defaults or the application schema to suit the helpers.
         */
        async () => {
            await withIntegrationDatabaseFixture(prepareIdentityComparisonFixture)();
        }, 30_000);

    afterAll(

        /**
         * Drain all registered comparison work before dropping this runner's owned temporary table if created.
         * Release the runner even when drop fails, then close the datasource through the outer finally.
         * Cleanup retains original framework failures and touches no application table or another connection's fixture.
         */
        async () => {
            await drainIntegrationDatabaseFixtures();
            try {
                if (runner && !runner.isReleased) {
                    try { if (created) await runner.query(`DROP TEMPORARY TABLE \`${table}\``); }
                    finally { await runner.release(); }
                }
            } finally { await closeIntegrationDatabase(); }
        });
    afterEach(drainIntegrationDatabaseFixtures);

    /**
     * Apply explicit UUID equality/NULL vectors to actual native driver UUID columns.
     * Then compare an uppercase UTF8 source transported through labelled binary bytes with a bound UUID key.
     * Both canonical keys must equal independently expected lowercase Buffer bytes without coercing opaque text.
     */
    it('compares every driver UUID truth and canonicalizes common-UTF8 intermediate keys', withIntegrationDatabaseFixture(async () => {
        await compareMany('uuid_left', 'uuid_right', uuidCases, 'uuid');
        await runner.manager.createQueryBuilder().update(table).set({utf8_bin: uuid.toUpperCase()})
            .where('id = :id', {id: 1}).execute();

        // The source graph labels common UTF-8 bytes before binary transport; an unlabelled UCS2 cast loses its encoding.
        const rows = await runner.manager.createQueryBuilder()
            .select(sqlUuidKey('BINARY CONVERT(identity.utf8_bin USING utf8mb4)'), 'leftKey')
            .addSelect(sqlUuidKey(':key'), 'rightKey').from(table, 'identity').where('identity.id = :id', {id: 1}).setParameter('key', uuid)
            .getRawMany<TestPermissionIdentityKeysRow>();
        expect(rows).toEqual([{leftKey: Buffer.from(uuid), rightKey: Buffer.from(uuid)}]);
    }));

    /**
     * Define the same independent comparison case for the supplied ordered left/right column names.
     * Each matrix row carries actual implicit collation and encoding choices into later UUID/text comparisons
     * and canonical-byte assertions. This definition does not execute SQL, derive expected equality from the
     * database collation, or share a computed answer across the opposite column direction.
     */
    describe.each([
        {left: 'utf8_bin', right: 'utf8_ci'},
        {left: 'utf8_ci', right: 'utf8_bin'},
        {left: 'utf8_ci', right: 'ucs2_ci'},
        {left: 'ucs2_ci', right: 'utf8_ci'},
    ] satisfies readonly TestPermissionIdentityColumnPair[])(
        'retained mixed implicit collations $left / $right', ({left, right}) => {

            /**
             * For each ordered mixed-collation column pair, run all independent UUID and exact-text truth vectors.
             * Then persist equivalent UUID spellings and compare their real SQL canonical byte keys.
             * The same Buffer result must survive opposite column direction and UTF8/UCS2 encoding, without
             * reusing physical collation equality as the expected logical answer.
             */
            it('keeps every UUID/exact-text truth and equivalent grouping key', withIntegrationDatabaseFixture(async () => {
                await compareMany(left, right, uuidCases, 'uuid');
                await compareMany(left, right, textCases, 'text');
                await runner.manager.createQueryBuilder().update(table).set({[left]: uuid.toUpperCase(), [right]: uuid})
                    .where('id = :id', {id: 1}).execute();
                const rows = await runner.manager.createQueryBuilder().select(sqlUuidKey(`identity.${left}`), 'leftKey')
                    .addSelect(sqlUuidKey(`identity.${right}`), 'rightKey').from(table, 'identity').where('identity.id = :id', {id: 1})
                    .getRawMany<TestPermissionIdentityKeysRow>();
                expect(rows).toEqual([{leftKey: Buffer.from(uuid), rightKey: Buffer.from(uuid)}]);
            }));
        });

    /**
     * Define a bound-parameter comparison case for the supplied actual text-column name.
     * The later tracked case runs both independently labelled exact-text and UUID vectors against that column,
     * retaining real driver parameter encoding and NULL outcomes. This factory only registers the case;
     * temporary-table preparation, SQL execution and cleanup remain with their existing owners.
     */
    describe.each(['utf8_bin', 'utf8_ci', 'ucs2_ci'] satisfies readonly TestPermissionIdentityColumn[])(
        'bound parameter against $0', column => {

            /**
             * For each supported text column, compare all exact-text vectors and then all UUID vectors.
             * Every right operand remains an actual bound parameter and each fixture has an independently labelled
             * expected truth, including SQL NULL. This protects driver parameter encoding as well as column equality.
             */
            it('keeps every bound exact-text and UUID truth', withIntegrationDatabaseFixture(async () => {
                await compareBoundMany(column, textCases, 'text');
                await compareBoundMany(column, uuidCases, 'uuid');
            }));
        });
});
