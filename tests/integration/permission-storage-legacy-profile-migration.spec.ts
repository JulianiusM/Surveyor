/**
 * Seeds retained historical identity/FK layouts and invokes the real canonical conversion before valid runtime
 * domain, permission, finance and reference-lock workflows. Malformed/colliding predecessors retain exact no-write
 * refusal evidence; representable malformed canonical rows separately challenge defensive scope/completeness checks.
 * Cohorts restore exact empty schema state, and minimal independent predecessors retain native FK/down-refusal proof.
 * These direct dormant permission entry points do not activate normalized application routes or installed conversion.
 */
import {generateUniqueId} from '../../src/backend/modules/lib/identity/generation';
import type {TestPermissionStorageLegacyProfileMigrationStorage, TestPermissionStorageLegacyProfileMigrationCollation, TestHistoricalIdentityCharacterSet, TestPermissionStorageLegacyProfileMigrationKind, PermissionStorageLegacyProfileMigrationPrepareTextIdentityStorageWidth, PermissionStorageLegacyProfileMigrationScopeQueryAliasWhere, PermissionStorageLegacyProfileMigrationPhysicalTableNameCharacterSet, PermissionStorageLegacyProfileMigrationHistoricalIdentityTable as HistoricalIdentityTable, HistoricalParticipationSourceRow} from '../../src/types/tests/TestMigrationTypes';
import type {TestValueFactory, TestNamedRow} from '../../src/types/tests/TestTypes';

import type {EntityManager, ObjectLiteral, QueryRunner} from 'typeorm';
import {QueryFailedError} from 'typeorm';
import type {PermissionStoredDecision, SessionLike} from '../../src/types/server/PermissionTypes';

import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {CanonicalUuidPermissionStorage1794787200000} from '../../src/backend/migrations/1794787200000-CanonicalUuidPermissionStorage';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import {ActivityAssignment} from '../../src/backend/modules/database/entities/activity/ActivityAssignment';
import {ActivityRole} from '../../src/backend/modules/database/entities/activity/ActivityRole';
import {ActivityPlanTextField} from '../../src/backend/modules/database/entities/activity/ActivityPlanTextField';
import {DriversItem} from '../../src/backend/modules/database/entities/drivers/DriversItem';
import {DriversAssignment} from '../../src/backend/modules/database/entities/drivers/DriversAssignment';
import {SurveyCombination} from '../../src/backend/modules/database/entities/surveys/SurveyCombination';
import {SurveyResponse} from '../../src/backend/modules/database/entities/surveys/SurveyResponse';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {EventRegBypassLink} from '../../src/backend/modules/database/entities/event/EventRegBypassLink';
import {EventInvoicePool} from '../../src/backend/modules/database/entities/event/EventInvoicePool';
import {EventInvoice} from '../../src/backend/modules/database/entities/event/EventInvoice';
import {EventInvoiceShare} from '../../src/backend/modules/database/entities/event/EventInvoiceShare';
import {EventPoolAssignment} from '../../src/backend/modules/database/entities/event/EventPoolAssignment';
import {EventRegistrationDietary} from '../../src/backend/modules/database/entities/event/EventRegistrationDietary';
import {PermissionGroupMember} from '../../src/backend/modules/database/entities/permissions/PermissionGroupMember';
import {PermissionGroup} from '../../src/backend/modules/database/entities/permissions/PermissionGroup';
import {
    PermissionAudiencePolicy,
} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {
    PermissionPersonalPolicy,
} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {Guest} from '../../src/backend/modules/database/entities/user/Guest';
import * as admin from '../../src/backend/modules/database/services/EntityAdminService';
import * as activityService from '../../src/backend/modules/database/services/ActivityService';
import * as driverService from '../../src/backend/modules/database/services/DriverService';
import * as eventService from '../../src/backend/modules/database/services/EventService';
import * as invoiceService from '../../src/backend/modules/database/services/EventInvoiceService';
import * as packingService from '../../src/backend/modules/database/services/PackingService';
import * as surveyService from '../../src/backend/modules/database/services/SurveyService';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import * as activityController from '../../src/backend/controller/activityController';
import * as eventController from '../../src/backend/controller/eventController';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {persistSession} from '../../src/backend/modules/lib/identity/session';
import {readPermissionEventThingsToDo} from '../../src/backend/modules/event/reading/reading';
import {readPermissionListMetadata} from '../../src/backend/modules/lists/metadata';
import {readPermissionActivityMetadata, savePermissionActivityMetadata} from '../../src/backend/modules/activity/management/metadata';
import {readPermissionActivitySettings} from '../../src/backend/modules/activity/reading/reading';
import * as driversController from '../../src/backend/controller/driversController';
import {deletePreparedList} from '../../src/backend/controller/lists/commands';
import * as packingController from '../../src/backend/controller/packingController';
import * as surveyController from '../../src/backend/controller/surveyController';
import * as storageService from '../../src/backend/modules/database/services/PermissionStorageService';
import * as policies from '../../src/backend/modules/permissions/management/policies';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {
    cleanupOrphanPermissionState, deleteRootWithPermissionState,
} from '../../src/backend/modules/permissions/management/cleanup';
import * as userService from '../../src/backend/modules/database/services/UserService';
import {
    deleteEvent, getEventParticipationQuery, getEventRegistrationSourceQuery, getRegisteredEventsFor,
} from '../../src/backend/modules/database/services/EventService';
import {
    checkPermissions, closePermissionPolicyCache, evaluatePermissionBatch, evaluatePermissions,
    getPreparedPermissions, withPermissionQuery,
} from '../../src/backend/modules/permissions/evaluation/evaluator';
import settings from '../../src/backend/modules/settings';
import {loadFullPermissionSourcesForTest} from '../keywords/permissionSourceKeywords';
import {changePermissionAssociation, readPermissionAssociation} from '../../src/backend/modules/event/linkage';
import {canBypassDeadlineWithToken} from '../../src/backend/modules/event/participation/registration';
import {retractSavedInvoice} from '../../src/backend/modules/invoice/operations/invoiceOperations';
import {
    applyActivityRecommendationOperations, buildPlanRecommendationContext,
} from '../../src/backend/modules/activity/allocation/autoAssignment';
import {assignActivityAssignmentRole, quickAddSlot} from '../../src/backend/modules/activity/participation/slots';
import {projectEventParticipants} from '../../src/backend/modules/lib/util';
import * as fileCommons from '../../src/backend/modules/lib/files/fileCommons';
import {persistIntegrationPermissionSession, persistIntegrationProfile, registerEventAttendance} from '../keywords/coreDomainKeywords';
import {
    clearIntegrationDatabaseRows, closeIntegrationDatabase, connectIntegrationDatabase,
    drainIntegrationDatabaseFixtures, withIntegrationDatabaseFixture,
} from '../support/database';
import {snapshotMigrationDatabase} from '../support/migrationSnapshot';
import {expectPermissionIdentityMigrationRefusal, migratePermissionIdentityFixture} from '../support/permissionIdentityStorage';
import {
    isProfileReferenceDiscoveryQuery, observeQuery, pauseAfterQuery, requireQueryAttempt,
} from '../support/queryScheduling';
import {PERMISSION_WORD_COUNT} from '../../src/backend/modules/permissions/evaluation/compilation';

const migration = new CanonicalUuidPermissionStorage1794787200000();
let runner: QueryRunner;
let sharedHistoricalFixtureActive = false;
let prepareSharedHistoricalRows: TestValueFactory<Promise<void>> | undefined;

// A successful full restoration proves an empty canonical schema. Publish that
// fact only until the very next setup consumes it, before any mutation begins.
let cleanCanonicalSchemaReady = false;

/**
 * Consume a proven empty canonical restoration once, otherwise rebuild only the already guarded disposable schema.
 */
async function prepareCanonicalIdentitySchema(): Promise<void> {
    const alreadyRestored = cleanCanonicalSchemaReady;
    cleanCanonicalSchemaReady = false;
    if (!alreadyRestored) await AppDataSource.synchronize(true);
}

/** Pause the selected Event's actual lifecycle discovery after readback and before its root lock. */
function pauseInitialEventDeletionRead(id: string): ReturnType<typeof pauseAfterQuery> {
    return pauseAfterQuery((query, parameters) => query.includes('FROM `events`') && query.includes('AS `ownerId`')
        && query.includes('AS `archivedAt`') && !query.includes('FOR UPDATE') && parameters?.includes(id) === true);
}

const ciIdentityStorage = [
    {characterSet: 'utf8mb4', collation: 'utf8mb4_general_ci'},
] as const;

// Charset conversion is shared by every domain reader. Keep one real cross-source
// Activity witness for UCS-2 instead of replaying every Event/Profile workflow.
// Binary UCS-2 authorization remains in permission-query-authorization and the
// complete source-projection storage basis.
const activityIdentityStorage = [
    ...ciIdentityStorage,
    {characterSet: 'ucs2', collation: 'ucs2_general_ci'},
] as const;
const binaryProfileStorage = [
    {storage: 'varchar', characterSet: 'utf8mb4', collation: 'utf8mb4_bin'},
] as const;
const listIdentityCases = [
    {type: 'packing', table: 'packing_lists', item: PackingItem, assignment: PackingAssignment},
    {type: 'drivers', table: 'drivers_lists', item: DriversItem, assignment: DriversAssignment},
] as const;
const localParticipationCases = [
    {type: 'activity', table: 'activity_plans', item: ActivitySlot, source: ActivityAssignment, query: activityService.getActivityParticipationQuery},
    {type: 'packing', table: 'packing_lists', item: PackingItem, source: PackingAssignment, query: packingService.getPackingParticipationQuery},
    {type: 'drivers', table: 'drivers_lists', item: DriversItem, source: DriversAssignment, query: driverService.getDriversParticipationQuery},
    {type: 'survey', table: 'surveys', item: SurveyCombination, source: SurveyResponse, query: surveyService.getSurveyParticipationQuery},
] as const;

/** Change historical identity storage and actual FKs after the setup hook establishes canonical metadata.
 * Dedicated migration cases below still build their own historical prefix. */
async function prepareTextIdentity(tableName: HistoricalIdentityTable | readonly HistoricalIdentityTable[], storage: TestPermissionStorageLegacyProfileMigrationStorage,
    collation: TestPermissionStorageLegacyProfileMigrationCollation = 'utf8mb4_bin',
    characterSet: TestHistoricalIdentityCharacterSet = 'utf8mb4'): Promise<void> {
    const tableNames: Array<TestNamedRow> = await runner.query(`SELECT TABLE_NAME AS name
        FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'`);
    const tables = await runner.getTables(tableNames.map(table => table.name));

    // Multiple retained identities share this one schema reset and FK-preserving
    // transport setup; ordinary single-identity fixtures retain the same steps.
    for (const target of typeof tableName === 'string' ? [tableName] : tableName) {
        const references = tables.flatMap(table => table.foreignKeys.filter(key => key.referencedTableName === target)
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
            await runner.query(`ALTER TABLE ${runner.dataSource.driver.escape(table.name)}
                MODIFY ${runner.dataSource.driver.escape(column.name)} ${storage}(36) CHARACTER SET ${characterSet} COLLATE ${collation}
                ${column.isNullable ? 'NULL' : 'NOT NULL'}`);
        }
        await runner.query(`ALTER TABLE ${target} MODIFY id ${storage}(36) CHARACTER SET ${characterSet} COLLATE ${collation} NOT NULL`);
        for (const {table, key} of references) await runner.createForeignKey(table.name, key);
        if (target === 'profiles') {

            // Observe current target references, rather than assuming that sync or TypeScript UUIDs prove compatibility.
            const physical = await runner.query(`SELECT columns.DATA_TYPE AS storage, columns.CHARACTER_MAXIMUM_LENGTH AS width,
                columns.CHARACTER_SET_NAME AS characterSet, columns.COLLATION_NAME AS collation,
                rules.DELETE_RULE AS onDelete, rules.UPDATE_RULE AS onUpdate
                FROM information_schema.KEY_COLUMN_USAGE keysUsed
                JOIN information_schema.COLUMNS columns ON columns.TABLE_SCHEMA = keysUsed.TABLE_SCHEMA
                    AND columns.TABLE_NAME = keysUsed.TABLE_NAME AND columns.COLUMN_NAME = keysUsed.COLUMN_NAME
                JOIN information_schema.REFERENTIAL_CONSTRAINTS rules ON rules.CONSTRAINT_SCHEMA = keysUsed.CONSTRAINT_SCHEMA
                    AND rules.TABLE_NAME = keysUsed.TABLE_NAME AND rules.CONSTRAINT_NAME = keysUsed.CONSTRAINT_NAME
                WHERE keysUsed.TABLE_SCHEMA = DATABASE() AND keysUsed.REFERENCED_TABLE_NAME = 'profiles'
                    AND keysUsed.TABLE_NAME IN ('permission_personal_policies', 'permission_group_members')
                    AND keysUsed.COLUMN_NAME = 'profile_id'`) as Array<PermissionStorageLegacyProfileMigrationPrepareTextIdentityStorageWidth>;
            expect(physical).toHaveLength(2);
            for (const column of physical) expect({...column, width: Number(column.width)})
                .toEqual({storage, width: 36, characterSet, collation, onDelete: 'CASCADE', onUpdate: 'CASCADE'});
        }
    }
}

/** Prepare the initial historical identity/FK fixture after canonical reset, before the case deadline. */
function prepareHistoricalIdentityFixture(action: TestValueFactory<Promise<void>>): void {

    /** Honor cancellation and run this historical encoding’s prerequisite through the tracked setup lifetime. */
    beforeEach(async ({signal}) => {
        signal.throwIfAborted();
        await withIntegrationDatabaseFixture(action)();
    }, 300_000);
}

/** Retain one canonical cohort baseline, reinstall historical preparation before each independently converted
 * scenario, and prove exact empty canonical schema restoration after the cohort. */
function prepareSharedIdentityFixture(action?: TestValueFactory<Promise<void>>): void {
    let original: Awaited<ReturnType<typeof snapshotMigrationDatabase>> | undefined;

    /** Capture the empty canonical schema and register this cohort's per-case historical preparation. */
    async function installHistoricalEncoding(): Promise<void> {
        await prepareCanonicalIdentitySchema();
        original = await snapshotMigrationDatabase(runner);
        prepareSharedHistoricalRows = action;
        sharedHistoricalFixtureActive = true;
    }

    /** Restore real columns/FKs after the complete case lifetime and owned row cleanup. */
    async function restoreHistoricalEncoding(): Promise<void> {
        cleanCanonicalSchemaReady = false;
        closePermissionPolicyCache();
        await clearIntegrationDatabaseRows(runner);

        // Rebuild once after this entire encoding group. Incremental sync can
        // drop a composite index before its dependent FK on MySQL; the same
        // guarded disposable reset used at installation restores both together.
        await AppDataSource.synchronize(true);
        const restored = await snapshotMigrationDatabase(runner);
        expect(restored).toEqual(original);
        cleanCanonicalSchemaReady = true;
    }

    /**
     * Drain preceding work before installing this shared encoding and capturing its independent canonical baseline.
     */
    beforeAll(async () => {
        await drainIntegrationDatabaseFixtures();
        await withIntegrationDatabaseFixture(installHistoricalEncoding)();
    }, 300_000);

    /** Drain all encoding-case work before restoring the canonical schema and releasing shared-fixture state. */
    afterAll(async () => {
        await drainIntegrationDatabaseFixtures();
        if (!original) return;
        try {
            await withIntegrationDatabaseFixture(restoreHistoricalEncoding)();
        } finally {
            sharedHistoricalFixtureActive = false;
            prepareSharedHistoricalRows = undefined;
        }
    }, 300_000);
}

/** Persist deliberate physical policy fixtures through the real compiler and current row shape. */
async function setPolicyCells(kind: TestPermissionStorageLegacyProfileMigrationKind, id: number | string, cells: readonly PermissionStoredDecision[]) {
    const entity = kind === 'audience' ? PermissionAudiencePolicy : PermissionGroup;
    const repository = AppDataSource.getRepository<PermissionAudiencePolicy | PermissionGroup>(entity);
    const row = await repository.findOneByOrFail({id: id as never});
    await repository.update(id as never, {policyData: inlinePolicyData(row.resourceType, cells)});
}

/** Seed each real local participation model without substituting its production query owner. */
async function createLocalParticipation(model: (typeof localParticipationCases)[number], ownerId: string, participantId: string) {
    const values = {id: 'abcdef' + randomUUID().slice(6), title: 'Actual local participation', owner: {id: ownerId},
        startDate: '2027-06-01', endDate: '2027-06-03'};
    const root = await getRootRepository(AppDataSource.manager, model.type).save(values);

    // The offered ride belongs to another Profile until the driver alternative
    // is exercised. A passenger test cannot accidentally pass through that branch.
    const item = await AppDataSource.getRepository<ObjectLiteral>(model.item).save({id: model.type === 'survey' ? undefined : randomUUID(),
        entity: {id: root.id}, profile: {id: ownerId}, title: 'Actual local item', pos: 0, day: '2027-06-01', weekday: 'MON', nthWeek: '1'});
    const itemId: unknown = item.id;
    if (typeof itemId !== 'string' && typeof itemId !== 'number') throw new Error('Expected a saved local item identity');
    const source = AppDataSource.getRepository<ObjectLiteral>(model.source);
    const member = await source.save({entity: {id: root.id}, item: {id: itemId}, profile: {id: participantId}, answer: 'no'});
    const memberId: unknown = member.id;
    if (typeof memberId !== 'string' && typeof memberId !== 'number') throw new Error('Expected a saved local membership identity');
    return {reference: {type: model.type, id: root.id}, source, member: {id: memberId}, item: {id: itemId}};
}

/** Observe the physical raw FKs instead of a joined canonical Profile/Root projection. */
function readLocalParticipationSource(fixture: Awaited<ReturnType<typeof createLocalParticipation>>) {
    return fixture.source.createQueryBuilder('membership').select('membership.profile_id', 'profileId')
        .addSelect('membership.entity_id', 'resourceId').where('membership.id = :id', {id: fixture.member.id})
        .getRawOne<HistoricalParticipationSourceRow>();
}

/** Seed retained Profile/FK spelling, then convert it before normalized permission and current overview workflows. */
async function createBinaryProfileFixture() {
    const owner = await persistIntegrationProfile();
    const canonicalId = `abcdef${owner.id.slice(6)}`;
    const retainedProfileId = canonicalId.toUpperCase();
    await AppDataSource.getRepository(Profile).update(owner.id, {id: retainedProfileId});
    owner.id = canonicalId;
    const root = await AppDataSource.getRepository(PackingList).save({id: `abcdef${randomUUID().slice(6)}`,
        title: 'Historical Profile identity runtime', owner: {id: retainedProfileId}});
    await migratePermissionIdentityFixture(runner);
    return {owner, profileId: canonicalId, root, resource: {resourceType: 'packing' as const, resourceId: root.id}};
}

