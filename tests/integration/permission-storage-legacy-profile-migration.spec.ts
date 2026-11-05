import {randomUUID} from 'node:crypto';
import type {EntityManager, ObjectLiteral, QueryRunner} from 'typeorm';
import {In} from 'typeorm';
import {afterAll, beforeAll, describe, expect, it, vi} from 'vitest';
import {AddNormalizedPermissionStorage1793318400000} from '../../src/backend/migrations/1793318400000-AddNormalizedPermissionStorage';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import {ActivityAssignment} from '../../src/backend/modules/database/entities/activity/ActivityAssignment';
import {ActivityRole} from '../../src/backend/modules/database/entities/activity/ActivityRole';
import {ActivityPlanTextField} from '../../src/backend/modules/database/entities/activity/ActivityPlanTextField';
import {ActivityAssignmentRecommendation} from '../../src/backend/modules/database/entities/activity/ActivityAssignmentRecommendation';
import {ActivityPlanRequirement} from '../../src/backend/modules/database/entities/activity/ActivityPlanRequirement';
import {ActivityPlanRequirementOverride} from '../../src/backend/modules/database/entities/activity/ActivityPlanRequirementOverride';
import {ActivityPlanStayRequirement} from '../../src/backend/modules/database/entities/activity/ActivityPlanStayRequirement';
import {DriversItem} from '../../src/backend/modules/database/entities/drivers/DriversItem';
import {DriversAssignment} from '../../src/backend/modules/database/entities/drivers/DriversAssignment';
import {Survey} from '../../src/backend/modules/database/entities/surveys/Survey';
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
import {PermissionAudiencePolicy} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {EntityPermissions} from '../../src/backend/modules/database/entities/permissions/EntityPermissions';
import {EntityAdminAssignment} from '../../src/backend/modules/database/entities/permissions/EntityAdminAssignment';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {User} from '../../src/backend/modules/database/entities/user/User';
import {Guest} from '../../src/backend/modules/database/entities/user/Guest';
import * as admin from '../../src/backend/modules/database/services/EntityAdminService';
import * as activityService from '../../src/backend/modules/database/services/ActivityService';
import * as driverService from '../../src/backend/modules/database/services/DriverService';
import * as eventService from '../../src/backend/modules/database/services/EventService';
import * as invoiceService from '../../src/backend/modules/database/services/EventInvoiceService';
import * as packingService from '../../src/backend/modules/database/services/PackingService';
import * as surveyService from '../../src/backend/modules/database/services/SurveyService';
import {getRootRepository, withLockedArchiveTarget} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {EntityVisibilityPreference} from '../../src/backend/modules/database/entities/archive/EntityVisibilityPreference';
import * as activityController from '../../src/backend/controller/activityController';
import * as eventController from '../../src/backend/controller/eventController';
import * as driversController from '../../src/backend/controller/driversController';
import * as packingController from '../../src/backend/controller/packingController';
import * as surveyController from '../../src/backend/controller/surveyController';
import * as storageService from '../../src/backend/modules/database/services/PermissionStorageService';
import * as policies from '../../src/backend/modules/permissions/policies';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import type {PermissionStoredDecision} from '../../src/types/PermissionStorageTypes';
import {cleanupOrphanPermissionState, deleteRootWithPermissionState} from '../../src/backend/modules/permissions/cleanup';
import {getArchivePresentations, savePersonalVisibility} from '../../src/backend/modules/entityArchival';
import * as userService from '../../src/backend/modules/database/services/UserService';
import {deleteEvent, getEventParticipationQuery, getEventRegistrationSourceQuery, getOwnedEventSourceQuery, getRegisteredEventsFor, isRegisteredForEvent} from '../../src/backend/modules/database/services/EventService';
import {checkPermissions, closePermissionPolicyCache, evaluatePermissionBatch, evaluatePermissions} from '../../src/backend/modules/permissions/evaluator';
import {loadPermissionSources} from '../../src/backend/modules/permissions/sources';
import {withPermissionQuery} from '../../src/backend/modules/permissions/query';
import {changeEntityEvent} from '../../src/backend/modules/event/linkage';
import {canBypassDeadlineWithToken} from '../../src/backend/modules/event/registration';
import {retractSavedInvoice} from '../../src/backend/modules/invoice/invoiceOperations';
import {applyEntityAdministrator, entityPermissionKey, evaluateEntities, evaluateSubject, getEntityPermissionQueryScope} from '../../src/backend/modules/permissionEngine';
import {getEntityPropertyPresentation, readEntityAdministratorBaseline} from '../../src/backend/controller/entityAdminController';
import {applyActivityRecommendationOperations, buildLinkedPlanContext, buildPlanRecommendationContext, calculateBaselineRequirement, getActivityRequirementAnalysis, saveGeneratedRecommendations} from '../../src/backend/modules/activity/autoAssignment';
import {collectAssignmentWarnings, toAssignmentCandidate} from '../../src/backend/modules/activity/availability';
import {fingerprintRecommendationContext} from '../../src/backend/modules/activity/recommendationJobs';
import {addActivityRole, assignActivityAssignmentRole, quickAddSlot, unassignActivityAssignmentRole} from '../../src/backend/modules/activity/slots';
import {applyRecommendations, collectRecommendationWarnings, getRecommendations, updateRecommendations} from '../../src/backend/modules/activity/recommendations';
import * as recommendationService from '../../src/backend/modules/database/services/ActivityRecommendationService';
import * as requirementService from '../../src/backend/modules/database/services/ActivityRequirementService';
import {ALL_MASK, PERM} from '../../src/backend/modules/lib/permissions';
import {isUuidIdentity, projectEventParticipants, UUID_IDENTITY_PATTERN} from '../../src/backend/modules/lib/util';
import {sqlIdentityEqual} from '../../src/backend/modules/database/utils/textComparison';
import * as fileCommons from '../../src/backend/modules/lib/fileCommons';
import type {EntityDescriptor, SessionLike} from '../../src/types/PermissionTypes';
import {persistIntegrationProfile, registerEventAttendance} from '../keywords/coreDomainKeywords';
import {closeIntegrationDatabase, initializeIntegrationDatabase} from '../support/database';
import {snapshotMigrationDatabase} from '../support/migrationSnapshot';
import {isProfileReferenceDiscoveryQuery, observeQuery, pauseAfterQuery, requireQueryAttempt} from '../support/queryScheduling';

const migration = new AddNormalizedPermissionStorage1793318400000();
let runner: QueryRunner;
const ciIdentityStorage = [
    {characterSet: 'utf8mb4', collation: 'utf8mb4_general_ci'},
    {characterSet: 'ucs2', collation: 'ucs2_general_ci'},
] as const;
const binaryProfileStorage = (['char', 'varchar'] as const).flatMap(storage => [
    {storage, characterSet: 'utf8mb4', collation: 'utf8mb4_bin'},
    {storage, characterSet: 'ucs2', collation: 'ucs2_bin'},
] as const);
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
type HistoricalIdentityTable = 'profiles' | 'guests' | 'events' | 'activity_plans' | 'packing_lists' | 'drivers_lists' | 'surveys';

/** Retain current production metadata while changing a historical identity's physical storage and actual FKs.
 * Dedicated migration cases below build their own historical prefix; runtime cases need no repeated conversion. */
async function prepareTextIdentity(tableName: HistoricalIdentityTable | readonly HistoricalIdentityTable[], storage: 'char' | 'varchar',
    collation: 'utf8mb4_bin' | 'utf8mb4_general_ci' | 'ucs2_bin' | 'ucs2_general_ci' | 'utf8mb4_uca1400_ai_cs' | 'uca1400_ai_cs' = 'utf8mb4_bin',
    characterSet: 'utf8mb4' | 'ucs2' = 'utf8mb4', legacyTuples = false): Promise<void> {
    await AppDataSource.synchronize(true);
    const tableNames: Array<{name: string}> = await runner.query(`SELECT TABLE_NAME AS name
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
                    AND keysUsed.COLUMN_NAME = 'profile_id'`) as Array<{storage: string; width: number; characterSet: string;
                        collation: string; onDelete: string; onUpdate: string}>;
            expect(physical).toHaveLength(2);
            const physicalCollation = collation === 'uca1400_ai_cs' ? `${characterSet}_${collation}` : collation;
            for (const column of physical) expect({...column, width: Number(column.width)})
                .toEqual({storage, width: 36, characterSet, collation: physicalCollation, onDelete: 'CASCADE', onUpdate: 'CASCADE'});
        }
    }
    if (legacyTuples) for (const tableName of ['entity_admin_assignments', 'entity_permissions']) {
        const table = tables.find(table => table.name === tableName)!;
        for (const name of ['entity_type', 'entity_id']) {
            const column = table.findColumnByName(name)!;
            const changed = column.clone();
            changed.charset = characterSet;
            changed.collation = collation;
            await runner.changeColumn(table, column, changed);
        }
    }
}

/** Persist deliberate physical policy fixtures through the real compiler and current row shape. */
async function setPolicyCells(kind: 'audience' | 'group', id: number | string, cells: readonly PermissionStoredDecision[]) {
    const entity = kind === 'audience' ? PermissionAudiencePolicy : PermissionGroup;
    const repository = AppDataSource.getRepository<PermissionAudiencePolicy | PermissionGroup>(entity);
    const row = await repository.findOneByOrFail({id: id as never});
    await repository.update(id as never, {policyData: inlinePolicyData(row.resourceType, cells)});
}

/** Exercise actual supported case-sensitive/accent-insensitive storage without substituting database comparisons. */
async function findAiCsCollation() {
    const allowed = ['utf8mb4_uca1400_ai_cs', 'uca1400_ai_cs'] as const;
    const available = await runner.query(`SELECT COLLATION_NAME AS name FROM information_schema.COLLATIONS
        WHERE COLLATION_NAME IN (?, ?)`, [...allowed]) as Array<{name: string}>;
    return allowed.find(name => available.some(row => row.name === name));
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
        .getRawOne<{profileId: string; resourceId: string}>();
}

/** Seed the same retained Profile/FK spelling for independent normalized and legacy contracts. */
async function createBinaryProfileFixture(encoding: (typeof binaryProfileStorage)[number], legacyTuples: boolean,
    textRoots: readonly HistoricalIdentityTable[] = []) {
    await prepareTextIdentity(['profiles', ...textRoots], encoding.storage, encoding.collation, encoding.characterSet, legacyTuples);
    const owner = await persistIntegrationProfile();
    const canonicalId = `abcdef${owner.id.slice(6)}`;
    const profileId = canonicalId.toUpperCase();
    await AppDataSource.getRepository(Profile).update(owner.id, {id: profileId});
    owner.id = canonicalId;
    const root = await AppDataSource.getRepository(PackingList).save({id: `abcdef${randomUUID().slice(6)}`,
        title: 'Historical Profile identity runtime', owner: {id: profileId}});
    return {owner, profileId, root, resource: {resourceType: 'packing' as const, resourceId: root.id}};
}

/** Retain a real Activity Root and its cascaded slot/role/assignment FKs under historical text storage. */
async function createRetainedActivityFixture(
    collation: 'utf8mb4_bin' | 'utf8mb4_general_ci' | 'ucs2_bin' | 'ucs2_general_ci' = 'utf8mb4_bin',
    characterSet: 'utf8mb4' | 'ucs2' = 'utf8mb4',
) {
    await prepareTextIdentity('activity_plans', 'varchar', collation, characterSet);
    const owner = await persistIntegrationProfile();
    const participant = await persistIntegrationProfile();
    const eventId = await eventService.createEventTx(owner.id, {title: 'Activity physical-source Event', startDate: '2027-06-01', endDate: '2027-06-03'});
    await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
    const candidateId = 'abcdef00-0000-4000-8000-000000000055';
    const random = vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValueOnce(candidateId);
    let planId: string;
    try {
        planId = await activityService.createActivityPlanTx(owner.id, 'Retained Activity source', '', '2027-06-01', '2027-06-03', [
            {title: 'Saved commitment', day: '2027-06-01', pos: 0, startTime: '09:00', endTime: '10:00', maxAssignees: 1},
            {title: 'Proposed commitment', day: '2027-06-02', pos: 1, startTime: '09:00', endTime: '10:00', maxAssignees: 1},
        ], eventId);
    } finally {
        random.mockRestore();
    }
    const slots = await activityService.getActivitySlotsFlat(planId);
    const physicalId = planId.toUpperCase();
    await getRootRepository(AppDataSource.manager, 'activity').update(planId, {id: physicalId});
    await assignActivityAssignmentRole(slots[0].id, participant.id);
    // The role list deliberately excludes the automatic default signup role.
    // Seed a real named role so the source comparison proves that list is populated.
    const plan = await activityService.getActivityPlanById(physicalId);
    const [role] = await addActivityRole(plan!, {name: 'Setup lead'});
    return {owner, participant, planId, physicalId, slots, role, eventId, session: {profile: owner, auth: {user: owner.user!}} satisfies SessionLike};
}

/** Check real Activity name projections against the retained Profile FK before exposing a joined person. */
async function assertActivityProfileProjectionScopes(owner: Profile, storedProfileId: string, expectedProfileId: string, valid: boolean): Promise<void> {
    const planId = await activityService.createActivityPlanTx(owner.id, 'Activity Profile projection', '', '2027-06-01', '2027-06-03', [
        {title: 'Profile projection slot', day: '2027-06-01', pos: 0, startTime: '09:00', endTime: '10:00', maxAssignees: 1},
    ]);
    try {
        const [slot] = await activityService.getActivitySlotsFlat(planId);
        const recommendation = await AppDataSource.getRepository(ActivityAssignmentRecommendation).save({entity: {id: planId},
            item: {id: slot.id}, profile: {id: storedProfileId}, status: 'PENDING', operation: 'ASSIGN'});
        const override = await AppDataSource.getRepository(ActivityPlanRequirementOverride).save({entity: {id: planId},
            profile: {id: storedProfileId}, requiredShifts: 1});
        expect(await AppDataSource.getRepository(ActivityAssignmentRecommendation).createQueryBuilder('recommendation')
            .select('recommendation.profile_id', 'profileId').where({id: recommendation.id}).getRawOne())
            .toEqual({profileId: storedProfileId});
        const before = await snapshotMigrationDatabase(runner);
        if (valid) {
            expect(await recommendationService.getRecommendations(planId)).toEqual([expect.objectContaining({id: recommendation.id,
                profileId: storedProfileId, profile: expect.objectContaining({id: expectedProfileId})})]);
            expect((await recommendationService.getRecommendationsForPlans([planId])).map(row => row.id)).toEqual([recommendation.id]);
            expect((await requirementService.getRequirementConfiguration(planId))?.overrides)
                .toEqual([expect.objectContaining({id: override.id, profileId: storedProfileId,
                    profile: expect.objectContaining({id: expectedProfileId})})]);
            expect((await requirementService.getRequirementPage(planId, 'overrides', 1)).overrides.map(row => row.id)).toEqual([override.id]);
        } else {
            for (const read of [() => recommendationService.getRecommendations(planId),
                () => recommendationService.getRecommendationsForPlans([planId]),
                () => requirementService.getRequirementConfiguration(planId),
                () => requirementService.getRequirementPage(planId, 'overrides', 1)]) {
                await expect(read()).rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
            }
        }
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    } finally {
        await activityService.deleteActivityPlan(planId);
    }
}

