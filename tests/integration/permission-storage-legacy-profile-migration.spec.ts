import {randomUUID} from 'node:crypto';
import type {QueryRunner} from 'typeorm';
import {afterAll, beforeAll, describe, expect, it, vi} from 'vitest';
import {AddNormalizedPermissionStorage1793318400000} from '../../src/backend/migrations/1793318400000-AddNormalizedPermissionStorage';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import {PermissionGroupMember} from '../../src/backend/modules/database/entities/permissions/PermissionGroupMember';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as admin from '../../src/backend/modules/database/services/EntityAdminService';
import * as storageService from '../../src/backend/modules/database/services/PermissionStorageService';
import * as userService from '../../src/backend/modules/database/services/UserService';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {closeIntegrationDatabase, initializeIntegrationDatabase} from '../support/database';
import {snapshotMigrationDatabase} from '../support/migrationSnapshot';
import {pauseAfterQuery, requireQueryAttempt} from '../support/queryScheduling';

const migration = new AddNormalizedPermissionStorage1793318400000();
let runner: QueryRunner;

/** Retain full production metadata while changing only a historical identity's physical storage and actual FKs. */
async function prepareTextIdentity(tableName: 'profiles' | 'guests', storage: 'char' | 'varchar'): Promise<void> {
    await AppDataSource.synchronize(true);
    await migration.down(runner);
    const tableNames: Array<{name: string}> = await runner.query(`SELECT TABLE_NAME AS name
        FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'`);
    const tables = await runner.getTables(tableNames.map(table => table.name));
    const references = tables.flatMap(table => table.foreignKeys.filter(key => key.referencedTableName === tableName)
        .map(key => ({table, key})));
    expect(references.length).toBeGreaterThan(0);
    for (const {table, key} of references) await runner.dropForeignKey(table, key);
    const changed = new Set<string>();
    for (const {table, key} of references) {
        expect(key.columnNames).toHaveLength(1);
        const column = table.findColumnByName(key.columnNames[0])!;
        const identity = `${table.name}.${column.name}`;
        if (changed.has(identity)) continue;
        changed.add(identity);
        await runner.query(`ALTER TABLE ${runner.connection.driver.escape(table.name)}
            MODIFY ${runner.connection.driver.escape(column.name)} ${storage}(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin
            ${column.isNullable ? 'NULL' : 'NOT NULL'}`);
    }
    await runner.query(`ALTER TABLE ${tableName} MODIFY id ${storage}(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL`);
    for (const {table, key} of references) await runner.createForeignKey(table.name, key);
    await migration.up(runner);
}

/** Create real Guests and Profiles before retaining two distinct binary-text spellings as historical fixture evidence. */
async function createGuestAliases() {
    const first = await userService.createGuest('Lowercase physical Guest');
    const second = await userService.createGuest('Uppercase physical Guest');
    const lowerId = 'aabbccdd-0000-0000-0000-000000000002';
    const upperId = lowerId.toUpperCase();
    await runner.query('UPDATE guests SET id = ? WHERE id = ?', [lowerId, first.id]);
    await runner.query('UPDATE guests SET id = ? WHERE id = ?', [upperId, second.id]);
    return {first: first.profile, second: second.profile, lowerId, upperId};
}

