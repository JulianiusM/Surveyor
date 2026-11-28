/**
 * Exercises prepared generic permission-link management against real policies and persisted fixed offers.
 * Survey is the outside-initial-host storage witness. Current delegation controls creation, filtered
 * listing, independent secret Copy and metadata edits; creator identity supplies no permanent bypass.
 * Field comparisons retain expiry-only/budget independence and one-way revocation. These cases do not
 * activate routes. Tracked fixtures drain before schema teardown.
 */

import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, describe, expect, it} from 'vitest';
import type {PermissionCell, PermissionResourceReference} from '../../src/types/server/PermissionTypes';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';

import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PermissionLinkPair} from '../../src/backend/modules/database/entities/permissions/PermissionLinkPair';
import {PermissionLink} from '../../src/backend/modules/database/entities/permissions/PermissionLink';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {createProfile} from '../../src/backend/modules/database/services/UserService';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {rotateFrontendSessionContext} from '../../src/backend/modules/lib/identity/frontendSession';
import {persistSession} from '../../src/backend/modules/lib/identity/session';
import {deactivateProfile} from '../../src/backend/modules/identity/profiles/lifecycle';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {requirePermissionLinkGuestEntry} from '../../src/backend/modules/permissions/management/linkClaim';
import {
    copyManagedPermissionLink, createManagedPermissionLink, discontinueManagedPermissionLink,
    editManagedPermissionLink, listManagedPermissionLinks,
} from '../../src/backend/modules/permissions/management/links';
import {createPreparedPermissionLink, readPreparedPermissionLinks, copyPreparedPermissionLink,
    editPreparedPermissionLink, discontinuePreparedPermissionLink, confirmPreparedPermissionLinkClaim,
    previewPreparedPermissionLinkClaim} from '../../src/backend/controller/entity/permissionLinks';
