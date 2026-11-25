/**
 * Verifies legacy conversion's read-only checks, exact O1 cleanup and TypeORM execution boundary.
 * Real guarded MySQL/MariaDB schemas provide masks, current source relations and
 * target physical storage. Only the explicit write preparation deletes verified orphans.
 */

import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {QueryRunner} from 'typeorm';
import type {PermissionPair} from '../../src/types/server/PermissionTypes';
import type {TestChildProcessResult, TestValueCallback} from '../../src/types/tests/TestTypes';
import {DataSource} from 'typeorm';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {CanonicalUuidPermissionStorage1794787200000, PERMISSION_STORAGE_TABLES} from
    '../../src/backend/migrations/1794787200000-CanonicalUuidPermissionStorage';
import {AddPermissionLinkConfirmation1794960000000} from '../../src/backend/migrations/1794960000000-AddPermissionLinkConfirmation';
import {mapPermissionConversionMask} from '../../src/backend/migrations/permissionConversionMapping';
import {
    preflightLegacyPermissionConversion, prepareLegacyPermissionConversionForWrite, runLegacyPermissionConversion,
    withPermissionConversionLock, writeLegacyPermissionConversion,
} from '../../src/backend/migrations/permissionConversionTarget';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import {DriversItem} from '../../src/backend/modules/database/entities/drivers/DriversItem';
import {DriversList} from '../../src/backend/modules/database/entities/drivers/DriversList';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import {EntityAdminAssignment} from '../../src/backend/modules/database/entities/permissions/EntityAdminAssignment';
import {EntityPermissions} from '../../src/backend/modules/database/entities/permissions/EntityPermissions';
import {PermissionAudiencePolicy} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {ConvertLegacyPermissions1795046400000} from '../../src/backend/modules/permissions/conversion/ConvertLegacyPermissions1795046400000';
import {preparedPermissionsAllow} from '../../src/backend/modules/permissions/evaluation/compilation';
import {getPreparedPermissionsOnManager} from '../../src/backend/modules/permissions/evaluation/evaluator';
import {evaluateSubject} from '../../src/backend/modules/permissions/legacy/evaluation';
import {createActivitySlotEntity, createDriversItemEntity, createPackingItemEntity} from '../factories/integrationEntityFactory';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {snapshotMigrationDatabase} from '../support/migrationSnapshot';
import {
    clearIntegrationDatabaseRows, closeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    initializeIntegrationDatabase, withIntegrationDatabaseFixture,
} from '../support/database';

let runner: QueryRunner;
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
    await AppDataSource.getRepository(EntityPermissions).save([
        {id: 10, entityType: 'packing', entityId: child.id, audience: 'public', perms: 8192},
        {id: 11, entityType: 'packing', entityId: child.id, audience: 'guest', perms: 262144},
        {id: 12, entityType: 'packing', entityId: child.id, audience: 'participant', perms: 1},
    ]);
    await AppDataSource.getRepository(EntityAdminAssignment).save({
        id: 15, entityType: 'packing', entityId: child.id, profile: {id: recipient.id}, createdBy: 42, perms: 0,
    });
    return {owner, recipient, event, child};
}

/** Seed the same retained item and the exact typed absence fixtures for each independent O1 proof. */
async function seedOrphanCleanupSources() {
    const {owner, recipient, child} = await seedLegacySources('86749baf-7fc4-4d20-b1fc-717e4cadad8c');
    const legacy = AppDataSource.getRepository(EntityPermissions);
    const personal = AppDataSource.getRepository(EntityAdminAssignment);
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
    const audience = await queryRunner.manager.getRepository(EntityPermissions).find({order: {id: 'ASC'}});
    const personal = await queryRunner.manager.getRepository(EntityAdminAssignment).find({order: {id: 'ASC'}});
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

/** Observe only the fresh runner that the conversion owns, without replacing its actual transaction. */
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
        await runLegacyPermissionConversion(AppDataSource);
    } finally {
        observed.mockRestore();
    }
}