/** Exercise the finite already-loaded Guest contact paths on the caller's existing retained CI schema. */
async function assertGuestContactProjectionScopes(owner: Profile): Promise<void> {
    const guest = await userService.createGuest('Scoped Guest contact', 'scoped-guest@example.test');
    const guestId = 'abcdef00-0000-4000-8000-000000000070';
    const profiles = AppDataSource.getRepository(Profile);
    await AppDataSource.getRepository(Guest).update(guest.id, {id: guestId.toUpperCase()});
    const profileId = guest.profile.id;
    const eventId = await eventService.createEventTx(owner.id, {title: 'Guest contact identity source',
        startDate: '2027-06-01', endDate: '2027-06-03'});
    try {
        const registrationId = await eventService.register(eventId, '2027-06-01', '2027-06-03', profileId);
        const poolId = await invoiceService.createPool(eventId, 'Guest contact projections', undefined, 'EQUAL', false, true, true);
        const invoice = await invoiceService.saveInvoice({pool: {id: poolId}, registration: {id: registrationId},
            amount: '3.00', status: 'NEW'}, runner.manager);
        const recorded = await invoiceService.saveInvoice({pool: {id: poolId}, registration: null, recordedByProfile: {id: profileId},
            recordedByName: 'Guest recorder audit snapshot', amount: '2.00', status: 'APPROVED'}, runner.manager);
        const share = await AppDataSource.getRepository(EventInvoiceShare).save({pool: {id: poolId}, registration: {id: registrationId},
            baseShareAmount: 3, shareAmount: 3});
        await migratePermissionIdentityFixture(runner);
        for (const storedGuestId of [guestId, null]) {
            await profiles.update(profileId, {guest: storedGuestId === null ? null : {id: storedGuestId}});
            expect(await profiles.createQueryBuilder('storedProfile').select('storedProfile.guest_id', 'guestId')
                .where({id: profileId}).getRawOne()).toEqual({guestId: storedGuestId});
            const before = await snapshotMigrationDatabase(runner);
            {

                // Missing Guest relations retain the Profile/name snapshot rather
                // than imposing a new owner requirement; real UUID casing stays valid.
                const expectedGuestId = storedGuestId === null ? null : guestId;
                const rows = await eventService.getEventParticipantRows(eventId);
                expect(projectEventParticipants(rows)).toEqual([expect.objectContaining({profileId, name: 'Scoped Guest contact',
                    email: storedGuestId === null ? '—' : 'scoped-guest@example.test'})]);
                const profile = await invoiceService.getProfile(profileId, runner.manager);
                expect(profile?.guestId ?? null).toBe(storedGuestId);
                expect(profile?.guest?.id ?? null).toBe(expectedGuestId);
                expect((await invoiceService.getInvoiceWithRegistration(poolId, invoice.id))?.registration?.profile.guest?.id ?? null)
                    .toBe(expectedGuestId);
                expect((await invoiceService.getShareWithRegistration(poolId, share.id))?.registration.profile.guest?.id ?? null)
                    .toBe(expectedGuestId);
                expect(await invoiceService.getInvoiceWithRegistration(poolId, recorded.id)).toMatchObject({registration: null,
                    recordedByName: 'Guest recorder audit snapshot', recordedByProfile: {id: profileId}});
            }
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);

        }
    } finally {
        await eventService.deleteEvent(eventId);
        await AppDataSource.getRepository(Guest).delete(guestId);
    }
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

