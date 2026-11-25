/**
 * Verifies predecessor conversion's read-only checks, O1 cleanup, R12 retirement and TypeORM execution boundary.
 * Real guarded MySQL/MariaDB schemas provide masks, current source relations and
 * target physical storage. Only the explicit write preparation deletes verified orphans.
 */

import {randomUUID} from 'node:crypto';
import type {QueryRunner} from 'typeorm';
import type {PermissionPair} from '../../src/types/server/PermissionTypes';
import type {CombEntityType} from '../../src/types/shared/UtilityTypes';
import type {TestValueCallback} from '../../src/types/tests/TestTypes';
import {ENTITY_ITEMS} from '../../src/common/lib/entityIdentity';
import {DataSource} from 'typeorm';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {AppDataSource as OperatorDataSource} from '../../migrationDataSource';
import {migrations} from '../../src/backend/modules/database/__index__';
import {CanonicalUuidPermissionStorage1794787200000} from '../../src/backend/migrations/1794787200000-CanonicalUuidPermissionStorage';
import {AddPermissionLinkConfirmation1794960000000} from '../../src/backend/migrations/1794960000000-AddPermissionLinkConfirmation';
import {
    ConvertPermissions1795564800000, mapPermissionConversionMask, preflightLegacyPermissionConversion,
    prepareLegacyPermissionConversionForWrite, writeLegacyPermissionConversion,
} from '../../src/backend/migrations/1795564800000-ConvertPermissions';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PERMISSION_STORAGE_TABLES} from '../../src/backend/modules/database/utils/migrations/permissionSchema';
import {ActivityAssignment} from '../../src/backend/modules/database/entities/activity/ActivityAssignment';
import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import {DriversAssignment} from '../../src/backend/modules/database/entities/drivers/DriversAssignment';
import {DriversItem} from '../../src/backend/modules/database/entities/drivers/DriversItem';
import {DriversList} from '../../src/backend/modules/database/entities/drivers/DriversList';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import {PermissionAudiencePolicy} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {preparedPermissionsAllow} from '../../src/backend/modules/permissions/evaluation/compilation';
import {getPreparedPermissionsOnManager} from '../../src/backend/modules/permissions/evaluation/evaluator';
import {createActivitySlotEntity, createDriversItemEntity, createPackingItemEntity} from '../factories/integrationEntityFactory';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {EntityAdminAssignment, EntityPermissions} from '../fixtures/permissions/predecessorEntities';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {snapshotMigrationDatabase} from '../support/migrationSnapshot';
import {
    clearIntegrationDatabaseRows, closeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    initializeIntegrationDatabase, withIntegrationDatabaseFixture,
} from '../support/database';
import {
    createPredecessorPermissionTables, dropPredecessorPermissionTables, openPredecessorPermissionDataSource,
} from '../support/predecessorPermissionDatabase';

let runner: QueryRunner;
let predecessor: DataSource;
const predecessorTables = ['entity_permissions', 'entity_admin_assignments'];
const completeEventSettings = 4 | 8 | 256;
const manageEventRegistrations = 512;
const registerForEvent = 4096;

/**
 * Seed a genuine legacy relationship, two broad audience inputs and a named header.
 * Its stored owner, file and timestamps are independently read back during assertions.
 */
async function seedLegacySources(packingId = randomUUID()) {
    const owner = await persistIntegrationProfile();
    const recipient = await persistIntegrationProfile();
    const event = await AppDataSource.getRepository(Event).save({
        id: randomUUID(), owner: {id: owner.id}, title: 'Legacy Event', startDate: '2027-06-01', endDate: '2027-06-03',
    });
    const child = await AppDataSource.getRepository(PackingList).save({
        id: packingId, owner: {id: recipient.id}, event: {id: event.id},
        title: 'Legacy Packing', headerImg: 'uploads/headerImgs/retained.png',
    });
    await predecessor.getRepository(EntityPermissions).save([
        {id: 10, entityType: 'packing', entityId: child.id, audience: 'public', perms: 8192},
        {id: 11, entityType: 'packing', entityId: child.id, audience: 'guest', perms: 262144},
        {id: 12, entityType: 'packing', entityId: child.id, audience: 'participant', perms: 1},
    ]);
    await predecessor.getRepository(EntityAdminAssignment).save({
        id: 15, entityType: 'packing', entityId: child.id, profile: {id: recipient.id}, createdBy: 42, perms: 0,
    });
    return {owner, recipient, event, child};
}

/** Seed the same retained item and the exact typed absence fixtures for each independent O1 proof. */
async function seedOrphanCleanupSources() {
    const {owner, recipient, child} = await seedLegacySources('86749baf-7fc4-4d20-b1fc-717e4cadad8c');
    const legacy = predecessor.getRepository(EntityPermissions);
    const personal = predecessor.getRepository(EntityAdminAssignment);
    const item = await AppDataSource.getRepository(PackingItem).save(Object.assign(
        createPackingItemEntity({entity: child, profile: owner}), {id: '6e1e887b-0864-43ba-9c4b-38c557a7db57'}));
    await legacy.save({id: 20, entityType: 'packingItem', entityId: item.id, audience: 'guest', perms: 2147483648});
    const types = ['event', 'packing', 'drivers', 'activity', 'packingItem', 'driversItem', 'activitySlot'] as const;
    const missing = types.map((entityType, index) => ({id: 30 + index, entityType,
        entityId: entityType === 'packingItem' ? child.id : randomUUID(), audience: 'public' as const, perms: 8192}));

    /** Persist both legacy families only when the case has finished its pristine read. */
    async function insertOrphans(): Promise<void> {
        await legacy.save(missing);
        await personal.save({id: 30, entityType: 'driversItem', entityId: missing[5].entityId,
            profile: {id: recipient.id}, createdBy: 42, perms: 1});
    }
    return {owner, recipient, child, item, legacy, personal, missing, insertOrphans};
}

/** Read the small O1 refusal fixture's two legacy families and actual receiving state on the supplied runner. */
async function readOrphanRefusalEvidence(queryRunner: QueryRunner) {
    const targets = PERMISSION_STORAGE_TABLES.map(name => queryRunner.connection.driver.escape(name));
    const counts = targets.map(table => `(SELECT COUNT(*) FROM ${table}) AS ${table}`).join(', ');
    const [receivingCounts] = await queryRunner.query(`SELECT ${counts}`);
    const audience = await queryRunner.query('SELECT * FROM entity_permissions ORDER BY id');
    const personal = await queryRunner.query('SELECT * FROM entity_admin_assignments ORDER BY id');
    const authoredTargets = await queryRunner.manager.getRepository(PermissionAudiencePolicy).find({order: {id: 'ASC'}});
    return {audience, personal, receivingCounts, authoredTargets};
}

/** Hold an actual TypeORM migration transaction and retain it until the exact preflight result settles. */
async function preflight() {
    await runner.startTransaction();
    try {
        return await preflightLegacyPermissionConversion(runner);
    } finally {
        await runner.rollbackTransaction();
    }
}

/** Observe only the prepared writer's DML on a fresh fixture transaction, without asserting executor behavior here. */
async function runObservedConversion(afterQuery?: TestValueCallback<string, void>): Promise<void> {
    const createRunner = AppDataSource.createQueryRunner.bind(AppDataSource);
    const observed = vi.spyOn(AppDataSource, 'createQueryRunner').mockImplementation(mode => {
        const conversionRunner = createRunner(mode);
        const execute: QueryRunner['query'] = conversionRunner.query.bind(conversionRunner);
        vi.spyOn(conversionRunner, 'query').mockImplementation(async (sql, values, structured?: true) => {

            // A history query or implicitly committing DDL must fail before touching either schema or data.
            if (/\bmigrations\b/iu.test(sql) || values?.includes('migrations') || /^\s*(?:CREATE|ALTER|DROP|TRUNCATE|RENAME)\b/iu.test(sql)) {
                throw new Error('Conversion attempted migration history access or DDL');
            }
            const result = structured ? await execute(sql, values, true) : await execute(sql, values);
            afterQuery?.(sql);
            return result;
        });
        return conversionRunner;
    });
    try {
        await AppDataSource.transaction(async manager => {
            const selected = manager.queryRunner!;
            await writeLegacyPermissionConversion(selected, await preflightLegacyPermissionConversion(selected));
        });
    } finally {
        observed.mockRestore();
    }
}

