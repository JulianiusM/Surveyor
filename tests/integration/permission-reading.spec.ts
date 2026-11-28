/**
 * Exercises prepared normalized ordinary reading against actual roots, identities and held source snapshots.
 * The shared read owner must authenticate supplied control, capture resource/actor inputs before waits,
 * qualify current Read and only then invoke real source callbacks. Cases preserve anonymous Everyone
 * access, exact stored UUID spelling, ordinary inheritance qualification and independent Event/card/child
 * read gates. Survey supplies a real outside-initial-host source without inventing ballot/private output.
 * Missing, denied and unavailable evidence remain distinct, and protected output never borrows an older
 * ordinary permission cache. These direct operations do not activate normalized production routes or
 * convert legacy grants; guarded setup and drain hooks retain registered fixture callback lifetime.
 */

import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import type {EntityManager} from 'typeorm';
import type {PermissionCell, PermissionHeaderTarget, PermissionStoredDecision, PermissionResourceReference, PermissionReadContext, SessionLike} from '../../src/types/server/PermissionTypes';

import type {TestIdentifierRow, TestTitledIdentifierRow, TestValueFactory} from '../../src/types/tests/TestTypes';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {Guest} from '../../src/backend/modules/database/entities/user/Guest';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {SurveyCombination} from '../../src/backend/modules/database/entities/surveys/SurveyCombination';
import {SurveyResponse} from '../../src/backend/modules/database/entities/surveys/SurveyResponse';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {
    PermissionAudiencePolicy,
} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {getListSnapshotRoot} from '../../src/backend/modules/database/services/lists/ListService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {closePermissionPolicyCache} from '../../src/backend/modules/permissions/evaluation/evaluator';
import {
    permissionReadAllows, readPermissionHeaderPath, withPermissionEventAttachmentRead, withPermissionResourceRead,
} from '../../src/backend/modules/permissions/reading/reading';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {readPermissionPageEntry} from '../../src/backend/middleware/guestFlowFactory';
import {readPermissionSurveyContent, readPermissionSurveyView} from '../../src/backend/modules/survey/reading';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {persistSession} from '../../src/backend/modules/lib/identity/session';
import settings from '../../src/backend/modules/settings';
import {persistIntegrationPermissionSession, persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

const reading: PermissionStoredDecision = {capability: 'resource.read', responsibility: 'use', value: 'allow'};
const description: PermissionStoredDecision = {capability: 'description.read', responsibility: 'use', value: 'allow'};

/** Start an isolated ordinary cache that can retain entries across this fixture's real writes. */
async function withOrdinaryCache<Result>(operation: TestValueFactory<Promise<Result>>): Promise<Result> {
    const ttl = settings.value.permissionPolicyCacheTtlMs;

    // Cache settings are captured on first use. Keep the witness independent of the host's short configured expiry.
    closePermissionPolicyCache();
    settings.value.permissionPolicyCacheTtlMs = 10_000;
    try {
        return await operation();
    } finally {
        closePermissionPolicyCache();
        settings.value.permissionPolicyCacheTtlMs = ttl;
    }
}

/**
 * Build an account actor from only the supplied Profile UUID and its real User owner ID.
 * These independent scalar objects let capture tests mutate their own request without editing ORM rows.
 * The production read owner still revalidates control; the helper creates no Session record, cookie
 * or assumed permission result.
 */
function actor(profile: Profile): SessionLike {
    return {profile: {id: profile.id}, auth: {user: {id: profile.user!.id}}};
}

/**
 * Persist a genuine requested root with its supplied owner and optional real Event relationship.
 * Default to Packing and return the universal reference while retaining explicit private title/description
 * and fixture dates. No legacy defaults or invented grant rows accompany the source; each case writes
 * only its deliberate canonical/compiled policy cells afterward.
 */
async function root(ownerId: string, type: PermissionResourceReference['resourceType'] = 'packing', eventId?: string) {
    const entity = await getRootRepository(AppDataSource.manager, type).save({id: randomUUID(), owner: {id: ownerId},
        title: `Protected ${type}`, description: 'Private source description', startDate: '2027-06-01', endDate: '2027-06-03',
        ...(eventId ? {event: {id: eventId}} : {})});
    return {resourceType: type, resourceId: entity.id} satisfies PermissionResourceReference;
}

/**
 * Persist the supplied personal/audience decisions through the actual normalized source-lock and writer owners.
 * Declare personal Profile references before locking and reuse the held manager for canonical/compiled changes.
 * The later read still performs current authority and source admission rather than consuming a fixture
 * permission mock or a separately maintained policy shape.
 */
async function write(resource: PermissionResourceReference, target: PermissionHeaderTarget, changes: readonly PermissionCell[]) {
    await withLockedPermissionWrite(resource, target.kind === 'personal' ? [target.profileId] : [],

        /**
         * Apply the supplied personal or audience decisions through the canonical/compiled writer on this held manager.
         * The enclosing helper declares personal references before coordination and awaits this returned write.
         * Persistence failures remain real failures of the fixture; the callback neither evaluates Read nor
         * returns a canned admission result to the later consumer.
         */
        manager => writePermissionDecisions(manager, resource, target, changes));
}

/**
 * Load the admitted source title on the exact EntityManager and resource reference supplied by the read owner.
 * Require an active real transaction, then query the actual root ID/title through its typed repository.
 * A vanished admitted source rejects instead of returning a placeholder; no separate request or private
 * identity/description projection is introduced by this source callback.
 */
async function sourceTitle(manager: EntityManager, context: PermissionReadContext): Promise<string> {

    // Inspect the manager delivered by the production read owner before loading the source title on that same snapshot.
    expect(manager.queryRunner?.isTransactionActive).toBe(true);
    const row = await getRootRepository(manager, context.resource.resourceType).createQueryBuilder('loaded')
        .select('loaded.id', 'id').addSelect('loaded.title', 'title')
        .where({id: context.resource.resourceId}).getRawOne<TestTitledIdentifierRow>();
    if (!row) throw new Error('Admitted fixture source disappeared');
    return row.title;
}

/**
 * Register the prepared normalized ordinary-read foundation over real roots, relationships and authority rows.
 * Cases check current Read before source callbacks, captured actor/resource input, physical UUID spelling,
 * qualified linked membership and independent attachment gates while preserving missing/denied/unavailable outcomes.
 * This suite defines dormant entry-point tests rather than production route adoption; hooks own tracked database lifetime.
 */
describe('normalized ordinary resource reading foundation', () => {
    beforeAll(

        /**
         * Initialize the guarded disposable schema through the shared tracked integration fixture wrapper.
         * Await real setup under the unchanged budget before cases allocate independent sources and actors.
         * This hook seeds no permission cache, generated view or admitted read context.
         */
        async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
    beforeEach(drainIntegrationDatabaseFixtures);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(

        /**
         * Drain registered reading scenarios before closing this file's integration datasource.
         * Retain callback-owned transaction/cleanup completion and original test rejections after failure.
         * The hook performs no source conversion, automatic retry or normalized route activation.
         */
        async () => { await drainIntegrationDatabaseFixtures(); await closeIntegrationDatabase(); });

    /**
     * Store a real Event header reference and grant only header editing to a nonowner.
     * Reading still requires ordinary Read; explicit anonymous Everyone Read works, while personal Deny
     * revokes the account read independently. A permitted missing header retains its distinct not-found
     * outcome rather than exposing a path or treating edit authority as disclosure permission.
     */
    it('requires current Read for actual Event header paths, separately from edit authority and missing bytes', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const editor = await persistIntegrationProfile();
        const event = await root(owner.id, 'event');
        const request = {resource: event, session: actor(editor)};

        // Store an actual internal header reference and demonstrate that editing the header alone does not authorize reading it.
        await getRootRepository(AppDataSource.manager, 'event').update(event.resourceId, {headerImg: 'private-event-header.png'});
        await write(event, {kind: 'personal', profileId: editor.id}, [
            {capability: 'resource.header.edit', responsibility: 'use', value: 'allow'}]);
        await expect(readPermissionHeaderPath(request)).rejects.toMatchObject({status: 403});

        // Independently allow anonymous Read, revoke the identified reader with a personal Deny, then distinguish an admitted missing header.
        await write(event, {kind: 'audience', audience: 'everyone'}, [reading]);
        expect(await readPermissionHeaderPath({resource: event, session: {}})).toBe('private-event-header.png');
        await write(event, {kind: 'personal', profileId: editor.id}, [{...reading, value: 'deny'}]);
        await expect(readPermissionHeaderPath(request)).rejects.toMatchObject({status: 403});
        await getRootRepository(AppDataSource.manager, 'event').update(event.resourceId, {headerImg: null});
        await expect(readPermissionHeaderPath({resource: event, session: {}})).rejects.toMatchObject({status: 404});
    }));

    /**
     * Prepare standalone and Event-linked roots plus an actual Event registrant with no child Read.
     * Both page entries must deny instead of borrowing standalone Profile or registration admission.
     * Explicit Everyone Read admits anonymous standalone entry, while a missing root keeps its separate
     * localized not-found outcome through the actual shared page-entry representation.
     */
    it('uses current ordinary Read for shared page entry without a standalone Profile or registration shortcut', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const visitor = await persistIntegrationProfile();
        const event = await root(owner.id, 'event');
        const plan = await root(owner.id, 'activity', event.resourceId);
        const standalone = await root(owner.id, 'packing');
        await AppDataSource.getRepository(EventRegistration).save({event: {id: event.resourceId}, profile: {id: visitor.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});

        // Compare standalone Profile presence and linked Event participation against the same current Read requirement.
        for (const resource of [standalone, plan]) {
            expect(await readPermissionPageEntry(resource, actor(visitor))).toEqual({entry: {
                kind: 'denied', status: 403, messageKey: 'api:errors.FORBIDDEN'}, guest: null});
        }

        // Grant the standalone source explicitly and retain a separate localized not-found outcome for a nonexistent root.
        await write(standalone, {kind: 'audience', audience: 'everyone'}, [reading]);
        expect(await readPermissionPageEntry(standalone, {})).toEqual({entry: {kind: 'render'}, guest: null});
        expect(await readPermissionPageEntry({...standalone, resourceId: randomUUID()}, {})).toEqual({entry: {
            kind: 'denied', status: 404, messageKey: 'packing.notFound'}, guest: null});
    }));

    /** Explain the real current commitment only to its controlled Profile and disclose only the owner name. */
    it('explains ordinary denial only to the holder of an exact current commitment', withIntegrationDatabaseFixture(async function deniedCommitment() {
        const owner = await persistIntegrationProfile({name: 'Meeting organizer'});
        const holder = await persistIntegrationProfile();
        const outsider = await persistIntegrationProfile();
        const event = await root(owner.id, 'event');
        const child = await root(owner.id, 'packing', event.resourceId);
        const elsewhere = await root(owner.id, 'packing');
        const registrations = AppDataSource.getRepository(EventRegistration);
        const registration = await registrations.save({event: {id: event.resourceId}, profile: {id: holder.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: elsewhere.resourceId},
            title: 'Other list item', position: 1});
        await AppDataSource.getRepository(PackingAssignment).insert({entity: {id: child.resourceId}, item: {id: item.id},
            profile: {id: holder.id}});

        // Signed-out entry offers identification without disclosing a current commitment or its owner.
        expect(await readPermissionPageEntry(event, {})).toEqual({
            entry: {kind: 'redirect', url: `/event/${event.resourceId}/guest`, notice: null}, guest: null,
        });

        // Membership in the parent, an assignment whose item belongs elsewhere and false Profile control never qualify.
        const denial = {kind: 'denied', status: 403, messageKey: 'api:errors.FORBIDDEN'};
        for (const [resource, viewer] of [[event, actor(outsider)], [child, actor(holder)],
            [event, {profile: {id: holder.id}, auth: {user: outsider.user!}}]] as const) {
            expect(await readPermissionPageEntry(resource, viewer)).toEqual({entry: denial, guest: null});
        }
        const reply = await readPermissionPageEntry(event, actor(holder));
        expect(contractValidator('PageEntryOutcome')(reply.entry)).toBe(true);
        expect(reply).toEqual({entry: {...denial, commitment: {ownerName: 'Meeting organizer'}}, guest: null});
        expect(JSON.stringify(reply)).not.toContain(owner.user!.email);
        const request = await persistIntegrationPermissionSession(holder);
        const admission = captureApiSessionAdmission(request);

        // A still-controlled Profile cannot use a receipt from an older generation of the same Session.
        request.session.frontendContext = 'changed-permission-page-generation';
        await persistSession(request.session);
        await expect(readPermissionPageEntry(event, actor(holder), admission))
            .rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});

        // Ending the actual saved commitment removes the explanation. An explicit public Read renders normally.
        await registrations.delete(registration.id);
        expect(await readPermissionPageEntry(event, actor(holder))).toEqual({entry: denial, guest: null});
        await write(event, {kind: 'audience', audience: 'everyone'}, [reading]);
        expect(await readPermissionPageEntry(event, {})).toEqual({entry: {kind: 'render'}, guest: null});
    }));

    /**
     * Reject an unauthorized callback without invoking it, then start an owner read and mutate the caller's
     * resource/Profile/User scalar objects before it settles. The read must keep its captured real source
     * and frozen allowed-pair collection. Actual Survey participation supplies no entry shortcut, and later
     * public structure/view reads omit ballots, private description and command evidence unless independently allowed.
     */
    it('gates actual source callbacks on Read and captures the resource and controller before waiting', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const outsider = await persistIntegrationProfile();
        const resource = await root(owner.id, 'survey');
        const other = await root(outsider.id, 'survey');

        // Count the real output callback so denied admission must fail before any source work is invoked.
        let calls = 0;
        await expect(withPermissionResourceRead({resource, session: actor(outsider)},

            /**
             * Expose an accidental output invocation by incrementing the shared count before observing transaction state.
             * The outsider lacks Read, so the enclosing refusal must occur before this callback runs at all.
             * Its returned manager observation would only describe an admitted invocation; it grants no authority
             * and performs no independent persistence query.
             */
            async manager => {
                calls++;
                return manager.queryRunner?.isTransactionActive;
            })).rejects.toMatchObject({status: 403});
        expect(calls).toBe(0);

        // Start an owner read with mutable request scalars; changing those original objects must not retarget the captured read.
        const request = {resource: {...resource}, session: actor(owner)};
        const pending = withPermissionResourceRead(request,

            /**
             * Inspect the admitted immutable context and load the captured Survey title on the supplied held manager.
             * Require exactly the public context fields, frozen allowed pairs, ordinary Read and the original owner
             * recipient. Mutations to the caller's resource/Profile/User objects after starting the read must not
             * change these observations or the source selected by sourceTitle.
             */
            async (manager, context) => {
                expect(Object.keys(context).sort()).toEqual(['allowedPairs', 'recipient', 'resource']);
                expect(permissionReadAllows(context, reading)).toBe(true);
                expect(Object.isFrozen(context.allowedPairs)).toBe(true);
                expect(context.recipient.profileId).toBe(owner.id);
                return sourceTitle(manager, context);
            });
        request.resource.resourceId = other.resourceId;
        request.session.profile!.id = outsider.id;
        request.session.auth!.user!.id = outsider.user!.id;
        expect(await pending).toBe('Protected survey');

        // Persist an actual Survey combination and response to challenge structural disclosure with real participation evidence.
        const combination = await AppDataSource.getRepository(SurveyCombination).save({entity: {id: resource.resourceId},
            title: 'Last Monday', weekday: 'MON', nthWeek: 'LAST'});
        await AppDataSource.getRepository(SurveyResponse).save({entity: {id: resource.resourceId}, item: {id: combination.id},
            profile: {id: outsider.id}, answer: 'maybe'});

        // Actual response participation is no ordinary-entry shortcut, and structural Read invents no ballot output.
        await expect(readPermissionSurveyContent(resource.resourceId, actor(outsider))).rejects.toMatchObject({status: 403});
        await write(resource, {kind: 'audience', audience: 'everyone'}, [reading]);
        const structure = await readPermissionSurveyContent(resource.resourceId, {});
        expect(structure).toEqual({resource, title: 'Protected survey',
            combinations: [{id: combination.id, weekday: 'MON', nthWeek: 'LAST'}]});
        expect(Object.hasOwn(structure, 'responses')).toBe(false);
        expect(Object.hasOwn(structure, 'ownAnswers')).toBe(false);
        expect(JSON.stringify(structure)).not.toContain(outsider.id);
        const ordinaryView = await readPermissionSurveyView(resource.resourceId, {});
        expect(contractValidator('SurveyView')(ordinaryView)).toBe(true);
        expect(ordinaryView.combinations).toEqual([{id: String(combination.id), weekday: 'MON', nthWeek: 'LAST'}]);
        for (const field of ['description', 'responses', 'ownAnswers', 'profileName', 'capabilities']) {
            expect(Object.hasOwn(ordinaryView, field)).toBe(false);
        }
        expect(JSON.stringify(ordinaryView)).not.toContain(outsider.id);
        expect((await readPermissionSurveyContent(resource.resourceId, actor(owner))).description).toBe('Private source description');
    }));

    /**
     * Accept Event Read for the child and compare a real registered Guest with broad unregistered accounts.
     * A named grant must match the same Read pair; unrelated description rights cannot qualify inheritance.
     * A separate local child Read remains valid despite parent Read Deny, without disclosing the parent page.
     */
    it('reads linked content for a real registrant or same-pair named recipient while keeping the broad nonregistrant out', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const outsider = await persistIntegrationProfile();
        const named = await persistIntegrationProfile();
        const guest = await AppDataSource.getRepository(Guest).save({id: randomUUID(), username: 'P5 registered guest', token: randomUUID()});
        const registrant = await AppDataSource.getRepository(Profile).save({id: randomUUID(), name: 'Registered guest', guest});
        const event = await root(owner.id, 'event');
        const plan = await root(owner.id, 'activity', event.resourceId);
        await write(event, {kind: 'audience', audience: 'profile'}, [reading]);

        // Accept Event Read on the child and compare a real registered Guest with broad and same-pair named account recipients.
        await AppDataSource.getRepository(PermissionAcceptance).save({...plan, capability: reading.capability, responsibility: reading.responsibility});
        await AppDataSource.getRepository(EventRegistration).save({event: {id: event.resourceId}, profile: {id: registrant.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        expect(await withPermissionResourceRead({resource: plan, session: {profile: {id: registrant.id}, auth: {guest}}}, sourceTitle))
            .toBe('Protected activity');
        await expect(withPermissionResourceRead({resource: plan, session: actor(outsider)}, sourceTitle)).rejects.toMatchObject({status: 403});

        // Keep named inheritance qualification pair-specific: a description grant cannot substitute for ordinary Read.
        await write(event, {kind: 'personal', profileId: named.id}, [description]);
        await expect(withPermissionResourceRead({resource: plan, session: actor(named)}, sourceTitle)).rejects.toMatchObject({status: 403});
        await write(event, {kind: 'personal', profileId: named.id}, [reading]);
        expect(await withPermissionResourceRead({resource: plan, session: actor(named)}, sourceTitle)).toBe('Protected activity');

        // A readable child does not need ordinary parent Read. The named local source remains independent.
        await write(plan, {kind: 'personal', profileId: outsider.id}, [reading]);
        await write(event, {kind: 'personal', profileId: outsider.id}, [{...reading, value: 'deny'}]);
        expect(await withPermissionResourceRead({resource: plan, session: actor(outsider)}, sourceTitle)).toBe('Protected activity');
    }));

    /**
     * Persist an uppercase UUID reference and independently read the engine's actual stored spelling.
     * Submit an equivalent lowercase reference through the prepared read owner and require both its context
     * and downstream Packing snapshot to retain that exact physical key. The assertion covers native UUID
     * canonicalization and retained text without changing schema or inventing an engine-specific rewrite.
     */
    it('retains the actual stored UUID spelling for downstream prepared source readers', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const suppliedId = `ABCDEF${randomUUID().slice(6).toUpperCase()}`;
        await getRootRepository(AppDataSource.manager, 'packing').save({id: suppliedId, owner: {id: owner.id}, title: 'Physical source key'});

        // Observe the stored primary key independently so native UUID canonicalization and retained text spelling have the same exact oracle.
        const actual = await getRootRepository(AppDataSource.manager, 'packing').createQueryBuilder('physical')
            .select('physical.id', 'id').where({id: suppliedId}).getRawOne<TestIdentifierRow>();
        expect(actual).toBeDefined();
        const title = await withPermissionResourceRead({resource: {resourceType: 'packing', resourceId: suppliedId.toLowerCase()},
            session: actor(owner)},

            /**
             * Compare the admitted resource key and the real Packing source with the independently observed physical UUID.
             * Use this exact snapshot manager for the downstream loader, retaining native UUID canonicalization
             * or existing text spelling as stored. Return only the source title; source lookup failures propagate
             * and the callback performs no schema rewrite or permission substitution.
             */
            async (manager, context) => {

                // Native MariaDB UUID storage canonicalizes case; retained MySQL text keeps the uppercase spelling.
                // Exact equality to independently read storage proves propagation without altering any schema.
                expect(context.resource.resourceId).toBe(actual!.id);
                const source = await getListSnapshotRoot('packing', context.resource.resourceId, manager);
                expect(source?.id).toBe(actual!.id);
                return source?.title;
            });
        expect(title).toBe('Physical source key');
    }));

    /**
     * Deny an anonymous read first, then permit it through explicit Everyone Read.
     * A partial Profile-only actor still requires authentication evidence, and a foreign User paired with
     * the owner's Profile must reject current control instead of falling back to the newly public audience.
     */
    it('admits anonymous Everyone Read but rejects partial and foreign control instead of borrowing that audience', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const other = await persistIntegrationProfile();
        const resource = await root(owner.id);

        // Establish denied anonymous entry, then grant Everyone Read while preserving rejection of partial and foreign actor control.
        await expect(withPermissionResourceRead({resource, session: {}}, sourceTitle)).rejects.toMatchObject({status: 403});
        await write(resource, {kind: 'audience', audience: 'everyone'}, [reading]);
        expect(await withPermissionResourceRead({resource, session: {}}, sourceTitle)).toBe('Protected packing');
        await expect(withPermissionResourceRead({resource, session: {profile: {id: owner.id}}}, sourceTitle)).rejects.toMatchObject({status: 401});
        await expect(withPermissionResourceRead({resource, session: {profile: {id: owner.id}, auth: {user: other.user!}}}, sourceTitle))
            .rejects.toMatchObject({status: 403});
    }));

    /**
     * Exercise each missing Event/card/child gate against the actual attachment source callback.
     * Only all three grants permit one invocation; a foreign parent-child relationship still rejects and
     * leaves that count unchanged. Verify no registration exists so named source authority cannot be
     * confused with an Event membership shortcut.
     */
    it('requires Event Read, ordinary card display and actual child Read independently without registration', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const event = await root(owner.id, 'event');
        const child = await root(owner.id, 'packing', event.resourceId);
        const elsewhere = await root(owner.id, 'event');
        const request = {resource: event, session: actor(viewer)};
        const target = {kind: 'personal' as const, profileId: viewer.id};
        const display: PermissionCell = {capability: 'event.attachments.read', responsibility: 'use', value: 'allow'};
        let calls = 0;

        /**
         * Observe invocation only after the Event, card-display and actual child Read gates have all passed.
         * Count that callback, require its captured resource to be the expected child and reuse the real title loader.
         * The callback adds no registration or parent grant; the surrounding case checks every refusal leaves
         * the count unchanged and later verifies the admitted viewer remains unregistered.
         */
        async function attachmentTitle(manager: EntityManager, context: PermissionReadContext): Promise<string> {
            calls++;
            expect(context.resource).toEqual(child);
            return sourceTitle(manager, context);
        }

        // Remove each Event/card/child gate in turn and require the actual source callback count to remain zero.
        await write(event, target, [reading]);
        await write(child, target, [reading]);
        await expect(withPermissionEventAttachmentRead(request, child, attachmentTitle)).rejects.toMatchObject({status: 403});
        expect(calls).toBe(0);
        await write(event, target, [display, {...reading, value: 'deny'}]);
        await expect(withPermissionEventAttachmentRead(request, child, attachmentTitle)).rejects.toMatchObject({status: 403});
        expect(calls).toBe(0);
        await write(event, target, [reading]);
        await write(child, target, [{...reading, value: 'deny'}]);
        await expect(withPermissionEventAttachmentRead(request, child, attachmentTitle)).rejects.toMatchObject({status: 403});
        expect(calls).toBe(0);

        // Complete all three grants for one successful callback, then reject a different parent without invoking it again.
        await write(child, target, [reading]);
        expect(await withPermissionEventAttachmentRead(request, child, attachmentTitle)).toBe('Protected packing');
        expect(calls).toBe(1);
        await write(elsewhere, target, [reading, display]);
        await expect(withPermissionEventAttachmentRead({resource: elsewhere, session: actor(viewer)}, child, attachmentTitle))
            .rejects.toMatchObject({status: 404});
        expect(calls).toBe(1);
        expect(await AppDataSource.getRepository(EventRegistration).countBy({event: {id: event.resourceId}, profile: {id: viewer.id}})).toBe(0);
    }));

    /**
     * Reject missing sources before loading output, then prime ordinary permission Allow and revoke it.
     * The protected read must use fresh Deny rather than cached permission. Finally persist malformed
     * compiled Allow/Deny evidence and require source-unavailable without invoking output even for the owner;
     * restore the exact policy data in finally so the actual corruption fixture cannot leak to later work.
     */
    it('keeps missing, denied and unavailable sources distinct and never loads output from an old ordinary cache', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const resource = await root(owner.id);
        let calls = 0;
        await expect(withPermissionResourceRead({resource: {...resource, resourceId: randomUUID()}, session: actor(owner)},

            /**
             * Count any output callback reached for the deliberately nonexistent resource.
             * Current source admission must reject with not-found before invoking this function, leaving the count
             * unchanged. The callback intentionally has no content return or write, so the test observes whether
             * output execution itself crossed the missing-source boundary.
             */
            async () => {
                calls++;
            })).rejects.toMatchObject({status: 404});
        expect(calls).toBe(0);

        // The same shared page entry used by the routers retains only its render envelope across a policy write.
        await withOrdinaryCache(async function readAcrossRevocation() {
            const target = {kind: 'personal', profileId: viewer.id} as const;
            const session = actor(viewer);
            await write(resource, target, [reading]);
            expect(await readPermissionPageEntry(resource, session)).toEqual({entry: {kind: 'render'}, guest: null});
            await write(resource, target, [{...reading, value: 'deny'}]);
            expect(await readPermissionPageEntry(resource, session)).toEqual({entry: {kind: 'render'}, guest: null});
            await expect(withPermissionResourceRead({resource, session}, sourceTitle)).rejects.toMatchObject({status: 403});

            // A cached negative never supplies the conclusive denial: a current Allow must still render.
            closePermissionPolicyCache();
            expect(await readPermissionPageEntry(resource, session)).toEqual({entry: {
                kind: 'denied', status: 403, messageKey: 'api:errors.FORBIDDEN'}, guest: null});
            await write(resource, target, [reading]);
            expect(await readPermissionPageEntry(resource, session)).toEqual({entry: {kind: 'render'}, guest: null});
        });

        // Persist valid audience evidence, corrupt its compiled vectors for the unavailable branch, and restore the exact data in finally.
        const repository = AppDataSource.getRepository(PermissionAudiencePolicy);
        const data = inlinePolicyData(resource.resourceType, [reading]);
        const policy = await repository.save({...resource, audience: 'everyone', policyData: data});
        try {
            await repository.update(policy.id, {policyData: {...data, allow: Buffer.from([1]), deny: Buffer.from([1])}});
            await expect(withPermissionResourceRead({resource, session: actor(owner)},

                /**
                 * Count any output callback reached while actual compiled audience evidence is malformed.
                 * Even owner authority must retain the unavailable-source result before output executes, leaving the
                 * count unchanged. The surrounding finally restores the original policy data after this refusal;
                 * this callback does not conceal or repair that real source corruption.
                 */
                async () => { calls++; }))
                .rejects.toMatchObject({status: 503});
            expect(calls).toBe(0);
        } finally {
            await repository.update(policy.id, {policyData: data});
        }
    }));

    /** Challenge a cached positive entry with current Session and root admission. */
    it('refuses a cached page grant for an obsolete Session or a removed root', withIntegrationDatabaseFixture(async function cachedEntryAdmission() {
        await withOrdinaryCache(async function readAcrossSourceChanges() {
            const owner = await persistIntegrationProfile();
            const resource = await root(owner.id);
            const request = await persistIntegrationPermissionSession(owner);
            const admission = captureApiSessionAdmission(request);
            const session = actor(owner);
            expect(await readPermissionPageEntry(resource, session, admission)).toEqual({entry: {kind: 'render'}, guest: null});

            // The same Profile still owns this resource. Its earlier stored Session generation cannot use the warm Allow.
            request.session.frontendContext = 'obsolete-cached-page-generation';
            await persistSession(request.session);
            await expect(readPermissionPageEntry(resource, session, admission))
                .rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});

            // Current admitted entry after actual deletion must identify absence even while the Allow remains cached.
            await getRootRepository(AppDataSource.manager, resource.resourceType).delete(resource.resourceId);
            expect(await readPermissionPageEntry(resource, session, captureApiSessionAdmission(request))).toEqual({entry: {
                kind: 'denied', status: 404, messageKey: 'packing.notFound'}, guest: null});
        });
    }));
});
