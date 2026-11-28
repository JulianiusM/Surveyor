/**
 * Exercises prepared normalized Event-association and optional-inheritance operations on real root relationships.
 * Fixture grants use the canonical/compiled writer without legacy defaults, and actual ORM metadata decides
 * which resource kinds can attach to an Event. Cases protect independent child/destination consent,
 * atomic optional-pair qualification, current whole-set comparison and relationship-bound Event-side unlink.
 * The deliberate broad positive connection exception exposes only limited connection context/unlink,
 * independently from ordinary content Read or optional-policy visibility. Protected value fingerprints
 * and unauthorized no-op probes remain bounded. These direct operations do not activate production
 * association routes or convert stored legacy policy; guarded setup/drain hooks own registered fixture lifetime.
 */

import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import type {PermissionPair, PermissionResourceReference, PermissionEventReferenceRow, SessionLike} from '../../src/types/server/PermissionTypes';

import type {ApiFieldComparisonContext} from '../../src/types/shared/ApiTypes';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {
    getRootEventColumn, getRootRepository,
} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {evaluatePermissions} from '../../src/backend/modules/permissions/evaluation/evaluator';
import {
    readPreparedPermissionAssociation, readPreparedPermissionEventConnectionInventory, readPreparedPermissionEventUnlinkBaseline,
    readPreparedPermissionInheritance, reviewPreparedPermissionAssociation,
    reviewPreparedPermissionInheritance, savePreparedPermissionAssociation, savePreparedPermissionInheritance,
} from '../../src/backend/controller/entity/access';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {entityTag} from '../../src/backend/modules/api/transport';
import {rotateFrontendSessionContext} from '../../src/backend/modules/lib/identity/frontendSession';
import {persistSession} from '../../src/backend/modules/lib/identity/session';
import {
    changePermissionAssociation, readPermissionAssociation, readPermissionInheritance,
    replacePermissionInheritance,
} from '../../src/backend/modules/event/linkage';
import {persistIntegrationPermissionSession, persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

const connectionUses: readonly PermissionPair[] = [
    {capability: 'connections.read', responsibility: 'use'},
    {capability: 'connections.manage', responsibility: 'use'},
];
const reading: PermissionPair = {capability: 'resource.read', responsibility: 'use'};
const description: PermissionPair = {capability: 'description.read', responsibility: 'use'};

/**
 * Project the supplied persisted account Profile and its existing User relation into the operation's SessionLike input.
 * Preserve that exact controller identity for independent source authority and comparison checks.
 * No Session row, login exchange, cookie or permission grant is created by this fixture projection.
 */
function session(profile: Profile): SessionLike {
    return {profile, auth: {user: profile.user!}};
}

/**
 * Persist a genuine root of the requested type with its supplied owner and optional actual Event foreign key.
 * Return the universal resource reference while retaining explicit private title/description and fixture dates.
 * No legacy creation defaults or synthetic child-consent facts are installed; supported association behavior
 * must come from real root metadata and the production operation.
 */
async function resource(type: PermissionResourceReference['resourceType'], ownerId: string, eventId?: string) {
    const row = await getRootRepository(AppDataSource.manager, type).save({id: randomUUID(), owner: {id: ownerId},
        title: `${type} confidential title`, description: 'Protected business content', startDate: '2027-06-01', endDate: '2027-06-03',
        ...(eventId ? {event: {id: eventId}} : {})});
    return {resourceType: type, resourceId: row.id} satisfies PermissionResourceReference;
}

/**
 * Write explicit personal Allow cells for profileId through the real canonical/compiled source writer.
 * The default input contains only the two independent mandatory connection Uses; callers may supply
 * a different exact pair set. Declare the Profile reference before source locking and preserve one held
 * manager; this helper does not fabricate a current evaluator result or optional inheritance selection.
 */
async function grant(ref: PermissionResourceReference, profileId: string, pairs: readonly PermissionPair[] = connectionUses) {
    await withLockedPermissionWrite(ref, [profileId],

        /**
         * Write the supplied personal Allow cells on the manager whose Profile references were declared before locking.
         * The enclosing helper awaits the canonical/compiled writer on this same transaction; writer failures
         * propagate through the real coordination owner. The requested pairs remain explicit fixture input
         * rather than an already evaluated permission result.
         */
        manager => writePermissionDecisions(manager, ref,
            {kind: 'personal', profileId}, pairs.map(pair => ({...pair, value: 'allow'}))));
}

/**
 * Read this resource's actual stored Event reference through the root repository and declared relationship column.
 * Return null when the resource metadata supports no such column, retaining Survey's standalone boundary.
 * The helper supplies an independent persistence oracle for relink/unlink assertions and performs no
 * permission evaluation, fallback association lookup or source write.
 */
async function eventReference(ref: PermissionResourceReference): Promise<string | null> {

    // Use the real root metadata as the association boundary before selecting its stored parent key.
    const column = getRootEventColumn(AppDataSource.manager, ref.resourceType);
    if (!column) return null;

    // Unsupported roots have already returned; query only the actual relationship column for this root.
    const row = await getRootRepository(AppDataSource.manager, ref.resourceType).createQueryBuilder('root')
        .select(`root.${column}`, 'eventId').where({id: ref.resourceId}).getRawOne<PermissionEventReferenceRow>();
    return row!.eventId;
}

/**
 * Register dormant normalized association commands for actual child and destination Event relationships.
 * Cases vary independent connection consent, broad unlink exceptions, optional per-pair selections and current
 * whole-selection comparisons, including refused no-op probes and unsupported Survey associations.
 * The definition installs no live route adoption; guarded hooks and tracked case callbacks retain database ownership.
 */
describe('dormant guarded permission associations', () => {
    beforeAll(

        /**
         * Initialize the guarded disposable schema through the tracked integration fixture owner.
         * Await actual setup under the unchanged hook budget before cases allocate roots and explicit policies.
         * No association, comparison token or expected authority result is shared through this setup.
         */
        async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
    beforeEach(drainIntegrationDatabaseFixtures);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(

        /**
         * Await every registered association scenario before closing this file's integration datasource.
         * Original operation outcomes remain with their cases while callback-owned SQL and cleanup settle.
         * This hook starts no conversion, production route activation, cancellation or schema reset.
         */
        async () => {
            await drainIntegrationDatabaseFixtures();
            await closeIntegrationDatabase();
        });

    /** Read one Event's bounded connection fields, then use only Event authority to unlink the selected child. */
    it('reads bounded Event connections without ordinary Read and unlinks through the existing review', withIntegrationDatabaseFixture(async function eventInventory() {
        const eventOwner = await persistIntegrationProfile();
        const childOwner = await persistIntegrationProfile();
        const coordinator = await persistIntegrationProfile();
        const reader = await persistIntegrationProfile();
        const event = await resource('event', eventOwner.id);
        const other = await resource('event', eventOwner.id);
        const child = await resource('packing', childOwner.id, event.resourceId);
        const readable = await resource('drivers', childOwner.id, event.resourceId);
        const foreign = await resource('packing', childOwner.id, other.resourceId);
        await getRootRepository(AppDataSource.manager, 'packing').insert(Array.from({length: 23}, () => ({
            id: randomUUID(), owner: {id: childOwner.id}, event: {id: event.resourceId}, title: 'Additional connection',
        })));
        await grant(event, coordinator.id);
        await grant(other, coordinator.id);
        await grant(event, reader.id, [connectionUses[0]!]);
        await grant(readable, coordinator.id, [reading]);
        await withLockedPermissionWrite(event, [], manager => writePermissionDecisions(manager, event,
            {kind: 'audience', audience: 'everyone'}, [{...connectionUses[0]!, value: 'allow'}]));
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(coordinator));
        const observer = captureApiSessionAdmission(await persistIntegrationPermissionSession(reader));

        // A broad Event grant is real, but only a controlled Profile receives its mandatory child connection input.
        expect(await evaluatePermissions({resource: event, recipient: {accountKind: 'anonymous', profileId: null},
            context: 'connection', pairs: [connectionUses[0]!]})).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}]});
        await expect(readPreparedPermissionEventConnectionInventory(event.resourceId, {},
            {...observer, identity: {}, recognized: false, cookiePresent: false})).rejects.toMatchObject({status: 401});
        const accountOnly = await persistIntegrationPermissionSession(reader);
        delete accountOnly.session.profile;
        await persistSession(accountOnly.session);
        await expect(readPreparedPermissionEventConnectionInventory(event.resourceId, {}, captureApiSessionAdmission(accountOnly)))
            .rejects.toMatchObject({status: 401});

        // The Event's connection qualification exposes linked titles, including children the actor cannot open.
        const first = await readPreparedPermissionEventConnectionInventory(event.resourceId, {}, admission);
        expect(first.connections).toHaveLength(24);
        expect(first).toMatchObject({mayUnlink: true, nextCursor: expect.any(String)});
        const later = await readPreparedPermissionEventConnectionInventory(event.resourceId, {cursor: first.nextCursor!}, admission);
        expect(later.connections).toHaveLength(1);
        expect(later.nextCursor).toBeNull();
        const visible = [...first.connections, ...later.connections];
        expect(new Set(visible.map(row => row.connection.resource.resourceId)).size).toBe(25);
        expect(visible.filter(row => row.mayOpen).map(row => row.connection.resource)).toEqual([readable]);
        expect(visible.find(row => row.connection.resource.resourceId === child.resourceId)).toEqual({mayOpen: false,
            connection: {resource: child, title: 'packing confidential title', ownerName: childOwner.name,
                event: {id: event.resourceId, title: 'event confidential title'}}});
        expect(JSON.stringify(visible)).not.toContain('Protected business content');
        expect(JSON.stringify(visible)).not.toContain(foreign.resourceId);
        await expect(readPreparedPermissionEventConnectionInventory(other.resourceId, {cursor: first.nextCursor!}, admission))
            .rejects.toMatchObject({status: 400});

        // Selecting the exact linked child requires both Event Uses, independently from the inventory read.
        expect((await readPreparedPermissionEventConnectionInventory(event.resourceId, {}, observer)).mayUnlink).toBe(false);
        await expect(readPreparedPermissionEventUnlinkBaseline(event.resourceId, child, observer)).rejects.toMatchObject({status: 403});
        await expect(readPreparedPermissionEventUnlinkBaseline(event.resourceId, foreign, admission)).rejects.toMatchObject({status: 409});
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: child.resourceId},
            title: 'Surviving assigned item'});
        const assignment = await AppDataSource.getRepository(PackingAssignment).save({entity: {id: child.resourceId}, item: {id: item.id},
            profile: {id: childOwner.id}});
        await AppDataSource.getRepository(PermissionAcceptance).insert({...child, ...reading});
        const unlink = await readPreparedPermissionEventUnlinkBaseline(event.resourceId, child, admission);
        expect(unlink).toEqual({eventId: null, expectedEventId: event.resourceId, side: 'event', editToken: expect.any(String)});
        const review = await reviewPreparedPermissionAssociation(child, admission, unlink);
        expect(await eventReference(child)).toBe(event.resourceId);
        expect(await savePreparedPermissionAssociation(child, admission, unlink,
            {reviewToken: review.reviewToken, prospectiveGroupIds: review.prospectiveGroupIds})).toEqual({changed: true, eventId: null});
        expect(await eventReference(child)).toBeNull();
        expect(await AppDataSource.getRepository(PackingAssignment).existsBy({id: assignment.id})).toBe(true);
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(child)).toBe(0);
        await expect(readPreparedPermissionEventUnlinkBaseline(event.resourceId, child, admission)).rejects.toMatchObject({status: 409});
        await expect(reviewPreparedPermissionAssociation(child, admission, unlink)).rejects.toMatchObject({status: 409});
    }));

    /**
     * Compare actual Event ownership with the independent consent required by a separately owned child.
     * After granting only connection Uses, attempt to accept Event Read as its own missing qualification.
     * Require no relationship or selection row to survive that rejected combined command; a later valid
     * connection-only attach persists its Event without manufacturing optional inheritance.
     */
    it('requires independent child consent and rejects a self-authorizing optional selection atomically', withIntegrationDatabaseFixture(async () => {

        // Keep the child and destination independently owned so destination ownership cannot authorize the child.
        const owner = await persistIntegrationProfile();
        const helper = await persistIntegrationProfile();
        const event = await resource('event', helper.id);
        const child = await resource('packing', owner.id);
        const actor = session(helper);

        // Event ownership supplies no protected child ownership or independent child consent.
        await expect(changePermissionAssociation(child,
            {eventId: event.resourceId, expectedEventId: null}, actor)).rejects.toMatchObject({status: 403});
        expect(await eventReference(child)).toBeNull();
        await grant(child, helper.id);
        const baseline = await readPermissionAssociation(child, actor);

        // Newly accepted Event Read cannot supply its own current Use/Share qualification.
        await expect(changePermissionAssociation(child,
            {eventId: event.resourceId, expectedEventId: null, editToken: baseline.editToken, optionalPairs: [reading]}, actor))
            .rejects.toMatchObject({status: 403});
        expect(await eventReference(child)).toBeNull();
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(child)).toBe(0);

        // Reuse the still-current empty baseline for a connection-only attach and inspect both relationship and selection persistence.
        expect(await changePermissionAssociation(child,
            {eventId: event.resourceId, expectedEventId: null, editToken: baseline.editToken}, actor))
            .toEqual({changed: true, eventId: event.resourceId});
        expect(await eventReference(child)).toBe(event.resourceId);
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(child)).toBe(0);
    }));

    /**
     * Use the real child owner against a destination Event owned by another Profile.
     * A valid current child baseline cannot replace destination consent; the refused attachment stays null.
     * Grant the destination's independent connection Uses and require the same actual relationship to attach.
     */
    it('requires independent destination Event consent even for the protected child owner', withIntegrationDatabaseFixture(async () => {

        // Separate the destination owner from the admitted child owner to expose the second consent boundary.
        const owner = await persistIntegrationProfile();
        const eventOwner = await persistIntegrationProfile();
        const event = await resource('event', eventOwner.id);
        const child = await resource('drivers', owner.id);
        const actor = session(owner);
        const baseline = await readPermissionAssociation(child, actor);
        await expect(changePermissionAssociation(child,
            {eventId: event.resourceId, expectedEventId: null, editToken: baseline.editToken}, actor))
            .rejects.toMatchObject({status: 403});
        expect(await eventReference(child)).toBeNull();

        // Add only the missing destination connection Uses, then repeat against the unchanged child baseline.
        await grant(event, owner.id);
        await changePermissionAssociation(child,
            {eventId: event.resourceId, expectedEventId: null, editToken: baseline.editToken}, actor);
        expect(await eventReference(child)).toBe(event.resourceId);
    }));

    /**
     * Grant broad Event connection Uses and explicit local Deny to an unregistered helper on the attached child.
     * The mandatory exception permits limited title/owner/Event connection context and unlink, without
     * ordinary content Read or optional-selection disclosure. Hidden selection fingerprints remain opaque,
     * replacement still needs independent child consent, and unlink clears the actual optional acceptance rows.
     */
    it('allows the deliberate broad connection exception to inspect and unlink but not replace or read content', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const helper = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const destination = await resource('event', helper.id);
        const child = await resource('activity', owner.id, event.resourceId);
        const actor = session(helper);

        // Give the helper broad Event connection evidence and explicit child-local Deny, retaining the deliberate connection exception.
        await withLockedPermissionWrite(event, [],

            /**
             * Persist both mandatory connection Uses for the broad Profile audience on the held Event manager.
             * Keep this actual source separate from child-local authority so the later connection exception must
             * qualify real inherited evidence. The callback writes canonical/compiled cells through their existing
             * owner and propagates any source-write failure.
             */
            manager => writePermissionDecisions(manager, event,
                {kind: 'audience', audience: 'profile'}, connectionUses.map(pair => ({...pair, value: 'allow'}))));
        await withLockedPermissionWrite(child, [helper.id],

            /**
             * Persist explicit personal Deny for both child connection Uses on the held child manager.
             * The helper Profile was declared before locking; this real local policy challenges the deliberate
             * Event connection exception without changing ordinary child Read or fabricating evaluator output.
             * Source-write failures propagate to the case.
             */
            manager => writePermissionDecisions(manager, child,
                {kind: 'personal', profileId: helper.id}, connectionUses.map(pair => ({...pair, value: 'deny'}))));
        await AppDataSource.getRepository(PermissionAcceptance).save({...child, ...reading});
        const baseline = await readPermissionAssociation(child, actor);
        expect(baseline.connection).toEqual({resource: child, title: 'activity confidential title', ownerName: owner.name,
            event: {id: event.resourceId, title: 'event confidential title'}});
        expect(baseline.connection).not.toHaveProperty('description');

        // Connection-only actors receive comparison evidence without a guessable
        // fingerprint of private optional choices, including common empty/singleton sets.
        const comparison = JSON.parse(Buffer.from(baseline.editToken.slice(6, -1), 'base64url').toString('utf8')) as ApiFieldComparisonContext;
        expect(comparison.fields.accepted).not.toBe(entityTag('field', []));
        expect(comparison.fields.accepted).not.toBe(entityTag('field', [reading]));
        expect(await evaluatePermissions({resource: child, recipient: {accountKind: 'fullAccount', profileId: helper.id},
            context: 'sourceInspection', pairs: [reading]})).toMatchObject({status: 'complete', results: [{effectiveValue: 'unavailable'}]});
        await expect(readPermissionInheritance(child, actor)).rejects.toMatchObject({status: 403});
        await expect(changePermissionAssociation(child,
            {eventId: destination.resourceId, expectedEventId: event.resourceId, editToken: baseline.editToken}, actor))
            .rejects.toMatchObject({status: 403});
        expect(await eventReference(child)).toBe(event.resourceId);

        // Unlink through that limited connection authority and require actual optional acceptance cleanup in the same command.
        await changePermissionAssociation(child,
            {eventId: null, expectedEventId: event.resourceId, editToken: baseline.editToken}, actor);
        expect(await eventReference(child)).toBeNull();
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(child)).toBe(0);
    }));

    /**
     * Reject an Event-side unlink whose submitted relationship identifies the wrong current parent.
     * Move the actual child A to B and back using current baselines; prior optional selections stay cleared.
     * A fresh correctly bound Event-side unlink then removes the real relationship without restoring old policy.
     */
    it('rechecks the Event-side unlink relationship and never revives selections on A to B to A', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const first = await resource('event', owner.id);
        const second = await resource('event', owner.id);
        const child = await resource('packing', owner.id, first.resourceId);
        const actor = session(owner);
        await AppDataSource.getRepository(PermissionAcceptance).save({...child, ...reading});

        // Bind the first unlink attempt to the actual A relationship and reject a submitted B-side parent guess.
        const original = await readPermissionAssociation(child, actor);
        await expect(changePermissionAssociation(child,
            {eventId: null, expectedEventId: second.resourceId, side: 'event', editToken: original.editToken}, actor))
            .rejects.toMatchObject({status: 409});
        expect(await eventReference(child)).toBe(first.resourceId);

        // Relink A to B and back with a fresh intermediate baseline; historical optional choices must stay cleared.
        await changePermissionAssociation(child,
            {eventId: second.resourceId, expectedEventId: first.resourceId, editToken: original.editToken}, actor);
        const changed = await readPermissionAssociation(child, actor);
        await changePermissionAssociation(child,
            {eventId: first.resourceId, expectedEventId: second.resourceId, editToken: changed.editToken}, actor);
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(child)).toBe(0);

        // Read the restored A relationship anew before exercising its correctly bound Event-side unlink.
        const current = await readPermissionAssociation(child, actor);
        await changePermissionAssociation(child,
            {eventId: null, expectedEventId: first.resourceId, side: 'event', editToken: current.editToken}, actor);
        expect(await eventReference(child)).toBeNull();
    }));

    /**
     * Grant only the exact ordinary Read/Share pair and edit its optional inheritance independently of connection management.
     * The limited baseline/result must not reveal the private Event ID or its guessable comparison fingerprint.
     * An unauthorized replacement leaves the entire prior set intact, and mandatory connection Uses cannot
     * be submitted as optional selections or removed through this editor.
     */
    it('uses per-pair authority for optional edits and preserves the whole save when any selection is unauthorized', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const helper = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const child = await resource('packing', owner.id, event.resourceId);
        const actor = session(helper);

        // Qualify only the Read cell and its Share responsibility, then exercise the separate optional-source editor.
        await grant(child, helper.id, [reading, {...reading, responsibility: 'share'}]);
        const baseline = await readPermissionInheritance(child, actor);
        const result = await replacePermissionInheritance(child, {optionalPairs: [reading], editToken: baseline.editToken}, actor);
        expect(result).toEqual({changed: true});
        expect(JSON.stringify({result, baseline})).not.toContain(event.resourceId);

        // Decode the public comparison envelope only to reject a guessable raw parent fingerprint; the protected parent itself stays absent.
        const fields = JSON.parse(Buffer.from(baseline.editToken.slice(6, -1), 'base64url').toString('utf8')) as ApiFieldComparisonContext;
        expect(fields.fields.association).not.toBe(entityTag('field', event.resourceId));
        const current = await readPermissionInheritance(child, actor);
        expect(current.optionalPairs).toEqual([reading]);

        // No connection Manage is required to edit a separately qualified source pair.
        await expect(readPermissionAssociation(child, actor)).rejects.toMatchObject({status: 403});
        await expect(replacePermissionInheritance(child,
            {optionalPairs: [description], editToken: current.editToken}, actor)).rejects.toMatchObject({status: 403});
        expect((await readPermissionInheritance(child, actor)).optionalPairs).toEqual([reading]);
        await expect(replacePermissionInheritance(child,
            {optionalPairs: [connectionUses[0]!], editToken: current.editToken}, actor)).rejects.toThrow('Mandatory connection Use');
    }));

    /**
     * Use a stranger against linked and standalone roots with equal, different and null relationship guesses.
     * No matching/no-op payload may bypass admission or reveal existing selection state through its response.
     * Repeat with a stored nonempty selection and require unchanged relationship and acceptance rows after
     * every rejected probe, without needing a comparison token to expose the original admission boundary.
     */
    it('rejects unauthorized no-op source and optional-selection probes for linked and unlinked children', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const stranger = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const other = await resource('event', owner.id);
        const linked = await resource('packing', owner.id, event.resourceId);
        const standalone = await resource('packing', owner.id);
        const actor = session(stranger);

        // Probe both actual relationship states with the same unqualified actor before any stored optional selection is present.
        for (const child of [linked, standalone]) {

            // Equal and unequal guesses must have the same admission result. Omitting the token exposes
            // admission before comparison; even an empty actual change set must still require authority.
            for (const eventId of [event.resourceId, other.resourceId, null]) {
                await expect(changePermissionAssociation(child, {eventId, expectedEventId: eventId}, actor))
                    .rejects.toMatchObject({status: 403});
            }
            await expect(replacePermissionInheritance(child, {optionalPairs: []}, actor)).rejects.toMatchObject({status: 403});
            await expect(replacePermissionInheritance(child, {optionalPairs: [reading]}, actor)).rejects.toMatchObject({status: 403});
        }
        await AppDataSource.getRepository(PermissionAcceptance).save({...linked, ...reading});

        // A matching nonempty selection must not become a second oracle for protected policy choices.
        await expect(replacePermissionInheritance(linked, {optionalPairs: [reading]}, actor)).rejects.toMatchObject({status: 403});
        await expect(changePermissionAssociation(linked,
            {eventId: event.resourceId, expectedEventId: event.resourceId, optionalPairs: [reading]}, actor)).rejects.toMatchObject({status: 403});
        expect(await eventReference(linked)).toBe(event.resourceId);
        expect(await eventReference(standalone)).toBeNull();
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(linked)).toBe(1);
    }));

    /**
     * Require comparison evidence for optional selection Save and reject an old token after the set changes.
     * Restore the complete current set to its original empty value through a fresh baseline.
     * The original matching current-value token can then select another qualified pair, preserving whole-set
     * comparison without an invented revision history or automatic replay.
     */
    it('compares current whole selections and permits a changed then restored baseline without a revision counter', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const child = await resource('packing', owner.id, event.resourceId);
        const actor = session(owner);

        // Compare complete current selection values: require a baseline and reject it while the actual set differs.
        const original = await readPermissionInheritance(child, actor);
        await expect(replacePermissionInheritance(child, {optionalPairs: [reading]}, actor)).rejects.toMatchObject({status: 428});
        await replacePermissionInheritance(child, {optionalPairs: [reading], editToken: original.editToken}, actor);
        await expect(replacePermissionInheritance(child,
            {optionalPairs: [description], editToken: original.editToken}, actor)).rejects.toMatchObject({status: 412});
        expect((await readPermissionInheritance(child, actor)).optionalPairs).toEqual([reading]);

        // Restore the original empty set through a fresh token, then reuse the now-matching original value token for a different qualified selection.
        const current = await readPermissionInheritance(child, actor);
        await replacePermissionInheritance(child, {optionalPairs: [], editToken: current.editToken}, actor);
        await replacePermissionInheritance(child, {optionalPairs: [description], editToken: original.editToken}, actor);
        expect((await readPermissionInheritance(child, actor)).optionalPairs).toEqual([description]);
    }));

    /** Confirm the separately prepared relationship and optional changes through their original writer without granting new reads. */
    it('reviews standalone selection and unlink effects before committing the exact change', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const subject = await persistIntegrationProfile();
        const event = await resource('event', owner.id);
        const child = await resource('packing', owner.id, event.resourceId);
        const request = await persistIntegrationPermissionSession(owner);
        const admission = captureApiSessionAdmission(request);
        await grant(event, subject.id, [reading]);
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: child.resourceId},
            title: 'Retained packing assignment'});
        await AppDataSource.getRepository(PackingAssignment).save({entity: {id: child.resourceId}, item: {id: item.id}, profile: {id: subject.id}});

        // Preview adds no accepted row, and its comparison cannot authorize an altered optional selection.
        const baseline = await readPreparedPermissionInheritance(child, admission);
        expect(baseline).toEqual({optionalPairs: [], editToken: expect.any(String)});
        const selection = {optionalPairs: [reading], editToken: baseline.editToken};
        const additions = await reviewPreparedPermissionInheritance(child, admission, selection);
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(child)).toBe(0);
        expect(additions.accessChanges.find(change => change.subjectName === subject.name)?.pairs).toEqual(expect.arrayContaining([
            expect.objectContaining({pair: reading, proposed: {value: 'allow', attribution: 'limited'}}),
        ]));
        expect(JSON.stringify(additions)).not.toContain(event.resourceId);
        const selectionReceipt = {reviewToken: additions.reviewToken, prospectiveGroupIds: additions.prospectiveGroupIds};
        await expect(savePreparedPermissionInheritance(child, admission, {...selection, optionalPairs: [description]}, selectionReceipt))
            .rejects.toMatchObject({code: 'PRECONDITION_FAILED'});
        expect(await savePreparedPermissionInheritance(child, admission, selection, selectionReceipt)).toEqual({changed: true});

        // A reviewed normal no-op keeps the original omission rule for relationship comparison evidence.
        const noChange = {eventId: event.resourceId, expectedEventId: event.resourceId};
        const noChangeReview = await reviewPreparedPermissionAssociation(child, admission, noChange);
        expect(await savePreparedPermissionAssociation(child, admission, noChange,
            {reviewToken: noChangeReview.reviewToken, prospectiveGroupIds: noChangeReview.prospectiveGroupIds}))
            .toEqual({changed: false, eventId: event.resourceId});
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(child)).toBe(1);

        // Unlink separately removes the inherited source. Failure to prepare its response preserves every source row.
        const connection = await readPreparedPermissionAssociation(child, admission);
        const unlink = {eventId: null, expectedEventId: event.resourceId, editToken: connection.editToken};
        const removals = await reviewPreparedPermissionAssociation(child, admission, unlink);
        expect(removals.accessChanges.find(change => change.subjectName === subject.name)?.pairs).toEqual(expect.arrayContaining([
            expect.objectContaining({pair: reading, proposed: {value: 'unavailable', attribution: 'limited'}}),
        ]));
        const unlinkReceipt = {reviewToken: removals.reviewToken, prospectiveGroupIds: removals.prospectiveGroupIds};
        await expect(savePreparedPermissionAssociation(child, admission, unlink, unlinkReceipt, undefined, () => {
            throw new Error('Unlink receipt rejected');
        })).rejects.toThrow('Unlink receipt rejected');
        expect(await eventReference(child)).toBe(event.resourceId);
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(child)).toBe(1);

        // A stored Session change refuses the captured request and leaves the same relationship and selection in place.
        rotateFrontendSessionContext(request.session);
        await persistSession(request.session);
        await expect(savePreparedPermissionAssociation(child, admission, unlink, unlinkReceipt))
            .rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED', status: 409});
        expect(await eventReference(child)).toBe(event.resourceId);
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(child)).toBe(1);

        const currentAdmission = captureApiSessionAdmission(request);
        const refreshed = await reviewPreparedPermissionAssociation(child, currentAdmission, unlink);
        expect(await savePreparedPermissionAssociation(child, currentAdmission, unlink,
            {reviewToken: refreshed.reviewToken, prospectiveGroupIds: refreshed.prospectiveGroupIds})).toEqual({changed: true, eventId: null});
        expect(await eventReference(child)).toBeNull();
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(child)).toBe(0);
        expect(await AppDataSource.getRepository(PackingAssignment).countBy({entity: {id: child.resourceId}})).toBe(1);
    }));

    /**
     * Persist a genuine standalone Survey and Event, then invoke the shared association read/change owners.
     * Both operations must reject the unsupported relationship kind through actual metadata rather than
     * creating an Event field or optional acceptance rows merely because the permission contract is universal.
     */
    it('uses actual root relationship metadata instead of inventing Survey association support', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const child = await resource('survey', owner.id);
        const event = await resource('event', owner.id);
        const actor = session(owner);

        // Ask the common owner about a genuine Survey root; unsupported relationship metadata must reject before any acceptance row appears.
        await expect(readPermissionAssociation(child, actor)).rejects.toMatchObject({status: 400});
        await expect(changePermissionAssociation(child,
            {eventId: event.resourceId, expectedEventId: null}, actor))
            .rejects.toMatchObject({status: 400});
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(child)).toBe(0);
    }));
});