describe('normalized permission persistence with historical text identities', () => {
    beforeAll(async () => {
        // This file owns the guarded disposable schema serially, like every integration suite.
        await initializeIntegrationDatabase();
        runner = AppDataSource.createQueryRunner();
        await runner.connect();
    });

    afterAll(async () => {
        if (runner && !runner.isReleased) await runner.release();
        await closeIntegrationDatabase();
    });

    it.each(['char', 'varchar'] as const)('refuses ambiguous case aliases in %s Profiles before creating target tables', async storage => {
        await AppDataSource.dropDatabase();
        await runner.query(`CREATE TABLE profiles (id ${storage}(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
            source_note varchar(255) NOT NULL, PRIMARY KEY (id)) ENGINE=InnoDB`);
        const profileId = 'aabbccdd-0000-0000-0000-000000000001';
        await runner.query('INSERT INTO profiles (id, source_note) VALUES (?, ?), (?, ?)',
            [profileId, 'First physical identity', profileId.toUpperCase(), 'Distinct physical identity with the same semantic UUID']);
        const before = await snapshotMigrationDatabase(runner);
        await expect(migration.up(runner)).rejects.toThrow();
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    });

    it.each(['char', 'varchar'] as const)('refuses a truncated %s Profile primary key without rewriting source evidence', async storage => {
        await AppDataSource.dropDatabase();
        await runner.query(`CREATE TABLE profiles (id ${storage}(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
            source_note varchar(255) NOT NULL, PRIMARY KEY (id(1))) ENGINE=InnoDB`);
        await runner.query('INSERT INTO profiles (id, source_note) VALUES (?, ?)', [randomUUID(), 'Original truncated-key source evidence']);
        const before = await snapshotMigrationDatabase(runner);
        await expect(migration.up(runner)).rejects.toThrow();
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    });

    it.each(['char', 'varchar'] as const)('writes real policy and membership FKs using retained uppercase %s Profile spelling', async storage => {
        await prepareTextIdentity('profiles', storage);

        const owner = await persistIntegrationProfile();
        const profileId = owner.id.toUpperCase();
        await runner.query('UPDATE profiles SET id = ? WHERE id = ?', [profileId, owner.id]);
        const root = await AppDataSource.getRepository(PackingList).save({id: randomUUID(), title: 'Historical text FK runtime', owner: {id: profileId}});
        const resource = {resourceType: 'packing' as const, resourceId: root.id};
        const groupId = await admin.withLockedPermissionWrite(resource, [owner.id, profileId], async (manager, context) => {
            expect(context.profileReferences).toEqual([{id: profileId, userId: owner.user!.id, guestId: null}]);
            await admin.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: owner.id},
                [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]);
            const group = await storageService.createPermissionGroup(manager, resource, 'Historical spelling member');
            await storageService.replacePermissionGroupMembers(manager, resource, group.id, [owner.id, profileId]);
            expect(await manager.getRepository(PermissionGroupMember).findBy({groupId: group.id}))
                .toEqual([expect.objectContaining({profileId})]);
            return group.id;
        });
        const personal = await AppDataSource.getRepository(PermissionPersonalPolicy).findOneByOrFail(resource);
        expect(personal.profileId).toBe(profileId);
        const facts = await userService.withUserTransaction(manager => userService.lockProfileReferences(manager, [owner.id]));
        expect(facts).toEqual([{id: profileId, userId: owner.user!.id, guestId: null}]);
        const snapshot = await admin.readPermissionInputs([resource], owner.id);
        expect(snapshot[0].personal?.decisions).toEqual([{capability: 'resource.read', responsibility: 'use', value: 'allow'}]);
        expect(snapshot[0].groups).toEqual([{id: groupId, decisions: []}]);
        const current = await userService.withUserTransaction(manager => admin.readCurrentPermissionInputs(manager, resource, owner.id));
        expect(current).toEqual(snapshot[0]);
    }, 30_000);

    it('rejects different physical Guest aliases in one admitted scope before retaining owner fences', async () => {
        await prepareTextIdentity('guests', 'varchar');
        const {first, second} = await createGuestAliases();
        const owner = await persistIntegrationProfile();
        const root = await AppDataSource.getRepository(PackingList).save({id: randomUUID(), title: 'Ambiguous actual Guest owners', owner: {id: owner.id}});
        const resource = {resourceType: 'packing' as const, resourceId: root.id};
        let entered = false;
        let ownerFenceStarted = false;
        const realLogQuery = AppDataSource.logger.logQuery.bind(AppDataSource.logger);
        const observer = vi.spyOn(AppDataSource.logger, 'logQuery').mockImplementation((query, parameters, connection) => {
            if (query.includes('FROM `guests`') && query.includes('FOR UPDATE')) ownerFenceStarted = true;
            realLogQuery(query, parameters, connection);
        });
        try {
            await expect(admin.withLockedPermissionWrite(resource, [first.id, second.id], async manager => {
                entered = true;
                await storageService.createPermissionGroup(manager, resource, 'Must not exist');
            })).rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-owner'});
        } finally {
            observer.mockRestore();
        }
        expect(entered).toBe(false);
        expect(ownerFenceStarted).toBe(false);
        expect((await admin.readPermissionAccess([resource]))[0].groups).toEqual([]);
    }, 30_000);

    it('rejects drift to an unplanned physical Guest alias after real discovery before entering the Save', async () => {
        await prepareTextIdentity('guests', 'varchar');
        const {first, second, lowerId, upperId} = await createGuestAliases();
        await AppDataSource.getRepository(Profile).delete(second.id);
        const owner = await persistIntegrationProfile();
        const root = await AppDataSource.getRepository(PackingList).save({id: randomUUID(), title: 'Guest physical-owner drift', owner: {id: owner.id}});
        const resource = {resourceType: 'packing' as const, resourceId: root.id};
        const discovery = pauseAfterQuery((query, parameters) => query.includes('FROM `profiles`') && query.includes(' IN (')
            && !query.includes('FOR UPDATE') && !query.includes('LOCK IN SHARE MODE') && parameters?.includes(first.id) === true);
        let entered = false;
        const save = admin.withLockedPermissionWrite(resource, [first.id], async manager => {
            entered = true;
            await admin.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: first.id},
                [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]);
        });
        try {
            await requireQueryAttempt(discovery.reached, save);
            expect((await runner.query('SELECT guest_id AS guestId FROM profiles WHERE id = ?', [first.id]))[0]).toEqual({guestId: lowerId});
            // This is controlled physical drift, not a newly invented Guest-transfer business operation.
            await runner.query('UPDATE profiles SET guest_id = ? WHERE id = ?', [upperId, first.id]);
            discovery.release();
            await expect(save).rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'unplanned-owner'});
        } finally {
            discovery.release();
            await Promise.allSettled([save]);
            discovery.stop();
        }
        expect(entered).toBe(false);
        expect((await admin.readPermissionAccess([resource]))[0].personal).toEqual([]);
    }, 30_000);

    it.each(['char', 'varchar'] as const)('preserves %s Profile storage and real FK actions through actual up/down SQL', async storage => {
        // Build a genuinely historical parent shape instead of synchronizing modern UUID metadata.
        // dropDatabase is confined to this already verified dedicated TEST_DB_NAME and test account.
        await AppDataSource.dropDatabase();
        await runner.query(`CREATE TABLE profiles (id ${storage}(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
            source_note varchar(255) NOT NULL, PRIMARY KEY (id)) ENGINE=InnoDB`);
        const profileId = randomUUID();
        const nextProfileId = randomUUID();
        const resourceId = randomUUID();
        await runner.query('INSERT INTO profiles (id, source_note) VALUES (?, ?)', [profileId, 'Exact historical parent evidence']);
        const preceding = await snapshotMigrationDatabase(runner);
        await migration.up(runner);
        await migration.up(runner);
        expect((await snapshotMigrationDatabase(runner)).filter(table => table.name === 'profiles')).toEqual(preceding);

        const personalTable = (await runner.getTable('permission_personal_policies'))!;
        const membershipTable = (await runner.getTable('permission_group_members'))!;
        for (const table of [personalTable, membershipTable]) {
            expect(table.findColumnByName('profile_id')).toMatchObject({type: storage, length: '36', collation: 'utf8mb4_bin'});
            expect(table.foreignKeys.find(key => key.columnNames.includes('profile_id')))
                .toMatchObject({referencedTableName: 'profiles', onUpdate: 'CASCADE', onDelete: 'CASCADE'});
        }
        // TypeORM omits charset on some hydrated TableColumn instances. information_schema
        // supplies the actual physical charset/collation rather than asserting that JS detail.
        const physical: Array<{tableName: string; characterSet: string; collation: string}> = await runner.query(`
            SELECT TABLE_NAME AS tableName, CHARACTER_SET_NAME AS characterSet, COLLATION_NAME AS collation
            FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
            AND ((TABLE_NAME = 'profiles' AND COLUMN_NAME = 'id')
                OR (TABLE_NAME IN ('permission_personal_policies', 'permission_group_members') AND COLUMN_NAME = 'profile_id'))`);
        expect(physical).toHaveLength(3);
        for (const column of physical) expect(column).toMatchObject({characterSet: 'utf8mb4', collation: 'utf8mb4_bin'});

        await runner.query(`INSERT INTO permission_personal_policies
            (id, resource_type, resource_id, profile_id, created_by) VALUES (7, 'survey', ?, ?, 42)`, [resourceId, profileId]);
        await runner.query(`INSERT INTO permission_personal_decisions
            (policy_id, capability, responsibility, value) VALUES (7, 'resource.read', 'use', 'allow')`);
        const groupId = randomUUID();
        await runner.query(`INSERT INTO permission_groups (id, resource_type, resource_id, name)
            VALUES (?, 'survey', ?, 'Historical direct membership')`, [groupId, resourceId]);
        await runner.query('INSERT INTO permission_group_members (group_id, profile_id) VALUES (?, ?)', [groupId, profileId]);
        const populated = await snapshotMigrationDatabase(runner);
        await expect(migration.down(runner)).rejects.toThrow();
        expect(await snapshotMigrationDatabase(runner)).toEqual(populated);

        // Actual FK updates retain the numeric policy identity/attribution and direct membership.
        await runner.query('UPDATE profiles SET id = ? WHERE id = ?', [nextProfileId, profileId]);
        expect(await runner.query('SELECT id, profile_id AS profileId, created_by AS createdBy FROM permission_personal_policies'))
            .toEqual([{id: 7, profileId: nextProfileId, createdBy: 42}]);
        expect(await runner.query('SELECT profile_id AS profileId FROM permission_group_members'))
            .toEqual([{profileId: nextProfileId}]);
        await runner.query('DELETE FROM profiles WHERE id = ?', [nextProfileId]);
        expect(await runner.query('SELECT id FROM permission_personal_policies')).toEqual([]);
        expect(await runner.query('SELECT policy_id FROM permission_personal_decisions')).toEqual([]);
        expect(await runner.query('SELECT group_id FROM permission_group_members')).toEqual([]);
        expect(await runner.query('SELECT id FROM permission_groups')).toEqual([{id: groupId}]);

        // Clear only deliberate target fixtures before the safe empty reversal; preserve a parent
        // sentinel to prove down does not remove/rebuild the independently owned historical source.
        await runner.query('DELETE FROM permission_groups WHERE id = ?', [groupId]);
        await runner.query('INSERT INTO profiles (id, source_note) VALUES (?, ?)', [profileId, 'Retained through empty down']);
        const sourceBeforeDown = (await snapshotMigrationDatabase(runner)).filter(table => table.name === 'profiles');
        await migration.down(runner);
        expect(await snapshotMigrationDatabase(runner)).toEqual(sourceBeforeDown);
    }, 30_000);
});
