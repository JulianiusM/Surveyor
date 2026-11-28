
/**
 * Exercises real controller/feature transactions, configured Session storage and identity rows. Generated reply
 * preparation stays live; selected SMTP delivery and OIDC discovery boundaries are controlled. These direct callers
 * cover persistence and completion authority, not browser routing or a live provider handshake.
 */
import {generateUniqueId} from '../../src/backend/modules/lib/identity/generation';
import type {
    IdentityResultContract,
    MutationResultContract,
    ProfileWorkflowCompletionContract,
    RegistrationResultContract,
} from '../../src/types/shared/ApiSchemas';
import type {TestAuthenticationWorkflowsMethod, AuthenticationWorkflowsCode, AuthenticationWorkflowsDeactivationValueError, AuthenticationWorkflowsCreationValueError, AuthenticationWorkflowsOrdinaryIdentityKind as OrdinaryIdentityKind} from '../../src/types/tests/TestIdentityTypes';
import type {TestVoidCallback} from '../../src/types/tests/TestTypes';
import type {Request, Response} from 'express';
import type {SessionData} from 'express-session';
import type {QueryRunner} from 'typeorm';
import type {Transporter} from 'nodemailer';
import type {PreparedApiJsonResponse} from '../../src/types/shared/ApiTypes';
import type {AccountRegistrationTransactionOptions, GuestRegistrationTransactionOptions, IdentityCompletionOptions} from '../../src/types/server/IdentityTypes';