/** Keep own/other registration scope independent for two distinct converted Profile identities. */
async function assertSelectedProfileRegistrationSources(left: string, right: string): Promise<void> {
    const owner = await persistIntegrationProfile();
    const event = await AppDataSource.getRepository(Event).save({id: randomUUID(), title: 'Exact registration source',
        owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
    const registration = await AppDataSource.getRepository(EventRegistration).save({event: {id: event.id}, profile: {id: left},
        arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
    for (const [own, peer] of [[left, right], [right, left]] as const) {
        await AppDataSource.getRepository(EventRegistration).update(registration.id, {profile: {id: own}});
        expect(await eventService.getRegistrationFor(own, event.id)).toMatchObject({id: registration.id});
        expect(await eventService.getRegistrationFor(peer, event.id)).toBeNull();
    }
}
const profileSourceKinds = ['member', 'registration', 'owner', 'eventOwner'] as const;
const emptyProfileSourceKinds = ['registration', 'owner'] as const;

/** Exercise the same real source reader against each admitted physical Profile relationship. */
async function assertHistoricalProfileSource(kind: (typeof profileSourceKinds)[number]): Promise<void> {
    const original = await persistIntegrationProfile();
    const profileId = `abcdef${randomUUID().slice(6)}`;
    await AppDataSource.getRepository(Profile).update(original.id, {id: profileId});
    const owner = await persistIntegrationProfile();
    const recipient = {accountKind: 'fullAccount', profileId} as const;
    const read = {capability: 'resource.read', responsibility: 'use'} as const;
    const healthy = await AppDataSource.getRepository(PackingList).save({id: randomUUID(), title: 'Independent healthy source', owner: {id: owner.id}});
    const healthyResource = {resourceType: 'packing', resourceId: healthy.id} as const;
    const healthyPolicy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({policyData: inlinePolicyData('event'), ...healthyResource, audience: 'everyone'});
    await setPolicyCells('audience', healthyPolicy.id, [{...read, value: 'allow'}]);

    for (const uppercase of [false, true]) {
        let storedProfileId = uppercase ? profileId.toUpperCase() : `á${profileId.slice(1)}`;
        let event: Event | undefined;
        let root: PackingList | undefined;
        let group: PermissionGroup | undefined;
        let policyId: number | undefined;
        try {

            // This historical fixture changes actual parent/FK storage, rather
            // than inferring comparison safety from modern UUID annotations.
            if (kind === 'registration' || kind === 'eventOwner') {
                event = await AppDataSource.getRepository(Event).save({id: randomUUID(), title: 'Physical registration source',
                    owner: {id: kind === 'eventOwner' ? storedProfileId : owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
            }
            root = await AppDataSource.getRepository(PackingList).save({id: randomUUID(), title: 'Historical CI identity source',
                owner: {id: kind === 'owner' ? storedProfileId : owner.id}, ...(event ? {event: {id: event.id}} : {})});
            const reference = {resourceType: 'packing', resourceId: root.id} as const;
            if (kind === 'member') {
                group = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('event'), ...reference, name: 'Physical member source'});
                await setPolicyCells('group', group.id, [{...read, value: 'allow'}]);
                await AppDataSource.getRepository(PermissionGroupMember).save({groupId: group.id, profileId: storedProfileId});
            } else {
                const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({policyData: inlinePolicyData('event'), ...reference,
                    audience: kind === 'registration' ? 'participant' : 'everyone'});
                policyId = policy.id;
                await setPolicyCells('audience', policyId, [{...read, value: 'allow'}]);
                if (kind === 'registration') {
                    await AppDataSource.getRepository(EventRegistration).save({event: {id: event!.id}, profile: {id: storedProfileId},
                        arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
                }
            }
            if (!uppercase) {
                // These collating non-UUID FKs are incompatible predecessor evidence, not serving-time authority.
                await expectPermissionIdentityMigrationRefusal(runner, 'UUID migration refused unrepresentable evidence');
                continue;
            }
            await migratePermissionIdentityFixture(runner);
            storedProfileId = profileId;
            const request = {resource: reference, recipient, context: 'ordinary', pairs: [read]} as const;
            const direct = await evaluatePermissions(request);
            const batch = await evaluatePermissionBatch({recipient, requests: [request]});
            const sql = await withPermissionQuery({resourceType: 'packing', recipient, context: 'ordinary', requiredPairs: [read]},
                scope => scope.where(`${scope.alias}.id = :id`, {id: reference.resourceId}), query => query.getCount());
            if (kind === 'registration') {

                // Converted Event membership retains its own registration/history projections.
                expect(await getEventParticipationQuery(profileId).andWhere('event.id = :id', {id: event!.id}).getCount())
                    .toBe(1);
                const registered = (await getRegisteredEventsFor(profileId)).find(value => value.id === event!.id);
                if (uppercase) expect(registered?.registrations).toEqual([expect.objectContaining({profileId: storedProfileId})]);
                const ownRegistration = await eventService.getRegistrationFor(profileId, event!.id);
                if (uppercase) expect(ownRegistration).toMatchObject({profileId: storedProfileId, dietaryChoices: []});
                if (uppercase) {
                    const latest = await AppDataSource.getRepository(EventRegistration).save({event: {id: event!.id},
                        profile: {id: storedProfileId}, arrivalDate: '2027-06-02', departureDate: '2027-06-03'});
                    const dietary = await AppDataSource.getRepository(EventRegistrationDietary).save({registration: {id: latest.id},
                        choice: 'VEGAN', additionalInfo: 'Latest own record'});

                    // A still newer row for another actor cannot replace the
                    // current actor's legitimate latest registration history.
                    await AppDataSource.getRepository(EventRegistration).save({event: {id: event!.id}, profile: {id: owner.id},
                        arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
                    expect(await eventService.getRegistrationFor(profileId.toUpperCase(), event!.id)).toMatchObject({id: latest.id,
                        dietaryChoices: [{id: dietary.id, choice: 'VEGAN', additionalInfo: 'Latest own record'}]});
                }
            }
            if (kind === 'member') {
                if (uppercase) {
                    expect((await admin.readPermissionAccess([reference], PERMISSION_WORD_COUNT * 4))[0]?.groups[0]?.memberProfileIds).toEqual([storedProfileId]);
                }
            }
            if (uppercase) {
                expect(direct).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
                expect(batch).toMatchObject({status: 'complete', entries: [{results: [{effectiveValue: 'allow'}]}]});
                expect(sql).toEqual({status: 'complete', value: 1});
                if (kind === 'registration' || kind === 'eventOwner') {
                    const facts = await AppDataSource.transaction('REPEATABLE READ', manager => loadFullPermissionSourcesForTest([reference], recipient, manager));

                    // The Participant audience stays actual registration even though the
                    // live compatibility helper also admits a genuine Event owner.
                    expect(facts[0]).toMatchObject({status: 'complete', facts: {participant: kind === 'registration'}});
                }
            }
            const healthyRequest = {...request, resource: healthyResource};
            expect(await evaluatePermissions(healthyRequest)).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
            expect(await withPermissionQuery({resourceType: 'packing', recipient, context: 'ordinary', requiredPairs: [read]},
                scope => scope.where(`${scope.alias}.id = :id`, {id: healthy.id}), query => query.getCount()))
                .toEqual({status: 'complete', value: 1});
            if (kind === 'registration') {
                const registrations = AppDataSource.getRepository(EventRegistration);
                const before = await registrations.find({where: {event: {id: event!.id}}, order: {id: 'ASC'}});
                const own = before.filter(row => row.profileId === storedProfileId);
                expect(own).toHaveLength(2);
                expect((await eventService.getRegistrationsForEvent(event!.id)).map(row => row.id).sort())
                    .toEqual(before.map(row => row.id).sort());
                expect(await eventService.getEventRegistrationCount(event!.id)).toBe(before.length);
                if (uppercase) {
                    expect((await eventService.getEventParticipantRows(event!.id)).find(row => row.id === own[0].id)?.profile.id).toBe(profileId);
                }

                const poolId = await invoiceService.createPool(event!.id, 'Selected financial contact source', undefined, 'EQUAL', false, true, true);
                const invoice = await invoiceService.saveInvoice({pool: {id: poolId}, registration: {id: own[0].id},
                    amount: '12.00', description: 'Original participant cost', status: 'NEW'}, runner.manager);
                const share = await AppDataSource.getRepository(EventInvoiceShare).save({pool: {id: poolId},
                    registration: {id: own[0].id}, baseShareAmount: 12, shareAmount: 12});
                const recorded = await invoiceService.saveInvoice({pool: {id: poolId}, registration: null,
                    recordedByProfile: {id: storedProfileId}, recordedByName: 'Original recorder snapshot', amount: '4.00', status: 'APPROVED'}, runner.manager);
                const detached = await invoiceService.saveInvoice({pool: {id: poolId}, registration: null,
                    recordedByProfile: null, recordedByName: 'Retained detached recorder', amount: '2.00', status: 'APPROVED'}, runner.manager);
                expect(await AppDataSource.getRepository(EventInvoice).createQueryBuilder('storedInvoice')
                    .select('storedInvoice.recorded_by_profile_id', 'profileId').where({id: recorded.id}).getRawOne())
                    .toEqual({profileId: storedProfileId});
                const financialBefore = await snapshotMigrationDatabase(runner);
                expect((await invoiceService.getProfile(profileId, runner.manager))?.id).toBe(profileId);
                if (uppercase) {
                    expect((await invoiceService.getProfile(storedProfileId, runner.manager))?.id).toBe(profileId);
                    expect((await invoiceService.getInvoiceWithRegistration(poolId, invoice.id))?.registration?.profile.id).toBe(profileId);
                    expect((await invoiceService.getShareWithRegistration(poolId, share.id))?.registration.profile.id).toBe(profileId);
                    expect(await invoiceService.getInvoiceWithRegistration(poolId, recorded.id)).toMatchObject({registration: null,
                        recordedByProfileId: storedProfileId, recordedByProfile: {id: profileId}, recordedByName: 'Original recorder snapshot'});
                }

                // Nullable organizer attribution retains its stored display
                // snapshot without requiring a surviving Profile or registration.
                expect(await invoiceService.getInvoiceWithRegistration(poolId, detached.id)).toMatchObject({registration: null,
                    recordedByProfile: null, recordedByName: 'Retained detached recorder'});
                expect(await snapshotMigrationDatabase(runner)).toEqual(financialBefore);

                // Persistence retains its first-record update behavior, distinct
                // from getRegistrationFor's latest-history/dietary projection.
                const writtenId = await eventService.register(event!.id, '2027-06-01', '2027-06-02', profileId, ['VEGAN']);
                if (uppercase) {
                    expect(writtenId).toBe(own[0].id);
                    expect(await registrations.findOneByOrFail({id: writtenId})).toMatchObject({profileId: storedProfileId,
                        arrivalDate: '2027-06-01', departureDate: '2027-06-02'});
                    expect(await eventService.getRegistrationFor(profileId, event!.id)).toMatchObject({id: own[1].id,
                        dietaryChoices: [expect.objectContaining({choice: 'VEGAN', additionalInfo: 'Latest own record'})]});
                }
                await registrations.save({event: {id: event!.id}, profile: {id: profileId},
                    arrivalDate: '2027-06-02', departureDate: '2027-06-03'});
                await eventService.deleteRegistrationFor(event!.id, profileId);
                expect(await eventService.getRegistrationFor(profileId, event!.id)).toBeNull();
                expect(await registrations.find({where: {event: {id: event!.id}}, order: {id: 'ASC'}}))
                    .toEqual(before.filter(row => row.profileId !== storedProfileId));
            }
        } finally {
            if (group) await AppDataSource.getRepository(PermissionGroup).delete(group.id);
            if (policyId) await AppDataSource.getRepository(PermissionAudiencePolicy).delete(policyId);
            if (root) await AppDataSource.getRepository(PackingList).delete(root.id);
            if (event) await AppDataSource.getRepository(Event).delete(event.id);
        }
    }
    if (kind === 'registration') await assertGuestContactProjectionScopes(owner);
}

/** Convert valid source data, then preserve the absence/owner distinction under representable empty ASCII corruption. */
async function assertEmptyHistoricalProfileSource(kind: (typeof emptyProfileSourceKinds)[number]): Promise<void> {
    const retained = await persistIntegrationProfile();
    const owner = await persistIntegrationProfile();
    const event = await AppDataSource.getRepository(Event).save({id: randomUUID(), title: 'Empty physical Profile source',
        owner: {id: kind === 'owner' ? retained.id : owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
    const registration = kind === 'registration' ? await AppDataSource.getRepository(EventRegistration).save({event: {id: event.id},
        profile: {id: retained.id}, arrivalDate: '2027-06-01', departureDate: '2027-06-03'}) : undefined;
    await migratePermissionIdentityFixture(runner);

    // Explicit fixture corruption exercises real FK cascades on canonical storage.
    // Reload raw evidence so the representable empty value cannot become NULL.
    await AppDataSource.getRepository(Profile).update(retained.id, {id: ''});
    expect(await AppDataSource.getRepository(Profile).createQueryBuilder('storedProfile').select('storedProfile.id', 'profileId')
        .where('storedProfile.id = :empty', {empty: ''}).getRawOne()).toEqual({profileId: ''});
    if (registration) {
        expect(await AppDataSource.getRepository(EventRegistration).createQueryBuilder('storedRegistration')
            .select('storedRegistration.profile_id', 'profileId').where('storedRegistration.id = :id', {id: registration.id}).getRawOne())
            .toEqual({profileId: ''});
    } else {
        expect(await AppDataSource.getRepository(Event).createQueryBuilder('storedEvent').select('storedEvent.owner_id', 'profileId')
            .where('storedEvent.id = :id', {id: event.id}).getRawOne()).toEqual({profileId: ''});
    }
    expect(await getEventParticipationQuery('').andWhere('event.id = :id', {id: event.id}).getCount()).toBe(0);
    expect(await getEventRegistrationSourceQuery('', runner.manager).getExists()).toBe(false);
    expect(await getRegisteredEventsFor('')).toEqual([]);
    await expect(userService.isPermissionOverviewMember(runner.manager, '', {type: 'event', id: event.id})).rejects.toThrow(TypeError);
}

/**
 * Connect through the guarded fixture owner without building a schema before the cohort selects its physical
 * predecessor.
 */
async function connectHistoricalPermissionFixture(): Promise<void> {

    // Both modern encoding cohorts and minimal historical predecessors use the
    // same guarded connection, without constructing a schema before they select it.
    cleanCanonicalSchemaReady = false;
    await connectIntegrationDatabase();
    runner = AppDataSource.createQueryRunner();
    await runner.connect();
}

/** Acquire this file’s guarded historical fixture connection and explicit runner through tracked setup. */
beforeAll(async () => {
    await withIntegrationDatabaseFixture(connectHistoricalPermissionFixture)();
}, 300_000);

/** Drain pending work, release the held runner and close the database owner even after release failure. */
afterAll(async () => {
    await drainIntegrationDatabaseFixtures();
    try { if (runner && !runner.isReleased) await runner.release(); }
    finally { await closeIntegrationDatabase(); }
});

/**
 * Compare current domain/storage behavior on retained physical identity layouts without treating SQL collation
 * equality as logical authority.
 */
describe('canonical permission persistence with historical text identities', () => {

    // Historical cases own either a fresh canonical schema or a retained empty cohort baseline.
    // Reinstall predecessor storage before each case: successful migration permanently canonicalizes it.

    /**
     * Drain work, honor cancellation and reset cache/owned rows or canonical schema according to this cohort’s
     * actual fixture lifetime.
     */
    beforeEach(async ({signal}) => {
        await drainIntegrationDatabaseFixtures();

        // A timed-out hook can resume after a slow earlier case. Its public runner
        // signal must still permit setup before this continuation can start new DDL.
        signal.throwIfAborted();

        // Track the reset itself after draining: a hook deadline must not let its
        // still-running schema operation overlap the next case or connection teardown.
        closePermissionPolicyCache();
        if (sharedHistoricalFixtureActive) {
            cleanCanonicalSchemaReady = false;
            await withIntegrationDatabaseFixture(() => clearIntegrationDatabaseRows(runner))();
            if (prepareSharedHistoricalRows) await withIntegrationDatabaseFixture(prepareSharedHistoricalRows)();
        } else {
            await withIntegrationDatabaseFixture(prepareCanonicalIdentitySchema)();
        }
    }, 300_000);
    afterEach(drainIntegrationDatabaseFixtures);

    /**
     * Install each selected real Activity/Event/Profile encoding before inspecting raw-FK context and assignment
     * boundaries.
     */
    describe.each(activityIdentityStorage)('identity fixture: keeps actual $characterSet Activity context, slot and recommendation sources within raw FK scope', (encoding) => {
        prepareHistoricalIdentityFixture(() => prepareTextIdentity(['activity_plans', 'events', 'profiles'], 'varchar', encoding.collation, encoding.characterSet));

        /**
         * Retain UUID-case children, exclude malformed raw references and verify real context/role/assignment
         * commands preserve unrelated stored evidence.
         */
        it(`keeps actual ${encoding.characterSet} Activity context, slot and recommendation sources within raw FK scope`, withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const participant = await persistIntegrationProfile();
            const candidate = await persistIntegrationProfile();
            const retained = await persistIntegrationProfile();
            const unrelated = await persistIntegrationProfile();
            const candidateId = 'abcdef' + candidate.id.slice(6);
            await AppDataSource.getRepository(Profile).update(candidate.id, {id: candidateId});
            candidate.id = candidateId;
            const session = {profile: owner, auth: {user: owner.user!}} satisfies SessionLike;
            const createdEvent = await eventService.createEventTx(owner.id, {title: 'Exact Activity context Event', startDate: '2027-06-01', endDate: '2027-06-03'});
            const eventId = 'abcdef' + randomUUID().slice(6);
            await AppDataSource.getRepository(Event).update(createdEvent, {id: eventId});
            await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            const malformedRegistration = await AppDataSource.getRepository(EventRegistration).save({
                event: {id: 'á' + eventId.slice(1)}, profile: {id: candidate.id}, arrivalDate: '2027-06-01', departureDate: '2027-06-03',
            });
            const createdPlan = await activityService.createActivityPlanTx(owner.id, 'Exact Activity child source', '', '2027-06-01', '2027-06-03', [
                {title: 'First actual slot', day: '2027-06-01', pos: 0, startTime: '09:00', endTime: '10:00', maxAssignees: 2},
                {title: 'Second actual slot', day: '2027-06-02', pos: 0, startTime: '09:00', endTime: '10:00', maxAssignees: 2},
            ], eventId);
            const planId = 'abcdef' + randomUUID().slice(6);
            const plans = getRootRepository(AppDataSource.manager, 'activity');
            await plans.update(createdPlan, {id: planId});
            const slots = await activityService.getActivitySlotsFlat(planId);
            const slotRepo = AppDataSource.getRepository(ActivitySlot);
            await slotRepo.update(slots.map(slot => slot.id), {entity: {id: planId.toUpperCase()}});
            let badRoot = 'á' + planId.slice(1);
            const invalidSlots = await slotRepo.save([
                {id: randomUUID(), entity: {id: badRoot}, profile: {id: owner.id}, title: 'Wrong raw Root slot', day: '2027-06-01', pos: 99},
                {id: randomUUID(), entity: {id: badRoot}, profile: {id: owner.id}, title: 'Wrong raw Root range', day: '2027-06-10', pos: 99},
            ]);
            const siblingValues = {id: randomUUID(), title: 'Collation-only Event sibling', owner: {id: owner.id},
                startDate: '2027-06-01', endDate: '2027-06-03', event: {id: 'á' + eventId.slice(1)}};
            await plans.save(siblingValues);
            const badRole = await AppDataSource.getRepository(ActivityRole).save({entity: {id: badRoot}, title: 'Borrowed raw Root role', isDefault: false});
            const badText = await AppDataSource.getRepository(ActivityPlanTextField).save({id: randomUUID(), entity: {id: badRoot}, title: 'Wrong raw Root text', text: 'Retained'});
            const assignmentRepo = AppDataSource.getRepository(ActivityAssignment);
            const foreign = await assignmentRepo.save({entity: {id: badRoot}, item: {id: slots[0].id}, profile: {id: unrelated.id}});
            await assignmentRepo.save({entity: {id: planId.toUpperCase()}, item: {id: slots[1].id}, profile: {id: retained.id}});
            await expectPermissionIdentityMigrationRefusal(runner, 'UUID migration refused unrepresentable evidence');

            // Preserve the historical aliases above as refusal evidence. The runtime containment witness
            // uses actual different canonical parents, so no charset fallback is needed to exclude them.
            const otherEvent = await AppDataSource.getRepository(Event).save({id: randomUUID(), title: 'Other actual Activity Event',
                owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
            const otherPlanId = await activityService.createActivityPlanTx(owner.id, 'Other actual Activity root', '',
                '2027-06-01', '2027-06-03', [], otherEvent.id);
            await AppDataSource.getRepository(EventRegistration).update(malformedRegistration.id, {event: {id: otherEvent.id}});
            await AppDataSource.getRepository(ActivityPlan).update(siblingValues.id, {event: {id: otherEvent.id}});
            await slotRepo.update(invalidSlots.map(slot => slot.id), {entity: {id: otherPlanId}});
            await AppDataSource.getRepository(ActivityRole).update(badRole.id, {entity: {id: otherPlanId}});
            await AppDataSource.getRepository(ActivityPlanTextField).update(badText.id, {entity: {id: otherPlanId}});
            await assignmentRepo.update(foreign.id, {entity: {id: otherPlanId}});
            badRoot = otherPlanId;
            await migratePermissionIdentityFixture(runner);
            await assignActivityAssignmentRole(slots[0].id, participant.id);

            // Real calculation/context and aggregate readers must agree on the
            // valid case-different children, excluding physical CI aliases first.
            expect((await activityService.getActivitySlotsFlat(planId)).map(slot => [slot.id, slot.assignedCount]))
                .toEqual([[slots[0].id, 1], [slots[1].id, 1]]);
            expect(await activityService.countActivityPlanParticipants(planId, eventId)).toBe(2);
            expect(await activityService.countActivityPlanParticipants(planId, null)).toBe(2);
            expect(await activityService.getLinkedActivityPlans(eventId, planId)).toEqual([]);
            expect(await activityService.getAllRoles(planId)).toEqual([]);
            expect(await activityService.getActivityPlanTextFields(planId)).toEqual([]);
            expect(await activityService.hasActivitySlotsOutsideRange(runner.manager, planId, '2027-06-01', '2027-06-03')).toBe(false);
            const context = await buildPlanRecommendationContext(planId);
            expect(context.slots.map(slot => slot.id)).toEqual(slots.map(slot => slot.id));
            expect(Object.keys(context.existingAssignments).sort()).toEqual([participant.id, retained.id].map(id => `profile:${id}`).sort());
            expect(context.linkedPlans?.plans).toEqual([]);

            const before = await snapshotMigrationDatabase(runner);
            await expect(applyActivityRecommendationOperations(planId, [{itemId: slots[1].id, profileId: candidate.id, operation: 'ASSIGN'}]))
                .rejects.toMatchObject({cause: 'ACTIVITY_RECOMMENDATION_PARTICIPANT_REQUIRED'});
            await expect(assignActivityAssignmentRole(slots[0].id, participant.id, badRole.title))
                .rejects.toMatchObject({cause: 'ACTIVITY_ROLE_UNAVAILABLE'});
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);

            // A valid case-different registration admits the same actual command;
            // malformed assignments cannot consume its capacity or be removed by it.
            await AppDataSource.getRepository(EventRegistration).update(malformedRegistration.id, {event: {id: eventId}});
            await applyActivityRecommendationOperations(planId, [{itemId: slots[1].id, profileId: candidate.id, operation: 'ASSIGN'}]);
            await assignActivityAssignmentRole(slots[0].id, candidate.id);
            const plan = await activityService.getActivityPlanById(planId);
            await quickAddSlot(plan!, {date: '2027-06-01', title: 'Created from actual next position'}, session);
            expect((await activityService.getActivitySlotsFlat(planId)).find(slot => slot.title === 'Created from actual next position'))
                .toMatchObject({entityId: planId, pos: 1});
            await activityService.reorderActivitySlots(planId, invalidSlots.map(slot => ({slotId: slot.id, pos: 5})));
            expect(await slotRepo.findBy({id: invalidSlots[0].id})).toEqual([expect.objectContaining({pos: 99, entityId: badRoot})]);
            expect(await assignmentRepo.findOneByOrFail({id: foreign.id})).toMatchObject({entityId: badRoot});
            expect(await AppDataSource.getRepository(ActivityPlanTextField).findOneByOrFail({id: badText.id})).toMatchObject({text: 'Retained'});

            expect(await userService.getProfilesByIds(['á' + candidate.id.slice(1)])).toEqual([]);
            expect(await userService.getProfilesByIds([candidate.id.toUpperCase()])).toEqual([{id: candidate.id, name: candidate.name}]);
        }), 120_000);
    });

    /**
     * Share one CI Event encoding across independent projection, cascade, root-scope and participation scenarios.
     */
    describe.each(ciIdentityStorage)('historical $characterSet VARCHAR CI Event sources', encoding => {
        prepareSharedIdentityFixture(() => prepareTextIdentity('events', 'varchar', encoding.collation, encoding.characterSet));

        /** Keep existing nullable/missing-parent projection behavior separate from valid UUID-case resolution. */
        describe(`identity fixture: keeps UUID-case nullable and missing Event projections in live ${encoding.characterSet} domain reads`, () => {

            /**
             * Compare actual Activity/List parent projections and unchanged schema, preserving direct field
             * independence and distinguishing a missing joined row from a saved Event reference.
             */
            it(`keeps UUID-case nullable and missing Event projections in live ${encoding.characterSet} domain reads`, withIntegrationDatabaseFixture(async () => {
                const owner = await persistIntegrationProfile();
                const eventId = 'abcdef' + randomUUID().slice(6);
                const events = AppDataSource.getRepository(Event);
                await events.insert({id: eventId.toUpperCase(), title: 'Actual associated Event', owner: {id: owner.id},
                    startDate: '2027-06-01', endDate: '2027-06-03'});
                await migratePermissionIdentityFixture(runner);
                const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));

                // An explicit empty FK can be physically valid on an old text layout;
                // it must not be confused with the established NULL-parent fallback.
                await events.insert({id: '', title: 'Retained empty Event identity', owner: {id: owner.id},
                    startDate: '2027-06-01', endDate: '2027-06-03'});
                for (const type of ['activity', 'packing', 'drivers'] as const) {
                    const roots = getRootRepository(AppDataSource.manager, type);
                    const rootValues = {id: randomUUID(), title: 'Associated Event source reader', owner: {id: owner.id},
                        startDate: '2027-06-01', endDate: '2027-06-03'};
                    const root = await roots.save(rootValues);
                    const read = () => type === 'activity' ? activityService.getActivityPlanById(root.id, runner.manager)
                        : type === 'packing' ? packingService.getPackingSnapshotRoot(runner.manager, root.id)
                            : driverService.getDriversSnapshotRoot(runner.manager, root.id);
                    for (const stored of [eventId, null]) {
                        await roots.update(root.id, {event: stored === null ? null : {id: stored}} as ObjectLiteral);
                        const before = await snapshotMigrationDatabase(runner);
                        {
                            const row = await read();
                            expect(row?.eventId ?? null).toBe(stored);
                            expect(row?.event?.id ?? null).toBe(stored === null ? null : eventId);
                            if (type === 'activity') {
                                expect(await readPermissionActivityMetadata(root.id, admission)).toEqual({values: {
                                    title: rootValues.title, description: null, startDate: rootValues.startDate, endDate: rootValues.endDate,
                                }, editToken: expect.any(String)});
                            } else {
                                await expect(readPermissionListMetadata(type, root.id, admission)).resolves
                                    .toMatchObject({view: {currentEventId: stored}});
                            }
                        }
                        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
                    }

                    if (type === 'activity') {

                        // Settings owns inherited archival state while the metadata comparison remains limited to editable fields.
                        await events.update(eventId, {archivedAt: new Date('2020-01-01T00:00:00Z')});
                        await roots.update(root.id, {event: {id: eventId}} as ObjectLiteral);
                        expect((await readPermissionActivitySettings(root.id, admission)).archive.inherited).toBe(true);
                        const baseline = await readPermissionActivityMetadata(root.id, admission);
                        const title = 'Saved parent-aware metadata';
                        const saved = await savePermissionActivityMetadata(root.id, {title}, baseline.editToken, admission);
                        expect(saved).toEqual(await readPermissionActivityMetadata(root.id, admission));
                        expect(saved.values.title).toBe(title);
                        expect(await read()).toMatchObject({title, eventId, event: {id: eventId}});
                        expect((await readPermissionActivitySettings(root.id, admission)).archive.inherited).toBe(true);

                        await roots.update(root.id, {event: {id: ''}} as ObjectLiteral);

                        // Direct field changes prepare no parent-dependent DTO and keep
                        // their existing independent persistence/admission behavior.
                        await expect(activityController.updateDescription(root.id, {description: 'Direct independent field change'}, ''))
                            .resolves.toBe('Description updated');
                        expect(await roots.findOneByOrFail({id: root.id})).toMatchObject({description: 'Direct independent field change', eventId: ''});
                    }

                    // Retain the damaged physical reference and independently check the joined row.
                    const missingId = randomUUID();
                    await runner.query('SET FOREIGN_KEY_CHECKS = 0');
                    try {
                        await getRootRepository(runner.manager, type).update(root.id, {event: {id: missingId}} as ObjectLiteral);
                    } finally {
                        await runner.query('SET FOREIGN_KEY_CHECKS = 1');
                    }
                    const damaged = await snapshotMigrationDatabase(runner);
                    expect(await read()).toMatchObject({id: root.id, eventId: missingId, event: null});
                    if (type === 'activity') {
                        await expect(readPermissionActivityMetadata(root.id, admission)).rejects
                            .toMatchObject({name: 'APIError', status: 503, message: 'Permission source incomplete'});
                    } else {
                        await expect(readPermissionListMetadata(type, root.id, admission)).rejects
                            .toMatchObject({name: 'APIError', status: 503, message: 'Event source unavailable'});
                    }
                    expect(await snapshotMigrationDatabase(runner)).toEqual(damaged);
                }
            }), 90_000);
        });

        /** Distinguish a malformed logical Event FK from its genuine native cascade consequence. */
        describe(`identity fixture: preserves a child whose malformed ${encoding.characterSet} Event FK still physically cascades`, () => {
            const {characterSet} = encoding;

            /**
             * Observe/roll back the actual cascade, then require managed cleanup to refuse before deleting retained
             * malformed child evidence.
             */
            it(`preserves a child whose malformed ${characterSet} Event FK still physically cascades`, withIntegrationDatabaseFixture(async () => {
                const owner = await persistIntegrationProfile();
                const eventId = 'abcdef' + randomUUID().slice(6);
                const alias = 'á' + eventId.slice(1);
                await AppDataSource.getRepository(Event).insert({id: eventId, title: 'Physical cascade parent', owner: {id: owner.id},
                    startDate: '2027-06-01', endDate: '2027-06-03'});
                const list = await AppDataSource.getRepository(PackingList).save({id: randomUUID(), title: 'Malformed retained FK',
                    owner: {id: owner.id}, event: {id: alias}});
                expect(await AppDataSource.getRepository(PackingList).createQueryBuilder('root').select('root.event_id', 'eventId')
                    .where({id: list.id}).getRawOne()).toEqual({eventId: alias});
                await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('event'), resourceType: 'packing', resourceId: list.id, name: 'Retained child evidence'});
                await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: eventId, name: 'Retained Event evidence'});
                const before = await snapshotMigrationDatabase(runner);

                // Prove the real native FK consequence, then restore it before exercising
                // the feature guard. Logical mismatch alone does not mean the child moved.
                const rollback = new Error('Restore observed native cascade');
                await expect(AppDataSource.transaction(async manager => {
                    await deleteEvent(eventId, manager);
                    expect(await manager.getRepository(PackingList).findOneBy({id: list.id})).toBeNull();
                    throw rollback;
                })).rejects.toBe(rollback);
                expect(await snapshotMigrationDatabase(runner)).toEqual(before);
                await expectPermissionIdentityMigrationRefusal(runner, 'UUID migration refused unrepresentable evidence');
                let entered = false;
                await expect(deleteRootWithPermissionState({type: 'event', id: eventId}, async manager => {
                    entered = true;
                    await deleteEvent(eventId, manager);
                })).rejects.toMatchObject({name: 'RootIdentityScopeError'});
                expect(entered).toBe(false);
                expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            }), 30_000);
        });

        /**
         * Refuse a collation-expanded held root before normalized writes or destructive cleanup can acquire false
         * target authority.
         */
        describe(`identity fixture: refuses an accent-expanded ${encoding.characterSet} Root lock before permission persistence`, () => {
            const {characterSet} = encoding;

            /**
             * Compare refused write/deletion state, then let orphan maintenance preserve the bad alias while
             * removing an unrelated real orphan.
             */
            it(`refuses an accent-expanded ${characterSet} Root lock before permission persistence`, withIntegrationDatabaseFixture(async () => {
                const owner = await persistIntegrationProfile();
                const requestedId = `abcdef${randomUUID().slice(6)}`;
                const storedId = `á${requestedId.slice(1)}`;
                await AppDataSource.getRepository(Event).save({id: storedId, title: 'Physical CI alias', owner: {id: owner.id},
                    startDate: '2027-06-01', endDate: '2027-06-03'});
                await expectPermissionIdentityMigrationRefusal(runner, 'UUID migration refused unrepresentable evidence');
                let entered = false;
                await expect(AppDataSource.transaction(async manager => {
                    await storageService.requirePermissionResource(manager, {resourceType: 'event', resourceId: requestedId});
                    entered = true;
                    await manager.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: requestedId, name: 'Must remain absent'});
                })).rejects.toMatchObject({name: 'PermissionStorageScopeError'});
                expect(entered).toBe(false);
                expect(await AppDataSource.getRepository(PermissionGroup).count()).toBe(0);
                await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: requestedId, name: 'Wrong-root state must survive'});
                const beforeDeletion = await snapshotMigrationDatabase(runner);
                let deleted = false;
                await expect(deleteRootWithPermissionState({type: 'event', id: requestedId}, async manager => {
                    deleted = true;
                    await deleteEvent(requestedId, manager);
                })).rejects.toMatchObject({name: 'RootIdentityScopeError'});
                expect(deleted).toBe(false);
                expect(await snapshotMigrationDatabase(runner)).toEqual(beforeDeletion);
                const shadow = await AppDataSource.getRepository(PermissionGroup).findOneByOrFail({resourceType: 'event', resourceId: requestedId});
                const orphan = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: randomUUID(), name: 'Unrelated real orphan'});

                // This reference must be preserved after its own transaction rolls back;
                // it cannot halt the worker before the unrelated orphan is inspected.
                expect(await cleanupOrphanPermissionState(1)).toEqual({removedResources: 1, preservedReferences: 1});
                expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: shadow.id})).not.toBeNull();
                expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: orphan.id})).toBeNull();
                expect(await AppDataSource.getRepository(Event).findOneBy({id: storedId})).not.toBeNull();
            }), 30_000);
        });

        // This additional original scenario used UTF-8 only; do not create a new UCS-2 cross-product.
        if (encoding.characterSet === 'utf8mb4') {

            /**
             * Compare one real registration across standalone Event and associated-child evaluation source paths.
             */
            describe('identity fixture: keeps UUID Event participation coherent across standalone and associated sources and refuses malformed references', () => {

                /** Exercise each historical starting state with its own conversion and runtime checks. */
                it.each(['mixed-case source', 'repaired source after refusal'] as const)(
                    'keeps standalone and linked UUID Event participation coherent after converting a %s',
                    withIntegrationDatabaseFixture(async startingState => {
                    const owner = await persistIntegrationProfile();
                    const viewer = await persistIntegrationProfile();
                    const canonicalId = `abcdef${randomUUID().slice(6)}`;
                    let physicalId = startingState === 'mixed-case source' ? `A${canonicalId.slice(1)}` : canonicalId;
                    const resource = {resourceType: 'event', resourceId: canonicalId} as const;
                    const recipient = {accountKind: 'fullAccount', profileId: viewer.id} as const;
                    const read = {capability: 'resource.read', responsibility: 'use'} as const;
                    const events = AppDataSource.getRepository(Event);
                    const registrations = AppDataSource.getRepository(EventRegistration);
                    const policies = AppDataSource.getRepository(PermissionAudiencePolicy);
                    const children = AppDataSource.getRepository(PackingList);
                    await events.save({id: physicalId, title: 'One logical Event across source owners', owner: {id: owner.id},
                        startDate: '2027-06-01', endDate: '2027-06-03'});
                    const child = await children.save({id: randomUUID(), title: 'Actual uppercase Event FK',
                        owner: {id: owner.id}, event: {id: physicalId}});
                    const childResource = {resourceType: 'packing', resourceId: child.id} as const;
                    const eventPolicy = await policies.save({...resource, audience: 'participant', policyData: inlinePolicyData('event', [{...read, value: 'allow'}])});
                    const childPolicy = await policies.save({...childResource, audience: 'participant', policyData: inlinePolicyData('packing', [{...read, value: 'allow'}])});
                    const genuine = await registrations.save({event: {id: physicalId}, profile: {id: viewer.id},
                        arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
                    let malformedId: number | undefined;
                    const eventRequest = {resource, recipient, context: 'ordinary', pairs: [read]} as const;
                    const childRequest = {...eventRequest, resource: childResource};
                    try {
                        if (startingState === 'repaired source after refusal') {

                            // The cohort has installed the real historical CI storage for this case.
                            // Confirm retained malformed evidence causes refusal before moving it to a valid foreign Event.
                            const malformed = await registrations.save({event: {id: `Á${physicalId.slice(1)}`}, profile: {id: viewer.id},
                                arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
                            malformedId = malformed.id;
                            expect(await registrations.createQueryBuilder('registered').select('registered.event_id', 'eventId')
                                .where('registered.id = :id', {id: malformed.id}).getRawOne()).toEqual({eventId: `Á${physicalId.slice(1)}`});
                            await expectPermissionIdentityMigrationRefusal(runner, 'UUID migration refused unrepresentable evidence');
                            const foreignEvent = await events.save({id: randomUUID(), title: 'Separate registration source', owner: {id: owner.id},
                                startDate: '2027-06-01', endDate: '2027-06-03'});
                            await registrations.update(malformed.id, {event: {id: foreignEvent.id}});
                        }
                        await migratePermissionIdentityFixture(runner);
                        physicalId = canonicalId;

                        // The genuine registration still selects both resources through direct, batch and relational reads.
                        for (const request of [eventRequest, childRequest]) {
                            expect.soft(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
                        }
                        const ordered = [eventRequest, childRequest];
                        for (const requests of startingState === 'mixed-case source' ? [ordered, [childRequest, eventRequest]] : [ordered]) {
                            expect.soft(await evaluatePermissionBatch({recipient, requests}))
                                .toMatchObject({status: 'complete', entries: [{results: [{effectiveValue: 'allow'}]}, {results: [{effectiveValue: 'allow'}]}]});
                        }
                        for (const [resourceType, selectedId] of [['event', physicalId], ['packing', child.id]] as const) {
                            expect.soft(await withPermissionQuery({resourceType, recipient, context: 'ordinary', requiredPairs: [read]},
                                scope => scope.where(`${scope.alias}.id = :selectedId`, {selectedId}), query => query.getCount()))
                                .toEqual({status: 'complete', value: 1});
                        }
                    } finally {
                        await registrations.delete([genuine.id, ...(malformedId === undefined ? [] : [malformedId])]);
                        await policies.delete([eventPolicy.id, childPolicy.id]);
                        await children.delete(child.id);
                        await events.delete(physicalId);
                    }
                }), 30_000);
            });
        }
    });

    /**
     * Share binary Event storage while retaining physical spelling, ambiguity, current primitives and real feature
     * deletion behavior.
     */
    describe.each(binaryProfileStorage)('historical $characterSet VARCHAR binary Event sources', encoding => {
        prepareSharedIdentityFixture(() => prepareTextIdentity('events', encoding.storage, encoding.collation, encoding.characterSet));

        /** Keep live mixed-case roots distinct from a canonical-key miss during orphan maintenance. */
        describe(`identity fixture: preserves live mixed-case ${encoding.characterSet} ${encoding.storage} Event roots during the real orphan sweep`, () => {
            const {storage, characterSet} = encoding;

            /**
             * Preserve the live physical root on sweep, use current prepared storage facts and exercise actual
             * child/parent managed cleanup.
             */
            it(`preserves live mixed-case ${characterSet} ${storage} Event roots during the real orphan sweep`, withIntegrationDatabaseFixture(async () => {
                const owner = await persistIntegrationProfile();
                const viewer = await persistIntegrationProfile();
                const canonicalId = `abcdef${randomUUID().slice(6)}`;
                let storedId = `${canonicalId.slice(0, 3).toUpperCase()}${canonicalId.slice(3)}`;
                await AppDataSource.getRepository(Event).save({id: storedId, title: 'Retained binary Event root', owner: {id: owner.id},
                    startDate: '2027-06-01', endDate: '2027-06-03'});
                const reference = {resourceType: 'event' as const, resourceId: canonicalId};
                const group = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('event'), ...reference, name: 'Live retained metadata'});
                const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({policyData: inlinePolicyData('event'), ...reference, audience: 'participant'});
                await setPolicyCells('audience', policy.id, [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]);
                await AppDataSource.getRepository(EventRegistration).save({event: {id: storedId}, profile: {id: viewer.id},
                    arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
                await migratePermissionIdentityFixture(runner);
                storedId = canonicalId;
                const before = await snapshotMigrationDatabase(runner);

                // Only a plain identity existence read may preserve this alternate physical
                // spelling; the worker must never mistake its canonical PK miss for deletion.
                expect(await cleanupOrphanPermissionState(1)).toEqual({removedResources: 0, preservedReferences: 0});
                expect(await snapshotMigrationDatabase(runner)).toEqual(before);
                expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: group.id})).not.toBeNull();

                // Canonical requests still resolve the real source and registration. None
                // of these pure source facts confers a write lock on the physical root.
                const recipient = {accountKind: 'fullAccount' as const, profileId: viewer.id};
                const read = {capability: 'resource.read', responsibility: 'use'} as const;
                const request = {resource: reference, recipient, context: 'ordinary', pairs: [read]} as const;
                expect(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
                expect(await evaluatePermissionBatch({recipient, requests: [request]}))
                    .toMatchObject({status: 'complete', entries: [{results: [{effectiveValue: 'allow'}]}]});
                expect(await withPermissionQuery({resourceType: 'event', recipient, context: 'ordinary', requiredPairs: [read]},
                    scope => scope.where(`${scope.alias}.id = :id`, {id: storedId}), query => query.getCount()))
                    .toEqual({status: 'complete', value: 1});

                await admin.withLockedPermissionWrite(reference, [owner.id], async (manager, context) => {
                    expect(context.root?.id).toBe(storedId);
                    await policies.writePermissionDecisions(manager, reference, {kind: 'personal', profileId: owner.id}, [{...read, value: 'allow'}]);
                    const current = await admin.readCurrentPermissionAccess(manager, reference, PERMISSION_WORD_COUNT * 4);
                    expect(current.resource).toEqual(reference);
                    expect(context.root?.ownerId).toBe(owner.id);
                    expect(current.personal.find(policy => policy.target.kind === 'personal' && policy.target.profileId === owner.id)?.decisions)
                        .toEqual([{...read, value: 'allow'}]);
                });

                // The restored native business journey receives the Event's exact
                // stored key; standalone child deletion still owns its managed permission cleanup.
                const childId = await packingService.createPackingListTx(owner.id, 'Retained Event child', '', [], storedId);
                const childState = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('packing'),
                    resourceType: 'packing', resourceId: childId, name: 'Removed with current child'});
                const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
                expect((await readPermissionEventThingsToDo(storedId, admission)).items.map(item => item.id)).toContain(childId);
                await eventController.deletePreparedEventChild(storedId, 'packing', childId, admission);
                expect(await AppDataSource.getRepository(PackingList).findOneBy({id: childId})).toBeNull();
                expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: childState.id})).toBeNull();

                // A different surviving child proves the Event's real cascading command
                // removes both parent and child permission state after current-root admission.
                const remainingChildId = await packingService.createPackingListTx(owner.id, 'Cascaded Event child', '', [], storedId);
                const remainingChildState = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('packing'),
                    resourceType: 'packing', resourceId: remainingChildId, name: 'Removed with cascading child'});
                await eventController.removePreparedEvent(storedId, admission);
                expect(await AppDataSource.getRepository(Event).findOneBy({id: storedId})).toBeNull();
                expect(await AppDataSource.getRepository(PackingList).findOneBy({id: remainingChildId})).toBeNull();
                expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: group.id})).toBeNull();
                expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: remainingChildState.id})).toBeNull();
            }), 30_000);
        });

        /** Confine ambiguous Event identity refusal to resources whose selected source actually depends on it. */
        describe(`identity fixture: refuses historical ${encoding.characterSet} Event collisions before canonical selected-source reads`, () => {
            const {characterSet} = encoding;

            /**
             * Refuse direct/batch/query/deletion work for ambiguous Event/child sources while an unrelated selected
             * Event remains healthy.
             */
            it(`refuses historical ${characterSet} Event collisions before canonical selected-source reads`, withIntegrationDatabaseFixture(async () => {
                const owner = await persistIntegrationProfile();
                const events = AppDataSource.getRepository(Event);
                const id = `abcdef${randomUUID().slice(6)}`;
                for (const storedId of [id, id.toUpperCase()]) await events.save({id: storedId, title: 'Competing physical source', owner: {id: owner.id},
                    startDate: '2027-06-01', endDate: '2027-06-03'});
                const healthy = await events.save({id: randomUUID(), title: 'Unrelated healthy source', owner: {id: owner.id},
                    startDate: '2027-06-01', endDate: '2027-06-03'});
                const child = await AppDataSource.getRepository(PackingList).save({id: randomUUID(), title: 'Ambiguous associated Event', owner: {id: owner.id}, event: {id}});
                await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: id, name: 'Ambiguous root state must survive'});
                const recipient = {accountKind: 'fullAccount' as const, profileId: owner.id};
                const read = {capability: 'resource.read', responsibility: 'use'} as const;
                await expectPermissionIdentityMigrationRefusal(runner, 'UUID migration refused colliding key events.PRIMARY');

                // This fixture owns the competing row; removing it explicitly creates a different, admissible
                // predecessor. Canonical runtime reads are exercised only after actual conversion succeeds.
                await events.delete(id.toUpperCase());
                await migratePermissionIdentityFixture(runner);
                for (const reference of [{resourceType: 'event', resourceId: id}, {resourceType: 'packing', resourceId: child.id}] as const) {
                    const request = {resource: reference, recipient, context: 'ordinary', pairs: [read]} as const;
                    expect(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
                    expect(await evaluatePermissionBatch({recipient, requests: [request]})).toMatchObject({status: 'complete'});
                    expect(await withPermissionQuery({resourceType: reference.resourceType, recipient, context: 'ordinary', requiredPairs: [read]},
                        scope => scope.where(`${scope.alias}.id = :id`, {id: reference.resourceId}), query => query.getCount()))
                        .toEqual({status: 'complete', value: 1});
                }

                // The converted unrelated selected root retains its independent actual owner/source facts.
                expect(await evaluatePermissions({resource: {resourceType: 'event', resourceId: healthy.id}, recipient, context: 'ordinary', pairs: [read]}))
                    .toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
                expect(await withPermissionQuery({resourceType: 'event', recipient, context: 'ordinary', requiredPairs: [read]},
                    scope => scope.where(`${scope.alias}.id = :id`, {id: healthy.id}), query => query.getCount())).toEqual({status: 'complete', value: 1});
            }), 30_000);
        });

        /** Seed an uppercase Event and its real registration before the caller canonicalizes the fixture. */
        async function prepareEventRegistrationScope() {
            const owner = await persistIntegrationProfile();
            const peerOwner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();
            const childOwner = await persistIntegrationProfile();
            const events = AppDataSource.getRepository(Event);
            const registrations = AppDataSource.getRepository(EventRegistration);
            const eventId = 'abcdef00-0000-4000-8000-000000000071';
            const upperId = eventId.toUpperCase();
            const upper = await events.save({id: upperId, owner: {id: owner.id}, title: 'Exact uppercase Event source',
                startDate: '2027-06-01', endDate: '2027-06-03'});
            const registration = await registrations.save({event: {id: upperId}, profile: {id: viewer.id},
                arrivalDate: '2027-06-01', departureDate: '2027-06-03'});

            /** Check current registration scope and deadline-link isolation after conversion. */
            return async function verifyEventRegistrationScope(): Promise<void> {
                upper.id = eventId;
                expect(await eventService.getRegistrationFor(viewer.id, eventId)).toMatchObject({id: registration.id});

                const lower = await events.save({id: randomUUID(), owner: {id: peerOwner.id}, title: 'Separate actual Event',
                    startDate: '2027-06-01', endDate: '2027-06-03'});
                await registrations.update(registration.id, {event: {id: lower.id}});
                expect(await registrations.createQueryBuilder('registration').select('registration.event_id', 'eventId')
                    .where({id: registration.id}).getRawOne()).toEqual({eventId: lower.id});
                expect(await eventService.getRegistrationFor(viewer.id, upper.id)).toBeNull();
                expect((await eventService.getRegistrationsForEvent(upper.id)).map(row => row.id)).toEqual([]);
                expect(await getEventParticipationQuery(viewer.id).andWhere({id: upper.id}).getCount()).toBe(0);

                // Current deletion/locking operations retain the actual Event-FK scope;
                // a different canonical Event cannot select this record.
                const retainedRegistration = await registrations.findOneByOrFail({id: registration.id});
                expect(await eventService.deleteRegistration(upper.id, registration.id)).toBe(false);
                await eventService.deleteRegistrationFor(upper.id, viewer.id);
                expect(await registrations.findOneByOrFail({id: registration.id})).toEqual(retainedRegistration);
                const bypassLinks = AppDataSource.getRepository(EventRegBypassLink);
                const bypass = await bypassLinks.save({id: generateUniqueId(), event: {id: lower.id}, createdBy: peerOwner.user!.id, token: 'a'.repeat(64), maxUses: 2});
                const retainedBypass = await bypassLinks.findOneByOrFail({id: bypass.id});
                expect(await eventService.getDeadlineBypassToken(upperId, bypass.token)).toBeNull();
                expect((await eventService.getDeadlineBypassToken(lower.id, bypass.token))?.id).toBe(bypass.id);
                expect(await eventService.listDeadlineBypassLinks(upperId)).toEqual([]);
                await AppDataSource.transaction('READ COMMITTED', async manager => {
                    expect(await eventService.lockDeadlineBypassLink(manager, upperId, bypass.id)).toBeNull();
                });
                await eventService.revokeDeadlineBypassLink(upperId, bypass.id);
                expect(await bypassLinks.findOneByOrFail({id: bypass.id})).toEqual(retainedBypass);

                // A third distinct canonical Event cannot borrow either selected Event's membership.
                const mixedId = randomUUID();
                await events.save({id: mixedId, owner: {id: childOwner.id}, title: 'Mixed physical Event companion',
                    startDate: '2027-06-01', endDate: '2027-06-03'});
                expect(await eventService.getRegistrationFor(viewer.id, mixedId)).toBeNull();

                // Moving the registration back preserves its scope; an equivalent caller alias reaches that same Event.
                await registrations.update(registration.id, {event: {id: upper.id}});
                await eventService.deleteRegistrationFor(lower.id, viewer.id);
                expect((await registrations.findOneByOrFail({id: registration.id})).eventId).toBe(upper.id);
                await eventService.deleteRegistrationFor(upperId, viewer.id);
                expect(await registrations.findOneBy({id: registration.id})).toBeNull();
            };
        }

        // Keep the original UTF-8-only Save, chunk and private race cases on their exact prior encoding.
        if (encoding.characterSet === 'utf8mb4') {

            /**
             * Resolve actual retained Event keys before normalized reference coordination and real reassociation.
             */
            describe('identity fixture: uses prepared physical event keys for normalized Save, current facts and real Event relinking', () => {

                /**
                 * Use held physical parent keys for sparse writes/current reads, then prepare a real relink result
                 * and clear accepted selection on commit.
                 */
                it('uses prepared physical event keys for normalized Save, current facts and real Event relinking', withIntegrationDatabaseFixture(async () => {
                    const owner = await persistIntegrationProfile();
                    const events = AppDataSource.getRepository(Event);
                    const firstId = 'abcdef' + randomUUID().slice(6);
                    const secondId = 'abcdef' + randomUUID().slice(6);
                    const first = await events.save({id: firstId.toUpperCase(),
                        title: 'Actual first parent', owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
                    const second = await events.save({id: secondId.toUpperCase(),
                        title: 'Actual next parent', owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
                    const id = 'abcdef' + randomUUID().slice(6);
                    const list = await AppDataSource.getRepository(PackingList).save({id: id,
                        title: 'Actual child source', owner: {id: owner.id}, event: {id: first.id}});
                    const reference = {resourceType: 'packing' as const, resourceId: id};
                    const read = {capability: 'resource.read', responsibility: 'use'} as const;
                    await migratePermissionIdentityFixture(runner);
                    first.id = firstId;
                    second.id = secondId;

                    // The public normalized entry owns reference coordination and parent-before-
                    // root locking. Logical inputs never replace the actual current PK facts.
                    await admin.withLockedPermissionWrite(reference, [owner.id], async (manager, context) => {
                        expect(context.root?.id).toBe(list.id);
                        expect(context.parents.get(firstId)?.id).toBe(first.id);
                        expect(context.parents.get(secondId)?.id).toBe(second.id);
                        await policies.writePermissionDecisions(manager, reference, {kind: 'personal', profileId: owner.id}, [{...read, value: 'allow'}]);
                        await storageService.replacePermissionAcceptedPairs(manager, reference, [read]);
                        expect(context.root).toMatchObject({ownerId: owner.id, eventId: first.id});
                        expect(await admin.readCurrentPermissionAccess(manager, reference, PERMISSION_WORD_COUNT * 4))
                            .toMatchObject({resource: reference, acceptedPairs: [read]});
                    }, {additionalEventIds: [secondId]});

                    const supplied = AppDataSource.createQueryRunner();
                    try {
                        await supplied.connect();
                        await supplied.startTransaction('REPEATABLE READ');

                        // A current primitive consumes its already prepared physical source
                        // key even when this same manager has an older ordinary RR snapshot.
                        await supplied.manager.getRepository(Profile).findOneByOrFail({id: owner.id});
                        await admin.withLockedPermissionWrite(reference, [owner.id], manager => policies.writePermissionDecisions(manager, reference,
                            {kind: 'personal', profileId: owner.id}, [{...read, value: 'deny'}]));
                        const current = await admin.readCurrentPermissionAccess(supplied.manager, {...reference, resourceId: list.id}, PERMISSION_WORD_COUNT * 4);
                        expect(current.resource).toEqual(reference);
                        expect(current.personal.find(policy => policy.target.kind === 'personal' && policy.target.profileId === owner.id)?.decisions)
                            .toEqual([{...read, value: 'deny'}]);
                        await supplied.commitTransaction();
                    } finally {
                        try {
                            if (supplied.isTransactionActive) await supplied.rollbackTransaction();
                        } finally {
                            await supplied.release();
                        }
                    }

                    const loaded = await packingService.getPackingListById(list.id);
                    expect(loaded?.id).toBe(list.id);
                    const actor = {profile: owner, auth: {user: owner.user!}};
                    const {editToken} = await readPermissionAssociation(reference, actor);
                    const changed = await changePermissionAssociation(reference, {eventId: second.id, expectedEventId: first.id, editToken}, actor);
                    expect(changed).toEqual({changed: true, eventId: second.id});
                    expect((await packingService.getPackingListById(list.id))?.eventId).toBe(second.id);
                    expect(await admin.readPermissionAccess([reference], PERMISSION_WORD_COUNT * 4))
                        .toMatchObject([{resource: reference, acceptedPairs: []}]);
                }), 30_000);
            });

            /** Seed a distinct Event selection before the caller canonicalizes the fixture. */
            async function prepareEventRegistrationChunks() {
                const owner = await persistIntegrationProfile();
                const recipient = {accountKind: 'fullAccount', profileId: owner.id} as const;
                const canonicalId = `abcdef${randomUUID().slice(6)}`;
                const physicalId = canonicalId.toUpperCase();
                const registeredId = randomUUID();
                const events = AppDataSource.getRepository(Event);
                const selected = [physicalId, randomUUID(), randomUUID(), registeredId];
                await events.insert(selected.map(id => ({id, title: 'Complete selected Event identity scope', owner: {id: owner.id},
                    startDate: '2027-06-01', endDate: '2027-06-03'})));
                const registrations = AppDataSource.getRepository(EventRegistration);
                const registration = await registrations.save({event: {id: registeredId}, profile: {id: owner.id},
                    arrivalDate: '2027-06-01', departureDate: '2027-06-03'});

                /** Vary request order, count real source queries and check each selected Event's own registration. */
                return async function verifyEventRegistrationChunks(): Promise<void> {
                    selected[0] = canonicalId;
                    const read = {capability: 'resource.read', responsibility: 'use'} as const;
                    const request = (id: string) => ({resource: {resourceType: 'event' as const, resourceId: id}, recipient,
                        context: 'ordinary' as const, pairs: [read]});
                    const sql = (ids: readonly string[]) => withPermissionQuery({resourceType: 'event', recipient,
                        context: 'ordinary', requiredPairs: [read]}, scope => scope.where(`${scope.alias}.id IN (:...selectedIds)`,
                        {selectedIds: ids}),
                        query => query.getCount());
                    const originalSourceBatchSize = settings.value.permissionSourceBatchSize;
                    settings.value.permissionSourceBatchSize = 2;
                    let sourceChunks = 0;

                    // Observe actual ORM-issued source SELECTs while forwarding every
                    // statement unchanged. A smaller fixture must still cross real chunks.
                    const sourceQueries = observeQuery(query => {
                        if (query.includes('compiledRequestedRoots')) sourceChunks++;
                        return false;
                    });
                    try {

                        // Neither input order nor the two-ID transport boundary can attribute one Event's
                        // registration to another selected Event or omit the last chunk's genuine source.
                        for (const ids of [[canonicalId, registeredId], [registeredId, canonicalId],
                        [canonicalId, ...selected.slice(1, -1), registeredId], [registeredId, ...selected.slice(1, -1), canonicalId]]) {
                            const resources = ids.map(id => ({resourceType: 'event' as const, resourceId: id}));
                            const previousChunks = sourceChunks;
                            const loaded = await AppDataSource.transaction('REPEATABLE READ', manager =>
                                loadFullPermissionSourcesForTest(resources, recipient, manager));
                            expect(sourceChunks - previousChunks).toBe(Math.ceil(ids.length / 2));
                            expect(loaded).toHaveLength(ids.length);
                            for (const [index, load] of loaded.entries()) {
                                expect(load.status).toBe('complete');
                                if (load.status !== 'complete') throw new Error('Expected complete selected Event sources');
                                expect(load.facts.participant).toBe(ids[index] === registeredId);
                            }
                            expect.soft(await evaluatePermissionBatch({recipient, requests: ids.map(request)}))
                                .toMatchObject({status: 'complete', entries: expect.any(Array)});
                            expect.soft(await sql(ids)).toEqual({status: 'complete', value: ids.length});
                        }

                        // An unrelated valid registration is outside this source scope and grants no participation.
                        const [single] = await AppDataSource.transaction('REPEATABLE READ', manager =>
                            loadFullPermissionSourcesForTest([{resourceType: 'event', resourceId: canonicalId}], recipient, manager));
                        expect(single).toMatchObject({status: 'complete', facts: {participant: false}});
                        expect(await evaluatePermissions(request(canonicalId))).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
                        expect(await sql([canonicalId])).toEqual({status: 'complete', value: 1});
                    } finally {
                        sourceQueries.stop();
                        settings.value.permissionSourceBatchSize = originalSourceBatchSize;
                        await registrations.delete(registration.id);
                        await events.delete(selected);
                    }
                };
            }

            /** Seed both independent Event cohorts before one guarded conversion and settle both assertions. */
            it('preserves Event registration and deadline scope and chunk attribution after one UTF-8 binary migration', withIntegrationDatabaseFixture(async () => {
                const verifyScope = await prepareEventRegistrationScope();
                const verifyChunks = await prepareEventRegistrationChunks();
                await migratePermissionIdentityFixture(runner);

                // Run sequentially because chunk attribution temporarily owns the source batch size and query observer.
                const failures: unknown[] = [];
                for (const [label, verify] of [['Registration and deadline scope', verifyScope], ['Chunk attribution', verifyChunks]] as const) {
                    try {
                        await verify();
                    } catch (error) {
                        failures.push(new Error(label, {cause: error}));
                    }
                }
                if (failures.length) throw new AggregateError(failures, 'UTF-8 Event migration witnesses failed');
            }), 60_000);

            /** Exercise current-root deletion consequences after discovery on retained binary Event storage. */
            describe('historical binary Event deletion workflows', () => {

                /**
                 * Preserve a newly created root after an earlier managed-delete path has already observed absence.
                 */
                describe('identity fixture: keeps a canonical birth intact when managed deletion already observed an absent Event', () => {

                    /**
                     * Pause the real absence continuation, create canonical replacement state and verify the stale
                     * removal callback never enters.
                     */
                    it('keeps a canonical birth intact when managed deletion already observed an absent Event', withIntegrationDatabaseFixture(async () => {
                        const owner = await persistIntegrationProfile();
                        const id = 'abcdef00-0000-4000-8000-000000000054';
                        const storedId = id;
                        await AppDataSource.getRepository(Event).insert({id: storedId, title: 'Captured before deletion', owner: {id: owner.id},
                            startDate: '2027-06-01', endDate: '2027-06-03'});
                        await migratePermissionIdentityFixture(runner);
                        const captured = await eventService.getEventById(storedId);
                        expect(captured?.id).toBe(storedId);
                        await eventService.deleteEvent(storedId);
                        // Pause after the actual current absence read, independently of retired discovery fallbacks.
                        const held = pauseAfterQuery((query, parameters) => query.includes('FROM `events`')
                            && query.includes('FOR UPDATE') && parameters?.includes(id) === true);
                        let entered = false;
                        const deletion = deleteRootWithPermissionState({type: 'event', id: captured!.id}, manager => {
                            entered = true;
                            return eventService.deleteEvent(captured!.id, manager);
                        });
                        try {
                            await requireQueryAttempt(held.reached, deletion);
                            const random = vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValueOnce(id);
                            try {
                                expect(await eventService.createEventTx(owner.id, {title: 'Created after absence', startDate: '2027-07-01', endDate: '2027-07-03'})).toBe(id);
                            } finally {
                                random.mockRestore();
                            }
                            await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: id, name: 'Fresh Root state'});
                            const before = await snapshotMigrationDatabase(runner);
                            held.release();
                            await deletion;
                            expect(entered).toBe(false);
                            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
                        } finally {
                            held.release();
                            await Promise.allSettled([deletion]);
                            held.stop();
                        }
                    }), 90_000);
                });

                /**
                 * Require post-removal verification when a supplied adapter still deletes only its obsolete physical
                 * key.
                 */
                describe('identity fixture: rolls back cleanup when an admitted deletion uses a different canonical Event key', () => {

                    /**
                     * Create a current canonical replacement and verify false-success deletion rolls back every
                     * tentative permission clear.
                     */
                    it('rolls back cleanup when an admitted deletion uses a different canonical Event key', withIntegrationDatabaseFixture(async () => {
                        const owner = await persistIntegrationProfile();
                        const nextOwner = await persistIntegrationProfile();
                        const id = 'abcdef00-0000-4000-8000-000000000055';
                        const storedId = id;
                        await AppDataSource.getRepository(Event).insert({id: storedId, title: 'Previously loaded Event', owner: {id: owner.id},
                            startDate: '2027-06-01', endDate: '2027-06-03'});
                        await migratePermissionIdentityFixture(runner);
                        const captured = await eventService.getEventById(storedId);
                        expect(captured?.id).toBe(storedId);
                        await eventService.deleteEvent(storedId);
                        const random = vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValueOnce(id);
                        try {
                            expect(await eventService.createEventTx(nextOwner.id, {title: 'Current canonical Event',
                                startDate: '2027-07-01', endDate: '2027-07-03'})).toBe(id);
                        } finally {
                            random.mockRestore();
                        }
                        const state = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: id,
                            name: 'Current Root metadata must survive'});
                        const before = await snapshotMigrationDatabase(runner);
                        const obsoleteKey = randomUUID();
                        let entered = false;

                        // Existing one-argument callbacks remain supported. An adapter which
                        // ignores the newly supplied current Root cannot report false success.
                        await expect(deleteRootWithPermissionState({type: 'event', id: captured!.id}, async manager => {
                            entered = true;
                            await eventService.deleteEvent(obsoleteKey, manager);
                        })).rejects.toMatchObject({name: 'RootIdentityScopeError'});
                        expect(entered).toBe(true);
                        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
                        expect(await AppDataSource.getRepository(Event).findOneByOrFail({id})).toMatchObject({ownerId: nextOwner.id});
                        expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: state.id})).not.toBeNull();
                    }), 30_000);
                });

                /**
                 * Repeat actual owner admission against the held replacement instead of trusting an earlier loaded
                 * Event row.
                 */
                describe('identity fixture: refuses an Event replacement owned by someone else after the adapter loaded its earlier owner', () => {

                    /**
                     * Replace the Event after adapter discovery and refuse the old owner without changing
                     * replacement domain/permission evidence.
                     */
                    it('refuses an Event replacement owned by someone else after the adapter loaded its earlier owner', withIntegrationDatabaseFixture(async () => {
                        const owner = await persistIntegrationProfile();
                        const nextOwner = await persistIntegrationProfile();
                        const id = 'abcdef00-0000-4000-8000-000000000056';
                        await AppDataSource.getRepository(Event).insert({id, title: 'Previously owned Event', owner: {id: owner.id},
                            startDate: '2027-06-01', endDate: '2027-06-03'});
                        await migratePermissionIdentityFixture(runner);
                        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
                        const held = pauseInitialEventDeletionRead(id);
                        const deletion = eventController.removePreparedEvent(id, admission);
                        const refused = expect(deletion).rejects.toMatchObject({code: 'FORBIDDEN', status: 403});
                        try {
                            await requireQueryAttempt(held.reached, deletion);
                            await eventService.deleteEvent(id);
                            const random = vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValueOnce(id);
                            try {
                                expect(await eventService.createEventTx(nextOwner.id, {title: 'Replacement belongs to someone else',
                                    startDate: '2027-07-01', endDate: '2027-07-03'})).toBe(id);
                            } finally {
                                random.mockRestore();
                            }
                            await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: id,
                                name: 'Replacement permission state must survive'});
                            const before = await snapshotMigrationDatabase(runner);
                            held.release();
                            await refused;
                            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
                            expect(await AppDataSource.getRepository(Event).findOneByOrFail({id})).toMatchObject({ownerId: nextOwner.id});
                        } finally {
                            held.release();
                            await Promise.allSettled([deletion, refused]);
                            held.stop();
                        }
                    }), 30_000);
                });

                /**
                 * Select the held Event’s current header for external cleanup only after its actual deletion
                 * transaction commits.
                 */
                describe('identity fixture: retires the current Event header after commit when its header changed after the adapter read', () => {

                    /**
                     * Change the header after discovery, observe the real deletion runner and inspect only the
                     * substituted filesystem call/commit state.
                     */
                    it('retires the current Event header after commit when its header changed after the adapter read', withIntegrationDatabaseFixture(async () => {
                        const owner = await persistIntegrationProfile();
                        const id = randomUUID();
                        const oldPath = 'uploads/old-event-header.png';
                        const currentPath = 'uploads/current-event-header.png';
                        await AppDataSource.getRepository(Event).insert({id, title: 'Concurrent header change', owner: {id: owner.id},
                            startDate: '2027-06-01', endDate: '2027-06-03', headerImg: oldPath});
                        const state = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: id, name: 'Deleted with Event'});
                        await migratePermissionIdentityFixture(runner);
                        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
                        const held = pauseInitialEventDeletionRead(id);
                        let deletionRunner: QueryRunner | undefined;
                        const realLogQuery = AppDataSource.logger.logQuery.bind(AppDataSource.logger);
                        const observer = vi.spyOn(AppDataSource.logger, 'logQuery').mockImplementation((query, parameters, source) => {
                            if (query.startsWith('DELETE FROM `events`') && parameters?.includes(id)) deletionRunner = source;
                            realLogQuery(query, parameters, source);
                        });
                        const completionStates: Array<boolean | undefined> = [];

                        // Only the external filesystem boundary is replaced; record discovery,
                        // locking, cleanup, DELETE and commit all run through their real owners.
                        const removeImage = vi.spyOn(fileCommons, 'removeImage').mockImplementation(() => {
                            completionStates.push(deletionRunner?.isTransactionActive);
                        });
                        const deletion = eventController.removePreparedEvent(id, admission);
                        try {
                            await requireQueryAttempt(held.reached, deletion);
                            await eventService.updateHeaderImage(id, currentPath);
                            held.release();
                            await deletion;
                            expect(removeImage.mock.calls).toEqual([[currentPath]]);
                            expect(completionStates).toEqual([false]);
                            expect(await AppDataSource.getRepository(Event).findOneBy({id})).toBeNull();
                            expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: state.id})).toBeNull();
                        } finally {
                            held.release();
                            await Promise.allSettled([deletion]);
                            held.stop();
                            observer.mockRestore();
                            removeImage.mockRestore();
                        }
                    }), 30_000);
                });
            });

            /**
             * Keep malformed-source refusal and canonical birth fencing distinct on retained binary Event schemas.
             */
            describe('historical binary Event malformed-source and creation workflows', () => {

                // Empty exercises the falsy path; opaque text exercises UUID
                // refusal. Whitespace repeats that same validator branch.

                /** Exercise both empty and opaque retained root identities before any protected-owner shortcut. */
                describe.each(['', 'opaque:root'])('identity fixture: refuses retained malformed Root %j and parent sources before an owner shortcut', (malformedId) => {

                    /**
                     * Refuse malformed root/parent evaluation before query delivery and retain the complete physical
                     * snapshot.
                     */
                    it(`refuses retained malformed Root ${JSON.stringify(malformedId)} and parent sources before an owner shortcut`, withIntegrationDatabaseFixture(async () => {
                        const owner = await persistIntegrationProfile();
                        const events = AppDataSource.getRepository(Event);
                        const stored = await events.save({id: randomUUID(), title: 'Malformed retained key', owner: {id: owner.id},
                            startDate: '2027-06-01', endDate: '2027-06-03'});
                        await migratePermissionIdentityFixture(runner);
                        await events.update(stored.id, {id: malformedId});
                        const child = await AppDataSource.getRepository(PackingList).save({id: randomUUID(), title: 'Malformed Event source',
                            owner: {id: owner.id}, event: {id: malformedId}});
                        const before = await snapshotMigrationDatabase(runner);
                        expect(() => storageService.normalizePermissionResource({resourceType: 'event', resourceId: malformedId})).toThrow(TypeError);
                        const recipient = {accountKind: 'fullAccount', profileId: owner.id} as const;
                        const read = {capability: 'resource.read', responsibility: 'use'} as const;
                        let entered = false;
                        expect(await withPermissionQuery({resourceType: 'event', recipient, context: 'ordinary', requiredPairs: [read]},
                            scope => scope.where(scope.alias + '.id = :id', {id: malformedId}), query => {
                                entered = true;
                                return query.getCount();
                            })).toEqual({status: 'failed', reason: 'incomplete'});
                        expect(entered).toBe(false);
                        const resource = {resourceType: 'packing', resourceId: child.id} as const;
                        expect(await evaluatePermissions({resource, recipient, context: 'ordinary', pairs: [read]}))
                            .toEqual({status: 'failed', reason: 'incomplete'});
                        expect(await withPermissionQuery({resourceType: 'packing', recipient, context: 'ordinary', requiredPairs: [read]},
                            scope => scope.where(scope.alias + '.id = :id', {id: child.id}), query => query.getCount()))
                            .toEqual({status: 'failed', reason: 'incomplete'});
                        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
                    }), 30_000);
                });

                /**
                 * Fence the canonical missing-key gap even when retained orphan metadata uses another UUID spelling.
                 */
                describe('identity fixture: fences canonical creation when historical orphan metadata spells its Event UUID in uppercase', () => {

                    /**
                     * Hold the actual canonical absence lock, queue a real creator and verify orphan retirement
                     * completes before creation survives.
                     */
                    it('fences canonical creation when historical orphan metadata spells its Event UUID in uppercase', withIntegrationDatabaseFixture(async () => {
                        const owner = await persistIntegrationProfile();
                        const canonicalId = 'abcdef00-0000-0000-0000-000000000050';
                        const events = AppDataSource.getRepository(Event);

                        // The sentinel separates uppercase and lowercase missing-key gaps. A lock
                        // on the uppercase metadata spelling cannot protect the canonical creator.
                        await events.save({id: 'abcdef00-0000-0000-0000-000000000001', title: 'Separate physical gaps', owner: {id: owner.id},
                            startDate: '2027-06-01', endDate: '2027-06-03'});
                        const orphan = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: canonicalId.toUpperCase(), name: 'Old orphan'});
                        await migratePermissionIdentityFixture(runner);
                        const held = pauseAfterQuery((query, parameters) => query.includes('FROM `events`') && query.includes('FOR UPDATE')
                            && parameters?.includes(canonicalId) === true);
                        const sweep = cleanupOrphanPermissionState(1);
                        let creation: Promise<Event> | undefined;
                        let attempted: ReturnType<typeof observeQuery> | undefined;
                        try {
                            await requireQueryAttempt(held.reached, sweep);
                            attempted = observeQuery((query, parameters) => query.startsWith('INSERT INTO `events`') && parameters?.includes(canonicalId) === true);
                            creation = events.save({id: canonicalId, title: 'Canonical creator', owner: {id: owner.id},
                                startDate: '2027-06-01', endDate: '2027-06-03'});
                            const outcomes = Promise.allSettled([sweep, creation]);
                            await requireQueryAttempt(attempted.reached, creation);
                            held.release();
                            expect(await outcomes).toEqual([{status: 'fulfilled', value: {removedResources: 1, preservedReferences: 0}},
                            {status: 'fulfilled', value: expect.objectContaining({id: canonicalId})}]);
                            expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: orphan.id})).toBeNull();
                            expect(await events.findOneBy({id: canonicalId})).not.toBeNull();
                        } finally {
                            held.release();
                            await Promise.allSettled([sweep, ...(creation ? [creation] : [])]);
                            attempted?.stop();
                            held.stop();
                        }
                    }), 30_000);
                });
            });
        }
    });

    /** Share binary Packing storage for held physical-key writes and Event-cascade companion preservation. */
    describe('historical VARCHAR binary Packing sources', () => {
        prepareSharedIdentityFixture(() => prepareTextIdentity('packing_lists', 'varchar'));

        /** Prepare the actual retained Packing key before normalized writes/current reads and shared relinking. */
        describe('identity fixture: uses prepared physical packing keys for normalized Save, current facts and real Event relinking', () => {

            /**
             * Use the held uppercase root for policy/pair writes and current reads, then commit an actual relink and
             * selection reset.
             */
            it('uses prepared physical packing keys for normalized Save, current facts and real Event relinking', withIntegrationDatabaseFixture(async () => {
                const owner = await persistIntegrationProfile();
                const events = AppDataSource.getRepository(Event);
                const firstId = 'abcdef' + randomUUID().slice(6);
                const secondId = 'abcdef' + randomUUID().slice(6);
                const first = await events.save({id: firstId,
                    title: 'Actual first parent', owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
                const second = await events.save({id: secondId,
                    title: 'Actual next parent', owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
                const id = 'abcdef' + randomUUID().slice(6);
                const list = await AppDataSource.getRepository(PackingList).save({id: id.toUpperCase(),
                    title: 'Actual child source', owner: {id: owner.id}, event: {id: first.id}});
                const reference = {resourceType: 'packing' as const, resourceId: id};
                const read = {capability: 'resource.read', responsibility: 'use'} as const;
                await migratePermissionIdentityFixture(runner);
                list.id = id;

                // The public normalized entry owns reference coordination and parent-before-
                // root locking. Logical inputs never replace the actual current PK facts.
                await admin.withLockedPermissionWrite(reference, [owner.id], async (manager, context) => {
                    expect(context.root?.id).toBe(list.id);
                    expect(context.parents.get(firstId)?.id).toBe(first.id);
                    expect(context.parents.get(secondId)?.id).toBe(second.id);
                    await policies.writePermissionDecisions(manager, reference, {kind: 'personal', profileId: owner.id}, [{...read, value: 'allow'}]);
                    await storageService.replacePermissionAcceptedPairs(manager, reference, [read]);
                    expect(context.root).toMatchObject({ownerId: owner.id, eventId: first.id});
                    expect(await admin.readCurrentPermissionAccess(manager, reference, PERMISSION_WORD_COUNT * 4))
                        .toMatchObject({resource: reference, acceptedPairs: [read]});
                }, {additionalEventIds: [secondId]});

                const supplied = AppDataSource.createQueryRunner();
                try {
                    await supplied.connect();
                    await supplied.startTransaction('REPEATABLE READ');

                    // A current primitive consumes its already prepared physical source
                    // key even when this same manager has an older ordinary RR snapshot.
                    await supplied.manager.getRepository(Profile).findOneByOrFail({id: owner.id});
                    await admin.withLockedPermissionWrite(reference, [owner.id], manager => policies.writePermissionDecisions(manager, reference,
                        {kind: 'personal', profileId: owner.id}, [{...read, value: 'deny'}]));
                    const current = await admin.readCurrentPermissionAccess(supplied.manager, {...reference, resourceId: list.id}, PERMISSION_WORD_COUNT * 4);
                    expect(current.resource).toEqual(reference);
                    expect(current.personal.find(policy => policy.target.kind === 'personal' && policy.target.profileId === owner.id)?.decisions)
                        .toEqual([{...read, value: 'deny'}]);
                    await supplied.commitTransaction();
                } finally {
                    try {
                        if (supplied.isTransactionActive) await supplied.rollbackTransaction();
                    } finally {
                        await supplied.release();
                    }
                }

                const loaded = await packingService.getPackingListById(list.id);
                expect(loaded?.id).toBe(list.id);
                const actor = {profile: owner, auth: {user: owner.user!}};
                const {editToken} = await readPermissionAssociation(reference, actor);
                const changed = await changePermissionAssociation(reference, {eventId: second.id, expectedEventId: first.id, editToken}, actor);
                expect(changed).toEqual({changed: true, eventId: second.id});
                expect((await packingService.getPackingListById(list.id))?.eventId).toBe(second.id);
                expect(await admin.readPermissionAccess([reference], PERMISSION_WORD_COUNT * 4))
                    .toMatchObject([{resource: reference, acceptedPairs: []}]);
            }), 30_000);
        });

        /** Retain a logical child companion at another Event before deleting a physical cascading child. */
        describe('identity fixture: preserves a logical child companion at another Event before managed Event deletion', () => {

            /**
             * Create two byte-distinct child companions and require Event cleanup refusal before losing their shared
             * logical permission evidence.
             */
            it('preserves a logical child companion at another Event before managed Event deletion', withIntegrationDatabaseFixture(async () => {
                const owner = await persistIntegrationProfile();
                const events = AppDataSource.getRepository(Event);
                const deleting = await events.save({id: randomUUID(), title: 'Event selected for deletion', owner: {id: owner.id},
                    startDate: '2027-06-01', endDate: '2027-06-03'});
                const surviving = await events.save({id: randomUUID(), title: 'Event retaining logical child evidence', owner: {id: owner.id},
                    startDate: '2027-06-01', endDate: '2027-06-03'});
                const id = 'abcdef' + randomUUID().slice(6);
                const lists = AppDataSource.getRepository(PackingList);
                await lists.save({id: id.toUpperCase(), title: 'Physical cascading child', owner: {id: owner.id}, event: {id: deleting.id}});
                await lists.save({id, title: 'Surviving logical companion', owner: {id: owner.id}, event: {id: surviving.id}});
                await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('event'), resourceType: 'packing', resourceId: id, name: 'Retained child metadata'});
                await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: deleting.id, name: 'Retained parent metadata'});
                const before = await snapshotMigrationDatabase(runner);
                await expectPermissionIdentityMigrationRefusal(runner, 'UUID migration refused colliding key packing_lists.PRIMARY');
                expect(await snapshotMigrationDatabase(runner)).toEqual(before);
                const deletingChildId = randomUUID();
                await lists.update(id.toUpperCase(), {id: deletingChildId});
                await migratePermissionIdentityFixture(runner);
                const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
                await eventController.removePreparedEvent(deleting.id, admission);
                expect(await lists.findOneBy({id: deletingChildId})).toBeNull();
                expect(await lists.findOneByOrFail({id})).toMatchObject({eventId: surviving.id});
                expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({resourceType: 'packing', resourceId: id})).not.toBeNull();
                expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({resourceType: 'event', resourceId: deleting.id})).toBeNull();
            }), 30_000);
        });
    });

    /** Compare canonical local participation factories with Overview membership on caller-selected managers. */
    describe('canonical local participation workflows', () => {
        prepareSharedIdentityFixture();

        /**
         * Change actual membership/driver sources, compare committed versus pending manager visibility and retain
         * UUID-case input equivalence without unrelated-root membership.
         */
        it.each(localParticipationCases)(
            'keeps $type participation and caller-manager visibility for both UUID input spellings', withIntegrationDatabaseFixture(async model => {
                const owner = await persistIntegrationProfile();
                const actor = await persistIntegrationProfile();
                const other = await persistIntegrationProfile();
                const actorId = actor.id;
                const fixture = await createLocalParticipation(model, owner.id, other.id);
                const otherRoot = await getRootRepository(AppDataSource.manager, model.type).save({id: randomUUID(),
                    title: 'Different actual participation Root', owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
                expect(await readLocalParticipationSource(fixture)).toEqual({profileId: other.id, resourceId: fixture.reference.id});

                /** Both consumers use the actual factory on the supplied connection, not a copied membership rule. */
                async function assertMembership(expected: boolean, manager: EntityManager = AppDataSource.manager) {

                    // Caller spelling changes no stored fixture or transaction.
                    // Exercise both actual inputs against every same visibility state.
                    for (const actorInput of [actorId, actorId.toUpperCase()]) {
                        const query = model.query(actorInput, manager);
                        expect(await query.andWhere(`${query.alias}.id = :selectedRoot`, {selectedRoot: fixture.reference.id}).getCount()).toBe(expected ? 1 : 0);
                        expect(await userService.isPermissionOverviewMember(manager, actorInput, fixture.reference)).toBe(expected);
                    }
                }
                await assertMembership(false);
                await AppDataSource.transaction('REPEATABLE READ', async manager => {
                    await manager.getRepository<ObjectLiteral>(model.source).update(fixture.member.id, {profile: {id: actorId}});

                    // The pending membership exists only on this manager. A global
                    // connection still sees the other actual Profile's committed row.
                    await assertMembership(false);
                    await assertMembership(true, manager);
                });
                await assertMembership(true);
                await fixture.source.update(fixture.member.id, {entity: {id: otherRoot.id}});
                expect(await readLocalParticipationSource(fixture)).toEqual({profileId: actorId, resourceId: otherRoot.id});
                await assertMembership(false);
                await fixture.source.update(fixture.member.id, {entity: {id: fixture.reference.id}, profile: {id: actorId}});
                await assertMembership(true);

                if (model.type === 'drivers') {

                    // Exercise the independent offered-ride alternative without a
                    // matching passenger row masking its Profile or Root FK checks.
                    await fixture.source.update(fixture.member.id, {profile: {id: owner.id}});
                    const rides = AppDataSource.getRepository(DriversItem);
                    await rides.update(fixture.item.id, {profile: {id: other.id}});
                    await assertMembership(false);
                    await rides.update(fixture.item.id, {profile: {id: actorId}});
                    await assertMembership(true);
                    await rides.update(fixture.item.id, {entity: {id: otherRoot.id}});
                    await assertMembership(false);
                    await rides.update(fixture.item.id, {entity: {id: fixture.reference.id}});
                    await assertMembership(true);
                }
                for (const actorInput of [actorId, actorId.toUpperCase()]) {
                    const otherScope = model.query(actorInput);
                    expect(await otherScope.andWhere(`${otherScope.alias}.id = :otherRoot`, {otherRoot: randomUUID()}).getCount()).toBe(0);
                }

                // The existing absent-actor sentinel grants no participation. It
                // does not require manufacturing an invalid stored Profile UUID.
                expect(await model.query('').getCount()).toBe(0);
                await expect(userService.isPermissionOverviewMember(AppDataSource.manager, '', fixture.reference)).rejects.toThrow(TypeError);
            }), 30_000);
    });

    /** Share retained binary Profile storage for ambiguous-recipient and actual FK-write paths. */
    describe.each(binaryProfileStorage)('historical $characterSet VARCHAR binary Profile sources', encoding => {
        prepareSharedIdentityFixture(() => prepareTextIdentity('profiles', encoding.storage, encoding.collation, encoding.characterSet));

        /**
         * Keep physical Profile ambiguity visible to directly invoked dormant single/batch/query evaluation before
         * owner shortcuts.
         */
        describe(`identity fixture: refuses historical ${encoding.characterSet} Profile collisions before canonical P3 scope and deletion workflows`, () => {

            /**
             * Inspect complete mixed-case identity ambiguity and selected-source failures, then remove only corrupt
             * companions before actual unique-owner deletion.
             */
            it(`refuses historical ${encoding.characterSet} Profile collisions before canonical P3 scope and deletion workflows`, withIntegrationDatabaseFixture(async () => {
                const owner = await persistIntegrationProfile();
                const other = await persistIntegrationProfile();
                const canonical = 'abcdef00-0000-4000-8000-000000000070';
                const upper = canonical.toUpperCase();
                const mixed = 'AbCdEf' + canonical.slice(6);
                const profiles = AppDataSource.getRepository(Profile);
                await profiles.update(owner.id, {id: upper});
                await profiles.update(other.id, {id: mixed});
                const ownerSession = {profile: {...owner, id: upper}, auth: {user: owner.user!}};
                const otherSession = {profile: {...other, id: mixed}, auth: {user: other.user!}};

                // A present canonical/uppercase candidate is not evidence that another
                // mixed spelling is absent. This proof must inspect the entire identity.
                await expectPermissionIdentityMigrationRefusal(runner, 'UUID migration refused colliding key profiles.PRIMARY');
                await profiles.update({id: upper}, {id: canonical});
                await expectPermissionIdentityMigrationRefusal(runner, 'UUID migration refused colliding key profiles.PRIMARY');
                await profiles.update({id: canonical}, {id: upper});

                const removers = {event: removeEventWithCanonicalSession, activity: removeActivityWithCanonicalSession,
                    survey: surveyController.deleteSurvey};
                const types = ['event', 'activity', 'packing', 'drivers', 'survey'] as const;
                const selected = [];

                /** Persist the explicitly canonical Profile spelling before a managed deletion captures it. */
                async function admitCanonicalDeletion(session: typeof ownerSession) {
                    const request = await persistIntegrationPermissionSession(session.profile);
                    request.session.profile = session.profile;
                    await persistSession(request.session);
                    return captureApiSessionAdmission(request);
                }

                /** Exercise actual Event removal with this fixture's canonical owner identity. */
                async function removeEventWithCanonicalSession(id: string, session: typeof ownerSession): Promise<void> {
                    await eventController.removePreparedEvent(id, await admitCanonicalDeletion(session));
                }

                /** Exercise actual Activity removal with the same stored owner identity. */
                async function removeActivityWithCanonicalSession(id: string, session: typeof ownerSession): Promise<void> {
                    await activityController.removePermissionActivityPlan(id, await admitCanonicalDeletion(session));
                }

                // Retain roots and metadata for both historical source spellings before conversion refuses them unchanged.
                for (const type of types) {
                    for (const [ownerId, actor] of [[upper, otherSession], [mixed, ownerSession]] as const) {
                        const values = {id: randomUUID(), title: 'Ambiguous owner must survive', owner: {id: ownerId},
                            startDate: '2027-06-01', endDate: '2027-06-03'};
                        const root = await getRootRepository(AppDataSource.manager, type).save(values);
                        const group = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('event'), resourceType: type, resourceId: root.id,
                            name: 'Preserve before owner qualification'});
                        selected.push({type, root, group, actor});
                    }
                }
                await expectPermissionIdentityMigrationRefusal(runner, 'UUID migration refused colliding key profiles.PRIMARY');
                const otherCanonical = randomUUID();
                await profiles.update(mixed, {id: otherCanonical});
                await migratePermissionIdentityFixture(runner);
                ownerSession.profile.id = canonical;
                otherSession.profile.id = otherCanonical;
                await assertSelectedProfileRegistrationSources(canonical, otherCanonical);
                const before = await snapshotMigrationDatabase(runner);
                for (const {type, root, actor} of selected) {
                    const recipient = {accountKind: 'fullAccount' as const, profileId: actor.profile.id};
                    const resource = {resourceType: type, resourceId: root.id};
                    const read = {capability: 'resource.read', responsibility: 'use'} as const;
                    const request = {resource, recipient, context: 'ordinary', pairs: [read]} as const;

                    // After conversion these distinct valid actors receive no protected-owner,
                    // personal or participant authority over the other actor's roots.
                    expect(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{effectiveValue: 'unavailable'}]});
                    expect(await evaluatePermissionBatch({recipient, requests: [request]}))
                        .toMatchObject({status: 'complete', entries: [{results: [{effectiveValue: 'unavailable'}]}]});
                    let entered = false;
                    expect(await withPermissionQuery({resourceType: type, recipient, context: 'ordinary', requiredPairs: [read]},
                        scope => scope.where(`${scope.alias}.id = :profileIdentityKey`, {profileIdentityKey: root.id}), query => {
                            entered = true;
                            return query.getCount();
                        })).toEqual({status: 'complete', value: 0});
                    expect(entered).toBe(true);
                }
                expect(await withPermissionQuery({resourceType: 'event', recipient: {accountKind: 'fullAccount', profileId: otherCanonical},
                    context: 'ordinary', requiredPairs: [{capability: 'resource.read', responsibility: 'use'}]},
                    scope => scope.where('1 = 0'), query => query.getCount())).toEqual({status: 'complete', value: 0});
                expect(await snapshotMigrationDatabase(runner)).toEqual(before);

                // Remove only these deliberately corrupt historical fixtures. A unique
                // retained uppercase Profile must still admit canonical-case commands.
                for (const {type, root, group} of selected) {
                    await getRootRepository(AppDataSource.manager, type).delete(root.id);
                    await AppDataSource.getRepository(PermissionGroup).delete(group.id);
                }
                await expect(profiles.update(otherCanonical, {id: upper})).rejects.toBeInstanceOf(QueryFailedError);
                await profiles.delete({id: otherCanonical});
                const canonicalSession = {profile: {...owner, id: canonical}, auth: {user: owner.user!}};
                for (const type of types) {
                    const values = {id: randomUUID(), title: 'Unique retained owner', owner: {id: canonical},
                        startDate: '2027-06-01', endDate: '2027-06-03'};
                    const root = await getRootRepository(AppDataSource.manager, type).save(values);
                    const group = await AppDataSource.getRepository(PermissionGroup).save({id: generateUniqueId(), policyData: inlinePolicyData('event'), resourceType: type, resourceId: root.id, name: 'Delete after proof'});
                    if (type === 'packing' || type === 'drivers') {
                        await deletePreparedList(root.id, await admitCanonicalDeletion(canonicalSession),
                            type === 'packing' ? packingController.deleteEntity : driversController.deleteEntity);
                    } else {
                        await removers[type](root.id, canonicalSession);
                    }
                    expect(await getRootRepository(AppDataSource.manager, type).findOneBy({id: root.id})).toBeNull();
                    expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: group.id})).toBeNull();
                }
            }), encoding.characterSet === 'utf8mb4' ? 60_000 : 30_000);
        });

        /**
         * Use the real retained uppercase Profile spelling for normalized personal/member FKs and existing domain
         * operations.
         */
        describe(`identity fixture: converts historical uppercase ${encoding.characterSet} ${encoding.storage} Profiles before real policy and membership writes`, () => {
            let preparedIdentityFixture: Awaited<ReturnType<typeof createBinaryProfileFixture>>;

            /**
             * Prepare the retained Profile/root fixture through the encoding cohort’s tracked prerequisite hook.
             */
            prepareHistoricalIdentityFixture(async () => {
                preparedIdentityFixture = await createBinaryProfileFixture();
            });

            /**
             * Resolve logical aliases to exact Profile/FK facts, exercise genuine registration/retraction and refuse
             * newly ambiguous Profile references without writes.
             */
            it(`converts historical uppercase ${encoding.characterSet} ${encoding.storage} Profiles before real policy and membership writes`, withIntegrationDatabaseFixture(async () => {
                const {owner, profileId, resource} = preparedIdentityFixture;
                const groupId = await admin.withLockedPermissionWrite(resource, [owner.id, owner.id.toUpperCase()], async (manager, context) => {
                    expect(context.profileReferences).toEqual([{id: profileId, userId: owner.user!.id, guestId: null}]);
                    await policies.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: owner.id.toUpperCase()},
                        [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]);
                    const group = await policies.createPermissionGroup(manager, resource, 'Historical spelling member');
                    await storageService.replacePermissionGroupMembers(manager, resource, group.id, [owner.id, owner.id.toUpperCase()]);
                    expect(await manager.getRepository(PermissionGroupMember).findBy({groupId: group.id}))
                        .toEqual([expect.objectContaining({profileId})]);
                    return group.id;
                });
                const personal = await AppDataSource.getRepository(PermissionPersonalPolicy).findOneByOrFail(resource);
                expect(personal.profileId).toBe(profileId);
                const facts = await userService.withUserTransaction(manager => userService.lockProfileReferences(manager, [owner.id.toUpperCase()]));
                expect(facts).toEqual([{id: profileId, userId: owner.user!.id, guestId: null}]);
                const snapshot = await admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4);
                expect(snapshot[0].personal[0]?.decisions).toEqual([{capability: 'resource.read', responsibility: 'use', value: 'allow'}]);
                expect(snapshot[0].groups).toMatchObject([{id: groupId, decisions: []}]);
                expect(snapshot[0].groups[0]?.memberProfileIds).toEqual([profileId]);
                const current = await userService.withUserTransaction(manager => admin.readCurrentPermissionAccess(manager, resource, PERMISSION_WORD_COUNT * 4));
                expect(current).toEqual(snapshot[0]);

                // The shared Event owner must recognize the same UUID when retained binary
                // FK spelling is uppercase and the admitted/current input is canonical.
                const event = await AppDataSource.getRepository(Event).save({id: randomUUID(), title: 'Binary registration source',
                    owner: {id: profileId}, startDate: '2027-06-01', endDate: '2027-06-03'});
                const registration = await AppDataSource.getRepository(EventRegistration).save({event: {id: event.id}, profile: {id: profileId},
                    arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
                expect(await getEventParticipationQuery(owner.id).andWhere('event.id = :id', {id: event.id}).getCount()).toBe(1);
                expect((await getRegisteredEventsFor(owner.id)).find(registered => registered.id === event.id)?.registrations)
                    .toEqual([expect.objectContaining({profileId})]);
                const eventReference = {resourceType: 'event', resourceId: event.id} as const;
                const participant = await AppDataSource.transaction('REPEATABLE READ', manager => loadFullPermissionSourcesForTest([eventReference],
                    {accountKind: 'fullAccount', profileId: owner.id}, manager));
                expect(participant[0]).toMatchObject({status: 'complete', facts: {participant: true}});

                const poolId = await invoiceService.createPool(event.id, 'Binary Profile retraction scope', undefined, 'EQUAL', false, true, true);
                const valid = await invoiceService.saveInvoice({pool: {id: poolId}, registration: {id: registration.id}, amount: '3.00', status: 'NEW'}, runner.manager);
                const pool = await AppDataSource.getRepository(EventInvoicePool).findOneByOrFail({id: poolId});
                expect(await retractSavedInvoice(poolId, valid.id, owner.id, {confirmed: true, expectedRevision: pool.calculationRevision}))
                    .toMatchObject({id: valid.id, status: 'RETRACTED'});
                const other = await persistIntegrationProfile();
                expect(other.user!.id).not.toBe(owner.user!.id);
                const profiles = AppDataSource.getRepository(Profile);
                const canonicalBefore = await snapshotMigrationDatabase(runner);
                await expect(profiles.update(other.id, {id: owner.id})).rejects.toBeInstanceOf(QueryFailedError);
                expect(await snapshotMigrationDatabase(runner)).toEqual(canonicalBefore);

                // Build a deliberate incompatible predecessor separately; current canonical storage refuses it natively.
                await prepareTextIdentity('profiles', 'varchar', 'utf8mb4_bin');
                const uppercaseOwner = profileId.toUpperCase();
                await profiles.update(profileId, {id: uppercaseOwner});
                await profiles.update(other.id, {id: owner.id});
                const mixedId = `AbCdEf${owner.id.slice(6)}`;
                let retainedId = uppercaseOwner;
                try {
                    for (const spelling of [uppercaseOwner, mixedId]) {
                        if (spelling !== retainedId) await profiles.update(retainedId, {id: spelling});
                        retainedId = spelling;

                        // Distinct account Profiles can spell one logical UUID. A
                        // canonical hit must not hide an arbitrary mixed-case companion.
                        expect(await profiles.createQueryBuilder('storedProfile').select('storedProfile.id', 'id')
                            .addSelect('storedProfile.user_id', 'userId').where('storedProfile.id IN (:...ids)', {ids: [owner.id, retainedId]})
                            .orderBy('storedProfile.user_id').getRawMany()).toEqual([{id: retainedId, userId: owner.user!.id}, {id: owner.id, userId: other.user!.id}]);

                        // The shared refusal owner checks complete schema/row preservation and zero writes for each spelling.
                        await expectPermissionIdentityMigrationRefusal(runner, 'UUID migration refused colliding key profiles.PRIMARY');
                    }
                } finally {
                    await profiles.delete(owner.id);
                    await profiles.update(retainedId, {id: profileId});
                    await migratePermissionIdentityFixture(runner);
                }
            }), 75_000);
        });
    });

    /** Share one fixed CI Profile encoding for actual source completeness and empty-FK compatibility cases. */
    describe.each(ciIdentityStorage)('historical $characterSet Profile sources with one fixed physical encoding', encoding => {
        prepareSharedIdentityFixture(() => prepareTextIdentity('profiles', 'char', encoding.collation, encoding.characterSet));

        /**
         * Compare malformed versus valid UUID-case member/owner/Event-owner sources through the actual shared
         * assertion owner.
         */
        it.each(['member', 'owner', 'eventOwner'] as const)(
            'rejects CI Profile aliases in actual %s sources but retains valid UUID casing',
            withIntegrationDatabaseFixture(assertHistoricalProfileSource), 60_000);

        /**
         * Retain the established empty-Profile distinction between absent participation and saved root ownership.
         */
        it.each(emptyProfileSourceKinds)(
            'keeps registration sources absent and restored owner overview matching for an empty Profile %s FK',
            withIntegrationDatabaseFixture(assertEmptyHistoricalProfileSource), 30_000);
    });

    /**
     * Share fixed-width CI Event storage for registration completeness and current Event-scoped domain operations.
     */
    describe.each(ciIdentityStorage)('historical $characterSet CHAR CI Event sources', encoding => {
        prepareSharedIdentityFixture(() => prepareTextIdentity('events', 'char', encoding.collation, encoding.characterSet));

        /**
         * Keep genuine and malformed registration evidence visible together instead of allowing one valid row to
         * hide the other.
         */
        describe(`identity fixture: refuses mixed genuine and accent-aliased ${encoding.characterSet} CI registrations before authorization`, () => {
            const {characterSet} = encoding;

            /**
             * Require incomplete direct/batch/query results before removing only the malformed row and observing
             * healthy current reads again.
             */
            it(`refuses mixed genuine and accent-aliased ${characterSet} CI registrations before authorization`, withIntegrationDatabaseFixture(async () => {
                const owner = await persistIntegrationProfile();
                const viewer = await persistIntegrationProfile();
                const event = await AppDataSource.getRepository(Event).save({id: `abcdef${randomUUID().slice(6)}`,
                    title: 'Mixed physical registration sources', owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
                const resource = {resourceType: 'event', resourceId: event.id} as const;
                const recipient = {accountKind: 'fullAccount', profileId: viewer.id} as const;
                const read = {capability: 'resource.read', responsibility: 'use'} as const;
                const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({policyData: inlinePolicyData('event'), ...resource, audience: 'everyone'});
                await setPolicyCells('audience', policy.id, [{...read, value: 'allow'}]);
                const registrations = AppDataSource.getRepository(EventRegistration);
                const genuine = await registrations.save({event: {id: event.id}, profile: {id: viewer.id},
                    arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
                const alias = await registrations.save({event: {id: `á${event.id.slice(1)}`}, profile: {id: viewer.id},
                    arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
                const request = {resource, recipient, context: 'ordinary', pairs: [read]} as const;
                try {

                    // Both rows physically satisfy the CI FK. The genuine row and an
                    // independent Allow must never hide the malformed row from completeness.
                    const raw = await registrations.createQueryBuilder('registered').select('registered.event_id', 'eventId')
                        .where('registered.id IN (:...ids)', {ids: [genuine.id, alias.id]}).orderBy('registered.id').getRawMany();
                    expect(raw).toEqual([{eventId: event.id}, {eventId: `á${event.id.slice(1)}`}]);
                    await expectPermissionIdentityMigrationRefusal(runner, 'UUID migration refused unrepresentable evidence');
                    await registrations.delete(alias.id);
                    await migratePermissionIdentityFixture(runner);

                    // A malformed kind is still representable on canonical storage. Preserve selected-source
                    // completeness and callback exclusion there after the historical FK has been refused.
                    await AppDataSource.getRepository(PermissionAudiencePolicy).update(policy.id, {resourceType: 'EVENT' as 'event'});
                    expect(await evaluatePermissions(request)).toEqual({status: 'failed', reason: 'incomplete'});
                    expect(await evaluatePermissionBatch({recipient, requests: [request]}))
                        .toEqual({status: 'failed', resource, reason: 'incomplete'});
                    let entered = false;
                    const relational = await withPermissionQuery({resourceType: 'event', recipient, context: 'ordinary', requiredPairs: [read]},
                        scope => scope.where(`${scope.alias}.id = :selectedEventId`, {selectedEventId: event.id}), query => {
                            entered = true;
                            return query.getCount();
                        });
                    expect.soft(relational).toEqual({status: 'failed', reason: 'incomplete'});
                    expect.soft(entered).toBe(false);

                    // Removing only the bad row restores actual current registration and
                    // shared authority; this is a live read, not a cached failure marker.
                    await registrations.delete(alias.id);
                    await AppDataSource.getRepository(PermissionAudiencePolicy).update(policy.id, {resourceType: 'event'});
                    expect(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
                    expect(await withPermissionQuery({resourceType: 'event', recipient, context: 'ordinary', requiredPairs: [read]},
                        scope => scope.where(`${scope.alias}.id = :selectedEventId`, {selectedEventId: event.id}), query => query.getCount()))
                        .toEqual({status: 'complete', value: 1});
                } finally {
                    await registrations.delete([genuine.id, alias.id]);
                    await AppDataSource.getRepository(PermissionAudiencePolicy).delete(policy.id);
                    await AppDataSource.getRepository(Event).delete(event.id);
                }
            }), 30_000);
        });

        /**
         * Keep registered Event scope, Finance enrollment and deadline links exact under real historical Event references.
         */
        describe(`identity fixture: keeps ${encoding.characterSet} CI Event references exact for registration and owner alternatives`, () => {
            const {characterSet} = encoding;

            /** Seed the selected Event and a foreign Event with their actual saved owner. */
            async function seedReferenceEvents() {
                const owner = await persistIntegrationProfile();
                const eventRepository = AppDataSource.getRepository(Event);
                const event = await eventRepository.save({id: `abcdef${randomUUID().slice(6)}`, title: 'Exact historical Event identity',
                    owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
                const foreignEvent = await eventRepository.save({id: randomUUID(), title: 'Actual other registration scope',
                    owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
                return {owner, event, foreignEvent, eventRepository};
            }

            /** Exercise registration containment, Finance and permission evaluation with one real reference shape per case. */
            it.each([
                {variant: 'malformed foreign key', uppercase: false},
                {variant: 'valid UUID case variant', uppercase: true},
            ])(`keeps ${characterSet} CI Event registrations exact for a $variant`, withIntegrationDatabaseFixture(async function verifyRegistrationReference({uppercase}) {
                const {owner, event, foreignEvent, eventRepository} = await seedReferenceEvents();
                const viewer = await persistIntegrationProfile();
                const other = await eventRepository.save({id: randomUUID(), title: 'Unregistered other Event',
                    owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
                const reference = {resourceType: 'event', resourceId: event.id} as const;
                const malformedEventId = `á${event.id.slice(1)}`;
                const recipient = {accountKind: 'fullAccount', profileId: viewer.id} as const;
                const read = {capability: 'resource.read', responsibility: 'use'} as const;
                const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({policyData: inlinePolicyData('event'), ...reference, audience: 'participant'});
                await setPolicyCells('audience', policy.id, [{...read, value: 'allow'}]);
                const queryErrors = vi.spyOn(AppDataSource.logger, 'logQueryError');
                try {
                    expect(await getEventParticipationQuery(owner.id).andWhere('event.id = :id', {id: event.id}).getCount()).toBe(0);

                    const pools = AppDataSource.getRepository(EventInvoicePool);
                    const exactPoolId = await invoiceService.createPool(event.id, 'Actual default enrollment', undefined, 'EQUAL', true, false, true);
                    await pools.update(exactPoolId, {event: {id: event.id.toUpperCase()}});
                    await migratePermissionIdentityFixture(runner);
                    const exactPool = await pools.findOneByOrFail({id: exactPoolId});
                    expect(await invoiceService.hasEventPools(event.id)).toBe(true);
                    expect((await invoiceService.listPools(event.id)).map(pool => pool.id)).toEqual([exactPoolId]);

                    let storedEventId = uppercase ? event.id.toUpperCase() : malformedEventId;
                    if (!uppercase) await prepareTextIdentity('events', 'char', 'utf8mb4_general_ci');
                    const registration = await AppDataSource.getRepository(EventRegistration).save({event: {id: storedEventId}, profile: {id: viewer.id},
                        arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
                    try {
                        if (!uppercase) {
                            await expectPermissionIdentityMigrationRefusal(runner, 'UUID migration refused unrepresentable evidence');
                            await AppDataSource.getRepository(EventRegistration).update(registration.id, {event: {id: foreignEvent.id}});
                        }
                        await migratePermissionIdentityFixture(runner);
                        storedEventId = uppercase ? event.id : foreignEvent.id;
                        const physical = await AppDataSource.getRepository(EventRegistration).createQueryBuilder('registered')
                            .select('registered.event_id', 'eventId').where('registered.id = :id', {id: registration.id}).getRawOne();
                        expect(physical).toEqual({eventId: storedEventId});
                        const ownRegistration = await eventService.getRegistrationFor(viewer.id, event.id);
                        if (uppercase) expect(ownRegistration).toMatchObject({id: registration.id, dietaryChoices: []});
                        else expect(ownRegistration).toBeNull();
                        expect(await eventService.getRegistrationFor(viewer.id, malformedEventId)).toBeNull();
                        expect(await eventService.getRegistrationFor(viewer.id, other.id)).toBeNull();
                        expect(await getEventParticipationQuery(viewer.id).andWhere('event.id = :id', {id: event.id}).getCount())
                            .toBe(uppercase ? 1 : 0);
                        const overview = (await getRegisteredEventsFor(viewer.id)).find(value => value.id === event.id);
                        if (uppercase) expect(overview?.registrations).toEqual([expect.objectContaining({id: registration.id})]);
                        else expect(overview).toBeUndefined();

                        const request = {resource: reference, recipient, context: 'ordinary', pairs: [read]} as const;
                        const direct = await evaluatePermissions(request);
                        const batch = await evaluatePermissionBatch({recipient, requests: [request]});
                        const sql = await withPermissionQuery({resourceType: 'event', recipient, context: 'ordinary', requiredPairs: [read]},
                            scope => scope.where(`${scope.alias}.id = :id`, {id: event.id}), query => query.getCount());
                        if (uppercase) {
                            expect(direct).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
                            expect(batch).toMatchObject({status: 'complete', entries: [{results: [{effectiveValue: 'allow'}]}]});
                            expect(sql, queryErrors.mock.calls.map(([error]) => String(error)).join('\n')).toEqual({status: 'complete', value: 1});
                        } else {
                            expect(direct).toMatchObject({status: 'complete', results: [{effectiveValue: 'unavailable'}]});
                            expect(batch).toMatchObject({status: 'complete', entries: [{results: [{effectiveValue: 'unavailable'}]}]});
                            expect(sql).toEqual({status: 'complete', value: 0});
                        }
                        const registrations = AppDataSource.getRepository(EventRegistration);
                        const before = await registrations.findOneByOrFail({id: registration.id});
                        expect((await eventService.getRegistrationsForEvent(event.id)).map(row => row.id)).toEqual(uppercase ? [registration.id] : []);

                        // The roster uses its native relation projection;
                        // registration history/count/mutation scope remains separate.
                        if (uppercase) expect((await eventService.getEventParticipantRows(event.id)).map(row => row.id)).toEqual([registration.id]);
                        expect(await eventService.getEventRegistrationCount(event.id)).toBe(uppercase ? 1 : 0);

                        // Ordinary finance membership/calculation remains exercised;
                        // malformed foreign keys have no additional exclusion guarantee.
                        if (uppercase) {
                            const membership = await invoiceService.getPoolMembership(runner.manager, exactPool, registration.id);
                            expect(membership.registration?.id).toBe(registration.id);
                            expect((await invoiceService.getCalculationRows(runner.manager, exactPool)).registrations.map(row => row.id))
                                .toEqual([registration.id]);
                        }
                        expect(await eventService.updateRegistrationDates(event.id, registration.id, '2027-06-02', '2027-06-03')).toBe(uppercase);
                        if (!uppercase) expect(await registrations.findOneByOrFail({id: registration.id})).toEqual(before);
                        expect(await eventService.deleteRegistration(event.id, registration.id)).toBe(uppercase);
                        if (!uppercase) expect(await registrations.findOneByOrFail({id: registration.id})).toEqual(before);

                        const firstId = await eventService.register(event.id, '2027-06-01', '2027-06-03', viewer.id);
                        expect(firstId).not.toBe(registration.id);
                        expect((await AppDataSource.getRepository(EventPoolAssignment).find({where: {registration: {id: firstId}}}))
                            .map(assignment => assignment.poolId)).toEqual([exactPoolId]);
                        expect(await eventService.register(event.id, '2027-06-02', '2027-06-03', viewer.id)).toBe(firstId);
                        await registrations.save({event: {id: event.id}, profile: {id: viewer.id},
                            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
                        await eventService.deleteRegistrationFor(event.id, viewer.id);
                        expect(await eventService.getRegistrationsForEvent(event.id)).toEqual([]);
                        expect(await eventService.getEventRegistrationCount(event.id)).toBe(0);
                        if (!uppercase) expect(await registrations.findOneByOrFail({id: registration.id})).toEqual(before);
                        expect((await pools.findOneByOrFail({id: exactPoolId})).calculationRevision).toBeGreaterThan(0);
                    } finally {
                        await AppDataSource.getRepository(EventRegistration).delete(registration.id);
                    }
                } finally {
                    queryErrors.mockRestore();
                    await AppDataSource.getRepository(PermissionAudiencePolicy).delete(policy.id);
                    await eventRepository.delete([event.id, other.id, foreignEvent.id]);
                }
            }), 60_000);

            /** Retain the actual deadline-link migration refusal, foreign containment and byte-exact token lifecycle. */
            it(`keeps ${characterSet} CI Event deadline links exact across migration and revocation`, withIntegrationDatabaseFixture(async function verifyDeadlineLinkReference() {
                const {owner, event, foreignEvent, eventRepository} = await seedReferenceEvents();
                const malformedEventId = `á${event.id.slice(1)}`;
                try {

                    // Issue from canonical storage, then introduce the historical link reference explicitly.
                    await migratePermissionIdentityFixture(runner);
                    const issued = await eventService.createDeadlineBypassLink(event.id, owner.user!.id, {maxUses: 3});
                    const links = AppDataSource.getRepository(EventRegBypassLink);
                    const token = 'abcdef0123456789'.repeat(4);
                    await prepareTextIdentity('events', 'char', 'utf8mb4_general_ci');
                    await links.update(issued.id, {token, event: {id: malformedEventId}});
                    expect((await links.findOneByOrFail({id: issued.id})).eventId).toBe(malformedEventId);
                    await expectPermissionIdentityMigrationRefusal(runner, 'UUID migration refused unrepresentable evidence');
                    await links.update(issued.id, {event: {id: foreignEvent.id}});
                    await migratePermissionIdentityFixture(runner);
                    const retained = await links.findOneByOrFail({id: issued.id});
                    expect(await eventService.listDeadlineBypassLinks(event.id)).toEqual([]);
                    expect(await eventService.getDeadlineBypassToken(event.id, token)).toBeNull();
                    expect(await canBypassDeadlineWithToken(event.id, token)).toEqual({ok: false});
                    await AppDataSource.transaction('READ COMMITTED', async manager => {
                        expect(await eventService.lockDeadlineBypassLink(manager, event.id, issued.id)).toBeNull();
                    });
                    await eventService.revokeDeadlineBypassLink(event.id, issued.id);
                    expect(await links.findOneByOrFail({id: issued.id})).toEqual(retained);

                    await links.update(issued.id, {event: {id: event.id}});
                    const active = await links.findOneByOrFail({id: issued.id});
                    expect((await eventService.listDeadlineBypassLinks(event.id)).map(link => link.id)).toEqual([issued.id]);
                    expect(await eventService.getDeadlineBypassToken(event.id, token)).toEqual(active);
                    expect(await canBypassDeadlineWithToken(event.id, token)).toEqual({ok: true, linkId: issued.id});
                    for (const alias of [token.toUpperCase(), 'á' + token.slice(1), token + ' ']) {
                        expect(await eventService.getDeadlineBypassToken(event.id, alias)).toBeNull();
                        expect(await canBypassDeadlineWithToken(event.id, alias)).toEqual({ok: false});
                    }
                    expect(await links.findOneByOrFail({id: issued.id})).toEqual(active);
                    await AppDataSource.transaction('READ COMMITTED', async manager => {
                        expect(await eventService.lockDeadlineBypassLink(manager, event.id, issued.id)).toEqual(active);
                    });
                    await eventService.revokeDeadlineBypassLink(malformedEventId, issued.id);
                    expect(await links.findOneByOrFail({id: issued.id})).toEqual(active);
                    await eventService.revokeDeadlineBypassLink(event.id, issued.id);
                    expect(await links.findOneByOrFail({id: issued.id})).toMatchObject({revokedAt: expect.any(Date),
                        createdBy: owner.user!.id, maxUses: 3, usedCount: 0, token, track: {createdAt: active.track.createdAt}});
                    expect(await canBypassDeadlineWithToken(event.id, token)).toEqual({ok: false});
                } finally {
                    await eventRepository.delete([event.id, foreignEvent.id]);
                }
            }), 60_000);
        });
    });

    /** Retain byte-distinct Guest owners while coordinating existing Profile reference scopes. */
    describe('historical binary Guest owner workflows', () => {
        prepareSharedIdentityFixture(() => prepareTextIdentity('guests', 'varchar'));

        /** Refuse simultaneous physical Guest aliases before retaining any owner fence. */
        describe('identity fixture: rejects different physical Guest aliases in one admitted scope before retaining owner fences', () => {

            /**
             * Plan both real Profile references and verify ambiguous-owner rejection precedes callback entry, owner
             * locks and normalized writes.
             */
            it('rejects different physical Guest aliases in one admitted scope before retaining owner fences', withIntegrationDatabaseFixture(async () => {
                const {first, second} = await createGuestAliases();
                await expectPermissionIdentityMigrationRefusal(runner, 'UUID migration refused colliding key guests.PRIMARY');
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
                        await policies.createPermissionGroup(manager, resource, 'Must not exist');
                    })).rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-owner'});
                } finally {
                    observer.mockRestore();
                }
                expect(entered).toBe(false);
                expect(ownerFenceStarted).toBe(false);
                expect((await admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4))[0].groups).toEqual([]);
            }), 30_000);
        });

        /** Revalidate the actual physical Guest owner after discovery before entering a permission Save. */
        describe('identity fixture: rejects drift to an unplanned physical Guest alias after real discovery before entering the Save', () => {

            /**
             * Drift a saved Profile to an unplanned physical Guest and refuse the entire callback without personal
             * policy creation.
             */
            it('rejects drift to an unplanned physical Guest alias after real discovery before entering the Save', withIntegrationDatabaseFixture(async () => {
                const {first, second, lowerId, upperId: retainedAlias} = await createGuestAliases();
                await expectPermissionIdentityMigrationRefusal(runner, 'UUID migration refused colliding key guests.PRIMARY');
                const upperId = randomUUID();
                await runner.query('UPDATE guests SET id = ? WHERE id = ?', [upperId, retainedAlias]);
                await AppDataSource.getRepository(Profile).delete(second.id);
                const owner = await persistIntegrationProfile();
                const root = await AppDataSource.getRepository(PackingList).save({id: randomUUID(), title: 'Guest physical-owner drift', owner: {id: owner.id}});
                const resource = {resourceType: 'packing' as const, resourceId: root.id};
                await migratePermissionIdentityFixture(runner);
                const discovery = pauseAfterQuery((query, parameters) => isProfileReferenceDiscoveryQuery(query)
                    && parameters?.includes(first.id) === true);
                let entered = false;
                const save = admin.withLockedPermissionWrite(resource, [first.id], async manager => {
                    entered = true;
                    await policies.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: first.id},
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
                expect((await admin.readPermissionAccess([resource], PERMISSION_WORD_COUNT * 4))[0].personal).toEqual([]);
            }), 30_000);
        });
    });

    /** Install the selected CI Profile/Guest encoding for actual registration and contact projections. */
    describe.each(ciIdentityStorage)('historical $characterSet Profile and Guest registration sources', encoding => {
        prepareHistoricalIdentityFixture(() => prepareTextIdentity(['profiles', 'guests'], 'char', encoding.collation, encoding.characterSet));

        /**
         * Exercise registration-source and Guest contact identity checks through the existing historical-source
         * assertion owner.
         */
        it('rejects CI Profile aliases in actual registration sources but retains valid UUID casing',
            withIntegrationDatabaseFixture(() => assertHistoricalProfileSource('registration')), 60_000);
    });

    /**
     * Keep normalized policy-source identity independent from retained uppercase root spelling under CI storage.
     */
    describe('identity fixture: keeps canonical policy-source identity under CI storage with an uppercase physical Event', () => {
        prepareHistoricalIdentityFixture(() => prepareTextIdentity('events', 'varchar'));

        /**
         * Admit canonical logical policy sources, then require malformed inactive-audience evidence to make
         * direct/query results incomplete.
         */
        it('keeps canonical policy-source identity under CI storage with an uppercase physical Event', withIntegrationDatabaseFixture(async () => {
            const table = '`permission_audience_policies`';
            const [before] = await runner.query(`SHOW CREATE TABLE ${table}`) as Array<Record<string, string>>;
            const original = before!['Create Table']!.split('\n').map(line => line.trim())
                .find(line => line.startsWith('`resource_id` '))!.replace(/,$/, '');
            const owner = await persistIntegrationProfile();
            const viewer = await persistIntegrationProfile();
            const canonicalId = `abcdef${randomUUID().slice(6)}`;
            const physicalId = canonicalId.toUpperCase();
            const headers: number[] = [];
            try {
                await runner.query(`ALTER TABLE ${table} MODIFY resource_id char(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci NOT NULL`);
                await AppDataSource.getRepository(Event).save({id: physicalId, title: 'Uppercase retained Event source key',
                    owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
                const resource = {resourceType: 'event', resourceId: canonicalId} as const;
                const recipient = {accountKind: 'fullAccount', profileId: viewer.id} as const;
                const read = {capability: 'resource.read', responsibility: 'use'} as const;
                const everyone = await AppDataSource.getRepository(PermissionAudiencePolicy).save({policyData: inlinePolicyData('event'), ...resource,
                    resourceId: physicalId, audience: 'everyone'});
                headers.push(everyone.id);
                const inactive = await AppDataSource.getRepository(PermissionAudiencePolicy).save({policyData: inlinePolicyData('event'), ...resource,
                    resourceId: `AbCdEf${canonicalId.slice(6)}`, audience: 'guest'});
                headers.push(inactive.id);
                await setPolicyCells('audience', everyone.id, [{...read, value: 'allow'}]);
                await setPolicyCells('audience', inactive.id, [{...read, value: 'deny'}]);
                await migratePermissionIdentityFixture(runner);
                const request = {resource, recipient, context: 'ordinary', pairs: [read]} as const;
                const selection = {resourceType: 'event', recipient, context: 'ordinary', requiredPairs: [read]} as const;
                const scope = (query: PermissionStorageLegacyProfileMigrationScopeQueryAliasWhere) =>
                    query.where(`${query.alias}.id = :selectedId`, {selectedId: physicalId});
                expect(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
                expect(await withPermissionQuery(selection, scope, query => query.getCount())).toEqual({status: 'complete', value: 1});

                // Policy owners use canonical logical UUID scope, independently of
                // the retained physical Root spelling.
                for (const lower of [true, false]) {
                    await runner.query(`ALTER TABLE ${table} MODIFY resource_id char(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci NOT NULL`);
                    await AppDataSource.getRepository(PermissionAudiencePolicy).update(inactive.id,
                        {resourceId: lower ? `á${canonicalId.slice(1)}` : `Á${physicalId.slice(1)}`});
                    await expectPermissionIdentityMigrationRefusal(runner, 'UUID migration refused unrepresentable evidence');
                    await AppDataSource.getRepository(PermissionAudiencePolicy).update(inactive.id, {resourceId: canonicalId});
                    await migratePermissionIdentityFixture(runner);
                    await AppDataSource.getRepository(PermissionAudiencePolicy).update(inactive.id, {resourceType: 'EVENT' as 'event'});
                    const direct = await evaluatePermissions(request);
                    const relational = await withPermissionQuery(selection, scope, query => query.getCount());
                    expect(direct).toEqual({status: 'failed', reason: 'incomplete'});
                    expect(relational).toEqual({status: 'failed', reason: 'incomplete'});
                    await AppDataSource.getRepository(PermissionAudiencePolicy).update(inactive.id, {resourceType: 'event'});
                }
            } finally {
                if (headers.length) await AppDataSource.getRepository(PermissionAudiencePolicy).delete(headers);
                await AppDataSource.getRepository(Event).delete(physicalId);
                await runner.query(`ALTER TABLE ${table} MODIFY ${original}`);
            }
        }), 120_000);
    });

    /**
     * Coalesce equivalent captured actor spellings without caching malformed registration evidence as healthy
     * authority.
     */
    describe('identity fixture: coalesces UUID actor spellings into one full mask and refuses malformed registration evidence for both', () => {
        prepareHistoricalIdentityFixture(() => prepareTextIdentity('profiles', 'varchar', 'utf8mb4_general_ci'));

        /**
         * Compare the same prepared mask for UUID aliases, then start a cold lease after corruption and require
         * incomplete results for both.
         */
        it('coalesces UUID actor spellings into one full mask and refuses malformed registration evidence for both', withIntegrationDatabaseFixture(async () => {
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const logicalId = `abcdef${randomUUID().slice(6)}`;
            const physicalId = `A${logicalId.slice(1)}`;
            await AppDataSource.getRepository(Profile).update(actor.id, {id: physicalId});
            const event = await AppDataSource.getRepository(Event).save({id: randomUUID(), title: 'Canonical actor cache scope',
                owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
            const resource = {resourceType: 'event' as const, resourceId: event.id};
            const read = {capability: 'resource.read', responsibility: 'use'} as const;
            const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({...resource, audience: 'participant',
                policyData: inlinePolicyData('event', [{...read, value: 'allow'}])});
            await AppDataSource.getRepository(EventRegistration).save({event: {id: event.id}, profile: {id: physicalId},
                arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            await migratePermissionIdentityFixture(runner);
            const lower = {resource, recipient: {accountKind: 'fullAccount' as const, profileId: logicalId},
                context: 'ordinary' as const, pairs: [read]};
            const upper = {...lower, recipient: {...lower.recipient, profileId: physicalId}};
            const originalTtl = settings.value.permissionPolicyCacheTtlMs;
            settings.value.permissionPolicyCacheTtlMs = 60_000;
            closePermissionPolicyCache();
            try {

                // Capture makes both spellings one UUID actor before source selection and RAM keying.
                const [first, second] = await Promise.all([getPreparedPermissions(lower), getPreparedPermissions(upper)]);
                expect(first.status).toBe('complete');
                expect(second).toBe(first);
                expect(await evaluatePermissions(lower)).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
                expect(await evaluatePermissions(upper)).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
                expect(await checkPermissions(lower)).toEqual({status: 'complete', allowed: true});
                expect(await checkPermissions(upper)).toEqual({status: 'complete', allowed: true});
                expect(await checkPermissions(lower)).toEqual({status: 'complete', allowed: true});

                // Start a cold lease after inserting corrupt evidence: TTL invalidation is not part of this contract.
                closePermissionPolicyCache();
                await prepareTextIdentity('profiles', 'varchar', 'utf8mb4_general_ci');
                const malformed = await AppDataSource.getRepository(EventRegistration).save({event: {id: event.id},
                    profile: {id: `Á${physicalId.slice(1)}`}, arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
                await expectPermissionIdentityMigrationRefusal(runner, 'UUID migration refused unrepresentable evidence');
                await AppDataSource.getRepository(EventRegistration).delete(malformed.id);
                await migratePermissionIdentityFixture(runner);
                await AppDataSource.getRepository(PermissionAudiencePolicy).update(policy.id, {resourceType: 'EVENT' as 'event'});
                closePermissionPolicyCache();
                for (const request of [lower, upper]) {
                    expect(await evaluatePermissions(request)).toEqual({status: 'failed', reason: 'incomplete'});
                    expect(await checkPermissions(request)).toEqual({status: 'failed', reason: 'incomplete'});
                }
            } finally {
                closePermissionPolicyCache();
                settings.value.permissionPolicyCacheTtlMs = originalTtl;
            }
        }), 120_000);
    });

});

/**
 * Build minimal historical Profile parents independently of synchronized application metadata for actual
 * frozen-migration admission.
 */
async function prepareMinimalProfilePredecessor(storage: TestPermissionStorageLegacyProfileMigrationStorage, prefix = false): Promise<void> {
    const uuid = `${storage}(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin`;
    await runner.query(`CREATE TABLE guests (id ${uuid} NOT NULL PRIMARY KEY) ENGINE=InnoDB`);
    await runner.query(`CREATE TABLE profiles (id ${uuid} NOT NULL, guest_id ${uuid} NULL,
        source_note varchar(255) NOT NULL, PRIMARY KEY (id${prefix ? '(1)' : ''}),
        CONSTRAINT historical_profile_guest FOREIGN KEY (guest_id) REFERENCES guests(id)
        ON DELETE SET NULL ON UPDATE CASCADE) ENGINE=InnoDB`);
}

describe('minimal historical permission migration predecessors', () => {

    /** Drain/cancel-check before clearing only the guarded fixture schema for the selected minimal predecessor. */
    beforeEach(async ({signal}) => {
        await drainIntegrationDatabaseFixtures();
        signal.throwIfAborted();

        // These vectors create profiles and the migration-owned tables only.
        // A full synchronized application graph would be discarded immediately.
        cleanCanonicalSchemaReady = false;
        await withIntegrationDatabaseFixture(() => AppDataSource.dropDatabase())();
    }, 300_000);
    afterEach(drainIntegrationDatabaseFixtures);

    // CHAR and VARCHAR success/FK behavior is covered below. Ambiguity and
    // prefix-index rejection each need one physical predecessor, not both.

    /**
     * Create case-distinct binary Profile aliases and require preflight refusal with complete source preservation
     * before target creation.
     */
    it.each(['char'] as const)('[mysql] refuses ambiguous case aliases in %s Profiles before creating target tables', withIntegrationDatabaseFixture(async storage => {
        await prepareMinimalProfilePredecessor(storage);
        const profileId = 'aabbccdd-0000-0000-0000-000000000001';
        await runner.query('INSERT INTO profiles (id, source_note) VALUES (?, ?), (?, ?)',
            [profileId, 'First physical identity', profileId.toUpperCase(), 'Distinct physical identity with the same semantic UUID']);
        const before = await snapshotMigrationDatabase(runner);
        await expectPermissionIdentityMigrationRefusal(runner, 'UUID migration refused colliding key profiles.PRIMARY');
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    }));

    /**
     * Create a real prefix primary key and refuse unsupported physical identity storage without rewriting the source
     * table.
     */
    it.each(['varchar'] as const)('[mysql] refuses a truncated %s Profile primary key without rewriting source evidence', withIntegrationDatabaseFixture(async storage => {
        await prepareMinimalProfilePredecessor(storage, true);
        await runner.query('INSERT INTO profiles (id, source_note) VALUES (?, ?)', [randomUUID(), 'Original truncated-key source evidence']);
        const before = await snapshotMigrationDatabase(runner);
        await expectPermissionIdentityMigrationRefusal(runner, 'UUID migration refused an incomplete or unsupported index on profiles');
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    }));

    /**
     * Rehearse each historical text parent through real bootstrap/retry, populated reversal refusal, FK actions and
     * empty reversal refusal while retaining an independent parent sentinel.
     */
    it.each(['char', 'varchar'] as const)('[mysql] canonicalizes %s Profile data and preserves real FK actions through upgrade and reversal refusal', withIntegrationDatabaseFixture(async storage => {

        // Build a genuinely historical parent shape instead of synchronizing modern UUID metadata.
        // The setup hook cleared the selected name-guarded schema; dedicated credentials
        // and disposable-target admission remain caller preconditions.
        await prepareMinimalProfilePredecessor(storage);
        const profileId = randomUUID();
        const nextProfileId = randomUUID();
        const resourceId = randomUUID();
        await runner.query('INSERT INTO profiles (id, source_note) VALUES (?, ?)', [profileId, 'Exact historical parent evidence']);
        const preceding = await snapshotMigrationDatabase(runner);
        await migratePermissionIdentityFixture(runner);
        await migratePermissionIdentityFixture(runner);
        const converted = await snapshotMigrationDatabase(runner);
        for (const source of preceding) {
            expect(converted.find(table => table.name === source.name)?.rows).toEqual(source.rows);
            expect(converted.find(table => table.name === source.name)?.triggers).toEqual(source.triggers);
        }

        const personalTable = (await runner.getTable('permission_personal_policies'))!;
        const membershipTable = (await runner.getTable('permission_group_members'))!;
        for (const table of [personalTable, membershipTable]) {
            const column = table.findColumnByName('profile_id')!;
            const effectiveLength = column.length || AppDataSource.driver.dataTypeDefaults[column.type]?.length?.toString() || '';
            expect(column).toMatchObject({type: 'varchar', collation: 'ascii_general_ci'});
            expect(effectiveLength).toBe('36');
            expect(table.foreignKeys.find(key => key.columnNames.includes('profile_id')))
                .toMatchObject({referencedTableName: 'profiles', onUpdate: 'CASCADE', onDelete: 'CASCADE'});
        }

        // TypeORM omits charset on some hydrated TableColumn instances. information_schema
        // supplies the actual physical charset/collation rather than asserting that JS detail.
        const physical: Array<PermissionStorageLegacyProfileMigrationPhysicalTableNameCharacterSet> = await runner.query(`
            SELECT TABLE_NAME AS tableName, CHARACTER_SET_NAME AS characterSet, COLLATION_NAME AS collation
            FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
            AND ((TABLE_NAME = 'profiles' AND COLUMN_NAME = 'id')
                OR (TABLE_NAME IN ('permission_personal_policies', 'permission_group_members') AND COLUMN_NAME = 'profile_id'))`);
        expect(physical).toHaveLength(3);
        for (const column of physical) expect(column).toMatchObject({characterSet: 'ascii', collation: 'ascii_general_ci'});

        const personalData = inlinePolicyData('survey', [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]);
        await runner.query(`INSERT INTO permission_personal_policies
            (id, resource_type, resource_id, profile_id, created_by, policy_json, policy_layout, policy_allow, policy_deny)
            VALUES (7, 'survey', ?, ?, 42, ?, ?, ?, ?)`,
            [resourceId, profileId, JSON.stringify(personalData.canonical), personalData.layout, personalData.allow, personalData.deny]);
        const groupId = randomUUID();
        const groupData = inlinePolicyData('survey');
        await runner.query(`INSERT INTO permission_groups
            (id, resource_type, resource_id, name, policy_json, policy_layout, policy_allow, policy_deny)
            VALUES (?, 'survey', ?, 'Historical direct membership', ?, ?, ?, ?)`,
            [groupId, resourceId, JSON.stringify(groupData.canonical), groupData.layout, groupData.allow, groupData.deny]);
        await runner.query('INSERT INTO permission_group_members (group_id, profile_id) VALUES (?, ?)', [groupId, profileId]);
        const populated = await snapshotMigrationDatabase(runner);
        await expect(migration.down(runner)).rejects.toThrow('Cannot revert UUID canonicalization without original schema and source spelling');
        expect(await snapshotMigrationDatabase(runner)).toEqual(populated);

        // Actual FK updates retain the numeric policy identity/attribution and direct membership.
        await runner.query('UPDATE profiles SET id = ? WHERE id = ?', [nextProfileId, profileId]);
        expect(await runner.query('SELECT id, profile_id AS profileId, created_by AS createdBy FROM permission_personal_policies'))
            .toEqual([{id: 7, profileId: nextProfileId, createdBy: 42}]);
        expect(await runner.query('SELECT profile_id AS profileId FROM permission_group_members'))
            .toEqual([{profileId: nextProfileId}]);
        expect(await runner.hasTable('permission_personal_decisions')).toBe(false);
        expect(await runner.query('SELECT id FROM permission_groups')).toEqual([{id: groupId}]);

        // R4 refuses reversal even after fixture rows are empty: original spelling/schema cannot be
        // reconstructed. Preserve a parent sentinel and every empty table rather than dropping them.
        await runner.query('DELETE FROM permission_personal_policies WHERE id = 7');
        await runner.query('DELETE FROM permission_groups WHERE id = ?', [groupId]);
        await runner.query('INSERT INTO profiles (id, source_note) VALUES (?, ?)', [profileId, 'Retained through empty down']);
        const sourceBeforeDown = await snapshotMigrationDatabase(runner);
        await expect(migration.down(runner)).rejects.toThrow('Cannot revert UUID canonicalization without original schema and source spelling');
        expect(await snapshotMigrationDatabase(runner)).toEqual(sourceBeforeDown);
    }), 30_000);
});
