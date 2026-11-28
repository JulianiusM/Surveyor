/**
 * Exercise prepared finite Event metadata against actual Session storage, permission frames and Event rows.
 * Every sparse field retains its own Read/Use and current-value comparison. Existing aliases, checkbox,
 * null/date grammar and legacy controller admission share the same actual property preparation owner.
 */

import type {PermissionCell, PermissionResourceReference} from '../../src/types/server/PermissionTypes';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, describe, expect, it} from 'vitest';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {getEventById} from '../../src/backend/modules/database/services/event/EventService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {persistSession} from '../../src/backend/modules/lib/identity/session';
import {readPermissionEventMetadata, saveCurrentPermissionEventMetadata} from '../../src/backend/modules/event/management/metadata';
import {readPermissionEventContent} from '../../src/backend/modules/event/reading/reading';
import {persistIntegrationProfile, persistIntegrationPermissionSession} from '../keywords/coreDomainKeywords';
import {initializeIntegrationDatabase, closeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture} from '../support/database';

const read: PermissionCell = {capability: 'resource.read', responsibility: 'use', value: 'allow'};
const configure: PermissionCell = {capability: 'event.configure', responsibility: 'use', value: 'allow'};

/** Persist actual sparse cells through coordinated canonical/compiled source owners. */
async function grant(resource: PermissionResourceReference, profile: Profile, cells: readonly PermissionCell[]): Promise<void> {
    await withLockedPermissionWrite(resource, [profile.id], manager =>
        writePermissionDecisions(manager, resource, {kind: 'personal', profileId: profile.id}, cells));
}

/** Create a separate owner/editor and real Event whose unrelated saved settings must survive sparse edits. */
async function fixture() {
    const owner = await persistIntegrationProfile();
    const editor = await persistIntegrationProfile();
    const id = randomUUID();
    await getRootRepository(AppDataSource.manager, 'event').save({id, owner: {id: owner.id}, title: 'Finite Event',
        description: 'Saved private description', location: 'Saved location', startDate: '2027-06-01', endDate: '2027-06-03',
        maxParticipants: 8, requireDietaryInfo: true, allowDietComment: true, timezone: 'Europe/Berlin'});
    return {id, owner, editor, resource: {resourceType: 'event', resourceId: id} as const,
        request: await persistIntegrationPermissionSession(editor)};
}