/** Exercise the finite already-loaded Guest contact paths on the caller's existing retained CI schema. */
async function assertGuestContactProjectionScopes(owner: Profile): Promise<void> {
    const guest = await userService.createGuest('Scoped Guest contact', 'scoped-guest@example.test');
    const guestId = 'abcdef00-0000-4000-8000-000000000070';
    const profiles = AppDataSource.getRepository(Profile);
    await AppDataSource.getRepository(Guest).update(guest.id, {id: guestId});
    const profileId = guest.profile.id;
    const eventId = await eventService.createEventTx(owner.id, {title: 'Guest contact identity source',
        startDate: '2027-06-01', endDate: '2027-06-03'});
    let grantId: number | undefined;
    try {
        const registrationId = await eventService.register(eventId, '2027-06-01', '2027-06-03', profileId);
        const poolId = await invoiceService.createPool(eventId, 'Guest contact projections', undefined, 'EQUAL', false, true, true);
        const invoice = await invoiceService.saveInvoice({pool: {id: poolId}, registration: {id: registrationId},
            amount: '3.00', status: 'NEW'}, runner.manager);
        const recorded = await invoiceService.saveInvoice({pool: {id: poolId}, registration: null, recordedByProfile: {id: profileId},
            recordedByName: 'Guest recorder audit snapshot', amount: '2.00', status: 'APPROVED'}, runner.manager);
        const share = await AppDataSource.getRepository(EventInvoiceShare).save({pool: {id: poolId}, registration: {id: registrationId},
            baseShareAmount: 3, shareAmount: 3});
        await admin.addAdmin('event', eventId, profileId, 0, owner.user!.id);
        grantId = (await AppDataSource.getRepository(EntityAdminAssignment).findOneByOrFail({entityType: 'event', entityId: eventId,
            profile: {id: profileId}})).id;
        for (const storedGuestId of ['á' + guestId.slice(1), guestId.toUpperCase(), null]) {
            await profiles.update(profileId, {guest: storedGuestId === null ? null : {id: storedGuestId}});
            expect(await profiles.createQueryBuilder('storedProfile').select('storedProfile.guest_id', 'guestId')
                .where({id: profileId}).getRawOne()).toEqual({guestId: storedGuestId});
            const before = await snapshotMigrationDatabase(runner);
            if (storedGuestId?.startsWith('á')) {
                const failure = {name: 'ProfileReferenceScopeError', reason: 'ambiguous-owner'};
                await expect(eventService.getEventParticipantRows(eventId)).rejects.toMatchObject(failure);
                await expect(invoiceService.getProfile(profileId, runner.manager)).rejects.toMatchObject(failure);
                await expect(invoiceService.getInvoiceWithRegistration(poolId, invoice.id)).rejects.toMatchObject(failure);
                await expect(invoiceService.getInvoiceWithRegistration(poolId, recorded.id)).rejects.toMatchObject(failure);
                await expect(invoiceService.getShareWithRegistration(poolId, share.id)).rejects.toMatchObject(failure);
                await expect(admin.listAdmins('event', eventId)).rejects.toMatchObject(failure);
            } else {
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
                const grants = await admin.listAdmins('event', eventId);
                expect(grants.map(grant => grant.id)).toEqual([grantId]);
                expect(grants[0].profile.guest?.id ?? null).toBe(expectedGuestId);
            }
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);

        }
    } finally {
        if (grantId !== undefined) await AppDataSource.getRepository(EntityAdminAssignment).delete(grantId);
        await eventService.deleteEvent(eventId);
        await profiles.delete(profileId);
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

/** Compare real legacy single/batch admission, including visibility of an uncommitted participant mask. */
async function expectLegacyParticipantMask(entity: EntityDescriptor, session: SessionLike, policyId: number, allowed: boolean): Promise<void> {
    const repository = AppDataSource.getRepository(EntityPermissions);
    const mask = PERM.EDIT_META | PERM.ACCESS_VIEW;
    /** The engine owns membership and mask combination; the fixture supplies the expected identity outcome. */
    async function assertViews(manager?: EntityManager): Promise<void> {
        await expectLegacyMask(entity, session, allowed ? mask : 0, manager);
    }
    try {
        await repository.update(policyId, {perms: mask});
        await assertViews();
        // A committed zero and pending nonzero distinguish the supplied manager
        // from an accidental read through the global connection in either path.
        await repository.update(policyId, {perms: 0});
        await AppDataSource.transaction('REPEATABLE READ', async manager => {
            await manager.getRepository(EntityPermissions).update(policyId, {perms: mask});
            await assertViews(manager);
            await manager.getRepository(EntityPermissions).update(policyId, {perms: 0});
        });
    } finally {
        await repository.update(policyId, {perms: 0});
    }
}

/** Assert the same existing mask owner through actual single and batched callers. */
async function expectLegacyMask(entity: EntityDescriptor, session: SessionLike, mask: number, manager?: EntityManager): Promise<void> {
    const single = await evaluateSubject({kind: 'entity', entity}, session, undefined, manager);
    const batch = await evaluateEntities([entity], session, manager);
    expect(single.mask).toBe(mask);
    expect(batch.get(entityPermissionKey(entity.entityType, entity.entityId))?.mask).toBe(mask);
}

/** Exercise the actual legacy readers whose new case fallback must not borrow another physical Profile.
 * Both raw identities remain legitimate legacy inputs; only their cross-case fallback is refused. */
async function assertAmbiguousProfilePositiveSources(left: string, right: string): Promise<void> {
    const owner = await persistIntegrationProfile();
    const event = await AppDataSource.getRepository(Event).save({id: randomUUID(), title: 'Exact registration source',
        owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
    const registration = await AppDataSource.getRepository(EventRegistration).save({event: {id: event.id}, profile: {id: left},
        arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
    const locals = [];
    for (const model of localParticipationCases) locals.push({model, fixture: await createLocalParticipation(model, owner.id, left)});
    const packing = locals.find(({model}) => model.type === 'packing')!.fixture;
    await AppDataSource.getRepository(PackingList).update(packing.reference.id, {event: {id: event.id}});
    const grant = await AppDataSource.getRepository(EntityAdminAssignment).save({entityType: 'packing', entityId: packing.reference.id,
        profile: {id: left}, perms: PERM.EDIT_META, createdBy: owner.user!.id});
    const preference = await AppDataSource.getRepository(EntityVisibilityPreference).save({entityType: 'packing', entityId: packing.reference.id,
        profile: {id: left}, visibility: 'HIDDEN'});
    const descriptor = {entityType: 'packing', entityId: packing.reference.id, ownerId: owner.id, eventId: event.id} as const;
    for (const [own, peer] of [[left, right], [right, left]] as const) {
        // These are deliberate historical fixtures, not writes admitted through
        // the normalized Save, which already refuses the ambiguous namespace.
        await AppDataSource.getRepository(EventRegistration).update(registration.id, {profile: {id: own}});
        await AppDataSource.getRepository(EntityAdminAssignment).update(grant.id, {profile: {id: own}});
        for (const {model, fixture} of locals) {
            await fixture.source.update(fixture.member.id, {profile: {id: own}});
            const ownQuery = model.query(own);
            const peerQuery = model.query(peer);
            expect(await ownQuery.andWhere(`${ownQuery.alias}.id = :id`, {id: fixture.reference.id}).getCount()).toBe(1);
            expect(await peerQuery.andWhere(`${peerQuery.alias}.id = :id`, {id: fixture.reference.id}).getCount()).toBe(0);
        }
        if (own === right) {
            // A real raw membership permits this actor's own private choice,
            // never an existing case-different Profile's retained preference.
            const retained = await AppDataSource.getRepository(EntityVisibilityPreference).findOneByOrFail({id: preference.id});
            await expect(withLockedArchiveTarget(packing.reference, (manager, context) =>
                savePersonalVisibility(own, packing.reference, 'shown', manager, context)))
                .rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
            expect(await AppDataSource.getRepository(EntityVisibilityPreference).findOneByOrFail({id: preference.id})).toEqual(retained);
        }
        await AppDataSource.getRepository(EntityVisibilityPreference).update(preference.id, {profile: {id: own}});
        expect(await isRegisteredForEvent(own, event.id)).toBe(true);
        expect(await isRegisteredForEvent(peer, event.id)).toBe(false);
        expect(await eventService.getRegistrationFor(own, event.id)).toMatchObject({id: registration.id});
        expect(await eventService.getRegistrationFor(peer, event.id)).toBeNull();
        expect(await admin.getProfilePerms('packing', packing.reference.id, own)).toBe(PERM.EDIT_META);
        expect(await admin.getProfilePerms('packing', packing.reference.id, peer)).toBe(0);
        const retainedGrant = await AppDataSource.getRepository(EntityAdminAssignment).findOneByOrFail({id: grant.id});
        await expect(admin.updateAdminPerms('packing', packing.reference.id, peer, 0))
            .rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
        await expect(admin.removeAdmin('packing', packing.reference.id, peer))
            .rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
        expect(await AppDataSource.getRepository(EntityAdminAssignment).findOneByOrFail({id: grant.id})).toEqual(retainedGrant);
        expect(await admin.getEntityPermissionInputs([descriptor], own)).toMatchObject({individual: [{id: grant.id}],
            registrations: [{id: registration.id}], ownedEvents: []});
        expect(await admin.getEntityPermissionInputs([descriptor], peer)).toMatchObject({individual: [], registrations: [], ownedEvents: []});
        expect(await admin.createManagedEntityQuery(AppDataSource.getRepository(PackingList), 'packing', peer)
            .andWhere({id: packing.reference.id}).getExists()).toBe(false);
        expect(await userService.isOverviewMember(peer, packing.reference, AppDataSource.manager)).toBe(false);
        expect(await userService.getVisibilityPreferences(own, [packing.reference]))
            .toEqual(new Map([[`packing:${packing.reference.id}`, 'hidden']]));
        expect(await userService.getVisibilityPreferences(peer, [packing.reference])).toEqual(new Map());
        const [page] = await userService.getOverviewPages(peer, [{collection: 'participant', region: 'main', type: 'all',
            q: '', page: 1, childPage: 1}]);
        expect(page).toMatchObject({items: [], collectionTotal: 0, cardTotal: 0});
        await expect(withLockedArchiveTarget(packing.reference, (manager, context) =>
            savePersonalVisibility(peer, packing.reference, 'shown', manager, context))).rejects.toMatchObject({status: 403});
    }
    // Ownership is a separate legacy participation alternative. No registration
    // may mask a borrowed owner reference at a different actual Event.
    for (const [own, peer] of [[left, right], [right, left]] as const) {
        await AppDataSource.getRepository(Event).update(event.id, {owner: {id: own}});
        await AppDataSource.getRepository(EventRegistration).delete(registration.id);
        expect(await isRegisteredForEvent(own, event.id)).toBe(true);
        expect(await isRegisteredForEvent(peer, event.id)).toBe(false);
    }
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

    it.each(binaryProfileStorage.filter(encoding => encoding.storage === 'varchar'))(
        'uses retained $characterSet List keys through actual detail, order, duplicate and item creation callers', async encoding => {
            await prepareTextIdentity(['packing_lists', 'drivers_lists'], 'varchar', encoding.collation, encoding.characterSet);
            const owner = await persistIntegrationProfile();
            const participant = await persistIntegrationProfile();
            const session = {profile: owner, auth: {user: owner.user!}} satisfies SessionLike;
            for (const model of listIdentityCases) {
                const logicalId = 'abcdef' + randomUUID().slice(6);
                const physicalId = logicalId.toUpperCase();
                const rootValues = {id: physicalId, title: 'Retained physical List source', owner: {id: owner.id}};
                await getRootRepository(AppDataSource.manager, model.type).save(rootValues);
                const items = await AppDataSource.getRepository<PackingItem | DriversItem>(model.item).save([
                    {id: randomUUID(), entity: {id: physicalId}, profile: {id: owner.id}, title: 'First stored item', pos: 2, maxAssignees: 3},
                    {id: randomUUID(), entity: {id: physicalId}, profile: {id: owner.id}, title: 'Last stored item', pos: 9, maxAssignees: 3},
                ]);
                await AppDataSource.getRepository<PackingAssignment | DriversAssignment>(model.assignment).save({
                    entity: {id: physicalId}, item: {id: items[0].id}, profile: {id: participant.id},
                });

                // Each public caller resolves the URL once. Its downstream item
                // evidence must still use that stored key on binary FK columns.
                const read = model.type === 'packing' ? packingController.readPackingList : driversController.readDriversList;
                const view = await read(logicalId, session);
                expect(view.data.id).toBe(physicalId);
                expect(view.data.items.map(item => ({id: item.id, position: item.position, assignedCount: item.assignedCount})))
                    .toEqual([{id: items[0].id, position: 2, assignedCount: 1}, {id: items[1].id, position: 9, assignedCount: 0}]);
                const baseline = model.type === 'packing'
                    ? await packingController.readPackingItemOrderBaseline(logicalId, session)
                    : await driversController.readDriversItemOrderBaseline(logicalId, session);
                expect(baseline.items).toEqual(items.map(item => ({id: item.id, position: item.pos})));
                if (model.type === 'packing') {
                    const duplicate = await packingController.readPackingDuplicate(logicalId, session);
                    expect(duplicate.items.map(item => item.title)).toEqual(['First stored item', 'Last stored item']);
                }

                // Native creation must use both the physical parent FK and its
                // current maximum before an actual reviewed reorder can follow.
                const body = {title: 'Added through canonical URL', description: null, maxAssignees: 3, requiredByAll: false};
                const added = model.type === 'packing'
                    ? await packingController.createPackingItem(logicalId, body, session)
                    : await driversController.createDriversItem(logicalId, body, session);
                const addedRow = await AppDataSource.getRepository<PackingItem | DriversItem>(model.item).findOneByOrFail({id: added.id});
                expect(addedRow).toMatchObject({entityId: physicalId, pos: 10});
                const current = model.type === 'packing'
                    ? await packingController.readPackingItemOrderBaseline(logicalId, session)
                    : await driversController.readDriversItemOrderBaseline(logicalId, session);
                const order = {itemIds: [added.id, items[1].id, items[0].id]};
                const result = model.type === 'packing'
                    ? await packingController.reorderPackingItems(logicalId, order, current.orderToken, session)
                    : await driversController.reorderDriversItems(logicalId, order, current.orderToken, session);
                expect(result).toEqual({changed: true});
                expect((await read(logicalId, session)).data.items.map(item => ({id: item.id, position: item.position})))
                    .toEqual(order.itemIds.map((id, position) => ({id, position})));
            }
        }, 60_000);

    it.each(binaryProfileStorage.filter(encoding => encoding.storage === 'varchar'))(
        'assembles actual $characterSet recommendation contexts without mutating stored warning references', async encoding => {
            await prepareTextIdentity(['profiles', 'events', 'activity_plans'], 'varchar', encoding.collation, encoding.characterSet);
            const owner = await persistIntegrationProfile();
            const participant = await persistIntegrationProfile();
            const profileId = ('abcdef' + randomUUID().slice(6)).toUpperCase();
            await AppDataSource.getRepository(Profile).update(participant.id, {id: profileId});
            participant.id = profileId;
            const eventId = await eventService.createEventTx(owner.id, {title: 'Actual assembly Event', startDate: '2027-06-01', endDate: '2027-06-03'});
            const eventPhysical = ('abcdef' + randomUUID().slice(6)).toUpperCase();
            await AppDataSource.getRepository(Event).update(eventId, {id: eventPhysical});
            await registerEventAttendance(eventPhysical, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            const localId = await activityService.createActivityPlanTx(owner.id, 'Local assembly source', '', '2027-06-01', '2027-06-03', [
                {title: 'Local commitment', day: '2027-06-01', pos: 0, startTime: '09:00', endTime: '10:00', maxAssignees: 2},
            ], eventPhysical);
            const siblingId = await activityService.createActivityPlanTx(owner.id, 'Foreign assembly source', '', '2027-06-01', '2027-06-03', [
                {title: 'Foreign commitment', day: '2027-06-01', pos: 0, startTime: '09:30', endTime: '10:30', maxAssignees: 2},
                {title: 'Foreign source', day: '2027-06-02', pos: 0, startTime: '12:00', endTime: '13:00', maxAssignees: 2},
            ], eventPhysical);
            const localPhysical = localId.toUpperCase();
            const siblingPhysical = siblingId.toUpperCase();
            const plans = getRootRepository(AppDataSource.manager, 'activity');
            await plans.update(localId, {id: localPhysical});
            await plans.update(siblingId, {id: siblingPhysical});
            const [slot] = await activityService.getActivitySlotsFlat(localPhysical);
            const foreignSlots = await activityService.getActivitySlotsFlat(siblingPhysical);
            await assignActivityAssignmentRole(slot.id, profileId);
            const plan = (await activityService.getActivityPlanById(localPhysical))!;
            const [role] = await addActivityRole(plan, {name: 'Actual named assembly role'});
            await activityService.addActivitySlotRoles(slot.id, [role.id]);
            await assignActivityAssignmentRole(slot.id, profileId, role.title);
            const foreign = await AppDataSource.getRepository(ActivityAssignment).save({
                entity: {id: siblingPhysical}, item: {id: foreignSlots[0].id}, profile: {id: profileId},
            });
            const proposal = await AppDataSource.getRepository(ActivityAssignmentRecommendation).save({
                entity: {id: siblingPhysical}, item: {id: foreignSlots[0].id}, sourceItem: {id: foreignSlots[1].id},
                profile: {id: profileId}, status: 'PENDING', operation: 'REASSIGN', manual: true,
            });
            const localProposal = await AppDataSource.getRepository(ActivityAssignmentRecommendation).save({
                entity: {id: localPhysical}, item: {id: slot.id}, profile: {id: profileId}, status: 'REJECTED', operation: 'ASSIGN',
            });
            const loadedRecommendations = await recommendationService.getRecommendations(localPhysical);
            const before = await snapshotMigrationDatabase(runner);
            const participantKey = `profile:${profileId.toLowerCase()}`;

            // These are the actual DBAL/feature assemblers previously replaced
            // by unit mocks. Native child UUIDs retain their database spelling;
            // text Root/Profile/Event references preserve their real casing.
            const linked = await buildLinkedPlanContext(plan, runner.manager);
            expect(linked.plans.map(row => row.id)).toEqual([siblingPhysical]);
            const warning = collectAssignmentWarnings(toAssignmentCandidate(slot), {profileId: profileId.toLowerCase()},
                linked.commitments[participantKey]).find(row => row.type === 'overlap')!;
            expect(warning.conflicts).toEqual([foreignSlots[0].id, foreignSlots[0].id]);
            expect(warning.overlapDetails![1]).toMatchObject({id: foreignSlots[0].id, planId: siblingPhysical,
                recommendationId: proposal.id, sourceItemId: foreignSlots[1].id});
            const context = await buildPlanRecommendationContext(localId, loadedRecommendations);
            expect(context.existingAssignments[participantKey][0].id).toBe(slot.id);
            expect(context.slots[0].id).toBe(slot.id);
            expect(context.participants[0]).toMatchObject({profileId: profileId.toLowerCase(), roleIds: [role.id]});
            expect(context.linkedPlans!.plans[0].id).toBe(siblingPhysical.toLowerCase());
            expect(context.linkedPlans!.commitments[participantKey][1]).toMatchObject({id: foreignSlots[0].id,
                planId: siblingPhysical.toLowerCase(), recommendationId: proposal.id, sourceItemId: foreignSlots[1].id});
            expect(linked.commitments[participantKey][1].planId).toBe(siblingPhysical);
            expect(plan.id).toBe(localPhysical);
            expect(slot.entityId).toBe(localPhysical);
            expect(context.existingAssignments[participantKey][0]).not.toBe(slot);
            expect(context.existingRecommendations![0]).not.toBe(loadedRecommendations[0]);
            expect(context.existingRecommendations![0]).toMatchObject({profileId: profileId.toLowerCase(), itemId: slot.id});
            expect(context.existingRecommendations![0]).not.toHaveProperty('id');
            expect(loadedRecommendations[0]).toMatchObject({id: localProposal.id, profile: {id: profileId}, item: {id: slot.id}});
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);

            // Re-express retained source UUIDs through actual FK cascades. The
            // newly captured calculation has the same logical fingerprint.
            const fingerprint = fingerprintRecommendationContext(context);
            await plans.update(localPhysical, {id: localPhysical.toLowerCase()});
            await plans.update(siblingPhysical, {id: siblingPhysical.toLowerCase()});
            await AppDataSource.getRepository(Event).update(eventPhysical, {id: eventPhysical.toLowerCase()});
            await AppDataSource.getRepository(Profile).update(profileId, {id: profileId.toLowerCase()});
            expect(fingerprintRecommendationContext(await buildPlanRecommendationContext(localId))).toBe(fingerprint);
            expect(context.linkedPlans!.commitments[participantKey][1].planId).toBe(siblingPhysical.toLowerCase());
            expect((await AppDataSource.getRepository(ActivityAssignment).findOneByOrFail({id: foreign.id})).entityId)
                .toBe(siblingPhysical.toLowerCase());

            // Another sibling may contain ambiguous people outside the local
            // civil-day window. Those Profiles never enter local commitments.
            const unusedFirst = await persistIntegrationProfile();
            const unusedSecond = await persistIntegrationProfile();
            const unused = 'abcdef' + randomUUID().slice(6);
            await AppDataSource.getRepository(Profile).update(unusedFirst.id, {id: unused.toUpperCase()});
            await AppDataSource.getRepository(Profile).update(unusedSecond.id, {id: 'AbCdEf' + unused.slice(6)});
            const outsideId = await activityService.createActivityPlanTx(owner.id, 'Out-of-range sibling source', '', '2027-06-10', '2027-06-11', [
                {title: 'Unused foreign commitment', day: '2027-06-10', pos: 0, maxAssignees: 2},
            ], eventPhysical.toLowerCase());
            const [outside] = await activityService.getActivitySlotsFlat(outsideId);
            await AppDataSource.getRepository(ActivityAssignment).save({entity: {id: outsideId}, item: {id: outside.id}, profile: {id: unused.toUpperCase()}});
            await AppDataSource.getRepository(ActivityAssignmentRecommendation).save({entity: {id: outsideId}, item: {id: outside.id},
                profile: {id: unused.toUpperCase()}, status: 'PENDING', operation: 'ASSIGN'});
            const guarded = await snapshotMigrationDatabase(runner);
            const currentPlan = (await activityService.getActivityPlanById(localId))!;
            expect((await buildLinkedPlanContext(currentPlan)).commitments[participantKey]).toHaveLength(2);
            expect((await buildPlanRecommendationContext(localId)).linkedPlans!.commitments[participantKey]).toHaveLength(2);
            expect(await snapshotMigrationDatabase(runner)).toEqual(guarded);
        }, 120_000);

    it.each(binaryProfileStorage.filter(encoding => encoding.storage === 'varchar'))(
        'preserves actual $characterSet Activity actor rows and refuses ambiguous allocation Profile groups', async encoding => {
            await prepareTextIdentity('profiles', 'varchar', encoding.collation, encoding.characterSet);
            const owner = await persistIntegrationProfile();
            const first = await persistIntegrationProfile();
            const second = await persistIntegrationProfile();
            expect(first.user!.id).not.toBe(second.user!.id);
            const canonical = 'abcdef' + randomUUID().slice(6);
            const upper = canonical.toUpperCase();
            const mixed = 'AbCdEf' + canonical.slice(6);
            const profiles = AppDataSource.getRepository(Profile);
            await profiles.update(first.id, {id: upper});
            await profiles.update(second.id, {id: mixed});
            first.id = upper;
            second.id = mixed;
            const planId = await activityService.createActivityPlanTx(owner.id, 'Scoped Activity Profile identity', '', '2027-06-01', '2027-06-03', [
                {title: 'Profile-owned commitment', day: '2027-06-01', pos: 0, startTime: '09:00', endTime: '10:00', maxAssignees: 4},
            ]);
            const [slot] = await activityService.getActivitySlotsFlat(planId);
            await assignActivityAssignmentRole(slot.id, upper);
            const assignments = AppDataSource.getRepository(ActivityAssignment);
            const firstAssignment = await assignments.findOneByOrFail({item: {id: slot.id}, profile: {id: upper}});
            // This is retained exact legacy authority, independent of the
            // signup source. Current grant creation correctly refuses ambiguity.
            await AppDataSource.getRepository(EntityAdminAssignment).save({entityType: 'activity', entityId: planId,
                profile: {id: mixed}, perms: PERM.ACCESS_VIEW, createdBy: owner.user!.id});
            const secondSession = {profile: second, auth: {user: second.user!}} satisfies SessionLike;
            const before = await snapshotMigrationDatabase(runner);
            await expect(activityController.setActivityAssignment(planId, slot.id, {assigned: false}, secondSession))
                .rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
            for (const read of [() => activityService.getParticipantAssignmentsWithSlots(planId),
                () => activityService.getParticipantRolesForPlan(planId), () => buildPlanRecommendationContext(planId)]) {
                await expect(read()).rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
            }
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);

            expect(await userService.resolveProfileReferenceIds([upper, mixed], runner.manager))
                .toEqual(new Map([[upper, upper], [mixed, mixed]]));
            await expect(activityService.writeAssignmentChanges(runner.manager, planId, [firstAssignment.id],
                [{itemId: slot.id, profileId: canonical, roleId: 0}]))
                .rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);

            // The supported no-fingerprint generation API must not borrow
            // another physical person's rejection memory for its output key.
            const memoryRepo = AppDataSource.getRepository(ActivityAssignmentRecommendation);
            const memory = await memoryRepo.save({entity: {id: planId}, item: {id: slot.id}, profile: {id: upper},
                status: 'REJECTED', operation: 'ASSIGN', hidden: true});
            const memoryState = await snapshotMigrationDatabase(runner);
            await expect(saveGeneratedRecommendations(planId, [{itemId: slot.id, profileId: mixed, operation: 'ASSIGN'}]))
                .rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
            expect(await snapshotMigrationDatabase(runner)).toEqual(memoryState);
            await memoryRepo.delete(memory.id);

            // A real exact row must win even while a peer spelling is present.
            // The original first commitment remains untouched by the actor's removal.
            const secondAssignment = await assignments.save({entity: {id: planId}, item: {id: slot.id}, profile: {id: mixed}});
            await activityController.setActivityAssignment(planId, slot.id, {assigned: false}, secondSession);
            expect(await assignments.existsBy({id: secondAssignment.id})).toBe(false);
            expect(await assignments.findOneByOrFail({id: firstAssignment.id})).toMatchObject({profileId: upper});

            // A peer signup may be displayed, but is never the current actor's
            // self marker. Exact signups remain marked while both people exist.
            for (const type of ['packing', 'drivers'] as const) {
                const listId = randomUUID();
                await getRootRepository(AppDataSource.manager, type).save({id: listId, title: 'Scoped self marker', owner: {id: owner.id}});
                const itemId = randomUUID();
                if (type === 'packing') await packingService.createPackingItem(listId, {id: itemId, title: 'Peer item', maxAssignees: 4}, owner.id);
                else await driverService.createDriversItem(listId, owner.id, {id: itemId, title: 'Peer ride', maxAssignees: 4});
                await AppDataSource.getRepository(EntityAdminAssignment).save({entityType: type, entityId: listId,
                    profile: {id: mixed}, perms: PERM.ACCESS_VIEW, createdBy: owner.user!.id});
                const saveSignup = (profileId: string) => type === 'packing'
                    ? AppDataSource.getRepository(PackingAssignment).save({entity: {id: listId}, item: {id: itemId}, profile: {id: profileId}})
                    : AppDataSource.getRepository(DriversAssignment).save({entity: {id: listId}, item: {id: itemId}, profile: {id: profileId}});
                const readList = () => type === 'packing' ? packingController.readPackingList(listId, secondSession)
                    : driversController.readDriversList(listId, secondSession);
                await saveSignup(upper);
                const peerState = await snapshotMigrationDatabase(runner);
                expect((await readList()).data.items[0]).toMatchObject({selfAssigned: false, assignedCount: 1});
                expect(await snapshotMigrationDatabase(runner)).toEqual(peerState);
                await saveSignup(mixed);
                const exactState = await snapshotMigrationDatabase(runner);
                expect((await readList()).data.items[0]).toMatchObject({selfAssigned: true, assignedCount: 2});
                expect(await snapshotMigrationDatabase(runner)).toEqual(exactState);
            }

            // Removing the companion makes the case-only fallback unambiguous.
            // Another, unreferenced ambiguous namespace must not block this source.
            await profiles.delete(mixed);
            const unrelatedFirst = await persistIntegrationProfile();
            const unrelatedSecond = await persistIntegrationProfile();
            const unrelated = 'abcdef' + randomUUID().slice(6);
            await profiles.update(unrelatedFirst.id, {id: unrelated.toUpperCase()});
            await profiles.update(unrelatedSecond.id, {id: 'AbCdEf' + unrelated.slice(6)});
            expect(await activityService.getParticipantAssignmentsWithSlots(planId))
                .toEqual({[`profile:${canonical}`]: [expect.objectContaining({id: slot.id})]});
            expect(await userService.getProfilesByIds([canonical])).toEqual([{id: upper, name: first.name}]);
            const workspace = await getRecommendations(planId, {profile: owner, auth: {user: owner.user!}}, false);
            expect(workspace.participantOptions).toEqual([expect.objectContaining({profileId: upper, label: first.name})]);

            // Unrelated ambiguous rejection history is not an output source.
            // A healthy requested Profile retains the original generation path.
            const unrelatedMemory = await memoryRepo.save({entity: {id: planId}, item: {id: slot.id},
                profile: {id: 'AbCdEf' + unrelated.slice(6)}, status: 'REJECTED', operation: 'ASSIGN', hidden: true});
            const originalMemory = await memoryRepo.findOneByOrFail({id: unrelatedMemory.id});
            await saveGeneratedRecommendations(planId, [{itemId: slot.id, profileId: canonical, operation: 'ASSIGN'}]);
            expect(await memoryRepo.findOneByOrFail({id: unrelatedMemory.id})).toEqual(originalMemory);
            const scopedMemory = await recommendationService.getRecommendations(planId);
            expect(scopedMemory).toContainEqual(expect.objectContaining({profileId: upper, status: 'PENDING'}));
            await memoryRepo.delete(scopedMemory.map(row => row.id));

            // Reviewed saves must not borrow the peer's Event registration.
            const eventId = await eventService.createEventTx(owner.id, {title: 'Scoped review Event', startDate: '2027-06-01', endDate: '2027-06-03'});
            await getRootRepository(AppDataSource.manager, 'activity').update(planId, {event: {id: eventId}} as ObjectLiteral);
            const registration = await AppDataSource.getRepository(EventRegistration).save({event: {id: eventId},
                profile: {id: unrelated.toUpperCase()}, arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            const peer = 'AbCdEf' + unrelated.slice(6);
            const active = {itemId: slot.id, profileId: peer, status: 'PENDING' as const, operation: 'ASSIGN' as const};
            const preserved = await snapshotMigrationDatabase(runner);
            await expect(updateRecommendations(planId, {recommendations: [active]}))
                .rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
            await expect(collectRecommendationWarnings(planId, [active], false, runner.manager))
                .rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
            const absentSlot = randomUUID();
            await expect(collectRecommendationWarnings(planId, [{...active, itemId: absentSlot}], false, runner.manager))
                .rejects.toThrow(`Slot ${absentSlot} not found for recommendation warnings`);
            expect(await snapshotMigrationDatabase(runner)).toEqual(preserved);

            // A real fulfilled candidate would normally become APPLIED. An
            // independently consumed ambiguous Profile must refuse before that
            // maintenance batch changes any saved status or row.
            await AppDataSource.getRepository(EventRegistration).delete(registration.id);
            const recommendationRepo = AppDataSource.getRepository(ActivityAssignmentRecommendation);
            const maintenanceRows = await recommendationRepo.save([
                {entity: {id: planId}, item: {id: slot.id}, profile: {id: upper}, status: 'PENDING', operation: 'ASSIGN'},
                {entity: {id: planId}, item: {id: slot.id}, profile: {id: peer}, status: 'PENDING', operation: 'ASSIGN'},
            ]);
            const staged = await snapshotMigrationDatabase(runner);
            await expect(getRecommendations(planId, {profile: owner, auth: {user: owner.user!}}))
                .rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
            expect(await snapshotMigrationDatabase(runner)).toEqual(staged);
            expect(await recommendationRepo.findOneByOrFail({id: maintenanceRows[0].id})).toMatchObject({status: 'PENDING'});
            await recommendationRepo.delete(maintenanceRows.map(row => row.id));

            // Other-proposal reservation inputs have their own active/target
            // filter; rejected, removed and unknown-target rows stay inert.
            await getRootRepository(AppDataSource.manager, 'activity').update(planId, {event: null} as ObjectLiteral);
            await expect(collectRecommendationWarnings(planId, [], false, runner.manager, [active]))
                .rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
            await expect(collectRecommendationWarnings(planId, [], false, runner.manager, [
                {...active, status: 'REJECTED'}, {...active, itemId: randomUUID()}, {...active, operation: 'UNASSIGN'},
            ])).resolves.toEqual([]);

            // A linked Event's unused history is still readable. None of these
            // Profiles contributes to attendance, warnings or maintenance.
            await getRootRepository(AppDataSource.manager, 'activity').update(planId, {event: {id: eventId}} as ObjectLiteral);
            const history = await recommendationRepo.save([
                {entity: {id: planId}, item: {id: slot.id}, profile: {id: peer}, status: 'APPLIED', operation: 'ASSIGN'},
                {entity: {id: planId}, item: {id: slot.id}, profile: {id: peer}, status: 'REJECTED', operation: 'ASSIGN', hidden: true},
                {entity: {id: planId}, item: {id: slot.id}, profile: {id: peer}, status: 'REJECTED', operation: 'ASSIGN', hidden: false},
            ]);
            const historyState = await snapshotMigrationDatabase(runner);
            expect((await getRecommendations(planId, {profile: owner, auth: {user: owner.user!}})).recommendations.map(row => row.id))
                .toEqual([history[2].id]);
            expect(await snapshotMigrationDatabase(runner)).toEqual(historyState);
            await unassignActivityAssignmentRole(slot.id, canonical);
            expect(await assignments.existsBy({id: firstAssignment.id})).toBe(false);
        }, 120_000);

    it.each(binaryProfileStorage.filter(encoding => encoding.storage === 'varchar'))(
        'binds generated, reviewed and applied $characterSet Activity writes to unique physical Profile keys', async encoding => {
            await prepareTextIdentity('profiles', 'varchar', encoding.collation, encoding.characterSet);
            const owner = await persistIntegrationProfile();
            const worker = await persistIntegrationProfile();
            const peer = await persistIntegrationProfile();
            const canonical = 'abcdef' + randomUUID().slice(6);
            const physicalId = canonical.toUpperCase();
            await AppDataSource.getRepository(Profile).update(worker.id, {id: physicalId});
            worker.id = physicalId;
            const session = {profile: owner, auth: {user: owner.user!}} satisfies SessionLike;
            const planId = await activityService.createActivityPlanTx(owner.id, 'Physical Activity writers', '', '2027-06-01', '2027-06-03', [
                {title: 'Original commitment', day: '2027-06-01', pos: 0, startTime: '09:00', endTime: '10:00', maxAssignees: 4},
                {title: 'Reviewed target', day: '2027-06-02', pos: 0, startTime: '09:00', endTime: '10:00', maxAssignees: 4},
            ]);
            const slots = await activityService.getActivitySlotsFlat(planId);
            await assignActivityAssignmentRole(slots[0].id, canonical);
            await assignActivityAssignmentRole(slots[0].id, peer.id);
            const assignmentRepo = AppDataSource.getRepository(ActivityAssignment);
            const peerBefore = await assignmentRepo.findOneByOrFail({item: {id: slots[0].id}, profile: {id: peer.id}});
            expect(await assignmentRepo.findOneByOrFail({item: {id: slots[0].id}, profile: {id: physicalId}}))
                .toMatchObject({profileId: physicalId});
            const input = {itemId: slots[1].id, profileId: canonical, operation: 'ASSIGN' as const, status: 'PENDING' as const};
            await saveGeneratedRecommendations(planId, [input]);
            const [generated] = await recommendationService.getRecommendations(planId);
            expect(generated).toMatchObject({profileId: physicalId, status: 'PENDING', manual: false});
            await updateRecommendations(planId, {recommendations: [{...input, id: generated.id, status: 'APPROVED'}]}, session);
            expect(await recommendationService.getRecommendations(planId)).toEqual([
                expect.objectContaining({id: generated.id, profileId: physicalId, status: 'APPROVED'}),
            ]);
            expect(await applyRecommendations(planId, undefined, session)).toMatchObject({applied: 1, generationOutcome: 'not-required'});
            expect(await assignmentRepo.findOneByOrFail({item: {id: slots[1].id}, profile: {id: physicalId}}))
                .toMatchObject({entityId: planId, profileId: physicalId});
            expect(await assignmentRepo.findOneByOrFail({id: peerBefore.id})).toEqual(peerBefore);
            expect(input.profileId).toBe(canonical);
        }, 120_000);

    it.each(ciIdentityStorage)('preserves actual $characterSet Activity writes when a logical Profile miss has a false physical FK occupant', async encoding => {
        await prepareTextIdentity('profiles', 'varchar', encoding.collation, encoding.characterSet);
        const owner = await persistIntegrationProfile();
        const occupant = await persistIntegrationProfile();
        const requested = 'abcdef' + randomUUID().slice(6);
        await AppDataSource.getRepository(Profile).update(occupant.id, {id: 'á' + requested.slice(1)});
        const planId = await activityService.createActivityPlanTx(owner.id, 'False Profile FK occupant', '', '2027-06-01', '2027-06-03', [
            {title: 'Retained signup', day: '2027-06-01', pos: 0, startTime: '09:00', endTime: '10:00', maxAssignees: 4},
            {title: 'Preserved pending target', day: '2027-06-02', pos: 0, startTime: '09:00', endTime: '10:00', maxAssignees: 4},
        ]);
        const slots = await activityService.getActivitySlotsFlat(planId);
        await assignActivityAssignmentRole(slots[0].id, owner.id);
        const retained = await AppDataSource.getRepository(ActivityAssignment).findOneByOrFail({item: {id: slots[0].id}});
        await saveGeneratedRecommendations(planId, [{itemId: slots[1].id, profileId: owner.id, status: 'PENDING'}]);
        const missing = randomUUID();
        const before = await snapshotMigrationDatabase(runner);
        // A true miss remains unproven and retains native FK diagnostics. The
        // same batch must still distinguish a CI occupant of another request.
        expect(await userService.resolveProfileReferenceIds([missing, 'opaque-missing'], runner.manager))
            .toEqual(new Map([[missing, missing], ['opaque-missing', 'opaque-missing']]));
        await expect(userService.resolveProfileReferenceIds([missing, requested], runner.manager))
            .rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
        await expect(activityService.writeAssignmentChanges(runner.manager, planId, [retained.id],
            [{itemId: slots[1].id, profileId: requested, roleId: 0}]))
            .rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
        const candidate = {itemId: slots[1].id, profileId: requested, status: 'PENDING' as const};
        await expect(saveGeneratedRecommendations(planId, [candidate]))
            .rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
        await expect(updateRecommendations(planId, {recommendations: [candidate]}))
            .rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    }, 120_000);

    it.each(ciIdentityStorage)('keeps actual $characterSet Activity context, slot and recommendation sources within raw FK scope', async encoding => {
        await prepareTextIdentity(['activity_plans', 'events', 'profiles'], 'varchar', encoding.collation, encoding.characterSet);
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
        const badRoot = 'á' + planId.slice(1);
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
        await AppDataSource.getRepository(EventRegistration).update(malformedRegistration.id, {event: {id: eventId.toUpperCase()}});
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

        // Already-loaded Profile names use their shared owner guard, including
        // the locked assignment source, without requiring another contact read.
        const own = await assignmentRepo.findOneByOrFail({item: {id: slots[0].id}, profile: {id: candidate.id}});
        await assignmentRepo.update(own.id, {profile: {id: 'á' + candidate.id.slice(1)}});
        const guarded = await snapshotMigrationDatabase(runner);
        await expect(activityService.getParticipantAssignmentsWithSlots(planId)).rejects.toMatchObject({name: 'ProfileReferenceScopeError'});
        await expect(unassignActivityAssignmentRole(slots[0].id, candidate.id)).rejects.toMatchObject({name: 'ProfileReferenceScopeError'});
        expect(await snapshotMigrationDatabase(runner)).toEqual(guarded);
        await assignmentRepo.update(own.id, {profile: {id: candidate.id.toUpperCase()}});
        expect((await activityService.getParticipantAssignmentsWithSlots(planId))[`profile:${candidate.id}`]).toHaveLength(2);
        expect(await userService.getProfilesByIds(['á' + candidate.id.slice(1)])).toEqual([]);
        expect(await userService.getProfilesByIds([candidate.id.toUpperCase()])).toEqual([{id: candidate.id, name: candidate.name}]);
    }, 120_000);

    it.each(ciIdentityStorage)('checks associated Event identity at actual full $characterSet domain projections', async encoding => {
        await prepareTextIdentity('events', 'varchar', encoding.collation, encoding.characterSet);
        const owner = await persistIntegrationProfile();
        const session = {profile: owner, auth: {user: owner.user!}} satisfies SessionLike;
        const eventId = 'abcdef' + randomUUID().slice(6);
        const events = AppDataSource.getRepository(Event);
        await events.insert({id: eventId, title: 'Actual associated Event', owner: {id: owner.id},
            startDate: '2027-06-01', endDate: '2027-06-03'});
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
            const consume = () => type === 'activity' ? activityController.readActivityMetadata(root.id, session)
                : type === 'packing' ? packingController.readPackingMetadata(root.id, session)
                    : driversController.readDriversMetadata(root.id, session);
            for (const stored of ['á' + eventId.slice(1), eventId.toUpperCase(), null, '']) {
                await roots.update(root.id, {event: stored === null ? null : {id: stored}} as ObjectLiteral);
                const before = await snapshotMigrationDatabase(runner);
                if (stored === '' || stored?.startsWith('á')) {
                    await expect(consume()).rejects.toMatchObject({name: 'RootIdentityScopeError'});
                    const row = await read();
                    // Root-only operations retain their original availability;
                    // the qualified join itself cannot hydrate a false CI alias.
                    expect(row?.id).toBe(root.id);
                    if (stored) expect(row?.event ?? null).toBeNull();
                    const duplicate = type === 'activity' ? await activityController.readActivityDuplicate(root.id, session)
                        : type === 'packing' ? await packingController.readPackingDuplicate(root.id, session)
                            : await driversController.readDriversDuplicate(root.id, session);
                    expect(duplicate.title).toBe(root.title);
                    const baseline = type === 'activity' ? await activityController.readActivityHeaderBaseline(root.id, session)
                        : type === 'packing' ? await packingController.readPackingHeaderBaseline(root.id, session)
                            : await driversController.readDriversHeaderBaseline(root.id, session);
                    expect(baseline.editToken).toEqual(expect.any(String));
                } else {
                    const row = await read();
                    expect(row?.eventId ?? null).toBe(stored);
                    expect(row?.event?.id ?? null).toBe(stored === null ? null : eventId);
                    await expect(consume()).resolves.toMatchObject({data: {currentEventId: stored}});
                }
                expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            }

            if (type === 'activity') {
                // The versioned metadata writer originally projected its held
                // Root-only lock row, losing the inherited state returned by GET.
                await events.update(eventId, {archivedAt: new Date('2020-01-01T00:00:00Z')});
                await roots.update(root.id, {event: {id: eventId.toUpperCase()}} as ObjectLiteral);
                const baseline = await activityController.readActivityMetadata(root.id, session);
                expect(baseline.data.inheritedArchived).toBe(true);
                const saved = await activityController.patchActivityMetadata(root.id, {title: 'Saved parent-aware metadata'}, session, baseline.etag);
                const refreshed = await activityController.readActivityMetadata(root.id, session);
                expect(saved.data).toEqual(refreshed.data);
                expect(saved.data.inheritedArchived).toBe(true);

                // Empty parent evidence reaches result preparation after the
                // actual UPDATE. Rejection must still roll it back before commit.
                await roots.update(root.id, {event: {id: ''}} as ObjectLiteral);
                const retained = await snapshotMigrationDatabase(runner);
                let updated = false;
                const update = observeQuery((query, parameters) => {
                    const matches = query.startsWith('UPDATE `activity_plans`') && parameters?.includes('Rejected malformed parent metadata') === true;
                    if (matches) updated = true;
                    return matches;
                });
                try {
                    await expect(activityController.patchActivityMetadata(root.id, {title: 'Rejected malformed parent metadata'}, session, refreshed.etag))
                        .rejects.toMatchObject({name: 'RootIdentityScopeError'});
                    expect(updated).toBe(true);
                } finally {
                    update.stop();
                }
                expect(await snapshotMigrationDatabase(runner)).toEqual(retained);

                // Direct field changes prepare no parent-dependent DTO and keep
                // their existing independent persistence/admission behavior.
                await expect(activityController.updateDescription(root.id, {description: 'Direct independent field change'}, ''))
                    .resolves.toBe('Description updated');
                expect(await roots.findOneByOrFail({id: root.id})).toMatchObject({description: 'Direct independent field change', eventId: ''});
            }

            // A missing historical parent retains the previous nullable relation
            // behavior. The proof must not introduce a new parent-existence gate.
            const missingId = randomUUID();
            await runner.query('SET FOREIGN_KEY_CHECKS = 0');
            try {
                await getRootRepository(runner.manager, type).update(root.id, {event: {id: missingId}} as ObjectLiteral);
            } finally {
                await runner.query('SET FOREIGN_KEY_CHECKS = 1');
            }
            expect(await read()).toMatchObject({id: root.id, eventId: missingId, event: null});
            await expect(consume()).resolves.toMatchObject({data: {currentEventId: missingId, inheritedArchived: false}});
        }
    }, 60_000);

    it.each(binaryProfileStorage.filter(encoding => encoding.storage === 'varchar'))(
        'refuses only the associated binary $characterSet Event companions at actual full domain projections', async encoding => {
            await prepareTextIdentity('events', 'varchar', encoding.collation, encoding.characterSet);
            const owner = await persistIntegrationProfile();
            const session = {profile: owner, auth: {user: owner.user!}} satisfies SessionLike;
            const logicalId = 'abcdef' + randomUUID().slice(6);
            const physicalId = logicalId.toUpperCase();
            const events = AppDataSource.getRepository(Event);
            const eventValues = {title: 'Actual binary associated Event', owner: {id: owner.id},
                startDate: '2027-06-01', endDate: '2027-06-03'};
            await events.insert({...eventValues, id: physicalId});
            const references = [];
            for (const type of ['activity', 'packing', 'drivers'] as const) {
                const rootValues = {...eventValues, id: randomUUID(), event: {id: physicalId}};
                const root = await getRootRepository(AppDataSource.manager, type).save(rootValues);
                references.push({type, id: root.id});
            }
            for (const reference of references) {
                const row = reference.type === 'activity' ? await activityService.getActivityPlanById(reference.id, runner.manager)
                    : reference.type === 'packing' ? await packingService.getPackingSnapshotRoot(runner.manager, reference.id)
                        : await driverService.getDriversSnapshotRoot(runner.manager, reference.id);
                expect(row?.event).toMatchObject({id: physicalId, archivedAt: null});
            }

            // Ordinary relation hydration finds a physical parent, but cannot
            // establish one logical archive/owner source in the companion case.
            await events.insert({...eventValues, id: logicalId, archivedAt: new Date('2020-01-01T00:00:00Z')});
            const before = await snapshotMigrationDatabase(runner);
            for (const reference of references) {
                const consume = reference.type === 'activity' ? activityController.readActivityMetadata(reference.id, session)
                    : reference.type === 'packing' ? packingController.readPackingMetadata(reference.id, session)
                        : driversController.readDriversMetadata(reference.id, session);
                await expect(consume).rejects.toMatchObject({name: 'RootIdentityScopeError'});
                // A duplicate form copies no source parent. Its Root owner does
                // not gain an unrelated Event-projection eligibility requirement.
                const duplicate = reference.type === 'activity' ? await activityController.readActivityDuplicate(reference.id, session)
                    : reference.type === 'packing' ? await packingController.readPackingDuplicate(reference.id, session)
                        : await driversController.readDriversDuplicate(reference.id, session);
                expect(duplicate.title).toBe(eventValues.title);
            }
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            await events.delete(logicalId);

            // The same corruption outside the selected relationship is not a
            // global source blocker for these otherwise healthy full getters.
            const unrelated = 'abcdef' + randomUUID().slice(6);
            await events.insert([{...eventValues, id: unrelated}, {...eventValues, id: unrelated.toUpperCase(),
                archivedAt: new Date('2020-01-01T00:00:00Z')}]);
            for (const reference of references) {
                const row = reference.type === 'activity' ? await activityService.getActivityPlanById(reference.id, runner.manager)
                    : reference.type === 'packing' ? await packingService.getPackingSnapshotRoot(runner.manager, reference.id)
                        : await driverService.getDriversSnapshotRoot(runner.manager, reference.id);
                expect(row?.event).toMatchObject({id: physicalId, archivedAt: null});
                const consume = reference.type === 'activity' ? activityController.readActivityMetadata(reference.id, session)
                    : reference.type === 'packing' ? packingController.readPackingMetadata(reference.id, session)
                        : driversController.readDriversMetadata(reference.id, session);
                await expect(consume).resolves.toMatchObject({data: {inheritedArchived: false}});
            }
        }, 60_000);

    it.each(ciIdentityStorage)('keeps actual $characterSet List rows, counts and mutations within exact raw FK scope', async encoding => {
        await prepareTextIdentity(['profiles', 'packing_lists', 'drivers_lists'], 'varchar', encoding.collation, encoding.characterSet);
        const owner = await persistIntegrationProfile();
        const participant = await persistIntegrationProfile();
        const profileId = 'abcdef' + participant.id.slice(6);
        await AppDataSource.getRepository(Profile).update(participant.id, {id: profileId});
        participant.id = profileId;
        for (const model of listIdentityCases) {
            const rootId = 'abcdef' + randomUUID().slice(6);
            const wrongRoot = 'á' + rootId.slice(1);
            const rootValues = {id: rootId, title: 'Exact List FK scope', owner: {id: owner.id}};
            await getRootRepository(AppDataSource.manager, model.type).save(rootValues);
            const itemRepo = AppDataSource.getRepository<PackingItem | DriversItem>(model.item);
            const assignmentRepo = AppDataSource.getRepository<PackingAssignment | DriversAssignment>(model.assignment);
            const good = await itemRepo.save({id: randomUUID(), entity: {id: rootId.toUpperCase()}, profile: {id: owner.id},
                title: 'Actual item', pos: 7, maxAssignees: 4});
            const bad = await itemRepo.save({id: randomUUID(), entity: {id: wrongRoot}, profile: {id: owner.id},
                title: 'Collation-only item', pos: 99, maxAssignees: 4});
            const own = await assignmentRepo.save({entity: {id: rootId.toUpperCase()}, item: {id: good.id}, profile: {id: profileId.toUpperCase()}});
            const foreign = await assignmentRepo.save({entity: {id: wrongRoot}, item: {id: good.id}, profile: {id: profileId}});

            // Both FK spellings pass the historical database constraint. Only
            // true UUID casing may enter visible rows, capacity or next position.
            const rows = model.type === 'packing' ? await packingService.getPackingSnapshotRows(runner.manager, rootId)
                : await driverService.getDriversSnapshotRows(runner.manager, rootId);
            expect(rows.items.map(item => item.id)).toEqual([good.id]);
            expect(rows.assignments.map(assignment => assignment.id)).toEqual([own.id]);
            const items = model.type === 'packing' ? await packingService.getPackingItems(rootId) : await driverService.getDriversItems(rootId);
            expect(items.map(item => ({id: item.id, assignedCount: item.assignedCount}))).toEqual([{id: good.id, assignedCount: 1}]);
            if (model.type === 'drivers') expect(await driverService.getDriversItemById(good.id)).toMatchObject({id: good.id, assignedCount: 1});
            const counts = model.type === 'packing' ? await packingService.getPackingAssignmentCounts(rootId)
                : await driverService.getDriversAssignmentCounts(rootId);
            expect(counts).toEqual({[good.id]: 1});
            const assignments = model.type === 'packing' ? await packingService.getPackingAssignments(rootId, profileId)
                : await driverService.getDriversAssignments(rootId, profileId);
            expect(assignments).toEqual([good.id]);
            const assignees = model.type === 'packing' ? await packingService.getPackingItemAssignees(rootId)
                : await driverService.getDriversItemAssignees(rootId);
            expect(assignees[good.id].map(assignment => assignment.id)).toEqual([own.id]);
            expect(model.type === 'packing' ? await packingService.getLastPackingItemNumber(rootId, runner.manager)
                : await driverService.getLastDriversItemNumber(rootId, runner.manager)).toBe(7);
            const order = [{itemId: good.id, position: 3}, {itemId: bad.id, position: 4}];
            if (model.type === 'packing') await packingService.reorderPackingItems(rootId, order, runner.manager);
            else await driverService.reorderDriversItems(rootId, order, runner.manager);
            expect(await itemRepo.findOneByOrFail({id: good.id})).toMatchObject({pos: 3});
            expect(await itemRepo.findOneByOrFail({id: bad.id})).toMatchObject({entityId: wrongRoot, pos: 99});
            const session = {profile: owner, auth: {user: owner.user!}} satisfies SessionLike;
            const scopedBefore = await snapshotMigrationDatabase(runner);
            const deleteForeignItem = model.type === 'packing' ? packingController.deletePackingItem(rootId, bad.id, session)
                : driversController.deleteDriversItem(rootId, bad.id, session);
            await expect(deleteForeignItem).rejects.toMatchObject({code: 'NOT_FOUND'});
            const deleteForeignAssignment = model.type === 'packing' ? packingController.deletePackingAssignment(rootId, String(foreign.id), session)
                : driversController.deleteDriversAssignment(rootId, String(foreign.id), session);
            await expect(deleteForeignAssignment).rejects.toMatchObject({name: 'RootIdentityScopeError'});
            expect(await snapshotMigrationDatabase(runner)).toEqual(scopedBefore);

            // An actor's malformed raw Profile FK cannot borrow a hydrated name
            // or become the selected membership for personal deletion.
            await assignmentRepo.update(own.id, {profile: {id: 'á' + profileId.slice(1)}});
            const before = await snapshotMigrationDatabase(runner);
            const lock = model.type === 'packing' ? packingService.withPackingAssignmentLock : driverService.withDriversAssignmentLock;
            await lock(good.id, profileId, async (_manager, item, existing, count) => {
                expect(item?.id).toBe(good.id);
                expect(existing).toBeNull();
                expect(count).toBe(1);
            });
            const removed = model.type === 'packing' ? await packingService.unassignPackingItem(good.id, profileId)
                : await driverService.unassignDriversItem(good.id, profileId);
            expect(removed).toBe(0);
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            const readRows = model.type === 'packing' ? packingService.getPackingSnapshotRows(runner.manager, rootId)
                : driverService.getDriversSnapshotRows(runner.manager, rootId);
            await expect(readRows).rejects.toMatchObject({name: 'ProfileReferenceScopeError'});

            await assignmentRepo.update(own.id, {profile: {id: profileId.toUpperCase()}});
            expect(model.type === 'packing' ? await packingService.unassignPackingItem(good.id, profileId)
                : await driverService.unassignDriversItem(good.id, profileId)).toBe(1);
            expect(await assignmentRepo.findOneByOrFail({id: foreign.id})).toMatchObject({entityId: wrongRoot, profileId});

            // Creator/driver names must also belong to their raw reference when
            // that relation is actually loaded; this requires no new owner lookup.
            const storedOwner = 'abcdef' + owner.id.slice(6);
            await AppDataSource.getRepository(Profile).update(owner.id, {id: storedOwner});
            owner.id = storedOwner;
            await itemRepo.update(good.id, {profile: {id: 'á' + storedOwner.slice(1)}});
            const readItems = model.type === 'packing' ? packingService.getPackingItems(rootId) : driverService.getDriversItems(rootId);
            await expect(readItems).rejects.toMatchObject({name: 'ProfileReferenceScopeError'});
            if (model.type === 'drivers') {
                await expect(driverService.getDriversSnapshotItems(runner.manager, rootId)).rejects.toMatchObject({name: 'ProfileReferenceScopeError'});
                await expect(driverService.getDriversItemById(good.id)).rejects.toMatchObject({name: 'ProfileReferenceScopeError'});
            }
        }
    }, 90_000);

    it.each((['char', 'varchar'] as const).flatMap(storage => [
        {storage, characterSet: 'utf8mb4', collation: 'utf8mb4_bin'},
        {storage, characterSet: 'ucs2', collation: 'ucs2_bin'},
    ] as const))('preserves live mixed-case $characterSet $storage Event roots during the real orphan sweep', async ({storage, characterSet, collation}) => {
        await prepareTextIdentity('events', storage, collation, characterSet);
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const canonicalId = `abcdef${randomUUID().slice(6)}`;
        const storedId = `${canonicalId.slice(0, 3).toUpperCase()}${canonicalId.slice(3)}`;
        await AppDataSource.getRepository(Event).save({id: storedId, title: 'Retained binary Event root', owner: {id: owner.id},
            startDate: '2027-06-01', endDate: '2027-06-03'});
        const reference = {resourceType: 'event' as const, resourceId: canonicalId};
        const group = await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('event'), ...reference, name: 'Live retained metadata'});
        const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({policyData: inlinePolicyData('event'), ...reference, audience: 'participant'});
        await setPolicyCells('audience', policy.id, [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]);
        await AppDataSource.getRepository(EventRegistration).save({event: {id: storedId}, profile: {id: viewer.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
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
            const current = await admin.readCurrentPermissionInputs(manager, reference, owner.id);
            expect(current.resource).toEqual(reference);
            expect(current.ownerProfileId).toBe(owner.id);
            expect(current.personal?.decisions).toEqual([{...read, value: 'allow'}]);
        });
        const visibilityReference = {type: 'event' as const, id: canonicalId};
        await withLockedArchiveTarget(visibilityReference, (manager, context) =>
            savePersonalVisibility(viewer.id, visibilityReference, 'hidden', manager, context));
        expect(await AppDataSource.getRepository(EntityVisibilityPreference).findOneByOrFail({entityType: 'event',
            entityId: canonicalId, profile: {id: viewer.id}})).toMatchObject({entityId: canonicalId, visibility: 'HIDDEN'});
        const placement = await userService.getOverviewPages(viewer.id, (['main', 'hidden'] as const).map(region => ({
            collection: 'participant', region, q: '', type: 'event', page: 1, childPage: 1,
        })));
        expect(placement[0].items).toEqual([]);
        expect(placement[0].hiddenTotal).toBe(1);
        expect(placement[1].items.map(item => item.id)).toEqual([storedId]);
        // The admitted physical Event key also scopes actual child discovery
        // and the permanent child command reached through its canonical URL.
        const childId = await packingService.createPackingListTx(owner.id, 'Retained Event child', '', [], storedId);
        const ownerSession = {profile: owner, auth: {user: owner.user!}};
        const grouped = {collection: 'owner' as const, region: 'main' as const, q: '', type: 'all' as const, page: 1, childPage: 1};
        const [grid, children] = await userService.getOverviewPages(owner.id, [grouped, {...grouped, eventId: canonicalId}]);
        expect(grid.items).toEqual([expect.objectContaining({id: storedId, overview: {total: 1, matching: 1}})]);
        expect(grid).toMatchObject({collectionTotal: 2, regionTotal: 2, matchingTotal: 2, cardTotal: 1});
        expect(children.event).toMatchObject({id: storedId, overview: {total: 1, matching: 1}});
        expect(children.items.map(item => item.id)).toEqual([childId]);
        expect(children.childTotal).toBe(1);
        // An associated Event is a source even when it is not an owner-card
        // membership. Its other physical UUID spelling cannot supply a second
        // archive state or influence a different title-filtered page.
        await AppDataSource.getRepository(PackingList).update(childId, {owner: {id: viewer.id}});
        const healthyId = await packingService.createPackingListTx(viewer.id, 'Healthy nonmember Event target', '', []);
        await AppDataSource.getRepository(Event).insert({id: canonicalId, owner: {id: owner.id}, title: 'Other physical Event source',
            startDate: '2027-06-01', endDate: '2027-06-03', archivedAt: new Date('2020-01-01T00:00:00Z')});
        const selected = {...grouped, type: 'packing' as const, q: 'Healthy nonmember Event target'};
        await expect(userService.getOverviewPages(viewer.id, [selected])).rejects.toMatchObject({name: 'RootIdentityScopeError'});
        await AppDataSource.getRepository(Event).delete(canonicalId);
        const [healthy] = await userService.getOverviewPages(viewer.id, [selected]);
        expect(healthy.items.map(item => item.id)).toEqual([healthyId]);
        await packingService.deletePackingList(healthyId);
        await AppDataSource.getRepository(PackingList).update(childId, {owner: {id: owner.id}});
        expect((await eventController.readEventThingsToDo(canonicalId, ownerSession)).items.map(item => item.id)).toContain(childId);
        expect(await eventController.deleteEventChild(canonicalId, 'packing', childId, ownerSession)).toEqual({changed: true});
        expect(await packingService.getPackingListById(childId)).toBeNull();
        // A canonical high-level request now reaches the actual physical root,
        // and its existing domain deletion uses that row's stored primary key.
        expect(await eventController.removeEvent(canonicalId, {profile: owner, auth: {user: owner.user!}})).toEqual({changed: true});
        expect(await AppDataSource.getRepository(Event).findOneBy({id: storedId})).toBeNull();
        expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: group.id})).toBeNull();
    }, 30_000);

    it.each(['event', 'packing'] as const)('uses prepared physical %s keys for normalized Save, current facts and real Event relinking', async textRoot => {
        await prepareTextIdentity(textRoot === 'event' ? 'events' : 'packing_lists', 'varchar');
        const owner = await persistIntegrationProfile();
        const events = AppDataSource.getRepository(Event);
        const firstId = 'abcdef' + randomUUID().slice(6);
        const secondId = 'abcdef' + randomUUID().slice(6);
        const first = await events.save({id: textRoot === 'event' ? firstId.toUpperCase() : firstId,
            title: 'Actual first parent', owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
        const second = await events.save({id: textRoot === 'event' ? secondId.toUpperCase() : secondId,
            title: 'Actual next parent', owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
        const id = 'abcdef' + randomUUID().slice(6);
        const list = await AppDataSource.getRepository(PackingList).save({id: textRoot === 'packing' ? id.toUpperCase() : id,
            title: 'Actual child source', owner: {id: owner.id}, event: {id: first.id}});
        const reference = {resourceType: 'packing' as const, resourceId: id};
        const read = {capability: 'resource.read', responsibility: 'use'} as const;

        // The public normalized entry owns reference coordination and parent-before-
        // root locking. Logical inputs never replace the actual current PK facts.
        await admin.withLockedPermissionWrite(reference, [owner.id], async (manager, context) => {
            expect(context.root?.id).toBe(list.id);
            expect(context.parents.get(firstId)?.id).toBe(first.id);
            expect(context.parents.get(secondId)?.id).toBe(second.id);
            await policies.writePermissionDecisions(manager, reference, {kind: 'personal', profileId: owner.id}, [{...read, value: 'allow'}]);
            await storageService.replacePermissionAcceptedPairs(manager, reference, [read]);
            expect(await admin.readCurrentPermissionInputs(manager, reference, owner.id)).toMatchObject({resource: reference,
                exists: true, eventId: first.id, acceptedPairs: [read]});
        }, {additionalEventIds: [secondId]});

        const supplied = AppDataSource.createQueryRunner();
        await supplied.connect();
        await supplied.startTransaction('REPEATABLE READ');
        try {
            // A current primitive consumes its already prepared physical source
            // key even when this same manager has an older ordinary RR snapshot.
            await supplied.manager.getRepository(Profile).findOneByOrFail({id: owner.id});
            await admin.withLockedPermissionWrite(reference, [owner.id], manager => policies.writePermissionDecisions(manager, reference,
                {kind: 'personal', profileId: owner.id}, [{...read, value: 'deny'}]));
            expect(await admin.readCurrentPermissionInputs(supplied.manager, {...reference, resourceId: list.id}, owner.id))
                .toMatchObject({resource: reference, ownerProfileId: owner.id, personal: {decisions: [{...read, value: 'deny'}]}});
            await supplied.commitTransaction();
        } finally {
            if (supplied.isTransactionActive) await supplied.rollbackTransaction();
            await supplied.release();
        }

        const loaded = await packingService.getPackingListById(id);
        expect(loaded?.id).toBe(list.id);
        const changed = await changeEntityEvent('packing', loaded!, {eventId: secondId, expectedEventId: firstId},
            {profile: owner, auth: {user: owner.user!}}, undefined, undefined, {
                async prepare(_manager, outcome) { return {changed: outcome.changed, eventId: outcome.root.eventId}; },
            });
        expect(changed).toEqual({changed: true, eventId: second.id});
        expect(await admin.readPermissionInputs([reference], owner.id)).toMatchObject([{resource: reference,
            exists: true, eventId: second.id, acceptedPairs: []}]);
    }, 30_000);

    it('patches retained binary Survey metadata using its actual current root key', async () => {
        await prepareTextIdentity('surveys', 'varchar');
        const owner = await persistIntegrationProfile();
        const id = 'abcdef' + randomUUID().slice(6);
        const storedId = id.toUpperCase();
        await AppDataSource.getRepository(Survey).insert({id: storedId, title: 'Retained Survey', owner: {id: owner.id}});
        const result = await surveyController.patchSurveyMetadata(id, {title: 'Updated through actual Survey owner'},
            {profile: owner, auth: {user: owner.user!}});
        expect(result).toMatchObject({data: {id: storedId, values: {title: 'Updated through actual Survey owner'}}});
        expect(await AppDataSource.getRepository(Survey).findOneByOrFail({id: storedId}))
            .toMatchObject({title: 'Updated through actual Survey owner', ownerId: owner.id});
        expect(await AppDataSource.getRepository(Survey).count()).toBe(1);
    }, 30_000);

    it.each(ciIdentityStorage)('preserves a child whose malformed $characterSet Event FK still physically cascades', async ({characterSet, collation}) => {
        await prepareTextIdentity('events', 'varchar', collation, characterSet);
        const owner = await persistIntegrationProfile();
        const eventId = 'abcdef' + randomUUID().slice(6);
        const alias = 'á' + eventId.slice(1);
        await AppDataSource.getRepository(Event).insert({id: eventId, title: 'Physical cascade parent', owner: {id: owner.id},
            startDate: '2027-06-01', endDate: '2027-06-03'});
        const list = await AppDataSource.getRepository(PackingList).save({id: randomUUID(), title: 'Malformed retained FK',
            owner: {id: owner.id}, event: {id: alias}});
        expect(await AppDataSource.getRepository(PackingList).createQueryBuilder('root').select('root.event_id', 'eventId')
            .where({id: list.id}).getRawOne()).toEqual({eventId: alias});
        await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('event'), resourceType: 'packing', resourceId: list.id, name: 'Retained child evidence'});
        await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: eventId, name: 'Retained Event evidence'});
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
        let entered = false;
        await expect(deleteRootWithPermissionState({type: 'event', id: eventId}, async manager => {
            entered = true;
            await deleteEvent(eventId, manager);
        })).rejects.toMatchObject({name: 'RootIdentityScopeError'});
        expect(entered).toBe(false);
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    }, 30_000);

    it('keeps a canonical birth intact when managed deletion already observed an absent Event', async () => {
        await prepareTextIdentity('events', 'varchar');
        const owner = await persistIntegrationProfile();
        const id = 'abcdef00-0000-4000-8000-000000000054';
        const storedId = id.toUpperCase();
        await AppDataSource.getRepository(Event).insert({id: storedId, title: 'Captured before deletion', owner: {id: owner.id},
            startDate: '2027-06-01', endDate: '2027-06-03'});
        const captured = await eventService.getEventById(id);
        expect(captured?.id).toBe(storedId);
        await eventService.deleteEvent(storedId);
        let rootReads = 0;
        const held = pauseAfterQuery((query, parameters) => {
            if (!query.includes('FROM `events`') || query.includes('FOR UPDATE') || !parameters?.includes(id)) return false;
            // Discovery is the first ordinary read. The feature's subsequent
            // logical-existence check is the already-completed absence fact.
            rootReads++;
            return rootReads === 2;
        });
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
            await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: id, name: 'Fresh Root state'});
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
    }, 30_000);

    it('rolls back cleanup when an admitted deletion captured an obsolete physical Event key', async () => {
        await prepareTextIdentity('events', 'varchar');
        const owner = await persistIntegrationProfile();
        const nextOwner = await persistIntegrationProfile();
        const id = 'abcdef00-0000-4000-8000-000000000055';
        const storedId = id.toUpperCase();
        await AppDataSource.getRepository(Event).insert({id: storedId, title: 'Previously loaded Event', owner: {id: owner.id},
            startDate: '2027-06-01', endDate: '2027-06-03'});
        const captured = await eventService.getEventById(id);
        expect(captured?.id).toBe(storedId);
        await eventService.deleteEvent(storedId);
        const random = vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValueOnce(id);
        try {
            expect(await eventService.createEventTx(nextOwner.id, {title: 'Current canonical Event',
                startDate: '2027-07-01', endDate: '2027-07-03'})).toBe(id);
        } finally {
            random.mockRestore();
        }
        const state = await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: id,
            name: 'Current Root metadata must survive'});
        const before = await snapshotMigrationDatabase(runner);
        let entered = false;
        // Existing one-argument callbacks remain supported. An adapter which
        // ignores the newly supplied current Root cannot report false success.
        await expect(deleteRootWithPermissionState({type: 'event', id: captured!.id}, async manager => {
            entered = true;
            await eventService.deleteEvent(captured!.id, manager);
        })).rejects.toMatchObject({name: 'RootIdentityScopeError'});
        expect(entered).toBe(true);
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        expect(await AppDataSource.getRepository(Event).findOneByOrFail({id})).toMatchObject({ownerId: nextOwner.id});
        expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: state.id})).not.toBeNull();
    }, 30_000);

    it('refuses an Event replacement owned by someone else after the adapter loaded its earlier owner', async () => {
        await prepareTextIdentity('events', 'varchar');
        const owner = await persistIntegrationProfile();
        const nextOwner = await persistIntegrationProfile();
        const id = 'abcdef00-0000-4000-8000-000000000056';
        await AppDataSource.getRepository(Event).insert({id, title: 'Previously owned Event', owner: {id: owner.id},
            startDate: '2027-06-01', endDate: '2027-06-03'});
        const held = pauseAfterQuery((query, parameters) => query.includes('FROM `events`') && query.includes('header_img')
            && !query.includes('FOR UPDATE') && parameters?.includes(id) === true);
        const deletion = eventController.removeEvent(id, {profile: owner, auth: {user: owner.user!}});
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
            await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: id,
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
    }, 30_000);

    it('retires the current Event header after commit when its header changed after the adapter read', async () => {
        await prepareTextIdentity('events', 'varchar');
        const owner = await persistIntegrationProfile();
        const id = randomUUID();
        const oldPath = 'uploads/old-event-header.png';
        const currentPath = 'uploads/current-event-header.png';
        await AppDataSource.getRepository(Event).insert({id, title: 'Concurrent header change', owner: {id: owner.id},
            startDate: '2027-06-01', endDate: '2027-06-03', headerImg: oldPath});
        const state = await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: id, name: 'Deleted with Event'});
        const held = pauseAfterQuery((query, parameters) => query.includes('FROM `events`') && query.includes('header_img')
            && !query.includes('FOR UPDATE') && parameters?.includes(id) === true);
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
        const deletion = eventController.removeEvent(id, {profile: owner, auth: {user: owner.user!}});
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
    }, 30_000);

    it('preserves a logical child companion at another Event before managed Event deletion', async () => {
        await prepareTextIdentity('packing_lists', 'varchar');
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
        await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('event'), resourceType: 'packing', resourceId: id, name: 'Retained child metadata'});
        await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: deleting.id, name: 'Retained parent metadata'});
        const before = await snapshotMigrationDatabase(runner);
        let entered = false;
        await expect(deleteRootWithPermissionState({type: 'event', id: deleting.id}, async manager => {
            entered = true;
            await deleteEvent(deleting.id, manager);
        })).rejects.toMatchObject({name: 'RootIdentityScopeError'});
        expect(entered).toBe(false);
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    }, 30_000);

    it.each([
        {characterSet: 'utf8mb4', collation: 'utf8mb4_bin'},
        {characterSet: 'ucs2', collation: 'ucs2_bin'},
    ] as const)('refuses ambiguous $characterSet logical Event roots only inside actual selected source scope', async ({characterSet, collation}) => {
        await prepareTextIdentity('events', 'varchar', collation, characterSet);
        const owner = await persistIntegrationProfile();
        const events = AppDataSource.getRepository(Event);
        const id = `abcdef${randomUUID().slice(6)}`;
        for (const storedId of [id, id.toUpperCase()]) await events.save({id: storedId, title: 'Competing physical source', owner: {id: owner.id},
            startDate: '2027-06-01', endDate: '2027-06-03'});
        const healthy = await events.save({id: randomUUID(), title: 'Unrelated healthy source', owner: {id: owner.id},
            startDate: '2027-06-01', endDate: '2027-06-03'});
        const child = await AppDataSource.getRepository(PackingList).save({id: randomUUID(), title: 'Ambiguous associated Event', owner: {id: owner.id}, event: {id}});
        await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: id, name: 'Ambiguous root state must survive'});
        const recipient = {accountKind: 'fullAccount' as const, profileId: owner.id};
        const read = {capability: 'resource.read', responsibility: 'use'} as const;
        for (const reference of [{resourceType: 'event', resourceId: id}, {resourceType: 'packing', resourceId: child.id}] as const) {
            const request = {resource: reference, recipient, context: 'ordinary', pairs: [read]} as const;
            expect(await evaluatePermissions(request)).toEqual({status: 'failed', reason: 'incomplete'});
            expect(await evaluatePermissionBatch({recipient, requests: [request]}))
                .toEqual({status: 'failed', resource: reference, reason: 'incomplete'});
            let entered = false;
            expect(await withPermissionQuery({resourceType: reference.resourceType, recipient, context: 'ordinary', requiredPairs: [read]},
                scope => scope.where(`${scope.alias}.id = :id`, {id: reference.resourceId}), query => {
                    entered = true;
                    return query.getCount();
                })).toEqual({status: 'failed', reason: 'incomplete'});
            expect(entered).toBe(false);
        }
        const beforeDeletion = await snapshotMigrationDatabase(runner);
        let deleted = false;
        await expect(deleteRootWithPermissionState({type: 'event', id}, async manager => {
            deleted = true;
            await deleteEvent(id, manager);
        })).rejects.toMatchObject({name: 'RootIdentityScopeError'});
        expect(deleted).toBe(false);
        expect(await snapshotMigrationDatabase(runner)).toEqual(beforeDeletion);
        // Even a title-filtered surface returns global membership/placement
        // counters, so these competing Root identities are contributing evidence.
        for (const q of ['', healthy.title]) await expect(userService.getOverviewPages(owner.id, [{
            collection: 'owner', region: 'main', type: 'event', q, page: 1, childPage: 1,
        }])).rejects.toMatchObject({name: 'RootIdentityScopeError'});
        expect(await snapshotMigrationDatabase(runner)).toEqual(beforeDeletion);
        // An actual owner of an unrelated selected root remains healthy. Root
        // ambiguity elsewhere is neither a global blocker nor a permission source.
        expect(await evaluatePermissions({resource: {resourceType: 'event', resourceId: healthy.id}, recipient, context: 'ordinary', pairs: [read]}))
            .toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
        expect(await withPermissionQuery({resourceType: 'event', recipient, context: 'ordinary', requiredPairs: [read]},
            scope => scope.where(`${scope.alias}.id = :id`, {id: healthy.id}), query => query.getCount())).toEqual({status: 'complete', value: 1});
    }, 30_000);

    it('preserves opaque Root case identity and refuses an unrequestable empty Root before an owner shortcut', async () => {
        await prepareTextIdentity('events', 'varchar');
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const events = AppDataSource.getRepository(Event);
        const ids = ['Opaque-Root', 'opaque-root'];
        for (const id of ids) await events.save({id, title: 'Exact opaque root', owner: {id: owner.id},
            startDate: '2027-06-01', endDate: '2027-06-03'});
        // Compare the production SQL expression's grammar with its JavaScript
        // owner on bound text. The 37-character newline value is deliberately
        // not persisted into the supported 36-character Root schema.
        const uuid = 'abcdef00-0000-4000-8000-000000000051';
        for (const suffix of ['', '\n']) {
            const key = uuid + suffix;
            expect(isUuidIdentity(key)).toBe(suffix === '');
            const expression = await events.createQueryBuilder('root')
                .select(sqlIdentityEqual(':stored', ':key', ':pattern'), 'matches')
                .where('root.id = :root', {root: ids[0]})
                .setParameters({stored: key.toUpperCase(), key, pattern: UUID_IDENTITY_PATTERN})
                .getRawOne<{matches: number}>();
            expect(Number(expression!.matches)).toBe(suffix === '' ? 1 : 0);
        }
        const empty = await events.save({id: randomUUID(), title: 'Empty physical retained key', owner: {id: owner.id},
            startDate: '2027-06-01', endDate: '2027-06-03'});
        await events.update(empty.id, {id: ''});
        const child = await AppDataSource.getRepository(PackingList).save({id: randomUUID(), title: 'Empty actual Event source', owner: {id: owner.id}, event: {id: ''}});
        expect(await AppDataSource.getRepository(PackingList).createQueryBuilder('root').select('root.event_id', 'eventId')
            .where('root.id = :id', {id: child.id}).getRawOne()).toEqual({eventId: ''});
        const recipient = {accountKind: 'fullAccount' as const, profileId: owner.id};
        const read = {capability: 'resource.read', responsibility: 'use'} as const;
        for (const resourceId of ids) {
            expect(await evaluatePermissions({resource: {resourceType: 'event', resourceId}, recipient, context: 'ordinary', pairs: [read]}))
                .toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
        }
        // These case-sensitive opaque keys are separate roots rather than UUID
        // companions. Their healthy bounded scope remains independent of empty id.
        expect(await withPermissionQuery({resourceType: 'event', recipient, context: 'ordinary', requiredPairs: [read]},
            scope => scope.where(`${scope.alias}.id IN (:...ids)`, {ids}), query => query.getCount())).toEqual({status: 'complete', value: 2});
        expect(() => storageService.normalizePermissionResource({resourceType: 'event', resourceId: ''})).toThrow(TypeError);
        let entered = false;
        expect(await withPermissionQuery({resourceType: 'event', recipient, context: 'ordinary', requiredPairs: [read]},
            scope => scope.where(`${scope.alias}.id = :id`, {id: ''}), query => {
                entered = true;
                return query.getCount();
            })).toEqual({status: 'failed', reason: 'incomplete'});
        expect(entered).toBe(false);
        const childReference = {resourceType: 'packing', resourceId: child.id} as const;
        expect(await evaluatePermissions({resource: childReference, recipient, context: 'ordinary', pairs: [read]}))
            .toEqual({status: 'failed', reason: 'incomplete'});
        expect(await withPermissionQuery({resourceType: 'packing', recipient, context: 'ordinary', requiredPairs: [read]},
            scope => scope.where(`${scope.alias}.id = :id`, {id: child.id}), query => query.getCount())).toEqual({status: 'failed', reason: 'incomplete'});

        // The child owner is not a member of its malformed Event parent. SQL
        // placement still must refuse that incomplete reference, including when
        // filtering for a different card; it cannot silently borrow archive state.
        await events.update({id: ''}, {owner: {id: viewer.id}, archivedAt: new Date('2020-01-01T00:00:00Z')});
        const overview = {collection: 'owner' as const, region: 'main' as const, type: 'packing' as const,
            q: 'Another title', page: 1, childPage: 1};
        const incompleteBefore = await snapshotMigrationDatabase(runner);
        await expect(userService.getOverviewPages(owner.id, [overview])).rejects.toMatchObject({name: 'RootIdentityScopeError'});
        await expect(userService.getOverviewPages(viewer.id, [{...overview, type: 'event'}])).rejects.toMatchObject({name: 'RootIdentityScopeError'});
        expect(await snapshotMigrationDatabase(runner)).toEqual(incompleteBefore);

        const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: ids[0], audience: 'participant'});
        await setPolicyCells('audience', policy.id, [{...read, value: 'allow'}]);
        await AppDataSource.getRepository(EventRegistration).save({event: {id: ids[0]}, profile: {id: viewer.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const visitor = {accountKind: 'fullAccount' as const, profileId: viewer.id};
        const reference = {resourceType: 'event', resourceId: ids[0]} as const;
        await AppDataSource.getRepository(EntityAdminAssignment).insert({entityType: 'event', entityId: ids[0], profile: {id: viewer.id}, perms: PERM.ACCESS_VIEW});
        const managed = await admin.createManagedEntityQuery(events, 'event', viewer.id)
            .select('entity.id', 'id').andWhere('entity.id IN (:...ids)', {ids}).getRawMany<{id: string}>();
        expect(managed).toEqual([{id: ids[0]}]);
        expect(await admin.getProfilePerms('event', ids[1], viewer.id)).toBe(0);
        expect(await evaluatePermissions({resource: reference, recipient: visitor, context: 'ordinary', pairs: [read]}))
            .toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
        expect(await withPermissionQuery({resourceType: 'event', recipient: visitor, context: 'ordinary', requiredPairs: [read]},
            scope => scope.where(`${scope.alias}.id = :id`, {id: ids[0]}), query => query.getCount())).toEqual({status: 'complete', value: 1});

        // A broad CI policy candidate at a differently cased opaque key is corrupt
        // evidence for the lower root, even when Everyone would otherwise Allow.
        await AppDataSource.getRepository(PermissionAudiencePolicy).update(policy.id, {audience: 'everyone'});
        expect(await evaluatePermissions({resource: {resourceType: 'event', resourceId: ids[1]}, recipient: visitor, context: 'ordinary', pairs: [read]}))
            .toEqual({status: 'failed', reason: 'incomplete'});
        expect(await withPermissionQuery({resourceType: 'event', recipient: visitor, context: 'ordinary', requiredPairs: [read]},
            scope => scope.where(`${scope.alias}.id = :id`, {id: ids[1]}), query => query.getCount())).toEqual({status: 'failed', reason: 'incomplete'});
        const requests = ids.map(resourceId => ({resource: {resourceType: 'event' as const, resourceId}, context: 'ordinary' as const, pairs: [read]}));
        expect(await evaluatePermissionBatch({recipient: visitor, requests})).toMatchObject({status: 'failed', reason: 'incomplete'});
        expect(await withPermissionQuery({resourceType: 'event', recipient: visitor, context: 'ordinary', requiredPairs: [read]},
            scope => scope.where(`${scope.alias}.id IN (:...ids)`, {ids}), query => query.getCount())).toEqual({status: 'failed', reason: 'incomplete'});

        // The same differently cased evidence is unrelated under retained binary
        // resource storage. It must be excluded, leaving a healthy unavailable result.
        const table = (await runner.getTable('permission_audience_policies'))!;
        const column = table.findColumnByName('resource_id')!;
        const binary = column.clone();
        binary.charset = 'utf8mb4';
        binary.collation = 'utf8mb4_bin';
        await runner.changeColumn(table, column, binary);
        expect(await evaluatePermissions({resource: {resourceType: 'event', resourceId: ids[1]}, recipient: visitor, context: 'ordinary', pairs: [read]}))
            .toMatchObject({status: 'complete', results: [{effectiveValue: 'unavailable'}]});
        expect(await withPermissionQuery({resourceType: 'event', recipient: visitor, context: 'ordinary', requiredPairs: [read]},
            scope => scope.where(`${scope.alias}.id = :id`, {id: ids[1]}), query => query.getCount())).toEqual({status: 'complete', value: 0});
        expect(await evaluatePermissionBatch({recipient: visitor, requests})).toMatchObject({status: 'complete', entries: [
            {results: [{effectiveValue: 'allow'}]}, {results: [{effectiveValue: 'unavailable'}]},
        ]});
        expect(await withPermissionQuery({resourceType: 'event', recipient: visitor, context: 'ordinary', requiredPairs: [read]},
            scope => scope.where(`${scope.alias}.id IN (:...ids)`, {ids}), query => query.getCount())).toEqual({status: 'complete', value: 1});

        const specialId = 'Opaque' + String.fromCharCode(92, 34, 9, 0) + 'é';
        await events.save({id: specialId, title: 'Opaque text expression transport', owner: {id: owner.id},
            startDate: '2027-06-01', endDate: '2027-06-03'});
        const specialResource = {resourceType: 'event', resourceId: specialId} as const;
        const specialPolicy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({policyData: inlinePolicyData('event'), ...specialResource, audience: 'everyone'});
        await setPolicyCells('audience', specialPolicy.id, [{...read, value: 'allow'}]);
        expect(await evaluatePermissions({resource: specialResource, recipient: visitor, context: 'ordinary', pairs: [read]}))
            .toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
        expect(await withPermissionQuery({resourceType: 'event', recipient: visitor, context: 'ordinary', requiredPairs: [read]},
            scope => scope.where(`${scope.alias}.id = :id`, {id: specialId}), query => query.getCount())).toEqual({status: 'complete', value: 1});

        // Direct memberships use a separate minimal join, so they must adopt the
        // same per-reference batch guard rather than relying on header readers.
        await AppDataSource.getRepository(PermissionAudiencePolicy).delete(policy.id);
        const group = await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: ids[0], name: 'Opaque direct member source'});
        await AppDataSource.getRepository(PermissionGroupMember).save({groupId: group.id, profileId: viewer.id});
        await setPolicyCells('group', group.id, [{...read, value: 'allow'}]);
        expect(await evaluatePermissionBatch({recipient: visitor, requests})).toMatchObject({status: 'failed', reason: 'incomplete'});
        expect(await withPermissionQuery({resourceType: 'event', recipient: visitor, context: 'ordinary', requiredPairs: [read]},
            scope => scope.where(`${scope.alias}.id IN (:...ids)`, {ids}), query => query.getCount())).toEqual({status: 'failed', reason: 'incomplete'});
        const groups = (await runner.getTable('permission_groups'))!;
        const groupResource = groups.findColumnByName('resource_id')!;
        const binaryGroupResource = groupResource.clone();
        binaryGroupResource.charset = 'utf8mb4';
        binaryGroupResource.collation = 'utf8mb4_bin';
        await runner.changeColumn(groups, groupResource, binaryGroupResource);
        expect(await evaluatePermissionBatch({recipient: visitor, requests})).toMatchObject({status: 'complete', entries: [
            {results: [{effectiveValue: 'allow'}]}, {results: [{effectiveValue: 'unavailable'}]},
        ]});
        expect(await withPermissionQuery({resourceType: 'event', recipient: visitor, context: 'ordinary', requiredPairs: [read]},
            scope => scope.where(`${scope.alias}.id IN (:...ids)`, {ids}), query => query.getCount())).toEqual({status: 'complete', value: 1});
    }, 30_000);

    it('fences canonical creation when historical orphan metadata spells its Event UUID in uppercase', async () => {
        await prepareTextIdentity('events', 'varchar');
        const owner = await persistIntegrationProfile();
        const canonicalId = 'abcdef00-0000-0000-0000-000000000050';
        const events = AppDataSource.getRepository(Event);
        // The sentinel separates uppercase and lowercase missing-key gaps. A lock
        // on the uppercase metadata spelling cannot protect the canonical creator.
        await events.save({id: 'abcdef00-0000-0000-0000-000000000001', title: 'Separate physical gaps', owner: {id: owner.id},
            startDate: '2027-06-01', endDate: '2027-06-03'});
        const orphan = await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: canonicalId.toUpperCase(), name: 'Old orphan'});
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
    }, 30_000);

    it.each(ciIdentityStorage)('refuses an accent-expanded $characterSet Root lock before permission persistence', async ({characterSet, collation}) => {
        await prepareTextIdentity('events', 'varchar', collation, characterSet);
        const owner = await persistIntegrationProfile();
        const requestedId = `abcdef${randomUUID().slice(6)}`;
        const storedId = `á${requestedId.slice(1)}`;
        await AppDataSource.getRepository(Event).save({id: storedId, title: 'Physical CI alias', owner: {id: owner.id},
            startDate: '2027-06-01', endDate: '2027-06-03'});
        let entered = false;
        await expect(AppDataSource.transaction(async manager => {
            await storageService.requirePermissionResource(manager, {resourceType: 'event', resourceId: requestedId});
            entered = true;
            await manager.getRepository(PermissionGroup).save({policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: requestedId, name: 'Must remain absent'});
        })).rejects.toMatchObject({name: 'PermissionStorageScopeError'});
        expect(entered).toBe(false);
        expect(await AppDataSource.getRepository(PermissionGroup).count()).toBe(0);
        await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: requestedId, name: 'Wrong-root state must survive'});
        const beforeDeletion = await snapshotMigrationDatabase(runner);
        let deleted = false;
        await expect(deleteRootWithPermissionState({type: 'event', id: requestedId}, async manager => {
            deleted = true;
            await deleteEvent(requestedId, manager);
        })).rejects.toMatchObject({name: 'RootIdentityScopeError'});
        expect(deleted).toBe(false);
        expect(await snapshotMigrationDatabase(runner)).toEqual(beforeDeletion);
        const shadow = await AppDataSource.getRepository(PermissionGroup).findOneByOrFail({resourceType: 'event', resourceId: requestedId});
        const orphan = await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('event'), resourceType: 'event', resourceId: randomUUID(), name: 'Unrelated real orphan'});
        // This reference must be preserved after its own transaction rolls back;
        // it cannot halt the worker before the unrelated orphan is inspected.
        expect(await cleanupOrphanPermissionState(1)).toEqual({removedResources: 1, preservedReferences: 1});
        expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: shadow.id})).not.toBeNull();
        expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: orphan.id})).toBeNull();
        expect(await AppDataSource.getRepository(Event).findOneBy({id: storedId})).not.toBeNull();
    }, 30_000);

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

    it.each(localParticipationCases.flatMap(model => ciIdentityStorage.map(encoding => ({...model, ...encoding}))))(
        'keeps $type local overview participation exact on $characterSet CI Profile and Root FKs', async model => {
            await prepareTextIdentity(['profiles', model.table], 'varchar', model.collation, model.characterSet);
            const owner = await persistIntegrationProfile();
            const actor = await persistIntegrationProfile();
            const actorId = 'abcdef' + actor.id.slice(6);
            await AppDataSource.getRepository(Profile).update(actor.id, {id: actorId});
            const actorAlias = 'á' + actorId.slice(1);
            const fixture = await createLocalParticipation(model, owner.id, actorAlias);
            const aliasRoot = 'á' + fixture.reference.id.slice(1);
            expect(await readLocalParticipationSource(fixture)).toEqual({profileId: actorAlias, resourceId: fixture.reference.id});

            /** Both consumers use the actual factory on the supplied connection, not a copied membership rule. */
            async function assertMembership(expected: boolean, manager: EntityManager = AppDataSource.manager) {
                const query = model.query(actorId, manager);
                expect(await query.andWhere(`${query.alias}.id = :selectedRoot`, {selectedRoot: fixture.reference.id}).getCount()).toBe(expected ? 1 : 0);
                expect(await userService.isOverviewMember(actorId, fixture.reference, manager)).toBe(expected);
            }
            await assertMembership(false);
            await AppDataSource.transaction('REPEATABLE READ', async manager => {
                await manager.getRepository<ObjectLiteral>(model.source).update(fixture.member.id, {profile: {id: actorId}});
                // The pending exact FK exists only on this manager. A global
                // connection still sees the invalid committed alias and refuses it.
                await assertMembership(false);
                await assertMembership(true, manager);
            });
            await assertMembership(true);
            await fixture.source.update(fixture.member.id, {entity: {id: aliasRoot}});
            expect(await readLocalParticipationSource(fixture)).toEqual({profileId: actorId, resourceId: aliasRoot});
            await assertMembership(false);
            await fixture.source.update(fixture.member.id, {entity: {id: fixture.reference.id.toUpperCase()}, profile: {id: actorId.toUpperCase()}});
            await assertMembership(true);

            if (model.type === 'drivers') {
                // Exercise the independent offered-ride alternative without a
                // matching passenger row masking its Profile or Root FK checks.
                await fixture.source.update(fixture.member.id, {profile: {id: owner.id}});
                const rides = AppDataSource.getRepository(DriversItem);
                await rides.update(fixture.item.id, {profile: {id: actorAlias}});
                await assertMembership(false);
                await rides.update(fixture.item.id, {profile: {id: actorId}});
                await assertMembership(true);
                await rides.update(fixture.item.id, {entity: {id: aliasRoot}});
                await assertMembership(false);
                await rides.update(fixture.item.id, {entity: {id: fixture.reference.id}});
                await assertMembership(true);
            }
            const otherScope = model.query(actorId);
            expect(await otherScope.andWhere(`${otherScope.alias}.id = :otherRoot`, {otherRoot: randomUUID()}).getCount()).toBe(0);

            // A retained empty Profile/FK must not turn the absent-actor sentinel
            // into participation. This is a presence rule, not a new UUID filter.
            await AppDataSource.getRepository(Profile).update(actorId, {id: ''});
            if (model.type === 'drivers') {
                expect(await AppDataSource.getRepository(DriversItem).createQueryBuilder('ride').select('ride.profile_id', 'profileId')
                    .where({id: fixture.item.id}).getRawOne()).toEqual({profileId: ''});
            } else expect(await readLocalParticipationSource(fixture)).toMatchObject({profileId: ''});
            expect(await model.query('').getCount()).toBe(0);
            expect(await userService.isOverviewMember('', fixture.reference, AppDataSource.manager)).toBe(false);
        }, 30_000);

    it.each(binaryProfileStorage)('keeps every local participation model active for retained uppercase $characterSet $storage Profile FKs', async encoding => {
        await prepareTextIdentity('profiles', encoding.storage, encoding.collation, encoding.characterSet);
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const actorId = 'abcdef' + actor.id.slice(6);
        const storedId = actorId.toUpperCase();
        await AppDataSource.getRepository(Profile).update(actor.id, {id: storedId});
        for (const model of localParticipationCases) {
            const fixture = await createLocalParticipation(model, owner.id, storedId);
            expect(await readLocalParticipationSource(fixture)).toMatchObject({profileId: storedId});
            const query = model.query(actorId);
            expect(await query.andWhere(`${query.alias}.id = :id`, {id: fixture.reference.id}).getCount()).toBe(1);
            expect(await userService.isOverviewMember(actorId, fixture.reference, AppDataSource.manager)).toBe(true);
            if (model.type === 'drivers') {
                await fixture.source.update(fixture.member.id, {profile: {id: owner.id}});
                await AppDataSource.getRepository(DriversItem).update(fixture.item.id, {profile: {id: storedId}});
                const offered = model.query(actorId);
                expect(await offered.andWhere(`${offered.alias}.id = :id`, {id: fixture.reference.id}).getCount()).toBe(1);
                expect(await userService.isOverviewMember(actorId, fixture.reference, AppDataSource.manager)).toBe(true);
            }
        }
    }, 30_000);

    it.each(binaryProfileStorage.filter(encoding => encoding.storage === 'varchar'))('refuses ambiguous $characterSet Profile identity before current owner cleanup', async encoding => {
        await prepareTextIdentity('profiles', encoding.storage, encoding.collation, encoding.characterSet);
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
        await expect(userService.getProfileReferences(AppDataSource.manager, [canonical]))
            .rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
        await profiles.update({id: upper}, {id: canonical});
        await expect(userService.getProfileReferences(AppDataSource.manager, [canonical]))
            .rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
        await profiles.update({id: canonical}, {id: upper});

        const removers = {event: eventController.removeEvent, activity: activityController.deleteActivityPlan,
            packing: packingController.deletePackingList, drivers: driversController.deleteDriversList, survey: surveyController.deleteSurvey};
        const types = Object.keys(removers) as Array<keyof typeof removers>;
        const selected = [];
        // Both actual actors control their own physical Profile through different
        // Users. Neither case-only spelling can delete the other's held Root.
        for (const type of types) {
            for (const [ownerId, actor] of [[upper, otherSession], [mixed, ownerSession]] as const) {
                const values = {id: randomUUID(), title: 'Ambiguous owner must survive', owner: {id: ownerId},
                    startDate: '2027-06-01', endDate: '2027-06-03'};
                const root = await getRootRepository(AppDataSource.manager, type).save(values);
                const group = await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('event'), resourceType: type, resourceId: root.id,
                    name: 'Preserve before owner qualification'});
                selected.push({type, root, group, actor});
            }
        }
        await assertAmbiguousProfilePositiveSources(upper, mixed);
        const before = await snapshotMigrationDatabase(runner);
        for (const {type, root, actor} of selected) {
            const recipient = {accountKind: 'fullAccount' as const, profileId: actor.profile.id};
            const resource = {resourceType: type, resourceId: root.id};
            const read = {capability: 'resource.read', responsibility: 'use'} as const;
            const request = {resource, recipient, context: 'ordinary', pairs: [read]} as const;
            // The dormant core cannot resolve a protected owner or personal/
            // participant grant for an ambiguous logical recipient either.
            expect(await evaluatePermissions(request)).toEqual({status: 'failed', reason: 'incomplete'});
            expect(await evaluatePermissionBatch({recipient, requests: [request]}))
                .toMatchObject({status: 'failed', resource, reason: 'incomplete'});
            let entered = false;
            expect(await withPermissionQuery({resourceType: type, recipient, context: 'ordinary', requiredPairs: [read]},
                scope => scope.where(`${scope.alias}.id = :profileIdentityKey`, {profileIdentityKey: root.id}), query => {
                    entered = true;
                    return query.getCount();
                })).toEqual({status: 'failed', reason: 'incomplete'});
            expect(entered).toBe(false);
            await expect(removers[type](root.id, actor))
                .rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
        }
        expect(await withPermissionQuery({resourceType: 'event', recipient: {accountKind: 'fullAccount', profileId: mixed},
            context: 'ordinary', requiredPairs: [{capability: 'resource.read', responsibility: 'use'}]},
            scope => scope.where('1 = 0'), query => query.getCount())).toEqual({status: 'complete', value: 0});
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        // Remove only these deliberately corrupt historical fixtures. A unique
        // retained uppercase Profile must still admit canonical-case commands.
        for (const {type, root, group} of selected) {
            await getRootRepository(AppDataSource.manager, type).delete(root.id);
            await AppDataSource.getRepository(PermissionGroup).delete(group.id);
        }
        await profiles.delete({id: mixed});
        const canonicalSession = {profile: {...owner, id: canonical}, auth: {user: owner.user!}};
        for (const type of types) {
            const values = {id: randomUUID(), title: 'Unique retained owner', owner: {id: upper},
                startDate: '2027-06-01', endDate: '2027-06-03'};
            const root = await getRootRepository(AppDataSource.manager, type).save(values);
            const group = await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('event'), resourceType: type, resourceId: root.id, name: 'Delete after proof'});
            await removers[type](root.id, canonicalSession);
            expect(await getRootRepository(AppDataSource.manager, type).findOneBy({id: root.id})).toBeNull();
            expect(await AppDataSource.getRepository(PermissionGroup).findOneBy({id: group.id})).toBeNull();
        }
    }, 30_000);

    it.each(binaryProfileStorage)('writes real policy and membership FKs using retained uppercase $characterSet $storage Profile spelling', async encoding => {
        const {owner, profileId, resource} = await createBinaryProfileFixture(encoding, false);
        const groupId = await admin.withLockedPermissionWrite(resource, [owner.id, profileId], async (manager, context) => {
            expect(context.profileReferences).toEqual([{id: profileId, userId: owner.user!.id, guestId: null}]);
            await policies.writePermissionDecisions(manager, resource, {kind: 'personal', profileId: owner.id},
                [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]);
            const group = await policies.createPermissionGroup(manager, resource, 'Historical spelling member');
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
        const participant = await AppDataSource.transaction('REPEATABLE READ', manager => loadPermissionSources([eventReference],
            {accountKind: 'fullAccount', profileId: owner.id}, manager));
        expect(participant[0]).toMatchObject({status: 'complete', facts: {participant: true}});

        const poolId = await invoiceService.createPool(event.id, 'Binary Profile retraction scope', undefined, 'EQUAL', false, true, true);
        const valid = await invoiceService.saveInvoice({pool: {id: poolId}, registration: {id: registration.id}, amount: '3.00', status: 'NEW'}, runner.manager);
        const pool = await AppDataSource.getRepository(EventInvoicePool).findOneByOrFail({id: poolId});
        expect(await retractSavedInvoice(poolId, valid.id, owner.id, {confirmed: true, expectedRevision: pool.calculationRevision}))
            .toMatchObject({id: valid.id, status: 'RETRACTED'});
        const contested = await invoiceService.saveInvoice({pool: {id: poolId}, registration: {id: registration.id}, amount: '4.00', status: 'NEW'}, runner.manager);
        const other = await persistIntegrationProfile();
        expect(other.user!.id).not.toBe(owner.user!.id);
        const profiles = AppDataSource.getRepository(Profile);
        await profiles.update(other.id, {id: owner.id});
        const mixedId = `AbCdEf${owner.id.slice(6)}`;
        let retainedId = profileId;
        try {
            for (const spelling of [profileId, mixedId]) {
                if (spelling !== retainedId) await profiles.update(retainedId, {id: spelling});
                retainedId = spelling;
                // Distinct account Profiles can spell one logical UUID. A
                // canonical hit must not hide an arbitrary mixed-case companion.
                expect(await profiles.createQueryBuilder('storedProfile').select('storedProfile.id', 'id')
                    .addSelect('storedProfile.user_id', 'userId').where('storedProfile.id IN (:...ids)', {ids: [owner.id, retainedId]})
                    .orderBy('storedProfile.user_id').getRawMany()).toEqual([{id: retainedId, userId: owner.user!.id}, {id: owner.id, userId: other.user!.id}]);
                const before = await snapshotMigrationDatabase(runner);
                const failure = {name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'};
                await expect(userService.getProfileReferences(runner.manager, [owner.id])).rejects.toMatchObject(failure);
                await expect(userService.getProfileReferences(runner.manager, [retainedId])).rejects.toMatchObject(failure);
                await expect(userService.isSameProfileReference(runner.manager, owner.id, retainedId)).rejects.toMatchObject(failure);
                await expect(userService.isSameProfileReference(runner.manager, retainedId, owner.id)).rejects.toMatchObject(failure);
                const currentPool = await AppDataSource.getRepository(EventInvoicePool).findOneByOrFail({id: poolId});
                await expect(retractSavedInvoice(poolId, contested.id, owner.id, {confirmed: true, expectedRevision: currentPool.calculationRevision}))
                    .rejects.toMatchObject(failure);
                expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            }
        } finally {
            if (retainedId !== profileId) await profiles.update(retainedId, {id: profileId});
            await profiles.delete(owner.id);
        }
    }, 30_000);

    it.each(binaryProfileStorage)('preserves legacy prerequisite and tuple identity using retained uppercase $characterSet $storage Profile spelling', async encoding => {
        const {owner, profileId, root} = await createBinaryProfileFixture(encoding, true);
        const actor = await AppDataSource.getRepository(Profile).findOneOrFail({where: {id: profileId}, relations: {user: true}});
        const session = {profile: actor, auth: {user: actor.user!}} satisfies SessionLike;
        // The real permission-specific prerequisite resolves canonical input to
        // retained binary Profile spelling before the existing administrator owner.
        expect(await applyEntityAdministrator('packing', root.id, owner.id, {kind: 'add', mask: 0, createdBy: owner.user!.id})).toBe('saved');
        expect(await readEntityAdministratorBaseline('packing', root.id, owner.id, session)).toMatchObject({mask: 0, editToken: expect.any(String)});
        expect(await applyEntityAdministrator('packing', root.id, profileId, {kind: 'update', mask: PERM.ACCESS_VIEW})).toBe('saved');
        expect(await readEntityAdministratorBaseline('packing', root.id, profileId, session)).toMatchObject({mask: PERM.ACCESS_VIEW});
        for (const missing of [randomUUID(), 'missing-profile']) {
            expect(await applyEntityAdministrator('packing', root.id, missing, {kind: 'add'})).toBe('profile-missing');
            await expect(readEntityAdministratorBaseline('packing', root.id, missing, session)).rejects.toMatchObject({code: 'NOT_FOUND'});
        }

        const grantRepository = AppDataSource.getRepository(EntityAdminAssignment);
        const duplicateGrant = await grantRepository.save({entityType: 'packing', entityId: root.id.toUpperCase(),
            profile: {id: profileId}, perms: PERM.EDIT_META, createdBy: owner.user!.id});
        const defaultRepository = AppDataSource.getRepository(EntityPermissions);
        const defaultRows = await defaultRepository.save([
            {entityType: 'packing', entityId: root.id, audience: 'public', perms: 0},
            {entityType: 'packing', entityId: root.id.toUpperCase(), audience: 'public', perms: PERM.ACCESS_VIEW},
        ]);
        const before = await grantRepository.find({order: {id: 'ASC'}});
        const beforeDefaults = await defaultRepository.find({order: {id: 'ASC'}});
        const scopeFailure = {name: 'PermissionStorageScopeError'};
        try {
            await expect(admin.getAdminGrant('packing', root.id, owner.id)).rejects.toMatchObject(scopeFailure);
            await expect(admin.getIds('packing', owner.id, PERM.ACCESS_VIEW)).rejects.toMatchObject(scopeFailure);
            await expect(admin.listAdmins('packing', root.id)).rejects.toMatchObject(scopeFailure);
            await expect(admin.getEntityPermissionInputs([{entityType: 'packing', entityId: root.id}], owner.id)).rejects.toMatchObject(scopeFailure);
            await expect(admin.getDefaultPerms('packing', root.id)).rejects.toMatchObject(scopeFailure);
            await expect(admin.updateAdminPerms('packing', root.id, owner.id, 0)).rejects.toMatchObject(scopeFailure);
            await expect(admin.removeAdmin('packing', root.id, owner.id)).rejects.toMatchObject(scopeFailure);
            await expect(admin.addAdmin('packing', root.id, owner.id, 0)).rejects.toMatchObject(scopeFailure);
            await expect(admin.updatePerms('packing', root.id, {public: 0})).rejects.toMatchObject(scopeFailure);
            expect(await grantRepository.find({order: {id: 'ASC'}})).toEqual(before);
            expect(await defaultRepository.find({order: {id: 'ASC'}})).toEqual(beforeDefaults);
        } finally {
            await grantRepository.delete(duplicateGrant.id);
            await defaultRepository.delete(defaultRows.map(row => row.id));
        }

        const retainedGrant = await admin.getAdminGrant('packing', root.id, owner.id);
        await grantRepository.update(retainedGrant!.id, {entityId: root.id.toUpperCase()});
        await admin.updateAdminPerms('packing', root.id, owner.id, 0);
        expect(await admin.getAdminGrant('packing', root.id, owner.id)).toMatchObject({id: retainedGrant!.id,
            entityId: root.id.toUpperCase(), perms: 0, createdBy: owner.user!.id, track: {createdAt: retainedGrant!.track.createdAt}});
        await admin.removeAdmin('packing', root.id, owner.id);
        expect(await admin.getAdminGrant('packing', root.id, owner.id)).toBeNull();

        // Numeric item IDs are opaque strings, not UUIDs or numbers to coerce.
        // Both the read owner and native writes must retain their exact spelling.
        await admin.addAdmin('packingItem', '0007', owner.id, 0, owner.user!.id);
        expect(await admin.getAdminGrant('packingItem', '7', owner.id)).toBeNull();
        expect(await admin.getAdminGrant('packingItem', '0007', owner.id)).toMatchObject({entityId: '0007', perms: 0});
        await admin.updateAdminPerms('packingItem', '7', owner.id, PERM.ACCESS_VIEW);
        await admin.removeAdmin('packingItem', '7', owner.id);
        expect(await admin.getProfilePerms('packingItem', '0007', owner.id)).toBe(0);
        await admin.updatePerms('packingItem', '0007', {public: PERM.ACCESS_VIEW});
        expect(await admin.getDefaultPerms('packingItem', '7')).toEqual({});
        expect(await admin.getDefaultPerms('packingItem', '0007')).toEqual({public: PERM.ACCESS_VIEW});

        const retained = await defaultRepository.save({entityType: 'packing', entityId: root.id.toUpperCase(), audience: 'guest', perms: 0});
        await admin.updatePerms('packing', root.id, {guest: PERM.ACCESS_VIEW, public: 0});
        expect(await defaultRepository.findOneByOrFail({id: retained.id})).toMatchObject({entityId: root.id.toUpperCase(), perms: PERM.ACCESS_VIEW,
            track: {createdAt: retained.track.createdAt}});
        expect(await admin.getDefaultPerms('packing', root.id)).toEqual({guest: PERM.ACCESS_VIEW, public: 0});
    }, 30_000);

    it.each(
        (['member', 'registration', 'owner', 'eventOwner'] as const).flatMap(kind => ciIdentityStorage.map(encoding => ({kind, ...encoding})))
    )('rejects $characterSet CI Profile aliases in actual $kind sources but retains valid UUID casing', async ({kind, characterSet, collation}) => {
        await prepareTextIdentity(kind === 'registration' ? ['profiles', 'guests'] : 'profiles', 'char', collation, characterSet);
        const original = await persistIntegrationProfile();
        const profileId = `abcdef${randomUUID().slice(6)}`;
        await AppDataSource.getRepository(Profile).update(original.id, {id: profileId});
        const owner = await persistIntegrationProfile();
        const recipient = {accountKind: 'fullAccount', profileId} as const;
        const actor = await AppDataSource.getRepository(Profile).findOneOrFail({where: {id: profileId}, relations: {user: true}});
        const session = {profile: actor, auth: {user: actor.user!}} satisfies SessionLike;
        const read = {capability: 'resource.read', responsibility: 'use'} as const;
        const healthy = await AppDataSource.getRepository(PackingList).save({id: randomUUID(), title: 'Independent healthy source', owner: {id: owner.id}});
        const healthyResource = {resourceType: 'packing', resourceId: healthy.id} as const;
        const healthyPolicy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({policyData: inlinePolicyData('event'), ...healthyResource, audience: 'everyone'});
        await setPolicyCells('audience', healthyPolicy.id, [{...read, value: 'allow'}]);

        for (const uppercase of [false, true]) {
            const storedProfileId = uppercase ? profileId.toUpperCase() : `á${profileId.slice(1)}`;
            let event: Event | undefined;
            let root: PackingList | undefined;
            let group: PermissionGroup | undefined;
            let policyId: number | undefined;
            let legacyPolicyId: number | undefined;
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
                    group = await AppDataSource.getRepository(PermissionGroup).save({policyData: inlinePolicyData('event'), ...reference, name: 'Physical member source'});
                    await setPolicyCells('group', group.id, [{...read, value: 'allow'}]);
                    await AppDataSource.getRepository(PermissionGroupMember).save({groupId: group.id, profileId: storedProfileId});
                } else {
                    const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({policyData: inlinePolicyData('event'), ...reference,
                        audience: kind === 'registration' ? 'participant' : 'everyone'});
                    policyId = policy.id;
                    await setPolicyCells('audience', policyId, [{...read, value: 'allow'}]);
                    if (kind === 'registration') {
                        // Neither a registration nor ownership exists for this viewer yet.
                        expect(await isRegisteredForEvent(profileId, event!.id)).toBe(false);
                        await AppDataSource.getRepository(EventRegistration).save({event: {id: event!.id}, profile: {id: storedProfileId},
                            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
                    }
                }
                if (kind === 'registration' || kind === 'eventOwner') {
                    // This live compatibility helper deliberately accepts registration
                    // OR Event ownership, while requiring the actual UUID identity.
                    expect(await isRegisteredForEvent(profileId, event!.id)).toBe(uppercase);
                    const legacy = await AppDataSource.getRepository(EntityPermissions).save({entityType: 'packing', entityId: root.id,
                        audience: 'participant', perms: 0});
                    legacyPolicyId = legacy.id;
                    await expectLegacyParticipantMask({entityType: 'packing', entityId: root.id, ownerId: owner.id, eventId: event!.id},
                        session, legacy.id, uppercase);
                }
                const request = {resource: reference, recipient, context: 'ordinary', pairs: [read]} as const;
                const direct = await evaluatePermissions(request);
                const batch = await evaluatePermissionBatch({recipient, requests: [request]});
                const sql = await withPermissionQuery({resourceType: 'packing', recipient, context: 'ordinary', requiredPairs: [read]},
                    scope => scope.where(`${scope.alias}.id = :id`, {id: reference.resourceId}), query => query.getCount());
                if (kind === 'registration') {
                    await assertActivityProfileProjectionScopes(owner, storedProfileId, profileId, uppercase);
                    // Ordinary Event membership and its existing overview projection
                    // must reject the malformed alias too, not merely P3's preflight.
                    expect(await getEventParticipationQuery(profileId).andWhere('event.id = :id', {id: event!.id}).getCount())
                        .toBe(uppercase ? 1 : 0);
                    const registered = (await getRegisteredEventsFor(profileId)).find(value => value.id === event!.id);
                    if (uppercase) expect(registered?.registrations).toEqual([expect.objectContaining({profileId: storedProfileId})]);
                    else expect(registered).toBeUndefined();
                    const ownRegistration = await eventService.getRegistrationFor(profileId, event!.id);
                    if (uppercase) expect(ownRegistration).toMatchObject({profileId: storedProfileId, dietaryChoices: []});
                    else expect(ownRegistration).toBeNull();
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
                        expect((await admin.readPermissionAccess([reference]))[0]?.groups[0]?.memberProfileIds).toEqual([storedProfileId]);
                    } else await expect(admin.readPermissionAccess([reference])).rejects.toMatchObject({name: 'PermissionStorageScopeError'});
                }
                if (uppercase) {
                    expect(direct).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
                    expect(batch).toMatchObject({status: 'complete', entries: [{results: [{effectiveValue: 'allow'}]}]});
                    expect(sql).toEqual({status: 'complete', value: 1});
                    if (kind === 'registration' || kind === 'eventOwner') {
                        const facts = await AppDataSource.transaction('REPEATABLE READ', manager => loadPermissionSources([reference], recipient, manager));
                        // D03's Participant stays actual registration even though the
                        // live compatibility helper also admits a genuine Event owner.
                        expect(facts[0]).toMatchObject({status: 'complete', facts: {participant: kind === 'registration'}});
                    }
                } else {
                    // An independent local Allow cannot turn malformed ownership
                    // into nonowner absence. Matching memberships likewise stay failures.
                    expect(direct).toEqual({status: 'failed', reason: 'incomplete'});
                    expect(batch).toEqual({status: 'failed', resource: reference, reason: 'incomplete'});
                    expect(sql).toEqual({status: 'failed', reason: 'incomplete'});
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
                    expect(own).toHaveLength(uppercase ? 2 : 1);
                    expect((await eventService.getRegistrationsForEvent(event!.id)).map(row => row.id).sort())
                        .toEqual(before.map(row => row.id).sort());
                    expect(await eventService.getEventRegistrationCount(event!.id)).toBe(before.length);
                    if (uppercase) {
                        expect((await eventService.getEventParticipantRows(event!.id)).find(row => row.id === own[0].id)?.profile.id).toBe(profileId);
                    } else await expect(eventService.getEventParticipantRows(event!.id)).rejects.toMatchObject({name: 'EventRegistrationScopeError'});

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
                    } else {
                        expect(await invoiceService.getProfile(storedProfileId, runner.manager)).toBeNull();
                        await expect(invoiceService.getInvoiceWithRegistration(poolId, invoice.id)).rejects.toMatchObject({name: 'EventRegistrationScopeError'});
                        await expect(invoiceService.getShareWithRegistration(poolId, share.id)).rejects.toMatchObject({name: 'EventRegistrationScopeError'});
                        await expect(invoiceService.getInvoiceWithRegistration(poolId, recorded.id)).rejects.toMatchObject({name: 'InvoiceProfileScopeError'});
                    }
                    // Nullable organizer attribution retains its stored display
                    // snapshot without requiring a surviving Profile or registration.
                    expect(await invoiceService.getInvoiceWithRegistration(poolId, detached.id)).toMatchObject({registration: null,
                        recordedByProfile: null, recordedByName: 'Retained detached recorder'});
                    expect(await snapshotMigrationDatabase(runner)).toEqual(financialBefore);
                    const financialPool = await AppDataSource.getRepository(EventInvoicePool).findOneByOrFail({id: poolId});
                    const retraction = retractSavedInvoice(poolId, invoice.id, profileId,
                        {confirmed: true, expectedRevision: financialPool.calculationRevision});
                    if (uppercase) {
                        expect(await retraction).toMatchObject({id: invoice.id, status: 'RETRACTED'});
                        expect(await AppDataSource.getRepository(EventInvoice).findOneByOrFail({id: recorded.id}))
                            .toMatchObject({recordedByName: 'Original recorder snapshot', recordedByProfileId: storedProfileId});
                    } else {
                        await expect(retraction).rejects.toMatchObject({name: 'EventRegistrationScopeError'});
                        expect(await snapshotMigrationDatabase(runner)).toEqual(financialBefore);
                    }

                    // Persistence retains its first-record update behavior, distinct
                    // from getRegistrationFor's latest-history/dietary projection.
                    const writtenId = await eventService.register(event!.id, '2027-06-01', '2027-06-02', profileId, ['VEGAN']);
                    if (uppercase) {
                        expect(writtenId).toBe(own[0].id);
                        expect(await registrations.findOneByOrFail({id: writtenId})).toMatchObject({profileId: storedProfileId,
                            arrivalDate: '2027-06-01', departureDate: '2027-06-02'});
                        expect(await eventService.getRegistrationFor(profileId, event!.id)).toMatchObject({id: own[1].id,
                            dietaryChoices: [expect.objectContaining({choice: 'VEGAN', additionalInfo: 'Latest own record'})]});
                    } else {
                        expect(writtenId).not.toBe(own[0].id);
                        expect(await registrations.findOneByOrFail({id: own[0].id})).toEqual(own[0]);
                    }
                    await registrations.save({event: {id: event!.id}, profile: {id: profileId},
                        arrivalDate: '2027-06-02', departureDate: '2027-06-03'});
                    await eventService.deleteRegistrationFor(event!.id, profileId);
                    expect(await eventService.getRegistrationFor(profileId, event!.id)).toBeNull();
                    expect(await registrations.find({where: {event: {id: event!.id}}, order: {id: 'ASC'}}))
                        .toEqual(uppercase ? before.filter(row => row.profileId !== storedProfileId) : before);
                }
            } finally {
                if (group) await AppDataSource.getRepository(PermissionGroup).delete(group.id);
                if (policyId) await AppDataSource.getRepository(PermissionAudiencePolicy).delete(policyId);
                if (legacyPolicyId) await AppDataSource.getRepository(EntityPermissions).delete(legacyPolicyId);
                if (root) await AppDataSource.getRepository(PackingList).delete(root.id);
                if (event) await AppDataSource.getRepository(Event).delete(event.id);
            }
        }
        if (kind === 'registration') await assertGuestContactProjectionScopes(owner);
    }, 60_000);

    it.each((['registration', 'owner'] as const).flatMap(kind => ciIdentityStorage.map(encoding => ({kind, ...encoding}))))(
        'keeps anonymous legacy admission absent with a retained empty $characterSet Profile $kind FK', async ({kind, characterSet, collation}) => {
            await prepareTextIdentity('profiles', 'char', collation, characterSet);
            const retained = await persistIntegrationProfile();
            const owner = await persistIntegrationProfile();
            const event = await AppDataSource.getRepository(Event).save({id: randomUUID(), title: 'Empty physical Profile source',
                owner: {id: kind === 'owner' ? retained.id : owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
            const registration = kind === 'registration' ? await AppDataSource.getRepository(EventRegistration).save({event: {id: event.id},
                profile: {id: retained.id}, arrivalDate: '2027-06-01', departureDate: '2027-06-03'}) : undefined;
            const child = await AppDataSource.getRepository(PackingList).save({id: randomUUID(), title: 'Anonymous participant child',
                owner: {id: owner.id}, event: {id: event.id}});
            const policy = await AppDataSource.getRepository(EntityPermissions).save({entityType: 'packing', entityId: child.id,
                audience: 'participant', perms: 0});

            // A native UPDATE bypasses generated-ID insertion and exercises the
            // real FK cascades. Reload raw evidence so empty cannot become NULL.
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

            // Empty is the engine's anonymous sentinel, not a usable actor. Both
            // source factories and real single/batch child admission must agree.
            expect(await isRegisteredForEvent('', event.id)).toBe(false);
            expect(await getEventParticipationQuery('').andWhere('event.id = :id', {id: event.id}).getCount()).toBe(0);
            expect(await getEventRegistrationSourceQuery('', runner.manager, true).getExists()).toBe(false);
            expect(await getOwnedEventSourceQuery('', [event.id], runner.manager).getExists()).toBe(false);
            expect(await getRegisteredEventsFor('')).toEqual([]);
            expect(await admin.createManagedEntityQuery(AppDataSource.getRepository(Event), 'event', '').getCount()).toBe(0);
            expect(await userService.isOverviewMember('', {type: 'event', id: event.id}, runner.manager)).toBe(false);
            await expectLegacyParticipantMask({entityType: 'packing', entityId: child.id, ownerId: owner.id, eventId: event.id}, {}, policy.id, false);
        }, 30_000);

    it.each(ciIdentityStorage)('preserves $characterSet legacy tuple aliases across actual reads and writes', async ({characterSet, collation}) => {
        await prepareTextIdentity('profiles', 'char', collation, characterSet, true);
        const initial = await persistIntegrationProfile();
        const profileId = `abcdef${randomUUID().slice(6)}`;
        await AppDataSource.getRepository(Profile).update(initial.id, {id: profileId});
        const viewer = await AppDataSource.getRepository(Profile).findOneOrFail({where: {id: profileId}, relations: {user: true}});
        const owner = await persistIntegrationProfile();
        const session = {profile: viewer, auth: {user: viewer.user!}} satisfies SessionLike;
        const root = await AppDataSource.getRepository(PackingList).save({id: `abcdef${randomUUID().slice(6)}`,
            title: 'Legacy tuple identity preservation', owner: {id: owner.id}});
        const descriptor = {entityType: 'packing', entityId: root.id, ownerId: owner.id} as const;
        const grants = AppDataSource.getRepository(EntityAdminAssignment);
        const defaults = AppDataSource.getRepository(EntityPermissions);
        for (const kind of ['kindCase', 'kindAccent', 'resource', 'profile'] as const) {
            const entityType = (kind === 'kindCase' ? 'Packing' : kind === 'kindAccent' ? 'pácking' : 'packing') as 'packing';
            const entityId = kind === 'resource' ? `á${root.id.slice(1)}` : root.id;
            const storedProfileId = kind === 'profile' ? `á${profileId.slice(1)}` : profileId;
            const grant = await grants.save({entityType, entityId, profile: {id: storedProfileId},
                perms: PERM.ACCESS_VIEW, createdBy: owner.user!.id});
            const audience = kind === 'profile' ? undefined : await defaults.save({entityType, entityId, audience: 'public', perms: PERM.ACCESS_VIEW});
            const beforeGrants = await grants.createQueryBuilder('stored').orderBy('stored.id').getRawMany();
            const beforeDefaults = await defaults.find({order: {id: 'ASC'}});
            const failure = {name: 'PermissionStorageScopeError'};
            try {
                await expectLegacyMask(descriptor, session, 0);
                expect(await admin.getAdminGrant('packing', root.id, profileId)).toBeNull();
                expect(await admin.getProfilePerms('packing', root.id, profileId)).toBe(0);
                expect(await admin.isAdmin('packing', root.id, profileId)).toBe(false);
                const authoredIds = await admin.getIds('packing', profileId, PERM.ACCESS_VIEW);
                // Discovery has no requested root identity and retains raw authored
                // IDs; an unknown candidate must never become the canonical root.
                expect(authoredIds).toEqual(kind === 'resource' ? [entityId] : []);
                expect(authoredIds).not.toContain(root.id);
                expect(await admin.getDefaultPerms('packing', root.id)).toEqual({});
                expect(await admin.createManagedEntityQuery(AppDataSource.getRepository(PackingList), 'packing', profileId)
                    .andWhere('entity.id = :id', {id: root.id}).getCount()).toBe(0);
                if (kind === 'profile') await expect(admin.listAdmins('packing', root.id)).rejects.toMatchObject(failure);
                else expect(await admin.listAdmins('packing', root.id)).toEqual([]);
                await expect(admin.updateAdminPerms('packing', root.id, profileId, 0)).rejects.toMatchObject(failure);
                await expect(admin.removeAdmin('packing', root.id, profileId)).rejects.toMatchObject(failure);
                await expect(admin.addAdmin('packing', root.id, profileId, 0)).rejects.toMatchObject(failure);
                if (audience) {
                    // A collision in a later audience refuses the whole native
                    // bulk save before an earlier new audience can be persisted.
                    await expect(admin.updatePerms('packing', root.id, {guest: PERM.EDIT_META, public: 0})).rejects.toMatchObject(failure);
                }
                expect(await grants.createQueryBuilder('stored').orderBy('stored.id').getRawMany()).toEqual(beforeGrants);
                expect(await defaults.find({order: {id: 'ASC'}})).toEqual(beforeDefaults);
            } finally {
                await grants.delete(grant.id);
                if (audience) await defaults.delete(audience.id);
            }
        }
    }, 60_000);

    it('retains native bulk default upsert after a concurrent canonical insert outside an older RR snapshot', async () => {
        await prepareTextIdentity('profiles', 'char');
        const repository = AppDataSource.getRepository(EntityPermissions);
        let originalPublic: EntityPermissions | undefined;
        let originalGuest: EntityPermissions | undefined;
        await AppDataSource.transaction('REPEATABLE READ', async manager => {
            expect(await admin.getDefaultPerms('packingItem', '19', manager)).toEqual({});
            await admin.updatePerms('packingItem', '19', {public: 0, guest: PERM.EDIT_META});
            originalPublic = await repository.findOneByOrFail({entityType: 'packingItem', entityId: '19', audience: 'public'});
            originalGuest = await repository.findOneByOrFail({entityType: 'packingItem', entityId: '19', audience: 'guest'});
            // The transaction still sees its real old snapshot; native duplicate
            // resolution must update the newly committed canonical tuple anyway.
            expect(await admin.getDefaultPerms('packingItem', '19', manager)).toEqual({});
            const statements: string[] = [];
            const logQuery = AppDataSource.logger.logQuery.bind(AppDataSource.logger);
            const observer = vi.spyOn(AppDataSource.logger, 'logQuery').mockImplementation((query, parameters, connection) => {
                if (connection === manager.queryRunner && query.startsWith('INSERT INTO `entity_permissions`')) statements.push(query);
                logQuery(query, parameters, connection);
            });
            try {
                await admin.updatePerms('packingItem', '19', {public: PERM.ACCESS_VIEW, authenticated: 0}, manager);
                expect(statements).toHaveLength(1);
            } finally {
                observer.mockRestore();
            }
        });
        expect(await repository.findOneByOrFail({id: originalPublic!.id})).toMatchObject({perms: PERM.ACCESS_VIEW,
            track: {createdAt: originalPublic!.track.createdAt}});
        expect(await repository.findOneByOrFail({id: originalGuest!.id})).toEqual(originalGuest);
        expect(await admin.getDefaultPerms('packingItem', '19')).toEqual({public: PERM.ACCESS_VIEW, guest: PERM.EDIT_META, authenticated: 0});

        await AppDataSource.transaction('REPEATABLE READ', async manager => {
            expect((await admin.getDefaultPerms('packingItem', '19', manager)).public).toBe(PERM.ACCESS_VIEW);
            await admin.updatePerms('packingItem', '19', {public: 0});
            // Equal-to-snapshot is not equal-to-current: this submitted mask must
            // still reach the native write after another writer committed zero.
            await admin.updatePerms('packingItem', '19', {public: PERM.ACCESS_VIEW}, manager);
        });
        expect((await admin.getDefaultPerms('packingItem', '19')).public).toBe(PERM.ACCESS_VIEW);

        const authored = await repository.findOneByOrFail({id: originalPublic!.id});
        const oldTimestamp = new Date('2001-01-01T00:00:00.000Z');
        await repository.update(authored.id, {track: {updatedAt: oldTimestamp}});
        await admin.updatePerms('packingItem', '19', {public: PERM.ACCESS_VIEW});
        expect((await repository.findOneByOrFail({id: authored.id})).track.updatedAt).toEqual(oldTimestamp);
    }, 30_000);

    it('decodes only legacy CHAR padding through the same supplied SESSION-mode manager', async () => {
        await prepareTextIdentity('profiles', 'char');
        const viewer = await persistIntegrationProfile();
        const owner = await persistIntegrationProfile();
        const session = {profile: viewer, auth: {user: viewer.user!}} satisfies SessionLike;
        const modeQuery = runner.manager.getRepository(Profile).createQueryBuilder('modeProfile')
            .select('@@SESSION.sql_mode', 'mode').where('modeProfile.id = :modeProfileId', {modeProfileId: viewer.id});
        const currentMode = await modeQuery.getRawOne<{mode: string}>();
        const paddedMode = [...new Set([...currentMode!.mode.split(',').filter(Boolean), 'PAD_CHAR_TO_FULL_LENGTH'])].join(',');
        try {
            // SQL mode belongs to this connection. Unfenced item writes keep this
            // supplied manager rather than starting a separate root transaction.
            await runner.query('SET SESSION sql_mode = ?', [paddedMode]);
            await admin.addAdmin('packingItem', '0007', viewer.id, PERM.EDIT_META, owner.user!.id, runner.manager);
            await admin.updatePerms('packingItem', '0007', {public: PERM.ACCESS_VIEW}, runner.manager);
            const physical = await runner.manager.getRepository(EntityAdminAssignment).createQueryBuilder('stored')
                .select('stored.entity_id', 'entityId').getRawOne<{entityId: string}>();
            expect(physical!.entityId).toBe('0007'.padEnd(36, ' '));
            const grant = await admin.getAdminGrant('packingItem', '0007', viewer.id, runner.manager);
            expect(grant).toMatchObject({entityId: '0007', perms: PERM.EDIT_META, createdBy: owner.user!.id});
            expect(await admin.getDefaultPerms('packingItem', '0007', runner.manager)).toEqual({public: PERM.ACCESS_VIEW});
            const view = await evaluateSubject({kind: 'item', item: {entityType: 'packingItem', entityId: '0007', ownerId: owner.id},
                parent: {entityType: 'packing', entityId: randomUUID(), ownerId: owner.id}}, session, undefined, runner.manager);
            expect(view.mask).toBe(PERM.EDIT_META | PERM.ACCESS_VIEW);
            // Input remains exact. Structural CHAR decoding cannot turn a
            // differently spelled or explicitly space-suffixed input into this ID.
            for (const other of ['7', '0007 ']) {
                expect(await admin.getAdminGrant('packingItem', other, viewer.id, runner.manager)).toBeNull();
                expect(await admin.getDefaultPerms('packingItem', other, runner.manager)).toEqual({});
            }
            await expect(admin.updateAdminPerms('packingItem', '0007 ', viewer.id, 0, runner.manager))
                .rejects.toMatchObject({name: 'PermissionStorageScopeError'});
            await expect(admin.updatePerms('packingItem', '0007 ', {public: 0}, runner.manager))
                .rejects.toMatchObject({name: 'PermissionStorageScopeError'});
            await admin.updateAdminPerms('packingItem', '0007', viewer.id, 0, runner.manager);
            expect(await admin.getAdminGrant('packingItem', '0007', viewer.id, runner.manager)).toMatchObject({id: grant!.id, entityId: '0007', perms: 0});
            await admin.removeAdmin('packingItem', '0007', viewer.id, runner.manager);
            expect(await admin.getAdminGrant('packingItem', '0007', viewer.id, runner.manager)).toBeNull();
        } finally {
            await runner.query('SET SESSION sql_mode = ?', [currentMode!.mode]);
        }
        expect(await modeQuery.getRawOne()).toEqual(currentMode);
    }, 30_000);

    it('keeps canonical policy-source identity under supported ai_cs storage with an uppercase physical Event', async context => {
        const collation = await findAiCsCollation();
        if (!collation) context.skip('This server has no supported accent-insensitive, case-sensitive fixture collation');
        await prepareTextIdentity('events', 'varchar');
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
            await runner.query(`ALTER TABLE ${table} MODIFY resource_id char(36) CHARACTER SET utf8mb4 COLLATE ${collation} NOT NULL`);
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
            const request = {resource, recipient, context: 'ordinary', pairs: [read]} as const;
            const selection = {resourceType: 'event', recipient, context: 'ordinary', requiredPairs: [read]} as const;
            const scope = (query: {alias: string; where: (condition: string, values: {selectedId: string}) => unknown}) =>
                query.where(`${query.alias}.id = :selectedId`, {selectedId: physicalId});
            expect(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
            expect(await withPermissionQuery(selection, scope, query => query.getCount())).toEqual({status: 'complete', value: 1});

            // Policy owners use canonical logical UUID scope, independently of
            // the retained physical Root spelling.
            for (const lower of [true, false]) {
                await AppDataSource.getRepository(PermissionAudiencePolicy).update(inactive.id,
                    {resourceId: lower ? `á${canonicalId.slice(1)}` : `Á${physicalId.slice(1)}`});
                const direct = await evaluatePermissions(request);
                const relational = await withPermissionQuery(selection, scope, query => query.getCount());
                if (lower) {
                    expect(direct).toEqual({status: 'failed', reason: 'incomplete'});
                    expect(relational).toEqual({status: 'failed', reason: 'incomplete'});
                } else {
                    expect(direct).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
                    expect(relational).toEqual({status: 'complete', value: 1});
                }
            }
        } finally {
            if (headers.length) await AppDataSource.getRepository(PermissionAudiencePolicy).delete(headers);
            await AppDataSource.getRepository(Event).delete(physicalId);
            await runner.query(`ALTER TABLE ${table} MODIFY ${original}`);
        }
    }, 30_000);

    it('keeps raw actor spelling in the cache key when ai_cs registration completeness differs', async context => {
        const collation = await findAiCsCollation();
        if (!collation) context.skip('This server has no supported accent-insensitive, case-sensitive fixture collation');
        await prepareTextIdentity('profiles', 'varchar', collation);
        const owner = await persistIntegrationProfile();
        const actor = await persistIntegrationProfile();
        const logicalId = `abcdef${randomUUID().slice(6)}`;
        const physicalId = `A${logicalId.slice(1)}`;
        await AppDataSource.getRepository(Profile).update(actor.id, {id: physicalId});
        const event = await AppDataSource.getRepository(Event).save({id: randomUUID(), title: 'Raw actor cache isolation',
            owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
        const resource = {resourceType: 'event' as const, resourceId: event.id};
        const read = {capability: 'resource.read', responsibility: 'use'} as const;
        await AppDataSource.getRepository(PermissionAudiencePolicy).save({...resource, audience: 'participant',
            policyData: inlinePolicyData('event', [{...read, value: 'allow'}])});
        await AppDataSource.getRepository(EventRegistration).save([
            {event: {id: event.id}, profile: {id: physicalId}, arrivalDate: '2027-06-01', departureDate: '2027-06-03'},
            {event: {id: event.id}, profile: {id: `Á${physicalId.slice(1)}`}, arrivalDate: '2027-06-01', departureDate: '2027-06-03'},
        ]);
        const lower = {resource, recipient: {accountKind: 'fullAccount' as const, profileId: logicalId},
            context: 'ordinary' as const, pairs: [read]};
        const upper = {...lower, recipient: {...lower.recipient, profileId: physicalId}};
        closePermissionPolicyCache();
        try {
            // Both spellings name one UUID actor. Their broad physical candidate
            // scopes differ, so a complete lower-case fill cannot hide upper-case malformed evidence.
            expect(await evaluatePermissions(lower)).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
            expect(await evaluatePermissions(upper)).toEqual({status: 'failed', reason: 'incomplete'});
            expect(await checkPermissions(lower)).toEqual({status: 'complete', allowed: true});
            expect(await checkPermissions(upper)).toEqual({status: 'failed', reason: 'incomplete'});
            expect(await checkPermissions(lower)).toEqual({status: 'complete', allowed: true});
        } finally {
            closePermissionPolicyCache();
        }
    }, 30_000);

    it('keeps ai_cs Event participation independent of standalone and associated source selection', async context => {
        const collation = await findAiCsCollation();
        if (!collation) context.skip('This server has no supported accent-insensitive, case-sensitive fixture collation');
        await prepareTextIdentity('events', 'varchar', collation);
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const canonicalId = `abcdef${randomUUID().slice(6)}`;
        const physicalId = `A${canonicalId.slice(1)}`;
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
        const alias = await registrations.save({event: {id: `Á${physicalId.slice(1)}`}, profile: {id: viewer.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const eventRequest = {resource, recipient, context: 'ordinary', pairs: [read]} as const;
        const childRequest = {...eventRequest, resource: childResource};
        try {
            // The same real Event registration belongs to every source owner.
            // Canonical UUID lookup excludes a differently cased opaque alias;
            // raw stored FK evidence remains intact and actual participation stays true.
            expect(await registrations.createQueryBuilder('registered').select('registered.event_id', 'eventId')
                .where('registered.id = :id', {id: alias.id}).getRawOne()).toEqual({eventId: `Á${physicalId.slice(1)}`});
            for (const request of [eventRequest, childRequest]) {
                expect.soft(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
            }
            for (const requests of [[eventRequest, childRequest], [childRequest, eventRequest]]) {
                expect.soft(await evaluatePermissionBatch({recipient, requests}))
                    .toMatchObject({status: 'complete', entries: [{results: [{effectiveValue: 'allow'}]}, {results: [{effectiveValue: 'allow'}]}]});
            }
            for (const [resourceType, selectedId] of [['event', physicalId], ['packing', child.id]] as const) {
                expect.soft(await withPermissionQuery({resourceType, recipient, context: 'ordinary', requiredPairs: [read]},
                    scope => scope.where(`${scope.alias}.id = :selectedId`, {selectedId}), query => query.getCount()))
                    .toEqual({status: 'complete', value: 1});
            }
        } finally {
            await registrations.delete([genuine.id, alias.id]);
            await policies.delete([eventPolicy.id, childPolicy.id]);
            await children.delete(child.id);
            await events.delete(physicalId);
        }
    }, 30_000);

    it('validates ai_cs registrations against the complete selected Event set across transport chunks', async context => {
        const collation = await findAiCsCollation();
        if (!collation) context.skip('This server has no supported accent-insensitive, case-sensitive fixture collation');
        await prepareTextIdentity('events', 'varchar', collation);
        const owner = await persistIntegrationProfile();
        const recipient = {accountKind: 'fullAccount', profileId: owner.id} as const;
        const canonicalId = `abcdef${randomUUID().slice(6)}`;
        const physicalId = canonicalId.toUpperCase();
        const opaqueId = `á${canonicalId.slice(1)}`;
        const events = AppDataSource.getRepository(Event);
        const selected = [physicalId, ...Array.from({length: 100}, () => randomUUID()), opaqueId];
        await events.insert(selected.map(id => ({id, title: 'Complete selected Event identity scope', owner: {id: owner.id},
            startDate: '2027-06-01', endDate: '2027-06-03'})));
        const registrations = AppDataSource.getRepository(EventRegistration);
        const registration = await registrations.save({event: {id: opaqueId}, profile: {id: owner.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const read = {capability: 'resource.read', responsibility: 'use'} as const;
        const request = (id: string) => ({resource: {resourceType: 'event' as const, resourceId: id}, recipient,
            context: 'ordinary' as const, pairs: [read]});
        const sql = (ids: readonly string[]) => withPermissionQuery({resourceType: 'event', recipient,
            context: 'ordinary', requiredPairs: [read]}, scope => scope.where(`${scope.alias}.id IN (:...selectedIds)`,
                {selectedIds: ids.map(id => id === canonicalId ? physicalId : id)}),
        query => query.getCount());
        try {
            // A broad candidate for A is exact evidence for selected opaque B.
            // Registration owns an expected-set proof, unlike header per-reference
            // preflight. Neither input order nor the 100-ID transport boundary changes it.
            for (const ids of [[canonicalId, opaqueId], [opaqueId, canonicalId],
                [canonicalId, ...selected.slice(1, -1), opaqueId], [opaqueId, ...selected.slice(1, -1), canonicalId]]) {
                expect.soft(await evaluatePermissionBatch({recipient, requests: ids.map(request)}))
                    .toMatchObject({status: 'complete', entries: expect.any(Array)});
                expect.soft(await sql(ids)).toEqual({status: 'complete', value: ids.length});
            }
            // With B outside the actual selection, its broad alias remains
            // malformed evidence for A and an owner shortcut cannot hide it.
            expect.soft(await evaluatePermissions(request(canonicalId))).toEqual({status: 'failed', reason: 'incomplete'});
            expect.soft(await sql([canonicalId])).toEqual({status: 'failed', reason: 'incomplete'});
        } finally {
            await registrations.delete(registration.id);
            await events.delete(selected);
        }
    }, 30_000);

    it.each(ciIdentityStorage)('refuses mixed genuine and accent-aliased $characterSet CI registrations before authorization', async ({characterSet, collation}) => {
        await prepareTextIdentity('events', 'char', collation, characterSet);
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
            expect(await evaluatePermissions(request)).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
            expect(await withPermissionQuery({resourceType: 'event', recipient, context: 'ordinary', requiredPairs: [read]},
                scope => scope.where(`${scope.alias}.id = :selectedEventId`, {selectedEventId: event.id}), query => query.getCount()))
                .toEqual({status: 'complete', value: 1});
        } finally {
            await registrations.delete([genuine.id, alias.id]);
            await AppDataSource.getRepository(PermissionAudiencePolicy).delete(policy.id);
            await AppDataSource.getRepository(Event).delete(event.id);
        }
    }, 30_000);

    it.each(ciIdentityStorage)('keeps $characterSet CI Event references exact for registration and owner alternatives', async ({characterSet, collation}) => {
        await prepareTextIdentity('events', 'char', collation, characterSet);
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const childOwner = await persistIntegrationProfile();
        const ownerSession = {profile: owner, auth: {user: owner.user!}} satisfies SessionLike;
        const viewerSession = {profile: viewer, auth: {user: viewer.user!}} satisfies SessionLike;
        const eventRepository = AppDataSource.getRepository(Event);
        const event = await eventRepository.save({id: `abcdef${randomUUID().slice(6)}`, title: 'Exact historical Event identity',
            owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
        const other = await eventRepository.save({id: randomUUID(), title: 'Unregistered other Event',
            owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
        const reference = {resourceType: 'event', resourceId: event.id} as const;
        const malformedEventId = `á${event.id.slice(1)}`;
        const recipient = {accountKind: 'fullAccount', profileId: viewer.id} as const;
        const read = {capability: 'resource.read', responsibility: 'use'} as const;
        const policy = await AppDataSource.getRepository(PermissionAudiencePolicy).save({policyData: inlinePolicyData('event'), ...reference, audience: 'participant'});
        await setPolicyCells('audience', policy.id, [{...read, value: 'allow'}]);
        const queryErrors = vi.spyOn(AppDataSource.logger, 'logQueryError');
        const child = await AppDataSource.getRepository(PackingList).save({id: randomUUID(), title: 'Legacy child Event admission',
            owner: {id: childOwner.id}, event: {id: event.id}});
        const childPolicy = await AppDataSource.getRepository(EntityPermissions).save({entityType: 'packing', entityId: child.id,
            audience: 'participant', perms: 0});
        const childDescriptor = {entityType: 'packing', entityId: child.id, ownerId: childOwner.id, eventId: event.id} as const;
        try {
            // The compatibility owner alternative remains real, while ownership
            // alone never manufactures D03 registration or admits an alias ID.
            expect(await isRegisteredForEvent(owner.id, event.id)).toBe(true);
            expect(await isRegisteredForEvent(owner.id, malformedEventId)).toBe(false);
            expect(await isRegisteredForEvent(viewer.id, event.id)).toBe(false);
            expect(await getEventParticipationQuery(owner.id).andWhere('event.id = :id', {id: event.id}).getCount()).toBe(0);
            await expectLegacyParticipantMask(childDescriptor, ownerSession, childPolicy.id, true);
            await expectLegacyParticipantMask(childDescriptor, viewerSession, childPolicy.id, false);

            const pools = AppDataSource.getRepository(EventInvoicePool);
            const aliasedPoolId = await invoiceService.createPool(event.id, 'Retained aliased default pool', undefined, 'EQUAL', true, false, true);
            await pools.update(aliasedPoolId, {event: {id: malformedEventId}});
            const retainedPool = await pools.findOneByOrFail({id: aliasedPoolId});
            expect(retainedPool.eventId).toBe(malformedEventId);
            expect(await invoiceService.hasEventPools(event.id)).toBe(false);
            expect(await invoiceService.listPools(event.id)).toEqual([]);
            await AppDataSource.transaction('READ COMMITTED', async manager => {
                expect(await invoiceService.lockEventPools(manager, event.id)).toEqual([]);
            });
            const exactPoolId = await invoiceService.createPool(event.id, 'Actual default enrollment', undefined, 'EQUAL', true, false, true);
            await pools.update(exactPoolId, {event: {id: event.id.toUpperCase()}});
            const exactPool = await pools.findOneByOrFail({id: exactPoolId});
            expect(await invoiceService.hasEventPools(event.id)).toBe(true);
            expect((await invoiceService.listPools(event.id)).map(pool => pool.id)).toEqual([exactPoolId]);

            for (const uppercase of [false, true]) {
                const storedEventId = uppercase ? event.id.toUpperCase() : malformedEventId;
                const registration = await AppDataSource.getRepository(EventRegistration).save({event: {id: storedEventId}, profile: {id: viewer.id},
                    arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
                try {
                    const physical = await AppDataSource.getRepository(EventRegistration).createQueryBuilder('registered')
                        .select('registered.event_id', 'eventId').where('registered.id = :id', {id: registration.id}).getRawOne();
                    expect(physical).toEqual({eventId: storedEventId});
                    const ownRegistration = await eventService.getRegistrationFor(viewer.id, event.id);
                    if (uppercase) expect(ownRegistration).toMatchObject({id: registration.id, dietaryChoices: []});
                    else expect(ownRegistration).toBeNull();
                    expect(await eventService.getRegistrationFor(viewer.id, malformedEventId)).toBeNull();
                    expect(await eventService.getRegistrationFor(viewer.id, other.id)).toBeNull();
                    expect(await isRegisteredForEvent(viewer.id, event.id)).toBe(uppercase);
                    expect(await isRegisteredForEvent(viewer.id, event.id.toUpperCase())).toBe(uppercase);
                    expect(await isRegisteredForEvent(viewer.id, malformedEventId)).toBe(false);
                    // Registration at A must not erase the requested B constraint.
                    expect(await isRegisteredForEvent(viewer.id, other.id)).toBe(false);
                    expect(await isRegisteredForEvent(owner.id, other.id)).toBe(true);
                    await expectLegacyParticipantMask(childDescriptor, viewerSession, childPolicy.id, uppercase);
                    await expectLegacyParticipantMask(childDescriptor, ownerSession, childPolicy.id, true);
                    await expectLegacyParticipantMask({...childDescriptor, eventId: other.id}, viewerSession, childPolicy.id, false);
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
                        expect(direct).toEqual({status: 'failed', reason: 'incomplete'});
                        expect(batch).toEqual({status: 'failed', resource: reference, reason: 'incomplete'});
                        expect(sql).toEqual({status: 'failed', reason: 'incomplete'});
                    }
                    const registrations = AppDataSource.getRepository(EventRegistration);
                    const before = await registrations.findOneByOrFail({id: registration.id});
                    expect((await eventService.getRegistrationsForEvent(event.id)).map(row => row.id)).toEqual(uppercase ? [registration.id] : []);
                    expect((await eventService.getEventParticipantRows(event.id)).map(row => row.id)).toEqual(uppercase ? [registration.id] : []);
                    expect(await eventService.getEventRegistrationCount(event.id)).toBe(uppercase ? 1 : 0);
                    const membership = await invoiceService.getPoolMembership(runner.manager, exactPool, registration.id);
                    if (uppercase) expect(membership.registration?.id).toBe(registration.id);
                    else expect(membership.registration).toBeNull();
                    expect((await invoiceService.getCalculationRows(runner.manager, exactPool)).registrations.map(row => row.id))
                        .toEqual(uppercase ? [registration.id] : []);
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
                    expect(await pools.findOneByOrFail({id: aliasedPoolId})).toEqual(retainedPool);
                    expect((await pools.findOneByOrFail({id: exactPoolId})).calculationRevision).toBeGreaterThan(0);
                } finally {
                    await AppDataSource.getRepository(EventRegistration).delete(registration.id);
                }
            }

            const issued = await eventService.createDeadlineBypassLink(event.id, owner.user!.id, {maxUses: 3});
            const links = AppDataSource.getRepository(EventRegBypassLink);
            const token = 'abcdef0123456789'.repeat(4);
            await links.update(issued.id, {token, event: {id: malformedEventId}});
            const retained = await links.findOneByOrFail({id: issued.id});
            expect(retained.eventId).toBe(malformedEventId);
            expect(await eventService.listDeadlineBypassLinks(event.id)).toEqual([]);
            expect(await eventService.getDeadlineBypassToken(event.id, token)).toBeNull();
            expect(await canBypassDeadlineWithToken(event.id, token)).toEqual({ok: false});
            await AppDataSource.transaction('READ COMMITTED', async manager => {
                expect(await eventService.lockDeadlineBypassLink(manager, event.id, issued.id)).toBeNull();
            });
            await eventService.revokeDeadlineBypassLink(event.id, issued.id);
            expect(await links.findOneByOrFail({id: issued.id})).toEqual(retained);

            await links.update(issued.id, {event: {id: event.id.toUpperCase()}});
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
            queryErrors.mockRestore();
            await AppDataSource.getRepository(EntityPermissions).delete(childPolicy.id);
            await AppDataSource.getRepository(PackingList).delete(child.id);
            await AppDataSource.getRepository(PermissionAudiencePolicy).delete(policy.id);
            await eventRepository.delete([event.id, other.id]);
        }
    }, 60_000);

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
                await policies.createPermissionGroup(manager, resource, 'Must not exist');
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

    it.each([
        {type: 'event', table: 'events', create: (ownerId: string, _complete: () => void) => eventService.createEventTx(ownerId,
            {title: 'New Event candidate', startDate: '2027-06-01', endDate: '2027-06-03'})},
        {type: 'activity', table: 'activity_plans', create: (ownerId: string, complete: () => void) => activityService.createActivityPlanTx(
            ownerId, 'New Activity candidate', '', '2027-06-01', '2027-06-03', [{title: 'Uncommitted child', day: '2027-06-01', pos: 0}], undefined, undefined, complete)},
        {type: 'packing', table: 'packing_lists', create: (ownerId: string, _complete: () => void) => packingService.createPackingListTx(
            ownerId, 'New Packing candidate', '', [{id: randomUUID(), title: 'Uncommitted child'}])},
        {type: 'drivers', table: 'drivers_lists', create: (ownerId: string, _complete: () => void) => driverService.createDriversList(ownerId, 'New Drivers candidate', '')},
        {type: 'survey', table: 'surveys', create: (ownerId: string, _complete: () => void) => surveyService.createSurveyTx(
            ownerId, 'New Survey candidate', '', [{weekday: 'MON', week: '1'}])},
    ] as const)('refuses generated $type creation over a retained UUID companion without changing stored evidence', async ({type, table, create}) => {
        await prepareTextIdentity(table, 'varchar');
        const owner = await persistIntegrationProfile();
        const canonicalId = 'abcdef00-0000-4000-8000-000000000051';
        const retainedId = canonicalId.toUpperCase();
        const repository = getRootRepository(AppDataSource.manager, type);
        const retained = {id: retainedId, title: 'Retained original Root', description: 'Preserved metadata', owner: {id: owner.id},
            startDate: '2027-06-01', endDate: '2027-06-03'};
        await repository.insert(retained);
        if (type === 'event' || type === 'packing') {
            // Public defaults use the fresh default-RR owner. Its pre-BEGIN key
            // preparation must retain this physical Root before writing the tuple.
            await admin.updatePerms(type, canonicalId, {public: 0});
            expect(await admin.getDefaultPerms(type, canonicalId)).toEqual({public: 0});
        }
        const before = await snapshotMigrationDatabase(runner);
        let completed = false;
        // Control only external randomness. The real app generator, creator,
        // TypeORM queries, transaction, constraints and completion path remain intact.
        const random = vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValueOnce(canonicalId);
        try {
            await expect(create(owner.id, () => { completed = true; })).rejects.toMatchObject({name: 'RootIdentityScopeError'});
            expect(random).toHaveBeenCalledTimes(1);
            expect(completed).toBe(false);
        } finally {
            random.mockRestore();
        }
        if (type === 'packing') await expect(packingService.createPackingList(canonicalId, owner.id, 'Explicit collision', ''))
            .rejects.toMatchObject({name: 'RootIdentityScopeError'});
        if (type === 'activity') await expect(activityService.createActivityPlan(canonicalId, owner.id, 'Explicit collision', '', '2027-06-01', '2027-06-03'))
            .rejects.toMatchObject({name: 'RootIdentityScopeError'});
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
        expect(await repository.findOneBy({id: canonicalId})).toBeNull();
    }, 30_000);

    it('keeps generated Event identity and explicit owner authoritative over metadata fields', async () => {
        await prepareTextIdentity('events', 'varchar');
        const owner = await persistIntegrationProfile();
        const other = await persistIntegrationProfile();
        const existingId = await eventService.createEventTx(other.id, {title: 'Original Event', startDate: '2027-06-01', endDate: '2027-06-03'});
        const repository = AppDataSource.getRepository(Event);
        const before = await repository.findOneByOrFail({id: existingId});
        const id = await eventService.createEventTx(owner.id, {id: existingId, owner: other, title: 'Separate new Event',
            startDate: '2027-07-01', endDate: '2027-07-03'});
        expect(id).not.toBe(existingId);
        expect(await repository.findOneByOrFail({id})).toMatchObject({id, ownerId: owner.id, title: 'Separate new Event'});
        expect(await repository.findOneByOrFail({id: existingId})).toEqual(before);
    }, 30_000);

    it('lets the native Event INSERT refuse a concurrent canonical creator after plain vacancy inspection', async () => {
        await prepareTextIdentity('events', 'varchar');
        const owner = await persistIntegrationProfile();
        const other = await persistIntegrationProfile();
        const id = 'abcdef00-0000-4000-8000-000000000052';
        const held = pauseAfterQuery((query, parameters) => query.includes('FROM `events`') && !query.includes('FOR UPDATE')
            && parameters?.includes(id) === true);
        const random = vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValueOnce(id).mockReturnValueOnce(id);
        const first = eventService.createEventTx(owner.id, {title: 'First pending creator', startDate: '2027-06-01', endDate: '2027-06-03'});
        const failed = expect(first).rejects.toMatchObject({name: 'QueryFailedError', driverError: {code: 'ER_DUP_ENTRY'}});
        try {
            await requireQueryAttempt(held.reached, first);
            expect(await eventService.createEventTx(other.id, {title: 'Concurrent committed creator', startDate: '2027-07-01', endDate: '2027-07-03'})).toBe(id);
            const before = await snapshotMigrationDatabase(runner);
            held.release();
            await failed;
            expect(random).toHaveBeenCalledTimes(2);
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            expect(await AppDataSource.getRepository(Event).findOneByOrFail({id})).toMatchObject({ownerId: other.id, title: 'Concurrent committed creator'});
        } finally {
            held.release();
            await Promise.allSettled([first, failed]);
            random.mockRestore();
            held.stop();
        }
    }, 30_000);

    it('refuses a fresh ACL write when its prepared physical Event disappears before the current PK lock', async () => {
        await prepareTextIdentity('events', 'varchar');
        const owner = await persistIntegrationProfile();
        const replacementOwner = await persistIntegrationProfile();
        const recipient = await persistIntegrationProfile();
        const id = 'abcdef00-0000-4000-8000-000000000053';
        const storedId = id.toUpperCase();
        await AppDataSource.getRepository(Event).insert({id: storedId, owner: {id: owner.id}, title: 'Old physical Root',
            startDate: '2027-06-01', endDate: '2027-06-03'});
        let discoveryWasActive: boolean | undefined;
        const logQuery = AppDataSource.logger.logQuery.bind(AppDataSource.logger);
        const observer = vi.spyOn(AppDataSource.logger, 'logQuery').mockImplementation((query, parameters, connection) => {
            if (query.includes('FROM `events`') && !query.includes('FOR UPDATE') && parameters?.includes(id)) discoveryWasActive = connection?.isTransactionActive;
            logQuery(query, parameters, connection);
        });
        const held = pauseAfterQuery((query, parameters) => query.includes('FROM `events`') && !query.includes('FOR UPDATE')
            && parameters?.includes(id) === true);
        const write = admin.addAdmin('event', id, recipient.id, PERM.EDIT_META, owner.user!.id);
        const refused = expect(write).rejects.toMatchObject({name: 'RootIdentityScopeError'});
        try {
            await requireQueryAttempt(held.reached, write);
            expect(discoveryWasActive).toBe(false);
            await eventService.deleteEvent(storedId);
            const random = vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValueOnce(id);
            try {
                expect(await eventService.createEventTx(replacementOwner.id, {title: 'New canonical Root', startDate: '2027-07-01', endDate: '2027-07-03'})).toBe(id);
            } finally {
                random.mockRestore();
            }
            const before = await snapshotMigrationDatabase(runner);
            held.release();
            await refused;
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            expect(await AppDataSource.getRepository(EntityAdminAssignment).find()).toEqual([]);
        } finally {
            held.release();
            await Promise.allSettled([write, refused]);
            held.stop();
            observer.mockRestore();
        }
    }, 30_000);

    it.each(['packing', 'drivers', 'activity'] as const)('persists the admitted binary Event key through real $type creation', async type => {
        await prepareTextIdentity('events', 'varchar');
        const owner = await persistIntegrationProfile();
        const session = {profile: owner, auth: {user: owner.user!}} satisfies SessionLike;
        const eventId = 'abcdef00-0000-4000-8000-000000000054';
        const physicalEventId = eventId.toUpperCase();
        await AppDataSource.getRepository(Event).insert({id: physicalEventId, owner: {id: owner.id}, title: 'Retained binary creation parent',
            startDate: '2027-06-01', endDate: '2027-06-03'});
        const input = {title: 'Created with actual parent', description: '', eventId,
            defaultPermissions: {public: 0, guest: 0, authenticated: 0, participant: 0}};
        // Exercise actual admission and creation adapters. Only the submitted
        // reference is canonical; the FK must retain the real source spelling.
        const created = type === 'packing' ? await packingController.createPackingList({...input, items: []}, undefined, session)
            : type === 'drivers' ? await driversController.createDriversList(input, undefined, session)
                : await activityController.createActivityPlan({...input, slots: [{id: randomUUID(), day: '2027-06-01', position: 0,
                    title: 'Initial activity', description: '', startTime: '09:00', endTime: '10:00', maxAssignees: 1}],
                    startDate: '2027-06-01', endDate: '2027-06-03'}, undefined, session);
        expect(await getRootRepository(AppDataSource.manager, type).createQueryBuilder('created')
            .select('created.event_id', 'eventId').where('created.id = :id', {id: created.id}).getRawOne()).toEqual({eventId: physicalEventId});
        expect(await admin.getDefaultPerms(type, created.id)).toEqual(input.defaultPermissions);
    }, 30_000);

    it('reads nonempty Activity contexts and baselines through a retained binary Root identity', async () => {
        const {participant, planId, physicalId, slots, role, session} = await createRetainedActivityFixture();
        const physical = await buildPlanRecommendationContext(physicalId);
        expect(physical.slots.map(slot => slot.id)).toEqual(slots.map(slot => slot.id));
        expect(physical.participants).toEqual([expect.objectContaining({profileId: participant.id})]);
        expect(physical.existingAssignments[`profile:${participant.id}`]).toHaveLength(1);
        expect(await buildPlanRecommendationContext(planId)).toEqual(physical);
        const baseline = await calculateBaselineRequirement(physicalId);
        expect(baseline).toMatchObject({feasible: true, totalRequiredShifts: 2});
        expect(await calculateBaselineRequirement(planId)).toEqual(baseline);
        const analysis = await getActivityRequirementAnalysis(physicalId);
        expect(analysis.allRoles).toEqual([expect.objectContaining({id: role.id, title: 'Setup lead'})]);
        expect(analysis.calculation.assignedShiftCounts[`profile:${participant.id}`]).toBe(1);
        expect(await getActivityRequirementAnalysis(planId)).toEqual(analysis);
        // The bounded oversized page reuses the actual admitted physical key,
        // even when its request URL contains the canonical UUID spelling.
        await AppDataSource.getRepository(ActivityPlanRequirement).save({entity: {id: physicalId}, role: {id: role.id}, requiredShifts: 1});
        await AppDataSource.getRepository(ActivityPlan).update(physicalId, {endDate: '2037-06-03'});
        expect(await activityController.readActivityRequirements(planId, session, 1, 'roles'))
            .toMatchObject({paging: {readOnly: true, total: 1}, roleRequirements: [{roleId: String(role.id), requiredShifts: 1}]});
    }, 30_000);

    it('persists and reviews Activity recommendations through the held binary Root key', async () => {
        const {participant, planId, physicalId, slots, session} = await createRetainedActivityFixture();
        await saveGeneratedRecommendations(planId, [{itemId: slots[1].id, profileId: participant.id, operation: 'ASSIGN', status: 'PENDING'}]);
        const [saved] = await recommendationService.getRecommendations(physicalId);
        expect(saved).toMatchObject({entityId: physicalId, status: 'PENDING', manual: false});
        expect((await getRecommendations(planId, session, false)).recommendations).toEqual([expect.objectContaining({id: saved.id})]);
        await updateRecommendations(planId, {recommendations: [{id: saved.id, itemId: slots[1].id, profileId: participant.id,
            operation: 'ASSIGN', status: 'APPROVED', manual: false}]}, session);
        expect(await recommendationService.getRecommendations(physicalId)).toEqual([expect.objectContaining({id: saved.id,
            entityId: physicalId, status: 'APPROVED'})]);
        await unassignActivityAssignmentRole(slots[0].id, participant.id);
        const context = await buildPlanRecommendationContext(planId);
        expect(context.existingAssignments[`profile:${participant.id}`] ?? []).toEqual([]);
        expect(context.existingRecommendations).toHaveLength(1);
    }, 30_000);

    // Seven adversarial tuples each preserve a whole-schema baseline across
    // three rejected writes plus real placement reads after FK-preserving DDL.
    it.each(ciIdentityStorage)('preserves $characterSet preference aliases instead of changing another logical tuple', async encoding => {
        await prepareTextIdentity(['profiles', 'packing_lists'], 'varchar', encoding.collation, encoding.characterSet);
        const owner = await persistIntegrationProfile();
        const profileId = 'abcdef00-0000-4000-8000-000000000060';
        await AppDataSource.getRepository(Profile).update(owner.id, {id: profileId});
        const rootId = 'abcdef00-0000-4000-8000-000000000061';
        await packingService.createPackingList(rootId, profileId, 'Exact preference target', '');
        await packingService.createPackingList('opaque-root', profileId, 'Exact opaque preference target', '');
        await packingService.createPackingList('opaque-雪', profileId, 'Exact Unicode opaque preference target', '');
        const repository = AppDataSource.getRepository(EntityVisibilityPreference);
        const aliases = [
            {entityType: 'Packing', entityId: rootId, profileId},
            {entityType: 'packing ', entityId: rootId, profileId},
            {entityType: 'pácking', entityId: rootId, profileId},
            {entityType: 'packing', entityId: rootId, profileId: 'á' + profileId.slice(1)},
            {entityType: 'packing', entityId: 'á' + rootId.slice(1), profileId},
            {entityType: 'packing', entityId: 'OPAQUE-root', profileId},
            {entityType: 'packing', entityId: 'OPAQUE-雪', profileId},
        ];
        for (const alias of aliases) {
            const reference = {type: 'packing' as const, id: alias.entityId.startsWith('OPAQUE-') ? 'opaque-' + alias.entityId.slice(7) : rootId};
            const stored = await repository.save({entityType: alias.entityType as 'packing', entityId: alias.entityId,
                profile: {id: alias.profileId}, visibility: 'HIDDEN'});
            // Assert the physical FK and VARCHAR kind before exercising their CI
            // collision. A joined canonical Profile would hide the malformed FK.
            expect(await repository.createQueryBuilder('preference').select('preference.profile_id', 'profileId')
                .addSelect('preference.entity_type', 'entityType').addSelect('preference.entity_id', 'entityId')
                .where({id: stored.id}).getRawOne()).toEqual(alias);
            const before = await snapshotMigrationDatabase(runner);
            expect(await userService.getVisibilityPreferences(profileId, [reference])).toEqual(new Map());
            for (const visibility of ['hidden', 'shown', 'default'] as const) {
                await expect(withLockedArchiveTarget(reference, (manager, context) =>
                    savePersonalVisibility(profileId, reference, visibility, manager, context)))
                    .rejects.toMatchObject({name: 'VisibilityPreferenceScopeError'});
                expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            }
            // Preferences affect placement only after exact existing membership;
            // none of these aliases may hide the canonical Root's real card.
            const [main, hidden] = await userService.getOverviewPages(profileId, (['main', 'hidden'] as const).map(region => ({
                collection: 'owner', region, type: 'packing', q: '', page: 1, childPage: 1,
            })));
            expect(main.items.map(item => item.id)).toContain(reference.id);
            expect(hidden.items).toEqual([]);
            await repository.delete(stored.id);
        }
        await AppDataSource.getRepository(Profile).update(profileId, {id: ''});
        const emptyActor = await repository.save({entityType: 'packing', entityId: rootId,
            profile: {id: ''}, visibility: 'HIDDEN'});
        expect(await repository.createQueryBuilder('preference').select('preference.profile_id', 'profileId')
            .where({id: emptyActor.id}).getRawOne()).toEqual({profileId: ''});
        expect(await userService.getVisibilityPreferences('', [{type: 'packing', id: rootId}])).toEqual(new Map());
    }, 120_000);

    it.each([
        {characterSet: 'utf8mb4', collation: 'utf8mb4_bin'},
        {characterSet: 'ucs2', collation: 'ucs2_bin'},
    ] as const)('retains $characterSet preference keys and refuses duplicate UUID tuples before any mutation', async encoding => {
        const {profileId, root} = await createBinaryProfileFixture({...encoding, storage: 'varchar'}, false, ['packing_lists']);
        const table = (await runner.getTable('entity_visibility_preferences'))!;
        const column = table.findColumnByName('entity_id')!;
        const binaryId = column.clone();
        binaryId.charset = encoding.characterSet;
        binaryId.collation = encoding.collation;
        await runner.changeColumn(table, column, binaryId);
        const repository = AppDataSource.getRepository(EntityVisibilityPreference);
        const reference = {type: 'packing' as const, id: root.id};
        const stored = await repository.save({entityType: 'packing', entityId: root.id.toUpperCase(),
            profile: {id: profileId}, visibility: 'HIDDEN'});
        await withLockedArchiveTarget(reference, (manager, context) =>
            savePersonalVisibility(profileId, reference, 'shown', manager, context));
        expect(await repository.findOneByOrFail({id: stored.id})).toMatchObject({id: stored.id, profileId,
            entityId: root.id.toUpperCase(), visibility: 'SHOWN', track: {createdAt: stored.track.createdAt}});
        expect(await userService.getVisibilityPreferences(profileId.toLowerCase(), [reference, {...reference, id: root.id.toUpperCase()}]))
            .toEqual(new Map([[`packing:${root.id}`, 'shown']]));
        // A native same-value upsert preserves tracking without relying on an
        // earlier snapshot's visibility value to skip the current write.
        await repository.update(stored.id, {track: {updatedAt: new Date('2020-01-01T00:00:00Z')}});
        const unchanged = await repository.find();
        await withLockedArchiveTarget(reference, (manager, context) =>
            savePersonalVisibility(profileId, reference, 'shown', manager, context));
        expect(await repository.find()).toEqual(unchanged);

        const duplicate = await repository.save({entityType: 'packing', entityId: root.id,
            profile: {id: profileId}, visibility: 'HIDDEN'});
        const healthyId = await packingService.createPackingListTx(profileId, 'Healthy filtered preference target', '', []);
        const opaqueIds = ['opaque-root', 'OPAQUE-root', 'ópáque-root', 'opaque-雪', 'OPAQUE-雪'];
        for (const id of opaqueIds) await packingService.createPackingList(id, profileId, 'Distinct stored opaque Root', '');
        const overview = {collection: 'owner' as const, region: 'main' as const, type: 'packing' as const,
            q: 'Healthy filtered preference target', page: 1, childPage: 1};
        const ambiguous = await snapshotMigrationDatabase(runner);
        await expect(userService.getVisibilityPreferences(profileId, [reference]))
            .rejects.toMatchObject({name: 'VisibilityPreferenceScopeError'});
        expect(await userService.getVisibilityPreferences(profileId, [{type: 'packing', id: healthyId}])).toEqual(new Map());
        for (const visibility of ['shown', 'hidden', 'default'] as const) {
            await expect(withLockedArchiveTarget(reference, (manager, context) =>
                savePersonalVisibility(profileId, reference, visibility, manager, context)))
                .rejects.toMatchObject({name: 'VisibilityPreferenceScopeError'});
            expect(await snapshotMigrationDatabase(runner)).toEqual(ambiguous);
        }
        // All actual memberships contribute returned collection counters, so
        // searching for a different healthy member cannot hide this ambiguity.
        await expect(userService.getOverviewPages(profileId, [overview]))
            .rejects.toMatchObject({name: 'VisibilityPreferenceScopeError'});
        expect(await snapshotMigrationDatabase(runner)).toEqual(ambiguous);
        await repository.delete(duplicate.id);
        // Binary physical storage can retain opaque case/accent companions.
        // They remain distinct cards and survive the heterogeneous UUID/text
        // representative expression with their original Unicode spelling.
        const [allRoots] = await userService.getOverviewPages(profileId, [{...overview, q: ''}]);
        expect(allRoots.items.map(item => item.id).sort()).toEqual([root.id, healthyId, ...opaqueIds].sort());
        expect(allRoots).toMatchObject({collectionTotal: 7, regionTotal: 7, matchingTotal: 7, cardTotal: 7});
        // The actor's membership sees only this spelling. Another owner's
        // retained companion must still refuse before title filtering or counts.
        const nonMember = await persistIntegrationProfile();
        const companionId = root.id.toUpperCase();
        await AppDataSource.getRepository(PackingList).insert({id: companionId, owner: {id: nonMember.id},
            title: 'Other owner must not replace a selected card', description: ''});
        const companionBefore = await snapshotMigrationDatabase(runner);
        await expect(userService.getOverviewPages(profileId, [overview])).rejects.toMatchObject({name: 'RootIdentityScopeError'});
        expect(await snapshotMigrationDatabase(runner)).toEqual(companionBefore);
        await AppDataSource.getRepository(PackingList).delete(companionId);

        const other = await persistIntegrationProfile();
        const missingRoot = 'abcdef00-0000-4000-8000-000000000062';
        for (const entityId of [root.id, root.id.toUpperCase()]) {
            await repository.save({entityType: 'packing', entityId, profile: {id: other.id}, visibility: 'HIDDEN'});
        }
        for (const entityId of [missingRoot, missingRoot.toUpperCase()]) {
            await repository.save({entityType: 'packing', entityId, profile: {id: profileId}, visibility: 'HIDDEN'});
        }
        // Other actors and preferences without a discovered membership never
        // contribute to this response and must not become global read blockers.
        const [healthy] = await userService.getOverviewPages(profileId, [overview]);
        expect(healthy.items.map(item => item.id)).toEqual([healthyId]);
        expect(await userService.getVisibilityPreferences(profileId, [reference])).toEqual(new Map([[`packing:${root.id}`, 'shown']]));
        const unrelated = await repository.save({entityType: 'packing', entityId: randomUUID(),
            profile: {id: profileId}, visibility: 'HIDDEN'});
        const retained = (await repository.find({order: {id: 'ASC'}})).filter(row => row.id !== stored.id);
        expect(retained.map(row => row.id)).toContain(unrelated.id);
        await withLockedArchiveTarget(reference, (manager, context) =>
            savePersonalVisibility(profileId, reference, 'default', manager, context));
        expect(await repository.find({order: {id: 'ASC'}})).toEqual(retained);
        expect(await userService.getVisibilityPreferences(profileId, [reference])).toEqual(new Map());
        const absent = await snapshotMigrationDatabase(runner);
        await withLockedArchiveTarget(reference, (manager, context) =>
            savePersonalVisibility(profileId, reference, 'default', manager, context));
        expect(await snapshotMigrationDatabase(runner)).toEqual(absent);
    }, 30_000);
    it.each([
        {characterSet: 'utf8mb4', collation: 'utf8mb4_bin'},
        {characterSet: 'ucs2', collation: 'ucs2_bin'},
    ] as const)('keeps legacy Event membership scoped to the requested $characterSet physical companion', async encoding => {
        await prepareTextIdentity('events', 'varchar', encoding.collation, encoding.characterSet);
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
        const child = await AppDataSource.getRepository(PackingList).save({id: randomUUID(), owner: {id: childOwner.id},
            title: 'Uppercase Event participant mask', event: {id: upperId}});
        const policy = await AppDataSource.getRepository(EntityPermissions).save({entityType: 'packing', entityId: child.id,
            audience: 'participant', perms: 0});
        const descriptor = {entityType: 'packing', entityId: child.id, ownerId: childOwner.id, eventId: upperId} as const;
        const viewerSession = {profile: viewer, auth: {user: viewer.user!}} satisfies SessionLike;
        const peerSession = {profile: peerOwner, auth: {user: peerOwner.user!}} satisfies SessionLike;

        // A unique physical Event still supplies the established UUID-case
        // fallback to direct, batched and registration-history callers.
        expect(await isRegisteredForEvent(viewer.id, eventId)).toBe(true);
        expect(await isRegisteredForEvent(owner.id, eventId)).toBe(true);
        expect(await eventService.getRegistrationFor(viewer.id, eventId)).toMatchObject({id: registration.id});
        await expectLegacyParticipantMask({...descriptor, eventId}, viewerSession, policy.id, true);

        const lower = await events.save({id: eventId, owner: {id: peerOwner.id}, title: 'Separate retained lowercase Event',
            startDate: '2027-06-01', endDate: '2027-06-03'});
        await registrations.update(registration.id, {event: {id: lower.id}});
        expect(await registrations.createQueryBuilder('registration').select('registration.event_id', 'eventId')
            .where({id: registration.id}).getRawOne()).toEqual({eventId});
        expect(await isRegisteredForEvent(viewer.id, upper.id)).toBe(false);
        expect(await isRegisteredForEvent(viewer.id, lower.id)).toBe(true);
        expect(await isRegisteredForEvent(peerOwner.id, upper.id)).toBe(false);
        expect(await isRegisteredForEvent(peerOwner.id, lower.id)).toBe(true);
        expect(await isRegisteredForEvent(owner.id, upper.id)).toBe(true);
        expect(await isRegisteredForEvent(owner.id, lower.id)).toBe(false);
        expect(await eventService.getRegistrationFor(viewer.id, upper.id)).toBeNull();
        expect((await eventService.getRegistrationsForEvent(upper.id)).map(row => row.id)).toEqual([]);
        expect(await getEventParticipationQuery(viewer.id).andWhere({id: upper.id}).getCount()).toBe(0);
        await expectLegacyParticipantMask(descriptor, viewerSession, policy.id, false);

        // Current deletion/locking operations retain their physical Event-FK
        // scope; a differently cased companion cannot select this record.
        const retainedRegistration = await registrations.findOneByOrFail({id: registration.id});
        expect(await eventService.deleteRegistration(upperId, registration.id)).toBe(false);
        await eventService.deleteRegistrationFor(upperId, viewer.id);
        expect(await registrations.findOneByOrFail({id: registration.id})).toEqual(retainedRegistration);
        const bypassLinks = AppDataSource.getRepository(EventRegBypassLink);
        const bypass = await bypassLinks.save({event: {id: eventId}, createdBy: peerOwner.user!.id, token: 'a'.repeat(64), maxUses: 2});
        const retainedBypass = await bypassLinks.findOneByOrFail({id: bypass.id});
        expect(await eventService.getDeadlineBypassToken(upperId, bypass.token)).toBeNull();
        expect((await eventService.getDeadlineBypassToken(eventId, bypass.token))?.id).toBe(bypass.id);
        expect(await eventService.listDeadlineBypassLinks(upperId)).toEqual([]);
        await AppDataSource.transaction('READ COMMITTED', async manager => {
            expect(await eventService.lockDeadlineBypassLink(manager, upperId, bypass.id)).toBeNull();
        });
        await eventService.revokeDeadlineBypassLink(upperId, bypass.id);
        expect(await bypassLinks.findOneByOrFail({id: bypass.id})).toEqual(retainedBypass);

        const peerChild = await AppDataSource.getRepository(PackingList).save({id: randomUUID(), owner: {id: childOwner.id},
            title: 'Lowercase Event participant mask', event: {id: eventId}});
        const peerPolicy = await AppDataSource.getRepository(EntityPermissions).save({entityType: 'packing', entityId: peerChild.id,
            audience: 'participant', perms: PERM.EDIT_META | PERM.ACCESS_VIEW});
        await AppDataSource.getRepository(EntityPermissions).update(policy.id, {perms: peerPolicy.perms});
        const peerDescriptor = {...descriptor, entityId: peerChild.id, eventId};
        const before = await snapshotMigrationDatabase(runner);
        // Both requested spellings occur in this one actual batch. Canonical
        // cache keys must not turn the lower Event's fact into upper membership.
        for (const session of [viewerSession, peerSession]) {
            const views = await evaluateEntities([descriptor, peerDescriptor], session);
            expect(views.get(entityPermissionKey('packing', child.id))?.mask).toBe(0);
            expect(views.get(entityPermissionKey('packing', peerChild.id))?.mask).toBe(peerPolicy.perms);
            await expectLegacyMask(descriptor, session, 0);
            await expectLegacyMask(peerDescriptor, session, peerPolicy.perms);
        }
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);

        // Arbitrary mixed casing is part of the complete identity proof; it
        // must not become a third route to either physical Event's membership.
        const mixedId = 'AbCdEf' + eventId.slice(6);
        await events.save({id: mixedId, owner: {id: childOwner.id}, title: 'Mixed physical Event companion',
            startDate: '2027-06-01', endDate: '2027-06-03'});
        expect(await isRegisteredForEvent(viewer.id, mixedId)).toBe(false);
        expect(await isRegisteredForEvent(peerOwner.id, mixedId)).toBe(false);
        expect(await eventService.getRegistrationFor(viewer.id, mixedId)).toBeNull();
        // Byte-exact registration remains valid in an ambiguous namespace.
        await registrations.update(registration.id, {event: {id: upperId}});
        expect(await isRegisteredForEvent(viewer.id, upperId)).toBe(true);
        expect(await isRegisteredForEvent(viewer.id, eventId)).toBe(false);
        await eventService.deleteRegistrationFor(eventId, viewer.id);
        expect((await registrations.findOneByOrFail({id: registration.id})).eventId).toBe(upperId);
        await eventService.deleteRegistrationFor(upperId, viewer.id);
        expect(await registrations.findOneBy({id: registration.id})).toBeNull();
    }, 30_000);

    it.each(ciIdentityStorage)('preserves $characterSet recommendation Root aliases through actual generation and sparse maintenance', async encoding => {
        const {owner, participant, planId, physicalId, slots, session} = await createRetainedActivityFixture(encoding.collation, encoding.characterSet);
        const repository = AppDataSource.getRepository(ActivityAssignmentRecommendation);
        const alias = 'Á' + physicalId.slice(1);
        const base = {item: {id: slots[1].id}, profile: {id: participant.id}, operation: 'ASSIGN' as const};
        const generated = await repository.save({...base, entity: {id: physicalId}, status: 'PENDING', manual: false});
        const manual = await repository.save({...base, entity: {id: physicalId}, status: 'PENDING', manual: true});
        const reviewed = await repository.save({...base, entity: {id: physicalId}, status: 'APPROVED', manual: false});
        const aliasedPending = await repository.save({...base, entity: {id: alias}, status: 'PENDING', manual: false});
        const aliasedReviewed = await repository.save({...base, entity: {id: alias}, status: 'APPROVED', manual: false});
        const retained = await repository.find({where: {id: In([aliasedPending.id, aliasedReviewed.id])}, order: {id: 'ASC'}});
        expect(retained.map(row => row.entityId)).toEqual([alias, alias]);
        const selected = [generated.id, manual.id, reviewed.id].sort();
        expect((await recommendationService.getRecommendations(physicalId)).map(row => row.id).sort()).toEqual(selected);
        expect((await recommendationService.getRecommendationsForPlans([physicalId])).map(row => row.id).sort()).toEqual(selected);
        expect(await recommendationService.getRecommendationsForPlans([])).toEqual([]);
        const context = await buildPlanRecommendationContext(planId);
        // Worker memory exposes the operation facts used by calculation.
        expect(context.existingRecommendations).toHaveLength(3);
        for (const [status, manual] of [['PENDING', false], ['PENDING', true], ['APPROVED', false]] as const) {
            expect(context.existingRecommendations).toContainEqual(expect.objectContaining({itemId: slots[1].id,
                profileId: participant.id, operation: 'ASSIGN', status, manual}));
        }

        const foreignPlanId = await activityService.createActivityPlanTx(owner.id, 'Foreign recommendation endpoint', '',
            '2027-06-01', '2027-06-03', [{title: 'Foreign plan slot', day: '2027-06-02', pos: 0,
                startTime: '11:00', endTime: '12:00', maxAssignees: 1}]);
        const [foreignSlot] = await activityService.getActivitySlotsFlat(foreignPlanId);
        for (const endpoint of ['item', 'sourceItem'] as const) {
            const crossPlan = await repository.save({...base, entity: {id: physicalId},
                item: {id: endpoint === 'item' ? foreignSlot.id : slots[1].id},
                sourceItem: endpoint === 'sourceItem' ? {id: foreignSlot.id} : null,
                status: 'PENDING', operation: endpoint === 'sourceItem' ? 'REASSIGN' : 'ASSIGN'});
            const before = await snapshotMigrationDatabase(runner);
            for (const read of [() => recommendationService.getRecommendations(physicalId),
                () => recommendationService.getRecommendationsForPlans([physicalId, foreignPlanId]),
                () => getRecommendations(planId, session, false)]) {
                await expect(read()).rejects.toMatchObject({name: 'ActivityRecommendationScopeError'});
            }
            expect(await snapshotMigrationDatabase(runner)).toEqual(before);
            await repository.delete(crossPlan.id);
        }

        // Real generation owns only generated pending rows. Manual/reviewed
        // history and malformed foreign-key evidence retain their old identities.
        await saveGeneratedRecommendations(planId, []);
        expect(await repository.findOneBy({id: generated.id})).toBeNull();
        expect((await recommendationService.getRecommendations(physicalId)).map(row => row.id).sort())
            .toEqual([manual.id, reviewed.id].sort());
        await recommendationService.markRecommendationsApplied(physicalId, [manual.id, aliasedPending.id]);
        expect(await repository.findOneByOrFail({id: manual.id})).toMatchObject({status: 'APPLIED', hidden: true});
        await recommendationService.markRecommendationsRejected(physicalId, [reviewed.id, aliasedReviewed.id]);
        expect(await repository.findOneByOrFail({id: reviewed.id})).toMatchObject({status: 'REJECTED'});
        await recommendationService.deleteRecommendations(physicalId, [manual.id, aliasedPending.id]);
        expect(await repository.findOneBy({id: manual.id})).toBeNull();
        await recommendationService.replaceRecommendations(physicalId, []);
        expect(await recommendationService.getRecommendations(physicalId)).toEqual([]);
        expect(await repository.find({where: {id: In([aliasedPending.id, aliasedReviewed.id])}, order: {id: 'ASC'}})).toEqual(retained);
    }, 30_000);

    it.each(ciIdentityStorage)('scopes $characterSet requirement pages, configuration and replacement to the actual Activity Root', async encoding => {
        const {owner, participant, planId, physicalId, role} = await createRetainedActivityFixture(encoding.collation, encoding.characterSet);
        const plan = await activityService.getActivityPlanById(physicalId);
        const [otherRole] = await addActivityRole(plan!, {name: 'Retained historical role'});
        const alias = 'Á' + physicalId.slice(1);
        const roles = AppDataSource.getRepository(ActivityPlanRequirement);
        const overrides = AppDataSource.getRepository(ActivityPlanRequirementOverride);
        const stays = AppDataSource.getRepository(ActivityPlanStayRequirement);
        const requirement = await roles.save({entity: {id: physicalId}, role: {id: role.id}, requiredShifts: 1});
        const override = await overrides.save({entity: {id: physicalId}, profile: {id: participant.id}, role: {id: role.id}, requiredShifts: 2});
        const stay = await stays.save({entity: {id: physicalId}, stayDays: 1, requiredShifts: 1});
        const aliasRole = await roles.save({entity: {id: alias}, role: {id: otherRole.id}, requiredShifts: 99});
        const aliasOverride = await overrides.save({entity: {id: alias}, profile: {id: owner.id}, role: {id: otherRole.id}, requiredShifts: 99});
        const aliasStay = await stays.save({entity: {id: alias}, stayDays: 2, requiredShifts: 99});
        const retained = {
            role: await roles.findOneByOrFail({id: aliasRole.id}), override: await overrides.findOneByOrFail({id: aliasOverride.id}),
            stay: await stays.findOneByOrFail({id: aliasStay.id}),
        };
        expect([retained.role.entityId, retained.override.entityId, retained.stay.entityId]).toEqual([alias, alias, alias]);
        expect(await requirementService.getRequirementPage(physicalId, 'roles', 1))
            .toMatchObject({total: 1, roleRequirements: [{id: requirement.id}]});
        expect(await requirementService.getRequirementPage(physicalId, 'overrides', 1))
            .toMatchObject({total: 1, overrides: [{id: override.id}]});
        expect(await requirementService.getRequirementPage(physicalId, 'stays', 1))
            .toMatchObject({total: 1, stayRequirements: [{id: stay.id}]});
        expect(await requirementService.getRequirementConfiguration(physicalId))
            .toMatchObject({plan: {id: physicalId}, roleRequirements: [{id: requirement.id}], overrides: [{id: override.id}],
                stayRequirements: [{id: stay.id}]});
        expect(await requirementService.getRequirementConfiguration(physicalId, AppDataSource.manager, false))
            .toMatchObject({stayRequirements: []});
        expect((await getActivityRequirementAnalysis(planId)).requirementConfig)
            .toMatchObject({roleRequirements: [{id: requirement.id}], overrides: [{id: override.id}], stayRequirements: [{id: stay.id}]});

        const foreignPlanId = await activityService.createActivityPlanTx(owner.id, 'Foreign requirement role', '',
            '2027-06-01', '2027-06-03', [{title: 'Foreign role slot', day: '2027-06-02', pos: 0,
                startTime: '11:00', endTime: '12:00', maxAssignees: 1}]);
        const foreignPlan = await activityService.getActivityPlanById(foreignPlanId);
        const [foreignRole] = await addActivityRole(foreignPlan!, {name: 'Other plan role'});
        const crossRole = await roles.save({entity: {id: physicalId}, role: {id: foreignRole.id}, requiredShifts: 1});
        const crossRoleBefore = await snapshotMigrationDatabase(runner);
        await expect(requirementService.getRequirementPage(physicalId, 'roles', 1)).rejects.toMatchObject({name: 'ActivityRequirementScopeError'});
        await expect(requirementService.getRequirementConfiguration(physicalId)).rejects.toMatchObject({name: 'ActivityRequirementScopeError'});
        await expect(getActivityRequirementAnalysis(planId)).rejects.toMatchObject({name: 'ActivityRequirementScopeError'});
        expect(await snapshotMigrationDatabase(runner)).toEqual(crossRoleBefore);
        await roles.delete(crossRole.id);
        const crossOverride = await overrides.save({entity: {id: physicalId}, profile: {id: owner.id},
            role: {id: foreignRole.id}, requiredShifts: 1});
        const crossOverrideBefore = await snapshotMigrationDatabase(runner);
        await expect(requirementService.getRequirementPage(physicalId, 'overrides', 1)).rejects.toMatchObject({name: 'ActivityRequirementScopeError'});
        await expect(requirementService.getRequirementConfiguration(physicalId)).rejects.toMatchObject({name: 'ActivityRequirementScopeError'});
        expect(await snapshotMigrationDatabase(runner)).toEqual(crossOverrideBefore);
        await overrides.delete(crossOverride.id);

        await requirementService.replaceRequirements(physicalId, [{roleId: role.id, requiredShifts: 2}],
            [{id: override.id, profileId: participant.id, roleId: role.id, requiredShifts: 3}], {generalRequiredShifts: 2},
            [{stayDays: 1, requiredShifts: 2}], undefined, 1);
        expect(await requirementService.getRequirementConfiguration(physicalId))
            .toMatchObject({plan: {generalRequiredShifts: 2}, roleRequirements: [{requiredShifts: 2}],
                overrides: [{id: override.id, requiredShifts: 3}], stayRequirements: [{stayDays: 1, requiredShifts: 2}]});
        await requirementService.replaceRoleRequirements(physicalId, []);
        await requirementService.replaceRequirementOverrides(physicalId, []);
        // A plan with no valid optional child rows remains a real settings row;
        // excluded aliases cannot make either LEFT JOIN mandatory.
        expect(await requirementService.getRequirementConfiguration(physicalId))
            .toMatchObject({plan: {id: physicalId}, roleRequirements: [], overrides: []});
        expect(await requirementService.getRequirementPage(physicalId, 'roles', 1)).toMatchObject({total: 0, roleRequirements: []});
        const generalOverride = await overrides.save({entity: {id: physicalId}, profile: {id: participant.id}, role: null, requiredShifts: 1});
        expect(await requirementService.getRequirementConfiguration(physicalId))
            .toMatchObject({overrides: [{id: generalOverride.id, role: null, requiredShifts: 1}]});
        expect(await roles.findOneByOrFail({id: aliasRole.id})).toEqual(retained.role);
        expect(await overrides.findOneByOrFail({id: aliasOverride.id})).toEqual(retained.override);
        expect(await stays.findOneByOrFail({id: aliasStay.id})).toEqual(retained.stay);
    }, 30_000);

    it.each(binaryProfileStorage.filter(encoding => encoding.storage === 'varchar'))
    ('qualifies actual $characterSet owner decisions without borrowing a companion Profile', async encoding => {
        await prepareTextIdentity('profiles', 'varchar', encoding.collation, encoding.characterSet);
        const first = await persistIntegrationProfile();
        const second = await persistIntegrationProfile();
        const canonical = 'abcdef' + randomUUID().slice(6);
        const upper = canonical.toUpperCase();
        const mixed = 'AbCdEf' + canonical.slice(6);
        const profiles = AppDataSource.getRepository(Profile);
        await profiles.update(first.id, {id: upper});
        await profiles.update(second.id, {id: mixed});
        first.id = upper;
        second.id = mixed;
        expect(first.user!.id).not.toBe(second.user!.id);
        const actor = {profile: second, auth: {user: second.user!}} satisfies SessionLike;
        const exactOwner = {profile: first, auth: {user: first.user!}} satisfies SessionLike;

        // Every live Root owner floor uses the same qualification. Exact raw
        // ownership remains valid while the other physical person exists.
        const roots: EntityDescriptor[] = [];
        for (const type of ['event', 'activity', 'packing', 'drivers', 'survey'] as const) {
            const id = randomUUID();
            await getRootRepository(AppDataSource.manager, type).save({id, title: 'Qualified owner source', owner: {id: upper},
                startDate: '2027-06-01', endDate: '2027-06-03'});
            roots.push({entityType: type, entityId: id, ownerId: upper, eventId: type === 'event' ? id : null});
        }
        const unchanged = await snapshotMigrationDatabase(runner);
        for (const root of roots) {
            await expectLegacyMask(root, actor, 0);
            await expectLegacyMask(root, exactOwner, ALL_MASK);
        }
        expect(await snapshotMigrationDatabase(runner)).toEqual(unchanged);
        const eventId = roots.find(root => root.entityType === 'event')!.entityId;
        const packingId = roots.find(root => root.entityType === 'packing')!.entityId;
        const activityId = roots.find(root => root.entityType === 'activity')!.entityId;
        const surveyId = roots.find(root => root.entityType === 'survey')!.entityId;
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: packingId},
            profile: {id: upper}, title: 'Owner-only item'});
        const itemView = await evaluateSubject({kind: 'item', parent: roots.find(root => root.entityType === 'packing')!,
            item: {entityType: 'packingItem', entityId: item.id, ownerId: upper}}, actor);
        expect(itemView.mask).toBe(0);
        expect(itemView.parentMask).toBe(0);

        // An independent exact administrator grant survives the denied owner
        // fallback, but never makes Survey ownership or List removal controls true.
        await AppDataSource.getRepository(EntityAdminAssignment).save({entityType: 'packing', entityId: packingId,
            profile: {id: mixed}, perms: PERM.ACCESS_VIEW | PERM.EDIT_META, createdBy: first.user!.id});
        await expectLegacyMask(roots.find(root => root.entityType === 'packing')!, actor, PERM.ACCESS_VIEW | PERM.EDIT_META);
        const before = await snapshotMigrationDatabase(runner);
        expect((await packingController.readPackingSettings(packingId, actor)).capabilities.remove).toBe(false);
        await expect(surveyController.readSurveyMetadata(surveyId, actor)).rejects.toMatchObject({status: 403});
        await expect(surveyController.patchSurveyMetadata(surveyId, {title: 'Peer overwrite'}, actor)).rejects.toMatchObject({status: 403});
        const survey = await AppDataSource.getRepository(Survey).findOneByOrFail({id: surveyId});
        expect((await getEntityPropertyPresentation('survey', survey, actor)).editableFields).toEqual([]);
        expect((await getArchivePresentations([{type: 'survey', id: surveyId}], actor))
            .get(`survey:${surveyId}`)?.canManage).toBe(false);
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);

        // Numeric organizer removal must not bypass the self-assignment owner's
        // identity proof. Denial preserves the real assignment and its creator.
        const slot = await AppDataSource.getRepository(ActivitySlot).save({id: randomUUID(), entity: {id: activityId},
            profile: {id: upper}, title: 'Owner-only assignment', day: '2027-06-01', pos: 0});
        const assignment = await AppDataSource.getRepository(ActivityAssignment).save({entity: {id: activityId},
            item: {id: slot.id}, profile: {id: upper}});
        const assigned = await snapshotMigrationDatabase(runner);
        await expect(activityController.removeActivityAssignment(activityId, String(assignment.id), actor))
            .rejects.toMatchObject({code: 'FORBIDDEN'});
        expect(await snapshotMigrationDatabase(runner)).toEqual(assigned);
        await activityController.removeActivityAssignment(activityId, String(assignment.id), exactOwner);
        expect(await AppDataSource.getRepository(ActivityAssignment).existsBy({id: assignment.id})).toBe(false);

        // An Event-only participant is consumed by the full Activity projection
        // even with no assignment/role rows. Its ambiguity must be proved there.
        await AppDataSource.getRepository(ActivityPlan).update(activityId, {event: {id: eventId}});
        await registerEventAttendance(eventId, first, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await AppDataSource.getRepository(EntityAdminAssignment).save({entityType: 'activity', entityId: activityId,
            profile: {id: mixed}, perms: PERM.ACCESS_VIEW, createdBy: first.user!.id});
        const roster = await snapshotMigrationDatabase(runner);
        await expect(activityController.readActivityPlan(activityId, actor))
            .rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
        expect(await snapshotMigrationDatabase(runner)).toEqual(roster);

        // Unique case fallback stays supported. An uncommitted companion must
        // be visible only on the supplied manager, never an extra pooled read.
        await profiles.delete(mixed);
        const canonicalActor = {profile: {...first, id: canonical}, auth: {user: first.user!}} satisfies SessionLike;
        await expectLegacyMask(roots[0], canonicalActor, ALL_MASK);
        const stable = await snapshotMigrationDatabase(runner);
        await runner.startTransaction('REPEATABLE READ');
        try {
            await runner.manager.getRepository(Profile).insert({id: mixed, name: 'Pending companion', user: {id: second.user!.id}});
            await expectLegacyMask(roots[0], canonicalActor, ALL_MASK);
            await expectLegacyMask(roots[0], canonicalActor, 0, runner.manager);
        } finally {
            await runner.rollbackTransaction();
        }
        expect(await snapshotMigrationDatabase(runner)).toEqual(stable);
    }, 60_000);

    it('activates account audiences for a retained numeric User zero through single, batch and candidate callers', async () => {
        await AppDataSource.synchronize(true);
        const actor = await persistIntegrationProfile();
        const owner = await persistIntegrationProfile();
        const users = AppDataSource.getRepository(User);
        // UPDATE preserves the real Profile FK cascade without changing SQL
        // mode or relying on AUTO_INCREMENT's special INSERT-zero handling.
        await users.update(actor.user!.id, {id: 0});
        const user = await userService.getUserById(0);
        const profile = await AppDataSource.getRepository(Profile).findOneOrFail({where: {id: actor.id}, relations: {user: true}});
        expect(user).toMatchObject({id: 0});
        expect(profile).toMatchObject({userId: 0, user: {id: 0}});
        expect(await AppDataSource.getRepository(Profile).createQueryBuilder('profile').select('profile.user_id', 'userId')
            .where({id: actor.id}).getRawOne()).toEqual({userId: 0});
        expect(await userService.getProfileReferences(AppDataSource.manager, [actor.id]))
            .toEqual([{id: actor.id, userId: 0, guestId: null}]);
        const session = {profile, auth: {user}} satisfies SessionLike;
        const eventId = await eventService.createEventTx(owner.id, {title: 'Nonowner numeric-zero audiences',
            startDate: '2027-06-01', endDate: '2027-06-03'});
        await AppDataSource.getRepository(EntityPermissions).save([
            {entityType: 'event', entityId: eventId, audience: 'authenticated', perms: PERM.ACCESS_VIEW},
            {entityType: 'event', entityId: eventId, audience: 'guest', perms: PERM.EDIT_META},
        ]);
        const descriptor = {entityType: 'event', entityId: eventId, ownerId: owner.id, eventId} as const;
        const before = await snapshotMigrationDatabase(runner);
        await expectLegacyMask(descriptor, session, PERM.ACCESS_VIEW | PERM.EDIT_META);
        for (const permission of ['ACCESS_VIEW', 'EDIT_META'] as const) {
            const scope = getEntityPermissionQueryScope(session, permission);
            expect(scope.audiences).toEqual(['public', 'authenticated', 'guest']);
            expect((await eventService.getEventLinkCandidates({}, scope, new Date('2027-05-01T00:00:00Z'))).map(event => event.id))
                .toEqual([eventId]);
        }
        const absentGuest = {profile: {...profile, user: null, guest: AppDataSource.getRepository(Guest).create({id: ''})}} satisfies SessionLike;
        expect(getEntityPermissionQueryScope(absentGuest, 'ACCESS_VIEW').audiences).toEqual(['public']);
        await expectLegacyMask(descriptor, absentGuest, 0);
        expect(await snapshotMigrationDatabase(runner)).toEqual(before);
    }, 30_000);

    it.each(binaryProfileStorage.filter(encoding => encoding.storage === 'varchar'))(
        'preserves physical $characterSet Profile bindings across recommendation and retained requirement writers', async encoding => {
            await prepareTextIdentity('profiles', 'varchar', encoding.collation, encoding.characterSet);
            const owner = await persistIntegrationProfile();
            const first = await persistIntegrationProfile();
            const second = await persistIntegrationProfile();
            expect(first.user!.id).not.toBe(second.user!.id);
            const canonical = 'abcdef' + randomUUID().slice(6);
            const physicalId = canonical.toUpperCase();
            const profiles = AppDataSource.getRepository(Profile);
            await profiles.update(first.id, {id: physicalId});
            first.id = physicalId;
            const eventId = await eventService.createEventTx(owner.id, {title: 'Physical requirement writer Event',
                startDate: '2027-06-01', endDate: '2027-06-03'});
            const planId = await activityService.createActivityPlanTx(owner.id, 'Physical recommendation and requirement writers', '',
                '2027-06-01', '2027-06-03', [
                    {title: 'Source', day: '2027-06-01', pos: 0, startTime: '09:00', endTime: '10:00', maxAssignees: 4},
                    {title: 'Target', day: '2027-06-02', pos: 0, startTime: '09:00', endTime: '10:00', maxAssignees: 4},
                ], eventId);
            const slots = await activityService.getActivitySlotsFlat(planId);
            const plan = (await activityService.getActivityPlanById(planId))!;
            const [role] = await addActivityRole(plan, {name: 'Physical requirement writer role'});
            const recommendationId = randomUUID();
            const recommendation = {id: recommendationId, itemId: slots[1].id, sourceItemId: slots[0].id,
                profileId: canonical, status: 'APPROVED' as const, operation: 'REASSIGN' as const, manual: true, swapGroup: 'Exact paired intent'};
            await recommendationService.saveRecommendations(planId, [recommendation]);
            expect(await recommendationService.getRecommendations(planId)).toEqual([
                expect.objectContaining({id: recommendationId, profileId: physicalId, status: 'APPROVED', operation: 'REASSIGN',
                    sourceItemId: slots[0].id, manual: true, hidden: false, pairingKnown: true, swapGroup: recommendation.swapGroup}),
            ]);
            await recommendationService.replaceRecommendations(planId, [{...recommendation, status: 'REJECTED'}]);
            expect(await recommendationService.getRecommendations(planId)).toEqual([
                expect.objectContaining({id: recommendationId, profileId: physicalId, status: 'REJECTED', sourceItemId: slots[0].id,
                    manual: true, pairingKnown: true, swapGroup: recommendation.swapGroup}),
            ]);
            expect(recommendation.profileId).toBe(canonical);

            const overrides = AppDataSource.getRepository(ActivityPlanRequirementOverride);
            const override = {profileId: canonical, roleId: role.id, requiredShifts: 2};
            await requirementService.replaceRequirementOverrides(planId, [override]);
            const saved = await overrides.findOneByOrFail({entity: {id: planId}});
            expect(saved).toMatchObject({profileId: physicalId, roleId: role.id, requiredShifts: 2});
            await requirementService.replaceRequirements(planId, [{roleId: role.id, requiredShifts: 1}],
                [{...override, id: saved.id, requiredShifts: 3}], {generalRequiredShifts: 2}, [{stayDays: 1, requiredShifts: 1}]);
            expect(await requirementService.getRequirementConfiguration(planId)).toMatchObject({
                plan: {generalRequiredShifts: 2}, roleRequirements: [{roleId: role.id, requiredShifts: 1}],
                overrides: [{id: saved.id, profileId: physicalId, roleId: role.id, requiredShifts: 3}],
                stayRequirements: [{stayDays: 1, requiredShifts: 1}],
            });
            expect(override.profileId).toBe(canonical);

            // These are two real people. With no current registration, the old
            // override is inert retention evidence; its raw Upper FK must not
            // become the Lower companion through a calculation projection.
            await profiles.update(second.id, {id: canonical});
            second.id = canonical;
            const settings = {assignmentMode: 'FREE', roleRequirements: [], stayRequirements: [], overrides: []};
            await activityController.updateRequirements(planId, {...settings, generalRequiredShifts: 4});
            expect(await overrides.findOneByOrFail({id: saved.id}))
                .toMatchObject({profileId: physicalId, roleId: role.id, requiredShifts: 3});
            await activityController.updateRequirements(planId, {...settings, generalRequiredShifts: 5,
                overrides: [{id: saved.id, profileId: canonical, roleId: role.id, requiredShifts: 3}]});
            expect(await overrides.findOneByOrFail({id: saved.id}))
                .toMatchObject({profileId: physicalId, roleId: role.id, requiredShifts: 3});

            // Only actual registered inputs acquire namespace proof before the
            // omission index. The companion's enrollment cannot remove A's row.
            await AppDataSource.getRepository(EventRegistration).save({event: {id: eventId}, profile: {id: canonical},
                arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
            const registeredState = await snapshotMigrationDatabase(runner);
            await expect(activityController.updateRequirements(planId, {...settings, generalRequiredShifts: 6}))
                .rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
            expect(await snapshotMigrationDatabase(runner)).toEqual(registeredState);

            // A late invalid Profile in the complete batch must refuse before
            // native DML, including callers supplying their existing manager.
            const mixed = 'AbCdEf' + canonical.slice(6);
            const badRecommendations = [{itemId: slots[1].id, profileId: owner.id}, {itemId: slots[1].id, profileId: mixed}];
            const badOverrides = [{profileId: owner.id, requiredShifts: 8}, {profileId: mixed, requiredShifts: 9}];
            const writes: string[] = [];
            const observer = observeQuery(query => {
                if (/^(?:DELETE|INSERT|UPDATE)\b/i.test(query.trim())) writes.push(query);
                return false;
            });
            try {
                for (const write of [
                    () => recommendationService.saveRecommendations(planId, badRecommendations),
                    () => recommendationService.replaceRecommendations(planId, badRecommendations, runner.manager),
                    () => requirementService.replaceRequirementOverrides(planId, badOverrides),
                    () => requirementService.replaceRequirements(planId, [{roleId: role.id, requiredShifts: 9}], badOverrides,
                        {generalRequiredShifts: 99}, [{stayDays: 1, requiredShifts: 9}], runner.manager),
                ]) {
                    await expect(write()).rejects.toMatchObject({name: 'ProfileReferenceScopeError', reason: 'ambiguous-profile'});
                }
            } finally {
                observer.stop();
            }
            expect(writes).toEqual([]);
            expect(await snapshotMigrationDatabase(runner)).toEqual(registeredState);
            expect((await profiles.findOneByOrFail({id: canonical})).userId).toBe(second.user!.id);
        }, 120_000);
});