import {persistIntegrationPermissionSession, persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

const read = {capability: 'resource.read', responsibility: 'use'} as const;
const description = {capability: 'description.read', responsibility: 'use'} as const;
let profiles: readonly Profile[];

/** Construct only the actual persisted account/Profile actor required by current source-control admission. */
function actor(profile: Profile) {
    return {profile, auth: {user: profile.user!}};
}

/** Create an independent real Survey resource; actors are immutable while all permission state is per case. */
async function fixture() {
    const [owner, manager] = profiles;
    const id = randomUUID();
    await getRootRepository(AppDataSource.manager, 'survey').insert({id, owner: {id: owner.id}, title: 'Fixed permission offers'});
    const resource: PermissionResourceReference = {resourceType: 'survey', resourceId: id};
    return {owner, manager, resource};
}

/** Seed or revoke explicit fixture decisions through the coordinated actual canonical/compiled writer. */
async function grant(resource: PermissionResourceReference, profile: Profile, changes: readonly PermissionCell[]) {
    return withLockedPermissionWrite(resource, [profile.id], async manager => {
        await writePermissionDecisions(manager, resource, {kind: 'personal', profileId: profile.id}, changes);
    });
}

describe('prepared generic permission-link management', () => {
    beforeAll(async () => {

        // Vitest receives a native zero-argument hook; the inner callback still owns tracked schema/actor preparation.
        await withIntegrationDatabaseFixture(async () => {
            await initializeIntegrationDatabase();
            profiles = [await persistIntegrationProfile(), await persistIntegrationProfile()];
        })();
    }, 300_000);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(async () => {
        await drainIntegrationDatabaseFixtures();
        await closeIntegrationDatabase();
    });

    /** Prove visitor admission checks real fixed-offer validity without a Profile, policy or use write. */
    it('checks current Guest entry without applying or consuming the fixed offer', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await fixture();
        const session = actor(owner);
        const created = await createManagedPermissionLink({resource, session, pairs: [read]});
        const token = await copyManagedPermissionLink({resource, session, linkId: created.id});
        const links = AppDataSource.getRepository(PermissionLink);
        const before = await links.findOneByOrFail({id: created.id});

        // Repeated identity entry is only a read. A later claim must use the receiving Profile's separate path.
        await requirePermissionLinkGuestEntry(token);
        await requirePermissionLinkGuestEntry(token);
        expect(await links.findOneByOrFail({id: created.id})).toEqual(before);
        expect(await AppDataSource.getRepository(PermissionPersonalPolicy).countBy(resource)).toBe(0);

        await discontinueManagedPermissionLink({resource, session, linkId: created.id, editToken: created.editToken});
        await expect(requirePermissionLinkGuestEntry(token)).rejects.toMatchObject({status: 404});
        await expect(requirePermissionLinkGuestEntry('0'.repeat(64))).rejects.toMatchObject({status: 404});
    }));

    it('adapts closed management contracts to the same guarded writers and prepares results before commit', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await fixture();
        const session = actor(owner);
        const request = await persistIntegrationPermissionSession(owner);
        const admission = captureApiSessionAdmission(request);
        const created = await createPreparedPermissionLink(resource, admission, {pairs: [read]});
        expect(created).toMatchObject({remainingUses: 1, expiresAt: null, revoked: false, pairs: [read]});
        expect(await readPreparedPermissionLinks(resource, admission)).toMatchObject({links: [created], manageableCount: 1, insufficientAccessCount: 0});
        expect(await copyPreparedPermissionLink(resource, admission, created.id)).toMatch(/^[0-9a-f]{64}$/);

        // An expiry-only wire patch preserves the actual current use budget and fixed selection.
        const edited = await editPreparedPermissionLink(resource, admission, created.id,
            {editToken: created.editToken, expiresAt: '2030-06-07T12:34:56.123+02:00'});
        expect(edited).toMatchObject({remainingUses: 1, pairs: [read]});
        const actual = await AppDataSource.getRepository(PermissionLink).findOneByOrFail({id: created.id});
        expect(edited.expiresAt).toBe(actual.expiresAt?.toISOString());
        expect(() => editPreparedPermissionLink(resource, admission, created.id,
            {...edited, editToken: edited.editToken})).toThrow(TypeError);
        const failure = new Error('Preparation failed');
        await expect(discontinuePreparedPermissionLink(resource, admission, created.id,
            {editToken: edited.editToken}, () => { throw failure; })).rejects.toBe(failure);
        expect((await readPreparedPermissionLinks(resource, admission)).links).toEqual([edited]);
        const ended = await discontinuePreparedPermissionLink(resource, admission, created.id, {editToken: edited.editToken});
        expect(ended.revoked).toBe(true);
        expect(await copyPreparedPermissionLink(resource, admission, created.id)).toMatch(/^[0-9a-f]{64}$/);
        expect((await readPreparedPermissionLinks(resource, admission)).links).toEqual([ended]);

        // The actual unsigned INT boundary is shared by wire and direct feature admission, without widening storage.
        const maximum = await createPreparedPermissionLink(resource, admission, {pairs: [read], remainingUses: 4_294_967_295});
        expect((await AppDataSource.getRepository(PermissionLink).findOneByOrFail({id: maximum.id})).remainingUses).toBe(4_294_967_295);
        expect(() => createPreparedPermissionLink(resource, admission, {pairs: [read], remainingUses: 4_294_967_296})).toThrow(TypeError);
        expect(() => createManagedPermissionLink({resource, session, pairs: [read], remainingUses: 4_294_967_296})).toThrow(TypeError);
        expect(() => editManagedPermissionLink({resource, session, linkId: maximum.id,
            editToken: maximum.editToken, remainingUses: 4_294_967_296})).toThrow(TypeError);
        expect((await readPreparedPermissionLinks(resource, admission)).manageableCount).toBe(2);
        expect((await AppDataSource.getRepository(PermissionLink).findOneByOrFail({id: maximum.id})).remainingUses).toBe(4_294_967_295);

        // The account still owns the original Profile and resource after selecting a sibling. Its old admission cannot write or deliver a secret.
        request.session.profile = await createProfile(owner.user!.id, 'Link management sibling');
        rotateFrontendSessionContext(request.session);
        await persistSession(request.session);
        await expect(copyPreparedPermissionLink(resource, admission, maximum.id)).rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
        await expect(editPreparedPermissionLink(resource, admission, maximum.id, {editToken: maximum.editToken, remainingUses: 1}))
            .rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
        expect((await AppDataSource.getRepository(PermissionLink).findOneByOrFail({id: maximum.id})).remainingUses).toBe(4_294_967_295);
    }));

    it('creates fixed one-use offers and qualifies every selected grant independently of creator status', withIntegrationDatabaseFixture(async () => {
        const {owner, manager, resource} = await fixture();
        await grant(resource, manager, [{...read, value: 'allow'}, {...read, responsibility: 'share', value: 'allow'}]);
        const input = {resource, session: actor(manager)};
        const created = await createManagedPermissionLink({...input, pairs: [read]});
        expect(created).toMatchObject({pairs: [read], remainingUses: 1, expiresAt: null, revoked: false});
        expect(created).not.toHaveProperty('token');
        expect(created).not.toHaveProperty('issuerProfileId');
        expect(await copyManagedPermissionLink({...input, linkId: created.id})).toMatch(/^[0-9a-f]{64}$/);

        // The issuer cannot expand its own offer into a grant it currently lacks.
        await expect(createManagedPermissionLink({...input, pairs: [read, description]})).rejects.toMatchObject({status: 403});
        await grant(resource, manager, [{...read, responsibility: 'share', value: 'deny'}]);
        await expect(copyManagedPermissionLink({...input, linkId: created.id})).rejects.toMatchObject({status: 404});
        expect(await copyManagedPermissionLink({resource, session: actor(owner), linkId: created.id})).toMatch(/^[0-9a-f]{64}$/);
    }));

    it('filters full-selection authority before pages and discloses only the separate hidden aggregate', withIntegrationDatabaseFixture(async () => {
        const {owner, manager, resource} = await fixture();
        const ownerInput = {resource, session: actor(owner)};
        const broad = await createManagedPermissionLink({...ownerInput, pairs: [read, description]});
        const narrow = await createManagedPermissionLink({...ownerInput, pairs: [read]});
        await grant(resource, manager, [{...read, value: 'allow'}, {...read, responsibility: 'share', value: 'allow'}]);
        const page = await listManagedPermissionLinks({resource, session: actor(manager), limit: 1});
        expect(page).toMatchObject({manageableCount: 1, insufficientAccessCount: 1, links: [{id: narrow.id}]});
        expect(JSON.stringify(page)).not.toContain(broad.id);
        expect(await listManagedPermissionLinks({resource, session: actor(manager), offset: 1, limit: 1}))
            .toMatchObject({manageableCount: 1, insufficientAccessCount: 1, links: []});
        await expect(copyManagedPermissionLink({resource, session: actor(manager), linkId: broad.id})).rejects.toMatchObject({status: 404});
    }));

    /** Exercise the prepared claim through stored Session, real issuer detachment and atomic personal/budget writes. */
    it('claims after issuer grant loss and detachment while protecting Deny and rolling back failed preparation', withIntegrationDatabaseFixture(async () => {
        const {resource} = await fixture();
        const issuer = await persistIntegrationProfile();
        const receiver = await persistIntegrationProfile();
        const other = await persistIntegrationProfile();
        const sibling = await createProfile(issuer.user!.id, 'Retained issuer account Profile');
        const existingAllow = {capability: 'resource.title.edit', responsibility: 'use'} as const;
        const initialGrants = [read, description, existingAllow].flatMap(pair => [{...pair, value: 'allow' as const},
            {...pair, responsibility: 'share' as const, value: 'allow' as const}]);
        await grant(resource, issuer, initialGrants);
        await grant(resource, receiver, [{...description, value: 'deny'}, {...existingAllow, value: 'allow'}]);
        const created = await createManagedPermissionLink({resource, session: actor(issuer), pairs: [read, description, existingAllow], remainingUses: 2});
        const token = await copyManagedPermissionLink({resource, session: actor(issuer), linkId: created.id});
        await grant(resource, issuer, [{...read, value: 'inherit'}, {...read, responsibility: 'share', value: 'deny'}]);

        // Real deactivation keeps the Profile and fixed offer; its sibling keeps the account out of cleanup/mail.
        expect(await deactivateProfile({name: issuer.name}, actor(issuer) as Parameters<typeof deactivateProfile>[1])).toBe('none');
        expect(await AppDataSource.getRepository(Profile).findOne({where: {id: issuer.id}, relations: {user: true, guest: true}}))
            .toMatchObject({id: issuer.id, user: null, guest: null});
        expect(await AppDataSource.getRepository(Profile).findOneBy({id: sibling.id, user: {id: issuer.user!.id}})).not.toBeNull();

        // The receiver has not been granted ordinary Read. Preview names only the controlled Profile and fixed settings.
        const request = await persistIntegrationPermissionSession(receiver);
        const admission = captureApiSessionAdmission(request);
        const otherAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(other));
        const preview = await previewPreparedPermissionLinkClaim(token, admission);
        expect(preview.receivingProfile.id).toBe(receiver.id);
        expect(preview.selectedSettings).toEqual(expect.arrayContaining([
            {...read, value: 'inherit'}, {...description, value: 'deny'}, {...existingAllow, value: 'allow'},
        ]));
        expect(JSON.stringify(preview)).not.toContain(issuer.id);
        expect(JSON.stringify(preview)).not.toContain('Fixed permission offers');
        const confirmation = {reviewToken: preview.reviewToken};
        await expect(confirmPreparedPermissionLinkClaim(token, otherAdmission, confirmation)).rejects.toMatchObject({status: 412});

        // The actual receipt preparation runs before commit. Failure preserves both policy and budget.
        const links = AppDataSource.getRepository(PermissionLink);
        const failure = new Error('Claim preparation failed');
        await expect(confirmPreparedPermissionLinkClaim(token, admission, confirmation, undefined, () => { throw failure; })).rejects.toBe(failure);
        expect(await links.findOneByOrFail({id: created.id})).toMatchObject({remainingUses: 2, issuerProfileId: issuer.id});
        expect(await previewPreparedPermissionLinkClaim(token, admission)).toEqual(preview);

        // A stored rotation rejects stale evidence, then rejects its old confirmation even for the same receiving Profile.
        rotateFrontendSessionContext(request.session);
        await persistSession(request.session);
        await expect(confirmPreparedPermissionLinkClaim(token, admission, confirmation))
            .rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED', status: 409});
        const currentAdmission = captureApiSessionAdmission(request);
        expect(currentAdmission.sessionId).toBe(admission.sessionId);
        expect(currentAdmission.identity.profile!.id).toBe(admission.identity.profile!.id);
        await expect(confirmPreparedPermissionLinkClaim(token, currentAdmission, confirmation))
            .rejects.toMatchObject({code: 'PRECONDITION_FAILED', status: 412});
        expect(await links.findOneByOrFail({id: created.id})).toMatchObject({remainingUses: 2, issuerProfileId: issuer.id});
        const refreshed = await previewPreparedPermissionLinkClaim(token, currentAdmission);
        expect(refreshed.receivingProfile).toEqual(preview.receivingProfile);
        expect(refreshed.selectedSettings).toEqual(preview.selectedSettings);
        expect(refreshed.reviewToken).not.toBe(preview.reviewToken);

        expect(await confirmPreparedPermissionLinkClaim(token, currentAdmission, {reviewToken: refreshed.reviewToken}))
            .toEqual({applied: [read], protectedDenials: [description]});
        const accepted = await previewPreparedPermissionLinkClaim(token, currentAdmission);
        expect(accepted.selectedSettings).toEqual(expect.arrayContaining([
            {...read, value: 'allow'}, {...description, value: 'deny'}, {...existingAllow, value: 'allow'},
        ]));
        expect(await confirmPreparedPermissionLinkClaim(token, currentAdmission, {reviewToken: accepted.reviewToken}))
            .toEqual({applied: [], protectedDenials: [description]});
        expect(await links.findOneByOrFail({id: created.id})).toMatchObject({remainingUses: 1, issuerProfileId: issuer.id});
    }));

    /** Old material can return exactly, but only a new confirmation may restore the earlier personal grant. */
    it('consumes successful claim confirmations even when the same personal settings return', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await fixture();
        const receiver = await persistIntegrationProfile();
        const request = await persistIntegrationPermissionSession(receiver);
        const admission = captureApiSessionAdmission(request);
        const actorInput = {resource, session: actor(owner)};
        const link = await createManagedPermissionLink({...actorInput, pairs: [read], remainingUses: null});
        const token = await copyManagedPermissionLink({...actorInput, linkId: link.id});
        const initial = await previewPreparedPermissionLinkClaim(token, admission);
        const submitted = {reviewToken: initial.reviewToken};

        // Precommit response rejection leaves the original confirmation, personal policy and offer intact.
        const failure = new Error('Prepared claim rejected');
        await expect(confirmPreparedPermissionLinkClaim(token, admission, submitted, undefined, () => { throw failure; })).rejects.toBe(failure);
        expect(await previewPreparedPermissionLinkClaim(token, admission)).toEqual(initial);
        expect(await confirmPreparedPermissionLinkClaim(token, admission, submitted)).toEqual({applied: [read], protectedDenials: []});

        // An ordinary persisted Session save cannot restore the private value used by the old confirmation.
        await persistSession(request.session);
        await grant(resource, receiver, [{...read, value: 'inherit'}]);
        const restored = await previewPreparedPermissionLinkClaim(token, admission);
        expect(restored.selectedSettings).toEqual(initial.selectedSettings);
        expect(restored.consequences).toEqual(initial.consequences);
        expect(restored.reviewToken).not.toBe(initial.reviewToken);
        await expect(confirmPreparedPermissionLinkClaim(token, admission, submitted)).rejects.toMatchObject({code: 'PRECONDITION_FAILED'});
        await confirmPreparedPermissionLinkClaim(token, admission, {reviewToken: restored.reviewToken});

        // A confirmed no-op accepts no setting and spends no use, but it still retires its own confirmation.
        const noChange = {reviewToken: (await previewPreparedPermissionLinkClaim(token, admission)).reviewToken};
        expect(await confirmPreparedPermissionLinkClaim(token, admission, noChange)).toEqual({applied: [], protectedDenials: []});
        await expect(confirmPreparedPermissionLinkClaim(token, admission, noChange)).rejects.toMatchObject({code: 'PRECONDITION_FAILED'});
        expect(await AppDataSource.getRepository(PermissionLink).findOneByOrFail({id: link.id})).toMatchObject({remainingUses: null});
    }));

    /** Two valid previews compete for a single use; the loser must keep its original personal state. */
    it('commits only one receiver when two confirmations compete for the last use', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await fixture();
        const link = await createManagedPermissionLink({resource, session: actor(owner), pairs: [read]});
        const token = await copyManagedPermissionLink({resource, session: actor(owner), linkId: link.id});
        const receivers = [await persistIntegrationProfile(), await persistIntegrationProfile()];
        const admissions = await Promise.all(receivers.map(async profile => captureApiSessionAdmission(await persistIntegrationPermissionSession(profile))));
        const previews = await Promise.all(admissions.map(admission => previewPreparedPermissionLinkClaim(token, admission)));

        // Both receivers reach commit with independently valid review material. The held root serializes the offer.
        const outcomes = await Promise.allSettled(admissions.map((admission, index) =>
            confirmPreparedPermissionLinkClaim(token, admission, {reviewToken: previews[index]!.reviewToken})));
        expect(outcomes.filter(outcome => outcome.status === 'fulfilled')).toEqual([{status: 'fulfilled', value: {applied: [read], protectedDenials: []}}]);
        expect(outcomes.filter(outcome => outcome.status === 'rejected')).toEqual([{status: 'rejected', reason: expect.objectContaining({status: 404})}]);
        expect(await AppDataSource.getRepository(PermissionLink).findOneByOrFail({id: link.id})).toMatchObject({remainingUses: 0});
        const policies = await AppDataSource.getRepository(PermissionPersonalPolicy).findBy({resourceType: resource.resourceType, resourceId: resource.resourceId});
        expect(policies.map(policy => policy.profileId)).toEqual([receivers[outcomes.findIndex(outcome => outcome.status === 'fulfilled')]!.id]);
        for (const admission of admissions) await expect(previewPreparedPermissionLinkClaim(token, admission)).rejects.toMatchObject({status: 404});
    }));

    it('preserves current budgets on expiry-only edits and rejects stale submitted budgets', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await fixture();
        const input = {resource, session: actor(owner)};
        const first = await createManagedPermissionLink({...input, pairs: [read, description]});
        const selected = {...input, linkId: first.id};
        const finite = await editManagedPermissionLink({...selected, editToken: first.editToken, remainingUses: 7});
        const expiresAt = new Date('2099-01-01T00:00:00.000Z');

        // The old expiry baseline remains valid because a budget edit did not change the submitted field.
        const expiry = await editManagedPermissionLink({...selected, editToken: first.editToken, expiresAt});
        expect(expiry).toMatchObject({remainingUses: 7, expiresAt: expiresAt.toISOString()});
        await expect(editManagedPermissionLink({...selected, editToken: first.editToken, remainingUses: 2})).rejects.toMatchObject({status: 412});
        const unlimited = await editManagedPermissionLink({...selected, editToken: finite.editToken, remainingUses: null});
        expect(unlimited).toMatchObject({remainingUses: null, expiresAt: expiresAt.toISOString()});
        const reset = await editManagedPermissionLink({...selected, editToken: unlimited.editToken, remainingUses: 3});
        expect(reset.remainingUses).toBe(3);
    }));

    it('keeps discontinuation one-way and separates Copy authority from offer validity', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await fixture();
        const input = {resource, session: actor(owner)};
        const first = await createManagedPermissionLink({...input, pairs: [read]});
        const selected = {...input, linkId: first.id};
        const token = await copyManagedPermissionLink(selected);
        const revoked = await discontinueManagedPermissionLink({...selected, editToken: first.editToken});
        expect(revoked.revoked).toBe(true);
        const edited = await editManagedPermissionLink({...selected, editToken: revoked.editToken, remainingUses: 9, expiresAt: null});
        expect(edited).toMatchObject({revoked: true, remainingUses: 9});
        expect(await copyManagedPermissionLink(selected)).toBe(token);
        await expect(discontinueManagedPermissionLink({...selected, editToken: first.editToken})).rejects.toMatchObject({status: 412});
    }));

    /** Transport preparation belongs inside each actual mutation, while rollback preserves fixed definitions and current metadata. */
    it('rolls back creation metadata and discontinuation when synchronous result preparation fails', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await fixture();
        const input = {resource, session: actor(owner)};

        /** Refuse the prepared result before its surrounding write transaction commits. */
        function refusePreparation(): never { throw new Error('Link result preparation rejected'); }

        const retainedPairs = await AppDataSource.getRepository(PermissionLinkPair).count();
        await expect(createManagedPermissionLink({...input, pairs: [read, description], prepare: refusePreparation}))
            .rejects.toThrow('Link result preparation rejected');
        expect(await listManagedPermissionLinks(input)).toMatchObject({links: [], manageableCount: 0, insufficientAccessCount: 0});
        expect(await AppDataSource.getRepository(PermissionLinkPair).count()).toBe(retainedPairs);
        const link = await createManagedPermissionLink({...input, pairs: [read]});
        const selected = {...input, linkId: link.id, editToken: link.editToken, prepare: refusePreparation};
        await expect(editManagedPermissionLink({...selected, remainingUses: 8, expiresAt: new Date('2099-01-01T00:00:00Z')}))
            .rejects.toThrow('Link result preparation rejected');
        expect((await listManagedPermissionLinks(input)).links).toEqual([link]);
        await expect(discontinueManagedPermissionLink(selected)).rejects.toThrow('Link result preparation rejected');
        expect((await listManagedPermissionLinks(input)).links).toEqual([link]);
        expect(await copyManagedPermissionLink({...input, linkId: link.id})).toMatch(/^[0-9a-f]{64}$/);
    }));

    /** A corrupt fixed pair cannot disappear behind owner protection or partial-manager filtering. */
    it('refuses malformed selected-source evidence without changing the fixed offer', withIntegrationDatabaseFixture(async () => {
        const {owner, resource} = await fixture();
        const input = {resource, session: actor(owner)};
        const created = await createManagedPermissionLink({...input, pairs: [read]});
        const repository = AppDataSource.getRepository(PermissionLinkPair);
        await repository.insert({linkId: created.id, capability: 'unknown.permission', responsibility: 'use'});
        try {
            await expect(listManagedPermissionLinks(input)).rejects.toMatchObject({status: 503});
            await expect(copyManagedPermissionLink({...input, linkId: created.id})).rejects.toMatchObject({status: 503});
            expect(await repository.countBy({linkId: created.id})).toBe(2);
        } finally {

            // Retire only this case's inserted corruption; original fixed selection and offer are preserved.
            await repository.delete({linkId: created.id, capability: 'unknown.permission', responsibility: 'use'});
        }
        expect((await listManagedPermissionLinks(input)).links.map(link => link.id)).toEqual([created.id]);
    }));
});
