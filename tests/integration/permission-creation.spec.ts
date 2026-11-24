/**
 * Exercise actual prepared creation/Duplicate entries with configured Session storage and real native domain rows.
 * Root/children/final settings share one commit, source-generation and complete Profile references precede Event
 * locks, and native INSERT plus postbirth no-loss refusal preserve prior state. No route activation is claimed.
 */

import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {Guest} from '../../src/backend/modules/database/entities/user/Guest';
import type {PermissionCell, PermissionResourceReference} from '../../src/types/server/PermissionTypes';
import type {NormalizedPackingCreateInputContract, NormalizedActivityCreateInputContract,
    NormalizedEventCreateInputContract} from '../../src/types/shared/ApiSchemas';
import type {TestMutableApiSessionAdmission} from '../../src/types/tests/TestPermissionTypes';
import {randomUUID} from 'node:crypto';
import {access, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {In} from 'typeorm';
import {afterAll, afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import settings from '../../src/backend/modules/settings';
import {Session} from '../../src/backend/modules/database/entities/session/Session';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {PermissionAudiencePolicy} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {PermissionGroup} from '../../src/backend/modules/database/entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../../src/backend/modules/database/entities/permissions/PermissionGroupMember';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {PermissionLink} from '../../src/backend/modules/database/entities/permissions/PermissionLink';
import {PermissionLinkPair} from '../../src/backend/modules/database/entities/permissions/PermissionLinkPair';
import {EntityAdminAssignment} from '../../src/backend/modules/database/entities/permissions/EntityAdminAssignment';
import {EntityPermissions} from '../../src/backend/modules/database/entities/permissions/EntityPermissions';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/EntityAdminService';
import {permissionCanonicalDocument} from '../../src/backend/modules/database/services/PermissionStorageService';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {persistSession} from '../../src/backend/modules/lib/identity/session';
import * as generation from '../../src/backend/modules/lib/identity/generation';
import {createPermissionResource} from '../../src/backend/modules/permissions/management/creation';
import {createPermissionInheritanceDefaults} from '../../src/backend/modules/permissions/catalogue/defaults';
import {getPermissionPairs} from '../../src/backend/modules/permissions/catalogue/catalogue';
import {createPreparedPacking, createPreparedDrivers, createPreparedActivity, createPreparedEvent, readPreparedCreationContext, readPreparedCreationEntry,
    readPreparedDuplicate, searchPreparedCreationProfiles} from '../../src/backend/controller/entity/creation';
import {readPreparedEntityAccess} from '../../src/backend/controller/entity/access';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {persistIntegrationProfile, persistIntegrationPermissionSession, createIntegrationEvent} from '../keywords/coreDomainKeywords';
import {isSharedLockQuery, observeQuery} from '../support/queryScheduling';
import {initializeIntegrationDatabase, closeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture} from '../support/database';

const read: PermissionCell = {capability: 'resource.read', responsibility: 'use', value: 'allow'};
const duplicate: PermissionCell = {capability: 'resource.duplicate', responsibility: 'use', value: 'allow'};
let profiles: readonly Profile[];

/** The generated machine form owns its fields; no legacy audience masks are synthesized for normalized validation. */
function packingInput(title = 'Prepared packing'): NormalizedPackingCreateInputContract {
    return {title, description: 'Created description', eventId: null,
        items: [{title: 'Tent', description: 'Shared item', maxAssignees: 3, requiredByAll: false}],
        permissions: {policies: [], groups: []}};
}

/** Activity uses actual form decoder inputs and independent fresh child identities. */
function activityInput(): NormalizedActivityCreateInputContract {
    return {title: 'Prepared Activity', description: 'Schedule', startDate: '2027-06-01', endDate: '2027-06-03', eventId: null,
        slots: [{id: randomUUID(), day: '2027-06-01', position: 0, title: 'Setup', description: 'Setup detail',
            startTime: '10:00', endTime: '11:00', maxAssignees: 2}], permissions: {policies: [], groups: []}};
}

/** Write deliberate source grants through real identity/root coordination and the sole final compiler/writer. */
async function grant(resource: PermissionResourceReference, profile: Profile, cells: readonly PermissionCell[]) {
    await withLockedPermissionWrite(resource, [profile.id], manager =>
        writePermissionDecisions(manager, resource, {kind: 'personal', profileId: profile.id}, cells));
}

/** Observe all retained source owners and FK children in one exact typed-root fixture without interpreting eligibility. */
async function retainedState(resource: PermissionResourceReference) {
    const groups = await AppDataSource.getRepository(PermissionGroup).findBy(resource);
    const links = await AppDataSource.getRepository(PermissionLink).findBy(resource);
    const legacy = {entityType: resource.resourceType, entityId: resource.resourceId};
    return {personal: await AppDataSource.getRepository(PermissionPersonalPolicy).findBy(resource),
        audiences: await AppDataSource.getRepository(PermissionAudiencePolicy).findBy(resource), groups, links,
        members: await AppDataSource.getRepository(PermissionGroupMember).findBy({groupId: In(groups.map(group => group.id))}),
        pairs: await AppDataSource.getRepository(PermissionLinkPair).findBy({linkId: In(links.map(link => link.id))}),
        accepted: await AppDataSource.getRepository(PermissionAcceptance).findBy(resource),
        legacyPersonal: await AppDataSource.getRepository(EntityAdminAssignment).findBy(legacy),
        legacyAudience: await AppDataSource.getRepository(EntityPermissions).findBy(legacy)};
}

/** Seed each independent orphan family directly, including deliberately empty/zero/revoked source evidence. */
async function retainFamily(family: string, resource: PermissionResourceReference, subject: Profile): Promise<void> {
    switch (family) {
        case 'personal':
            await AppDataSource.getRepository(PermissionPersonalPolicy).insert({...resource, profile: {id: subject.id}, policyData: inlinePolicyData('packing')});
            break;
        case 'audience':
            await AppDataSource.getRepository(PermissionAudiencePolicy).insert({...resource, audience: 'everyone', policyData: inlinePolicyData('packing')});
            break;
        case 'group': {
            const id = randomUUID();
            await AppDataSource.getRepository(PermissionGroup).insert({...resource, id, name: 'Retained empty Group', policyData: inlinePolicyData('packing')});
            await AppDataSource.getRepository(PermissionGroupMember).insert({groupId: id, profileId: subject.id});
            break;
        }
        case 'acceptance':
            await AppDataSource.getRepository(PermissionAcceptance).insert({...resource, capability: read.capability, responsibility: read.responsibility});
            break;
        case 'link': {
            const id = randomUUID();
            await AppDataSource.getRepository(PermissionLink).insert({...resource, id, token: randomUUID(), issuerProfileId: subject.id,
                remainingUses: 0, expiresAt: new Date('2020-01-01'), revoked: true});
            await AppDataSource.getRepository(PermissionLinkPair).insert({linkId: id, capability: read.capability, responsibility: read.responsibility});
            break;
        }
        case 'legacy-personal':
            await AppDataSource.getRepository(EntityAdminAssignment).insert({entityType: resource.resourceType, entityId: resource.resourceId,
                profile: {id: subject.id}, perms: 0});
            break;
        case 'legacy-audience':
            await AppDataSource.getRepository(EntityPermissions).insert({entityType: resource.resourceType, entityId: resource.resourceId, audience: 'public', perms: 0});
            break;
        default: throw new Error('Unknown retained-state fixture');
    }
}

describe('prepared normalized atomic creation and Duplicate', () => {
    beforeAll(async () => {
        await withIntegrationDatabaseFixture(async () => {
            await initializeIntegrationDatabase();
            profiles = [await persistIntegrationProfile(), await persistIntegrationProfile(), await persistIntegrationProfile()];
        })();
    }, 300_000);
    afterEach(async () => { vi.restoreAllMocks(); await drainIntegrationDatabaseFixtures(); });
    afterAll(async () => { await drainIntegrationDatabaseFixtures(); await closeIntegrationDatabase(); });

    it('discovers only minimal account identities for a current admitted creator before any resource exists', withIntegrationDatabaseFixture(async () => {
        const [owner, subject] = profiles;
        const guestName = `Guest-only-${randomUUID().slice(0, 8)}`;
        const guest = await AppDataSource.getRepository(Guest).save({id: randomUUID(), username: guestName,
            email: 'private-guest@example.test', token: randomUUID()});
        const guestProfile = await AppDataSource.getRepository(Profile).save({id: randomUUID(), name: guestName, guest: {id: guest.id}});
        const request = await persistIntegrationPermissionSession(owner);
        const queries: string[] = [];
        const observer = observeQuery(query => { queries.push(query); return false; });
        try {
            const choices = await searchPreparedCreationProfiles('packing', request.session, subject.name);
            expect(choices.some(choice => choice.profileId === subject.id)).toBe(true);
            for (const choice of choices) expect(Object.keys(choice).sort()).toEqual(['isGuest', 'name', 'profileId', 'username']);
            expect(choices.every(choice => choice.isGuest === false)).toBe(true);
            expect(await searchPreparedCreationProfiles('packing', request.session, guestName)).toEqual([]);
            await expect(searchPreparedCreationProfiles('packing', {profile: guestProfile, auth: {guest}}, guestName)).rejects.toMatchObject({status: 403});
            await expect(searchPreparedCreationProfiles('packing', {profile: owner, auth: {user: subject.user!}}, subject.name)).rejects.toMatchObject({status: 403});
            expect(queries.some(query => /\b(?:FROM|INTO|UPDATE) `(?:packing_lists|drivers_lists|activity_plans|events)`/u.test(query))).toBe(false);
            expect(queries.some(query => /^(?:INSERT|UPDATE|DELETE)\b/u.test(query))).toBe(false);
        } finally { observer.stop(); }
    }));

    it('creates all three actual hosts with finite defaults, explicit Inherit and captured complete initial settings', withIntegrationDatabaseFixture(async () => {
        const [owner, subject, member] = profiles;
        const request = await persistIntegrationPermissionSession(owner);
        const evidence: TestMutableApiSessionAdmission = {...captureApiSessionAdmission(request),
            identity: structuredClone(captureApiSessionAdmission(request).identity)};
        const stored = await AppDataSource.getRepository(Session).findOneByOrFail({id: request.sessionID});
        const body = packingInput();
        body.permissions.policies = [{target: {kind: 'audience', audience: 'profile'}, cells: [{...read, value: 'inherit'}]},
            {target: {kind: 'personal', profileId: subject.id}, cells: [{...read, value: 'deny'}]}];
        body.permissions.groups = [{name: 'New destination Group', members: [member.id.toUpperCase()], cells: [read]}];
        const operation = createPreparedPacking(body, undefined, evidence, () => undefined);
        body.title = 'Late form mutation';
        body.permissions.groups[0].members.length = 0;
        evidence.identity.profile!.id = member.id;
        evidence.identity.frontendContext = 'late-generation';
        evidence.sessionId = 'late-session';
        const result = await operation;
        const root = await getRootRepository(AppDataSource.manager, 'packing').findOneByOrFail({id: result.id});
        expect(root).toMatchObject({title: 'Prepared packing', ownerId: owner.id});
        expect(await AppDataSource.getRepository(PackingItem).countBy({entity: {id: result.id}})).toBe(1);
        const scope: PermissionResourceReference = {resourceType: 'packing', resourceId: result.id};
        const state = await retainedState(scope);
        expect(state.audiences).toHaveLength(5);
        expect(permissionCanonicalDocument(state.audiences.find(row => row.audience === 'profile')!.policyData.canonical).cells)
            .not.toContainEqual(read);
        expect(state.personal).toHaveLength(1);
        expect(state.personal[0]).toMatchObject({profileId: subject.id, createdBy: owner.user!.id});
        expect(permissionCanonicalDocument(state.personal[0].policyData.canonical).cells).toEqual([{...read, value: 'deny'}]);
        expect(state.members).toMatchObject([{profileId: member.id}]);
        expect(state.legacyAudience).toEqual([]);
        expect(state.legacyPersonal).toEqual([]);
        expect(await AppDataSource.getRepository(Session).findOneByOrFail({id: request.sessionID})).toEqual(stored);

        // The other actual feature writers join the same initializer; no alternate
        // root transaction or legacy mask creation is needed for either host.
        const admission = captureApiSessionAdmission(request);
        const ride = await createPreparedDrivers({title: 'Prepared rides', description: null, eventId: null,
            permissions: {policies: [], groups: []}}, undefined, admission, () => undefined);
        const activity = await createPreparedActivity(activityInput(), undefined, admission, () => undefined);
        expect(await getRootRepository(AppDataSource.manager, 'drivers').existsBy({id: ride.id})).toBe(true);
        expect(await AppDataSource.getRepository(ActivitySlot).countBy({entity: {id: activity.id}})).toBe(1);
        for (const type of ['packing', 'drivers', 'activity'] as const) {
            const context = readPreparedCreationContext(type, {profile: owner, auth: {user: owner.user!}});
            expect(context.completeness).toBe('partial');
            expect(context.unresolved).toEqual([{capability: type === 'activity' ? 'self.contribute' : 'resource.export', responsibility: 'use'}]);
            if (type === 'activity') expect(context.maxDurationDays).toBe(settings.value.activityMaxDurationDays);
            else expect(context).not.toHaveProperty('maxDurationDays');
        }
        const entry = await readPreparedCreationEntry('activity', admission, '/activity/create', 'invalid-event');
        expect(entry).toMatchObject({entry: {kind: 'render'}, selectedEvent: null,
            context: {maxDurationDays: settings.value.activityMaxDurationDays}});
    }));

    it('stages the native Event inputs and v054 audience policy in one prepared creation transaction', withIntegrationDatabaseFixture(async () => {
        const [owner, viewer] = profiles;
        const request = await persistIntegrationPermissionSession(owner);
        const admission = captureApiSessionAdmission(request);
        const context = readPreparedCreationContext('event', request.session);
        expect(context).toMatchObject({resourceType: 'event', completeness: 'partial', optionalPairs: [], mandatoryPairs: []});
        expect(context.pairs).toMatchObject(getPermissionPairs('event'));
        expect(context.pairs).toContainEqual(expect.objectContaining({capability: 'event.overbooking.allow', responsibility: 'use', editable: true}));
        const body: NormalizedEventCreateInputContract = {title: 'Prepared Event', description: 'Private Event description',
            startDate: '2027-05-01', endDate: '2027-05-03', bindingDeadline: '2027-04-30T21:00', deadlineTz: 'Europe/Berlin',
            maxParticipants: 17, requireDietaryInfo: true, permissions: {policies: [], groups: []}};

        // A receipt failure must abort both native birth and the prepared permission changes.
        let rejectedId = '';
        await expect(createPreparedEvent(body, undefined, admission, result => {
            rejectedId = result.id;
            throw new Error('Event receipt rejected');
        })).rejects.toThrow('Event receipt rejected');
        const events = getRootRepository(AppDataSource.manager, 'event');
        expect(rejectedId).not.toBe('');
        expect(await events.existsBy({id: rejectedId})).toBe(false);
        expect((await retainedState({resourceType: 'event', resourceId: rejectedId})).audiences).toEqual([]);

        // The same accepted draft initializes the Event's own current policy and no legacy rows or parent acceptance.
        const {id} = await createPreparedEvent(body, undefined, admission, () => undefined);
        const root = await events.findOneByOrFail({id});
        expect(root).toMatchObject({title: 'Prepared Event', ownerId: owner.id, startDate: body.startDate,
            endDate: body.endDate, maxParticipants: 17});
        const saved = await retainedState({resourceType: 'event', resourceId: id});
        expect(saved.audiences).toHaveLength(context.policies.length);
        for (const policy of context.policies) {
            if (policy.target.kind !== 'audience') throw new Error('Unexpected Event starter target');
            const {audience} = policy.target;
            const actual = saved.audiences.find(row => row.audience === audience)!;
            expect(permissionCanonicalDocument(actual.policyData.canonical).cells)
                .toEqual(policy.cells.filter(cell => cell.value !== 'inherit'));
        }
        expect(saved.accepted).toEqual([]);
        expect(saved.legacyAudience).toEqual([]);
        expect(readPreparedCreationContext('event', request.session)).toEqual(context);
        expect(() => createPreparedEvent({...body, permissions: {...body.permissions, optionalPairs: []}}, undefined,
            admission, () => undefined)).toThrow('Event creation cannot accept parent Event pairs');

        // Source Duplicate Use is separate from description Read and never turns source policy into destination defaults.
        const viewerSession = (await persistIntegrationPermissionSession(viewer)).session;
        const source: PermissionResourceReference = {resourceType: 'event', resourceId: id};
        const unbound = {capability: 'items.own.manage', responsibility: 'use', value: 'allow'} as const;
        await grant(source, viewer, [unbound]);
        const editor = await readPreparedEntityAccess(source, admission);
        expect(editor.pairs).toMatchObject(getPermissionPairs('event'));
        expect(editor.effective).toMatchObject(getPermissionPairs('event'));
        expect(editor.pairs).toContainEqual(expect.objectContaining({capability: 'event.overbooking.allow', responsibility: 'use', editable: true}));
        const viewerPolicy = editor.policies.find(({baseline: {target}}) => target.kind === 'personal' && target.profileId === viewer.id)!;
        expect(viewerPolicy.baseline.cells).toEqual([unbound]);
        expect(permissionCanonicalDocument((await retainedState(source)).personal[0]!.policyData.canonical).cells).toContainEqual(unbound);
        await expect(readPreparedDuplicate('event', id, viewerSession)).rejects.toMatchObject({status: 403});
        await grant(source, viewer, [duplicate, {capability: 'description.read', responsibility: 'use', value: 'deny'}]);
        const hidden = await readPreparedDuplicate('event', id, viewerSession);
        expect(hidden.values).toMatchObject({title: body.title, startDate: body.startDate, endDate: body.endDate,
            deadlineTz: 'Europe/Berlin', bindingDeadline: '', requireDietaryInfo: true});
        expect(hidden.values).not.toHaveProperty('description');
        expect(hidden.values).not.toHaveProperty('permissions');
        expect(hidden.values).not.toHaveProperty('defaultPermissions');
        expect(hidden.formContext).toEqual(context);
        await grant(source, viewer, [{capability: 'description.read', responsibility: 'use', value: 'allow'}]);
        expect((await readPreparedDuplicate('event', id, viewerSession)).values.description).toBe('Private Event description');

        const {id: destinationId} = await createPreparedEvent({...body, permissions: {groups: [], policies: [
            {target: {kind: 'audience', audience: 'everyone'}, cells: [{capability: 'description.read', responsibility: 'use', value: 'inherit'}]},
        ]}}, undefined, admission, () => undefined);
        const destination = await retainedState({resourceType: 'event', resourceId: destinationId});
        expect(destination.personal).toEqual([]);
        expect(permissionCanonicalDocument(destination.audiences.find(row => row.audience === 'everyone')!.policyData.canonical).cells).toEqual([]);
    }));

    it('rolls back root, children and every submitted policy component when precommit receipt preparation fails', withIntegrationDatabaseFixture(async () => {
        const [owner, subject] = profiles;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        let packingId = '', activityId = '';
        const body = packingInput();
        body.permissions.policies = [{target: {kind: 'personal', profileId: subject.id}, cells: [read]}];
        body.permissions.groups = [{name: 'Rolled-back Group', members: [subject.id], cells: [read]}];
        const path = join(tmpdir(), `surveyor-permission-upload-${randomUUID()}.png`);
        await writeFile(path, 'disposable upload bytes', {flag: 'wx'});
        try {
            const upload = {path, mimetype: 'image/png'} as Express.Multer.File;
            await expect(createPreparedPacking(body, upload, admission, result => { packingId = result.id; throw new Error('Receipt rejected'); }))
                .rejects.toThrow('Receipt rejected');

            // A precommit refusal cannot leave the exact request upload attached or stranded on disk.
            await vi.waitFor(async () => expect(access(path)).rejects.toMatchObject({code: 'ENOENT'}));
        } finally {
            await rm(path, {force: true});
        }
        await expect(createPreparedActivity(activityInput(), undefined, admission, result => { activityId = result.id; throw new Error('Activity receipt rejected'); }))
            .rejects.toThrow('Activity receipt rejected');
        for (const [resourceType, resourceId] of [['packing', packingId], ['activity', activityId]] as const) {
            expect(resourceId).not.toBe('');
            expect(await getRootRepository(AppDataSource.manager, resourceType).existsBy({id: resourceId})).toBe(false);
            expect(await retainedState({resourceType, resourceId})).toEqual({personal: [], audiences: [], groups: [], links: [],
                members: [], pairs: [], accepted: [], legacyPersonal: [], legacyAudience: []});
        }
        expect(await AppDataSource.getRepository(PackingItem).countBy({entity: {id: packingId}})).toBe(0);
        expect(await AppDataSource.getRepository(ActivitySlot).countBy({entity: {id: activityId}})).toBe(0);
    }));

    it('rechecks stored generation and missing initial Profile references before native root birth', withIntegrationDatabaseFixture(async () => {
        const [owner] = profiles;
        const request = await persistIntegrationPermissionSession(owner);
        const old = captureApiSessionAdmission(request);
        request.session.frontendContext = randomUUID();
        await persistSession(request.session);
        const queries: string[] = [];
        const observer = observeQuery(query => { queries.push(query); return false; });
        try {
            await expect(createPreparedPacking(packingInput('Stale generation'), undefined, old, () => undefined))
                .rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED', status: 409});
            const body = packingInput('Missing reference');
            body.permissions.groups = [{name: 'Unknown member', members: [randomUUID()], cells: []}];
            await expect(createPreparedPacking(body, undefined, captureApiSessionAdmission(request), () => undefined)).rejects.toThrow();
            expect(queries.some(query => query.startsWith('INSERT INTO `packing_lists`'))).toBe(false);
        } finally { observer.stop(); }
    }));

    it('rejects blank Group names, existing Group selection and mandatory optional inputs before any root INSERT', withIntegrationDatabaseFixture(async () => {
        const [owner] = profiles;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const queries: string[] = [];
        const observer = observeQuery(query => { queries.push(query); return false; });
        try {
            let body = packingInput();
            body.permissions.groups = [{name: '   ', members: [], cells: []}];
            expect(() => createPreparedPacking(body, undefined, admission, () => undefined)).toThrow('Invalid group name');
            body = packingInput();
            body.permissions.policies = [{target: {kind: 'group', groupId: randomUUID()}, cells: []}];
            expect(() => createPreparedPacking(body, undefined, admission, () => undefined)).toThrow('Creation cannot select an existing Group');
            body = packingInput();
            body.permissions.optionalPairs = [{capability: 'connections.read', responsibility: 'use'}];
            expect(() => createPreparedPacking(body, undefined, admission, () => undefined)).toThrow('Mandatory connection inputs are not optional');
            expect(queries.some(query => query.startsWith('INSERT INTO `packing_lists`'))).toBe(false);
        } finally { observer.stop(); }
    }));

    it('admits every submitted Profile before Event locking and preserves omitted versus explicit empty accepted pairs', withIntegrationDatabaseFixture(async () => {
        const [owner, creator, subject] = profiles;
        const eventId = await createIntegrationEvent(owner.id, 'Creation parent');
        const event: PermissionResourceReference = {resourceType: 'event', resourceId: eventId};
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(creator));
        const body = packingInput();
        body.eventId = eventId;
        body.permissions.policies = [{target: {kind: 'personal', profileId: subject.id}, cells: [read]}];
        body.permissions.groups = [{name: 'Initial subject', members: [subject.id], cells: []}];
        await grant(event, creator, [{capability: 'connections.manage', responsibility: 'use', value: 'allow'}]);
        await expect(createPreparedPacking(body, undefined, admission, () => undefined)).rejects.toMatchObject({status: 403});
        await grant(event, creator, [{capability: 'connections.read', responsibility: 'use', value: 'allow'}]);
        const queries: string[] = [];
        const observer = observeQuery(query => { queries.push(query); return false; });
        let created;
        try { created = await createPreparedPacking(body, undefined, admission, () => undefined); }
        finally { observer.stop(); }
        const sessionLock = queries.findIndex(query => query.includes('FROM `session`') && query.includes('FOR UPDATE'));
        const profileLocks = queries.map((query, index) => query.includes('FROM `profiles`') && isSharedLockQuery(query) ? index : -1).filter(index => index >= 0);
        const eventLock = queries.findIndex(query => query.includes('FROM `events`') && query.includes('FOR UPDATE'));
        const birth = queries.findIndex(query => query.startsWith('INSERT INTO `packing_lists`'));
        expect(sessionLock).toBeGreaterThanOrEqual(0);
        expect(profileLocks.length).toBeGreaterThan(0);
        expect(profileLocks.every(index => index > sessionLock && index < eventLock)).toBe(true);
        expect(birth).toBeGreaterThan(eventLock);
        expect(queries.slice(0, birth).some(query => query.includes('FROM `packing_lists`'))).toBe(false);
        const accepted = await AppDataSource.getRepository(PermissionAcceptance).findBy({resourceType: 'packing', resourceId: created.id});
        expect(accepted.map(pair => `${pair.capability}:${pair.responsibility}`).sort()).toEqual(
            createPermissionInheritanceDefaults('packing').optionalPairs.map(pair => `${pair.capability}:${pair.responsibility}`).sort());
        const empty = await createPreparedDrivers({title: 'Explicit empty inheritance', description: null, eventId,
            permissions: {policies: [], groups: [], optionalPairs: []}}, undefined, admission, () => undefined);
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy({resourceType: 'drivers', resourceId: empty.id})).toBe(0);
    }));

    it.each(['personal', 'audience', 'group', 'acceptance', 'link', 'legacy-personal', 'legacy-audience'])
        ('refuses postbirth retained %s state without changing it or leaving new root/children', withIntegrationDatabaseFixture(async family => {
            const [owner, , oldSubject] = profiles;
            const resource: PermissionResourceReference = {resourceType: 'packing', resourceId: randomUUID()};
            await retainFamily(family, resource, oldSubject);
            const before = await retainedState(resource);
            const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
            const forced = vi.spyOn(generation, 'generateUniqueId').mockReturnValueOnce(resource.resourceId);
            const operation = createPreparedPacking(packingInput(), undefined, admission, () => undefined);
            forced.mockRestore();
            await expect(operation).rejects.toMatchObject({status: 409});
            expect(await getRootRepository(AppDataSource.manager, 'packing').existsBy({id: resource.resourceId})).toBe(false);
            expect(await AppDataSource.getRepository(PackingItem).countBy({entity: {id: resource.resourceId}})).toBe(0);
            expect(await retainedState(resource)).toEqual(before);
        }));

    it('leaves native PK collisions and unrelated typed/item evidence with their existing owners', withIntegrationDatabaseFixture(async () => {
        const [owner] = profiles;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const id = randomUUID();
        await getRootRepository(AppDataSource.manager, 'packing').insert({id, owner: {id: owner.id}, title: 'Existing native root'});
        let forced = vi.spyOn(generation, 'generateUniqueId').mockReturnValueOnce(id);
        let operation = createPreparedPacking(packingInput(), undefined, admission, () => undefined);
        forced.mockRestore();
        await expect(operation).rejects.toMatchObject({driverError: {code: 'ER_DUP_ENTRY'}});
        expect(await getRootRepository(AppDataSource.manager, 'packing').findOneByOrFail({id})).toMatchObject({title: 'Existing native root'});
        const another = randomUUID();
        await AppDataSource.getRepository(PermissionGroup).insert({id: randomUUID(), resourceType: 'survey', resourceId: another,
            name: 'Other exact type', policyData: inlinePolicyData('survey')});
        await AppDataSource.getRepository(EntityPermissions).insert({entityType: 'packingItem', entityId: another, audience: 'public', perms: 0});
        forced = vi.spyOn(generation, 'generateUniqueId').mockReturnValueOnce(another);
        operation = createPreparedPacking(packingInput(), undefined, admission, () => undefined);
        forced.mockRestore();
        expect((await operation).id).toBe(another);
        expect(await AppDataSource.getRepository(PermissionGroup).countBy({resourceType: 'survey', resourceId: another})).toBe(1);
        expect(await AppDataSource.getRepository(EntityPermissions).countBy({entityType: 'packingItem', entityId: another})).toBe(1);
    }));

    it('copies only readable finite source content and always supplies fresh destination defaults', withIntegrationDatabaseFixture(async () => {
        const [owner, reader] = profiles;
        const ownerRequest = await persistIntegrationPermissionSession(owner);
        const source = await createPreparedPacking(packingInput('Source packing'), undefined, captureApiSessionAdmission(ownerRequest), () => undefined);
        const resource: PermissionResourceReference = {resourceType: 'packing', resourceId: source.id};
        await grant(resource, reader, [read, duplicate, {capability: 'description.read', responsibility: 'use', value: 'deny'}]);
        const actor = {profile: reader, auth: {user: reader.user!}};
        const copied = await readPreparedDuplicate('packing', source.id, actor);
        expect(copied).not.toHaveProperty('description');
        expect(copied.eventId).toBeNull();
        expect(copied.items).toEqual(packingInput().items);
        expect(copied.formContext).toEqual(readPreparedCreationContext('packing', actor));
        expect(copied).not.toHaveProperty('defaultPermissions');
        expect(copied).not.toHaveProperty('groups');
        expect(copied).not.toHaveProperty('personal');
        expect(copied).not.toHaveProperty('links');

        // Source authority does not travel with edited content into actual account-only
        // creation; the destination receives the ordinary starter from the same owner.
        const readerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(reader));
        const destination = await createPreparedPacking({...packingInput(), title: copied.title, items: copied.items.map(item =>
            ({...item, maxAssignees: item.maxAssignees ?? 1})), permissions: {policies: [], groups: []}}, undefined,
        readerAdmission, () => undefined);
        const destinationAccess = await readPreparedEntityAccess({resourceType: 'packing', resourceId: destination.id}, readerAdmission);
        expect(destinationAccess.policies.filter(policy => policy.baseline.target.kind !== 'audience')).toEqual([]);
        await grant(resource, reader, [{...duplicate, value: 'deny'}]);
        await expect(readPreparedDuplicate('packing', source.id, actor)).rejects.toMatchObject({status: 403});
        await grant(resource, reader, [duplicate, {capability: 'description.read', responsibility: 'use', value: 'allow'}]);
        expect((await readPreparedDuplicate('packing', source.id, actor)).description).toBe('Created description');
        await grant(resource, reader, [{...read, value: 'deny'}]);
        await expect(readPreparedDuplicate('packing', source.id, actor)).rejects.toMatchObject({status: 403});
    }));

    it('keeps Activity copied dates/slot values and Drivers empty-offer behavior on their actual source snapshots', withIntegrationDatabaseFixture(async () => {
        const [owner] = profiles;
        const actor = {profile: owner, auth: {user: owner.user!}};
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        const body = activityInput();
        const activity = await createPreparedActivity(body, undefined, admission, () => undefined);
        const slots = await AppDataSource.getRepository(ActivitySlot).findBy({entity: {id: activity.id}});
        const copied = await readPreparedDuplicate('activity', activity.id, actor);
        expect(copied).toMatchObject({title: body.title, description: body.description, startDate: body.startDate, endDate: body.endDate, eventId: null});
        expect(copied.slots).toMatchObject([{title: 'Setup', day: '2027-06-01', position: 0, maxAssignees: 2}]);
        expect(copied.slots[0].id).not.toBe(slots[0].id);
        expect(copied.slots[0].id).not.toBe(body.slots[0].id);
        expect(copied.formContext).toEqual(readPreparedCreationContext('activity', actor));
        expect(copied).not.toHaveProperty('assignments');
        expect(copied).not.toHaveProperty('roles');
        const ride = await createPreparedDrivers({title: 'Copied rides', description: null, eventId: null,
            permissions: {policies: [], groups: []}}, undefined, admission, () => undefined);
        const rides = await readPreparedDuplicate('drivers', ride.id, actor);
        expect(rides).toMatchObject({title: 'Copied rides', description: null, eventId: null});
        expect(rides).not.toHaveProperty('items');
        expect(rides).not.toHaveProperty('participants');
        expect(rides.formContext).toEqual(readPreparedCreationContext('drivers', actor));
    }));

    it('refuses a creator callback that returns another resource before binding normalized policies', withIntegrationDatabaseFixture(async () => {
        const [owner] = profiles;
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
        let inserted = '';
        await expect(createPermissionResource({resourceType: 'drivers', eventId: null, admission, settings: {policies: [], groups: []},
            insert: async (manager, id, ownerId) => {
                inserted = id;
                await getRootRepository(manager, 'drivers').insert({id, title: 'Wrong return candidate', owner: {id: ownerId}});
                return randomUUID();
            }, prepare: () => undefined})).rejects.toThrow('Creation returned another root');
        expect(await getRootRepository(AppDataSource.manager, 'drivers').existsBy({id: inserted})).toBe(false);
    }));
});