describe('read-only legacy permission conversion preparation', () => {
    /** Initialize once through the existing guarded test fixture, never an installed settings target. */
    beforeAll(async function openDisposableSchema() {
        await initializeIntegrationDatabase();
        runner = AppDataSource.createQueryRunner();
        await runner.connect();
    }, 300_000);

    /** Drain a previous callback before clearing data through the test-only complete-schema owner. */
    beforeEach(async function clearDisposableRows() {
        await drainIntegrationDatabaseFixtures();
        await clearIntegrationDatabaseRows(runner);
    });
    afterEach(drainIntegrationDatabaseFixtures);

    /** Wait for all actual DB work before releasing the migration runner and schema owner. */
    afterAll(async function releaseDisposableSchema() {
        await drainIntegrationDatabaseFixtures();
        if (runner && !runner.isReleased) await runner.release();
        await closeIntegrationDatabase();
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
        const audiences = AppDataSource.getRepository(EntityPermissions);
        const personal = AppDataSource.getRepository(EntityAdminAssignment);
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
        const legacy = AppDataSource.getRepository(EntityPermissions);
        const personal = AppDataSource.getRepository(EntityAdminAssignment);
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
        const legacy = AppDataSource.getRepository(EntityPermissions);
        const personal = AppDataSource.getRepository(EntityAdminAssignment);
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
        const personal = AppDataSource.getRepository(EntityAdminAssignment);
        const titlePair = {capability: 'resource.title.edit', responsibility: 'use'};
        await personal.save({id: 24, entityType: 'event', entityId: event.id, profile: {id: delegate.id}, createdBy: 42, perms: 1});

        // CV3 keeps the local Participant title and exact current link. The named Event edit would otherwise become usable.
        const prepared = await preflight();
        expect(prepared.missingAcceptances.map(row => row.pair)).not.toContainEqual(titlePair);
        expect(JSON.parse(prepared.missingPolicies.find(row => row.id === 12)!.canonical).cells)
            .toEqual([['resource.title.edit', 'use', 'allow']]);

        // M6 also omits the pair without current child Read. The same stored grant could qualify later.
        await AppDataSource.getRepository(EntityPermissions).update({id: 10}, {perms: 0});
        expect((await preflight()).missingAcceptances.map(row => row.pair)).not.toContainEqual(titlePair);

        // The same local Personal pair covers the delegate with either kind of Profile control.
        await personal.save({id: 25, entityType: 'packing', entityId: child.id, profile: {id: delegate.id}, createdBy: 42, perms: 1});
        expect((await preflight()).missingAcceptances.map(row => row.pair)).toContainEqual(titlePair);

        // Current Event ownership must not mask a separate named source that could outlive that ownership.
        await personal.save({id: 26, entityType: 'event', entityId: event.id, profile: {id: owner.id}, createdBy: 42, perms: 1});
        expect((await preflight()).missingAcceptances.map(row => row.pair)).not.toContainEqual(titlePair);
        expect((await personal.findOneByOrFail({id: 24})).perms).toBe(1);
        expect((await AppDataSource.getRepository(EntityPermissions).findOneByOrFail({id: 12})).perms).toBe(1);
        expect((await AppDataSource.getRepository(PackingList).findOneByOrFail({id: child.id})).eventId).toBe(event.id);
        expect(await AppDataSource.getRepository(PermissionAudiencePolicy).count()).toBe(0);
        expect(await AppDataSource.getRepository(PermissionPersonalPolicy).count()).toBe(0);
        expect(await AppDataSource.getRepository(PermissionAcceptance).count()).toBe(0);
    }));

    /** Preserve a real unsigned high bit and later normalized state across different refusal boundaries. */
    it('[mysql] refuses unsupported source evidence and unrelated authored target authority', withIntegrationDatabaseFixture(async function refusesConflict() {
        const {owner, event, child} = await seedLegacySources();
        const legacy = AppDataSource.getRepository(EntityPermissions);
        await legacy.update({id: 10}, {perms: 2147483648});
        await expect(preflight()).rejects.toThrow('unsupported unsigned legacy mask bits');
        expect((await legacy.findOneByOrFail({id: 10})).perms).toBe(2147483648);

        // Only the fixture author restores its own input and supplies the separate target conflict.
        await legacy.update({id: 10}, {perms: 8192});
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
        await legacy.update({id: 12}, {perms: 1});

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
        const personal = AppDataSource.getRepository(EntityAdminAssignment);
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

        // The containing Packing root does not satisfy a typed Packing item lookup.
        await legacy.save({id: 32, entityType: 'packingItem', entityId: child.id, audience: 'public', perms: 8192});
        const orphan = await preflight();
        expect(orphan.plan.orphanedSources).toEqual([expect.objectContaining({id: 32, resourceType: 'packingItem', resourceId: child.id})]);
        expect((await legacy.findOneByOrFail({id: 32})).entityId).toBe(child.id);
        await legacy.delete({id: 32});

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
        await expect(AppDataSource.transaction(async manager => {
            await prepareLegacyPermissionConversionForWrite(manager.queryRunner!);
            expect(await manager.getRepository(EntityPermissions).count()).toBe(4);
            expect(await manager.getRepository(EntityAdminAssignment).count()).toBe(1);
            throw failure;
        })).rejects.toBe(failure);
        expect(await legacy.count()).toBe(4 + missing.length);
        expect(await personal.count()).toBe(2);

        const written = await AppDataSource.transaction(manager => prepareLegacyPermissionConversionForWrite(manager.queryRunner!));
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
            await AppDataSource.transaction(async manager => {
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
            await AppDataSource.transaction(async manager => {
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
            await AppDataSource.transaction(async manager => {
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
            await AppDataSource.transaction(async manager => {
                await expect(prepareLegacyPermissionConversionForWrite(manager.queryRunner!)).rejects
                    .toThrow('conflicting normalized policy continuation');
                expect(await manager.getRepository(EntityPermissions).count()).toBe(4 + missing.length);
                expect(await readOrphanRefusalEvidence(manager.queryRunner!)).toEqual(beforeConflict);
            });
        } finally {
            await target.delete({id: 10});
        }
    }));

    /** Abort and commit through the history-free owner, then preserve an existing historical record on exact retry. */
    it('[mysql] converts permissions without creating or changing migration history', withIntegrationDatabaseFixture(async function historyFreeConversion() {
        const {child, recipient} = await seedLegacySources();
        const legacy = AppDataSource.getRepository(EntityPermissions);
        const orphanId = 99;
        await legacy.save({id: orphanId, entityType: 'event', entityId: randomUUID(), audience: 'public', perms: 8192});
        const permissionTables = new Set<string>(['entity_permissions', 'entity_admin_assignments', ...PERMISSION_STORAGE_TABLES]);
        expect(await runner.hasTable('migrations')).toBe(false);

        // The field exists but its wrong nullability makes the physical prerequisite invalid.
        await runner.query(`ALTER TABLE session MODIFY COLUMN permission_link_confirmation
            varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL`);
        try {
            const beforeRefusal = await snapshotMigrationDatabase(runner, name => permissionTables.has(name));
            const transactionCommands: string[] = [];
            await expect(runObservedConversion(sql => {
                if (sql === 'START TRANSACTION' || sql === 'ROLLBACK' || sql === 'COMMIT') transactionCommands.push(sql);
            })).rejects.toThrow('Incompatible Session Permission Link confirmation column');
            expect(transactionCommands).toEqual(['START TRANSACTION', 'ROLLBACK']);
            expect(await runner.hasTable('migrations')).toBe(false);
            expect(await snapshotMigrationDatabase(runner, name => permissionTables.has(name))).toEqual(beforeRefusal);
        } finally {
            await runner.query(`ALTER TABLE session MODIFY COLUMN permission_link_confirmation
                varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL`);
        }

        // Real policy rows must commit without creating a stored completion record.
        await runObservedConversion();
        expect(await runner.hasTable('migrations')).toBe(false);
        expect(await legacy.countBy({id: orphanId})).toBe(0);
        expect(await AppDataSource.getRepository(PermissionAudiencePolicy).countBy({resourceId: child.id})).toBe(2);
        expect(await AppDataSource.getRepository(PermissionPersonalPolicy).findOneByOrFail({id: 15})).toMatchObject({profileId: recipient.id});
        const policies = new Set(['permission_audience_policies', 'permission_personal_policies', 'permission_acceptances']);
        const converted = await snapshotMigrationDatabase(runner, name => policies.has(name));

        // A separately provided old execution record cannot supply or block current permission conversion admission.
        await runner.query(`CREATE TABLE migrations (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, \`timestamp\` BIGINT NOT NULL, name VARCHAR(255) NOT NULL
        ) ENGINE=InnoDB`);
        try {
            await runner.query('INSERT INTO migrations (`timestamp`, name) VALUES (?, ?)',
                [1793232000000, 'AddActivityRecommendationPairing1793232000000']);
            const history = await snapshotMigrationDatabase(runner, name => name === 'migrations');
            await runObservedConversion();
            expect(await snapshotMigrationDatabase(runner, name => name === 'migrations')).toEqual(history);
            expect(await snapshotMigrationDatabase(runner, name => policies.has(name))).toEqual(converted);
        } finally {
            await runner.query('DROP TABLE migrations');
        }
    }));

    it('[mysql] rolls back conversion and TypeORM history together and resumes from the same predecessor', withIntegrationDatabaseFixture(async () => {
        const {child, insertOrphans, personal, legacy, missing} = await seedOrphanCleanupSources();
        const sourceTables = new Set<string>(['entity_permissions', 'entity_admin_assignments']);
        const observedTables = new Set<string>([...sourceTables, ...PERMISSION_STORAGE_TABLES, 'events', 'packing_lists',
            'packing_items', 'profiles', 'users', 'session', 'migrations']);
        await runner.query('INSERT INTO session (id, expiredAt, json, permission_link_confirmation) VALUES (?, ?, ?, ?)',
            ['conversion-executor-session', 1_900_000_000_000, '{"fixture":true}', 'b'.repeat(64)]);
        const name = ConvertLegacyPermissions1795046400000.name;
        const fixture = new DataSource({...AppDataSource.options, entities: [], subscribers: [], synchronize: false,
            migrationsRun: false, migrations: [ConvertLegacyPermissions1795046400000]});
        expect(await runner.hasTable('migrations')).toBe(false);

        // Rollback may consume allocator values. Compare physical schema, triggers and all persisted rows independently.
        async function snapshot(tables: Set<string> = observedTables) {
            const data = await snapshotMigrationDatabase(runner, table => tables.has(table));
            return data.map(entry => ({...entry, definition: entry.definition.replace(/\sAUTO_INCREMENT=\d+\b/u, '')}));
        }

        const retainedSources = await snapshot(sourceTables);
        await insertOrphans();
        try {
            await fixture.initialize();
            expect(await fixture.showMigrations()).toBe(true);
            expect(await runner.query('SELECT name FROM migrations')).toEqual([]);

            const beforeModeRefusal = await snapshot();
            await expect(fixture.runMigrations()).rejects.toThrow(
                `Migrations "${name}" override the transaction mode, but the global transaction mode is "all"`);
            expect(await snapshot()).toEqual(beforeModeRefusal);

            // A history engine outside the conversion's transaction cannot record completion atomically.
            await runner.query('ALTER TABLE migrations ENGINE = MyISAM');
            try {
                const incompatible = await snapshot();
                await expect(fixture.runMigrations({transaction: 'each'})).rejects.toThrow('existing InnoDB TypeORM migration history table');
                expect(await snapshot()).toEqual(incompatible);
            } finally {
                await runner.query('ALTER TABLE migrations ENGINE = InnoDB');
            }

            // The deployed schema prerequisite is physical. Refusal leaves the committed predecessor state untouched.
            await runner.query('ALTER TABLE session RENAME COLUMN permission_link_confirmation TO fixture_confirmation');
            try {
                const incompatible = await snapshot();
                await expect(fixture.runMigrations({transaction: 'each'})).rejects.toThrow('missing Session Permission Link confirmation column');
                expect(await snapshot()).toEqual(incompatible);
            } finally {
                await runner.query('ALTER TABLE session RENAME COLUMN fixture_confirmation TO permission_link_confirmation');
            }
            const predecessor = await snapshot();
            const interruption = new Error('Fixture interrupted after TypeORM recorded the conversion');
            const originalRunner = fixture.createQueryRunner.bind(fixture);
            const observer = vi.spyOn(fixture, 'createQueryRunner').mockImplementation(mode => {
                const migrationRunner = originalRunner(mode);
                const execute = migrationRunner.query.bind(migrationRunner);
                vi.spyOn(migrationRunner, 'query').mockImplementation(async (sql, values, structured?: true) => {
                    const result = structured ? await execute(sql, values, true) : await execute(sql, values);
                    if (/^INSERT INTO (?:`[^`]+`\.)?`migrations`(?:\s|\()/u.test(sql)) {
                        expect(migrationRunner.isTransactionActive).toBe(true);
                        expect(await execute('SELECT name FROM migrations')).toEqual([{name}]);
                        expect(await execute('SELECT id FROM entity_permissions WHERE id = ?', [missing[0]!.id])).toEqual([]);
                        expect(await execute('SELECT id FROM permission_personal_policies WHERE id = 15')).toEqual([{id: 15}]);
                        throw interruption;
                    }
                    return result;
                });
                return migrationRunner;
            });
            try {
                await expect(fixture.runMigrations({transaction: 'each'})).rejects.toBe(interruption);
            } finally { observer.mockRestore(); }
            await fixture.destroy();
            expect(await snapshot()).toEqual(predecessor);

            // Reopen the database connection. The real executor must find the same conversion pending.
            await fixture.initialize();
            expect(await fixture.showMigrations()).toBe(true);
            expect((await fixture.runMigrations({transaction: 'each'})).map(entry => entry.name)).toEqual([name]);
            expect(await runner.query('SELECT name FROM migrations')).toEqual([{name}]);
            expect(await fixture.showMigrations()).toBe(false);
            expect(await snapshot(sourceTables)).toEqual(retainedSources);
            expect(await legacy.countBy({id: missing[0]!.id})).toBe(0);
            expect(await personal.countBy({id: 30})).toBe(0);
            const audiences = AppDataSource.getRepository(PermissionAudiencePolicy);
            expect(await audiences.countBy({resourceId: child.id})).toBe(2);
            expect(await audiences.findOneByOrFail({id: 10})).toMatchObject({resourceType: 'packing', resourceId: child.id,
                audience: 'profile', policyData: {allow: Buffer.from('1111000101', 'hex'), deny: Buffer.alloc(0)}});
            expect(await AppDataSource.getRepository(PermissionPersonalPolicy).findOneByOrFail({id: 15}))
                .toMatchObject({resourceType: 'packing', resourceId: child.id, createdBy: 42});
            const selections = await AppDataSource.getRepository(PermissionAcceptance).find({
                select: {resourceType: true, resourceId: true, capability: true, responsibility: true},
            });
            expect(selections).toEqual([{resourceType: 'packing', resourceId: child.id, capability: 'resource.title.edit', responsibility: 'use'}]);

            const completed = await snapshot();
            const business = new Set(['events', 'packing_lists', 'packing_items', 'profiles', 'users', 'session']);
            expect(completed.filter(row => business.has(row.name))).toEqual(predecessor.filter(row => business.has(row.name)));
            const statements = vi.spyOn(fixture.logger, 'logQuery');
            try {
                expect(await fixture.runMigrations({transaction: 'each'})).toEqual([]);
                expect(statements.mock.calls.filter(([sql]) => /^(?:INSERT|UPDATE|DELETE|CREATE|ALTER|DROP)\b/u.test(sql))).toEqual([]);
            } finally { statements.mockRestore(); }
            await expect(fixture.undoLastMigration({transaction: 'each'})).rejects.toThrow('without a proven lossless reverse mapping');
            expect(await snapshot()).toEqual(completed);
        } finally {
            if (fixture.isInitialized) await fixture.destroy();
            if (await runner.hasTable('migrations')) await runner.query('DROP TABLE migrations');
        }
    }), 60_000);

    it('[mysql] runs the permission conversion operator command only on recorded and complete prerequisites', withIntegrationDatabaseFixture(async () => {
        const connection = AppDataSource.options;
        if (connection.type !== 'mariadb' && connection.type !== 'mysql') throw new Error('Expected a disposable SQL fixture');
        const {database, host, port, username, password, type} = connection;
        if (typeof database !== 'string' || !/test/i.test(database) || database !== process.env.TEST_DB_NAME
            || await runner.getCurrentDatabase() !== database || !host || !port || !username || typeof password !== 'string' || !password) {
            throw new Error('Operator test requires the guarded disposable integration database');
        }
        const settingsRoot = join(tmpdir(), `surveyor-permission-operator-${randomUUID()}`);
        const env: NodeJS.ProcessEnv = {...process.env};
        for (const key of Object.keys(env)) {
            if (/^(?:(?:E2E_|TEST_)?DB_|SETTINGS_FILE$|E2E_DOTENV_FILE$|NODE_ENV$)/iu.test(key)) delete env[key];
        }
        Object.assign(env, {NODE_ENV: 'e2e', SETTINGS_FILE: join(settingsRoot, 'settings.csv'),
            E2E_DOTENV_FILE: join(settingsRoot, '.env'), DB_TYPE: type, DB_HOST: host, DB_PORT: String(port),
            DB_USER: username, DB_PASSWORD: password, DB_NAME: database});

        /** Run only the public npm entry and wait for its child streams to close before reusing the fixture. */
        function runOperator(extra?: '--fake') {
            const cli = process.env.npm_execpath;
            const args = ['run', 'typeorm:migrate:permissions', ...(extra ? ['--', extra] : [])];
            return new Promise<TestChildProcessResult>((resolve, reject) => {
                const child = spawn(cli ? process.execPath : 'npm', cli ? [cli, ...args] : args, {env, windowsHide: true,
                    shell: !cli && process.platform === 'win32', stdio: ['ignore', 'pipe', 'pipe']});
                let error: Error | undefined;
                let output = '';
                for (const stream of [child.stdout, child.stderr]) {
                    stream.setEncoding('utf8').on('data', chunk => { output += chunk; });
                }
                child.once('error', failure => { error = failure; });
                child.once('close', (code, signal) => {
                    if (error) reject(error);
                    else resolve({code, signal, output});
                });
            });
        }

        const {child, legacy, personal, missing, insertOrphans} = await seedOrphanCleanupSources();
        const sourceTables = new Set<string>(['entity_permissions', 'entity_admin_assignments']);
        const businessTables = new Set<string>(['events', 'packing_lists', 'packing_items', 'profiles', 'users', 'session']);
        const observedTables = new Set<string>([...sourceTables, ...businessTables, ...PERMISSION_STORAGE_TABLES, 'migrations']);
        const canonical = CanonicalUuidPermissionStorage1794787200000;
        const confirmation = AddPermissionLinkConfirmation1794960000000;
        const conversion = ConvertLegacyPermissions1795046400000;
        const history = () => runner.query('SELECT name FROM migrations ORDER BY `timestamp`, name');
        const snapshot = (tables = observedTables) => snapshotMigrationDatabase(runner, table => tables.has(table));
        const recorded = [{name: canonical.name}, {name: confirmation.name}];
        const prerequisites = new DataSource({...connection, entities: [], subscribers: [], synchronize: false,
            migrationsRun: false, migrations: [canonical]});

        /** Preserve the same physical admission rule before conversion and on a recorded repeat. */
        async function expectPhysicalRefusal(): Promise<void> {
            await runner.query('ALTER TABLE session RENAME COLUMN permission_link_confirmation TO fixture_confirmation');
            try {
                const drifted = await snapshot();
                expect(await runOperator()).toMatchObject({code: 1, signal: null,
                    output: expect.stringContaining('missing Session Permission Link confirmation column')});
                expect(await snapshot()).toEqual(drifted);
            } finally {
                await runner.query('ALTER TABLE session RENAME COLUMN fixture_confirmation TO permission_link_confirmation');
            }
        }

        // Use TypeORM's instance-name override, then the registered class name.
        const ordinary = AppDataSource.migrations.map(migration => migration.name ?? migration.constructor.name);
        expect(ordinary).toEqual(expect.arrayContaining(recorded.map(row => row.name)));
        expect(ordinary).not.toContain(conversion.name);
        expect(await runner.hasTable('migrations')).toBe(false);

        try {
            const fresh = await snapshot();
            expect(await runOperator('--fake')).toMatchObject({code: 1, signal: null,
                output: expect.stringContaining('Permission conversion does not accept arguments')});
            expect(await runOperator()).toMatchObject({code: 1, signal: null,
                output: expect.stringContaining('existing InnoDB TypeORM migration history table')});
            expect(await snapshot()).toEqual(fresh);

            // Record the actual additive predecessors in order through their existing TypeORM owner.
            await runner.query('ALTER TABLE session DROP COLUMN permission_link_confirmation');
            await prerequisites.initialize();
            expect((await prerequisites.runMigrations({transaction: 'each'})).map(migration => migration.name)).toEqual([canonical.name]);
            const incomplete = await snapshot();
            expect(await runOperator()).toMatchObject({code: 1, signal: null,
                output: expect.stringContaining(`Permission conversion prerequisite missing or inconsistent: ${confirmation.name}`)});
            expect(await snapshot()).toEqual(incomplete);
            await prerequisites.destroy();

            prerequisites.setOptions({migrations: [canonical, confirmation]});
            await prerequisites.initialize();
            expect((await prerequisites.runMigrations({transaction: 'each'})).map(migration => migration.name)).toEqual([confirmation.name]);
            expect(await history()).toEqual(recorded);
            await prerequisites.destroy();
            const originalRows = new Map((await snapshot(sourceTables)).map(({name, rows}) => [name, rows]));
            await insertOrphans();

            // Explicit fixture IDs advance AUTO_INCREMENT. Conversion must preserve the seeded schema and original rows.
            const preservedSources = (await snapshot(sourceTables)).map(table => ({...table, rows: originalRows.get(table.name)!}));
            await runner.query('INSERT INTO session (id, expiredAt, json, permission_link_confirmation) VALUES (?, ?, ?, ?)',
                ['conversion-operator-session', 1_900_000_000_000, '{"fixture":true}', 'c'.repeat(64)]);

            await expectPhysicalRefusal();
            await withPermissionConversionLock(runner, async () => {
                const locked = await snapshot();
                expect(await runOperator()).toMatchObject({code: 1, signal: null,
                    output: expect.stringContaining('could not acquire the operator lock for the configured database')});
                expect(await snapshot()).toEqual(locked);
            });

            const business = await snapshot(businessTables);
            expect(await runOperator()).toMatchObject({code: 0, signal: null, output: expect.stringContaining('Permission conversion completed.')});
            expect(await history()).toEqual([...recorded, {name: conversion.name}]);
            expect(await legacy.countBy({id: missing[0]!.id})).toBe(0);
            expect(await personal.countBy({id: 30})).toBe(0);
            expect(await snapshot(sourceTables)).toEqual(preservedSources);
            expect(await snapshot(businessTables)).toEqual(business);
            expect(await AppDataSource.getRepository(PermissionAcceptance).find({
                select: {resourceType: true, resourceId: true, capability: true, responsibility: true},
            })).toEqual([{resourceType: 'packing', resourceId: child.id, capability: 'resource.title.edit', responsibility: 'use'}]);

            // An ordinary edit after conversion must survive the recorded no-op path.
            await AppDataSource.getRepository(PermissionAudiencePolicy).insert({resourceType: 'packing', resourceId: child.id,
                audience: 'everyone', policyData: inlinePolicyData('packing')});
            await expectPhysicalRefusal();
            const completed = await snapshot();
            expect(await runOperator()).toMatchObject({code: 0, signal: null,
                output: expect.stringContaining('Permission conversion is already recorded.')});
            expect(await snapshot()).toEqual(completed);
        } finally {
            if (prerequisites.isInitialized) await prerequisites.destroy();
            await new AddPermissionLinkConfirmation1794960000000().up(runner);
            if (await runner.hasTable('migrations')) await runner.query('DROP TABLE migrations');
        }
    }), 120_000);

    /**
     * Apply the real additive predecessors, then exercise the separate DML owner. Fail after actual writes
     * to verify rollback, exact continuation and preservation of the committed prerequisite schema.
     */
    it('[mysql] rolls back and commits converted policies after the actual predecessor DDL', withIntegrationDatabaseFixture(async function executeConversion() {
        const {owner, recipient, event, child} = await seedLegacySources();
        const orphan = randomUUID();
        const drivers = await AppDataSource.getRepository(DriversList).save({
            id: randomUUID(), owner: {id: recipient.id}, event: {id: event.id}, title: 'Linked Driver offers',
        });
        const legacy = AppDataSource.getRepository(EntityPermissions);
        await legacy.save([
            {id: 16, entityType: 'drivers', entityId: drivers.id, audience: 'public', perms: 8192},
            {id: 17, entityType: 'drivers', entityId: drivers.id, audience: 'participant', perms: 128},
            {id: 99, entityType: 'event', entityId: orphan, audience: 'public', perms: 8192},
        ]);
        const coordination: PermissionPair = {capability: 'assignments.others.manage', responsibility: 'use'};

        // The old Event owner used the child's Participant Coordination without a separate registration.
        const old = await evaluateSubject({kind: 'entity', entity: {entityType: 'drivers', entityId: drivers.id,
            ownerId: recipient.id, eventId: event.id}}, {profile: owner});
        expect(old.has('MANAGE_ASSIGNMENTS')).toBe(true);
        const delegate = await persistIntegrationProfile();
        await AppDataSource.getRepository(EntityAdminAssignment).save({id: 21, entityType: 'event',
            entityId: event.id, profile: delegate, perms: manageEventRegistrations});
        expect((await preflight()).plan.acceptances).not.toContainEqual(expect.objectContaining({
            root: expect.objectContaining({id: drivers.id}), pair: coordination,
        }));
        await AppDataSource.getRepository(EntityAdminAssignment).delete({id: 21});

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
        expect(await AppDataSource.getRepository(EntityPermissions).countBy({id: 99})).toBe(0);
        expect(await AppDataSource.getRepository(EntityPermissions).count()).toBe(5);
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
                await expect(writeLegacyPermissionConversion(runner)).rejects.toThrow('conversion did not reconcile');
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
            expect(await AppDataSource.getRepository(EntityPermissions).countBy({id: 99})).toBe(1);
            expect(await AppDataSource.getRepository(PermissionAudiencePolicy).count()).toBe(0);
            expect(await AppDataSource.getRepository(PermissionPersonalPolicy).count()).toBe(0);
            expect(await AppDataSource.getRepository(PermissionAcceptance).count()).toBe(0);
            expect(await runner.hasTable('migrations')).toBe(false);
        }
    }), 60_000);
});