/** Report physical drift while identifying the native history and required Activity trigger separately. */
function compareSynchronizedSchemas(synchronized: Awaited<ReturnType<typeof snapshotMigrationDatabase>>,
    migrated: Awaited<ReturnType<typeof snapshotMigrationDatabase>>) {
    /** Strip the current row allocation and data from an independently read table snapshot. */
    function structure({name, definition, triggers}: (typeof synchronized)[number]) {
        return {name, definition: definition.replace(/\sAUTO_INCREMENT=\d+\b/u, ''), triggers};
    }

    /** Find unmatched occurrences without treating a reordering as a newly added clause. */
    function unmatched(clauses: readonly string[], other: readonly string[]): string[] {
        const remaining = [...other];
        return clauses.filter(clause => {
            const match = remaining.indexOf(clause);
            if (match < 0) return true;
            remaining.splice(match, 1);
            return false;
        });
    }

    const nativeHistory = migrated.find(table => table.name === 'migrations');
    expect(synchronized.some(table => table.name === 'migrations')).toBe(false);
    expect(nativeHistory?.rows).toBeDefined();

    const activityTriggerTable = 'activity_assignment_roles';
    const activityTrigger = migrated.find(table => table.name === activityTriggerTable)?.triggers.find(trigger => {
        const {name, event, timing} = JSON.parse(trigger);
        return name === 'trg_check_slot_role_limit' && event === 'INSERT' && timing === 'BEFORE';
    });
    expect(activityTrigger).toBeDefined();

    const expected = new Map(synchronized.map(table => [table.name, structure(table)]));
    const application = migrated.filter(table => table !== nativeHistory);
    const actual = new Map(application.map(table => [table.name, structure(table)]));
    const added = application.filter(table => !expected.has(table.name)).map(table => table.name);
    const removed = synchronized.filter(table => !actual.has(table.name)).map(table => table.name);
    const changed = application.flatMap(table => {
        const before = expected.get(table.name);
        if (!before) return [];
        const after = actual.get(table.name)!;
        const beforeClauses = before.definition.split('\n').map(line => line.trim().replace(/,$/u, ''));
        const afterClauses = after.definition.split('\n').map(line => line.trim().replace(/,$/u, ''));
        const synchronizedOnly = unmatched(beforeClauses, afterClauses);
        const migratedOnly = unmatched(afterClauses, beforeClauses);
        const reordered = before.definition !== after.definition && !synchronizedOnly.length && !migratedOnly.length;
        const synchronizedTriggers = unmatched(before.triggers, after.triggers);
        const migratedTriggers = unmatched(after.triggers, before.triggers)
            .filter(trigger => table.name !== activityTriggerTable || trigger !== activityTrigger);
        return reordered || synchronizedOnly.length || migratedOnly.length || synchronizedTriggers.length || migratedTriggers.length
            ? [{name: table.name, reordered, synchronizedOnly, migratedOnly, synchronizedTriggers, migratedTriggers}] : [];
    });
    const differences = {added, removed, changed};
    const typeOrmHistory = nativeHistory?.definition;
    const requiredActivityCapacityTrigger = activityTrigger && JSON.parse(activityTrigger);
    console.info('Synchronized and migrated schema comparison:',
        JSON.stringify({typeOrmHistory, requiredActivityCapacityTrigger, differences}, null, 2));
    return differences;
}

/** Remove the native history created by this disposable case before the next fixture starts. */
async function removeFixtureMigrationHistory(): Promise<void> {
    if (await runner.hasTable('migrations')) await runner.query('DROP TABLE migrations');
}