import {
    findOrCreateUserFromOidc
} from '../../src/backend/modules/identity/authentication/oidcProvisioning';
import {
    migrateProfile,
    deactivateProfile
} from '../../src/backend/modules/identity/profiles/lifecycle';
import {
    getDefaultProfile
} from '../../src/backend/modules/identity/profiles/selection';
import {randomUUID} from 'node:crypto';
import nodemailer from 'nodemailer';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import * as userController from '../../src/backend/controller/identity/authentication';
import * as profileController from '../../src/backend/controller/identity/profiles';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {User} from '../../src/backend/modules/database/entities/user/User';
import {getMigrationColumnStorage} from '../../src/backend/modules/database/utils/migrations/columns';
import {Guest} from '../../src/backend/modules/database/entities/user/Guest';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {Session} from '../../src/backend/modules/database/entities/session/Session';
import * as userService from '../../src/backend/modules/database/services/UserService';
import {createSessionStore} from '../../src/backend/modules/database/services/identity/sessionStore';
import email from '../../src/backend/modules/email';
import * as emailOwner from '../../src/backend/modules/email';
import {persistSession, readStoredSession} from '../../src/backend/modules/lib/identity/session';
import {rotateFrontendSessionContext} from '../../src/backend/modules/lib/identity/frontendSession';
import {
    captureApiActor, prepareAccountRegistrationReplies, prepareGuestIdentityReplies, prepareIdentityReply,
    sessionView,
} from '../../src/backend/modules/api/session';
import {prepareValidatedJson, sendPreparedJson} from '../../src/backend/modules/api/transport';
import {ApiProblem} from '../../src/backend/modules/api/errors';
import {
    createPackingListWithItem, persistIntegrationProfile, registerLocalAccount,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

import * as oidc from '../../src/backend/modules/identity/authentication/oidcProtocol';
import * as openid from 'openid-client';
import settings from '../../src/backend/modules/settings';

// openid-client is external ESM with immutable namespace exports. Wrap only its
// actual discovery boundary so tests can control provider failure without HTTP.
vi.mock('openid-client', async importOriginal => {
    const original = await importOriginal<typeof import('openid-client')>();
    return {...original, discovery: vi.fn(original.discovery)};
});

/** Initialize through the guarded fixture owner before any identity or Session work. */
beforeAll(async () => {
    await withIntegrationDatabaseFixture(initializeIntegrationDatabase)();
});
beforeEach(drainIntegrationDatabaseFixtures);
afterEach(drainIntegrationDatabaseFixtures);

/** Drain tracked fixture work before releasing this file’s database owner. */
afterAll(async () => {
    await drainIntegrationDatabaseFixtures();
    await closeIntegrationDatabase();
});

/** Check the configured store’s callback against durable soft-deletion evidence. */
describe('configured Session destruction persistence', () => {

    /**
     * Destroy a real stored Session and inspect retained JSON/expiry through the explicit soft-deleted-row read.
     */
    it('acknowledges committed soft deletion while retaining the stored row evidence', withIntegrationDatabaseFixture(async () => {
        const req = await atomicGuestRequest();
        const repository = AppDataSource.getRepository(Session);
        const before = await repository.findOneByOrFail({id: req.sessionID});
        await new Promise<void>(function destroyStoredSession(resolve, reject) {
            req.sessionStore.destroy(req.sessionID, function destroyed(error) {
                if (error) reject(error); else resolve();
            });
        });
        expect(await readStoredSession(req.sessionStore, req.sessionID)).toBeUndefined();
        expect(await repository.findOneBy({id: req.sessionID})).toBeNull();
        const retained = await repository.findOneOrFail({where: {id: req.sessionID}, withDeleted: true});
        expect(retained.destroyedAt).toBeInstanceOf(Date);
        expect(retained.json).toBe(before.json);
        expect(retained.expiredAt).toBe(before.expiredAt);
    }));
});

/** Exercise shared guest-name admission through related-row creation and real completion. */
describe('shared guest-name bounds through committed creation', () => {

    /** Reject a supplementary-code-point overflow before either related table or the admitted request changes. */
    it('rejects an overlong guest before either related row or Session changes', withIntegrationDatabaseFixture(async () => {
        const req = await atomicGuestRequest();
        const before = JSON.stringify(req.session);
        const guests = await AppDataSource.getRepository(Guest).count();
        const profiles = await AppDataSource.getRepository(Profile).count();
        const operation = userController.registerGuestWithSession('😀'.repeat(51), undefined, req, atomicGuestOptions(req));
        await expect(operation).rejects.toMatchObject({code: 'VALIDATION_FAILED'});
        expect(await AppDataSource.getRepository(Guest).count()).toBe(guests);
        expect(await AppDataSource.getRepository(Profile).count()).toBe(profiles);
        expect(JSON.stringify(req.session)).toBe(before);
    }));

    /** Complete an accepted boundary name and read its exact text from both persisted identity records. */
    it('persists fifty supplementary code points exactly in both guest and profile', withIntegrationDatabaseFixture(async () => {
        const req = await atomicGuestRequest();
        const name = '😀'.repeat(50);
        const committed = await userController.registerGuestWithSession(name, undefined, req, atomicGuestOptions(req));
        req.session = committed.session;
        const guest = (await userService.getGuestInternal(req.session.auth!.guest!.id))!;
        expect(guest.username).toBe(name);
        expect(guest.profile.name).toBe(name);
    }));
});

/** Keep Profile creation/edit admission aligned without moving validation into persistence. */
describe('shared profile-name bounds', () => {

    /**
     * Compare refused writes/defaults first, then verify accepted decomposed text survives creation and Session
     * refresh.
     */
    it('rejects names before profile/default writes and preserves exact accepted code points', withIntegrationDatabaseFixture(async () => {
        const {req} = await ordinaryLogoutFixture('account');
        const original = (await userService.getProfileById(req.session.profile!.id))!;
        const profiles = await AppDataSource.getRepository(Profile).count();
        const before = JSON.stringify(req.session);
        await expect(profileController.createProfile({name: '😀'.repeat(51)}, req.session.auth!.user!.id))
            .rejects.toMatchObject({code: 'VALIDATION_FAILED'});
        await expect(profileController.updateProfileWithSession({name: '😀'.repeat(51), isDefault: false}, req, profileEditOptions(req)))
            .rejects.toMatchObject({code: 'VALIDATION_FAILED'});
        expect(await AppDataSource.getRepository(Profile).count()).toBe(profiles);
        expect(await userService.getProfileById(original.id)).toMatchObject({name: original.name,
            defaultForOwner: original.defaultForOwner});
        expect(JSON.stringify(req.session)).toBe(before);

        const name = '😀'.repeat(48) + 'e\u0301';
        const created = await profileController.createProfile({name}, req.session.auth!.user!.id);
        const completed = await profileController.updateProfileWithSession({name, isDefault: false}, req, profileEditOptions(req));
        req.session = completed.session;
        expect((await userService.getProfileById(created.id))!.name).toBe(name);
        expect((await userService.getProfileById(original.id))!.name).toBe(name);
        expect(req.session.profile!.name).toBe(name);
    }));
});

/** Exercise current-Profile edits against stored generation, live ownership and required completion preparation. */
describe('atomic current-profile editing', () => {

    /**
     * Complete a competing logout before the old edit and compare durable Profile, stored authority and
     * request-local snapshots.
     */
    it('retains a completed logout and rejects the earlier admitted edit before profile writes', withIntegrationDatabaseFixture(async () => {
        const {req} = await compatibleLogoutFixture('account');
        const original = JSON.stringify(req.session);
        const profile = (await userService.getProfileById(req.session.profile!.id))!;

        // Two requests captured the same real stored account. Complete logout
        // through its production owner before resuming the first admitted edit.
        const logout = identityRequest();
        logout.sessionID = req.sessionID;
        logout.sessionStore = req.sessionStore;
        logout.sessionStore.createSession(logout, (await readStoredSession(req.sessionStore, req.sessionID))!);
        const actor = await captureApiActor(logout);
        const completed = await userController.logoutUserWithSession(logout, {context: actor.context,
            prepareResult: staged => prepareIdentityReply(logout, staged, 'logoutIdentity')});
        logout.session = completed.session;
        const later = (await readStoredSession(req.sessionStore, req.sessionID))!;
        expect(later.auth).toBeUndefined();
        expect(later.frontendContext).not.toBe(req.apiActor!.context);

        let rejected: unknown;
        try {
            await profileController.updateProfileWithSession({name: 'Retired profile edit', isDefault: false}, req, profileEditOptions(req));
        } catch (error) { rejected = error; }

        // Assert the durable and request-local boundaries together, so a later
        // rejection alone cannot hide profile writes or restored authentication.
        const stored = (await readStoredSession(req.sessionStore, req.sessionID))!;
        const saved = (await userService.getProfileById(profile.id))!;

        // Exact serialized equality is reported as a boolean so a failure never
        // prints authentication, CSRF or private capability fields into test logs.
        expect({code: (rejected as AuthenticationWorkflowsCode | undefined)?.code,
            name: saved.name, defaultForOwner: saved.defaultForOwner,
            laterSessionRetained: JSON.stringify(stored) === JSON.stringify(later),
            originalUnchanged: JSON.stringify(req.session) === original})
            .toEqual({code: 'SESSION_CONTEXT_CHANGED', name: profile.name,
                defaultForOwner: profile.defaultForOwner, laterSessionRetained: true, originalUnchanged: true});
    }));

    /**
     * Reject the actual configured-store write and verify that the Profile/default transaction and original Session
     * remain unchanged.
     */
    it('rolls back the name and peer defaults when required Session persistence fails', withIntegrationDatabaseFixture(async () => {
        const {req} = await ordinaryLogoutFixture('account');
        const profile = (await userService.getProfileById(req.session.profile!.id))!;
        const sibling = await userService.createProfile(req.session.auth!.user!.id, 'Existing default sibling');
        await userService.updateProfileDefault(sibling.id, true);
        const original = JSON.stringify(req.session);
        const stored = JSON.stringify(await readStoredSession(req.sessionStore, req.sessionID));

        // A real database rejection exercises the configured store and the
        // operation's transaction, without replacing repositories or save logic.

        let triggerCreated = false;
        try {
            await AppDataSource.query("CREATE TRIGGER reject_profile_edit_session BEFORE UPDATE ON `session` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Controlled profile Session failure'");
            triggerCreated = true;
            expect(await AppDataSource.getRepository(Session).existsBy({id: req.sessionID})).toBe(true);
            expect(await AppDataSource.query("SHOW TRIGGERS WHERE `Trigger` = 'reject_profile_edit_session'")).toHaveLength(1);

            // Installed connect-typeorm catches the rejected UPDATE and tries
            // INSERT for this existing SID, exposing the real duplicate-key error.
            await expect(profileController.updateProfileWithSession({name: 'Uncommitted profile name', isDefault: true}, req, profileEditOptions(req)))
                .rejects.toMatchObject({name: 'QueryFailedError', code: 'ER_DUP_ENTRY', errno: 1062, sqlState: '23000'});
        } finally {
            if (triggerCreated) await AppDataSource.query('DROP TRIGGER reject_profile_edit_session');
        }

        expect.soft((await userService.getProfileById(profile.id))!).toMatchObject({name: profile.name, defaultForOwner: false});
        expect.soft((await userService.getProfileById(sibling.id))!).toMatchObject({defaultForOwner: true});
        expect.soft(JSON.stringify(await readStoredSession(req.sessionStore, req.sessionID)) === stored,
            'Stored Session must remain byte-for-byte unchanged').toBe(true);
        expect.soft(JSON.stringify(req.session) === original,
            'Original request Session must remain byte-for-byte unchanged').toBe(true);
    }));

    /**
     * Call the internal omission path for each owner kind, then ensure its acknowledged receipt cannot resave over
     * later logout.
     */
    it.each(['account', 'guest'] as const)('preserves internal omitted fields and acknowledged saves for %s edits', withIntegrationDatabaseFixture(async kind => {
        const {req} = await ordinaryLogoutFixture(kind);
        const original = req.session;
        const originalJson = JSON.stringify(original);
        const profile = original.profile!;
        const completed = await profileController.updateProfileWithSession({}, req, profileEditOptions(req));

        // Internal omission keeps the exact name and coerces the absent default
        // flag to false. The public API separately requires both input fields.
        expect(completed.session.profile).toMatchObject({id: profile.id, name: profile.name, defaultForOwner: false});
        expect(JSON.parse(completed.result.json)).toEqual({changed: true});
        expect(completed.result.context).toBe(req.apiActor!.context);
        expect(completed.session.frontendContext).toBe(original.frontendContext);
        expect(completed.session.frontendCsrfToken).toBe(original.frontendCsrfToken);
        expect(req.session).toBe(original);
        expect(JSON.stringify(original) === originalJson).toBe(true);

        // An adopted response acknowledges its completed write. Saving that old
        // receipt after a later real logout cannot reinstall the earlier actor.
        req.session = completed.session;
        const loggedOut = await userController.logoutUserWithSession(req, {context: req.apiActor!.context,
            prepareResult: staged => prepareIdentityReply(req, staged, 'logoutIdentity')});
        req.session = loggedOut.session;
        const later = JSON.stringify(await readStoredSession(req.sessionStore, req.sessionID));
        await persistSession(completed.session);
        expect(JSON.stringify(await readStoredSession(req.sessionStore, req.sessionID)) === later,
            'An acknowledged profile edit must not overwrite later logout').toBe(true);
    }));

    /**
     * Fail the generated mutation acknowledgement after writes and retain the prior Profile/default and Session
     * state.
     */
    it('rolls back profile and defaults when generated acknowledgement preparation fails', withIntegrationDatabaseFixture(async () => {
        const {req} = await ordinaryLogoutFixture('account');
        const profile = (await userService.getProfileById(req.session.profile!.id))!;
        const sibling = await userService.createProfile(req.session.auth!.user!.id, 'Default before rejected receipt');
        await userService.updateProfileDefault(sibling.id, true);
        const original = JSON.stringify(req.session);
        const stored = JSON.stringify(await readStoredSession(req.sessionStore, req.sessionID));

        /** Exercise actual output validation after the required business writes. */
        function prepareInvalidResult() {
            return prepareValidatedJson(req, 'updateIdentityProfile', 200,
                {changed: 'invalid'} as unknown as MutationResultContract);
        }
        await expect(profileController.updateProfileWithSession({name: 'Uncommitted acknowledgement', isDefault: true}, req,
            {context: req.apiActor!.context, prepareResult: prepareInvalidResult}))
            .rejects.toMatchObject({code: 'INTERNAL_ERROR'});
        expect(await userService.getProfileById(profile.id)).toMatchObject({name: profile.name, defaultForOwner: false});
        expect(await userService.getProfileById(sibling.id)).toMatchObject({defaultForOwner: true});
        expect(JSON.stringify(req.session) === original).toBe(true);
        expect(JSON.stringify(await readStoredSession(req.sessionStore, req.sessionID)) === stored).toBe(true);
    }));

    /**
     * Move the Profile to a real recipient before editing; a matching Session generation cannot replace a live
     * ownership check.
     */
    it('rechecks transferred profile ownership before editing a still-matching Session generation', withIntegrationDatabaseFixture(async () => {
        const {req} = await ordinaryLogoutFixture('account');
        const original = JSON.stringify(req.session);
        const profile = req.session.profile!;
        const recipient = await registerLocalAccount('profile-edit-recipient');
        await userService.moveProfileToUserTx(profile.id, recipient.id);
        const stored = JSON.stringify(await readStoredSession(req.sessionStore, req.sessionID));

        await expect(profileController.updateProfileWithSession({name: 'Former owner edit', isDefault: true}, req, profileEditOptions(req)))
            .rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
        expect(await userService.getProfileById(profile.id)).toMatchObject({name: profile.name, userId: recipient.id});
        expect(JSON.stringify(req.session) === original).toBe(true);
        expect(JSON.stringify(await readStoredSession(req.sessionStore, req.sessionID)) === stored).toBe(true);
    }));

    /** Select a sibling through the same stored Session before retrying the request’s original Profile edit. */
    it('rejects a prior profile edit after the same Session selects another owned profile', withIntegrationDatabaseFixture(async () => {
        const {req} = await ordinaryLogoutFixture('account');
        const profile = req.session.profile!;
        const sibling = await userService.createProfile(req.session.auth!.user!.id, 'Later selected profile');
        const selected = await profileController.changeActiveProfileWithSession(sibling.id, req,
            {context: req.apiActor!.context, prepareResult: staged => prepareIdentityReply(req, staged, 'switchIdentityProfile')});
        const later = JSON.stringify(await readStoredSession(req.sessionStore, req.sessionID));

        // The request deliberately retains its original admitted snapshot. The
        // matching principal alone cannot authorize editing after profile change.
        expect(selected.session.profile!.id).toBe(sibling.id);
        await expect(profileController.updateProfileWithSession({name: 'Old selected profile edit', isDefault: false}, req, profileEditOptions(req)))
            .rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
        expect(await userService.getProfileById(profile.id)).toMatchObject({name: profile.name, defaultForOwner: true});
        expect(JSON.stringify(await readStoredSession(req.sessionStore, req.sessionID)) === later).toBe(true);
    }));

    /**
     * Edit an admitted legacy actor without installing missing transport metadata or rotating its stored generation.
     */
    it.each(['absent', 'partial'] as const)('retains %s legacy transport metadata without generation rotation', withIntegrationDatabaseFixture(async kind => {
        const {req} = await ordinaryLogoutFixture('account');
        if (kind === 'absent') delete req.session.frontendContext;
        delete req.session.frontendCsrfToken;
        await persistSession(req.session);
        req.apiActor = undefined;
        const actor = await captureApiActor(req);
        const rawContext = req.session.frontendContext;
        const completed = await profileController.updateProfileWithSession({name: 'Legacy profile edit', isDefault: false}, req, profileEditOptions(req));

        expect(completed.result.context).toBe(actor.context);
        expect(completed.session.frontendContext).toBe(rawContext);
        expect(completed.session.frontendCsrfToken).toBeUndefined();
        expect(completed.session.profile!.name).toBe('Legacy profile edit');
        expect((await readStoredSession(req.sessionStore, req.sessionID))?.frontendContext).toBe(rawContext);
    }));
});

/** Separate byte-exact provider identity from bounded, one-time display-name projection. */
describe('exact provider identity and bounded display provisioning', () => {

    /**
     * Temporarily vary physical identity-column encodings, compare full/private exact lookups and restore original
     * storage metadata.
     */
    it.each([['utf8mb4', 'utf8mb4_general_ci'], ['ucs2', 'ucs2_general_ci']] as const)(
        'shares exact issuer/subject lookup across full and private projected callers with %s storage', withIntegrationDatabaseFixture(async (charset, collation) => {
            const runner = AppDataSource.createQueryRunner();
            try {
                await runner.connect();
                const tableName = AppDataSource.getMetadata(User).tableName;
                const table = (await runner.getTable(tableName))!;
                const originalReads = ['oidc_issuer', 'oidc_sub'].map(async name => {
                    const physical = await getMigrationColumnStorage(runner, tableName, name);
                    if (!physical) throw new Error('Expected physical provider identity column');
                    const column = table.findColumnByName(name)!.clone();
                    column.charset = physical.characterSet ?? undefined;
                    column.collation = physical.collation ?? undefined;
                    return {name, column, physical};
                });
                try {
                    const originals = await Promise.all(originalReads);
                    const changed: string[] = [];
                    try {
                        for (const {name, column} of originals) {
                            const encoded = column.clone();
                            encoded.charset = charset;
                            encoded.collation = collation;
                            await runner.changeColumn(table, column, encoded);
                            changed.push(name);
                            expect(await getMigrationColumnStorage(runner, tableName, name)).toMatchObject({characterSet: charset, collation});
                        }
                        const account = await registerLocalAccount('oidc-byte-exact');
                        const issuer = 'https://identity.example/CaseSensitive-café';
                        const subject = `CaseSensitiveSubject-café-${randomUUID()}`;
                        await userService.linkUserToOidc(account.id, issuer, subject);
                        const full = await userService.findOidcAccount(issuer, subject);
                        const projected = await userService.getUserByOidc(issuer, subject);
                        expect(full).toMatchObject({id: account.id, oidcIssuer: issuer, oidcSub: subject});
                        expect(full!.password).toEqual(expect.any(String));
                        expect(projected).toMatchObject({id: full!.id, name: full!.name, username: full!.username,
                            email: full!.email, isActive: full!.isActive});

                        // TypeORM constructs User class fields even when SQL did not select them.
                        // Undefined credentials must stay absent from the serialized private projection.
                        expect(projected!.password).toBeUndefined();
                        const serializedProjection = JSON.parse(JSON.stringify(projected)) as Record<string, unknown>;
                        expect(Object.keys(serializedProjection).sort()).toEqual(['email', 'id', 'isActive', 'name', 'profiles', 'username']);
                        expect(projected!.profiles.map(profile => profile.id)).toEqual(full!.profiles.map(profile => profile.id));
                        for (const [differentIssuer, differentSubject] of [
                            [issuer.toLowerCase(), subject], [issuer, subject.toLowerCase()],
                            [issuer + ' ', subject], [issuer, subject + ' '],
                            [issuer.replace('café', 'cafe'), subject], [issuer, subject.replace('café', 'cafe')],
                            [issuer.normalize('NFD'), subject], [issuer, subject.normalize('NFD')],
                        ]) {
                            expect(await userService.findOidcAccount(differentIssuer, differentSubject)).toBeNull();
                            expect(await userService.getUserByOidc(differentIssuer, differentSubject)).toBeNull();
                        }
                        const configuration = vi.spyOn(settings, 'value', 'get').mockReturnValue({...settings.value,
                            oidcLinkByEmail: false, oidcAllowEmailRebinding: false});
                        try {
                            const distinct = await findOrCreateUserFromOidc(issuer, {sub: subject.toLowerCase(),
                                preferred_username: `distinct-${randomUUID()}`, name: 'Distinct identity'});
                            expect(distinct.id).not.toBe(account.id);
                            expect(distinct.oidcSub).toBe(subject.toLowerCase());
                        } finally { configuration.mockRestore(); }
                    } finally {

                        // Attempt both changed-column restorations and retain the first restoration failure for the case.
                        const restorationFailures: unknown[] = [];
                        for (const {name, column, physical} of originals.reverse()) {
                            try {
                                if (changed.includes(name)) {
                                    await runner.changeColumn(tableName, name, column);
                                    expect(await getMigrationColumnStorage(runner, tableName, name)).toEqual(physical);
                                }
                            } catch (error) { restorationFailures.push(error); }
                        }
                        if (restorationFailures.length) throw restorationFailures[0];
                    }
                } finally { await Promise.allSettled(originalReads); }
            } finally { await runner.release(); }
        }), 60_000);

    /**
     * Provision an overlength provider display once, then reuse the exact account without applying later display
     * claims.
     */
    it('projects a new provider display once and never changes an existing exact account name', withIntegrationDatabaseFixture(async () => {
        const configuration = vi.spyOn(settings, 'value', 'get').mockReturnValue({...settings.value,
            oidcLinkByEmail: false, oidcAllowEmailRebinding: false});
        const issuer = `https://identity.example/${randomUUID()}`;
        const subject = `CaseSubject-${randomUUID()}`;
        try {
            const user = await findOrCreateUserFromOidc(issuer, {sub: subject,
                preferred_username: `provider-${randomUUID()}`, name: '😀'.repeat(51)});
            expect(user.name).toBe('😀'.repeat(50));
            expect(user.profiles[0].name).toBe(user.name);
            expect(user.oidcIssuer).toBe(issuer);
            expect(user.oidcSub).toBe(subject);
            const again = await findOrCreateUserFromOidc(issuer, {sub: subject, name: 'Changed upstream name'});
            expect(again.id).toBe(user.id);
            expect(again.name).toBe(user.name);
        } finally { configuration.mockRestore(); }
    }));
});

/** Exercise local registration name limits before persistence and mail preparation. */
describe('local registration name bounds through committed completion', () => {

    /**
     * Refuse each overlength name independently and compare account/Profile counts, preparation calls and the
     * original Session.
     */
    it('rejects either overlength name before account/profile writes or mail preparation', withIntegrationDatabaseFixture(async () => {
        const req = await initialIdentityRequest();
        const originalSession = JSON.stringify(req.session);
        const userCount = await AppDataSource.getRepository(User).count();
        const profileCount = await AppDataSource.getRepository(Profile).count();
        const {prepared, deliver} = preparedMailDelivery(true);
        try {
            for (const field of ['username', 'displayname']) {
                const input = {...accountRegistrationInput(`name-limit-${randomUUID().slice(0, 8)}`), [field]: '😀'.repeat(51)};
                const operation = userController.registerUserWithSession(input, req, atomicAccountOptions(req));
                await expect(operation).rejects.toMatchObject({name: 'ValidationError', cause: 'VALIDATION_FAILED', data: {}});
                expect(await AppDataSource.getRepository(User).count()).toBe(userCount);
                expect(await AppDataSource.getRepository(Profile).count()).toBe(profileCount);
            }
            expect(prepared).not.toHaveBeenCalled();
            expect(deliver).not.toHaveBeenCalled();
            expect(JSON.stringify(req.session)).toBe(originalSession);
        } finally { prepared.mockRestore(); }
    }));

    /** Register accepted supplementary text and read it back from the account and its default Profile. */
    it('persists fifty Unicode code points exactly in the account and default profile', withIntegrationDatabaseFixture(async () => {
        const suffix = randomUUID().slice(0, 8);
        const input = {...accountRegistrationInput('😀'.repeat(42) + suffix),
            displayname: '😀'.repeat(50), email: `unicode-${suffix}@example.test`};
        const {prepared} = preparedMailDelivery(true);
        try {
            const req = await initialIdentityRequest();
            await userController.registerUserWithSession(input, req, atomicAccountOptions(req));
            const account = await AppDataSource.getRepository(User).findOneOrFail({
                where: {username: input.username}, relations: {profiles: true},
            });
            expect(account.username).toBe(input.username);
            expect(account.name).toBe(input.displayname);
            expect(account.profiles).toHaveLength(1);
            expect(account.profiles[0].name).toBe(input.displayname);
        } finally { prepared.mockRestore(); }
    }));
});

/** Check new-password admission at real registration/reset callers while retaining existing-login compatibility. */
describe('approved new-password admission through committed completion', () => {

    /**
     * Refuse a short supplementary password before identity rows, mail preparation or an anonymous Session row
     * exist.
     */
    it('rejects a short Unicode password before registration writes or mail preparation', withIntegrationDatabaseFixture(async () => {
        const req = await initialIdentityRequest();
        const originalSession = JSON.stringify(req.session);
        const userCount = await AppDataSource.getRepository(User).count();
        const profileCount = await AppDataSource.getRepository(Profile).count();
        const {prepared, deliver} = preparedMailDelivery(true);

        // The shared primitive/generated validators own the complete byte and
        // code-point corpus. This real caller proves validation precedes writes.
        const rejected = ['😀'.repeat(14)];
        try {
            for (const password of rejected) {
                const input = {...accountRegistrationInput(`rejected-password-${randomUUID().slice(0, 8)}`),
                    password, password_repeat: password};
                const operation = userController.registerUserWithSession(input, req, atomicAccountOptions(req));
                await expect(operation).rejects.toMatchObject({name: 'ValidationError', cause: 'VALIDATION_FAILED', data: {}});
                expect(await AppDataSource.getRepository(User).count()).toBe(userCount);
                expect(await AppDataSource.getRepository(Profile).count()).toBe(profileCount);
            }
            expect(prepared).not.toHaveBeenCalled();
            expect(deliver).not.toHaveBeenCalled();
            expect(JSON.stringify(req.session)).toBe(originalSession);
            expect(await readStoredSession(req.sessionStore, req.sessionID)).toBeUndefined();
        } finally { prepared.mockRestore(); }
    }));

    /**
     * Keep an existing short hash usable while an invalid replacement leaves its reset capability and stored Session
     * unchanged.
     */
    it('rejects invalid replacement passwords without changing the hash, reset capability or stored session', withIntegrationDatabaseFixture(async () => {

        // Pure DBAL intentionally seeds an existing short credential; creation
        // policy must not move into persistence or invalidate existing login.
        const account = await registerLocalAccount('password-policy-reset');
        const token = await userService.generatePasswordResetToken(account.username);
        const before = await AppDataSource.getRepository(User).findOneByOrFail({id: account.id});
        const req = await atomicGuestRequest();
        const stored = await AppDataSource.getRepository(Session).findOneByOrFail({id: req.sessionID});
        const originalSession = JSON.stringify(req.session);
        const prepareResult = vi.fn(() => prepareValidatedJson(req, 'resetAccountPassword', 200, {changed: true}));
        for (const password of ['😀'.repeat(18) + 'a']) {
            const input = {password, confirmPassword: password};
            const operation = userController.resetPasswordWithSession(token, input, req, {context: req.apiActor!.context, prepareResult});
            await expect(operation).rejects.toMatchObject({name: 'ValidationError', cause: 'VALIDATION_FAILED', data: {}});
            const after = await AppDataSource.getRepository(User).findOneByOrFail({id: account.id});
            expect(after.password).toBe(before.password);
            expect(after.resetToken).toBe(before.resetToken);
            expect(after.resetTokenExpiration).toEqual(before.resetTokenExpiration);
            expect(await userService.verifyPasswordResetToken(token)).toMatchObject({id: account.id});
        }
        expect(prepareResult).not.toHaveBeenCalled();
        expect(JSON.stringify(req.session)).toBe(originalSession);
        expect((await AppDataSource.getRepository(Session).findOneByOrFail({id: req.sessionID})).json).toBe(stored.json);
        expect(await userService.verifyPassword(account.id, 'initial-secret')).toBe(true);
    }));

    /**
     * Verify exact accepted password bytes with the real hash owner; the selected reset row also consumes its real
     * capability.
     */
    it.each([
        {label: 'exactly 72 UTF-8 bytes', password: '😀'.repeat(18), resetPassword: false},
        {label: 'decomposed Unicode and surrounding spaces', password: '  cafe\u0301-not-normalized  ', resetPassword: true},
    ])('preserves exact $label through the real hash owner', withIntegrationDatabaseFixture(async ({password, resetPassword}) => {
        const username = `exact-password-${randomUUID().slice(0, 8)}`;
        const input = {...accountRegistrationInput(username), password, password_repeat: password};
        const {prepared} = preparedMailDelivery(true);
        try {
            const req = await initialIdentityRequest();
            await userController.registerUserWithSession(input, req, atomicAccountOptions(req));
        } finally { prepared.mockRestore(); }

        const registered = await AppDataSource.getRepository(User).findOneByOrFail({username});
        expect(registered.password).not.toBe(password);
        expect(await userService.verifyPassword(registered.id, password)).toBe(true);

        // Byte admission does not authorize trimming or NFC conversion. Compare
        // through the real hash owner before and after reset, using distinct inputs.
        const changedInputs = [...new Set([password.trim(), password.normalize('NFC')])]
            .filter(value => value !== password);
        for (const changed of changedInputs) expect(await userService.verifyPassword(registered.id, changed)).toBe(false);

        // One representative reset keeps actual caller/token/hash acceptance.
        // The registration byte-boundary row needs no second expensive hash.
        if (!resetPassword) return;
        const token = await userService.generatePasswordResetToken(username);
        const replacement = {password, confirmPassword: password};
        const req = await atomicGuestRequest();
        await userController.resetPasswordWithSession(token, replacement, req, {context: req.apiActor!.context,
            prepareResult: () => prepareValidatedJson(req, 'resetAccountPassword', 200, {changed: true})});
        const reset = await AppDataSource.getRepository(User).findOneByOrFail({id: registered.id});
        expect(reset.password).not.toBe(registered.password);
        expect(await userService.verifyPassword(registered.id, password)).toBe(true);
        for (const changed of changedInputs) expect(await userService.verifyPassword(registered.id, changed)).toBe(false);
        expect(await userService.verifyPasswordResetToken(token)).toBeNull();
    }));
});

/** Exercise migration capability issuance and consumption under the existing owner/Profile lock protocol. */
describe('approved profile migration locking and completion', () => {

    /**
     * Reject former-owner issuance and retain the previous capability when replacement acknowledgement preparation
     * fails.
     */
    it('rejects former-owner issuance and rolls back capability replacement when its reply cannot prepare', withIntegrationDatabaseFixture(async () => {
        const guest = await userService.createGuest(`Migration source ${randomUUID().slice(0, 8)}`);
        const actor = {auth: {guest}, profile: guest.profile};
        const initial = await profileController.requestProfileMigrationToken(actor);
        await expect(profileController.requestProfileMigrationToken(actor, () => { throw new Error('Rejected capability receipt'); }))
            .rejects.toMatchObject({code: 'WORKFLOW_OUTCOME_UNKNOWN'});
        expect((await userService.getProfileById(guest.profile.id))?.migrationToken).toBe(initial.token);

        const recipient = await registerLocalAccount('issuance-recipient');
        await userService.moveProfileToUserTx(guest.profile.id, recipient.id);
        await expect(profileController.requestProfileMigrationToken(actor)).rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
        expect(await userService.getProfileById(guest.profile.id)).toMatchObject({userId: recipient.id, migrationToken: null});
    }));

    /**
     * Hold the first transfer in its completion callback, enter a second consumer and verify only one consumes the
     * capability.
     */
    it('allows only one competing transfer to consume the same current capability', withIntegrationDatabaseFixture(async () => {
        const guest = await userService.createGuest(`One consumption ${randomUUID().slice(0, 8)}`);
        const recipient = await registerLocalAccount('first-recipient');
        const contender = await registerLocalAccount('second-recipient');
        const {token} = await profileController.requestProfileMigrationToken({auth: {guest}, profile: guest.profile});
        const entered = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();
        const first = migrateProfile(recipient.id, token, async cleanup => {
            entered.resolve();
            await release.promise;
            return cleanup;
        });
        let second: typeof first | undefined;
        try {
            await Promise.race([entered.promise, first.then(() => {
                throw new Error('Profile transfer completed before its preparation callback');
            })]);
            second = migrateProfile(contender.id, token, cleanup => cleanup);

            // Both workflow calls are invoked before releasing the first
            // transaction; the capability check must be repeated after any lock wait.
            release.resolve();
            const results = await Promise.allSettled([first, second]);
            expect(results[0]).toMatchObject({status: 'fulfilled', value: 'guest-deleted'});
            expect(results[1]).toMatchObject({status: 'rejected', reason: {cause: 'TOKEN_INVALID'}});
            expect(await userService.getProfileById(guest.profile.id)).toMatchObject({userId: recipient.id,
                guestId: null, migrationToken: null, migrationTokenExpiration: null});
            expect(await AppDataSource.getRepository(Guest).findOneBy({id: guest.id})).toBeNull();
        } finally {
            release.resolve();
            await Promise.allSettled(second ? [first, second] : [first]);
        }
    }));

    /**
     * Reject completion preparation inside transfer and verify ownership, capability and former Guest deletion roll
     * back together.
     */
    it('rolls back transfer, token consumption and former-owner deletion when completion preparation fails', withIntegrationDatabaseFixture(async () => {
        const guest = await userService.createGuest(`Rollback transfer ${randomUUID().slice(0, 8)}`);
        const recipient = await registerLocalAccount('rollback-recipient');
        const {token} = await profileController.requestProfileMigrationToken({auth: {guest}, profile: guest.profile});
        await expect(migrateProfile(recipient.id, token, () => { throw new Error('Rejected transfer receipt'); }))
            .rejects.toThrow('Rejected transfer receipt');
        expect(await userService.getProfileById(guest.profile.id)).toMatchObject({guestId: guest.id, userId: null, migrationToken: token});
        expect(await AppDataSource.getRepository(Guest).findOneBy({id: guest.id})).not.toBeNull();
    }));

    /**
     * Enter reciprocal real transfers concurrently and verify both retain their other owned Profiles without
     * conflicting lock order.
     */
    it('serializes reciprocal transfers through a consistent account lock order', withIntegrationDatabaseFixture(async () => {
        const first = await registerLocalAccount('reciprocal-first');
        const second = await registerLocalAccount('reciprocal-second');
        const firstProfile = (await userService.getProfilesForUser(first.id))[0];
        const secondProfile = (await userService.getProfilesForUser(second.id))[0];
        await userService.createProfile(first.id, 'Remaining first profile');
        await userService.createProfile(second.id, 'Remaining second profile');
        const {token: firstToken} = await profileController.requestProfileMigrationToken({auth: {user: {id: first.id}}, profile: firstProfile});
        const {token: secondToken} = await profileController.requestProfileMigrationToken({auth: {user: {id: second.id}}, profile: secondProfile});
        const render = emailOwner.prepareMigrationEmail;
        const prepared = vi.spyOn(emailOwner, 'prepareMigrationEmail').mockImplementation((...args) => {
            render(...args);
            return {deliver: vi.fn().mockResolvedValue(true)};
        });
        try {
            await expect(Promise.all([
                migrateProfile(second.id, firstToken, cleanup => cleanup),
                migrateProfile(first.id, secondToken, cleanup => cleanup),
            ])).resolves.toEqual(['none', 'none']);
        } finally { prepared.mockRestore(); }
        expect(await userService.getProfileById(firstProfile.id)).toMatchObject({userId: second.id, migrationToken: null});
        expect(await userService.getProfileById(secondProfile.id)).toMatchObject({userId: first.id, migrationToken: null});
    }));

    /**
     * Reject required former-Guest deletion with real SQL and verify transfer ownership and its capability remain
     * uncommitted.
     */
    it('rolls back ownership and capability when required former-owner database cleanup fails', withIntegrationDatabaseFixture(async () => {
        const guest = await userService.createGuest(`Cleanup failure ${randomUUID().slice(0, 8)}`);
        const recipient = await registerLocalAccount('cleanup-recipient');
        const {token} = await profileController.requestProfileMigrationToken({auth: {guest}, profile: guest.profile});

        // Only this guarded disposable suite schema receives the temporary failure
        // trigger. Persistence and the complete production workflow stay real.

        let triggerCreated = false;
        try {
            await AppDataSource.query("CREATE TRIGGER reject_migration_cleanup BEFORE DELETE ON guests FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Controlled owner cleanup failure'");
            triggerCreated = true;
            await expect(migrateProfile(recipient.id, token, cleanup => cleanup)).rejects.toThrow('Controlled owner cleanup failure');
        } finally { if (triggerCreated) await AppDataSource.query('DROP TRIGGER reject_migration_cleanup'); }
        expect(await userService.getProfileById(guest.profile.id)).toMatchObject({guestId: guest.id, userId: null, migrationToken: token});
        expect(await AppDataSource.getRepository(Guest).findOneBy({id: guest.id})).not.toBeNull();
    }));
});

/** Construct the ordinary library Session without persisting an anonymous visitor. */
function identityRequest(): Request {
    const store = createSessionStore(AppDataSource.manager);
    const req = {sessionID: randomUUID(), sessionStore: store,
        get: function getHeader(name: string) { return name.toLowerCase() === 'x-surveyor-locale' ? 'en' : undefined; },
    } as unknown as Request;
    store.createSession(req, {cookie: {expires: new Date(Date.now() + 86_400_000), originalMaxAge: 86_400_000,
            httpOnly: true, secure: false, path: '/', sameSite: 'lax'}} as SessionData);
    return req;
}

/** Persist an existing anonymous cookie session for the established coexistence cases. */
async function atomicGuestRequest(): Promise<Request> {
    const req = identityRequest();
    rotateFrontendSessionContext(req.session);
    await persistSession(req.session);
    req.apiActor = {context: req.session.frontendContext!};
    return req;
}

/** Admit a first explicit action from the same uninitialized candidate as a cookie-free browser. */
async function initialIdentityRequest(): Promise<Request> {
    const req = identityRequest();
    await captureApiActor(req);
    return req;
}

/** Bind the same production response preparer used by the versioned route. */
function atomicGuestOptions(req: Request): GuestRegistrationTransactionOptions<PreparedApiJsonResponse> {

    /**
     * Prepare both generated guest-delivery variants from isolated identity staging and its private personal link.
     */
    function prepareResult(staged: Request['session'], personalLink: string) {
        return prepareGuestIdentityReplies(req, staged, personalLink);
    }
    return {frontend: true, next: '/', context: req.apiActor!.context, prepareResult};
}

/** Check both real related tables after a rollback, rather than mocking creation repositories. */
async function expectGuestAbsent(username: string): Promise<void> {
    expect(await AppDataSource.getRepository(Guest).countBy({username})).toBe(0);
    expect(await AppDataSource.getRepository(Profile).countBy({name: username})).toBe(0);
}

/** Signup uses the production generated reply owner while preserving this anonymous actor. */
function atomicAccountOptions(req: Request): AccountRegistrationTransactionOptions<PreparedApiJsonResponse> {

    /** Prepare registration mail-status variants without replacing the currently admitted actor. */
    function prepareResult() {
        return prepareAccountRegistrationReplies(req);
    }
    return {frontend: true, next: '/', context: req.apiActor!.context, prepareResult};
}

/** Keep valid credentials private to the production registration call and its real ORM fixture. */
function accountRegistrationInput(username: string) {
    return {username, displayname: username, email: `${username}@example.test`,
        password: 'registration-secret', password_repeat: 'registration-secret'};
}

/** Replace only SMTP; the selected production recipient and template preparation still run. */
function preparedMailDelivery(accepted: boolean,
    method: TestAuthenticationWorkflowsMethod = 'prepareActivationEmail') {
    const render = emailOwner[method];
    const deliver = vi.fn().mockResolvedValue(accepted);

    /** Run the actual recipient/template preparation, returning only the controlled delivery result. */
    const prepared = vi.spyOn(emailOwner, method).mockImplementation(function prepareMail(recipient, link) {
        render(recipient, link);
        return {deliver};
    });
    return {prepared, deliver};
}

/** Use the actual activation contract before token consumption and optional document persistence. */
function activationOptions(req: Request, persistCompletion = false): IdentityCompletionOptions<PreparedApiJsonResponse> {

    /** Validate the activation acknowledgement before capability consumption commits. */
    function prepareResult() {
        return prepareValidatedJson(req, 'activateIdentity', 200, {changed: true});
    }
    return {context: req.apiActor!.context, persistCompletion, prepareResult};
}

/** Keep profile-edit regressions on the live route's generated acknowledgement. */
function profileEditOptions(req: Request): IdentityCompletionOptions<PreparedApiJsonResponse> {

    /** Validate the Profile-edit acknowledgement within its transaction. */
    function prepareResult() {
        return prepareValidatedJson(req, 'updateIdentityProfile', 200, {changed: true});
    }
    return {context: req.apiActor!.context, prepareResult};
}

/** Model a preserved zero primary key on this fixture's connection, retaining
 * its registered credential and Profile before ordinary production login. */
async function preserveZeroAccountFixture(seedUserId: number): Promise<User> {
    expect(await userService.getUserById(0)).toBeNull();
    const runner = AppDataSource.createQueryRunner();
    try {
        await runner.connect();
        const [configuration] = await runner.query('SELECT @@SESSION.sql_mode AS mode');
        const originalMode = String(configuration.mode);
        const mode = [...new Set([...originalMode.split(','), 'NO_AUTO_VALUE_ON_ZERO'])].filter(Boolean).join(',');
        const username = 'zero-' + randomUUID();
        try {

            // Only fixture INSERT needs this mode. Restore the exact connection
            // setting before returning it to the pool; no global setting changes.
            await runner.query('SET SESSION sql_mode = ?', [mode]);
            await runner.query('INSERT INTO users (id, username, name, email, PASSWORD, is_active) SELECT 0, ?, name, ?, PASSWORD, is_active FROM users WHERE id = ?',
                [username, username + '@example.test', seedUserId]);
            await runner.query('UPDATE profiles SET user_id = 0 WHERE user_id = ?', [seedUserId]);
            await userService.deleteUser(seedUserId, runner.manager);
        } finally { await runner.query('SET SESSION sql_mode = ?', [originalMode]); }
    } finally { await runner.release(); }
    return (await userService.getUserById(0))!;
}

/** Retire only this zero-account fixture, including a detached original Profile
 * and any additional Profile created by its cleanup concurrency regression. */
async function removeZeroAccountFixture(req: Request): Promise<void> {
    const owned = await userService.getProfilesForUser(0);
    const ids = new Set([req.session.profile!.id, ...owned.map(profile => profile.id)]);
    await AppDataSource.getRepository(Session).delete(req.sessionID);
    await AppDataSource.getRepository(Profile).delete([...ids]);
    await userService.deleteUser(0);
}

/** Actual owned identity records drive the three production completion adapters; repositories are never mocked. */
async function ordinaryIdentityFixture(kind: OrdinaryIdentityKind, storedZero = false) {
    const req = await atomicGuestRequest();
    let username = '';
    let guestId = '';
    let guestToken = '';
    let profileId = '';
    if (kind === 'guest') {
        const guest = await userService.createGuest(`Existing guest ${randomUUID().slice(0, 8)}`);
        guestId = guest.id;
        guestToken = guest.token;
    } else {
        let account = await registerLocalAccount(`ordinary-${kind}`);
        await userService.activateUser(account.id);
        if (storedZero) account = await preserveZeroAccountFixture(account.id);
        username = account.username;
        if (kind === 'profile') {
            const user = await userService.getUserById(account.id);
            const second = await AppDataSource.getRepository(Profile).save({id: generateUniqueId(), name: 'Second owned profile',
                defaultForOwner: false, user: user!});
            const current = await userService.getUserById(account.id);
            req.session.auth = {user: current!};
            req.session.profile = getDefaultProfile(current!.profiles);
            await persistSession(req.session);
            req.apiActor = {context: req.session.frontendContext!, auth: req.session.auth, profile: req.session.profile};
            profileId = second.id;
        }
    }
    const operation: Parameters<typeof prepareIdentityReply>[2] = kind === 'account' ? 'loginIdentity'
        : kind === 'guest' ? 'loginGuestIdentity' : 'switchIdentityProfile';

    /** Validate the selected login/Profile-switch reply against the completed staged Session. */
    function prepareResult(staged: Request['session']) {
        return prepareIdentityReply(req, staged, operation);
    }
    const options: IdentityCompletionOptions<PreparedApiJsonResponse> = {context: req.apiActor!.context, prepareResult};

    /**
     * Dispatch to the actual completion adapter for this fixture kind, retaining optional caller-supplied
     * preparation faults.
     */
    function run(selected = options) {
        if (kind === 'account') return userController.loginUserWithSession({username, password: 'initial-secret'}, req, selected);
        if (kind === 'guest') return userController.loginGuestWithSession(guestId, guestToken, req, selected);
        return profileController.changeActiveProfileWithSession(profileId, req, selected);
    }
    return {req, options, run, operation};
}

/** Begin logout from real persisted account/guest authority with the normal writable store session. */
async function ordinaryLogoutFixture(kind: Exclude<OrdinaryIdentityKind, 'profile'>, storedZero = false) {
    const {req, run} = await ordinaryIdentityFixture(kind, storedZero);
    await run();
    return prepareLogoutSession(req, storedZero);
}

let compatibleAccountId: Promise<number> | undefined;
let compatibleGuestId: Promise<string> | undefined;
let compatibleProviderAccountId: Promise<number> | undefined;

/** Session-only cases share one committed account, but persist and hydrate a fresh real Session per caller.
 * Registration/login, Profile/default mutation, transfer, deletion, zero IDs and provider cases retain private predecessors. */
async function compatibleLogoutFixture(kind: Exclude<OrdinaryIdentityKind, 'profile'>) {
    if (kind === 'guest') return ordinaryLogoutFixture(kind);
    compatibleAccountId ??= registerLocalAccount('session-only-cohort').then(async account => {
        await userService.activateUser(account.id);
        return account.id;
    });
    return storedAccountLogoutFixture(await compatibleAccountId);
}

/** Every reuse hydrates a new configured-store Session from fresh account data. */
async function storedAccountLogoutFixture(accountId: number) {
    const user = await userService.getUserById(accountId);
    if (!user) throw new Error('The compatible Session account was unexpectedly consumed');
    const req = await atomicGuestRequest();
    req.session.auth = {user};
    req.session.profile = getDefaultProfile(user.profiles);
    await persistSession(req.session);
    return prepareLogoutSession(req);
}

/** Only legacy read/actor-preserving cases reuse this Guest. Transfer, deletion
 * and native link login keep their independent real creation/login paths. */
async function compatibleLegacyFixture(kind: Exclude<OrdinaryIdentityKind, 'profile'>) {
    if (kind === 'account') return compatibleLogoutFixture(kind);
    compatibleGuestId ??= userService.createGuest(`Legacy read Guest ${randomUUID().slice(0, 8)}`).then(guest => guest.id);
    const guest = await userService.getGuestInternal(await compatibleGuestId);
    if (!guest) throw new Error('The compatible legacy Guest was unexpectedly consumed');
    const req = await atomicGuestRequest();
    req.session.auth = {guest};
    req.session.profile = guest.profile;
    await persistSession(req.session);
    return prepareLogoutSession(req);
}

/** Provider metadata/URL failures consume only their fresh Session tokens; the
 * committed account/Profile stays unchanged across the four actual outcomes. */
async function compatibleProviderLogoutFixture() {
    compatibleProviderAccountId ??= registerLocalAccount('provider-metadata-cohort').then(async account => {
        await userService.activateUser(account.id);
        return account.id;
    });
    return storedAccountLogoutFixture(await compatibleProviderAccountId);
}

/** Both fixture paths consume the configured store's actual serialized authority before capture. */
async function prepareLogoutSession(req: Request, storedZero = false) {
    const stored = await readStoredSession(req.sessionStore, req.sessionID);
    req.sessionStore.createSession(req, stored!);
    req.session.frontendAuthReturn = '/packing/return-after-login';
    await persistSession(req.session);
    req.apiActor = {context: req.session.frontendContext!, auth: req.session.auth, profile: req.session.profile};
    if (storedZero) {
        req.apiActor = undefined;
        req.apiActor = await captureApiActor(req);
    }

    /** Prepare the anonymous projection from logout staging before the stored actor changes. */
    function prepareResult(staged: Request['session']) {
        return prepareIdentityReply(req, staged, 'logoutIdentity');
    }
    const options: IdentityCompletionOptions<PreparedApiJsonResponse> = {context: req.apiActor!.context, prepareResult};
    return {req, options};
}

/** Capture only HTTP delivery; the production generated API preparer owns validation and serialization. */
function preparedResponse() {
    const headers = new Map<string, string>();
    let body: string | null = null;
    let statusCode: number | null = null;
    const res = {
        set: function setHeader(name: string, value: string) { headers.set(name, value); return res; },
        type: function setType(value: string) { headers.set('Content-Type', value); return res; },
        status: function setStatus(value: number) { statusCode = value; return res; },
        vary: function varyHeader(_name: string) { return res; },
        send: function sendBody(value: string) { body = value; return res; },
    } as unknown as Response;
    return {res, headers, get body() { return body; }, get statusCode() { return statusCode; }};
}

/** Persist malformed server evidence to exercise retirement before any principal lookup.
 * The real session row/store, rather than a substituted repository, owns this fixture. */
async function invalidAdmissionRequest(): Promise<Request> {
    const req = await atomicGuestRequest();
    const stored = JSON.parse(JSON.stringify(req.session)) as SessionData;
    stored.auth = {user: {id: -1} as User, guest: {id: randomUUID()} as Guest};
    stored.tokens = {access_token: 'stored-access-evidence', token_type: 'bearer', id_token: 'stored-provider-evidence'};
    req.sessionStore.createSession(req, stored);
    await persistSession(req.session);
    req.apiActor = undefined;
    return req;
}

/** Project admitted frontend authority without repairing, replacing or extending the middleware Session. */
describe('read-only frontend session admission', () => {

    /** Read a cookie-free candidate and verify no stored row or request mutation is introduced. */
    it('projects a cookie-free anonymous visit without creating or mutating its server session', withIntegrationDatabaseFixture(async () => {
        const req = identityRequest();
        const original = req.session;
        const before = JSON.stringify(original);

        const view = await sessionView(req);
        expect(view).toMatchObject({kind: 'anonymous', context: null, csrfToken: null});
        expect(req.session).toBe(original);
        expect(JSON.stringify(original)).toBe(before);
        expect(req.apiSessionStored).toBe(false);
        expect(await AppDataSource.getRepository(Session).findOneBy({id: req.sessionID})).toBeNull();
    }));

    /**
     * Derive stable per-Session legacy context/CSRF values without writing metadata, then compare another real
     * Session.
     */
    it.each(['account', 'guest'] as const)('projects a valid legacy %s without persisting metadata or changing its Session', withIntegrationDatabaseFixture(async kind => {
        const {req} = await compatibleLegacyFixture(kind);
        const stored = await readStoredSession(req.sessionStore, req.sessionID);
        req.sessionStore.createSession(req, stored!);
        delete req.session.frontendContext;
        delete req.session.frontendCsrfToken;
        await persistSession(req.session);
        req.apiActor = undefined;
        const original = req.session;
        const originalJson = JSON.stringify(original);
        const before = await AppDataSource.getRepository(Session).findOneByOrFail({id: req.sessionID});

        const view = await sessionView(req);
        expect(view.kind).toBe(kind);
        expect(view.context).toBeTruthy();
        expect(view.csrfToken).toBeTruthy();
        expect(view.csrfToken).not.toBe(view.context);
        expect(JSON.stringify(view)).not.toContain(req.sessionID);
        expect(req.session).toBe(original);
        expect(JSON.stringify(original)).toBe(originalJson);
        req.apiActor = undefined;
        expect((await sessionView(req)).context).toBe(view.context);
        const after = await AppDataSource.getRepository(Session).findOneByOrFail({id: req.sessionID});
        expect(after.json).toBe(before.json);
        expect(after.expiredAt).toBe(before.expiredAt);

        // The same server principal/profile in another real session cannot
        // reuse this session's derived context or CSRF proof.
        const other = identityRequest();
        other.sessionStore.createSession(other, JSON.parse(originalJson) as SessionData);
        await persistSession(other.session);
        const otherView = await sessionView(other);
        expect(otherView.context).not.toBe(view.context);
        expect(otherView.csrfToken).not.toBe(view.csrfToken);
        expect(other.session.frontendContext).toBeUndefined();
        expect(other.session.frontendCsrfToken).toBeUndefined();
    }));

    /**
     * Run signup and activation as actor-preserving operations and retain the derived scope without repairing
     * partial legacy metadata.
     */
    it.each(['account', 'guest'] as const)('retains the admitted partial-legacy %s scope in actor-preserving prepared receipts', withIntegrationDatabaseFixture(async kind => {
        const {req} = await compatibleLegacyFixture(kind);
        const stored = await readStoredSession(req.sessionStore, req.sessionID);
        req.sessionStore.createSession(req, stored!);

        // Keep a real stored context while removing only CSRF. This forces the
        // read-only fallback to differ from the raw partial generation; missing
        // both fields would accidentally exercise a default-argument shortcut.
        delete req.session.frontendCsrfToken;
        await persistSession(req.session);
        req.apiActor = undefined;
        const original = req.session;
        const originalJson = JSON.stringify(original);
        const actor = await captureApiActor(req);
        expect(actor.context).toBeTruthy();
        expect(actor.context).not.toBe(original.frontendContext);
        const before = await AppDataSource.getRepository(Session).findOneByOrFail({id: req.sessionID});

        // Signup and activation use the actual locked transaction, generated
        // response preparation and mail renderer. Only SMTP delivery is replaced.
        const username = `partial-legacy-${kind}-${randomUUID().slice(0, 8)}`;
        const {prepared} = preparedMailDelivery(true);
        try {
            const signup = await userController.registerUserWithSession(accountRegistrationInput(username), req, atomicAccountOptions(req));
            expect(signup.result.context).toBe(actor.context);
            const account = await AppDataSource.getRepository(User).findOneByOrFail({username});
            const activation = await userController.activateAccountWithSession(account.activationToken!, req, activationOptions(req));
            expect(activation.result.context).toBe(actor.context);
            const response = preparedResponse();
            sendPreparedJson(req, response.res, activation.result);
            expect(response.headers.get('X-Surveyor-Context')).toBe(actor.context);
            expect(await userService.verifyActivationToken(account.activationToken!)).toBeNull();

            // Neither unchanged-actor operation installs staging, repairs the
            // partial Session or writes its row merely to deliver confirmation.
            const after = await AppDataSource.getRepository(Session).findOneByOrFail({id: req.sessionID});
            expect(after.json).toBe(before.json);
            expect(after.expiredAt).toBe(before.expiredAt);
            expect(req.session).toBe(original);
            expect(JSON.stringify(original)).toBe(originalJson);
        } finally { prepared.mockRestore(); }
    }));

    /** Refuse malformed persisted principals while retaining the original Session and its provider evidence. */
    it('rejects malformed stored authority without clearing provider evidence or writing on admission', withIntegrationDatabaseFixture(async () => {
        const req = await invalidAdmissionRequest();
        const original = req.session;
        const before = await AppDataSource.getRepository(Session).findOneByOrFail({id: req.sessionID});

        await expect(captureApiActor(req)).rejects.toMatchObject({code: 'AUTH_REQUIRED'});
        const after = await AppDataSource.getRepository(Session).findOneByOrFail({id: req.sessionID});
        expect(after.json).toBe(before.json);
        expect(after.expiredAt).toBe(before.expiredAt);
        expect(req.session).toBe(original);
        expect(original.tokens?.id_token).toBe('stored-provider-evidence');
    }));

    /**
     * Read a later stored generation and refuse admission without installing that authority into the earlier
     * request.
     */
    it('rejects a changed stored generation without installing it into the middleware Session', withIntegrationDatabaseFixture(async () => {
        const req = await atomicGuestRequest();
        req.apiActor = undefined;
        const original = req.session;
        const current = JSON.parse(JSON.stringify(original)) as SessionData;
        current.frontendContext = 'later-server-context';
        current.frontendCsrfToken = 'later-server-csrf';
        await AppDataSource.getRepository(Session).update({id: req.sessionID}, {json: JSON.stringify(current)});

        await expect(captureApiActor(req)).rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
        expect(req.session).toBe(original);
        expect(original.frontendContext).not.toBe(current.frontendContext);
        expect(await readStoredSession(req.sessionStore, req.sessionID)).toMatchObject({
            frontendContext: current.frontendContext, frontendCsrfToken: current.frontendCsrfToken,
        });
    }));

    /**
     * Fail the store’s actual admission read and retain its stored evidence rather than treating failure as
     * anonymous admission.
     */
    it('retains stored authority when its actual admission store read fails', withIntegrationDatabaseFixture(async () => {
        const req = await invalidAdmissionRequest();
        const before = await AppDataSource.getRepository(Session).findOneByOrFail({id: req.sessionID});
        const failure = new Error('Controlled session-store read failure');
        const failedRead = vi.spyOn(req.sessionStore, 'get').mockImplementationOnce(function rejectRead(_id, callback) {
            callback(failure);
        });
        try {
            await expect(captureApiActor(req)).rejects.toBe(failure);
            const after = await AppDataSource.getRepository(Session).findOneByOrFail({id: req.sessionID});
            expect(after.json).toBe(before.json);
            expect(after.expiredAt).toBe(before.expiredAt);
        } finally { failedRead.mockRestore(); }
    }));

    /**
     * Remove a previously recognized metadata-less row and ensure registration cannot reinterpret it as a first
     * visit.
     */
    it('does not reinterpret a recognized metadata-less record as a first session after it disappears', withIntegrationDatabaseFixture(async () => {
        const req = identityRequest();
        await persistSession(req.session);
        Object.assign(req, {headers: {cookie: 'existing-server-cookie'}});
        await captureApiActor(req);
        expect(req.apiSessionStored).toBe(true);
        expect(req.apiActor?.context).toBeNull();
        await AppDataSource.getRepository(Session).delete({id: req.sessionID});
        const username = `Retired legacy anonymous ${randomUUID().slice(0, 8)}`;

        await expect(userController.registerGuestWithSession(username, undefined, req, atomicGuestOptions(req)))
            .rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
        await expectGuestAbsent(username);
        expect(await AppDataSource.getRepository(Session).findOneBy({id: req.sessionID})).toBeNull();
    }));
});

/** Exercise guest creation, stored identity and prepared receipt as one required transaction. */
describe('atomic versioned guest registration', () => {

    /**
     * Create the first real Guest/Profile and Session together while leaving the middleware candidate unchanged.
     */
    it('creates the first guest, profile, completed session and receipt in one transaction', withIntegrationDatabaseFixture(async () => {
        const req = await initialIdentityRequest();
        const original = req.session;
        const before = JSON.stringify(original);
        const username = `First guest ${randomUUID().slice(0, 8)}`;
        expect(await readStoredSession(req.sessionStore, req.sessionID)).toBeUndefined();

        const committed = await userController.registerGuestWithSession(username, undefined, req, atomicGuestOptions(req));
        const reply = JSON.parse(committed.result.json) as IdentityResultContract;
        const stored = await readStoredSession(req.sessionStore, req.sessionID);
        expect(stored?.auth.guest?.username).toBe(username);
        expect(stored?.profile?.name).toBe(username);
        expect(reply.session).toMatchObject({kind: 'guest', context: stored!.frontendContext,
            csrfToken: stored!.frontendCsrfToken, activeProfile: {id: stored!.profile!.id}});
        expect(req.session).toBe(original);
        expect(JSON.stringify(original)).toBe(before);
        expect(committed.session).not.toBe(original);
    }));

    /** Reject first-completion preparation and verify neither identity rows nor an anonymous Session row escape. */
    it('leaves no anonymous row or identity rows when first guest result preparation fails', withIntegrationDatabaseFixture(async () => {
        const req = await initialIdentityRequest();
        const username = `Rejected first guest ${randomUUID().slice(0, 8)}`;
        const failure = new Error('Controlled first completion failure');
        const options = atomicGuestOptions(req);

        /** Fail before prepared output is available so the first-completion transaction must roll back. */
        function rejectPreparedResult(): never { throw failure; }
        options.prepareResult = rejectPreparedResult;

        await expect(userController.registerGuestWithSession(username, undefined, req, options)).rejects.toBe(failure);
        await expectGuestAbsent(username);
        expect(await readStoredSession(req.sessionStore, req.sessionID)).toBeUndefined();
        expect(req.session.auth).toBeUndefined();
        expect(req.session.frontendContext).toBeUndefined();
    }));

    /**
     * Commit from an existing anonymous Session and inspect the narrowed private receipt and real Guest/Profile
     * linkage.
     */
    it('commits guest, profile and stored identity together with a prevalidated private receipt', withIntegrationDatabaseFixture(async () => {
        const req = await atomicGuestRequest();
        const original = req.session;
        const context = original.frontendContext;
        const username = `Atomic ${randomUUID().slice(0, 8)}`;
        const committed = await userController.registerGuestWithSession(username, undefined, req, atomicGuestOptions(req));
        const reply = JSON.parse(committed.result.json) as IdentityResultContract;
        const stored = await readStoredSession(req.sessionStore, req.sessionID);

        expect(req.session).toBe(original);
        expect(req.session.auth).toBeUndefined();
        expect(stored?.frontendContext).not.toBe(context);
        expect(reply).toMatchObject({emailDelivery: 'not-requested', session: {kind: 'guest', context: stored!.frontendContext,
                activeProfile: {id: stored!.profile!.id, name: username}}});
        expect(committed.result.context).toBe(reply.session.context);
        expect(await userService.getGuestInternal(stored!.auth.guest!.id)).toMatchObject({username, profile: {id: stored!.profile!.id}});
        expect(reply.personalLink).toContain(`/guest/${stored!.auth.guest!.id}/login/`);
        expect(committed.result.json).not.toContain('"token"');
    }));

    /** Invalidate the staged generated reply and verify related-row rollback before Session persistence. */
    it('rolls back both new rows when output validation rejects before session persistence', withIntegrationDatabaseFixture(async () => {
        const req = await atomicGuestRequest();
        const original = JSON.stringify(req.session);
        const username = `Invalid receipt ${randomUUID().slice(0, 8)}`;
        const options = atomicGuestOptions(req);

        /** Remove required staged CSRF evidence before the actual generated guest-reply validator runs. */
        function prepareInvalidResult(staged: Request['session'], personalLink: string) {
            staged.frontendCsrfToken = '';
            return prepareGuestIdentityReplies(req, staged, personalLink);
        }
        options.prepareResult = prepareInvalidResult;

        await expect(userController.registerGuestWithSession(username, undefined, req, options))
            .rejects.toMatchObject({code: 'INTERNAL_ERROR'});
        await expectGuestAbsent(username);
        expect(JSON.stringify(req.session)).toBe(original);
        expect((await readStoredSession(req.sessionStore, req.sessionID))?.frontendContext).toBe(req.apiActor!.context);
    }));

    /**
     * Introduce a staging-only serialization cycle after valid reply preparation and verify store failure rolls back
     * creation.
     */
    it('rolls back guest and profile when the configured store cannot serialize the staged session', withIntegrationDatabaseFixture(async () => {
        const req = await atomicGuestRequest();
        const original = JSON.stringify(req.session);
        const username = `Invalid stored ${randomUUID().slice(0, 8)}`;
        const options = atomicGuestOptions(req);

        /** Prepare valid replies first, then make only the staged store payload unserializable. */
        function prepareUnserializableSession(staged: Request['session'], personalLink: string) {
            const replies = prepareGuestIdentityReplies(req, staged, personalLink);

            // The actual store's JSON writer rejects this cycle after the valid
            // wire replies exist, exercising rollback at persistence preparation.
            Object.defineProperty(staged, 'serializationCycle', {value: staged, enumerable: true});
            return replies;
        }
        options.prepareResult = prepareUnserializableSession;

        await expect(userController.registerGuestWithSession(username, undefined, req, options)).rejects.toBeInstanceOf(TypeError);
        await expectGuestAbsent(username);
        expect(JSON.stringify(req.session)).toBe(original);
        expect((await readStoredSession(req.sessionStore, req.sessionID))?.frontendContext).toBe(req.apiActor!.context);
    }));

    /**
     * Alter actual stored admission evidence and verify each refused state leaves guest/Profile creation absent.
     */
    it.each(['stale', 'expired', 'destroyed', 'missing', 'malformed'] as const)('rejects %s stored admission without creating an identity', withIntegrationDatabaseFixture(async condition => {
        const req = await atomicGuestRequest();
        const username = `Rejected ${condition} ${randomUUID().slice(0, 8)}`;
        const repo = AppDataSource.getRepository(Session);
        if (condition === 'stale') {
            const changed = {...JSON.parse(JSON.stringify(req.session)), frontendContext: 'another-context'};
            await repo.update({id: req.sessionID}, {json: JSON.stringify(changed)});
        } else if (condition === 'expired') await repo.update({id: req.sessionID}, {expiredAt: Date.now() - 1});
        else if (condition === 'destroyed') await repo.softDelete({id: req.sessionID});
        else if (condition === 'missing') await repo.delete({id: req.sessionID});
        else await repo.update({id: req.sessionID}, {json: '{malformed'});

        const operation = userController.registerGuestWithSession(username, undefined, req, atomicGuestOptions(req));
        if (condition === 'malformed') await expect(operation).rejects.toBeInstanceOf(SyntaxError);
        else await expect(operation).rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
        await expectGuestAbsent(username);
        expect(req.session.auth).toBeUndefined();
        expect(req.session.frontendContext).toBe(req.apiActor!.context);
    }));

    /**
     * Adopt a completed guest receipt after a later stored actor and ensure save acknowledges instead of rewriting
     * old authority.
     */
    it('retains the committed guest receipt and never resaves over a later session actor', withIntegrationDatabaseFixture(async () => {
        const req = await atomicGuestRequest();
        const username = `Final commit ${randomUUID().slice(0, 8)}`;
        const committed = await userController.registerGuestWithSession(username, undefined, req, atomicGuestOptions(req));
        const completed = JSON.parse(committed.result.json) as IdentityResultContract;
        const later = {...JSON.parse(JSON.stringify(req.session)), frontendContext: 'later-actor-context'};
        await AppDataSource.getRepository(Session).update({id: req.sessionID}, {json: JSON.stringify(later)});

        // The adapter adopts this exact receipt only after commit. Express uses
        // its nonenumerable save acknowledgement rather than a second DB write.
        req.session = committed.session;
        await persistSession(req.session);
        expect(Object.keys(req.session)).not.toContain('save');
        expect((await readStoredSession(req.sessionStore, req.sessionID))?.frontendContext).toBe('later-actor-context');
        expect(completed.session.context).not.toBe('later-actor-context');
        expect(await AppDataSource.getRepository(Guest).countBy({username})).toBe(1);
    }));

    /**
     * Hold creation during reply preparation, queue a real second Session writer and observe that writer after the
     * creation commit.
     */
    it('serializes a later identity write behind guest creation until its atomic commit', withIntegrationDatabaseFixture(async () => {
        const req = await atomicGuestRequest();
        const username = `Locked identity ${randomUUID().slice(0, 8)}`;
        const options = atomicGuestOptions(req);
        let enterPreparation!: TestVoidCallback;
        let releasePreparation!: TestVoidCallback;
        const entered = new Promise<void>(function captureEntry(resolve) { enterPreparation = resolve; });
        const released = new Promise<void>(function captureRelease(resolve) { releasePreparation = resolve; });

        /** Prepare valid guest replies while holding the transaction until the competing update is requested. */
        async function prepareUnderLock(staged: Request['session'], personalLink: string) {
            const results = prepareGuestIdentityReplies(req, staged, personalLink);
            enterPreparation();
            await released;
            return results;
        }
        options.prepareResult = prepareUnderLock;

        const registering = userController.registerGuestWithSession(username, undefined, req, options);
        const writer = AppDataSource.createQueryRunner();
        let changing: ReturnType<typeof writer.manager.update> | undefined;
        try {
            await Promise.race([entered, registering.then(() => {
                throw new Error('Guest registration completed before its preparation callback');
            })]);
            await writer.connect();
            await writer.startTransaction();
            const later = {...JSON.parse(JSON.stringify(req.session)), frontendContext: 'queued-later-context'};
            changing = writer.manager.update(Session, {id: req.sessionID}, {json: JSON.stringify(later)});
            void changing.catch(() => undefined);

            // This real second transaction targets the row still locked by
            // registration. Release output preparation so creation can commit.
            releasePreparation();
            const committed = await registering;
            await changing;
            await writer.commitTransaction();
            expect(JSON.parse(committed.result.json).session.kind).toBe('guest');
            expect((await readStoredSession(req.sessionStore, req.sessionID))?.frontendContext).toBe('queued-later-context');
            expect(await AppDataSource.getRepository(Guest).countBy({username})).toBe(1);
        } finally {
            releasePreparation();
            try {
                await Promise.allSettled(changing ? [registering, changing] : [registering]);
            } finally {
                try { if (writer.isTransactionActive) await writer.rollbackTransaction(); }
                finally { await writer.release(); }
            }
        }
    }));

    /** Keep the real recipient validator active and verify its failure rolls back the newly prepared identity. */
    it('rolls back before commit when the actual guest-mail renderer rejects its recipient', withIntegrationDatabaseFixture(async () => {
        const req = await atomicGuestRequest();
        const username = '  \r\n  ';
        await expect(userController.registerGuestWithSession(username, 'invalid-recipient@example.test', req, atomicGuestOptions(req)))
            .rejects.toThrow('recipients require a name');
        await expectGuestAbsent(username);
        expect(req.session.auth).toBeUndefined();
        expect((await readStoredSession(req.sessionStore, req.sessionID))?.frontendContext).toBe(req.apiActor!.context);
    }));

    /**
     * Keep recipient/template preparation real and compare committed creation under both controlled postcommit SMTP
     * outcomes.
     */
    it.each([true, false])('keeps committed creation when prepared SMTP acceptance is %s', withIntegrationDatabaseFixture(async accepted => {
        const req = await atomicGuestRequest();
        const username = `Mail receipt ${randomUUID().slice(0, 8)}`;
        const render = emailOwner.prepareGuestLinkEmail;
        const deliver = vi.fn().mockResolvedValue(accepted);
        const prepared = vi.spyOn(emailOwner, 'prepareGuestLinkEmail').mockImplementation(function prepareMail(recipient, link) {

            // Keep actual recipient/template preparation; replace only the opaque
            // external SMTP delivery boundary after the transaction has committed.
            render(recipient, link);
            return {deliver};
        });
        try {
            const committed = await userController.registerGuestWithSession(username, 'atomic-guest@example.test', req, atomicGuestOptions(req));
            const result = JSON.parse(committed.result.json) as IdentityResultContract;
            expect(result.emailDelivery).toBe(accepted ? 'sent' : 'failed');
            expect(result.personalLink).toBeTruthy();
            expect(result.session.kind).toBe('guest');
            expect(await AppDataSource.getRepository(Guest).countBy({username})).toBe(1);
            expect(deliver).toHaveBeenCalledOnce();
            expect(prepared).toHaveBeenCalledOnce();
        } finally { prepared.mockRestore(); }
    }));
});

/**
 * Keep account registration actor-preserving while committing account, default Profile and activation capability
 * together.
 */
describe('atomic versioned account registration', () => {

    /** Complete first signup, verify real lookup/hash behavior and retain an unpersisted anonymous candidate. */
    it('commits first account signup without initializing or persisting an anonymous session', withIntegrationDatabaseFixture(async () => {
        const req = await initialIdentityRequest();
        const original = JSON.stringify(req.session);
        const username = `first-account-${randomUUID().slice(0, 8)}`;
        const {prepared, deliver} = preparedMailDelivery(true);
        try {
            const committed = await userController.registerUserWithSession(accountRegistrationInput(username), req, atomicAccountOptions(req));
            expect(JSON.parse(committed.result.json)).toEqual({changed: true, emailDelivery: 'sent'});
            const account = await AppDataSource.getRepository(User).findOneOrFail({where: {username}, relations: {profiles: true}});
            expect(account.profiles).toHaveLength(1);
            expect(account.activationToken).toBeTruthy();
            expect(Boolean(account.isActive)).toBe(false);
            expect(account.profiles[0]).toMatchObject({name: username, defaultForOwner: true});
            expect((await userService.getUserByUsername(username))?.id).toBe(account.id);
            expect(await userService.getUserByEmail(account.email!)).toMatchObject({id: account.id, username});
            for (const lookup of [username, account.email!, account.id]) {
                expect((await userService.findUserByNameOrEmail(lookup))?.id).toBe(account.id);
            }
            expect(await userService.verifyPassword(account.id, 'registration-secret')).toBe(true);
            expect(await userService.verifyPassword(account.id, 'wrong-secret')).toBe(false);
            expect(await readStoredSession(req.sessionStore, req.sessionID)).toBeUndefined();
            expect(JSON.stringify(req.session)).toBe(original);
            expect(committed.result.context).toBeUndefined();
            expect(deliver).toHaveBeenCalledOnce();
        } finally { prepared.mockRestore(); }
    }));

    /**
     * Compare SMTP outcomes after account/Profile/capability commit without changing the previously admitted actor.
     */
    it.each([true, false])('commits account/profile/activation together and reports SMTP acceptance %s without changing actor', withIntegrationDatabaseFixture(async accepted => {
        const req = await atomicGuestRequest();
        const original = req.session;
        const originalJson = JSON.stringify(original);
        const username = `atomic-account-${randomUUID().slice(0, 8)}`;
        const {prepared, deliver} = preparedMailDelivery(accepted);
        try {
            const committed = await userController.registerUserWithSession(accountRegistrationInput(username), req, atomicAccountOptions(req));
            const result = JSON.parse(committed.result.json) as RegistrationResultContract;
            const account = await AppDataSource.getRepository(User).findOneOrFail({where: {username}, relations: {profiles: true}});

            // This established tinyint column hydrates as 0/1 in the MariaDB
            // driver; test its business meaning without changing native metadata.
            expect(Boolean(account.isActive)).toBe(false);
            expect(account).toMatchObject({profiles: [{name: username, defaultForOwner: true}]});
            expect(account.activationToken).toBeTruthy();
            expect(account.activationTokenExpiration!.getTime()).toBeGreaterThan(Date.now());
            expect(result).toEqual({changed: true, emailDelivery: accepted ? 'sent' : 'failed'});
            expect(committed.result.context).toBe(req.apiActor!.context);
            expect(committed.result.json).not.toContain(account.activationToken!);
            expect(committed.result.json).not.toContain('activationToken');
            expect(req.session).toBe(original);
            expect(JSON.stringify(req.session)).toBe(originalJson);
            expect((await readStoredSession(req.sessionStore, req.sessionID))?.frontendContext).toBe(req.apiActor!.context);
            expect(deliver).toHaveBeenCalledOnce();
            expect(prepared).toHaveBeenCalledOnce();
        } finally { prepared.mockRestore(); }
    }));

    /**
     * Invalidate the generated registration acknowledgement and verify related rows, mail delivery and Session state
     * remain uncommitted.
     */
    it('rolls back account, default profile and activation token when its generated completion is invalid', withIntegrationDatabaseFixture(async () => {
        const req = await atomicGuestRequest();
        const originalJson = JSON.stringify(req.session);
        const username = `invalid-account-${randomUUID().slice(0, 8)}`;
        const {prepared, deliver} = preparedMailDelivery(true);
        const options = atomicAccountOptions(req);

        /**
         * Run normal variant preparation, then fail the generated registration validator before its result can
         * commit.
         */
        function prepareInvalidResult() {

            // Exercise the production generated validator after record/token
            // preparation, without substituting DBAL or transaction behavior.
            const replies = prepareAccountRegistrationReplies(req);
            const malformed = {changed: 'yes'} as unknown as RegistrationResultContract;
            const invalid = prepareValidatedJson(req, 'registerAccount', 200, malformed);
            return {...replies, sent: invalid};
        }
        options.prepareResult = prepareInvalidResult;
        try {
            await expect(userController.registerUserWithSession(accountRegistrationInput(username), req, options))
                .rejects.toMatchObject({code: 'INTERNAL_ERROR'});
            expect(await AppDataSource.getRepository(User).countBy({username})).toBe(0);
            expect(await AppDataSource.getRepository(Profile).countBy({name: username})).toBe(0);
            expect(JSON.stringify(req.session)).toBe(originalJson);
            expect((await readStoredSession(req.sessionStore, req.sessionID))?.frontendContext).toBe(req.apiActor!.context);
            expect(deliver).not.toHaveBeenCalled();
        } finally { prepared.mockRestore(); }
    }));

    /** Reject the real activation recipient renderer and verify registration rows are rolled back. */
    it('rolls back the prepared account and token when the actual activation renderer rejects its recipient', withIntegrationDatabaseFixture(async () => {
        const req = await atomicGuestRequest();
        const username = `invalid-mail-${randomUUID().slice(0, 8)}`;
        const input = {...accountRegistrationInput(username), email: '   '};
        await expect(userController.registerUserWithSession(input, req, atomicAccountOptions(req)))
            .rejects.toThrow('recipients require a name and an address');
        expect(await AppDataSource.getRepository(User).countBy({username})).toBe(0);
        expect(await AppDataSource.getRepository(Profile).countBy({name: username})).toBe(0);
        expect(req.session.auth).toBeUndefined();
    }));

    /**
     * Replace the stored generation before signup and refuse it before allocating identity rows or preparing
     * activation mail.
     */
    it('rejects a later stored actor before allocating an account or preparing activation mail', withIntegrationDatabaseFixture(async () => {
        const req = await atomicGuestRequest();
        const username = `stale-account-${randomUUID().slice(0, 8)}`;
        const later = {...JSON.parse(JSON.stringify(req.session)), frontendContext: 'later-account-context'};
        await AppDataSource.getRepository(Session).update({id: req.sessionID}, {json: JSON.stringify(later)});
        const {prepared, deliver} = preparedMailDelivery(true);
        try {
            await expect(userController.registerUserWithSession(accountRegistrationInput(username), req, atomicAccountOptions(req)))
                .rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
            expect(await AppDataSource.getRepository(User).countBy({username})).toBe(0);
            expect(await AppDataSource.getRepository(Profile).countBy({name: username})).toBe(0);
            expect(prepared).not.toHaveBeenCalled();
            expect(deliver).not.toHaveBeenCalled();
        } finally { prepared.mockRestore(); }
    }));
});

/** Consume activation capabilities with required reply preparation and optional document-feedback persistence. */
describe('atomic frontend activation completion', () => {

    /**
     * Persist staged activation feedback with capability consumption, then acknowledge the old completed Session
     * after a later actor.
     */
    it('consumes its token with a prevalidated receipt and staged document feedback without a later session save', withIntegrationDatabaseFixture(async () => {
        const {id} = await registerLocalAccount('atomic-activation');
        const token = await userService.generateActivationToken(id);
        expect((await userService.verifyActivationToken(token))?.id).toBe(id);
        const req = await atomicGuestRequest();
        const original = req.session;
        const options = activationOptions(req, true);

        /** Add document-adapter feedback only to isolated staging and validate the ordinary activation receipt. */
        function prepareDocumentCompletion(staged: Request['session']) {

            // The document adapter writes this same connect-flash shape only on
            // isolated staging; private activation tokens never enter feedback.
            Object.defineProperty(staged, 'flash', {value: {'frontend': ['auth.activated']}, enumerable: true});
            return prepareValidatedJson(req, 'activateIdentity', 200, {changed: true});
        }
        options.prepareResult = prepareDocumentCompletion;
        const committed = await userController.activateAccountWithSession(token, req, options);
        expect(JSON.parse(committed.result.json)).toEqual({changed: true});
        expect(committed.result.json).not.toContain(token);
        expect(req.session).toBe(original);
        expect(JSON.stringify(original)).not.toContain('auth.activated');
        const user = await AppDataSource.getRepository(User).findOneByOrFail({id});
        expect(Boolean(user.isActive)).toBe(true);
        expect(user).toMatchObject({activationToken: null, activationTokenExpiration: null});
        expect(await userService.verifyActivationToken(token)).toBeNull();
        expect(JSON.stringify(await readStoredSession(req.sessionStore, req.sessionID))).toContain('auth.activated');

        // A later actor remains authoritative even when Express acknowledges this
        // older completed document response after the activation transaction.
        const later = {...JSON.parse(JSON.stringify(original)), frontendContext: 'later-activation-actor'};
        await AppDataSource.getRepository(Session).update({id: req.sessionID}, {json: JSON.stringify(later)});
        req.session = committed.session;
        await persistSession(req.session);
        expect((await readStoredSession(req.sessionStore, req.sessionID))?.frontendContext).toBe('later-activation-actor');
    }));

    /**
     * Fail staged document serialization and retain the usable activation capability and prior Session authority.
     */
    it('retains the usable activation token when staged document serialization fails', withIntegrationDatabaseFixture(async () => {
        const {id} = await registerLocalAccount('rolled-back-activation');
        const token = await userService.generateActivationToken(id);
        const req = await atomicGuestRequest();
        const originalJson = JSON.stringify(req.session);
        const options = activationOptions(req, true);

        /** Prepare a valid reply but introduce a staging-only cycle before required document persistence. */
        function prepareUnserializableCompletion(staged: Request['session']) {
            const reply = prepareValidatedJson(req, 'activateIdentity', 200, {changed: true});
            Object.defineProperty(staged, 'serializationCycle', {value: staged, enumerable: true});
            return reply;
        }
        options.prepareResult = prepareUnserializableCompletion;
        await expect(userController.activateAccountWithSession(token, req, options)).rejects.toBeInstanceOf(TypeError);
        const retained = await userService.verifyActivationToken(token);
        expect(retained?.id).toBe(id);
        expect(Boolean(retained?.isActive)).toBe(false);
        expect(JSON.stringify(req.session)).toBe(originalJson);
        expect((await readStoredSession(req.sessionStore, req.sessionID))?.frontendContext).toBe(req.apiActor!.context);
    }));

    /** Enter two real Sessions concurrently and verify exactly one activation consumes the account capability. */
    it('allows only one activation when two independently admitted sessions consume the same token', withIntegrationDatabaseFixture(async () => {
        const {id} = await registerLocalAccount('concurrent-activation');
        const token = await userService.generateActivationToken(id);
        const first = await atomicGuestRequest();
        const second = await atomicGuestRequest();
        const outcomes = await Promise.allSettled([
            userController.activateAccountWithSession(token, first, activationOptions(first)),
            userController.activateAccountWithSession(token, second, activationOptions(second)),
        ]);
        const confirmed = outcomes.filter(result => result.status === 'fulfilled');
        const rejected = outcomes.find(result => result.status === 'rejected');
        expect(confirmed).toHaveLength(1);
        expect(rejected?.status === 'rejected' && rejected.reason).toMatchObject({cause: 'TOKEN_INVALID'});
        expect(await userService.verifyActivationToken(token)).toBeNull();
        expect(Boolean((await AppDataSource.getRepository(User).findOneByOrFail({id})).isActive)).toBe(true);
        expect(first.session.auth).toBeUndefined();
        expect(second.session.auth).toBeUndefined();
    }));
});

/** Exercise account login, Guest login and Profile selection through their existing staged completion adapters. */
describe('atomic ordinary frontend identity completion', () => {

    /**
     * Reject bad credentials without a bootstrap row, then create the first stored account Session from successful
     * completion.
     */
    it('creates its first account session only after credentials and prepared identity completion succeed', withIntegrationDatabaseFixture(async () => {
        const account = await registerLocalAccount('first-account-login');
        await userService.activateUser(account.id);
        const req = await initialIdentityRequest();
        const original = JSON.stringify(req.session);

        /** Prepare the first login’s generated identity projection from staging. */
        function prepareResult(staged: Request['session']) {
            return prepareIdentityReply(req, staged, 'loginIdentity');
        }
        const options: IdentityCompletionOptions<PreparedApiJsonResponse> = {context: null, prepareResult};

        // A rejected explicit action must not leave an anonymous bootstrap row.
        await expect(userController.loginUserWithSession({username: account.username, password: 'incorrect'}, req, options)).rejects.toBeDefined();
        expect(await readStoredSession(req.sessionStore, req.sessionID)).toBeUndefined();
        expect(JSON.stringify(req.session)).toBe(original);

        const committed = await userController.loginUserWithSession({username: account.username, password: 'initial-secret'}, req, options);
        const stored = await readStoredSession(req.sessionStore, req.sessionID);
        expect(stored?.auth.user?.id).toBe(account.id);
        expect(JSON.parse(committed.result.json).session).toMatchObject({kind: 'account',
            context: stored!.frontendContext, csrfToken: stored!.frontendCsrfToken});
        expect(JSON.stringify(req.session)).toBe(original);
    }));

    /**
     * Admit a read-only legacy context and verify explicit Profile selection writes a new stored generation only on
     * completion.
     */
    it('accepts a validated legacy context under the lock and rotates ordinary stored metadata on profile selection', withIntegrationDatabaseFixture(async () => {
        const {req, run, options} = await ordinaryIdentityFixture('profile');
        delete req.session.frontendContext;
        delete req.session.frontendCsrfToken;
        await persistSession(req.session);
        req.apiActor = undefined;
        const actor = await captureApiActor(req);
        expect(actor.context).toBeTruthy();
        expect(req.session.frontendContext).toBeUndefined();

        const committed = await run({...options, context: actor.context});
        const stored = await readStoredSession(req.sessionStore, req.sessionID);
        expect(stored?.frontendContext).toBeTruthy();
        expect(stored?.frontendContext).not.toBe(actor.context);
        expect(JSON.parse(committed.result.json).session.context).toBe(stored!.frontendContext);
        expect(req.session.frontendContext).toBeUndefined();
    }));

    /**
     * Invalidate each adapter’s generated reply after its deferred inner save and verify request and stored
     * authority remain unchanged.
     */
    it.each(['account', 'guest', 'profile'] as const)('rolls back %s authority when its generated completion rejects after inner deferred save', withIntegrationDatabaseFixture(async kind => {
        const {req, options, run, operation} = await ordinaryIdentityFixture(kind);
        const original = req.session;
        const originalJson = JSON.stringify(original);

        /**
         * Make staged output invalid after the adapter’s deferred save so preparation must refuse the transaction.
         */
        function rejectGeneratedCompletion(staged: Request['session']) {

            // Existing controller logic has already called persistSession on
            // isolated staging. That inner save must not write before validation.
            staged.frontendCsrfToken = '';
            return prepareIdentityReply(req, staged, operation);
        }
        options.prepareResult = rejectGeneratedCompletion;
        await expect(run()).rejects.toMatchObject({code: 'INTERNAL_ERROR'});
        expect(req.session).toBe(original);
        expect(JSON.stringify(req.session)).toBe(originalJson);
        const stored = await readStoredSession(req.sessionStore, req.sessionID);
        expect(stored?.frontendContext).toBe(original.frontendContext);
        expect(stored?.profile?.id).toBe(original.profile?.id);
        expect(stored?.auth?.user?.id).toBe(original.auth?.user?.id);
        expect(stored?.auth?.guest?.id).toBe(original.auth?.guest?.id);
    }));

    /**
     * Inspect each committed identity reply, then ensure acknowledgement of that receipt cannot overwrite a later
     * stored actor.
     */
    it.each(['account', 'guest', 'profile'] as const)('returns prepared %s confirmation without overwriting a later actor', withIntegrationDatabaseFixture(async kind => {
        const {req, run} = await ordinaryIdentityFixture(kind);
        const original = req.session;
        const committed = await run();
        const reply = JSON.parse(committed.result.json) as IdentityResultContract;
        expect(reply).toMatchObject({session: {kind: kind === 'guest' ? 'guest' : 'account'}, personalLink: null, redirect: null});
        expect(reply.session.context).not.toBe(original.frontendContext);
        expect(committed.result.context).toBe(reply.session.context);
        expect(req.session).toBe(original);
        expect((await readStoredSession(req.sessionStore, req.sessionID))?.frontendContext).toBe(reply.session.context);

        const later = {...JSON.parse(JSON.stringify(original)), frontendContext: `later-${kind}-actor`};
        await AppDataSource.getRepository(Session).update({id: req.sessionID}, {json: JSON.stringify(later)});
        req.session = committed.session;
        await persistSession(req.session);
        expect((await readStoredSession(req.sessionStore, req.sessionID))?.frontendContext).toBe(`later-${kind}-actor`);
        expect(JSON.parse(committed.result.json).session.context).toBe(reply.session.context);
    }));

    /**
     * Retain inactive-login activation resend/token behavior even though login rejects and no identity reply
     * prepares.
     */
    it('preserves inactive-login activation resend before rejection without rolling its token back or mutating authority', withIntegrationDatabaseFixture(async () => {
        const account = await registerLocalAccount('ordinary-inactive');
        const req = await atomicGuestRequest();
        const originalJson = JSON.stringify(req.session);
        const prepareResult = vi.fn();
        const sent = vi.spyOn(email, 'sendActivationEmail').mockImplementation(async function acceptPreparedNativeMail(recipient, link) {

            // Keep actual template/recipient preparation; suppress only external
            // delivery so this known native rejection sends no real email.
            emailOwner.prepareActivationEmail(recipient, link);
        });
        try {
            await expect(userController.loginUserWithSession({username: account.username, password: 'initial-secret'}, req,
                {frontend: true, context: req.apiActor!.context, prepareResult})).rejects.toMatchObject({cause: 'ACTIVATION_RESENT'});
            const link = new URL(sent.mock.calls[0][1]);
            const token = link.pathname.split('/').at(-1)!;
            expect(await userService.verifyActivationToken(token)).toMatchObject({id: account.id});
            expect(prepareResult).not.toHaveBeenCalled();
            expect(JSON.stringify(req.session)).toBe(originalJson);
            expect((await readStoredSession(req.sessionStore, req.sessionID))?.frontendContext).toBe(req.apiActor!.context);
        } finally { sent.mockRestore(); }
    }));
});

/** Keep ordinary local logout atomic and separate from provider-bearing sign-out. */
describe('atomic ordinary frontend logout completion', () => {

    /**
     * Commit anonymous staging and its receipt for each local owner kind, then acknowledge it after a later stored
     * actor.
     */
    it.each(['account', 'guest'] as const)('commits anonymous %s logout and its prepared receipt without a later actor resave', withIntegrationDatabaseFixture(async kind => {
        const {req, options} = await compatibleLogoutFixture(kind);
        const original = req.session;
        const committed = await userController.logoutUserWithSession(req, options);
        const reply = JSON.parse(committed.result.json) as IdentityResultContract;
        expect(reply).toMatchObject({session: {kind: 'anonymous', activeProfile: null, profiles: []}, personalLink: null, redirect: null});
        expect(reply.session.context).not.toBe(original.frontendContext);
        expect(reply.session.csrfToken).not.toBe(original.frontendCsrfToken);
        expect(req.session).toBe(original);
        expect(original.auth?.[kind === 'account' ? 'user' : 'guest']).toBeTruthy();
        const stored = await readStoredSession(req.sessionStore, req.sessionID);
        expect(stored?.frontendContext).toBe(reply.session.context);
        expect(stored?.auth).toBeUndefined();
        expect(stored?.profile).toBeUndefined();
        expect(stored?.tokens).toBeUndefined();
        expect(stored?.frontendAuthReturn).toBeUndefined();

        // A later admitted identity remains authoritative. Adopting this completed
        // logout acknowledges its stored write rather than saving its old JSON again.
        const later = {...JSON.parse(JSON.stringify(original)), frontendContext: `later-${kind}-after-logout`};
        await AppDataSource.getRepository(Session).update({id: req.sessionID}, {json: JSON.stringify(later)});
        req.session = committed.session;
        await persistSession(req.session);
        expect((await readStoredSession(req.sessionStore, req.sessionID))?.frontendContext).toBe(later.frontendContext);
        expect(JSON.parse(committed.result.json).session.context).toBe(reply.session.context);
    }));

    /**
     * Invalidate the anonymous generated reply and retain local identity, return destination and stored generation.
     */
    it('rolls back ordinary logout when its generated response cannot prepare', withIntegrationDatabaseFixture(async () => {
        const {req, options} = await compatibleLogoutFixture('account');
        const original = req.session;
        const originalJson = JSON.stringify(original);

        /** Remove required anonymous CSRF evidence before generated logout reply preparation. */
        function rejectCompletion(staged: Request['session']) {

            // The retained API requires a complete anonymous projection before
            // the stored actor changes; the retired document adapter is not exercised.
            staged.frontendCsrfToken = '';
            return prepareIdentityReply(req, staged, 'logoutIdentity');
        }
        options.prepareResult = rejectCompletion;
        await expect(userController.logoutUserWithSession(req, options)).rejects.toMatchObject({code: 'INTERNAL_ERROR'});

        expect(req.session).toBe(original);
        expect(JSON.stringify(req.session)).toBe(originalJson);
        const stored = await readStoredSession(req.sessionStore, req.sessionID);
        expect(stored?.auth?.user?.id).toBe(original.auth?.user?.id);
        expect(stored?.profile?.id).toBe(original.profile?.id);
        expect(stored?.frontendContext).toBe(original.frontendContext);
        expect(stored?.frontendCsrfToken).toBe(original.frontendCsrfToken);
        expect(stored?.frontendAuthReturn).toBe(original.frontendAuthReturn);
        expect(JSON.stringify(stored)).not.toContain('auth.logoutDone');
    }));

    /**
     * Store a later Guest before logout and verify the stale request cannot mutate authority or prepare a result.
     */
    it('rejects stale ordinary logout before mutating request authority or a later stored guest', withIntegrationDatabaseFixture(async () => {
        const {req, options} = await compatibleLogoutFixture('account');
        const originalJson = JSON.stringify(req.session);
        const guest = await userService.createGuest(`Later logout actor ${randomUUID().slice(0, 8)}`);
        const later = {...JSON.parse(originalJson), auth: {guest}, profile: guest.profile,
            frontendContext: 'later-guest-before-logout'};
        await AppDataSource.getRepository(Session).update({id: req.sessionID}, {json: JSON.stringify(later)});
        const prepare = vi.fn(options.prepareResult);
        options.prepareResult = prepare;

        await expect(userController.logoutUserWithSession(req, options)).rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
        expect(prepare).not.toHaveBeenCalled();
        expect(JSON.stringify(req.session)).toBe(originalJson);
        const stored = await readStoredSession(req.sessionStore, req.sessionID);
        expect(stored?.frontendContext).toBe(later.frontendContext);
        expect(stored?.auth?.guest?.id).toBe(guest.id);
        expect(stored?.profile?.id).toBe(guest.profile.id);
    }));

    /**
     * Add provider evidence only to the stored Session and verify the locked ordinary-logout path refuses before
     * provider access.
     */
    it.each([
        {name: 'empty', kind: 'account', tokens: {}},
        {name: 'populated', kind: 'guest', tokens: {access_token: 'provider-fixture', token_type: 'Bearer'}},
    ] as const)('rejects fresh $name provider tokens without provider requests or completion', withIntegrationDatabaseFixture(async fixture => {
        const {req, options} = await ordinaryLogoutFixture(fixture.kind);
        const originalJson = JSON.stringify(req.session);
        const storedProvider = {...JSON.parse(originalJson), tokens: fixture.tokens};

        // The earlier request remains token-free. This actual stored evidence
        // proves the wrapper repeats classification under its Session lock.
        await AppDataSource.getRepository(Session).update({id: req.sessionID}, {json: JSON.stringify(storedProvider)});
        const providerRequest = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected external provider request'));
        const prepare = vi.fn(options.prepareResult);
        options.prepareResult = prepare;
        try {
            await expect(userController.logoutUserWithSession(req, options)).rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
            expect(providerRequest).not.toHaveBeenCalled();
            expect(prepare).not.toHaveBeenCalled();
            expect(JSON.stringify(req.session)).toBe(originalJson);
            const stored = await readStoredSession(req.sessionStore, req.sessionID);
            expect(stored?.tokens).toEqual(fixture.tokens);
            expect(stored?.frontendContext).toBe(req.apiActor!.context);
            expect(stored?.profile?.id).toBe(req.session.profile?.id);
        } finally { providerRequest.mockRestore(); }
    }));
});

/**
 * Consume reset capabilities with password writes and generated completion in the existing required transaction.
 */
describe('atomic frontend password-reset consumption', () => {

    /**
     * Race two independently admitted Sessions and verify only the winning replacement password and capability
     * consumption persist.
     */
    it('allows only one of two independent frontend sessions to consume a reset token and write its password', withIntegrationDatabaseFixture(async () => {
        const account = await registerLocalAccount('concurrent-reset');
        const token = await userService.generatePasswordResetToken(account.username);
        const first = await atomicGuestRequest();
        const second = await atomicGuestRequest();

        /** Bind each independent reset actor to its own generated acknowledgement. */
        function options(req: Request): IdentityCompletionOptions<PreparedApiJsonResponse> {
            function prepareResult() {
                return prepareValidatedJson(req, 'resetAccountPassword', 200, {changed: true});
            }
            return {context: req.apiActor!.context, prepareResult};
        }
        const passwords = ['first-reset-secret', 'second-reset-secret'];
        const outcomes = await Promise.allSettled([
            userController.resetPasswordWithSession(token, {password: passwords[0], confirmPassword: passwords[0]}, first, options(first)),
            userController.resetPasswordWithSession(token, {password: passwords[1], confirmPassword: passwords[1]}, second, options(second)),
        ]);
        const winner = outcomes.findIndex(result => result.status === 'fulfilled');
        expect(outcomes.filter(result => result.status === 'fulfilled')).toHaveLength(1);
        const rejected = outcomes.find(result => result.status === 'rejected');
        expect(rejected?.status === 'rejected' && rejected.reason).toMatchObject({cause: 'TOKEN_INVALID'});
        expect(await userService.verifyPassword(account.id, passwords[winner])).toBe(true);
        expect(await userService.verifyPassword(account.id, passwords[1 - winner])).toBe(false);
        expect(await userService.verifyPasswordResetToken(token)).toBeNull();
        expect(first.session.auth).toBeUndefined();
        expect(second.session.auth).toBeUndefined();
    }));

    /**
     * Fail output serialization after generated field validation and verify the old password and reset capability
     * survive.
     */
    it('rolls back password and token consumption when the actual API completion cannot serialize', withIntegrationDatabaseFixture(async () => {
        const account = await registerLocalAccount('serialization-failed-reset');
        const token = await userService.generatePasswordResetToken(account.username);
        const req = await atomicGuestRequest();
        const originalJson = JSON.stringify(req.session);
        const response = preparedResponse();

        /**
         * Introduce a non-enumerable serializer fault after constructing an otherwise valid generated mutation
         * reply.
         */
        function prepareInvalidReply() {
            const result: MutationResultContract = {changed: true};

            // The real generated validator admits the ordinary wire fields. A
            // non-enumerable serializer fault then proves output preparation still
            // precedes password/token commit without mocking persistence or locks.
            Object.defineProperty(result, 'toJSON', {value: function rejectSerialization(): never {
                    throw new TypeError('Reset completion serialization failed');
                }});
            return prepareValidatedJson(req, 'resetAccountPassword', 200, result);
        }

        // Capture only the error so an unexpected fulfilled receipt cannot print
        // its private capability URL in the assertion output.
        let preparationFailure: unknown;
        try {
            const completed = await userController.resetPasswordWithSession(token, {password: 'uncommitted-secret', confirmPassword: 'uncommitted-secret'}, req,
                {context: req.apiActor!.context, prepareResult: prepareInvalidReply});

            // Use the route's actual delivery boundary if an unexpected receipt
            // escapes. The no-response assertion must observe this operation.
            sendPreparedJson(req, response.res, completed.result);
        } catch (failure) { preparationFailure = failure; }
        expect(preparationFailure).toBeInstanceOf(TypeError);
        expect(await userService.verifyPassword(account.id, 'initial-secret')).toBe(true);
        expect(await userService.verifyPasswordResetToken(token)).toMatchObject({id: account.id});
        expect(JSON.stringify(req.session)).toBe(originalJson);
        expect(response.body).toBeNull();
    }));

    /**
     * Commit the reset without unchanged-actor Session writes and deliver its prepared reply after a later actor is
     * stored.
     */
    it('prepares the API success receipt without unchanged session writes or later actor resaves', withIntegrationDatabaseFixture(async () => {
        const account = await registerLocalAccount('prepared-reset-reply');
        const token = await userService.generatePasswordResetToken(account.username);
        expect((await userService.verifyPasswordResetToken(token))?.id).toBe(account.id);
        await expect(userController.checkPasswordForgotToken(token)).resolves.toBeUndefined();
        await expect(userController.checkPasswordForgotToken(token)).resolves.toBeUndefined();
        const req = await atomicGuestRequest();
        const original = req.session;
        const before = await AppDataSource.getRepository(Session).findOneByOrFail({id: req.sessionID});
        const response = preparedResponse();

        /** Prepare the real reset acknowledgement without sending it during the transaction. */
        function prepareReply() {
            return prepareValidatedJson(req, 'resetAccountPassword', 200, {changed: true});
        }
        const committed = await userController.resetPasswordWithSession(token,
            {password: 'confirmed-reset-secret', confirmPassword: 'confirmed-reset-secret'}, req,
            {context: req.apiActor!.context, prepareResult: prepareReply});
        expect(JSON.parse(committed.result.json)).toEqual({changed: true});
        expect(committed.result.context).toBe(req.apiActor!.context);
        expect(response.body).toBeNull();
        expect(await userService.verifyPassword(account.id, 'confirmed-reset-secret')).toBe(true);
        expect(await userService.verifyPasswordResetToken(token)).toBeNull();
        await expect(userController.checkPasswordForgotToken(token)).rejects.toMatchObject({status: 401, cause: 'TOKEN_INVALID'});
        const after = await AppDataSource.getRepository(Session).findOneByOrFail({id: req.sessionID});
        expect(after.json).toBe(before.json);
        expect(after.expiredAt).toBe(before.expiredAt);

        const later = {...JSON.parse(JSON.stringify(original)), frontendContext: 'later-reset-actor'};
        await AppDataSource.getRepository(Session).update({id: req.sessionID}, {json: JSON.stringify(later)});
        req.session = committed.session;
        await persistSession(req.session);
        sendPreparedJson(req, response.res, committed.result);
        expect(response.statusCode).toBe(200);
        expect(response.body).toBe(committed.result.json);
        expect(response.headers.get('Cache-Control')).toBe('private, no-store');
        expect(response.headers.get('Content-Language')).toBe('en');
        expect(response.headers.get('X-Surveyor-Context')).toBe(committed.result.context);
        expect((await readStoredSession(req.sessionStore, req.sessionID))?.frontendContext).toBe('later-reset-actor');
    }));

    /**
     * Submit mismatched passwords with an invalid token and retain the established mismatch-before-token diagnostic
     * order.
     */
    it('preserves mismatch-before-invalid-token diagnostics at the live completion', withIntegrationDatabaseFixture(async () => {
        const req = await atomicGuestRequest();
        const body = {password: 'first-value', confirmPassword: 'other-value'};

        /** Fail if the mismatch path incorrectly reaches output preparation. */
        function unusedResult(): PreparedApiJsonResponse { throw new Error('Mismatch must precede preparation'); }
        await expect(userController.resetPasswordWithSession('invalid-token', body, req,
            {context: req.apiActor!.context, prepareResult: unusedResult})).rejects.toMatchObject({cause: 'PASSWORD_MISMATCH'});
    }));
});

/** Separate required reset-mail preparation from opaque delivery after capability commit. */
describe('atomic frontend password-reset mail preparation', () => {

    /** Reject lazy SMTP setup before commit and retain the account’s previous reset capability. */
    it('rolls back a known account token when cached SMTP setup fails before commit', withIntegrationDatabaseFixture(async () => {
        const account = await registerLocalAccount('reset-setup-failed');
        const oldToken = await userService.generatePasswordResetToken(account.username);
        const req = await atomicGuestRequest();
        const failedSetup = new Error('Controlled SMTP setup failure');
        const create = vi.spyOn(nodemailer, 'createTransport').mockImplementation(function failSetup(): never { throw failedSetup; });

        /** Validate the generic reset-request acknowledgement before capability replacement commits. */
        function prepareReply() {
            return prepareValidatedJson(req, 'requestPasswordReset', 200, {changed: true});
        }
        try {
            await expect(userController.requestPasswordResetWithSession(account.username, req,
                {context: req.apiActor!.context, prepareResult: prepareReply})).rejects.toBe(failedSetup);
            expect(await userService.verifyPasswordResetToken(oldToken)).toMatchObject({id: account.id});
            expect(create).toHaveBeenCalledOnce();
            expect(req.session.auth).toBeUndefined();
        } finally { create.mockRestore(); }
    }));

    /**
     * Compare unknown-account and postcommit SMTP-refusal receipts while a delivery callback stores a later actor.
     */
    it('keeps identical generic unknown/SMTP-failed receipts and never overwrites a later session actor', withIntegrationDatabaseFixture(async () => {
        const transport = nodemailer.createTransport({streamTransport: true, buffer: true, newline: 'unix'});
        const create = vi.spyOn(nodemailer, 'createTransport').mockReturnValue(transport as unknown as Transporter);
        const send = vi.spyOn(transport, 'sendMail');
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        const account = await registerLocalAccount('reset-smtp-failed');
        const unknown = await atomicGuestRequest();
        const known = await atomicGuestRequest();

        /** Bind the generic reset request to its admitted Session without exposing account existence. */
        function options(req: Request): IdentityCompletionOptions<PreparedApiJsonResponse> {
            function prepareResult() {
                return prepareValidatedJson(req, 'requestPasswordReset', 200, {changed: true});
            }
            return {frontend: true, context: req.apiActor!.context, prepareResult};
        }
        try {
            const absent = await userController.requestPasswordResetWithSession('missing-reset-account', unknown, options(unknown));
            expect(create).not.toHaveBeenCalled();
            expect(send).not.toHaveBeenCalled();

            /** Observe the committed reset token, install a later stored actor and refuse only opaque delivery. */
            send.mockImplementationOnce(async function failDeliveryAfterCommit() {
                const target = await AppDataSource.getRepository(User).findOneByOrFail({id: account.id});
                expect(target.resetToken).toBeTruthy();
                const later = {...JSON.parse(JSON.stringify(known.session)), frontendContext: 'later-reset-mail-actor'};
                await AppDataSource.getRepository(Session).update({id: known.sessionID}, {json: JSON.stringify(later)});
                throw new Error('Controlled SMTP refusal');
            });
            const result = await userController.requestPasswordResetWithSession(account.email, known, options(known));
            expect(result.result.json).toBe(absent.result.json);
            expect(JSON.parse(result.result.json)).toEqual({changed: true});
            expect(result.result.context).toBe(known.apiActor!.context);
            expect(create).toHaveBeenCalledOnce();
            expect(send).toHaveBeenCalledOnce();
            expect((await readStoredSession(known.sessionStore, known.sessionID))?.frontendContext).toBe('later-reset-mail-actor');
            expect(known.session.auth).toBeUndefined();
        } finally { create.mockRestore(); send.mockRestore(); log.mockRestore(); transport.close(); }
    }));

    /**
     * Reject only the returned delivery promise and retain the committed generic receipt and usable reset
     * capability.
     */
    it('retains the committed generic confirmation if the opaque delivery boundary unexpectedly rejects', withIntegrationDatabaseFixture(async () => {
        const account = await registerLocalAccount('reset-opaque-rejection');
        const req = await atomicGuestRequest();
        const prepare = emailOwner.preparePasswordResetEmail;
        const delivery = vi.fn().mockRejectedValue(new Error('Controlled opaque delivery rejection'));

        /** Keep actual reset-mail rendering while replacing the opaque delivery promise. */
        const replacement = vi.spyOn(emailOwner, 'preparePasswordResetEmail').mockImplementation(function prepareCapturedMail(recipient, link) {
            prepare(recipient, link);
            return {deliver: delivery};
        });

        /** Validate the generic acknowledgement before exercising postcommit delivery rejection. */
        function prepareReply() {
            return prepareValidatedJson(req, 'requestPasswordReset', 200, {changed: true});
        }
        try {
            const committed = await userController.requestPasswordResetWithSession(account.username, req,
                {context: req.apiActor!.context, prepareResult: prepareReply});
            expect(JSON.parse(committed.result.json)).toEqual({changed: true});
            const target = await AppDataSource.getRepository(User).findOneByOrFail({id: account.id});
            expect(await userService.verifyPasswordResetToken(target.resetToken!)).toMatchObject({id: account.id});
            expect(delivery).toHaveBeenCalledOnce();
        } finally { replacement.mockRestore(); }
    }));
});

/** Exercise existing local-login, recovery-link and provider-linking policies through real identity records. */
describe('authentication user stories', () => {

    /**
     * Fail only staged identity serialization and verify the original middleware/store Session receives no
     * completion feedback.
     */
    it('preserves the original Session and discards staged completion feedback when identity persistence fails', withIntegrationDatabaseFixture(async () => {
        const {id, username} = await registerLocalAccount('frontend-failed-identity-save');
        await userService.activateUser(id);
        const req = await atomicGuestRequest();
        req.apiActor = undefined;
        await captureApiActor(req);

        /** Prepare the real account result, then fail only the staged store JSON write. */
        function prepareFailingSave(staged: Request['session']): PreparedApiJsonResponse {
            const result = prepareIdentityReply(req, staged, 'loginIdentity');
            Object.defineProperty(staged, 'flash', {value: {
                    'frontend-notice': [JSON.stringify({kind: 'success', messageKey: 'auth.loginDone'})],
                }, enumerable: true});
            Object.defineProperty(staged, 'serializationCycle', {value: staged, enumerable: true});
            return result;
        }
        await expect(userController.loginUserWithSession({username, password: 'initial-secret'}, req,
            {context: req.apiActor!.context, prepareResult: prepareFailingSave})).rejects.toBeInstanceOf(TypeError);

        // Explicit completion staging protects the original middleware Session;
        // ordinary read-only admission never needs to repair or reload it afterward.
        req.apiActor = undefined;
        const reloaded = await sessionView(req);
        expect(reloaded.kind).toBe('anonymous');
        expect(req.session.auth).toBeUndefined();
        expect(JSON.stringify(req.session)).not.toContain('auth.loginDone');
        await persistSession(req.session);
        const stored = await readStoredSession(req.sessionStore, req.sessionID);
        expect(stored?.auth).toBeUndefined();
        expect(JSON.stringify(stored)).not.toContain('auth.loginDone');
    }));

    /** Verify successful credentials cannot authorize replacing a newer stored Session generation. */
    it('rechecks transport admission after credential verification before replacing an identity', withIntegrationDatabaseFixture(async () => {
        const {id, username} = await registerLocalAccount('frontend-stale-login');
        await userService.activateUser(id);
        const req = await atomicGuestRequest();
        const original = JSON.stringify(req.session);

        // Another tab changes the actual stored generation. Credential success
        // cannot replace that newer authority through a stale request snapshot.
        const later = {...JSON.parse(original), frontendContext: 'later-login-context'};
        await AppDataSource.getRepository(Session).update({id: req.sessionID}, {json: JSON.stringify(later)});
        await expect(userController.loginUserWithSession({username, password: 'initial-secret'}, req,
            {context: req.apiActor!.context, prepareResult: staged => prepareIdentityReply(req, staged, 'loginIdentity')}))
            .rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
        expect(JSON.stringify(req.session)).toBe(original);
        expect((await readStoredSession(req.sessionStore, req.sessionID))?.frontendContext).toBe('later-login-context');
    }));

    /**
     * Inspect actual prepared account/Guest links and normalized recovery data while retaining bounded internal
     * return destinations.
     */
    it('uses one controller workflow for frontend account and guest email links with bounded return destinations', withIntegrationDatabaseFixture(async () => {
        const {prepared: activation} = preparedMailDelivery(true);
        const {prepared: reset} = preparedMailDelivery(true, 'preparePasswordResetEmail');
        const {prepared: guestMail} = preparedMailDelivery(true, 'prepareGuestLinkEmail');
        const recovery = vi.spyOn(email, 'sendGuestRecoveryEmail').mockResolvedValue(undefined);
        try {
            const next = '/packing/example?locale=de#items';
            const accountReq = await initialIdentityRequest();
            await userController.registerUserWithSession({username: 'frontend-link-account', displayname: 'Frontend Name',
                email: 'frontend-links@example.test', password: 'registration-secret', password_repeat: 'registration-secret'},
                accountReq, {...atomicAccountOptions(accountReq), next});
            const activateUrl = new URL(activation.mock.calls[0][1]);
            expect(activateUrl.pathname).toMatch(/^\/users\/activate\/[^/]+$/);
            expect(activateUrl.searchParams.get('next')).toBe(next);
            await userController.requestPasswordResetWithSession('frontend-link-account', accountReq,
                {context: accountReq.apiActor!.context, frontend: true, next: '//outside.invalid',
                    prepareResult: () => prepareValidatedJson(accountReq, 'requestPasswordReset', 200, {changed: true})});
            const resetUrl = new URL(reset.mock.calls[0][1]);
            expect(resetUrl.pathname).toMatch(/^\/users\/reset-password\/[^/]+$/);
            expect(resetUrl.searchParams.get('next')).toBe('/users/dashboard');

            const guestReq = await initialIdentityRequest();
            const committed = await userController.registerGuestWithSession('Frontend Guest', '  FRONTEND-GUEST@example.test  ', guestReq,
                {...atomicGuestOptions(guestReq), next});
            const session = committed.session;
            const link = JSON.parse(committed.result.json).personalLink as string;
            expect(session.auth?.guest?.username).toBe('Frontend Guest');
            expect(session.profile?.guestId).toBe(session.auth?.guest?.id);
            expect(session.profile?.name).toBe('Frontend Guest');
            expect((await userService.getGuestByEmail('frontend-guest@example.test')).map(guest => guest.id)).toContain(session.auth!.guest!.id);
            expect(session.frontendContext).toBeTruthy();
            expect(guestMail).toHaveBeenCalledWith({name: 'Frontend Guest', address: 'frontend-guest@example.test'}, link);
            expect(new URL(link).searchParams.get('next')).toBe(next);
            await userController.recoverGuestAccount('frontend-guest@example.test', {frontend: true, next});
            const recovered = recovery.mock.calls[0][1];
            expect(recovered).toHaveLength(1);
            expect(recovered[0].link).toBe(link);
        } finally {
            activation.mockRestore(); reset.mockRestore(); guestMail.mockRestore(); recovery.mockRestore();
        }
    }));

    /**
     * Compare blank-name fallback and whitespace normalization in the stored account, default Profile and prepared
     * recipient.
     */
    it.each([
        ['blank-name-account', '   ', 'blank-name-account'],
        ['spaced-name-account', '  Morgan\r\n  Example  ', 'Morgan Example'],
    ])('normalizes the display name before persisting and emailing account %s', withIntegrationDatabaseFixture(async (username, displayname, expectedName) => {
        const {prepared: activation} = preparedMailDelivery(true);
        try {
            const req = await initialIdentityRequest();
            await userController.registerUserWithSession({
                username, displayname, email: `${username}@example.test`,
                password: 'test-password-1', password_repeat: 'test-password-1',
            }, req, atomicAccountOptions(req));
            const account = (await userService.getUserByUsername(username))!;
            expect(account.name).toBe(expectedName);
            expect(account.profiles[0].name).toBe(expectedName);
            expect(activation).toHaveBeenCalledWith({name: expectedName, address: `${username}@example.test`}, expect.any(String));
        } finally {
            activation.mockRestore();
        }
    }));

    /** Seed a legacy blank saved name and verify password recovery addresses the existing username fallback. */
    it('falls back to an existing account username for password recovery when its stored name is blank', withIntegrationDatabaseFixture(async () => {
        const profile = await persistIntegrationProfile({name: ' \r\n ', username: 'legacy-blank-name', email: 'legacy-name@example.test'});
        const {prepared: recovery} = preparedMailDelivery(true, 'preparePasswordResetEmail');
        try {
            const req = await initialIdentityRequest();
            await userController.requestPasswordResetWithSession(profile.user!.username, req,
                {context: req.apiActor!.context, prepareResult: () => prepareValidatedJson(req, 'requestPasswordReset', 200, {changed: true})});
            expect(recovery).toHaveBeenCalledWith({name: 'legacy-blank-name', address: 'legacy-name@example.test'}, expect.any(String));
        } finally {
            recovery.mockRestore();
        }
    }));

    /** Inspect real activation/reset recipient preparation for a saved display name distinct from its username. */
    it('addresses activation and password recovery to the saved account name', withIntegrationDatabaseFixture(async () => {
        const {prepared: activation} = preparedMailDelivery(true);
        const {prepared: recovery} = preparedMailDelivery(true, 'preparePasswordResetEmail');
        try {
            const req = await initialIdentityRequest();
            await userController.registerUserWithSession({
                username: 'named-email-account', displayname: 'Morgan Example', email: 'named-account@example.test',
                password: 'test-password-1', password_repeat: 'test-password-1',
            }, req, atomicAccountOptions(req));
            expect(activation).toHaveBeenCalledWith(
                {name: 'Morgan Example', address: 'named-account@example.test'}, expect.stringContaining('/users/activate/'),
            );
            await userController.requestPasswordResetWithSession('named-email-account', req,
                {context: req.apiActor!.context, prepareResult: () => prepareValidatedJson(req, 'requestPasswordReset', 200, {changed: true})});
            expect(recovery).toHaveBeenCalledWith(
                {name: 'Morgan Example', address: 'named-account@example.test'}, expect.stringContaining('/users/reset-password/'),
            );
        } finally {
            activation.mockRestore();
            recovery.mockRestore();
        }
    }));

    /**
     * Recover two real Guest identities sharing an address and inspect both names in the supplied recovery data.
     */
    it('uses the actual guest names when one recovery email represents multiple guest identities', withIntegrationDatabaseFixture(async () => {
        const recovery = vi.spyOn(email, 'sendGuestRecoveryEmail').mockResolvedValue(undefined);
        try {
            await userService.createGuest('Morgan Guest', 'named-guests@example.test');
            await userService.createGuest('Casey Guest', 'named-guests@example.test');
            await userController.recoverGuestAccount('named-guests@example.test');
            expect(recovery).toHaveBeenCalledOnce();
            const [recipient, guests] = recovery.mock.calls[0];
            expect(recipient.address).toBe('named-guests@example.test');
            expect(recipient.name).toContain('Morgan Guest');
            expect(recipient.name).toContain('Casey Guest');
            expect(guests.map(guest => guest.username)).toEqual(expect.arrayContaining(['Morgan Guest', 'Casey Guest']));
        } finally {
            recovery.mockRestore();
        }
    }));

    /**
     * Authenticate the existing short credential independently by username and email, checking each resulting
     * account/Profile Session.
     */
    it('logs in an active local account with its username and email in independent sessions', withIntegrationDatabaseFixture(async () => {

        // This existing 14-character credential is intentionally below the new
        // registration/reset minimum. Login must keep accepting its saved hash.
        const {id: userId, username, email: accountEmail} = await registerLocalAccount('local-login');
        await userService.activateUser(userId);
        const req = await initialIdentityRequest();
        const committed = await userController.loginUserWithSession({username, password: 'initial-secret'}, req,
            {context: req.apiActor!.context, prepareResult: staged => prepareIdentityReply(req, staged, 'loginIdentity')});
        const session = committed.session;

        // Canary: the existing username credential must continue to establish the user and default-profile session.
        expect(session.auth?.user?.id).toBe(userId);
        expect(session.profile?.id).toBe(session.auth?.user?.profiles[0].id);

        // A fresh session proves email login establishes its own identity rather
        // than accidentally retaining the preceding username login's state.
        const emailReq = await initialIdentityRequest();
        const emailCommitted = await userController.loginUserWithSession({username: accountEmail, password: 'initial-secret'}, emailReq,
            {context: emailReq.apiActor!.context, prepareResult: staged => prepareIdentityReply(emailReq, staged, 'loginIdentity')});
        const emailSession = emailCommitted.session;

        // Regression: local users who enter their email must receive the same authenticated session as username users.
        expect(emailSession.auth?.user?.id).toBe(userId);
        expect(emailSession.profile?.id).toBe(emailSession.auth?.user?.profiles[0].id);
    }));

    /**
     * Read unknown/expired reset capabilities through the form-admission owner without consuming or changing the
     * existing password.
     */
    it('rejects unknown and expired reset links before presenting the password form', withIntegrationDatabaseFixture(async () => {
        await expect(userController.checkPasswordForgotToken('unknown-reset-token'))
            .rejects.toMatchObject({status: 401, cause: 'TOKEN_INVALID'});
        const {id, username} = await registerLocalAccount('reset-expiry');
        const token = await userService.generatePasswordResetToken(username);
        await AppDataSource.getRepository(User).update(id, {resetTokenExpiration: new Date('2000-01-01T00:00:00Z')});
        await expect(userController.checkPasswordForgotToken(token)).rejects.toMatchObject({status: 401, cause: 'TOKEN_INVALID'});

        // Rejection leaves the existing password unchanged; only a successful reset consumes it.
        await expect(userService.verifyPassword(id, 'initial-secret')).resolves.toBe(true);
    }));

    /**
     * Resolve the real Guest and its Profile through the saved private-link token lookup; no HTTP Session
     * installation is exercised.
     */
    it('restores a guest session using its private link token', withIntegrationDatabaseFixture(async () => {
        const guest = await userService.createGuest('Returning Guest');
        const token = await userService.getGuestLinkToken(guest.id);
        expect(await userService.getGuestByToken(token!, guest.id)).toMatchObject({
            id: guest.id,
            profile: {id: guest.profile.id}
        });
    }));

    /** Write and remove the provider binding through persistence while retaining the local account. */
    it('links and unlinks OIDC without deleting the existing local account', withIntegrationDatabaseFixture(async () => {
        const {id: userId} = await registerLocalAccount('oidc-link');

        await userService.linkUserToOidc(userId, 'https://identity.example', 'linked-subject');
        expect(await userService.getUserByOidc('https://identity.example', 'linked-subject')).toMatchObject({id: userId});
        await userService.unlinkOidc(userId);
        expect(await userService.getUserByOidc('https://identity.example', 'linked-subject')).toBeNull();
        expect(await userService.getUserById(userId)).not.toBeNull();
    }));

    /**
     * Match the exact saved issuer/subject before changed provider claims and retain local account, activation, hash
     * and Profiles.
     */
    it('keeps an exact OIDC account match authoritative over changed provider email and name claims', withIntegrationDatabaseFixture(async () => {
        const {id, email, username} = await registerLocalAccount('oidc-exact-policy');
        await userService.linkUserToOidc(id, 'https://identity.example', 'exact-policy-subject');
        const profiles = await userService.getProfilesForUser(id);
        const usersBefore = await AppDataSource.getRepository(User).count();

        const account = await findOrCreateUserFromOidc('https://identity.example', {
            sub: 'exact-policy-subject', email: 'changed-exact-claim@example.com',
            preferred_username: 'changed-provider-username', name: 'Changed provider name',
        });

        // An exact issuer/subject match historically does not relink by email,
        // rename the account, activate it or replace its existing profiles.
        expect(account).toMatchObject({id, email, username});
        expect(Boolean(account.isActive)).toBe(false);
        expect(account.profiles.map(profile => profile.id).sort()).toEqual(profiles.map(profile => profile.id).sort());
        expect(await AppDataSource.getRepository(User).count()).toBe(usersBefore);
        await expect(userService.verifyPassword(id, 'initial-secret')).resolves.toBe(true);
        expect(await AppDataSource.getRepository(User).findOneBy({id})).toMatchObject({email, username, oidcSub: 'exact-policy-subject'});
    }));

    /**
     * Enable email linking and verify it activates/binds the existing account without replacing local credentials or
     * Profiles.
     */
    it('links an existing email account and activates it without replacing its password or profiles', withIntegrationDatabaseFixture(async () => {
        const {id, email, username} = await registerLocalAccount('oidc-email-policy');
        await userService.createProfile(id, 'Additional OIDC policy profile');
        const profiles = await userService.getProfilesForUser(id);
        const usersBefore = await AppDataSource.getRepository(User).count();

        const configuration = vi.spyOn(settings, 'value', 'get').mockReturnValue({...settings.value,
            oidcLinkByEmail: true, oidcAllowEmailRebinding: false});
        let account: User;
        try {

            // Explicit provider trust does not require its optional verification claim.
            account = await findOrCreateUserFromOidc('https://identity.example', {
                sub: 'email-policy-subject', email, email_verified: false,
                preferred_username: 'unused-provider-name', name: 'Unused provider label',
            });
        } finally { configuration.mockRestore(); }

        // Email linking preserves the local identity and its profiles; only the
        // existing activation/link fields are selected by this policy branch.
        expect(account).toMatchObject({id, email, username, oidcIssuer: 'https://identity.example', oidcSub: 'email-policy-subject'});
        expect(Boolean(account.isActive)).toBe(true);
        expect(account.profiles.map(profile => profile.id).sort()).toEqual(profiles.map(profile => profile.id).sort());
        expect(await AppDataSource.getRepository(User).count()).toBe(usersBefore);
        await expect(userService.verifyPassword(id, 'initial-secret')).resolves.toBe(true);
        const saved = await AppDataSource.getRepository(User).findOneByOrFail({id});
        expect(saved.oidcSub).toBe('email-policy-subject');
        expect(Boolean(saved.isActive)).toBe(true);
    }));

    /** Provision an unmatched subject under each email-linking setting and inspect the selected email fallback. */
    it.each([false, true])('provisions an unmatched OIDC subject with email linking set to %s', withIntegrationDatabaseFixture(async linkByEmail => {
        const configuration = vi.spyOn(settings, 'value', 'get').mockReturnValue({...settings.value,
            oidcLinkByEmail: linkByEmail, oidcAllowEmailRebinding: false});
        const sub = `jit-provisioned-${linkByEmail}`;
        const email = `jit-${linkByEmail}@example.com`;
        try {
            const account = await findOrCreateUserFromOidc('https://identity.example', {
                sub, email, preferred_username: `jit-${linkByEmail}`, name: 'JIT User',
            });
            expect(account.oidcSub).toBe(sub);
            expect(Boolean(account.isActive)).toBe(true);
            expect(account.profiles).toHaveLength(1);

            // Preserve the inherited disabled-linking branch even without a
            // collision: only an enabled, unclaimed email retains its claim.
            expect(account.email).toBe(linkByEmail ? email : `${sub}@no-email.local`);
        } finally { configuration.mockRestore(); }
    }));

    /**
     * Disable automatic email linking and retain the colliding local account while creating a separate provider
     * identity.
     */
    it('keeps a matching local account untouched when automatic email linking is disabled', withIntegrationDatabaseFixture(async () => {
        const local = await registerLocalAccount('oidc-disabled');
        const configuration = vi.spyOn(settings, 'value', 'get').mockReturnValue({...settings.value,
            oidcLinkByEmail: false, oidcAllowEmailRebinding: true});
        try {
            const account = await findOrCreateUserFromOidc('https://identity.example', {
                sub: 'disabled-link-subject', email: local.email, preferred_username: 'separate-oidc-user', name: 'Separate user',
            });
            expect(account.id).not.toBe(local.id);
            expect(account.email).toBe('disabled-link-subject@no-email.local');
            const saved = await AppDataSource.getRepository(User).findOneByOrFail({id: local.id});
            expect(saved.oidcIssuer).toBeNull();
            expect(saved.oidcSub).toBeNull();
            expect(Boolean(saved.isActive)).toBe(false);
        } finally { configuration.mockRestore(); }
    }));

    /**
     * Enable email linking without rebinding and refuse a conflicting saved issuer/subject before activation or
     * replacement.
     */
    it('rejects a conflicting binding before activation or replacement without its separate opt-in', withIntegrationDatabaseFixture(async () => {
        const local = await registerLocalAccount('oidc-conflict');
        await userService.linkUserToOidc(local.id, 'https://original.example', 'original-subject');
        const before = await AppDataSource.getRepository(User).findOneByOrFail({id: local.id});
        const configuration = vi.spyOn(settings, 'value', 'get').mockReturnValue({...settings.value,
            oidcLinkByEmail: true, oidcAllowEmailRebinding: false});
        try {
            await expect(findOrCreateUserFromOidc('https://identity.example', {
                sub: 'conflicting-subject', email: local.email, email_verified: true,
            })).rejects.toMatchObject({code: 'FORBIDDEN', status: 403});
            const saved = await AppDataSource.getRepository(User).findOneByOrFail({id: local.id});
            expect(saved).toMatchObject({oidcIssuer: before.oidcIssuer, oidcSub: before.oidcSub,
                isActive: before.isActive, password: before.password, email: before.email, name: before.name});
        } finally { configuration.mockRestore(); }
    }));

    /**
     * Enable both linking and rebinding, replacing only the provider binding/activation fields while retaining local
     * identity records.
     */
    it('replaces a binding only with both operator settings enabled while preserving local records', withIntegrationDatabaseFixture(async () => {
        const local = await registerLocalAccount('oidc-rebind');
        await userService.linkUserToOidc(local.id, 'https://original.example', 'original-rebind-subject');
        const profiles = await userService.getProfilesForUser(local.id);
        const configuration = vi.spyOn(settings, 'value', 'get').mockReturnValue({...settings.value,
            oidcLinkByEmail: true, oidcAllowEmailRebinding: true});
        try {
            const account = await findOrCreateUserFromOidc('https://identity.example', {
                sub: 'replacement-subject', email: local.email, name: 'Ignored replacement name',
            });
            expect(account).toMatchObject({id: local.id, oidcIssuer: 'https://identity.example', oidcSub: 'replacement-subject'});
            expect(Boolean(account.isActive)).toBe(true);
            expect(account.profiles.map(profile => profile.id)).toEqual(profiles.map(profile => profile.id));
            await expect(userService.verifyPassword(local.id, 'initial-secret')).resolves.toBe(true);
        } finally { configuration.mockRestore(); }
    }));

    /** Enter competing first links for one email account and verify a single subject wins the current binding. */
    it('serializes competing first links so only one subject acquires the email account', withIntegrationDatabaseFixture(async () => {
        const local = await registerLocalAccount('oidc-concurrent');
        const configuration = vi.spyOn(settings, 'value', 'get').mockReturnValue({...settings.value,
            oidcLinkByEmail: true, oidcAllowEmailRebinding: false});
        try {
            const subjects = ['concurrent-link-first', 'concurrent-link-second'];
            const outcomes = await Promise.allSettled(subjects.map(sub =>
                findOrCreateUserFromOidc('https://identity.example', {sub, email: local.email})));
            const completed = outcomes.filter(outcome => outcome.status === 'fulfilled');
            const rejected = outcomes.filter(outcome => outcome.status === 'rejected');
            expect(completed).toHaveLength(1);
            expect(rejected).toHaveLength(1);
            expect(rejected[0]).toMatchObject({reason: {code: 'FORBIDDEN', status: 403}});
            const saved = await AppDataSource.getRepository(User).findOneByOrFail({id: local.id});
            const successful = completed[0] as PromiseFulfilledResult<User>;
            expect(saved.oidcSub).toBe(successful.value.oidcSub);
            expect(subjects).toContain(saved.oidcSub);
        } finally { configuration.mockRestore(); }
    }));

});

/** Retain real recipient/template preparation while replacing only SMTP delivery. */
function deletionDelivery(accepted = true) {
    const render = emailOwner.prepareDeletionEmail;
    const deliver = vi.fn().mockResolvedValue(accepted);
    const prepared = vi.spyOn(emailOwner, 'prepareDeletionEmail').mockImplementation((...args) => {
        render(...args);
        return {deliver};
    });
    return {prepared, deliver};
}

/** Observe real SQL attempts to coordinate competing identity operations without
 * replacing repositories, query results or feature/service implementations. */
function observeDeactivationCleanup(userId: number, profileId: string, barrier: QueryRunner) {
    let ownerLocks = 0;
    const reached = new Set<string>();
    const listeners = new Set<TestVoidCallback>();
    const original = AppDataSource.logger.logQuery.bind(AppDataSource.logger);
    const observer = vi.spyOn(AppDataSource.logger, 'logQuery').mockImplementation((query, parameters, runner) => {
        if (runner !== barrier && query.includes('FOR UPDATE')) {
            if (query.includes('FROM `users`') && parameters?.includes(userId)) {
                ownerLocks++;
                if (ownerLocks >= 2) reached.add('cleanup');
            }
            if (query.includes('FROM `profiles`') && parameters?.includes(profileId)) reached.add('detach');
        }
        if (query.startsWith('INSERT INTO `profiles`') && parameters?.includes(userId)) reached.add('creation');
        if (query.startsWith('DELETE FROM `users`') && parameters?.includes(userId)) {
            reached.add('cleanup');
            reached.add('deletion');
        }
        for (const listener of listeners) listener();
        original(query, parameters, runner);
    });

    /** Bound a missing persistence milestone without changing an existing test deadline. */
    async function waitFor(name: string): Promise<void> {
        if (reached.has(name)) return;
        const signal = Promise.withResolvers<void>();
        const timer = setTimeout(() => signal.reject(new Error('Missing deactivation SQL milestone: ' + name)), 2500);

        /** Resolve waiting observers when the requested logged SQL attempt has appeared. */
        function changed(): void { if (reached.has(name)) signal.resolve(); }
        listeners.add(changed);
        try { await signal.promise; }
        finally { clearTimeout(timer); listeners.delete(changed); }
    }
    return {waitFor, stop: () => observer.mockRestore()};
}

/** Keep local deletion, short deactivation transactions and provider follow-up outcomes distinct. */
describe('approved local identity deletion and provider outcome', () => {

    /**
     * Hydrate a real stored zero-key account and compare a competing NOWAIT lock before and after owner-lock commit.
     */
    it('loads a stored User 0 and retains its actual owner lock until commit', withIntegrationDatabaseFixture(async () => {
        const {req} = await ordinaryLogoutFixture('account', true);
        const holder = AppDataSource.createQueryRunner();
        const contender = AppDataSource.createQueryRunner();
        try {
            await holder.connect();
            await contender.connect();

            // This request used normal credential verification and stored Session
            // admission. The zero key never came from a submitted actor claim.
            expect((await captureApiActor(req)).auth?.user?.id).toBe(0);
            expect(req.session.profile!.userId).toBe(0);
            await holder.startTransaction('READ COMMITTED');
            expect(await userService.lockIdentityOwner({userId: 0}, holder.manager)).toMatchObject({id: 0});
            await contender.startTransaction('READ COMMITTED');
            await expect(contender.query('SELECT id FROM users WHERE id = 0 FOR UPDATE NOWAIT'))
                .rejects.toMatchObject({code: 'ER_LOCK_WAIT_TIMEOUT'});
            await contender.rollbackTransaction();
            await holder.commitTransaction();
            await contender.startTransaction('READ COMMITTED');
            expect(await userService.lockIdentityOwner({userId: 0}, contender.manager)).toMatchObject({id: 0});
            await contender.commitTransaction();
        } finally {
            try {
                try { if (holder.isTransactionActive) await holder.rollbackTransaction(); }
                finally { if (contender.isTransactionActive) await contender.rollbackTransaction(); }
            } finally {
                try {
                    try { await holder.release(); }
                    finally { await contender.release(); }
                } finally { await removeZeroAccountFixture(req); }
            }
        }
    }));

    /**
     * Select the current zero-account Profile as default through the real edit and retain an unrelated owner’s
     * default.
     */
    it('selects one zero-account default through the real identity edit without clearing another account', withIntegrationDatabaseFixture(async () => {
        const {req} = await ordinaryLogoutFixture('account', true);
        const profile = req.session.profile!;
        try {
            const peer = await userService.createProfile(0, 'Previous zero-account default');
            const other = await persistIntegrationProfile({name: 'Unrelated default owner'});
            await AppDataSource.getRepository(Profile).update(profile.id, {defaultForOwner: false});
            await AppDataSource.getRepository(Profile).update(peer.id, {defaultForOwner: true});
            await AppDataSource.getRepository(Profile).update(other.id, {defaultForOwner: true});

            // The current-profile edit owns its existing generation, owner/Profile
            // locks and required Session refresh; selecting one default clears peers.
            const completed = await profileController.updateProfileWithSession({isDefault: true}, req, profileEditOptions(req));
            expect(completed.session.auth?.user?.id).toBe(0);
            expect((await userService.getProfilesForUser(0)).filter(value => value.defaultForOwner).map(value => value.id))
                .toEqual([profile.id]);
            expect(await userService.getProfileById(other.id)).toMatchObject({defaultForOwner: true});
            expect((await readStoredSession(req.sessionStore, req.sessionID))?.profile).toMatchObject({id: profile.id, defaultForOwner: true});
        } finally { await removeZeroAccountFixture(req); }
    }));

    // These cleanup regressions include real scheduling-trigger DDL in their
    // fixture budget; existing test and application deadlines remain unchanged.

    /**
     * Schedule real creation before final-owner cleanup and verify cleanup’s fresh roster retains the newly owned
     * Profile.
     */
    it.each([true])('retains a concurrently created profile when creation precedes final-profile account cleanup (stored zero=%s)', withIntegrationDatabaseFixture(async storedZero => {
        const {req} = await ordinaryLogoutFixture('account', storedZero);
        const profile = req.session.profile!;
        const userId = req.session.auth!.user!.id;
        const barrier = AppDataSource.createQueryRunner();
        const lock = 'deactivation-profile-insert-' + userId;
        const observed = observeDeactivationCleanup(userId, profile.id, barrier);
        const smtp = vi.spyOn(email, 'sendDeletionEmail').mockResolvedValue(undefined);
        let deactivation: Promise<AuthenticationWorkflowsDeactivationValueError> | undefined;
        let creation: Promise<AuthenticationWorkflowsCreationValueError> | undefined;
        let triggerCreated = false;
        let lockAcquired = false;
        try {
            await barrier.connect();

            // Install scheduling before taking a table transaction: trigger DDL
            // must never wait for this fixture's own metadata lock.
            await barrier.query('SELECT GET_LOCK(?, 0)', [lock]);
            lockAcquired = true;
            await AppDataSource.query(`CREATE TRIGGER hold_deactivation_profile_insert AFTER INSERT ON profiles FOR EACH ROW BEGIN IF NEW.user_id = ${userId} THEN SET @deactivation_insert_wait = GET_LOCK('${lock}', 10); SET @deactivation_insert_release = RELEASE_LOCK('${lock}'); END IF; END`);
            triggerCreated = true;
            await barrier.startTransaction('READ COMMITTED');
            await barrier.manager.getRepository(Profile).findOne({where: {id: profile.id}, lock: {mode: 'pessimistic_write'}});

            // Deactivation owns User and waits for Profile. Queue the real
            // creation behind that User fence, then let detachment commit.
            deactivation = deactivateProfile({name: profile.name}, req.session)
                .then(value => ({value}), error => ({error}));
            await observed.waitFor('detach');
            creation = profileController.createProfile({name: 'Created before cleanup'}, userId)
                .then(value => ({value}), error => ({error}));
            await observed.waitFor('creation');
            await barrier.commitTransaction();

            // The inserted Profile retains its real FK User lock before commit.
            // Old cleanup selected an empty roster then waited at DELETE; current
            // cleanup waits before its fresh roster read, observing creation.
            await observed.waitFor('cleanup');
            await barrier.query('SELECT RELEASE_LOCK(?)', [lock]);
            const created = await creation;
            expect(created.error).toBeUndefined();
            expect(await deactivation).toEqual({value: 'none'});
            expect(await userService.getUserById(userId)).not.toBeNull();
            expect(await userService.getProfileById(created.value!.id)).toMatchObject({userId});
            expect(await userService.getProfileById(profile.id)).toMatchObject({userId: null});
            expect(smtp).not.toHaveBeenCalled();
        } finally {
            try {
                try { if (barrier.isTransactionActive) await barrier.rollbackTransaction(); }
                finally { if (lockAcquired) await barrier.query('SELECT RELEASE_LOCK(?)', [lock]); }
            } finally {
                await Promise.allSettled([deactivation, creation]);
                try { if (triggerCreated) await AppDataSource.query('DROP TRIGGER IF EXISTS hold_deactivation_profile_insert'); }
                finally {
                    observed.stop();
                    smtp.mockRestore();
                    try { await barrier.release(); }
                    finally { if (storedZero) await removeZeroAccountFixture(req); }
                }
            }
        }
    }), 30_000);

    /**
     * Hold final-owner deletion after its fence is acquired and verify a queued Profile insert cannot outlive the
     * deleted owner.
     */
    it('rejects concurrent profile creation after final-profile account cleanup acquires its fence', withIntegrationDatabaseFixture(async () => {
        const {req} = await ordinaryLogoutFixture('account');
        const profile = req.session.profile!;
        const userId = req.session.auth!.user!.id;
        const barrier = AppDataSource.createQueryRunner();
        const lock = 'deactivation-account-delete-' + userId;
        const observed = observeDeactivationCleanup(userId, profile.id, barrier);
        const smtp = vi.spyOn(email, 'sendDeletionEmail').mockImplementation(async () => {

            // Mail remains after the cleanup commit, never inside its rollback scope.
            expect(await userService.getUserById(userId)).toBeNull();
        });
        let deactivation: Promise<AuthenticationWorkflowsDeactivationValueError> | undefined;
        let creation: Promise<AuthenticationWorkflowsCreationValueError> | undefined;
        let triggerCreated = false;
        let lockAcquired = false;
        try {
            await barrier.connect();
            await barrier.query('SELECT GET_LOCK(?, 0)', [lock]);
            lockAcquired = true;
            await AppDataSource.query(`CREATE TRIGGER hold_deactivation_account_delete BEFORE DELETE ON users FOR EACH ROW BEGIN IF OLD.id = ${userId} THEN SET @deactivation_delete_wait = GET_LOCK('${lock}', 10); SET @deactivation_delete_release = RELEASE_LOCK('${lock}'); END IF; END`);
            triggerCreated = true;
            deactivation = deactivateProfile({name: profile.name}, req.session)
                .then(value => ({value}), error => ({error}));
            await observed.waitFor('deletion');

            // Cleanup already holds User. A competing real INSERT waits for its
            // commit and must not claim success with detached ownership afterward.
            creation = profileController.createProfile({name: 'Must not outlive deleted owner'}, userId)
                .then(value => ({value}), error => ({error}));
            await observed.waitFor('creation');
            await barrier.query('SELECT RELEASE_LOCK(?)', [lock]);
            expect(await deactivation).toEqual({value: 'account-deleted'});
            expect(await creation).toMatchObject({error: {code: 'ER_NO_REFERENCED_ROW_2'}});
            expect(await userService.getUserById(userId)).toBeNull();
            expect(await userService.getProfileById(profile.id)).toMatchObject({userId: null});
            expect(await AppDataSource.getRepository(Profile).countBy({name: 'Must not outlive deleted owner'})).toBe(0);
            expect(smtp).toHaveBeenCalledOnce();
        } finally {
            try {
                if (lockAcquired) await barrier.query('SELECT RELEASE_LOCK(?)', [lock]);
            } finally {
                await Promise.allSettled([deactivation, creation]);
                try { if (triggerCreated) await AppDataSource.query('DROP TRIGGER IF EXISTS hold_deactivation_account_delete'); }
                finally {
                    observed.stop();
                    smtp.mockRestore();
                    await barrier.release();
                }
            }
        }
    }), 30_000);

    /**
     * Reject the separate account-cleanup transaction and retain the earlier committed detach without claiming
     * whole-workflow rollback.
     */
    it('keeps detachment committed when the separate account cleanup transaction rolls back', withIntegrationDatabaseFixture(async () => {
        const {req} = await ordinaryLogoutFixture('account');
        const profile = req.session.profile!;
        const userId = req.session.auth!.user!.id;
        const stored = JSON.stringify(await readStoredSession(req.sessionStore, req.sessionID));
        const smtp = vi.spyOn(email, 'sendDeletionEmail').mockResolvedValue(undefined);
        let triggerCreated = false;
        try {
            await AppDataSource.query("CREATE TRIGGER reject_deactivation_cleanup BEFORE DELETE ON users FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Controlled standalone cleanup rollback'");
            triggerCreated = true;
            await expect(profileController.deactivateIdentityProfile(req, {name: profile.name}))
                .rejects.toMatchObject({code: 'WORKFLOW_OUTCOME_UNKNOWN'});
            expect(await userService.getProfileById(profile.id)).toMatchObject({userId: null});
            expect(await userService.getUserById(userId)).not.toBeNull();
            expect(JSON.stringify(await readStoredSession(req.sessionStore, req.sessionID)) === stored).toBe(true);
            expect(smtp).not.toHaveBeenCalled();
        } finally {
            try { if (triggerCreated) await AppDataSource.query('DROP TRIGGER IF EXISTS reject_deactivation_cleanup'); }
            finally { smtp.mockRestore(); }
        }
    }), 30_000);

    /**
     * Transfer ownership through the real migration operation, then refuse the earlier admitted owner’s deactivation
     * without domain changes.
     */
    it('rejects an admitted former-owner deactivation after actual transfer without detaching the recipient profile', withIntegrationDatabaseFixture(async () => {
        const {req} = await ordinaryLogoutFixture('account');
        const profile = req.session.profile!;
        const original = JSON.stringify(req.session);
        const [listId, item] = await createPackingListWithItem(profile.id);
        const recipient = await ordinaryLogoutFixture('account');
        const recipientId = recipient.req.session.auth!.user!.id;
        const {token} = await profileController.requestProfileMigrationToken(req.apiActor!);

        // The original request remains admitted under its captured owner. Finish
        // a real capability transfer through the production feature/controller
        // before allowing that old deactivation to resume; no DBAL is substituted.
        await profileController.executeIdentityProfileMigration(recipient.req, token);
        expect(await userService.getProfileById(profile.id)).toMatchObject({userId: recipientId, guestId: null});
        const recipientBefore = JSON.stringify(await userService.getUserById(recipientId));
        const storedBefore = JSON.stringify(await readStoredSession(req.sessionStore, req.sessionID));
        const domainBefore = {
            list: await AppDataSource.query('SELECT * FROM packing_lists WHERE id = ?', [listId]),
            item: await AppDataSource.query('SELECT * FROM packing_items WHERE id = ?', [item.id]),
        };

        let rejected: unknown;
        try {
            await profileController.deactivateIdentityProfile(req, {name: profile.name});
        } catch (error) { rejected = error; }

        // Safe diagnostics compare entire serialized identity snapshots without
        // printing password hashes, CSRF values or private capabilities on failure.
        const current = await userService.getProfileById(profile.id);
        expect.soft({code: (rejected as AuthenticationWorkflowsCode | undefined)?.code,
            userId: current?.userId, guestId: current?.guestId})
            .toEqual({code: 'SESSION_CONTEXT_CHANGED', userId: recipientId, guestId: null});
        expect.soft(JSON.stringify(await userService.getUserById(recipientId)) === recipientBefore,
            'The recipient account and owned profiles must remain unchanged').toBe(true);
        expect.soft(JSON.stringify(req.session) === original, 'The admitted request must stay untouched').toBe(true);
        expect.soft(JSON.stringify(await readStoredSession(req.sessionStore, req.sessionID)) === storedBefore,
            'Rejected deactivation must not save its old Session').toBe(true);
        expect.soft({list: await AppDataSource.query('SELECT * FROM packing_lists WHERE id = ?', [listId]),
            item: await AppDataSource.query('SELECT * FROM packing_items WHERE id = ?', [item.id])}).toEqual(domainBefore);
    }));

    /**
     * Reject later mail under ordinary or reused API-code errors and retain the earlier detach/account cleanup as an
     * unknown partial outcome.
     */
    it.each(['ordinary', 'same-code'] as const)('preserves %s deactivation mail failure without a whole-operation transaction', withIntegrationDatabaseFixture(async kind => {
        const {req} = await ordinaryLogoutFixture('account');
        const user = req.session.auth!.user!;
        const profile = req.session.profile!;

        // Only SMTP delivery is replaced. A later error cannot borrow the
        // earlier ownership guard's provenance merely by sharing its API code.
        const failure = kind === 'same-code' ? new ApiProblem('SESSION_CONTEXT_CHANGED')
            : new Error('Controlled deactivation mail failure');
        const delivery = vi.spyOn(email, 'sendDeletionEmail').mockRejectedValueOnce(failure);
        try {
            await expect(profileController.deactivateIdentityProfile(req, {name: profile.name}))
                .rejects.toMatchObject({code: 'WORKFLOW_OUTCOME_UNKNOWN'});
            expect(await userService.getUserById(user.id)).toBeNull();
            expect(await userService.getProfileById(profile.id)).toMatchObject({userId: null});
            expect(req.session.auth?.user?.id).toBe(user.id);
        } finally { delivery.mockRestore(); }
    }));

    /** A detached Profile no longer admits deactivation, owner cleanup or a Session write. */
    it('rejects an already detached profile before cleanup or Session changes', withIntegrationDatabaseFixture(async () => {
        const {req} = await ordinaryLogoutFixture('account');
        const profile = req.session.profile!;
        const userId = req.session.auth!.user!.id;
        const original = JSON.stringify(req.session);
        await userService.removeProfileFromOwner(profile.id);
        const stored = JSON.stringify(await readStoredSession(req.sessionStore, req.sessionID));

        await expect(profileController.deactivateIdentityProfile(req, {name: profile.name}))
            .rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
        expect(await userService.getUserById(userId)).not.toBeNull();
        expect(await userService.getProfileById(profile.id)).toMatchObject({userId: null});
        expect(JSON.stringify(req.session) === original).toBe(true);
        expect(JSON.stringify(await readStoredSession(req.sessionStore, req.sessionID)) === stored).toBe(true);
    }));

    /**
     * Enter two captured requests for one Profile and verify only one detach completes under actual persistence
     * locks.
     */
    it('serializes two admitted deactivations and rejects only the later detach', withIntegrationDatabaseFixture(async () => {
        const {req} = await ordinaryLogoutFixture('account');
        const profile = req.session.profile!;
        const second = identityRequest();
        second.sessionID = req.sessionID;
        second.sessionStore = req.sessionStore;
        second.sessionStore.createSession(second, (await readStoredSession(req.sessionStore, req.sessionID))!);
        await captureApiActor(second);

        // Both captured requests enter the real operation. The shared owner and
        // Profile locks permit one detach; no synthetic gate replaces persistence.
        const results = await Promise.allSettled([req, second].map(request =>
            profileController.deactivateIdentityProfile(request, {name: profile.name})));
        expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
        expect(results.filter(result => result.status === 'rejected'))
            .toEqual([expect.objectContaining({reason: expect.objectContaining({code: 'SESSION_CONTEXT_CHANGED'})})]);
        expect(await userService.getProfileById(profile.id)).toMatchObject({userId: null});
        expect(await userService.getUserById(req.apiActor!.auth!.user!.id)).toBeNull();
        expect((await readStoredSession(req.sessionStore, req.sessionID))?.auth).toBeUndefined();
    }));

    /**
     * Call the shared Guest lifecycle owner directly and verify detach/Guest cleanup without widening the
     * account-only API.
     */
    it('retains shared guest deactivation rights without extending the account-only API', withIntegrationDatabaseFixture(async () => {
        const {req} = await ordinaryLogoutFixture('guest');
        const profile = req.session.profile!;
        const guestId = req.session.auth!.guest!.id;
        await expect(deactivateProfile({name: profile.name}, req.session)).resolves.toBe('guest-deleted');
        expect(await userService.getProfileById(profile.id)).toMatchObject({guestId: null, defaultForOwner: false});
        expect(await AppDataSource.getRepository(Guest).findOneBy({id: guestId})).toBeNull();
    }));

    /**
     * Reject the later configured-store save and retain committed detach/account cleanup while the prior stored
     * Session remains.
     */
    it('retains detach and cleanup when the later local Session save fails', withIntegrationDatabaseFixture(async () => {
        const {req} = await ordinaryLogoutFixture('account');
        const profile = req.session.profile!;
        const userId = req.session.auth!.user!.id;
        const stored = JSON.stringify(await readStoredSession(req.sessionStore, req.sessionID));
        const storeFailures: string[] = [];

        /**
         * Record safe store error codes to distinguish the failed local-save phase from earlier optional delivery.
         */
        function observeStoreFailure(error: unknown): void {
            storeFailures.push((error as AuthenticationWorkflowsCode)?.code ?? 'unclassified');
        }
        req.sessionStore.on('disconnect', observeStoreFailure);

        // The real store must fail after the approved short detach transaction
        // and existing account cleanup; this remains an unknown partial outcome.

        let triggerCreated = false;
        try {
            await AppDataSource.query("CREATE TRIGGER reject_deactivation_save BEFORE UPDATE ON `session` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Controlled deactivation Session failure'");
            triggerCreated = true;
            await expect(profileController.deactivateIdentityProfile(req, {name: profile.name}))
                .rejects.toMatchObject({code: 'WORKFLOW_OUTCOME_UNKNOWN'});
        } finally {
            req.sessionStore.off('disconnect', observeStoreFailure);
            if (triggerCreated) await AppDataSource.query('DROP TRIGGER reject_deactivation_save');
        }

        // The installed store reports the failed UPDATE's duplicate INSERT
        // fallback. This proves the test reached local save, rather than failing
        // earlier during optional mail delivery or completion preparation.
        expect(storeFailures).toContain('ER_DUP_ENTRY');
        expect(await userService.getProfileById(profile.id)).toMatchObject({userId: null});
        expect(await userService.getUserById(userId)).toBeNull();
        expect(JSON.stringify(await readStoredSession(req.sessionStore, req.sessionID)) === stored).toBe(true);
    }));

    /** Fail deletion-mail preparation before the account/Session transaction and retain the admitted identity. */
    it.each([false])('leaves account and Session intact when mail preparation fails (provider=%s)', withIntegrationDatabaseFixture(async provider => {
        const {req} = await ordinaryLogoutFixture('account');
        if (provider) {
            req.session.tokens = {access_token: 'synthetic-private-access', token_type: 'bearer'};
            await persistSession(req.session);
        }
        const original = req.session;
        const user = original.auth!.user!;
        const prepared = vi.spyOn(emailOwner, 'prepareDeletionEmail').mockImplementationOnce(() => { throw new Error('Controlled closure rendering failure'); });
        try {
            await expect(profileController.deleteIdentityAccount(req, {username: user.username!}))
                .rejects.toMatchObject({code: 'WORKFLOW_OUTCOME_UNKNOWN'});
            expect(await userService.getUserById(user.id)).not.toBeNull();
            expect(await userService.getProfileById(original.profile!.id)).toMatchObject({userId: user.id});
            expect(req.session).toBe(original);
            expect((await readStoredSession(req.sessionStore, req.sessionID))?.auth?.user?.id).toBe(user.id);
        } finally { prepared.mockRestore(); }
    }));

    /**
     * Reject required account/Guest completion preparation and verify deletion, detached ownership and Session
     * writes roll back together.
     */
    it.each(['account', 'guest'] as const)('rolls back %s deletion and Session when its prepared response fails', withIntegrationDatabaseFixture(async kind => {
        const {req} = await ordinaryLogoutFixture(kind);
        const original = req.session;
        const originalJson = JSON.stringify(original);
        const username = (original.auth?.user ?? original.auth?.guest)!.username!;
        await expect(profileController.deleteIdentityAccount(req, {username}, () => { throw new Error('Rejected deletion receipt'); }))
            .rejects.toMatchObject({code: 'WORKFLOW_OUTCOME_UNKNOWN'});
        expect(req.session).toBe(original);
        expect(JSON.stringify(original)).toBe(originalJson);
        expect(await userService.getProfileById(original.profile!.id)).toMatchObject(kind === 'account'
            ? {userId: original.auth!.user!.id} : {guestId: original.auth!.guest!.id});
        if (kind === 'account') expect(await userService.getUserById(original.auth!.user!.id)).not.toBeNull();
        else expect(await userService.getGuestInternal(original.auth!.guest!.id)).not.toBeNull();
        expect(await readStoredSession(req.sessionStore, req.sessionID)).toMatchObject({auth: original.auth,
            frontendContext: original.frontendContext, frontendCsrfToken: original.frontendCsrfToken});
    }));

    /**
     * Use real SQL rejection during provider-bearing deletion and verify identity/dependent changes and Session
     * persistence roll back.
     */
    it.each([true])('rolls back deletion and dependents when the real Session write fails (provider=%s)', withIntegrationDatabaseFixture(async provider => {
        const {req} = await ordinaryLogoutFixture('account');
        if (provider) {
            req.session.tokens = {access_token: 'synthetic-private-access', token_type: 'bearer'};
            await persistSession(req.session);
        }
        const original = req.session;
        const user = original.auth!.user!;

        // Inject a storage failure only in this suite's disposable schema. The
        // transaction-bound TypeORM store still performs its actual SQL write.

        let triggerCreated = false;
        try {
            await AppDataSource.query("CREATE TRIGGER reject_identity_session BEFORE UPDATE ON `session` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Controlled Session write failure'");
            triggerCreated = true;
            await expect(profileController.deleteIdentityAccount(req, {username: user.username!}))
                .rejects.toMatchObject({code: 'WORKFLOW_OUTCOME_UNKNOWN'});
        } finally { if (triggerCreated) await AppDataSource.query('DROP TRIGGER reject_identity_session'); }
        expect(req.session).toBe(original);
        expect(await userService.getUserById(user.id)).not.toBeNull();
        expect(await userService.getProfileById(original.profile!.id)).toMatchObject({userId: user.id});
        expect((await readStoredSession(req.sessionStore, req.sessionID))?.auth?.user?.id).toBe(user.id);
    }));

    /**
     * Reject only postcommit delivery and retain completed deletion with anonymous request and stored authority.
     */
    it('retains committed deletion and anonymous authority after delivery rejects', withIntegrationDatabaseFixture(async () => {
        const {req} = await ordinaryLogoutFixture('account');
        const user = req.session.auth!.user!;
        const profileId = req.session.profile!.id;
        const render = emailOwner.prepareDeletionEmail;
        const deliver = vi.fn().mockRejectedValue(new Error('Controlled SMTP failure'));
        const prepared = vi.spyOn(emailOwner, 'prepareDeletionEmail').mockImplementation((...args) => {
            render(...args);
            return {deliver};
        });
        try {
            const completion = await profileController.deleteIdentityAccount(req, {username: user.username!});
            expect(completion).toMatchObject({destination: '/', redirect: null, notice: {messageKey: 'profile.accountDeleted'}});
            expect(deliver).toHaveBeenCalledOnce();
            expect(await userService.getUserById(user.id)).toBeNull();
            expect(await userService.getProfileById(profileId)).toMatchObject({userId: null});
            expect(req.session.auth).toBeUndefined();
            expect((await readStoredSession(req.sessionStore, req.sessionID))?.auth).toBeUndefined();
        } finally { prepared.mockRestore(); }
    }));

    /**
     * Fail controlled provider discovery after real local sign-out and report the provider outcome separately from
     * stored anonymity.
     */
    it('reports provider discovery failure only after real local sign-out is persisted', withIntegrationDatabaseFixture(async () => {
        const {req} = await ordinaryLogoutFixture('account');
        req.session.tokens = {id_token: 'private-provider-evidence', access_token: 'private-access', token_type: 'bearer'};
        await persistSession(req.session);
        const beforeContext = req.session.frontendContext;
        const configuration = vi.spyOn(settings, 'value', 'get').mockReturnValue({...settings.value, initialized: true,
            oidcIssuerBaseUrl: 'https://identity.example.test', rootUrl: 'https://surveyor.example.test'});
        const discovery = vi.spyOn(openid, 'discovery').mockImplementation(async () => {

            // This is the first external boundary; the real store must already be anonymous.
            const stored = await readStoredSession(req.sessionStore, req.sessionID);
            expect(stored?.auth).toBeUndefined();
            expect(stored?.tokens).toBeUndefined();
            throw new Error('Controlled discovery failure');
        });
        try {
            await expect(userController.logoutUserOidc(req.session, 'outcome')).resolves.toEqual({
                redirect: 'https://surveyor.example.test', providerLogout: 'unconfirmed'});
            expect(discovery).toHaveBeenCalledOnce();
            expect(req.session.frontendContext).not.toBe(beforeContext);
            expect((await readStoredSession(req.sessionStore, req.sessionID))?.profile).toBeUndefined();
        } finally { discovery.mockRestore(); configuration.mockRestore(); }
    }));

    /**
     * Reject the required local provider-bearing save and verify no discovery occurs while the stored account
     * authority remains.
     */
    it('keeps a failed local save outside the confirmed provider outcome', withIntegrationDatabaseFixture(async () => {
        const {req} = await ordinaryLogoutFixture('account');
        req.session.tokens = {} as NonNullable<Request['session']['tokens']>;
        await persistSession(req.session);
        const discovery = vi.spyOn(openid, 'discovery').mockRejectedValue(new Error('Unexpected provider access'));

        let triggerCreated = false;
        try {
            await AppDataSource.query("CREATE TRIGGER reject_provider_local_session BEFORE UPDATE ON `session` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Controlled provider local save failure'");
            triggerCreated = true;

            // The store may attempt its existing insert fallback after UPDATE
            // rejection; either SQL error must remain an unconfirmed local failure.
            await expect(userController.logoutUserOidc(req.session, 'outcome')).rejects.toBeInstanceOf(Error);
            expect(discovery).not.toHaveBeenCalled();
            expect((await readStoredSession(req.sessionStore, req.sessionID))?.auth?.user).toBeTruthy();
        } finally {
            if (triggerCreated) await AppDataSource.query('DROP TRIGGER reject_provider_local_session');
            discovery.mockRestore();
        }
    }));

    /**
     * Compare metadata/URL failure in outcome and default-error modes after each fresh real Session has locally
     * signed out.
     */
    it.each(['metadata', 'URL'] as const)('separates provider %s failure while preserving the default error contract', withIntegrationDatabaseFixture(async failure => {
        const configuration = vi.spyOn(settings, 'value', 'get').mockReturnValue({...settings.value, initialized: true,
            oidcIssuerBaseUrl: 'https://identity.example.test'});
        const discovery = vi.spyOn(openid, 'discovery').mockResolvedValue({serverMetadata() {
                if (failure === 'metadata') throw new Error('Controlled metadata failure');
                return {end_session_endpoint: 'not an absolute URL'};
            }} as unknown as openid.Configuration);
        try {
            await oidc.initOIDC();
            const {req} = await compatibleProviderLogoutFixture();
            req.session.tokens = {} as NonNullable<Request['session']['tokens']>;
            await persistSession(req.session);
            await expect(userController.logoutUserOidc(req.session, 'outcome')).resolves.toMatchObject({providerLogout: 'unconfirmed'});
            const preserved = await compatibleProviderLogoutFixture();
            preserved.req.session.tokens = {} as NonNullable<Request['session']['tokens']>;
            await persistSession(preserved.req.session);
            await expect(userController.logoutUserOidc(preserved.req.session)).rejects.toThrow();
            expect((await readStoredSession(preserved.req.sessionStore, preserved.req.sessionID))?.auth).toBeUndefined();
        } finally { discovery.mockRestore(); configuration.mockRestore(); }
    }));

    /**
     * Complete provider-bearing account deletion and retain a separate warning when provider metadata cannot prepare
     * a handoff.
     */
    it('confirms provider-bearing deletion with a separate provider failure warning', withIntegrationDatabaseFixture(async () => {
        const {req} = await ordinaryLogoutFixture('account');
        const user = req.session.auth!.user!;
        req.session.tokens = {} as NonNullable<Request['session']['tokens']>;
        await persistSession(req.session);
        const configuration = vi.spyOn(settings, 'value', 'get').mockReturnValue({...settings.value, initialized: true,
            oidcIssuerBaseUrl: 'https://identity.example.test'});
        const discovery = vi.spyOn(openid, 'discovery').mockResolvedValue({serverMetadata() {
                throw new Error('Controlled provider-bearing deletion failure');
            }} as unknown as openid.Configuration);
        const delivery = deletionDelivery();
        try {
            await oidc.initOIDC();
            await expect(profileController.deleteIdentityAccount(req, {username: user.username!}))
                .resolves.toMatchObject({destination: '/', redirect: null,
                    notice: {kind: 'info', messageKey: 'profile.accountDeletedProviderUnconfirmed'}});
            expect(await userService.getUserById(user.id)).toBeNull();
            expect((await readStoredSession(req.sessionStore, req.sessionID))?.auth).toBeUndefined();
            expect(delivery.deliver).toHaveBeenCalledOnce();
        } finally { discovery.mockRestore(); configuration.mockRestore(); delivery.prepared.mockRestore(); }
    }));

    /**
     * Fail serialization only for a postcommit provider URL and retain the prevalidated local deletion confirmation.
     */
    it('keeps a prepared local confirmation when only postcommit provider URL serialization fails', withIntegrationDatabaseFixture(async () => {
        const {req} = await ordinaryLogoutFixture('account');
        const user = req.session.auth!.user!;
        req.session.tokens = {id_token: 'synthetic-private-hint', access_token: 'synthetic-access', token_type: 'bearer'};
        await persistSession(req.session);
        const delivery = deletionDelivery();
        const provider = vi.spyOn(oidc, 'prepareProviderLogout').mockImplementation(async () => {
            expect(await userService.getUserById(user.id)).toBeNull();
            expect((await readStoredSession(req.sessionStore, req.sessionID))?.auth).toBeUndefined();
            return {redirect: 'https://identity.example/logout'};
        });
        try {

            /**
             * Validate local completion but refuse a later external redirect to exercise the preserved local
             * fallback receipt.
             */
            function prepareCompletion(completion: ProfileWorkflowCompletionContract) {
                if (completion.redirect) throw new Error('Controlled external URL serialization failure');
                return prepareValidatedJson(req, 'deleteIdentityAccount', 200, completion, completion.resultingContext);
            }
            const reply = await profileController.deleteIdentityAccount(req, {username: user.username!}, prepareCompletion);
            expect(JSON.parse(reply.json)).toMatchObject({redirect: null,
                notice: {kind: 'info', messageKey: 'profile.accountDeletedProviderUnconfirmed'}});
            expect(provider).toHaveBeenCalledOnce();
            expect(delivery.deliver).toHaveBeenCalledOnce();
            expect(req.session.tokens).toBeUndefined();
            expect(JSON.stringify(reply)).not.toContain('synthetic-private-hint');
        } finally { provider.mockRestore(); delivery.prepared.mockRestore(); }
    }));

    /**
     * Refuse postcommit mail acceptance and retain local provider-bearing deletion without attempting a provider
     * handoff.
     */
    it('keeps provider-bearing deletion confirmed and local when mail delivery fails', withIntegrationDatabaseFixture(async () => {
        const {req} = await ordinaryLogoutFixture('account');
        const user = req.session.auth!.user!;
        req.session.tokens = {access_token: 'synthetic-private-access', token_type: 'bearer'};
        await persistSession(req.session);
        const delivery = deletionDelivery(false);
        const provider = vi.spyOn(oidc, 'prepareProviderLogout');
        try {
            await expect(profileController.deleteIdentityAccount(req, {username: user.username!}))
                .resolves.toMatchObject({redirect: null,
                    notice: {kind: 'info', messageKey: 'profile.accountDeletedDeliveryUnconfirmed'}});
            expect(provider).not.toHaveBeenCalled();
            expect(delivery.deliver).toHaveBeenCalledOnce();
            expect(await userService.getUserById(user.id)).toBeNull();
            expect((await readStoredSession(req.sessionStore, req.sessionID))?.tokens).toBeUndefined();
        } finally { provider.mockRestore(); delivery.prepared.mockRestore(); }
    }));

    /**
     * Prepare a provider logout URL from controlled discovery metadata only after the real local Session is
     * anonymous.
     */
    it('preserves a successful provider handoff after confirmed local sign-out', withIntegrationDatabaseFixture(async () => {
        const {req} = await ordinaryLogoutFixture('account');
        req.session.tokens = {id_token: 'provider-hint', access_token: 'private-access', token_type: 'bearer'};
        await persistSession(req.session);
        const configuration = vi.spyOn(settings, 'value', 'get').mockReturnValue({...settings.value, initialized: true,
            oidcIssuerBaseUrl: 'https://identity.example.test', rootUrl: 'https://surveyor.example.test'});
        const discovery = vi.spyOn(openid, 'discovery').mockResolvedValue({serverMetadata() {
                return {end_session_endpoint: 'https://identity.example.test/logout'};
            }} as unknown as openid.Configuration);
        try {
            await oidc.initOIDC();
            const outcome = await userController.logoutUserOidc(req.session, 'outcome');
            const target = new URL(outcome.redirect);
            expect(target.origin + target.pathname).toBe('https://identity.example.test/logout');
            expect(target.searchParams.get('id_token_hint')).toBe('provider-hint');
            expect(target.searchParams.get('post_logout_redirect_uri')).toBe('https://surveyor.example.test');
            expect(outcome.providerLogout).toBeUndefined();
            expect((await readStoredSession(req.sessionStore, req.sessionID))?.auth).toBeUndefined();
        } finally { discovery.mockRestore(); configuration.mockRestore(); }
    }));
});
