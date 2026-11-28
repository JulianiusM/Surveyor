/**
 * Exercise prepared normalized archival against actual Sessions, applicable permission frames and roots.
 * Native and prepared entries share the same held lifecycle writers while retaining separate admission.
 * Direct/inherited timestamps, supported schedule pauses, current Session/authority and rollback-capable
 * receipts remain independent from ordinary Read, root deletion and private parent navigation.
 */

import type {ArchiveReference, PermissionArchiveReference} from '../../src/types/server/ArchiveTypes';
import type {PermissionCell, PermissionResourceReference} from '../../src/types/server/PermissionTypes';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {archiveKey} from '../../src/backend/modules/archive/policy';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {persistSession} from '../../src/backend/modules/lib/identity/session';
import {getArchiveSnapshot, getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {readPermissionRootMetadata} from '../../src/backend/modules/permissions/delivery/metadata';
import {archivePermissionEntity, getArchiveStates, restorePermissionEntity,
    setPermissionAutomaticArchival} from '../../src/backend/modules/archive/lifecycle';
import {setSurveyArchived} from '../../src/backend/controller/surveyController';
import {persistIntegrationProfile, persistIntegrationPermissionSession} from '../keywords/coreDomainKeywords';
import {initializeIntegrationDatabase, closeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture} from '../support/database';

const reading: PermissionCell = {capability: 'resource.read', responsibility: 'use', value: 'allow'};
const managing: PermissionCell = {capability: 'resource.archive.manage', responsibility: 'use', value: 'allow'};

/** Change actual sparse canonical/compiled grants through the existing Profile/root coordination owner. */
async function grant(resource: PermissionResourceReference, profile: Profile, cells: readonly PermissionCell[]): Promise<void> {
    await withLockedPermissionWrite(resource, [profile.id], manager =>
        writePermissionDecisions(manager, resource, {kind: 'personal', profileId: profile.id}, cells));
}

/** Create a genuinely independent root and current stored editor Session without installing legacy management grants. */
async function fixture(type: PermissionArchiveReference['type'], eventId?: string) {
    const owner = await persistIntegrationProfile();
    const editor = await persistIntegrationProfile();
    const id = randomUUID();
    await getRootRepository(AppDataSource.manager, type).save({id, owner: {id: owner.id}, title: `${type} preserved`,
        headerImg: 'existing-header-reference', startDate: '2027-06-01', endDate: '2027-06-03',
        ...(eventId ? {event: {id: eventId}} : {})});
    const reference: PermissionArchiveReference = {type, id};
    const resource: PermissionResourceReference = {resourceType: type, resourceId: id};
    await grant(resource, editor, [reading, managing]);
    return {owner, editor, reference, resource, request: await persistIntegrationPermissionSession(editor)};
}

/** Inspect actual lifecycle columns through the existing coherent raw source without deriving permission or controls. */
async function state(reference: ArchiveReference) {
    const current = (await getArchiveSnapshot([reference])).get(archiveKey(reference))!.root;

    // The raw projection can return the undated zero as a string. Check the bit before reading its value.
    expect([false, true, 0, 1, '0', '1']).toContain(current.autoArchivePaused);
    return {...current, autoArchivePaused: Number(current.autoArchivePaused) === 1};
}

describe('prepared normalized archival', () => {
    beforeAll(async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(async () => { await drainIntegrationDatabaseFixtures(); await closeIntegrationDatabase(); });

    /** Current named authority permits archive; an independent unqualified actor and rejected receipts leave source state unchanged. */
    it.each(['packing', 'drivers', 'activity', 'event'] as const)('preserves %s source state under current archival authority', type =>
        withIntegrationDatabaseFixture(async () => {
            const f = await fixture(type);
            const evidence = captureApiSessionAdmission(f.request);
            const alias = {...f.reference, id: f.reference.id.toUpperCase()};
            const outsider = await persistIntegrationProfile();
            const outsiderAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(outsider));
            await expect(archivePermissionEntity(f.reference, outsiderAdmission)).rejects.toMatchObject({status: 403});
            await expect(archivePermissionEntity(alias, evidence,

                /** Reject the prepared receipt before this original marker write can commit. */
                () => { throw new Error('Archive receipt rejected'); })).rejects.toThrow('Archive receipt rejected');
            expect((await state(f.reference)).archivedAt).toBeNull();

            // Clock and identity evidence detach before a lock wait; a retry cannot replace the first saved marker.
            const at = new Date('2027-07-01T12:00:00Z');
            const archiving = archivePermissionEntity(alias, evidence, undefined, at);
            at.setUTCFullYear(2040);
            expect(await archiving).toEqual({changed: true});
            expect(await archivePermissionEntity(f.reference, evidence, undefined, new Date('2028-01-01T00:00:00Z'))).toEqual({changed: false});
            expect((await state(f.reference)).archivedAt?.toISOString()).toBe('2027-07-01T12:00:00.000Z');
            expect((await readPermissionRootMetadata({resource: f.resource, session: f.request.session})).title).toBe(`${type} preserved`);
            expect((await getRootRepository(AppDataSource.manager, type).findOneByOrFail({id: f.reference.id})).headerImg).toBe('existing-header-reference');

            // Losing either current Use or ordinary Read refuses restoration without changing the marker.
            await grant(f.resource, f.editor, [{...managing, value: 'deny'}]);
            await expect(restorePermissionEntity(f.reference, evidence)).rejects.toMatchObject({code: 'FORBIDDEN'});
            await grant(f.resource, f.editor, [managing, {...reading, value: 'deny'}]);
            await expect(restorePermissionEntity(f.reference, evidence)).rejects.toMatchObject({code: 'FORBIDDEN'});
            await grant(f.resource, f.editor, [reading]);
            await expect(restorePermissionEntity(f.reference, evidence,

                /** Restore and automatic-pause changes roll back together if their receipt cannot be prepared. */
                () => { throw new Error('Restore receipt rejected'); })).rejects.toThrow('Restore receipt rejected');
            expect((await state(f.reference)).archivedAt?.toISOString()).toBe('2027-07-01T12:00:00.000Z');
            expect((await state(f.reference)).autoArchivePaused).toBe(false);
            expect(await restorePermissionEntity(f.reference, evidence)).toEqual({changed: true});
            expect(await restorePermissionEntity(f.reference, evidence)).toEqual({changed: true});
            expect(await state(f.reference)).toMatchObject({archivedAt: null, autoArchivePaused: type === 'activity' || type === 'event'});

            // A stored generation change is rejected before a new archival write, despite unchanged current business grants.
            f.request.session.frontendContext = randomUUID();
            await persistSession(f.request.session);
            await expect(archivePermissionEntity(f.reference, evidence)).rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
            expect((await state(f.reference)).archivedAt).toBeNull();
        })());

    /** Actual parent archival cannot be undone through a child, and its private identity never enters the safe conflict or mutation reply. */
    it.each(['packing', 'drivers', 'activity'] as const)('retains inherited %s archival without granting Event context', type =>
        withIntegrationDatabaseFixture(async () => {
            const eventOwner = await persistIntegrationProfile();
            const eventId = randomUUID();
            await getRootRepository(AppDataSource.manager, 'event').save({id: eventId, owner: {id: eventOwner.id}, title: 'Protected parent title',
                startDate: '2027-06-01', endDate: '2027-06-03', archivedAt: new Date('2027-07-01T00:00:00Z')});
            const f = await fixture(type, eventId);
            const evidence = captureApiSessionAdmission(f.request);
            await expect(readPermissionRootMetadata({resource: {resourceType: 'event', resourceId: eventId}, session: f.request.session}))
                .rejects.toMatchObject({status: 403});
            const result = await archivePermissionEntity(f.reference, evidence);
            expect(contractValidator('MutationResult')(result)).toBe(true);
            expect(result).toEqual({changed: true});
            const failure = await restorePermissionEntity(f.reference, evidence).catch(error => error);
            expect(failure).toMatchObject({code: 'ARCHIVE_INHERITED', status: 409, params: {}, data: {}});
            expect(JSON.stringify(failure)).not.toContain(eventId);
            expect(JSON.stringify(failure)).not.toContain('Protected parent title');
            expect((await state(f.reference)).archivedAt).not.toBeNull();
            await expect(setPermissionAutomaticArchival(f.reference, {paused: true}, evidence))
                .rejects.toMatchObject({code: 'ARCHIVE_SCHEDULE_UNAVAILABLE', status: 409});
            expect((await state(f.reference)).autoArchivePaused).toBe(false);
            expect((await getRootRepository(AppDataSource.manager, type).findOneByOrFail({id: f.reference.id})).headerImg).toBe('existing-header-reference');
        })());

    /** Scheduling remains limited to independently dated roots, with native boolean grammar, current outcomes and transaction preparation. */
    it.each(['activity', 'event'] as const)('retains the independent %s automatic schedule', type =>
        withIntegrationDatabaseFixture(async () => {
            const f = await fixture(type);
            const evidence = captureApiSessionAdmission(f.request);
            await expect(setPermissionAutomaticArchival(f.reference, {paused: 'true'}, evidence)).rejects.toMatchObject({status: 400});
            await expect(setPermissionAutomaticArchival(f.reference, {paused: true, archivedAt: null}, evidence)).rejects.toMatchObject({status: 400});
            await expect(setPermissionAutomaticArchival(f.reference, {paused: true}, evidence,

                /** The pause flag cannot survive a rejected precommit receipt. */
                () => { throw new Error('Pause receipt rejected'); })).rejects.toThrow('Pause receipt rejected');
            expect((await state(f.reference)).autoArchivePaused).toBe(false);
            const input = {paused: true};
            const saving = setPermissionAutomaticArchival(f.reference, input, evidence);
            input.paused = false;
            expect(await saving).toEqual({changed: true});
            const repeated = await setPermissionAutomaticArchival(f.reference, {paused: true}, evidence);
            const ownerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(f.owner));
            await expect(setPermissionAutomaticArchival(f.reference, {paused: true}, ownerAdmission)).resolves.toEqual(repeated);
            expect(contractValidator('MutationResult')(repeated)).toBe(true);
            expect(await state(f.reference)).toMatchObject({autoArchivePaused: true, archivedAt: null});
            expect(await setPermissionAutomaticArchival(f.reference, {paused: false}, evidence)).toEqual({changed: true});
            expect(await state(f.reference)).toMatchObject({autoArchivePaused: false, archivedAt: null});
        })());

    /** Survey retains its native owner exception; common normalized policy validity creates no new operational Survey entry. */
    it('preserves native Survey owner-only archival and restoration', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const editor = await persistIntegrationProfile();
        const id = randomUUID();
        const reference: ArchiveReference = {type: 'survey', id};
        await getRootRepository(AppDataSource.manager, 'survey').save({id, owner: {id: owner.id}, title: 'Native Survey'});
        await grant({resourceType: 'survey', resourceId: id}, editor, [reading, managing]);
        const editorSession = {profile: editor, auth: {user: editor.user!}};
        const ownerSession = {profile: owner, auth: {user: owner.user!}};
        const queries = vi.spyOn(AppDataSource.logger, 'logQuery');
        try {
            await expect(setSurveyArchived(id, true, editorSession)).rejects.toMatchObject({status: 403});
            const beforePreparation = queries.mock.calls.length;
            const prepare = vi.fn(function checkArchivePreparationWindow() {
                expect(queries.mock.calls).toHaveLength(beforePreparation);
            });
            await expect(setSurveyArchived(id, true, ownerSession, prepare)).resolves.toEqual({changed: true});
            expect(prepare).toHaveBeenCalledExactlyOnceWith({changed: true});
            expect((await getArchiveStates([reference])).get(archiveKey(reference)))
                .toMatchObject({directArchived: true, hasAutomaticSchedule: false, autoArchivePaused: false});
            const {archivedAt} = await state(reference);
            expect(archivedAt).not.toBeNull();
            await expect(setSurveyArchived(id, true, ownerSession)).resolves.toEqual({changed: true});
            await expect(setSurveyArchived(id, false, editorSession)).rejects.toMatchObject({status: 403});
            expect((await state(reference)).archivedAt).toEqual(archivedAt);

            // Restoration preserves the native pause presentation and never creates a schedule for Survey.
            await expect(setSurveyArchived(id, false, ownerSession)).resolves.toEqual({changed: true});
            expect((await getArchiveStates([reference])).get(archiveKey(reference)))
                .toMatchObject({directArchived: false, hasAutomaticSchedule: false, autoArchivePaused: false});
            expect(await state(reference)).toMatchObject({archivedAt: null, autoArchivePaused: false});
            expect(await getRootRepository(AppDataSource.manager, 'survey').findOneBy({id})).not.toBeNull();
            expect(queries.mock.calls.some(([sql]) => /\bFOR UPDATE\b/iu.test(sql))).toBe(true);
            expect(queries.mock.calls.some(([sql]) => /\b(?:entity_permissions|entity_admin_assignments)\b/iu.test(sql))).toBe(false);
        } finally {
            queries.mockRestore();
        }
    }));
});