describe('read-only legacy permission conversion preparation', () => {
    /** Initialize once through the existing guarded test fixture, never an installed settings target. */
    beforeAll(async function openDisposableSchema() {
        await initializeIntegrationDatabase();
        predecessor = await openPredecessorPermissionDataSource();
        runner = AppDataSource.createQueryRunner();
        await runner.connect();
    }, 300_000);

    /** Drain a previous callback before clearing data through the test-only complete-schema owner. */
    beforeEach(async function clearDisposableRows() {
        await drainIntegrationDatabaseFixtures();
        await dropPredecessorPermissionTables(predecessor);
        await clearIntegrationDatabaseRows(runner);
        await createPredecessorPermissionTables(predecessor);
    });
    afterEach(drainIntegrationDatabaseFixtures);

    /** Wait for all actual DB work before releasing the migration runner and schema owner. */
    afterAll(async function releaseDisposableSchema() {
        await drainIntegrationDatabaseFixtures();
        try {
            if (runner && !runner.isReleased) await runner.release();
            if (predecessor?.isInitialized) await dropPredecessorPermissionTables(predecessor);
        } finally {
            try { if (predecessor?.isInitialized) await predecessor.destroy(); }
            finally { await closeIntegrationDatabase(); }
        }
    }, 300_000);

    /** Require the receiving Session schema before the read-only entry can admit a conversion. */
    it('[mysql] refuses read-only conversion preflight when Session storage is absent', withIntegrationDatabaseFixture(async function refusesUnreadySession() {
        const {child} = await seedLegacySources();
        const conversionTables = new Set<string>([...PERMISSION_STORAGE_TABLES, 'entity_permissions', 'entity_admin_assignments', 'session']);
        await runner.query('ALTER TABLE session RENAME COLUMN permission_link_confirmation TO fixture_confirmation');
        try {
            const before = await snapshotMigrationDatabase(runner, name => conversionTables.has(name));
            await expect(preflight()).rejects.toThrow('missing Session Permission Link confirmation column');
            expect(await snapshotMigrationDatabase(runner, name => conversionTables.has(name))).toEqual(before);
        } finally {
            await runner.query('ALTER TABLE session RENAME COLUMN fixture_confirmation TO permission_link_confirmation');
        }

        const ready = await preflight();
        const profile = ready.missingPolicies.find(row => row.root.id === child.id && row.audience === 'profile');
        expect(profile).toMatchObject({root: {type: 'packing', id: child.id}, sourceIds: [10, 11]});
    }));

    /** Compare directions, formats and target data without acquiring authority or rewriting a legacy row. */
    it('[mysql] prepares a finite broad-audience merge, named zero and existing Event selection', withIntegrationDatabaseFixture(async function preparesPolicies() {
        const {recipient, child} = await seedLegacySources();
        await runner.query("UPDATE entity_admin_assignments SET created_at = '2026-11-18 09:30:00.123456', updated_at = '2026-11-18 10:30:00.234567' WHERE id = 15");

        const result = await preflight();
        const profile = result.missingPolicies.find(row => row.root.id === child.id && row.audience === 'profile');
        expect(profile?.sourceIds).toEqual([10, 11]);
        expect(JSON.parse(profile!.canonical)).toEqual({version: 1, cells: [
            ['resource.read', 'use', 'allow'], ['description.read', 'use', 'allow'],
            ['participants.read', 'use', 'allow'], ['self.contribute', 'use', 'allow'],
            ['items.description.edit', 'use', 'allow'], ['items.own.manage', 'use', 'allow'],
        ]});
        expect(profile?.allow.toString('hex')).toBe('1111000101');
        expect(result.missingPolicies.find(row => row.profileId === recipient.id)).toMatchObject({
            id: 15, sourceIds: [15], createdBy: 42, createdAt: '2026-11-18 09:30:00.123456', updatedAt: '2026-11-18 10:30:00.234567',
            canonical: '{"version":1,"cells":[]}', allow: Buffer.alloc(0), deny: Buffer.alloc(0),
        });
        expect(result.missingAcceptances.map(({pair}) => pair)).toEqual([
            {capability: 'resource.title.edit', responsibility: 'use'},
        ]);

        // Neither the accepted-pair plan nor the compiled payload performs the actual authority switch.
        expect(await AppDataSource.getRepository(PermissionAudiencePolicy).count()).toBe(0);
        expect(await AppDataSource.getRepository(PermissionPersonalPolicy).count()).toBe(0);
        expect(await AppDataSource.getRepository(PermissionAcceptance).count()).toBe(0);
        expect(await AppDataSource.getRepository(PackingList).findOneByOrFail({id: child.id}))
            .toMatchObject({headerImg: 'uploads/headerImgs/retained.png'});
        expect(result.plan.originals.map(row => [row.id, row.mask])).toEqual([[10, '8192'], [11, '262144'], [12, '1'], [15, '0']]);

        // Reproduce an exact target header without narrowing its stored timestamp precision or compiled bytes.
        await runner.query(`INSERT INTO permission_audience_policies
            (id, resource_type, resource_id, audience, created_at, updated_at, policy_json, policy_layout, policy_allow, policy_deny)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [profile!.id, profile!.root.type, profile!.root.id, profile!.audience,
            profile!.createdAt, profile!.updatedAt, profile!.canonical, profile!.layout, profile!.allow, profile!.deny]);
        await expect(preflight()).rejects.toThrow('incomplete normalized policy continuation');
        expect(await AppDataSource.getRepository(PermissionAudiencePolicy).count()).toBe(1);

        // A complete exact target may deliberately keep no optional selections.
        for (const row of result.missingPolicies.filter(row => row !== profile)) {
            if (row.profileId) {
                await runner.query(`INSERT INTO permission_personal_policies
                    (id, resource_type, resource_id, profile_id, created_by, created_at, updated_at, policy_json, policy_layout, policy_allow, policy_deny)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [row.id, row.root.type, row.root.id, row.profileId,
                    row.createdBy, row.createdAt, row.updatedAt, row.canonical, row.layout, row.allow, row.deny]);
            } else {
                await runner.query(`INSERT INTO permission_audience_policies
                    (id, resource_type, resource_id, audience, created_at, updated_at, policy_json, policy_layout, policy_allow, policy_deny)
                    VALUES (?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP(6)), COALESCE(?, CURRENT_TIMESTAMP(6)), ?, ?, ?, ?)`,
                    [row.id, row.root.type, row.root.id, row.audience, row.createdAt, row.updatedAt, row.canonical, row.layout, row.allow, row.deny]);
            }
        }
        const populated = await preflight();
        expect(populated.missingPolicies).toEqual([]);
        expect(populated.plan.acceptances).toEqual([]);
        expect(populated.missingAcceptances).toEqual([]);
        expect(await AppDataSource.getRepository(PermissionAcceptance).count()).toBe(0);

        // An exactly admitted stored pair is retained in the whole plan without a second insert.
        await AppDataSource.getRepository(PermissionAcceptance).insert({resourceType: 'packing', resourceId: child.id,
            capability: 'resource.title.edit', responsibility: 'use'});
        const continued = await preflight();
        expect(continued.plan.acceptances).toEqual(result.plan.acceptances);
        expect(continued.missingAcceptances).toEqual([]);
        expect(await AppDataSource.getRepository(PermissionAcceptance).count()).toBe(1);
    }));

    /** Convert both real source families without granting unrelated settings, responsibilities or inheritance. */
    it('prepares exact approved Event Uses on their original audience and named sources', withIntegrationDatabaseFixture(async function approvedEventGrants() {
        const {event, recipient} = await seedLegacySources();
        const audiences = predecessor.getRepository(EntityPermissions);
        const personal = predecessor.getRepository(EntityAdminAssignment);
        const publicMask = completeEventSettings | 8192 | 128 | 2 | 65536;
        await audiences.save([
            {id: 20, entityType: 'event', entityId: event.id, audience: 'public', perms: publicMask},
            {id: 21, entityType: 'event', entityId: event.id, audience: 'guest', perms: manageEventRegistrations | 32768},
            {id: 22, entityType: 'event', entityId: event.id, audience: 'authenticated', perms: registerForEvent},
            {id: 23, entityType: 'event', entityId: event.id, audience: 'participant', perms: manageEventRegistrations},
        ]);
        const namedMask = completeEventSettings | manageEventRegistrations | registerForEvent;
        await personal.save({id: 24, entityType: 'event', entityId: event.id, profile: {id: recipient.id}, createdBy: 42, perms: namedMask});

        const result = await preflight();
        expect(result.plan.eventLocationAndDateOmissionSources).toEqual([]);
        const policies = result.missingPolicies.filter(row => row.root.id === event.id);
        expect(policies.map(row => [row.id, row.audience, row.profileId, row.sourceIds, row.createdBy])).toEqual([
            [20, 'profile', null, [20, 21], null], [22, 'fullAccount', null, [22], null], [23, 'participant', null, [23], null],
            [24, null, recipient.id, [24], 42],
        ]);
        const profileCells: readonly (readonly string[])[] = JSON.parse(policies[0]!.canonical).cells;
        expect(profileCells).toEqual(expect.arrayContaining([
            ['resource.read', 'use', 'allow'], ['description.read', 'use', 'allow'], ['resource.description.edit', 'use', 'allow'],
            ['resource.header.edit', 'use', 'allow'], ['resource.archive.manage', 'use', 'allow'],
            ['resource.title.edit', 'share', 'allow'], ['assignments.others.manage', 'use', 'allow'], ['event.configure', 'use', 'allow'],
            ['connections.read', 'use', 'allow'], ['connections.manage', 'use', 'allow'],
        ]));
        expect(profileCells.filter(([capability]) =>
            ['event.configure', 'self.contribute', 'assignments.others.manage', 'event.overbooking.allow'].includes(capability!))).toEqual([
            ['assignments.others.manage', 'use', 'allow'], ['event.configure', 'use', 'allow'],
        ]);
        expect(JSON.parse(policies[1]!.canonical).cells).toEqual([['self.contribute', 'use', 'allow']]);
        expect(JSON.parse(policies[2]!.canonical).cells).toEqual([['assignments.others.manage', 'use', 'allow']]);
        expect(JSON.parse(policies[3]!.canonical).cells).toEqual([
            ['self.contribute', 'use', 'allow'], ['assignments.others.manage', 'use', 'allow'], ['resource.header.edit', 'use', 'allow'],
            ['resource.archive.manage', 'use', 'allow'], ['event.configure', 'use', 'allow'],
        ]);
        expect(result.plan.originals.find(row => row.id === 20)?.mask).toBe(String(publicMask));
        expect(result.plan.originals.find(row => row.id === 24)?.mask).toBe(String(namedMask));
        expect(result.missingAcceptances.map(row => row.pair)).toEqual([{capability: 'resource.title.edit', responsibility: 'use'}]);
        expect(await AppDataSource.getRepository(PermissionAudiencePolicy).count()).toBe(0);
        expect(await AppDataSource.getRepository(PermissionPersonalPolicy).count()).toBe(0);
        expect(await AppDataSource.getRepository(PermissionAcceptance).count()).toBe(0);
    }));

    /** Classify incomplete Edit Meta sources before merging audiences, keeping separate grants and raw masks. */
    it('refuses split Configure bits before merging original Event permission sources', withIntegrationDatabaseFixture(async function splitEventSettings() {
        const {event, recipient} = await seedLegacySources();
        const legacy = predecessor.getRepository(EntityPermissions);
        const personal = predecessor.getRepository(EntityAdminAssignment);
        for (const mask of [0, 4, 8, 256, 4 | 8, 4 | 256, 8 | 256]) {
            const mapped = mapPermissionConversionMask('event', String(mask));
            expect(mapped.cells.map(cell => cell.capability)).not.toContain('event.configure');
            expect(mapped.eventLocationAndDatesOmitted).toBe((mask & 8) === 8);
        }
        await legacy.save([
            {id: 20, entityType: 'event', entityId: event.id, audience: 'public', perms: 4 | 8},
            {id: 21, entityType: 'event', entityId: event.id, audience: 'guest', perms: 256},
        ]);
        const personalMask = 8 | registerForEvent;
        await personal.save({id: 24, entityType: 'event', entityId: event.id, profile: {id: recipient.id}, createdBy: 42, perms: personalMask});

        // No number of incomplete rows becomes a complete original source. Preserve their independent rights.
        const result = await preflight();
        const profile = result.missingPolicies.find(row => row.root.id === event.id && row.audience === 'profile')!;
        expect(result.plan.eventLocationAndDateOmissionSources).toEqual([
            expect.objectContaining({id: 20, resourceId: event.id, audience: 'public', mask: '12'}),
            expect.objectContaining({id: 24, resourceId: event.id, profileId: recipient.id, mask: String(personalMask), createdBy: 42}),
        ]);
        expect(profile.sourceIds).toEqual([20, 21]);
        expect(JSON.parse(profile.canonical).cells).toEqual([
            ['description.read', 'use', 'allow'], ['resource.header.edit', 'use', 'allow'], ['resource.archive.manage', 'use', 'allow'],
        ]);
        expect(JSON.parse(result.missingPolicies.find(row => row.id === 24)!.canonical).cells)
            .toEqual([['self.contribute', 'use', 'allow'], ['resource.header.edit', 'use', 'allow'], ['resource.archive.manage', 'use', 'allow']]);
        expect(result.plan.originals.filter(row => row.resourceId === event.id).map(row => [row.id, row.mask]))
            .toEqual([[20, '12'], [21, '256'], [24, String(personalMask)]]);

        // The explicit assembly rule does not treat an unknown bit as an approved Event difference.
        await legacy.update({id: 20}, {perms: 2147483648 + 4});
        await expect(preflight()).rejects.toThrow('unsupported unsigned legacy mask bits');
        expect((await legacy.findOneByOrFail({id: 20})).perms).toBe(2147483648 + 4);
        expect(await AppDataSource.getRepository(PermissionAudiencePolicy).count()).toBe(0);
    }));

    /** Apply M3–M5 to exact old Admin and Finance sources without creating extra grants or altering original rows. */
    it('keeps original Event administration and Finance evidence after mapping approved Uses', withIntegrationDatabaseFixture(async function mappedEventGrants() {
        const {event, recipient} = await seedLegacySources();
        const legacy = predecessor.getRepository(EntityPermissions);
        const personal = predecessor.getRepository(EntityAdminAssignment);
        const legacyFinance = 8192 | 32768 | 128;
        await legacy.save({id: 20, entityType: 'event', entityId: event.id, audience: 'public', perms: legacyFinance});
        const namedMask = completeEventSettings | manageEventRegistrations | registerForEvent | 32768;
        await personal.save({id: 24, entityType: 'event', entityId: event.id, profile: {id: recipient.id}, createdBy: 42, perms: namedMask});

        // Main Event admission and Finance retain only their respective current normalized permissions.
        const converted = await preflight();
        const profile = converted.missingPolicies.find(row => row.root.id === event.id && row.audience === 'profile')!;
        expect(JSON.parse(profile.canonical).cells).toEqual([
            ['resource.read', 'use', 'allow'], ['description.read', 'use', 'allow'],
            ['connections.read', 'use', 'allow'], ['connections.manage', 'use', 'allow'],
        ]);
        expect(JSON.parse(converted.missingPolicies.find(row => row.id === 24)!.canonical).cells).toEqual([
            ['self.contribute', 'use', 'allow'], ['assignments.others.manage', 'use', 'allow'], ['resource.header.edit', 'use', 'allow'],
            ['resource.archive.manage', 'use', 'allow'], ['event.configure', 'use', 'allow'],
        ]);
        expect((await legacy.findOneByOrFail({id: 20})).perms).toBe(legacyFinance);
        expect((await personal.findOneByOrFail({id: 24})).perms).toBe(namedMask);
        expect(await AppDataSource.getRepository(PermissionAudiencePolicy).count()).toBe(0);
        expect(await AppDataSource.getRepository(PermissionPersonalPolicy).count()).toBe(0);
        expect(await AppDataSource.getRepository(PermissionAcceptance).count()).toBe(0);
    }));

    /** Preserve the local Participant pair and omit optional inheritance that could extend to a future recipient. */
    it('omits a linked Participant pair that would also qualify an additional named Event source', withIntegrationDatabaseFixture(async function namedEventExpansion() {
        const {owner, event, child} = await seedLegacySources();
        const delegate = await persistIntegrationProfile();
        const personal = predecessor.getRepository(EntityAdminAssignment);
        const titlePair = {capability: 'resource.title.edit', responsibility: 'use'};
        await personal.save({id: 24, entityType: 'event', entityId: event.id, profile: {id: delegate.id}, createdBy: 42, perms: 1});

        // CV3 keeps the local Participant title and exact current link. The named Event edit would otherwise become usable.
        const prepared = await preflight();
        expect(prepared.missingAcceptances.map(row => row.pair)).not.toContainEqual(titlePair);
        expect(JSON.parse(prepared.missingPolicies.find(row => row.id === 12)!.canonical).cells)
            .toEqual([['resource.title.edit', 'use', 'allow']]);

        // M6 also omits the pair without current child Read. The same stored grant could qualify later.
        await predecessor.getRepository(EntityPermissions).update({id: 10}, {perms: 0});
        expect((await preflight()).missingAcceptances.map(row => row.pair)).not.toContainEqual(titlePair);

        // The same local Personal pair covers the delegate with either kind of Profile control.
        await personal.save({id: 25, entityType: 'packing', entityId: child.id, profile: {id: delegate.id}, createdBy: 42, perms: 1});
        expect((await preflight()).missingAcceptances.map(row => row.pair)).toContainEqual(titlePair);

        // Current Event ownership must not mask a separate named source that could outlive that ownership.
        await personal.save({id: 26, entityType: 'event', entityId: event.id, profile: {id: owner.id}, createdBy: 42, perms: 1});
        expect((await preflight()).missingAcceptances.map(row => row.pair)).not.toContainEqual(titlePair);
        expect((await personal.findOneByOrFail({id: 24})).perms).toBe(1);
        expect((await predecessor.getRepository(EntityPermissions).findOneByOrFail({id: 12})).perms).toBe(1);
        expect((await AppDataSource.getRepository(PackingList).findOneByOrFail({id: child.id})).eventId).toBe(event.id);
        expect(await AppDataSource.getRepository(PermissionAudiencePolicy).count()).toBe(0);
        expect(await AppDataSource.getRepository(PermissionPersonalPolicy).count()).toBe(0);
        expect(await AppDataSource.getRepository(PermissionAcceptance).count()).toBe(0);
    }));

    /** Refuse a recognized root with an unsupported bit without changing the exact saved mask. */
    it('[mysql] refuses an unsupported unsigned root permission mask', withIntegrationDatabaseFixture(async function refuseRootMask() {
        await seedLegacySources();
        const legacy = predecessor.getRepository(EntityPermissions);
        await legacy.update({id: 10}, {perms: 2147483648});
        await expect(preflight()).rejects.toThrow('unsupported unsigned legacy mask bits');
        expect((await legacy.findOneByOrFail({id: 10})).perms).toBe(2147483648);
    }));

    /** Each independent unsupported discriminator retains its exact bytes and never reaches migration writes. */
    it.each([
        {entityType: ENTITY_ITEMS.EVENT, entityId: '007', perms: 1},
        {entityType: 'FutureKind' as CombEntityType, entityId: 'OpaqueKeyABC', perms: 2},
    ])('[mysql] refuses the unsupported $entityType source before any conversion writes', withIntegrationDatabaseFixture(async function refuseUnsupportedKind(source) {
        await seedLegacySources();
        const legacy = predecessor.getRepository(EntityPermissions);
        const conversionTables = new Set<string>([...PERMISSION_STORAGE_TABLES, ...predecessorTables, 'session', 'packing_lists']);
        const id = 30;
        await legacy.insert({id, ...source, audience: 'public'});
        try {
            const before = await snapshotMigrationDatabase(runner, name => conversionTables.has(name));
            const observed = vi.spyOn(runner, 'query');
            try {
                await expect(new ConvertPermissions1795564800000().up(runner))
                    .rejects.toThrow('unrepresentable legacy item, Survey or unknown target');
                const writes = observed.mock.calls.map(([sql]) => sql)
                    .filter(sql => /^\s*(?:INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|TRUNCATE|RENAME|REPLACE)\b/iu.test(sql));
                expect(writes).toEqual([]);
            } finally {
                observed.mockRestore();
            }
            expect(await snapshotMigrationDatabase(runner, name => conversionTables.has(name))).toEqual(before);
            expect(await legacy.findOneByOrFail({id})).toMatchObject(source);
        } finally {
            await legacy.delete({id});
        }
    }));

    /** Retain the original linked local Participant contribution without adding Event inheritance. */
    it('[mysql] plans linked local Participant contribution on the original source', withIntegrationDatabaseFixture(async function planLocalContribution() {
        const {event, child} = await seedLegacySources();
        const legacy = predecessor.getRepository(EntityPermissions);
        await legacy.update({id: 12}, {perms: 8192});
        const self = await preflight();
        expect(JSON.parse(self.missingPolicies.find(row => row.id === 12)!.canonical).cells)
            .toContainEqual(['self.contribute', 'use', 'allow']);
        expect(self.missingAcceptances.map(({root, pair}) => [root.id, pair])).not.toContainEqual([
            child.id, {capability: 'self.contribute', responsibility: 'use'},
        ]);
        expect(self.plan.originals.find(row => row.id === 12)?.mask).toBe('8192');
        expect((await AppDataSource.getRepository(PackingList).findOneByOrFail({id: child.id})).eventId).toBe(event.id);
        expect((await legacy.findOneByOrFail({id: 12})).perms).toBe(8192);
    }));

    /** Plan the three admitted live item kinds without granting new item or parent authority. */
    it('[mysql] plans verified live item retirement with exact unchanged ownership and permission bytes', withIntegrationDatabaseFixture(async function planItemRetirement() {
        const {owner, child} = await seedLegacySources();
        const legacy = predecessor.getRepository(EntityPermissions);
        const drivers = await AppDataSource.getRepository(DriversList).save({
            id: randomUUID(), owner: {id: owner.id}, title: 'Legacy offers',
        });
        const activity = await AppDataSource.getRepository(ActivityPlan).save({
            id: randomUUID(), owner: {id: owner.id}, title: 'Legacy activities', startDate: '2026-08-06', endDate: '2026-08-06',
        });
        const packingItem = await AppDataSource.getRepository(PackingItem).save(createPackingItemEntity({entity: child, profile: owner}));
        const driversItem = await AppDataSource.getRepository(DriversItem).save(createDriversItemEntity({entity: drivers, profile: owner}));
        const activitySlot = await AppDataSource.getRepository(ActivitySlot).save(createActivitySlotEntity({entity: activity}));
        const beforeItems = await preflight();
        const personal = predecessor.getRepository(EntityAdminAssignment);
        await legacy.save([
            {id: 30, entityType: 'packingItem', entityId: packingItem.id, audience: 'public', perms: 2147483648},
            {id: 31, entityType: 'activitySlot', entityId: activitySlot.id, audience: 'participant', perms: 1},
        ]);
        await personal.save({
            id: 30, entityType: 'driversItem', entityId: driversItem.id, profile: {id: owner.id}, createdBy: 42, perms: 256,
        });
        const afterItems = await preflight();
        expect(afterItems.plan.originals).toEqual(expect.arrayContaining([
            expect.objectContaining({id: 30, resourceType: 'packingItem', resourceId: packingItem.id, audience: 'public', mask: '2147483648'}),
            expect.objectContaining({id: 31, resourceType: 'activitySlot', resourceId: activitySlot.id, audience: 'participant', mask: '1'}),
            expect.objectContaining({id: 30, resourceType: 'driversItem', resourceId: driversItem.id, profileId: owner.id, createdBy: 42, mask: '256'}),
        ]));
        expect(afterItems.missingPolicies).toEqual(beforeItems.missingPolicies);
        expect(afterItems.missingAcceptances).toEqual(beforeItems.missingAcceptances);
        expect((await AppDataSource.getRepository(PackingItem).findOneByOrFail({id: packingItem.id})).profileId).toBe(owner.id);
        expect(await runner.query('SELECT profile_id FROM activity_slots WHERE id = ?', [activitySlot.id])).toEqual([{profile_id: null}]);
        expect((await legacy.findOneByOrFail({id: 30})).perms).toBe(2147483648);
        expect((await personal.findOneByOrFail({id: 30})).perms).toBe(256);
    }));

    /** A containing Packing root does not satisfy a typed Packing item lookup. */
    it('[mysql] plans typed item absence when only the corresponding root exists', withIntegrationDatabaseFixture(async function planTypedAbsence() {
        const {child} = await seedLegacySources();
        const legacy = predecessor.getRepository(EntityPermissions);
        await legacy.save({id: 32, entityType: 'packingItem', entityId: child.id, audience: 'public', perms: 8192});
        const orphan = await preflight();
        expect(orphan.plan.orphanedSources).toEqual([expect.objectContaining({id: 32, resourceType: 'packingItem', resourceId: child.id})]);
        expect((await legacy.findOneByOrFail({id: 32})).entityId).toBe(child.id);
    }));

    /** Refuse an unrelated normalized target without replacing either side of the conflict. */
    it('[mysql] refuses conflicting authored target authority without replacing it', withIntegrationDatabaseFixture(async function refuseAuthoredTarget() {
        const {child} = await seedLegacySources();
        const legacy = predecessor.getRepository(EntityPermissions);
        const target = AppDataSource.getRepository(PermissionAudiencePolicy);
        await target.save({id: 10, resourceType: 'packing', resourceId: child.id, audience: 'profile',
            policyData: inlinePolicyData('packing', [{capability: 'resource.read', responsibility: 'use', value: 'deny'}])});
        await expect(preflight()).rejects.toThrow('conflicting normalized policy continuation');
        expect(await target.count()).toBe(1);
        expect((await legacy.findOneByOrFail({id: 10})).perms).toBe(8192);
    }));

    /** Prove transactional orphan cleanup, rollback and exact continuation through the held writer. */
    it('removes only verified legacy permission orphans on the held conversion transaction', withIntegrationDatabaseFixture(async function orphanCleanup() {
        const {owner, item, legacy, personal, missing, insertOrphans} = await seedOrphanCleanupSources();
        const baseline = await preflight();
        await insertOrphans();
        await expect(prepareLegacyPermissionConversionForWrite(runner)).rejects.toThrow('held migration transaction is required');

        // The conversion caller can roll back cleanup with the rest of its transaction and then retry the same plan.
        const failure = new Error('conversion fixture rollback');
        await expect(predecessor.transaction(async manager => {
            await prepareLegacyPermissionConversionForWrite(manager.queryRunner!);
            expect(await manager.getRepository(EntityPermissions).count()).toBe(4);
            expect(await manager.getRepository(EntityAdminAssignment).count()).toBe(1);
            throw failure;
        })).rejects.toBe(failure);
        expect(await legacy.count()).toBe(4 + missing.length);
        expect(await personal.count()).toBe(2);

        const written = await predecessor.transaction(manager => prepareLegacyPermissionConversionForWrite(manager.queryRunner!));
        expect(written.missingPolicies).toEqual(baseline.missingPolicies);
        expect(await preflight()).toEqual(baseline);
        const target = AppDataSource.getRepository(PermissionAudiencePolicy);
        expect(await target.count()).toBe(0);
        expect((await AppDataSource.getRepository(PackingItem).findOneByOrFail({id: item.id})).profileId).toBe(owner.id);
    }));

    /** Read all typed absences without changing either legacy family or reserving its IDs. */
    it('plans verified legacy permission orphans without writing either source family', withIntegrationDatabaseFixture(async function previewOrphans() {
        const {recipient, legacy, personal, missing, insertOrphans} = await seedOrphanCleanupSources();
        const baseline = await preflight();
        await insertOrphans();

        // Each supported type is independent, including the Packing root's ID used as a missing item ID.
        const preview = await preflight();
        expect(preview.plan.orphanedSources.map(({id, resourceType, profileId}) => [id, resourceType, profileId]))
            .toEqual([...missing.map(({id, entityType}) => [id, entityType, null]), [30, 'driversItem', recipient.id]]);
        expect(preview.missingPolicies).toEqual(baseline.missingPolicies);
        expect(await legacy.count()).toBe(4 + missing.length);
        expect(await personal.count()).toBe(2);
    }));

    /** Refuse real malformed item or parent UUIDs before touching otherwise verified orphan rows. */
    it('refuses noncanonical stored item and parent keys before legacy orphan cleanup', withIntegrationDatabaseFixture(async function refuseAliases() {
        const {child, item, missing, insertOrphans} = await seedOrphanCleanupSources();
        await insertOrphans();

        const before = await readOrphanRefusalEvidence(runner);

        // A real item with an inconsistent parent stays out of cleanup even though the original parent comparison fails.
        await runner.query('UPDATE packing_items SET entity_id = ? WHERE id = ?', [child.id.toUpperCase(), item.id]);
        try {
            await predecessor.transaction(async manager => {
                await expect(prepareLegacyPermissionConversionForWrite(manager.queryRunner!)).rejects
                    .toThrow('missing or noncanonical legacy item parent');
                expect(await manager.getRepository(EntityPermissions).count()).toBe(4 + missing.length);
                expect(await readOrphanRefusalEvidence(manager.queryRunner!)).toEqual(before);
            });
        } finally {
            await runner.query('UPDATE packing_items SET entity_id = ? WHERE id = ?', [child.id, item.id]);
        }

        // A case-insensitive indexed match still exposes the existing item as a byte-inconsistent identity.
        await runner.query('UPDATE packing_items SET id = ? WHERE id = ?', [item.id.toUpperCase(), item.id]);
        try {
            await predecessor.transaction(async manager => {
                await expect(prepareLegacyPermissionConversionForWrite(manager.queryRunner!)).rejects
                    .toThrow('noncanonical legacy item policy target');
                expect(await manager.getRepository(EntityPermissions).count()).toBe(4 + missing.length);
                expect(await readOrphanRefusalEvidence(manager.queryRunner!)).toEqual(before);
            });
        } finally {
            await runner.query('UPDATE packing_items SET id = ? WHERE id = ?', [item.id, item.id.toUpperCase()]);
        }
    }));

    /** Receiving schema and policy errors must both refuse before deleting verified source rows. */
    it('refuses an incompatible target enum and unrelated policy before legacy orphan cleanup', withIntegrationDatabaseFixture(async function refuseTarget() {
        const {child, missing, insertOrphans} = await seedOrphanCleanupSources();
        await insertOrphans();

        const beforeEnum = await readOrphanRefusalEvidence(runner);

        // The same columns and indexes on an empty table do not prove that its audience enum can store the plan.
        await runner.query(`ALTER TABLE permission_audience_policies MODIFY audience
            enum('everyone', 'guest', 'fullAccount', 'participant') NOT NULL`);
        try {
            await predecessor.transaction(async manager => {
                await expect(prepareLegacyPermissionConversionForWrite(manager.queryRunner!)).rejects
                    .toThrow('permission_audience_policies.audience');
                expect(await manager.getRepository(EntityPermissions).count()).toBe(4 + missing.length);
                expect(await manager.getRepository(EntityAdminAssignment).count()).toBe(2);
                expect(await readOrphanRefusalEvidence(manager.queryRunner!)).toEqual(beforeEnum);
            });
        } finally {
            await runner.query(`ALTER TABLE permission_audience_policies MODIFY audience
                enum('everyone', 'profile', 'guest', 'fullAccount', 'participant') NOT NULL`);
        }

        // An independently authored target is rejected before any O1 change, even if the caller catches the error.
        const target = AppDataSource.getRepository(PermissionAudiencePolicy);
        await target.save({id: 10, resourceType: 'packing', resourceId: child.id, audience: 'profile',
            policyData: inlinePolicyData('packing', [{capability: 'resource.read', responsibility: 'use', value: 'deny'}])});
        const beforeConflict = await readOrphanRefusalEvidence(runner);
        try {
            await predecessor.transaction(async manager => {
                await expect(prepareLegacyPermissionConversionForWrite(manager.queryRunner!)).rejects
                    .toThrow('conflicting normalized policy continuation');
                expect(await manager.getRepository(EntityPermissions).count()).toBe(4 + missing.length);
                expect(await readOrphanRefusalEvidence(manager.queryRunner!)).toEqual(beforeConflict);
            });
        } finally {
            await target.delete({id: 10});
        }
    }));

    it('[mysql] converts and retires predecessor permissions through the ordinary TypeORM executor', withIntegrationDatabaseFixture(async () => {
        const connection = AppDataSource.options;
        const ordinaryOptions = OperatorDataSource.options;
        if ((connection.type !== 'mariadb' && connection.type !== 'mysql')
            || (ordinaryOptions.type !== 'mariadb' && ordinaryOptions.type !== 'mysql')) throw new Error('Expected a disposable SQL fixture');
        const {type, host, port, username, password, database} = connection;
        if (typeof database !== 'string' || !/test/i.test(database) || database !== process.env.TEST_DB_NAME
            || await runner.getCurrentDatabase() !== database) throw new Error('Migration test requires the selected disposable database');

        const migration = ConvertPermissions1795564800000;
        const precedingMigrations = migrations.filter(entry => entry.name !== migration.name);
        const connectionOptions = {type, host, port, username, password, database} as const;
        const synchronizing = new DataSource({...ordinaryOptions, ...connectionOptions});
        const preceding = new DataSource({...ordinaryOptions, ...connectionOptions, migrations: precedingMigrations});
        const ordinary = new DataSource({...ordinaryOptions, ...connectionOptions});
        const changedTables = new Set([...predecessorTables, 'migrations', 'permission_audience_policies',
            'permission_personal_policies', 'permission_acceptances']);
        const history = () => runner.query('SELECT name FROM migrations ORDER BY `timestamp`, id');

        /** Snapshot rows, shape and triggers without comparing data-dependent auto-increment counters. */
        async function durableState() {
            return (await snapshotMigrationDatabase(runner)).map(table =>
                ({...table, definition: table.definition.replace(/\sAUTO_INCREMENT=\d+\b/u, '')}));
        }

        /** Inject a lost execution result only after the real selected statement completes on the executor's own connection. */
        async function interruptAfter(statement: RegExp): Promise<void> {
            const failure = new Error('Interrupted after the selected native migration statement');
            const original = ordinary.createQueryRunner.bind(ordinary);
            const runnerSpy = vi.spyOn(ordinary, 'createQueryRunner').mockImplementation(mode => {
                const executing = original(mode);
                const query = executing.query.bind(executing);
                vi.spyOn(executing, 'query').mockImplementation(async (sql, values, structured?: true) => {
                    const result = structured ? await query(sql, values, true) : await query(sql, values);
                    if (statement.test(sql)) throw failure;
                    return result;
                });
                return executing;
            });
            try {
                await expect(ordinary.runMigrations()).rejects.toBe(failure);
            } finally {
                runnerSpy.mockRestore();
            }
        }

        try {
            // Capture an independent production sync schema before reconstructing the populated upgrade predecessor.
            await synchronizing.initialize();
            await synchronizing.synchronize(true);
            const synchronized = await snapshotMigrationDatabase(runner);
            for (const table of predecessorTables) expect(synchronized.map(entry => entry.name)).not.toContain(table);
            await synchronizing.destroy();
            await createPredecessorPermissionTables(predecessor);
            for (const table of [...PERMISSION_STORAGE_TABLES].reverse()) await runner.query(`DROP TABLE \`${table}\``);
            await runner.query('ALTER TABLE session DROP COLUMN permission_link_confirmation');

            // Actual preceding migrations establish the ledger. The normal datasource keeps its registered inventory and transaction setting.
            expect(await runner.hasTable('migrations')).toBe(false);
            await preceding.initialize();
            expect((await preceding.runMigrations()).map(entry => entry.name)).toEqual(precedingMigrations.map(entry => entry.name));
            await preceding.destroy();
            const recorded = await history();
            expect(recorded).not.toContainEqual({name: migration.name});

            const {owner, recipient, child, item, legacy, personal, insertOrphans} = await seedOrphanCleanupSources();
            const drivers = await AppDataSource.getRepository(DriversList).save({id: randomUUID(), owner, title: 'Legacy offers'});
            const activity = await AppDataSource.getRepository(ActivityPlan).save({
                id: randomUUID(), owner, title: 'Legacy activities', startDate: '2026-08-06', endDate: '2026-08-06',
            });
            const offer = await AppDataSource.getRepository(DriversItem).save(createDriversItemEntity({entity: drivers, profile: owner}));
            const slot = await AppDataSource.getRepository(ActivitySlot).save(createActivitySlotEntity({entity: activity, profile: owner}));
            await AppDataSource.getRepository(PackingAssignment).save({entity: child, item, profile: recipient});
            await AppDataSource.getRepository(DriversAssignment).save({entity: drivers, item: offer, profile: recipient});
            await AppDataSource.getRepository(ActivityAssignment).save({entity: activity, item: slot, profile: recipient});
            await legacy.update({id: 20}, {perms: 2147483649});
            await personal.save({id: 21, entityType: 'driversItem', entityId: offer.id, profile: recipient, createdBy: 42, perms: 256});
            await legacy.save({id: 22, entityType: 'activitySlot', entityId: slot.id, audience: 'participant', perms: 1});
            await insertOrphans();
            await runner.query('INSERT INTO session (id, expiredAt, json, permission_link_confirmation) VALUES (?, ?, ?, ?)',
                ['normal-conversion-session', 1_900_000_000_000, '{"fixture":true}', 'b'.repeat(64)]);
            await ordinary.initialize();
            expect(ordinary.migrations.map(entry => entry.name ?? entry.constructor.name)).toContain(migration.name);
            expect(await ordinary.showMigrations()).toBe(true);

            // The physical FK accepts the indexed spelling, but the typed parent must also match byte for byte.
            await runner.query('UPDATE packing_items SET entity_id = ?, updated_at = updated_at WHERE id = ?', [child.id.toUpperCase(), item.id]);
            try {
                const invalid = await durableState();
                await expect(ordinary.runMigrations()).rejects.toThrow('missing or noncanonical legacy item parent');
                expect(await durableState()).toEqual(invalid);
                expect(await history()).toEqual(recorded);
            } finally {
                await runner.query('UPDATE packing_items SET entity_id = ?, updated_at = updated_at WHERE id = ?', [child.id, item.id]);
            }

            const original = await durableState();
            await interruptAfter(/^INSERT INTO `permission_audience_policies`/u);
            expect(await durableState()).toEqual(original);
            expect(await history()).toEqual(recorded);
            await interruptAfter(/^DELETE FROM `entity_admin_assignments`$/u);
            expect(await durableState()).toEqual(original);
            expect(await history()).toEqual(recorded);

            // A DROP can survive while TypeORM has not recorded completion. At that point the original rows and their converted target were committed together.
            const drop = /^DROP TABLE `(?:entity_permissions|entity_admin_assignments)`/u;
            await interruptAfter(drop);
            await ordinary.destroy();
            expect(await history()).toEqual(recorded);
            const present = [];
            for (const table of predecessorTables) {
                if (await runner.hasTable(table)) present.push(table);
            }
            expect(present).toHaveLength(1);
            const [retained] = await runner.query('SELECT COUNT(*) AS count FROM ' + runner.connection.driver.escape(present[0]!));
            expect(Number(retained.count)).toBe(0);

            expect(await AppDataSource.getRepository(PermissionAudiencePolicy).countBy({resourceId: child.id})).toBe(2);
            expect(await AppDataSource.getRepository(PermissionPersonalPolicy).find())
                .toMatchObject([{id: 15, resourceType: 'packing', resourceId: child.id, createdBy: 42}]);
            const convertedAudience = await AppDataSource.getRepository(PermissionAudiencePolicy).find();
            expect(convertedAudience.map(({resourceType, resourceId, audience}) => ({resourceType, resourceId, audience})))
                .toEqual(expect.arrayContaining([
                    {resourceType: 'drivers', resourceId: drivers.id, audience: 'profile'},
                    {resourceType: 'activity', resourceId: activity.id, audience: 'profile'},
                ]));
            expect(convertedAudience).toHaveLength(5);
            expect(convertedAudience.find(policy => policy.resourceId === child.id && policy.audience === 'profile')?.policyData)
                .toEqual(inlinePolicyData('packing', [
                    {capability: 'description.read', responsibility: 'use', value: 'allow'},
                    {capability: 'items.own.manage', responsibility: 'use', value: 'allow'},
                    {capability: 'items.description.edit', responsibility: 'use', value: 'allow'},
                    {capability: 'resource.read', responsibility: 'use', value: 'allow'},
                    {capability: 'self.contribute', responsibility: 'use', value: 'allow'},
                    {capability: 'participants.read', responsibility: 'use', value: 'allow'},
                ]));
            expect(convertedAudience.find(policy => policy.resourceId === drivers.id)?.policyData).toEqual(inlinePolicyData('drivers', [
                {capability: 'description.read', responsibility: 'use', value: 'allow'},
                {capability: 'items.own.manage', responsibility: 'use', value: 'allow'},
                {capability: 'drivers.assignments.ownOffers.manage', responsibility: 'use', value: 'allow'},
            ]));
            expect(convertedAudience.find(policy => policy.resourceId === activity.id)?.policyData).toEqual(inlinePolicyData('activity', [
                {capability: 'description.read', responsibility: 'use', value: 'allow'},
                {capability: 'items.own.manage', responsibility: 'use', value: 'allow'},
                {capability: 'activity.sharedText.read', responsibility: 'use', value: 'allow'},
                {capability: 'activity.assignments.ownSlots.manage', responsibility: 'use', value: 'allow'},
            ]));
            expect(await AppDataSource.getRepository(PermissionAcceptance).find({
                select: {resourceType: true, resourceId: true, capability: true, responsibility: true},
            })).toEqual([{resourceType: 'packing', resourceId: child.id, capability: 'resource.title.edit', responsibility: 'use'}]);

            // Continue the empty surviving suffix and then recover from both tables absent before the native ledger record.
            await ordinary.initialize();
            await interruptAfter(drop);
            await ordinary.destroy();
            for (const table of predecessorTables) expect(await runner.hasTable(table)).toBe(false);
            expect(await history()).toEqual(recorded);

            await ordinary.initialize();
            expect((await ordinary.runMigrations()).map(entry => entry.name)).toEqual([migration.name]);
            expect(await history()).toEqual([...recorded, {name: migration.name}]);
            const completed = await durableState();
            expect(completed.filter(table => !changedTables.has(table.name)))
                .toEqual(original.filter(table => !changedTables.has(table.name)));
            expect(compareSynchronizedSchemas(synchronized, completed)).toEqual({added: [], removed: [], changed: []});

            // A later legitimate normalized edit survives an ordinary repeated migration run.
            await AppDataSource.getRepository(PermissionAudiencePolicy).insert({resourceType: 'packing', resourceId: child.id,
                audience: 'everyone', policyData: inlinePolicyData('packing')});
            const withEdit = await durableState();
            expect(await ordinary.runMigrations()).toEqual([]);
            expect(await durableState()).toEqual(withEdit);
        } finally {
            if (synchronizing.isInitialized) await synchronizing.destroy();
            if (ordinary.isInitialized) await ordinary.destroy();
            if (preceding.isInitialized) await preceding.destroy();
            await removeFixtureMigrationHistory();
        }
    }), 120_000);

    it('[mysql] bootstraps the ordinary migration registry from synchronized storage without predecessor tables', withIntegrationDatabaseFixture(async () => {
        const connection = AppDataSource.options;
        const ordinaryOptions = OperatorDataSource.options;
        if ((connection.type !== 'mariadb' && connection.type !== 'mysql')
            || (ordinaryOptions.type !== 'mariadb' && ordinaryOptions.type !== 'mysql')) throw new Error('Expected a disposable SQL fixture');
        const {type, host, port, username, password, database} = connection;
        if (typeof database !== 'string' || !/test/i.test(database) || database !== process.env.TEST_DB_NAME
            || await runner.getCurrentDatabase() !== database) throw new Error('Bootstrap test requires the selected disposable database');

        const ordinary = new DataSource({...ordinaryOptions, type, host, port, username, password, database});
        try {
            await ordinary.initialize();
            await ordinary.synchronize(true);
            const owner = await persistIntegrationProfile();
            const event = await ordinary.getRepository(Event).save({
                id: randomUUID(), owner: {id: owner.id}, title: 'Synchronized Event', startDate: '2027-06-01', endDate: '2027-06-03',
            });
            await ordinary.getRepository(PermissionAudiencePolicy).insert({
                resourceType: 'event', resourceId: event.id, audience: 'everyone',
                policyData: inlinePolicyData('event', [{capability: 'resource.read', responsibility: 'use', value: 'deny'}]),
            });
            await runner.query('INSERT INTO session (id, expiredAt, json, permission_link_confirmation) VALUES (?, ?, ?, ?)',
                ['synchronized-bootstrap-session', 1_900_000_000_000, '{"fixture":true}', 'c'.repeat(64)]);

            const synchronized = await snapshotMigrationDatabase(runner);
            const synchronizedTables = synchronized.map(table => table.name);
            for (const table of predecessorTables) expect(synchronizedTables).not.toContain(table);
            expect(synchronizedTables).not.toContain('migrations');
            const sentinelTables = new Set(['users', 'profiles', 'events', 'permission_audience_policies', 'session']);
            const synchronizedSentinels = synchronized.filter(table => sentinelTables.has(table.name));
            expect(synchronizedSentinels).toHaveLength(sentinelTables.size);
            for (const table of synchronizedSentinels) expect(table.rows).toHaveLength(1);
            expect(synchronizedSentinels.find(table => table.name === 'events')?.rows[0]).toContain(event.id);

            // The same native executor applies every real migration to the synchronized, already populated schema.
            const names = migrations.map(entry => entry.name);
            const bootstrapQueries = vi.spyOn(ordinary.logger, 'logQuery');
            try {
                expect((await ordinary.runMigrations()).map(entry => entry.name)).toEqual(names);

                // No source table can be dropped here, so unrelated routine visibility cannot veto this bootstrap.
                expect(bootstrapQueries.mock.calls.some(([sql]) => /ROUTINE_DEFINITION/iu.test(sql))).toBe(false);
            } finally {
                bootstrapQueries.mockRestore();
            }
            expect(await runner.query('SELECT name FROM migrations ORDER BY `timestamp`, id')).toEqual(names.map(name => ({name})));
            expect(await ordinary.showMigrations()).toBe(false);
            const completed = await snapshotMigrationDatabase(runner);
            for (const table of predecessorTables) expect(completed.map(entry => entry.name)).not.toContain(table);
            const applicationRows = (snapshot: typeof synchronized) => snapshot.filter(table => table.name !== 'migrations')
                .map(({name, rows}) => ({name, rows}));
            expect(applicationRows(completed)).toEqual(applicationRows(synchronized));

            const logQuery = vi.spyOn(ordinary.logger, 'logQuery');
            try {
                expect(await ordinary.runMigrations()).toEqual([]);
                const mutatingQueries = logQuery.mock.calls.map(([sql]) => sql)
                    .filter(sql => /^\s*(?:INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|TRUNCATE|RENAME|REPLACE)\b/iu.test(sql));
                expect(mutatingQueries).toEqual([]);
            } finally {
                logQuery.mockRestore();
            }
            expect(await snapshotMigrationDatabase(runner)).toEqual(completed);
            expect(compareSynchronizedSchemas(synchronized, completed)).toEqual({added: [], removed: [], changed: []});
        } finally {
            if (ordinary.isInitialized) await ordinary.destroy();
            await removeFixtureMigrationHistory();
        }
    }), 120_000);

    /** Recover between position-only corrections on storage created by the earlier receiving definitions. */
    it('[mysql] restores the synchronized column positions in already populated receiving tables after interruption', withIntegrationDatabaseFixture(async () => {
        const actor = await persistIntegrationProfile();
        const list = await AppDataSource.getRepository(PackingList).save({
            id: randomUUID(), owner: actor, title: 'Existing normalized policy resource',
        });
        await AppDataSource.getRepository(PermissionPersonalPolicy).insert({
            resourceType: 'packing', resourceId: list.id, profile: actor, createdBy: actor.userId,
            policyData: inlinePolicyData('packing', [{capability: 'resource.read', responsibility: 'use', value: 'deny'}]),
        });
        await runner.query('INSERT INTO session (id, expiredAt, json, permission_link_confirmation) VALUES (?, ?, ?, ?)',
            ['existing-receiving-session', 1_900_000_000_000, '{"fixture":true}', 'p'.repeat(64)]);
        const owned = new Set(['permission_personal_policies', 'session']);
        const synchronized = await snapshotMigrationDatabase(runner, name => owned.has(name));

        // Reconstruct the earlier table creation order and later appended Session field, leaving their values and constraints intact.
        await runner.query(`ALTER TABLE permission_personal_policies
            MODIFY COLUMN created_at timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) FIRST,
            MODIFY COLUMN updated_at timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) AFTER created_at,
            MODIFY COLUMN created_by int NULL AFTER profile_id`);
        await runner.query(`ALTER TABLE session
            MODIFY COLUMN permission_link_confirmation varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL AFTER destroyedAt`);
        await dropPredecessorPermissionTables(predecessor);
        const migration = new ConvertPermissions1795564800000();

        // Driver column metadata alone cannot prove that changing position preserves every native attribute.
        await runner.query('ALTER TABLE permission_personal_policies MODIFY COLUMN created_by int NULL INVISIBLE AFTER profile_id');
        try {
            const invisible = await snapshotMigrationDatabase(runner, name => owned.has(name));
            await expect(migration.up(runner)).rejects.toThrow('unexpected physical attributes on a repositioned permission column');
            expect(await snapshotMigrationDatabase(runner, name => owned.has(name))).toEqual(invisible);
        } finally {
            await runner.query('ALTER TABLE permission_personal_policies MODIFY COLUMN created_by int NULL AFTER profile_id');
        }

        const interruption = new Error('Interrupted after a committed receiving position correction');
        const execute = runner.query.bind(runner);
        const observed = vi.spyOn(runner, 'query').mockImplementation(async (statement, values, structured?: true) => {
            const result = structured ? await execute(statement, values, true) : await execute(statement, values);
            if (statement.startsWith('ALTER TABLE `permission_personal_policies`')) throw interruption;
            return result;
        });
        try {
            try {
                await expect(migration.up(runner)).rejects.toBe(interruption);
            } finally {
                observed.mockRestore();
            }
            const interrupted = await snapshotMigrationDatabase(runner, name => owned.has(name));
            expect(interrupted.find(table => table.name === 'permission_personal_policies'))
                .toEqual(synchronized.find(table => table.name === 'permission_personal_policies'));
            expect(interrupted.find(table => table.name === 'session')?.rows)
                .toEqual(synchronized.find(table => table.name === 'session')?.rows);
            expect(interrupted.find(table => table.name === 'session')?.definition)
                .not.toEqual(synchronized.find(table => table.name === 'session')?.definition);

            await migration.up(runner);
            expect(await snapshotMigrationDatabase(runner, name => owned.has(name))).toEqual(synchronized);
            await migration.up(runner);
            expect(await snapshotMigrationDatabase(runner, name => owned.has(name))).toEqual(synchronized);
        } finally {
            await removeFixtureMigrationHistory();
        }
    }), 60_000);

    /** A sole item permission must not affect another resource that happens to share its physical UUID. */
    it('[mysql] retires an item-only input whose UUID also identifies an Event', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const sharedId = randomUUID();
        const event = await AppDataSource.getRepository(Event).save({
            id: sharedId, owner, title: 'Event with a distinct typed identity', startDate: '2027-06-01', endDate: '2027-06-01',
        });
        const list = await AppDataSource.getRepository(PackingList).save({id: randomUUID(), owner, title: 'Packing parent'});
        const item = await AppDataSource.getRepository(PackingItem).save(Object.assign(
            createPackingItemEntity({entity: list, profile: owner}), {id: sharedId}));
        await AppDataSource.getRepository(PackingAssignment).save({entity: list, item, profile: actor});
        await predecessor.getRepository(EntityAdminAssignment).save({
            id: 1, entityType: 'packingItem', entityId: sharedId, profile: actor, createdBy: 42, perms: 1,
        });

        const domainTables = new Set(['events', 'packing_lists', 'packing_items', 'packing_assignments', 'profiles']);
        const before = await snapshotMigrationDatabase(runner, name => domainTables.has(name));
        const migration = new ConvertPermissions1795564800000();
        try {
            await migration.up(runner);
            expect(await snapshotMigrationDatabase(runner, name => domainTables.has(name))).toEqual(before);
            expect(await AppDataSource.getRepository(PermissionPersonalPolicy).count()).toBe(0);
            expect(await AppDataSource.getRepository(PermissionAcceptance).count()).toBe(0);
            const audiences = await AppDataSource.getRepository(PermissionAudiencePolicy).find();
            expect(audiences.map(({resourceType, resourceId, audience}) => ({resourceType, resourceId, audience})))
                .toEqual(expect.arrayContaining([
                    {resourceType: 'packing', resourceId: list.id, audience: 'profile'},
                    {resourceType: 'event', resourceId: event.id, audience: 'profile'},
                ]));
            expect(audiences).toHaveLength(2);
            for (const table of predecessorTables) expect(await runner.hasTable(table)).toBe(false);

            // With no source rows or tables left, retry preserves the newly initialized policy bytes.
            const completed = await snapshotMigrationDatabase(runner);
            await migration.up(runner);
            expect(await snapshotMigrationDatabase(runner)).toEqual(completed);
        } finally {
            await removeFixtureMigrationHistory();
        }
    }), 60_000);

    /** Apply the additive predecessors and exercise rollback, exact continuation and schema preservation on actual SQL storage. */
    it('[mysql] rolls back and commits converted policies after the actual predecessor DDL', withIntegrationDatabaseFixture(async function executeConversion() {
        const {owner, recipient, event, child} = await seedLegacySources();
        const orphan = randomUUID();
        const drivers = await AppDataSource.getRepository(DriversList).save({
            id: randomUUID(), owner: {id: recipient.id}, event: {id: event.id}, title: 'Linked Driver offers',
        });
        const legacy = predecessor.getRepository(EntityPermissions);
        await legacy.save([
            {id: 16, entityType: 'drivers', entityId: drivers.id, audience: 'public', perms: 8192},
            {id: 17, entityType: 'drivers', entityId: drivers.id, audience: 'participant', perms: 128},
            {id: 99, entityType: 'event', entityId: orphan, audience: 'public', perms: 8192},
        ]);
        const coordination: PermissionPair = {capability: 'assignments.others.manage', responsibility: 'use'};

        // The frozen Participant assignment bit applied to the associated Event owner without requiring attendance.
        expect(await legacy.findOneByOrFail({id: 17, entityType: 'drivers', entityId: drivers.id, audience: 'participant'}))
            .toMatchObject({perms: 128});
        expect(await AppDataSource.getRepository(DriversList).findOneByOrFail({id: drivers.id}))
            .toMatchObject({eventId: event.id, ownerId: recipient.id});
        expect(await AppDataSource.getRepository(Event).findOneByOrFail({id: event.id}))
            .toMatchObject({ownerId: owner.id});
        expect(await AppDataSource.getRepository(EventRegistration).countBy({event: {id: event.id}, profile: {id: owner.id}}))
            .toBe(0);
        const delegate = await persistIntegrationProfile();
        await predecessor.getRepository(EntityAdminAssignment).save({id: 21, entityType: 'event',
            entityId: event.id, profile: delegate, perms: manageEventRegistrations});
        expect((await preflight()).plan.acceptances).not.toContainEqual(expect.objectContaining({
            root: expect.objectContaining({id: drivers.id}), pair: coordination,
        }));
        await predecessor.getRepository(EntityAdminAssignment).delete({id: 21});

        const businessTables = new Set(['events', 'packing_lists', 'drivers_lists', 'profiles']);
        const business = await snapshotMigrationDatabase(runner, name => businessTables.has(name));

        // Rebuild only the fixture's owned empty target tables and Session field with the actual predecessor owners.
        for (const table of [...PERMISSION_STORAGE_TABLES].reverse()) await runner.query(`DROP TABLE \`${table}\``);
        await runner.query('ALTER TABLE session DROP COLUMN permission_link_confirmation');
        await new CanonicalUuidPermissionStorage1794787200000().up(runner);
        await new AddPermissionLinkConfirmation1794960000000().up(runner);
        expect(await runner.hasTable('migrations')).toBe(false);

        // Fail after cleanup, policy insertion and the final family of conversion writes on the real held connection.
        for (const phase of [/^DELETE FROM `entity_permissions`/u, /^INSERT INTO `permission_audience_policies`/u,
            /^INSERT INTO `permission_acceptances`/u]) {
            const failure = new Error('fixture failure after conversion write');
            await expect(runObservedConversion((sql) => {
                if (phase.test(sql)) throw failure;
            })).rejects.toBe(failure);
            await expectUnchangedPolicies();
        }

        // The writer must inspect the actual receiving Session. A physically missing field refuses before writes.
        await runner.query('ALTER TABLE session RENAME COLUMN permission_link_confirmation TO fixture_confirmation');
        try {
            await expect(runObservedConversion()).rejects.toThrow('missing Session Permission Link confirmation column');
            await expectUnchangedPolicies();
        } finally {
            await runner.query('ALTER TABLE session RENAME COLUMN fixture_confirmation TO permission_link_confirmation');
        }

        // Keep an actual private confirmation and the existing Session data across conversion.
        await runner.query('INSERT INTO session (id, expiredAt, json, permission_link_confirmation) VALUES (?, ?, ?, ?)',
            ['conversion-fixture-session', 1_900_000_000_000, '{"fixture":true}', 'a'.repeat(64)]);
        const sessions = await snapshotMigrationDatabase(runner, name => name === 'session');

        // A clean retry from the retained prerequisites applies one complete conversion.
        await runObservedConversion();
        expect(await predecessor.getRepository(EntityPermissions).countBy({id: 99})).toBe(0);
        expect(await predecessor.getRepository(EntityPermissions).count()).toBe(5);
        expect((await AppDataSource.getRepository(PermissionPersonalPolicy).findOneByOrFail({id: 15})).profileId).toBe(recipient.id);
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy({resourceId: child.id})).toBe(1);
        expect(await AppDataSource.getRepository(PermissionAcceptance).findOneByOrFail({
            resourceId: drivers.id, capability: coordination.capability, responsibility: 'use',
        })).toMatchObject({resourceType: 'drivers'});

        // The normalized evaluator retains permissible Coordination for that same Event owner.
        await AppDataSource.transaction(async manager => {
            const evaluated = await getPreparedPermissionsOnManager(manager, {
                resource: {resourceType: 'drivers', resourceId: drivers.id},
                recipient: {accountKind: 'fullAccount', profileId: owner.id},
            });
            expect(evaluated.status).toBe('complete');
            if (evaluated.status !== 'complete') throw new Error('Expected the converted Drivers permissions');
            expect(preparedPermissionsAllow(evaluated.policy, [coordination])).toBe(true);
        });

        // Exact continuation compares the selected pairs themselves. A same-count substitution remains a conflict.
        await runner.startTransaction();
        const acceptances = runner.manager.getRepository(PermissionAcceptance);
        const packingSelection = {resourceType: 'packing' as const, resourceId: child.id,
            capability: 'resource.title.edit' as const, responsibility: 'use' as const};
        const driversSelection = Object.freeze({resourceType: 'drivers' as const, resourceId: drivers.id, ...coordination});
        const execute: QueryRunner['query'] = runner.query.bind(runner);
        try {
            await acceptances.delete(driversSelection);
            let checkedSelections = 0;
            const intercepted = vi.spyOn(runner, 'query').mockImplementation(async (sql, values, structured?: true) => {
                if (sql.includes('FROM permission_acceptances') && ++checkedSelections === 2) {
                    await acceptances.delete(packingSelection);
                    // TypeORM merges generated tracking into the insert input. Keep the rollback lookup on the pair alone.
                    await acceptances.insert({...driversSelection});
                }
                return structured ? execute(sql, values, true) : execute(sql, values);
            });
            try {
                await expect(writeLegacyPermissionConversion(runner, await preflightLegacyPermissionConversion(runner))).rejects.toThrow('conversion did not reconcile');
                expect(checkedSelections).toBe(2);
            } finally {
                intercepted.mockRestore();
            }
        } finally {
            await runner.rollbackTransaction();
        }
        expect(await acceptances.countBy(packingSelection)).toBe(1);
        expect(await acceptances.countBy(driversSelection)).toBe(1);
        expect(await snapshotMigrationDatabase(runner, name => businessTables.has(name))).toEqual(business);
        expect(await snapshotMigrationDatabase(runner, name => name === 'session')).toEqual(sessions);
        expect(await runner.hasTable('migrations')).toBe(false);

        /** Read the outcome outside the failed transaction so its abort preservation is observable. */
        async function expectUnchangedPolicies(): Promise<void> {
            expect(await predecessor.getRepository(EntityPermissions).countBy({id: 99})).toBe(1);
            expect(await AppDataSource.getRepository(PermissionAudiencePolicy).count()).toBe(0);
            expect(await AppDataSource.getRepository(PermissionPersonalPolicy).count()).toBe(0);
            expect(await AppDataSource.getRepository(PermissionAcceptance).count()).toBe(0);
            expect(await runner.hasTable('migrations')).toBe(false);
        }
    }), 60_000);
});