describe('prepared normalized Event metadata', () => {
    beforeAll(async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(async () => { await drainIntegrationDatabaseFixtures(); await closeIntegrationDatabase(); });

    it('separates unreadable description from title editing and rejects the complete unauthorized mixed patch', withIntegrationDatabaseFixture(async () => {
        const {id, editor, resource, request} = await fixture();
        const evidence = captureApiSessionAdmission(request);
        await grant(resource, editor, [read, {capability: 'resource.title.edit', responsibility: 'use', value: 'allow'},
            {capability: 'resource.description.edit', responsibility: 'use', value: 'allow'}]);
        let baseline = await readPermissionEventMetadata(id, evidence);
        expect(Object.keys(baseline).sort()).toEqual(['editToken', 'values']);
        expect(baseline.values).toEqual({title: 'Finite Event'});
        await expect(saveCurrentPermissionEventMetadata(id, {title: 'Must not save', description: 'Must not disclose'}, baseline.editToken, evidence))
            .rejects.toMatchObject({status: 403});
        expect((await getEventById(id))!.title).toBe('Finite Event');
        baseline = await saveCurrentPermissionEventMetadata(id, {title: '  Trimmed title  '}, baseline.editToken, evidence);
        expect(baseline.values).toEqual({title: 'Trimmed title'});
        expect((await getEventById(id))!.description).toBe('Saved private description');

        await grant(resource, editor, [{capability: 'description.read', responsibility: 'use', value: 'allow'}]);
        baseline = await readPermissionEventMetadata(id, evidence);
        expect(baseline.values).toEqual({title: 'Trimmed title', description: 'Saved private description'});
        const unrelated = baseline.editToken;
        await saveCurrentPermissionEventMetadata(id, {title: 'Other editor title'}, unrelated, evidence);
        baseline = await saveCurrentPermissionEventMetadata(id, {description: ''}, unrelated, evidence);
        expect(baseline.values).toEqual({title: 'Other editor title', description: null});
        await expect(saveCurrentPermissionEventMetadata(id, {title: 'Stale title'}, unrelated, evidence)).rejects.toMatchObject({status: 412});
        await grant(resource, editor, [{...read, value: 'deny'}]);
        await expect(readPermissionEventMetadata(id, evidence)).rejects.toMatchObject({status: 403});
        await expect(saveCurrentPermissionEventMetadata(id, {title: 'Denied after Read loss'}, baseline.editToken, evidence)).rejects.toMatchObject({status: 403});
        expect((await getEventById(id))!.title).toBe('Other editor title');
    }));

    it('retains paired date and nullable capacity grammar with captured input, field comparisons and precommit rollback', withIntegrationDatabaseFixture(async () => {
        const {id, editor, resource, request} = await fixture();
        const evidence = captureApiSessionAdmission(request);
        await grant(resource, editor, [read, configure]);
        let baseline = await readPermissionEventMetadata(id, evidence);
        expect(baseline.values).toEqual({location: 'Saved location', startDate: '2027-06-01', endDate: '2027-06-03',
            maxParticipants: 8, deadlineTz: 'Europe/Berlin', bindingDeadline: null, requireDietaryInfo: true,
            allowDietComment: true, allowRegDietUpdateAfterDeadline: false, allowRegDateUpdatesAfterDeadline: false,
            allowRegCancelationAfterDeadline: false});
        const input = {location: '', startDate: '2027-06-02', maxParticipants: 1};
        const save = saveCurrentPermissionEventMetadata(id.toUpperCase(), input, baseline.editToken, evidence);
        input.location = 'Mutated'; input.startDate = '2028-01-01'; input.maxParticipants = 999;
        baseline = await save;
        expect(baseline.values).toMatchObject({location: null, startDate: '2027-06-02', endDate: '2027-06-03', maxParticipants: 1});
        expect(baseline.values).not.toHaveProperty('description');
        await expect(saveCurrentPermissionEventMetadata(id, {endDate: '2027-06-01'}, baseline.editToken, evidence)).rejects.toMatchObject({status: 400});
        expect(() => saveCurrentPermissionEventMetadata(id, {endDate: '2027-02-30'}, baseline.editToken, evidence))
            .toThrow(expect.objectContaining({status: 400}));
        expect(() => saveCurrentPermissionEventMetadata(id, {maxParticipants: 0}, baseline.editToken, evidence))
            .toThrow(expect.objectContaining({status: 400}));
        await expect(saveCurrentPermissionEventMetadata(id, {location: 'Rollback', endDate: '2027-06-04', maxParticipants: null}, baseline.editToken, evidence,
            () => { throw new Error('receipt failed'); })).rejects.toThrow('receipt failed');
        expect((await readPermissionEventMetadata(id, evidence)).values).toEqual(baseline.values);
        baseline = await saveCurrentPermissionEventMetadata(id, {maxParticipants: null}, baseline.editToken, evidence);
        expect(baseline.values.maxParticipants).toBeNull();
        const stored = (await getEventById(id))!;
        expect(stored.timezone).toBe('Europe/Berlin');
        expect(Number(stored.requireDietaryInfo)).toBe(1);
        expect(Number(stored.allowDietComment)).toBe(1);
        baseline = await saveCurrentPermissionEventMetadata(id, {bindingDeadline: null, allowDietComment: false}, baseline.editToken, evidence);
        expect(baseline.values).toMatchObject({bindingDeadline: null, allowDietComment: false});
        expect(() => saveCurrentPermissionEventMetadata(id, {start: '2027-06-01'}, baseline.editToken, evidence))
            .toThrow(expect.objectContaining({code: 'VALIDATION_FAILED', status: 400}));
        request.session.frontendContext = randomUUID();
        await persistSession(request.session);
        await expect(readPermissionEventMetadata(id, evidence)).rejects.toMatchObject({status: 409});
        expect((await getEventById(id))!.startDate).toBe('2027-06-02');
    }));

    it('keeps current direct limit Save and existing saved attendance without an offering review', withIntegrationDatabaseFixture(async () => {
        const {id, editor, resource, request} = await fixture();
        const evidence = captureApiSessionAdmission(request);
        await grant(resource, editor, [read, configure]);
        const first = await persistIntegrationProfile();
        const second = await persistIntegrationProfile();
        const third = await persistIntegrationProfile();
        const registration = AppDataSource.getRepository(EventRegistration);
        const attendance = {event: {id}, arrivalDate: '2027-06-01', departureDate: '2027-06-03'};
        await registration.insert([first, first, second].map(profile => ({...attendance, profile: {id: profile.id}})));
        await AppDataSource.getRepository(Event).update(id, {maxParticipants: 3});
        expect((await readPermissionEventContent(id, request.session)).isFull).toBe(true);
        await AppDataSource.getRepository(Event).update(id, {maxParticipants: 8});
        const baseline = await readPermissionEventMetadata(id, evidence);
        await registration.insert({...attendance, profile: {id: third.id}});
        const priorRows = await registration.find({where: {event: {id}}, order: {id: 'ASC'}});

        // A direct Configure Save keeps accepted registrations intact even if the new limit is already full.
        await expect(saveCurrentPermissionEventMetadata(id, {maxParticipants: 1}, baseline.editToken, evidence))
            .resolves.toMatchObject({values: {maxParticipants: 1}});
        expect(await registration.find({where: {event: {id}}, order: {id: 'ASC'}})).toEqual(priorRows);
        expect((await readPermissionEventContent(id, request.session)).isFull).toBe(true);
        await expect(saveCurrentPermissionEventMetadata(id, {maxParticipants: 2}, baseline.editToken, evidence))
            .rejects.toMatchObject({code: 'PRECONDITION_FAILED'});
    }));

    it('changes offering dates through the direct settings owner without rewriting saved registrations', withIntegrationDatabaseFixture(async () => {
        const {id, editor, resource, request} = await fixture();
        await grant(resource, editor, [read, configure]);
        const profile = await persistIntegrationProfile();
        const registration = AppDataSource.getRepository(EventRegistration);
        await registration.insert({event: {id}, profile: {id: profile.id},
            arrivalDate: '2027-05-31', departureDate: '2027-06-02'});
        const before = await registration.findBy({event: {id}});
        const evidence = captureApiSessionAdmission(request);
        const baseline = await readPermissionEventMetadata(id, evidence);
        await expect(saveCurrentPermissionEventMetadata(id, {startDate: '2027-06-02'}, baseline.editToken, evidence))
            .resolves.toMatchObject({values: {startDate: '2027-06-02'}});
        expect((await getEventById(id))!.startDate).toBe('2027-06-02');
        expect(await registration.findBy({event: {id}})).toEqual(before);
    }));

    it('clears nullable Event settings and preserves canonical flags through the guarded Save', withIntegrationDatabaseFixture(async () => {
        const {id, owner, request} = await fixture();
        const changes = {startDate: '2027-06-02', endDate: '2027-06-04', location: null, maxParticipants: null,
            requireDietaryInfo: false, allowDietComment: false, allowRegDateUpdatesAfterDeadline: true, deadlineTz: ''};
        await expect(saveCurrentPermissionEventMetadata(id, changes, undefined, captureApiSessionAdmission(request)))
            .rejects.toMatchObject({status: 403});
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const baseline = await readPermissionEventMetadata(id, admission);
        expect(baseline.values).toMatchObject({startDate: '2027-06-01', endDate: '2027-06-03', location: 'Saved location', maxParticipants: 8,
            requireDietaryInfo: true, allowDietComment: true, deadlineTz: 'Europe/Berlin'});
        const metadata = await saveCurrentPermissionEventMetadata(id, changes, baseline.editToken, admission);
        const saved = (await getEventById(id))!;
        expect(saved.startDate).toBe('2027-06-02'); expect(saved.endDate).toBe('2027-06-04');
        expect(saved.location).toBeNull(); expect(saved.maxParticipants).toBeNull(); expect(saved.timezone).toBeNull();
        expect(Number(saved.requireDietaryInfo)).toBe(0); expect(Number(saved.allowDietComment)).toBe(0);
        expect(Number(saved.allowRegDateUpdatesAfterDeadline)).toBe(1);
        expect(() => saveCurrentPermissionEventMetadata(id, {deadlineTz: 'Invalid/Zone'}, metadata.editToken, admission))
            .toThrow(expect.objectContaining({status: 400, cause: 'EVENT_TIMEZONE_INVALID'}));
        expect((await getEventById(id))!.timezone).toBeNull();
    }));
});
