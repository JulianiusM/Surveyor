/** Actual shared Save plans/current compiled sources witness read-only consequences and atomic final persistence. */
import {randomUUID} from 'node:crypto';
import type {QueryRunner} from 'typeorm';
import {afterAll, afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import type {PermissionCell, PermissionResourceReference, PermissionAdministrationSave} from '../../src/types/server/PermissionTypes';
import type {NormalizedPermissionReviewValueContract} from '../../src/types/shared/ApiSchemas';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import type {ListType} from '../../src/types/server/ListTypes';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {readPermissionPolicyEdit, readPermissionGroupEdit} from '../../src/backend/modules/permissions/delivery/access';
import {savePermissionAdministration, withPreparedPermissionLocalSave} from '../../src/backend/modules/permissions/management/commands';
import {assessPermissionLocalSave} from '../../src/backend/modules/permissions/review/assessment';
import {PERMISSION_AUDIENCES} from '../../src/backend/modules/permissions/catalogue/values';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {DriversItem} from '../../src/backend/modules/database/entities/drivers/DriversItem';
import {DriversAssignment} from '../../src/backend/modules/database/entities/drivers/DriversAssignment';
import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import {ActivityAssignment} from '../../src/backend/modules/database/entities/activity/ActivityAssignment';
import {reviewPermissionAdministrationSave, saveReviewedPermissionAdministration} from '../../src/backend/modules/permissions/review/commands';
import {readPermissionOwnContributionComponent} from '../../src/backend/modules/permissions/delivery/contributions';
import {createPermissionLink, replacePermissionAcceptedPairs} from '../../src/backend/modules/database/services/permissions/PermissionStorageService';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {getEventRegistrationForWrite} from '../../src/backend/modules/database/services/event/EventService';
import {EventInvoice} from '../../src/backend/modules/database/entities/event/EventInvoice';
import {EventInvoicePool} from '../../src/backend/modules/database/entities/event/EventInvoicePool';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {PermissionGroup} from '../../src/backend/modules/database/entities/permissions/PermissionGroup';
import {readPermissionGroupPolicyOnManager} from '../../src/backend/modules/database/services/permissions/PermissionStorageService';
import {PERMISSION_MAX_COMPILED_BYTES} from '../../src/backend/modules/permissions/evaluation/compilation';
import {getPermissionPolicyCacheStats} from '../../src/backend/modules/permissions/evaluation/evaluator';
import {readPermissionAssociation} from '../../src/backend/modules/event/linkage';
import {applyPreparedPermissionItemRemedy, inspectPreparedPermissionItemRemedy} from '../../src/backend/controller/entity/access';
import {persistIntegrationPermissionSession, persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import * as mailer from '../../src/backend/modules/email';
import {createGuest, getProfileById, removeProfileFromOwner, withMigrationProfileTransaction} from '../../src/backend/modules/database/services/UserService';
import {deactivateProfile, issueMigrationToken, prepareAccountDeletion} from '../../src/backend/modules/identity/profiles/lifecycle';
import {captureApiActor, captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {deactivatePreparedIdentityProfile} from '../../src/backend/controller/identity/profiles';
import {rotateFrontendSessionContext} from '../../src/backend/modules/lib/identity/frontendSession';
import {persistSession} from '../../src/backend/modules/lib/identity/session';
import {reviewPermissionProfileTransfer, saveReviewedPermissionProfileTransfer} from '../../src/backend/modules/permissions/review/transfer';
import {preparePermissionAccountDeletionConfirmation, preparePermissionProfileDeactivationConfirmation,
    reviewPermissionAccountDeletion, reviewPermissionProfileDeactivation} from '../../src/backend/modules/permissions/review/controlRemoval';
import {createProfileEntity} from '../factories/integrationEntityFactory';
import {observeQuery, pauseAfterQuery, requireQueryAttempt} from '../support/queryScheduling';
import {closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase, withIntegrationDatabaseFixture} from '../support/database';

const reading: PermissionCell = {capability: 'resource.read', responsibility: 'use', value: 'allow'};
let profiles: readonly Profile[];
const sendPersonalNotice = vi.spyOn(mailer, 'sendPersonalPermissionChangeEmail').mockResolvedValue();

/** Actual persisted controller evidence is admitted again by the production operation. */
function actor(profile: Profile) { return {profile, auth: {user: profile.user!}}; }

/** Each case owns fresh root state while the real account cohort remains immutable. */
async function root(type: ListType, owner: Profile, eventId?: string): Promise<PermissionResourceReference> {
    const id = randomUUID();
    await getRootRepository(AppDataSource.manager, type).insert({id, owner: {id: owner.id}, title: 'Review source',
        ...(eventId ? {event: {id: eventId}} : {})});
    return {resourceType: type, resourceId: id};
}

/** The actual source writer supplies fixture grants; no evaluator/source result is mocked. */
async function grant(resource: PermissionResourceReference, subject: Profile, cells: readonly PermissionCell[]): Promise<void> {
    await withLockedPermissionWrite(resource, [subject.id], manager =>
        writePermissionDecisions(manager, resource, {kind: 'personal', profileId: subject.id}, cells));
}

/** Preview consumes exactly the qualified shared plan used by final Save and writes no speculative state. */
function preview(input: PermissionAdministrationSave) {
    return withPreparedPermissionLocalSave(input, (manager, context, plan) => assessPermissionLocalSave(manager, context, plan));
}

describe('prepared permission change assessment', () => {
    beforeAll(async () => {
        await withIntegrationDatabaseFixture(async () => {
            await initializeIntegrationDatabase();
            profiles = [await persistIntegrationProfile({name: 'Review owner'}),
                await persistIntegrationProfile({name: 'Committed subject'}), await persistIntegrationProfile({name: 'Known noncontributor'})];
        })();
    }, 300_000);
    afterEach(async () => { sendPersonalNotice.mockClear(); await drainIntegrationDatabaseFixtures(); });
    afterAll(async () => { sendPersonalNotice.mockRestore(); await drainIntegrationDatabaseFixtures(); await closeIntegrationDatabase(); });

    /** Exercise retained Profile identity, current material comparison and exact account roster at the existing writers. */
    it('reviews Profile detachment and the exact account roster before the native removal writers', withIntegrationDatabaseFixture(async function reviewedRemoval() {
        const selected = await persistIntegrationProfile();
        const sibling = createProfileEntity(selected.user!, {name: 'Remaining Profile'});
        await AppDataSource.getRepository(Profile).insert(sibling);
        const request = await persistIntegrationPermissionSession(selected);
        const evidence = captureApiSessionAdmission(request);
        const resource = await root('packing', profiles[0]!);
        await grant(resource, selected, [reading]);
        const body = {name: selected.name};
        const original = await reviewPermissionProfileDeactivation(body, evidence);
        expect(original.accessChanges).not.toHaveLength(0);

        // A later stored Session generation makes an admitted request a definite pre-detach rejection.
        const staleRequest = await persistIntegrationPermissionSession(selected);
        await captureApiActor(staleRequest);
        const staleReview = await reviewPermissionProfileDeactivation(body, captureApiSessionAdmission(staleRequest));
        const earlierContext = staleRequest.session.frontendContext;
        const earlierCsrf = staleRequest.session.frontendCsrfToken;
        rotateFrontendSessionContext(staleRequest.session);
        await persistSession(staleRequest.session);
        staleRequest.session.frontendContext = earlierContext;
        staleRequest.session.frontendCsrfToken = earlierCsrf;
        await expect(deactivatePreparedIdentityProfile(staleRequest, body,
            {reviewToken: staleReview.reviewToken, prospectiveGroupIds: []})).rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
        expect((await getProfileById(selected.id))?.userId).toBe(selected.userId);

        // A material current change invalidates the previous confirmation before control is detached.
        await grant(resource, selected, [{...reading, value: 'inherit'}]);
        await expect(deactivateProfile(body, request.session, preparePermissionProfileDeactivationConfirmation(body, evidence,
            {reviewToken: original.reviewToken, prospectiveGroupIds: []}))).rejects.toMatchObject({code: 'PRECONDITION_FAILED'});
        expect((await getProfileById(selected.id))?.userId).toBe(selected.userId);
        const current = await reviewPermissionProfileDeactivation(body, evidence);
        expect(await deactivateProfile(body, request.session, preparePermissionProfileDeactivationConfirmation(body, evidence,
            {reviewToken: current.reviewToken, prospectiveGroupIds: []}))).toBe('none');
        expect(await getProfileById(selected.id)).toMatchObject({id: selected.id, userId: null});

        // A newly controlled Profile changes the actual deletion scope even when the public report stays empty.
        const remainingSession = await persistIntegrationPermissionSession(sibling);
        const remainingEvidence = captureApiSessionAdmission(remainingSession);
        const deletion = {username: selected.user!.username};
        const initialDeletion = await reviewPermissionAccountDeletion(deletion, remainingEvidence);
        const extra = createProfileEntity(selected.user!, {name: 'Newly controlled Profile'});
        await AppDataSource.getRepository(Profile).insert(extra);

        /** Use the original staged-account writer with the real current checked consequence callback. */
        function deleteWith(reviewToken: string) {
            const confirm = preparePermissionAccountDeletionConfirmation(deletion, remainingEvidence,
                {reviewToken, prospectiveGroupIds: []});
            return AppDataSource.transaction('REPEATABLE READ', manager => prepareAccountDeletion(deletion,
                remainingSession.session, manager, confirm));
        }
        await expect(deleteWith(initialDeletion.reviewToken)).rejects.toMatchObject({code: 'PRECONDITION_FAILED'});
        expect((await getProfileById(extra.id))?.userId).toBe(selected.userId);
        const currentDeletion = await reviewPermissionAccountDeletion(deletion, remainingEvidence);
        await deleteWith(currentDeletion.reviewToken);
        expect(await getProfileById(sibling.id)).toMatchObject({id: sibling.id, userId: null});
        expect(await getProfileById(extra.id)).toMatchObject({id: extra.id, userId: null});
    }));

    /**
     * Review the actual Guest-to-account transfer without revealing commitments through the token.
     * A known Event-only person has a visible inherited Activity change without an Activity contribution.
     * A hidden assignment with a stable ordinary grant still affects the new controller's retained source.
     */
    it('previews and confirms same-UUID transfer with only receiver-visible evidence', withIntegrationDatabaseFixture(async () => {
        const [owner, hiddenOwner, receiver] = profiles;
        const source = await createGuest('Profile transfer subject ' + randomUUID().slice(0, 8));
        const profileId = source.profile.id;
        const request = await persistIntegrationPermissionSession(receiver!);
        const admission = captureApiSessionAdmission(request);

        /** Issue or replace the capability through its actual identity owner. */
        function issue(): Promise<string> {
            return issueMigrationToken({auth: {guest: source}, profile: source.profile}, ({token}) => token);
        }
        const token = await issue();
        const eventId = randomUUID(), activityId = randomUUID(), hiddenId = randomUUID();
        const event: PermissionResourceReference = {resourceType: 'event', resourceId: eventId};
        const activity: PermissionResourceReference = {resourceType: 'activity', resourceId: activityId};
        const hidden: PermissionResourceReference = {resourceType: 'packing', resourceId: hiddenId};
        const privateTitle = 'Hidden transfer resource ' + randomUUID();
        const privateInstructions = 'Hidden instructions ' + randomUUID();
        await AppDataSource.getRepository(Event).insert({id: eventId, owner: {id: owner!.id}, title: 'Actual transfer Event',
            startDate: '2027-06-01', endDate: '2027-06-03'});
        await AppDataSource.getRepository(EventRegistration).save({event: {id: eventId}, profile: {id: profileId},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await AppDataSource.getRepository(ActivityPlan).insert({id: activityId, owner: {id: owner!.id}, event: {id: eventId},
            title: 'Visible inherited Activity', startDate: '2027-06-01', endDate: '2027-06-03'});
        await AppDataSource.getRepository(PackingList).insert({id: hiddenId, owner: {id: hiddenOwner!.id}, title: privateTitle});

        // Actual Event registration admits the source identity into this Activity's current participant projection.
        // The receiver has independently qualified both current information gates on their own Profile only.
        const participants: PermissionCell = {capability: 'participants.read', responsibility: 'use', value: 'allow'};
        await grant(event, receiver!, [reading, participants]);
        await grant(activity, receiver!, [reading, participants]);
        await withLockedPermissionWrite(event, [], manager =>
            writePermissionDecisions(manager, event, {kind: 'audience', audience: 'guest'}, [reading]));
        await withLockedPermissionWrite(activity, [], manager => replacePermissionAcceptedPairs(manager, activity, [reading]));

        // A surviving Group grant is stable across account branches. Its hidden assignment remains transfer material.
        await savePermissionAdministration({resource: hidden, session: actor(hiddenOwner!), policies: [], groups: [
            {operation: 'create', name: 'Lasting private assignment grant', members: [profileId], changes: [reading]},
        ]});
        const item = await AppDataSource.getRepository(PackingItem).save({
            id: randomUUID(), entity: {id: hiddenId}, title: privateInstructions,
        });
        await AppDataSource.getRepository(PackingAssignment).insert({
            entity: {id: hiddenId}, item: {id: item.id}, profile: {id: profileId},
        });
        const lockTables: string[] = [];
        const writes: string[] = [];
        const observer = observeQuery(query => {
            const table = /\bFROM \x60(session|users|guests|profiles)\x60/u.exec(query)?.[1];
            if (table && query.includes('FOR UPDATE')) lockTables.push(table);
            if (/^\s*(UPDATE|DELETE|INSERT|REPLACE)\b/iu.test(query)) writes.push(query);
            return false;
        });
        let review;
        try {
            review = await reviewPermissionProfileTransfer(token, admission);
        } finally {
            observer.stop();
        }
        expect(lockTables.slice(0, 4)).toEqual(['session', 'users', 'guests', 'profiles']);
        expect(writes).toEqual([]);
        expect(review.reviewToken).toMatch(/^"edit-[A-Za-z0-9_-]+"$/u);

        const activityChange = review.accessChanges.find(row => row.context.resource?.resourceId === activityId);
        expect(activityChange).toMatchObject({subjectName: source.profile.name, pairs: expect.arrayContaining([{
            pair: {capability: 'resource.read', responsibility: 'use'},
            before: {value: 'allow', attribution: 'limited'}, proposed: {value: 'unavailable', attribution: 'limited'},
        }])});
        expect(review.contributions.some(row => row.context.resource?.resourceId === activityId)).toBe(false);
        expect(review.disclosure).toBe('limited');
        expect(review.warnings).toContain('disclosure-limited');
        for (const privateValue of [hiddenId, privateTitle, privateInstructions, hiddenOwner!.name]) {
            expect(JSON.stringify(review)).not.toContain(privateValue);
        }
        expect(await getProfileById(profileId)).toMatchObject({guestId: source.id, migrationToken: token});

        // Hidden instructions cannot be detected by comparing report tokens or attempting confirmation.
        await AppDataSource.getRepository(PackingItem).update(item.id, {title: 'Changed private instructions'});
        expect(await reviewPermissionProfileTransfer(token, admission)).toEqual(review);
        const acknowledgement = {reviewToken: review.reviewToken, prospectiveGroupIds: []};

        // The actual stored generation and capability must both be current before any projection.
        rotateFrontendSessionContext(request.session);
        await persistSession(request.session);
        await expect(reviewPermissionProfileTransfer(token, admission)).rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
        const refreshed = captureApiSessionAdmission(request);
        await expect(saveReviewedPermissionProfileTransfer(token, refreshed, acknowledgement, cleanup => cleanup))
            .rejects.toMatchObject({code: 'PRECONDITION_FAILED'});
        const replacement = await issue();
        await expect(reviewPermissionProfileTransfer(token, refreshed)).rejects.toMatchObject({cause: 'TOKEN_INVALID'});
        await expect(saveReviewedPermissionProfileTransfer(replacement, refreshed, acknowledgement, cleanup => cleanup))
            .rejects.toMatchObject({code: 'PRECONDITION_FAILED'});
        const currentReview = await reviewPermissionProfileTransfer(replacement, refreshed);
        expect(currentReview.accessChanges).toEqual(review.accessChanges);
        expect(await getProfileById(profileId)).toMatchObject({id: profileId, guestId: source.id, migrationToken: replacement});

        // A further hidden-only change must also accept the matching receipt already held by the receiver.
        await AppDataSource.getRepository(PackingItem).update(item.id, {title: 'Newest private instructions'});
        expect(await saveReviewedPermissionProfileTransfer(replacement, refreshed, {
            reviewToken: currentReview.reviewToken, prospectiveGroupIds: [],
        }, cleanup => cleanup)).toBe('guest-deleted');
        expect(await getProfileById(profileId)).toMatchObject({id: profileId, userId: receiver!.userId, guestId: null, migrationToken: null});
    }));

    /**
     * Commit independent permission edits on either side of the final transfer's consistent view.
     * Earlier changes require the receiver's fresh review. An independent later edit uses its ordinary writer.
     */
    it('confirms Profile transfer at the fresh snapshot cutoff and retains the original receipt rollback boundary', withIntegrationDatabaseFixture(async () => {
        const [owner, , receiver] = profiles;
        const source = await createGuest('Transfer cutoff ' + randomUUID().slice(0, 8));
        const profileId = source.profile.id;
        const request = await persistIntegrationPermissionSession(receiver!);
        const admission = captureApiSessionAdmission(request);
        const token = await issueMigrationToken({auth: {guest: source}, profile: source.profile}, value => value.token);
        const resource = await root('packing', owner!);
        const item = await AppDataSource.getRepository(PackingItem).save({
            id: randomUUID(), entity: {id: resource.resourceId}, title: 'Retained cutoff assignment',
        });
        const assignment = await AppDataSource.getRepository(PackingAssignment).save({
            entity: {id: resource.resourceId}, item: {id: item.id}, profile: {id: profileId},
        });

        /** Change the actual Full-account policy independently of the transferred Profile's identity locks. */
        async function setFullAccountRead(value: PermissionCell['value']): Promise<void> {
            await withLockedPermissionWrite(resource, [], manager =>
                writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'fullAccount'}, [{...reading, value}]));
        }
        await withLockedPermissionWrite(resource, [], manager =>
            writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'guest'}, [reading]));
        await setFullAccountRead('allow');
        await grant(resource, receiver!, [reading, {capability: 'participants.read', responsibility: 'use', value: 'allow'}]);
        const review = await reviewPermissionProfileTransfer(token, admission);
        const acknowledgement = {reviewToken: review.reviewToken, prospectiveGroupIds: []};

        // Before the view opens, a visible consequence change invalidates confirmation and preserves the capability.
        await setFullAccountRead('deny');
        await expect(saveReviewedPermissionProfileTransfer(token, admission, acknowledgement, cleanup => cleanup))
            .rejects.toMatchObject({code: 'PRECONDITION_FAILED'});
        expect(await getProfileById(profileId)).toMatchObject({guestId: source.id, migrationToken: token});

        // Restore the original facts. A failed receipt preparation vetoes the database commit on that same transaction.
        await setFullAccountRead('allow');
        await expect(saveReviewedPermissionProfileTransfer(token, admission, acknowledgement, () => { throw new Error('Receipt failed'); }))
            .rejects.toThrow('Receipt failed');
        expect(await getProfileById(profileId)).toMatchObject({guestId: source.id, migrationToken: token});

        // The configured store's ordinary Session read establishes the consistent view after all identity locks.
        // Pause after the actual query completes, then let an independent policy edit commit before the move.
        const snapshot = pauseAfterQuery((query, parameters) => /\bFROM \x60session\x60/u.test(query)
            && !query.includes('FOR UPDATE') && !!parameters?.includes(admission.sessionId));
        const saving = saveReviewedPermissionProfileTransfer(token, admission, acknowledgement, cleanup => cleanup);
        const outcome = Promise.allSettled([saving]);
        try {
            await requireQueryAttempt(snapshot.reached, saving);
            await setFullAccountRead('deny');
        } finally {
            snapshot.stop();
            snapshot.release();
            await outcome;
        }

        // The original receipt and same UUID commit once, and the actual assignment does not move or disappear.
        await expect(saving).resolves.toBe('guest-deleted');
        expect(await getProfileById(profileId)).toMatchObject({id: profileId, userId: receiver!.userId, guestId: null, migrationToken: null});
        expect(await AppDataSource.getRepository(PackingAssignment).existsBy({id: assignment.id})).toBe(true);
    }));

    /**
     * A dangling Profile has saved source relationships but no current account branch.
     * The current recipient can see this record solely through its independently permitted roster.
     */
    it('reviews a detached Profile’s saved assignment with no invented current controller', withIntegrationDatabaseFixture(async () => {
        const [owner, , receiver] = profiles;
        const source = await createGuest('Detached review source ' + randomUUID().slice(0, 8));
        const profile = source.profile;
        const token = await issueMigrationToken({auth: {guest: source}, profile}, value => value.token);
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(receiver!));
        const resource = await root('packing', owner!);
        await grant(resource, profile, [reading]);
        await grant(resource, receiver!, [reading, {capability: 'participants.read', responsibility: 'use', value: 'allow'}]);
        const item = await AppDataSource.getRepository(PackingItem).save({
            id: randomUUID(), entity: {id: resource.resourceId}, title: 'Saved through detachment',
        });
        await AppDataSource.getRepository(PackingAssignment).save({
            entity: {id: resource.resourceId}, item: {id: item.id}, profile: {id: profile.id},
        });

        // Use the existing detach writer with its actual Profile/Guest scope; the capability is still saved.
        await withMigrationProfileTransaction(profile.id, manager => removeProfileFromOwner(profile.id, manager), {guestId: source.id});
        expect(await getProfileById(profile.id)).toMatchObject({userId: null, guestId: null, migrationToken: token});

        const report = await reviewPermissionProfileTransfer(token, admission);
        const contribution = report.contributions.find(row => row.context.resource?.resourceId === resource.resourceId);
        expect(contribution).toMatchObject({subjectName: profile.name, remedies: [],
            content: {kind: 'packing-assignment', item: {itemTitle: 'Saved through detachment'}},
            warnings: expect.arrayContaining(['remaining-contributions', 'no-current-controller']),
            pairs: expect.arrayContaining([{
                pair: {capability: 'resource.read', responsibility: 'use'},
                before: {value: 'unavailable', attribution: 'limited'}, proposed: {value: 'allow', attribution: 'limited'},
            }])});
        expect(await getProfileById(profile.id)).toMatchObject({id: profile.id, userId: null, guestId: null, migrationToken: token});
        expect(await AppDataSource.getRepository(PackingAssignment).existsBy({
            entity: {id: resource.resourceId}, item: {id: item.id}, profile: {id: profile.id},
        })).toBe(true);
    }));

    /** Actual source replacement previews no writes and consumes the same guarded relationship/selection effect at final Save. */
    it('assesses both actual Event sources and commits only the explicitly selected new inheritance with precommit rollback', withIntegrationDatabaseFixture(async () => {
        const [owner, subject] = profiles;
        const oldId = randomUUID(), newId = randomUUID();
        for (const id of [oldId, newId]) await AppDataSource.getRepository(Event).insert({id, owner: {id: owner!.id},
            title: 'Actual selected Event', startDate: '2027-06-01', endDate: '2027-06-03'});
        const oldEvent: PermissionResourceReference = {resourceType: 'event', resourceId: oldId};
        const newEvent: PermissionResourceReference = {resourceType: 'event', resourceId: newId};
        const resource = await root('packing', owner!, oldId);
        const description: PermissionCell = {capability: 'description.read', responsibility: 'use', value: 'allow'};
        await grant(oldEvent, subject!, [reading, description]);
        await grant(newEvent, subject!, [{...reading, value: 'deny'}, description]);
        await withLockedPermissionWrite(resource, [], manager => replacePermissionAcceptedPairs(manager, resource, [reading, description]));
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: resource.resourceId}, title: 'Surviving assignment'});
        await AppDataSource.getRepository(PackingAssignment).save({entity: {id: resource.resourceId}, item: {id: item.id}, profile: {id: subject!.id}});
        const baseline = await readPermissionAssociation(resource, actor(owner!));
        const input: PermissionAdministrationSave = {resource, session: actor(owner!), policies: [], groups: [], association: {
            eventId: newId, expectedEventId: oldId, optionalPairs: [reading], editToken: baseline.editToken}};
        const observed: string[] = [];
        const selectedSources = new Set<string>();
        const heldReads: boolean[] = [];
        let heldRoot: QueryRunner | undefined;
        const cacheBefore = getPermissionPolicyCacheStats();
        const logQuery = AppDataSource.logger.logQuery.bind(AppDataSource.logger);
        const observer = vi.spyOn(AppDataSource.logger, 'logQuery').mockImplementation(

            /** Observe the actual locked scope and compiled SQL without changing execution. */
            function observeAssociationReview(query, parameters, runner) {
                observed.push(query);
                if (query.includes('FROM `packing_lists`') && query.includes('FOR UPDATE') && parameters?.includes(resource.resourceId)) {
                    heldRoot = runner;
                }
                if (query.includes('compiledRequestedRoots') && parameters?.includes(subject!.id)) {
                    heldReads.push(runner === heldRoot && runner?.isTransactionActive === true);
                    for (const id of [resource.resourceId, newId]) if (parameters.includes(id)) selectedSources.add(id);
                }
                logQuery(query, parameters, runner);
            });
        let report;
        try { report = await reviewPermissionAdministrationSave(input); } finally { observer.mockRestore(); }
        expect(observed.some(query => /^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/iu.test(query))).toBe(false);
        expect(selectedSources).toEqual(new Set([resource.resourceId, newId]));
        expect(heldReads.every(Boolean)).toBe(true);
        expect(getPermissionPolicyCacheStats()).toEqual(cacheBefore);
        const entry = report.accessChanges.find(row => row.subjectName === subject!.name)!;
        expect(entry.pairs).toEqual(expect.arrayContaining([expect.objectContaining({pair: {capability: 'resource.read', responsibility: 'use'},
            before: {value: 'allow', attribution: 'limited'}, proposed: {value: 'unavailable', attribution: 'limited'}})]));
        await expect(saveReviewedPermissionAdministration({...input, prepare: () => { throw new Error('Association receipt rejected'); }},
            {reviewToken: report.reviewToken, prospectiveGroupIds: report.prospectiveGroupIds})).rejects.toThrow('Association receipt rejected');
        expect((await AppDataSource.getRepository(PackingList).findOneByOrFail({id: resource.resourceId})).eventId).toBe(oldId);
        expect(await AppDataSource.getRepository(PermissionAcceptance).countBy(resource)).toBe(2);
        await saveReviewedPermissionAdministration(input, {reviewToken: report.reviewToken, prospectiveGroupIds: report.prospectiveGroupIds});
        expect((await AppDataSource.getRepository(PackingList).findOneByOrFail({id: resource.resourceId})).eventId).toBe(newId);
        const accepted = await AppDataSource.getRepository(PermissionAcceptance).findBy(resource);
        expect(accepted.map(row => [row.capability, row.responsibility])).toEqual([['resource.read', 'use']]);
        expect(await AppDataSource.getRepository(PackingAssignment).countBy({entity: {id: resource.resourceId}})).toBe(1);
    }));

    /** Renaming an equal-winning Group changes metadata only, even if transient source transport ordering changes. */
    it('does not manufacture an access delta for a metadata-only rename between two equal-Allow Groups', withIntegrationDatabaseFixture(async () => {
        const [owner, subject] = profiles;
        const resource = await root('packing', owner!);
        await savePermissionAdministration({resource, session: actor(owner!), policies: [], groups: [
            {operation: 'create', name: 'First equal winner', members: [subject!.id], changes: [reading]},
            {operation: 'create', name: 'Second equal winner', members: [subject!.id], changes: [reading]}]});
        const current = await preview({resource, session: actor(owner!), policies: [], groups: []});
        const winners = current.subjects.find(row => row.profileId === subject!.id)!.access[0]!.before!
            .find(row => row.capability === 'resource.read' && row.responsibility === 'use')!.winners;
        expect(winners).toHaveLength(2);
        const selected = winners[0]!.policy;
        if (selected.kind !== 'group') throw new Error('Fixture expected an actual Group source');
        const baseline = await readPermissionGroupEdit(resource, selected.groupId, actor(owner!));
        const input: PermissionAdministrationSave = {resource, session: actor(owner!), policies: [], groups: [
            {operation: 'update', groupId: selected.groupId, name: 'Actual renamed metadata', editToken: baseline.editToken}]};
        const report = await reviewPermissionAdministrationSave(input);
        expect(report).toMatchObject({status: 'no-affected-contributions', disclosure: 'complete', accessChanges: [], contributions: [], warnings: []});
        await saveReviewedPermissionAdministration(input, {reviewToken: report.reviewToken, prospectiveGroupIds: report.prospectiveGroupIds});
        expect((await readPermissionGroupEdit(resource, selected.groupId, actor(owner!))).name).toBe('Actual renamed metadata');
    }));

    /** The issued prospective identity and complete current material are rechecked without a preview store or automatic replay. */
    it('binds the actual creation intent and material consequences before committing the issued Group once', withIntegrationDatabaseFixture(async () => {
        const [owner, subject] = profiles;
        const resource = await root('packing', owner!);
        const input: PermissionAdministrationSave = {resource, session: actor(owner!), policies: [],
            groups: [{operation: 'create', name: 'Reviewed new Group', members: [subject!.id], changes: [reading]},
                {operation: 'create', name: 'Second reviewed Group', members: [], changes: []}]};

        // A current named entry admits its own inspection context without shadowing the proposed Group grant.
        await grant(resource, subject!, []);
        const report = await reviewPermissionAdministrationSave(input);
        expect(report.status).toBe('review');
        const issued = report.prospectiveGroupIds;
        expect(issued).toEqual([expect.any(String), expect.any(String)]);
        expect(report.reviewToken).toMatch(/^"edit-[A-Za-z0-9_-]+"$/u);
        expect(JSON.stringify(issued)).not.toContain(subject!.id);
        await expect(saveReviewedPermissionAdministration({...input, groups: [{...input.groups[0]!, name: 'Changed unreviewed intent'}, input.groups[1]!]},
            {reviewToken: report.reviewToken, prospectiveGroupIds: issued})).rejects.toMatchObject({status: 412});
        await expect(saveReviewedPermissionAdministration(input,
            {reviewToken: report.reviewToken, prospectiveGroupIds: [randomUUID(), issued[1]!]})).rejects.toMatchObject({status: 412});
        await expect(saveReviewedPermissionAdministration(input,
            {reviewToken: report.reviewToken, prospectiveGroupIds: [...issued].reverse()})).rejects.toMatchObject({status: 412});

        // Invalid ID sets fail synchronously before the held material comparison can run.
        expect(() => saveReviewedPermissionAdministration(input,
            {reviewToken: report.reviewToken, prospectiveGroupIds: [issued[0]!, issued[0]!]}))
            .toThrow(expect.objectContaining({code: 'PRECONDITION_FAILED', status: 412}));
        expect(() => saveReviewedPermissionAdministration(input,
            {reviewToken: report.reviewToken, prospectiveGroupIds: []}))
            .toThrow(expect.objectContaining({code: 'PRECONDITION_FAILED', status: 412}));

        const saved = await saveReviewedPermissionAdministration(input, {reviewToken: report.reviewToken, prospectiveGroupIds: issued});
        expect(saved.createdGroupIds).toEqual(issued);
        expect((await readPermissionGroupEdit(resource, saved.createdGroupIds[0]!, actor(owner!))).name).toBe('Reviewed new Group');
        expect((await readPermissionGroupEdit(resource, saved.createdGroupIds[1]!, actor(owner!))).name).toBe('Second reviewed Group');
    }));

    /** Send only actual named changes, after commit, using a still-controlled Profile's existing contact. */
    it('emails only actual committed Personal changes to the still-current Profile controller', withIntegrationDatabaseFixture(async function personalEmail() {
        const [owner, subject] = profiles;
        const resource = await root('packing', owner!);
        const session = actor(owner!);
        const target = {kind: 'personal', profileId: subject!.id} as const;
        const audience = {kind: 'audience', audience: 'everyone'} as const;
        const denied = {...reading, value: 'deny'} as const;
        const baseline = await readPermissionPolicyEdit(resource, target, session);
        const everyone = await readPermissionPolicyEdit(resource, audience, session);
        const input: PermissionAdministrationSave = {resource, session, groups: [], policies: [
            {target, entry: 'add', changes: [denied], editToken: baseline.editToken},
            {target: audience, changes: [reading], editToken: everyone.editToken},
        ]};
        const {reviewToken, prospectiveGroupIds} = await reviewPermissionAdministrationSave(input);
        expect(sendPersonalNotice).not.toHaveBeenCalled();

        // Receipt preparation is still transactional, so its rejection rolls back without looking up contacts.
        await expect(saveReviewedPermissionAdministration({...input, prepare: () => { throw new Error('Receipt unavailable'); }},
            {reviewToken, prospectiveGroupIds})).rejects.toThrow('Receipt unavailable');
        expect(sendPersonalNotice).not.toHaveBeenCalled();

        // The native Save commits before the postcommit lookup for the selected target's current address.
        const queries: string[] = [];
        const observer = observeQuery(statement => { queries.push(statement); return false; });
        try { await saveReviewedPermissionAdministration(input, {reviewToken, prospectiveGroupIds}); } finally { observer.stop(); }
        const contactRead = queries.findIndex(statement => statement.includes('noticeUser'));
        const written = queries.findLastIndex(statement => /^INSERT INTO `permission_personal_policies`/iu.test(statement));
        expect(written).toBeGreaterThanOrEqual(0);
        expect(queries.slice(written + 1, contactRead)).toContain('COMMIT');
        expect(sendPersonalNotice).toHaveBeenCalledExactlyOnceWith({name: subject!.name, address: subject!.user!.email},
            owner!.name, expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u));

        // A real audience-only change with an unchanged Personal value supplies no additional address lookup or email.
        const saved = await readPermissionPolicyEdit(resource, target, session);
        const publicBaseline = await readPermissionPolicyEdit(resource, audience, session);
        const unchanged: PermissionAdministrationSave = {...input, policies: [
            {target, changes: [denied], editToken: saved.editToken},
            {target: audience, changes: [{...reading, value: 'inherit'}], editToken: publicBaseline.editToken},
        ]};
        const {reviewToken: unchangedToken, prospectiveGroupIds: unchangedGroups} = await reviewPermissionAdministrationSave(unchanged);
        await saveReviewedPermissionAdministration(unchanged, {reviewToken: unchangedToken, prospectiveGroupIds: unchangedGroups});
        expect(sendPersonalNotice).toHaveBeenCalledTimes(1);

        // A controller may detach after the permission write commits but before optional delivery starts.
        const moving = await persistIntegrationProfile({name: 'Detached before mail'});
        const movingTarget = {kind: 'personal', profileId: moving.id} as const;
        const movingPolicy = await readPermissionPolicyEdit(resource, movingTarget, session);
        const movingInput: PermissionAdministrationSave = {...input, policies: [
            {target: movingTarget, entry: 'add', changes: [reading], editToken: movingPolicy.editToken},
        ]};
        const {reviewToken: movingToken, prospectiveGroupIds: movingGroups} = await reviewPermissionAdministrationSave(movingInput);
        const committed = pauseAfterQuery(statement => statement === 'COMMIT');
        const operation = saveReviewedPermissionAdministration(movingInput, {reviewToken: movingToken, prospectiveGroupIds: movingGroups});
        try {
            await requireQueryAttempt(committed.reached, operation);
            await removeProfileFromOwner(moving.id);
        } finally {
            committed.release();
            committed.stop();
            await operation;
        }
        expect((await readPermissionPolicyEdit(resource, movingTarget, session)).cells).toContainEqual(reading);
        expect(sendPersonalNotice).toHaveBeenCalledTimes(1);
    }));

    /** One atomic mixed Save compares admitted effects for the selected Profile, independently of a shared display name. */
    it('keeps general effects informational while confirming directly affected Personal effects in a mixed Access save', withIntegrationDatabaseFixture(async () => {
        const [owner, directed] = profiles;
        const general = await persistIntegrationProfile({name: directed!.name});
        const resource = await root('packing', owner!);
        const audience = {kind: 'audience', audience: 'everyone'} as const;
        const personal = {kind: 'personal', profileId: directed!.id} as const;
        const denied = {...reading, value: 'deny'} as const;

        // Both Profiles start with ordinary Read and have visible assignments. Only one has a Personal edit.
        await withLockedPermissionWrite(resource, [], manager => writePermissionDecisions(manager, resource, audience, [reading]));
        await grant(resource, directed!, [reading]);
        const [directedItem, generalItem] = await AppDataSource.getRepository(PackingItem).save([
            {id: randomUUID(), entity: {id: resource.resourceId}, title: 'Directed obligation', description: 'Original directed instructions'},
            {id: randomUUID(), entity: {id: resource.resourceId}, title: 'General obligation', description: 'Original general instructions'},
        ]);
        await AppDataSource.getRepository(PackingAssignment).save([
            {entity: {id: resource.resourceId}, item: {id: directedItem!.id}, profile: {id: directed!.id}},
            {entity: {id: resource.resourceId}, item: {id: generalItem!.id}, profile: {id: general.id}},
        ]);
        const session = actor(owner!);
        const generalBaseline = await readPermissionPolicyEdit(resource, audience, session);
        const directedBaseline = await readPermissionPolicyEdit(resource, personal, session);
        const input: PermissionAdministrationSave = {resource, session, policies: [
            {target: audience, changes: [denied], editToken: generalBaseline.editToken},
            {target: personal, changes: [denied], editToken: directedBaseline.editToken},
        ], groups: []};

        /** Change only one actual retained source while leaving the submitted permission draft intact. */
        async function editInstructions(itemId: string, description: string): Promise<void> {
            await withLockedPermissionWrite(resource, [], async manager => {
                await manager.getRepository(PackingItem).update(itemId, {description});
            });
        }

        // Only the exact Personal target's qualified evidence is delivered. The audience edit remains qualitative.
        const initial = await reviewPermissionAdministrationSave(input);
        expect(initial).toMatchObject({status: 'review', disclosure: 'limited',
            audienceChanges: [{audience: 'everyone', pair: {capability: 'resource.read', responsibility: 'use'},
                before: 'allow', proposed: 'deny'}]});
        expect(initial.contributions).toEqual([
            expect.objectContaining({subjectName: directed!.name,
                content: expect.objectContaining({item: expect.objectContaining({itemDescription: 'Original directed instructions'})})}),
        ]);
        expect(JSON.stringify(initial)).not.toContain('Original general instructions');
        expect(JSON.stringify(initial)).not.toContain(directed!.id);
        expect(JSON.stringify(initial)).not.toContain(general.id);
        const acknowledgement = {reviewToken: initial.reviewToken, prospectiveGroupIds: initial.prospectiveGroupIds};

        // General-only changes affect neither the delivered report nor confirmation.
        await editInstructions(generalItem!.id, 'Revised general instructions');
        const generalReport = await reviewPermissionAdministrationSave(input);
        expect(generalReport).toEqual(initial);

        // A materially different directed assignment refuses the entire Save. Restoring it accepts despite general drift.
        await editInstructions(directedItem!.id, 'Revised directed instructions');
        await expect(saveReviewedPermissionAdministration(input, acknowledgement)).rejects.toMatchObject({status: 412});
        expect((await readPermissionPolicyEdit(resource, audience, session)).cells).toContainEqual(reading);
        expect((await readPermissionPolicyEdit(resource, personal, session)).cells).toContainEqual(reading);
        await editInstructions(directedItem!.id, 'Original directed instructions');
        await saveReviewedPermissionAdministration(input, acknowledgement);
        expect((await readPermissionPolicyEdit(resource, audience, session)).cells).toContainEqual(denied);
        expect((await readPermissionPolicyEdit(resource, personal, session)).cells).toContainEqual(denied);
    }));

    /** Fixed Event audiences have local decisions and never require dependent scope or per-Profile consequence discovery. */
    it('reviews every fixed Event audience qualitatively without enumerating registrations or child contributions', withIntegrationDatabaseFixture(async () => {
        const [owner, registrant, other] = profiles;
        const eventId = randomUUID();
        const resource = {resourceType: 'event', resourceId: eventId} as const;
        const session = actor(owner!);
        await AppDataSource.getRepository(Event).insert({id: eventId, owner: {id: owner!.id}, title: 'Event audience source',
            startDate: '2027-06-01', endDate: '2027-06-03'});
        const child = await root('packing', owner!, eventId);
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: child.resourceId},
            title: 'Private dependent instructions'});
        await AppDataSource.getRepository(PackingAssignment).insert({entity: {id: child.resourceId}, item: {id: item.id},
            profile: {id: registrant!.id}});
        await AppDataSource.getRepository(EventRegistration).save({event: {id: eventId}, profile: {id: registrant!.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await withLockedPermissionWrite(resource, [], manager =>
            writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'guest'}, [reading]));
        const {createdGroupIds: [groupId]} = await savePermissionAdministration({resource, session, policies: [],
            groups: [{operation: 'create', name: 'Existing Group metadata', members: [registrant!.id], changes: []}]});
        const group = await readPermissionGroupEdit(resource, groupId!, session);

        async function draft(): Promise<PermissionAdministrationSave> {
            const policies = await Promise.all(PERMISSION_AUDIENCES.map(async audience => {
                const target = {kind: 'audience', audience} as const;
                const baseline = await readPermissionPolicyEdit(resource, target, session);
                const change: PermissionCell = {...reading, value: audience === 'guest' ? 'inherit' : 'allow'};
                return {target, changes: [change], editToken: baseline.editToken};
            }));
            return {resource, session, policies, groups: []};
        }

        const original = await draft();
        const queries: string[] = [];
        const cohortQueries: string[] = [];
        const observer = observeQuery((query, parameters) => {
            queries.push(query);
            const registrationSource = /\b(?:FROM|JOIN)\s+[`"]event_registrations[`"]/iu.test(query);
            const requestingProfile = /[`"]?registration[`"]?\.[`"]?profile_id[`"]?\s*=\s*\?/iu.test(query)
                && parameters?.includes(owner!.id);
            const dependentOrContribution = /packing_lists[`"]\s+[`"]child|packing_assignments|event_invoice_/iu.test(query);
            if (dependentOrContribution || registrationSource && !requestingProfile) cohortQueries.push(query);
            return false;
        });
        try {
            const report = await reviewPermissionAdministrationSave(original);
            expect(report).toMatchObject({status: 'informational', disclosure: 'limited', accessChanges: [], contributions: [], warnings: [],
                audienceChanges: PERMISSION_AUDIENCES.map(audience => ({audience, pair: {capability: 'resource.read', responsibility: 'use'},
                    before: audience === 'guest' ? 'allow' : 'inherit', proposed: audience === 'guest' ? 'inherit' : 'allow'}))});
            expect(queries.some(query => /^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/iu.test(query))).toBe(false);
            // Add unrelated cohort data without an ORM-generated readback being attributed to the review.
            await AppDataSource.getRepository(EventRegistration).createQueryBuilder().insert().into(EventRegistration)
                .values({event: {id: eventId}, profile: {id: other!.id}, arrivalDate: '2027-06-01', departureDate: '2027-06-03'})
                .updateEntity(false).execute();
            expect(await reviewPermissionAdministrationSave(original)).toEqual(report);
            const rename: PermissionAdministrationSave = {...original, groups: [{operation: 'update', groupId: groupId!,
                name: 'Changed Group metadata', editToken: group.editToken}]};
            const combined = await reviewPermissionAdministrationSave(rename);
            expect(combined).toMatchObject({status: 'informational', audienceChanges: report.audienceChanges, accessChanges: [], contributions: []});
            await saveReviewedPermissionAdministration(rename, {reviewToken: combined.reviewToken, prospectiveGroupIds: []});
        } finally {
            observer.stop();
        }
        expect(queries.length).toBeGreaterThan(0);
        expect(cohortQueries).toEqual([]);
        expect((await readPermissionGroupEdit(resource, groupId!, session)).name).toBe('Changed Group metadata');
        expect((await readPermissionPolicyEdit(resource, {kind: 'audience', audience: 'guest'}, session)).cells).toEqual([]);
        expect((await readPermissionPolicyEdit(resource, {kind: 'audience', audience: 'participant'}, session)).cells).toContainEqual(reading);
        expect(await reviewPermissionAdministrationSave(await draft())).toMatchObject({status: 'no-affected-contributions', disclosure: 'complete',
            accessChanges: [], contributions: [], warnings: []});
    }));

    /** Actual surviving grants explain an unchanged effective result for the one edited Profile. */
    it('shows equal effective values for a named local edit and rechecks the surviving grant before Save', withIntegrationDatabaseFixture(async () => {
        const [owner, subject, viewer] = profiles;
        const resource = await root('packing', owner!);
        const session = actor(viewer!);
        const ownerSession = actor(owner!);
        const target = {kind: 'personal', profileId: subject!.id} as const;
        await grant(resource, subject!, [reading]);
        await grant(resource, viewer!, [reading, {...reading, responsibility: 'share'},
            {capability: 'participants.read', responsibility: 'use', value: 'deny'}]);
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: resource.resourceId},
            title: 'Private assignment title', description: 'Private original instructions'});
        await AppDataSource.getRepository(PackingAssignment).insert({entity: {id: resource.resourceId}, item: {id: item.id},
            profile: {id: subject!.id}});
        const groupName = 'Private surviving source';
        const {createdGroupIds: [groupId]} = await savePermissionAdministration({resource, session: ownerSession, policies: [],
            groups: [{operation: 'create', name: groupName, members: [subject!.id], changes: [reading]}]});
        const baseline = await readPermissionPolicyEdit(resource, target, session);
        const clear = {...reading, value: 'inherit'} as const;
        const input = {resource, session, groups: [], policies: [{target, changes: [clear], editToken: baseline.editToken}]};
        const report = await reviewPermissionAdministrationSave(input);
        expect(report).toMatchObject({status: 'review', accessChanges: [{subjectName: subject!.name,
            pairs: [{pair: {capability: 'resource.read', responsibility: 'use'},
                before: {value: 'allow', attribution: 'limited'}, proposed: {value: 'allow', attribution: 'limited'}}]}], contributions: []});
        expect(JSON.stringify(report)).not.toContain(groupName);
        expect(JSON.stringify(report)).not.toContain(groupId!);
        expect(JSON.stringify(report)).not.toContain('Private original instructions');
        await AppDataSource.getRepository(PackingItem).update(item.id, {description: 'Private changed instructions'});
        expect(await reviewPermissionAdministrationSave(input)).toEqual(report);
        const groupTarget = {kind: 'group', groupId: groupId!} as const;
        const group = await readPermissionPolicyEdit(resource, groupTarget, ownerSession);
        await savePermissionAdministration({resource, session: ownerSession, groups: [],
            policies: [{target: groupTarget, changes: [clear], editToken: group.editToken}]});
        await expect(saveReviewedPermissionAdministration(input, {reviewToken: report.reviewToken, prospectiveGroupIds: []}))
            .rejects.toMatchObject({status: 412});
        expect((await readPermissionPolicyEdit(resource, target, session)).cells).toContainEqual(reading);
        expect((await reviewPermissionAdministrationSave(input)).accessChanges[0]?.pairs[0]?.proposed.value).toBe('unavailable');

        // Losing ordinary Read closes Access before the remaining delegation can be considered.
        const description = {capability: 'description.read', responsibility: 'use', value: 'allow'} as const;
        await grant(resource, subject!, [description]);
        await grant(resource, viewer!, [{...reading, value: 'deny'}, description, {...description, responsibility: 'share'}]);
        await expect(readPermissionPolicyEdit(resource, target, session)).rejects.toMatchObject({status: 403});
        await expect(reviewPermissionAdministrationSave(input)).rejects.toMatchObject({status: 403});
        await grant(resource, viewer!, [reading]);

        // A readable root does not authorize disclosure of private Group attribution in named policy review.
        const groupDescription = await readPermissionPolicyEdit(resource, groupTarget, ownerSession);
        await savePermissionAdministration({resource, session: ownerSession, groups: [],
            policies: [{target: groupTarget, changes: [description], editToken: groupDescription.editToken}]});
        const latest = await readPermissionPolicyEdit(resource, target, session);
        const named = await reviewPermissionAdministrationSave({...input, policies: [{target,
            changes: [{...description, value: 'inherit'}], editToken: latest.editToken}]});
        expect(named.accessChanges).toMatchObject([{context: {resource, mayOpen: true, ownerName: owner!.name}, subjectName: subject!.name,
            pairs: [{pair: {capability: 'description.read', responsibility: 'use'},
                before: {value: 'allow', attribution: 'limited'}, proposed: {value: 'allow', attribution: 'limited'}}]}]);
        expect(named.contributions).toEqual([]);
        expect(JSON.stringify(named)).not.toContain(groupId!);
        expect(JSON.stringify(named)).not.toContain(groupName);

        // The same explicit before/after applies on the first edit of an admitted account candidate.
        const newPerson = await persistIntegrationProfile({name: 'First Personal entry'});
        const firstTarget = {kind: 'personal', profileId: newPerson.id} as const;
        const firstBaseline = await readPermissionPolicyEdit(resource, firstTarget, session);
        expect(firstBaseline.exists).toBe(false);
        const firstInput = {...input, policies: [{target: firstTarget, entry: 'add' as const,
            changes: [description], editToken: firstBaseline.editToken}]};
        const first = await reviewPermissionAdministrationSave(firstInput);
        expect(first.accessChanges).toMatchObject([{context: {mayOpen: false, ownerName: null}, subjectName: newPerson.name,
            pairs: [{pair: {capability: 'description.read', responsibility: 'use'},
                before: {value: 'unavailable', attribution: 'limited'}, proposed: {value: 'allow', attribution: 'limited'}}]}]);
        expect(first.accessChanges[0]?.context).not.toHaveProperty('resource');
        await saveReviewedPermissionAdministration(firstInput, {reviewToken: first.reviewToken, prospectiveGroupIds: []});
        expect((await readPermissionPolicyEdit(resource, firstTarget, session)).cells).toContainEqual(description);
    }));

    /** Editing a future deletion ability does not change any saved attendance or finance evidence. */
    it('reviews a personal Event Delete denial without treating saved registration and invoices as changes', withIntegrationDatabaseFixture(async () => {
        const owner = profiles[0]!;
        const subject = profiles[1]!;
        const event = await AppDataSource.getRepository(Event).save({id: randomUUID(), title: 'Permission review workshop',
            owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03'});
        const resource = {resourceType: 'event', resourceId: event.id} as const;
        const target = {kind: 'personal', profileId: subject.id} as const;
        const registration = await AppDataSource.getRepository(EventRegistration).save({event: {id: event.id}, profile: {id: subject.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const pool = await AppDataSource.getRepository(EventInvoicePool).save({id: randomUUID(), event: {id: event.id},
            name: 'Workshop expenses', assignAll: true});
        const invoices = AppDataSource.getRepository(EventInvoice);
        const invoice = await invoices.save({pool: {id: pool.id}, registration: {id: registration.id},
            amount: '12.00', description: 'Original submitted invoice', status: 'NEW'});
        const deletion = {capability: 'resource.delete', responsibility: 'use', value: 'allow'} as const;
        await grant(resource, subject, [reading, deletion]);
        const session = actor(owner);
        const baseline = await readPermissionPolicyEdit(resource, target, session);
        const input: PermissionAdministrationSave = {resource, session, groups: [],
            policies: [{target, editToken: baseline.editToken, changes: [{...deletion, value: 'deny'}]}]};

        // The one edited setting is denied. No existing registration, invoice or obligation is changing.
        const report = await reviewPermissionAdministrationSave(input);
        expect(report.accessChanges).toMatchObject([{subjectName: subject.name, pairs: [{
            pair: {capability: 'resource.delete', responsibility: 'use'},
            before: {value: 'allow'}, proposed: {value: 'unavailable', explicitDeny: true},
        }]}]);
        expect(report.contributions).toEqual([]);
        expect(report.warnings).not.toContain('remaining-contributions');
        await invoices.update(invoice.id, {description: 'Independently revised invoice'});
        expect(await reviewPermissionAdministrationSave(input)).toEqual(report);
        await saveReviewedPermissionAdministration(input, {reviewToken: report.reviewToken, prospectiveGroupIds: report.prospectiveGroupIds});
        expect(await invoices.existsBy({id: invoice.id})).toBe(true);
        expect(await AppDataSource.getRepository(EventRegistration).existsBy({id: registration.id})).toBe(true);

        // A real loss of page entry on that same source still produces qualified retained-record guidance.
        const latest = await readPermissionPolicyEdit(resource, target, session);
        const loss = await reviewPermissionAdministrationSave({...input,
            policies: [{target, editToken: latest.editToken, changes: [{...reading, value: 'deny'}]}]});
        expect(loss.contributions.map(change => change.content.kind)).toEqual(expect.arrayContaining(['event-registration', 'own-invoice']));
        expect(loss.contributions.every(change => change.pairs.every(({pair}) => pair.capability === 'resource.read'))).toBe(true);
    }));

    /** Editing attendance and cancelling it are separate operations on the same saved Event registration. */
    it('explains loss of registration edits and the independent cancellation option', withIntegrationDatabaseFixture(async () => {
        const owner = profiles[0]!;
        const subject = profiles[1]!;
        const event = await AppDataSource.getRepository(Event).save({id: randomUUID(), title: 'Review saved attendance',
            owner: {id: owner.id}, startDate: '2027-06-01', endDate: '2027-06-03', bindingDeadline: null});
        const resource = {resourceType: 'event', resourceId: event.id} as const;
        const target = {kind: 'personal', profileId: subject.id} as const;
        const registrations = AppDataSource.getRepository(EventRegistration);
        const registration = await registrations.save({event: {id: event.id}, profile: {id: subject.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await registrations.insert({event: {id: event.id}, profile: {id: subject.id},
            arrivalDate: '2027-06-02', departureDate: '2027-06-03'});
        const selected = await getEventRegistrationForWrite(AppDataSource.manager, event.id, subject.id);
        expect(selected).not.toBeNull();
        const manage = {capability: 'self.contribute', responsibility: 'use', value: 'allow'} as const;
        await grant(resource, subject, [reading, manage]);
        const session = actor(owner);
        const baseline = await readPermissionPolicyEdit(resource, target, session);
        const input: PermissionAdministrationSave = {resource, session, groups: [],
            policies: [{target, editToken: baseline.editToken, changes: [{...manage, value: 'deny'}]}]};
        const report = await reviewPermissionAdministrationSave(input);
        expect(report.contributions).toMatchObject([{subjectName: subject.name,
            content: {kind: 'event-registration', arrivalDate: selected?.arrivalDate}, actions: [
            {action: 'registration-dates', before: true, proposed: false},
            {action: 'registration-diet', before: true, proposed: false},
            {action: 'event-cancel-registration', before: true, proposed: true},
        ]}]);
        expect(report.contributions[0]).not.toHaveProperty('sourceEffect');
        expect(report.contributions[0]?.remedies).toEqual([]);
        expect(await registrations.existsBy({id: registration.id})).toBe(true);

        // When the domain already closed edits, a stored permission change does not remove either action.
        await AppDataSource.getRepository(Event).update(event.id, {bindingDeadline: '2000-01-01T00:00:00Z',
            allowRegDateUpdatesAfterDeadline: false, allowRegDietUpdateAfterDeadline: false, allowRegCancelationAfterDeadline: true});
        const closed = await reviewPermissionAdministrationSave(input);
        expect(closed.contributions).toEqual([]);
        expect(closed.reviewToken).not.toBe(report.reviewToken);
        expect(closed.accessChanges).toMatchObject([{pairs: [{pair: {capability: 'self.contribute', responsibility: 'use'}}]}]);
    }));

    /** A bounded direct or independently changed Group row shows the outcome after the complete draft is saved. */
    it('shows actual combined named and Group values while keeping audience-only outcomes qualitative', withIntegrationDatabaseFixture(async () => {
        const [owner, subject, member] = profiles;
        const session = actor(owner!);
        const resource = await root('packing', owner!);
        const unrelated = await persistIntegrationProfile({name: 'Audience-only participant'});
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: resource.resourceId},
            title: 'Unrelated broad-only instructions'});
        await AppDataSource.getRepository(PackingAssignment).insert({entity: {id: resource.resourceId}, item: {id: item.id},
            profile: {id: unrelated.id}});
        const denied = {...reading, value: 'deny'} as const;
        const clear = {...reading, value: 'inherit'} as const;
        const description: PermissionCell = {capability: 'description.read', responsibility: 'use', value: 'allow'};
        await grant(resource, subject!, [denied]);
        const {createdGroupIds: [groupId]} = await savePermissionAdministration({resource, session, policies: [],
            groups: [{operation: 'create', name: 'Independently edited Group', members: [member!.id], changes: [reading]}]});
        const audience = {kind: 'audience', audience: 'everyone'} as const;
        const personal = {kind: 'personal', profileId: subject!.id} as const;
        const group = {kind: 'group', groupId: groupId!} as const;
        const audienceBaseline = await readPermissionPolicyEdit(resource, audience, session);
        const personalBaseline = await readPermissionPolicyEdit(resource, personal, session);
        const groupBaseline = await readPermissionPolicyEdit(resource, group, session);
        const input: PermissionAdministrationSave = {resource, session, groups: [], policies: [
            {target: audience, changes: [reading, description], editToken: audienceBaseline.editToken},
            {target: personal, changes: [clear], editToken: personalBaseline.editToken},
            {target: group, changes: [clear], editToken: groupBaseline.editToken},
        ]};
        const report = await reviewPermissionAdministrationSave(input);
        expect(report).toMatchObject({status: 'review', disclosure: 'limited'});
        expect(report.audienceChanges).toHaveLength(2);
        expect(report.accessChanges).toHaveLength(2);
        const value = (before: NormalizedPermissionReviewValueContract) => [{pair: {capability: 'resource.read', responsibility: 'use'},
            before, proposed: {value: 'allow', attribution: 'limited'}}];
        expect(report.accessChanges.find(row => row.subjectName === subject!.name)?.pairs)
            .toEqual(value({value: 'unavailable', attribution: 'limited', explicitDeny: true}));
        expect(report.accessChanges.find(row => row.subjectName === member!.name)?.pairs)
            .toEqual(value({value: 'allow', attribution: 'limited'}));
        expect(JSON.stringify(report)).not.toContain(unrelated.name);
        expect(JSON.stringify(report)).not.toContain(item.title);
        await saveReviewedPermissionAdministration(input, {reviewToken: report.reviewToken, prospectiveGroupIds: []});
        expect((await readPermissionPolicyEdit(resource, group, session)).cells).toEqual([]);
        expect((await readPermissionPolicyEdit(resource, personal, session)).cells).toEqual([]);
    }));

    /** Local Participant Allow masks both Events until the same draft clears it and changes the relationship. */
    it('shows the joint Participant and Event connection effect while excluding audience-only effects', withIntegrationDatabaseFixture(async () => {
        const [owner, subject, unrelated] = profiles;
        const session = actor(owner!);
        const oldId = randomUUID(), newId = randomUUID();
        for (const id of [oldId, newId]) {
            await AppDataSource.getRepository(Event).insert({id, owner: {id: owner!.id}, title: 'Participant policy source',
                startDate: '2027-06-01', endDate: '2027-06-03'});
            await AppDataSource.getRepository(EventRegistration).save({event: {id}, profile: {id: subject!.id},
                arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        }
        const resource = await root('packing', owner!, oldId);
        const participant = {kind: 'audience', audience: 'participant'} as const;
        const everyone = {kind: 'audience', audience: 'everyone'} as const;
        for (const [id, value] of [[oldId, 'allow'], [newId, 'deny']] as const) {
            const event = {resourceType: 'event', resourceId: id} as const;
            await withLockedPermissionWrite(event, [], manager =>
                writePermissionDecisions(manager, event, participant, [{...reading, value}]));
        }
        await withLockedPermissionWrite(resource, [], async manager => {
            await replacePermissionAcceptedPairs(manager, resource, [reading]);
            await writePermissionDecisions(manager, resource, participant, [reading]);
        });
        await grant(resource, unrelated!, [reading]);
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: resource.resourceId},
            title: 'Retained through the connection change'});
        await AppDataSource.getRepository(PackingAssignment).insert([subject!, unrelated!].map(profile => ({
            entity: {id: resource.resourceId}, item: {id: item.id}, profile: {id: profile.id},
        })));
        const local = await readPermissionPolicyEdit(resource, participant, session);
        const broad = await readPermissionPolicyEdit(resource, everyone, session);
        const association = await readPermissionAssociation(resource, session);
        const input: PermissionAdministrationSave = {resource, session, groups: [], policies: [
            {target: participant, changes: [{...reading, value: 'inherit'}], editToken: local.editToken},
            {target: everyone, changes: [{capability: 'description.read', responsibility: 'use', value: 'allow'}], editToken: broad.editToken},
        ], association: {eventId: newId, expectedEventId: oldId, optionalPairs: [reading], editToken: association.editToken}};
        const report = await reviewPermissionAdministrationSave(input);
        expect(report).toMatchObject({status: 'review', disclosure: 'limited'});
        expect(report.audienceChanges).toHaveLength(2);
        expect(report.accessChanges.find(row => row.subjectName === subject!.name)?.pairs).toContainEqual({
            pair: {capability: 'resource.read', responsibility: 'use'},
            before: {value: 'allow', attribution: 'limited'}, proposed: {value: 'unavailable', attribution: 'limited'},
        });
        expect(JSON.stringify(report)).not.toContain(unrelated!.name);
        await saveReviewedPermissionAdministration(input, {reviewToken: report.reviewToken, prospectiveGroupIds: []});
        expect((await readPermissionAssociation(resource, session)).connection.event?.id).toBe(newId);
        expect((await readPermissionPolicyEdit(resource, participant, session)).cells).toEqual([]);
    }));

    /** Current permission and saved instructions are rechecked, and exact restored values remain valid without a history revision. */
    it('refuses changed authority or instructions and accepts restored current values without vetoing a retained commitment', withIntegrationDatabaseFixture(async () => {
        const [owner, subject, viewer] = profiles;
        const resource = await root('packing', owner!);
        const sharing: PermissionCell = {...reading, responsibility: 'share'};
        await grant(resource, viewer!, [reading, sharing, {capability: 'participants.read', responsibility: 'use', value: 'allow'}]);
        await grant(resource, subject!, [reading]);
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: resource.resourceId},
            title: 'Retained obligation', description: 'Original complete instructions'});
        await AppDataSource.getRepository(PackingAssignment).save({entity: {id: resource.resourceId}, item: {id: item.id}, profile: {id: subject!.id}});
        const target = {kind: 'personal' as const, profileId: subject!.id};
        const baseline = await readPermissionPolicyEdit(resource, target, actor(viewer!));
        const input: PermissionAdministrationSave = {resource, session: actor(viewer!), policies: [
            {target, changes: [{...reading, value: 'deny'}], editToken: baseline.editToken}], groups: []};
        const report = await reviewPermissionAdministrationSave(input);
        expect(report.contributions[0]).toMatchObject({warnings: ['remaining-contributions'], content: {kind: 'packing-assignment'}});
        await grant(resource, viewer!, [{...sharing, value: 'inherit'}]);
        await expect(saveReviewedPermissionAdministration(input, {reviewToken: report.reviewToken, prospectiveGroupIds: report.prospectiveGroupIds})).rejects.toMatchObject({status: 403});
        await grant(resource, viewer!, [sharing]);
        await withLockedPermissionWrite(resource, [], async manager => {
            await manager.getRepository(PackingItem).update(item.id, {description: 'Changed material instructions'});
        });
        await expect(saveReviewedPermissionAdministration(input, {reviewToken: report.reviewToken, prospectiveGroupIds: report.prospectiveGroupIds})).rejects.toMatchObject({status: 412});
        expect((await readPermissionPolicyEdit(resource, target, actor(owner!))).cells).toContainEqual(reading);
        await withLockedPermissionWrite(resource, [], async manager => {
            await manager.getRepository(PackingItem).update(item.id, {description: 'Original complete instructions'});
        });
        await saveReviewedPermissionAdministration(input, {reviewToken: report.reviewToken, prospectiveGroupIds: report.prospectiveGroupIds});
        const retained = await readPermissionOwnContributionComponent(actor(subject!), undefined, [resource]);
        expect(retained.records).toEqual([expect.objectContaining({kind: 'packing-assignment', mayOpen: false,
            itemDescription: 'Original complete instructions'})]);
    }));

    /** Driver counterparts and actual slot owners retain only their source-scoped people; coassignment reveals no peer record. */
    it('projects real Drivers and Activity counterpart contexts without borrowing the subjects own roster', withIntegrationDatabaseFixture(async () => {
        const [owner, subject, viewer] = profiles;
        const peer = await persistIntegrationProfile({name: 'Hidden unrelated passenger'});
        const drivers = await root('drivers', owner!);
        const offer = await AppDataSource.getRepository(DriversItem).save({id: randomUUID(), entity: {id: drivers.resourceId},
            profile: {id: subject!.id}, title: 'Known provider instructions', description: 'Actual offer context'});
        await AppDataSource.getRepository(DriversAssignment).save([viewer!, peer].map(profile =>
            ({entity: {id: drivers.resourceId}, item: {id: offer.id}, profile: {id: profile.id}})));
        const managerCells: PermissionCell[] = [reading, {...reading, responsibility: 'share'},
            {capability: 'participants.read', responsibility: 'use', value: 'deny'}];
        await grant(drivers, viewer!, managerCells);
        await grant(drivers, subject!, [reading]);
        const target = {kind: 'personal' as const, profileId: subject!.id};
        const baseline = await readPermissionPolicyEdit(drivers, target, actor(viewer!));
        const report = await reviewPermissionAdministrationSave({resource: drivers, session: actor(viewer!), policies: [
            {target, changes: [{...reading, value: 'deny'}], editToken: baseline.editToken}], groups: []});
        const provider = report.contributions.find(row => row.content.kind === 'drivers-offer')!;
        expect(provider.subjectName).toBe(subject!.name);
        expect(provider.content).toMatchObject({kind: 'drivers-offer', passengers: [viewer!.name]});
        expect(JSON.stringify(report)).not.toContain(peer.name);
        const id = randomUUID();
        await AppDataSource.getRepository(ActivityPlan).insert({id, owner: {id: owner!.id}, title: 'Actual work source',
            startDate: '2027-06-01', endDate: '2027-06-03'});
        const activity: PermissionResourceReference = {resourceType: 'activity', resourceId: id};
        for (const [profile, title] of [[viewer!, 'Owned slot instructions'], [owner!, 'Hidden coassignment instructions']] as const) {
            const slot = await AppDataSource.getRepository(ActivitySlot).save({id: randomUUID(), entity: {id}, profile: {id: profile.id}, title, day: '2027-06-02'});
            await AppDataSource.getRepository(ActivityAssignment).save({entity: {id}, item: {id: slot.id}, profile: {id: subject!.id}});
            if (profile === owner) await AppDataSource.getRepository(ActivityAssignment).save({entity: {id}, item: {id: slot.id}, profile: {id: viewer!.id}});
        }
        await grant(activity, viewer!, managerCells);
        await grant(activity, subject!, [reading]);
        const initial = await readPermissionPolicyEdit(activity, target, actor(viewer!));
        const work = await reviewPermissionAdministrationSave({resource: activity, session: actor(viewer!), policies: [
            {target, changes: [{...reading, value: 'deny'}], editToken: initial.editToken}], groups: []});
        expect(work.contributions.filter(row => row.content.kind === 'activity-assignment')).toHaveLength(1);
        expect(JSON.stringify(work)).toContain('Owned slot instructions');
        expect(JSON.stringify(work)).not.toContain('Hidden coassignment instructions');
        expect(work.disclosure).toBe('limited');
    }));

    /** Removing a Group source preserves an independent personal Allow and the actual commitment, with zero preview DML. */
    it('retains surviving sources and full saved instructions without preview writes, and prepares final Save before commit', withIntegrationDatabaseFixture(async () => {
        const [owner, subject] = profiles;
        const resource = await root('packing', owner!);
        await grant(resource, subject!, [reading]);
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: resource.resourceId},
            title: 'Actual obligation', description: 'Complete saved instructions'});
        await AppDataSource.getRepository(PackingAssignment).save({entity: {id: resource.resourceId}, item: {id: item.id}, profile: {id: subject!.id}});
        const created = await savePermissionAdministration({resource, session: actor(owner!), policies: [],
            groups: [{operation: 'create', name: 'Selected source', members: [subject!.id], changes: [reading]}]});
        const groupId = created.createdGroupIds[0]!;
        const baseline = await readPermissionPolicyEdit(resource, {kind: 'group', groupId}, actor(owner!));
        const input: PermissionAdministrationSave = {resource, session: actor(owner!), policies: [{target: {kind: 'group', groupId},
            changes: [{...reading, value: 'inherit'}], editToken: baseline.editToken}], groups: []};
        const queries: string[] = [];
        const observer = observeQuery(query => { queries.push(query); return false; });
        let assessed;
        try { assessed = await preview(input); } finally { observer.stop(); }
        expect(queries.some(query => /^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/iu.test(query))).toBe(false);
        const affected = assessed.subjects.find(row => row.profileId === subject!.id)!;
        const read = affected.access[0]!.proposed!.find(row => row.capability === 'resource.read' && row.responsibility === 'use')!;
        expect(read.effectiveValue).toBe('allow');
        expect(read.winners.some(source => source.policy.kind === 'personal')).toBe(true);
        expect(affected.contributions!.records).toEqual(expect.arrayContaining([expect.objectContaining({kind: 'packing-assignment', itemDescription: 'Complete saved instructions'})]));
        await expect(savePermissionAdministration({...input, prepare: () => { throw new Error('Receipt rejected'); }})).rejects.toThrow('Receipt rejected');
        expect((await readPermissionPolicyEdit(resource, {kind: 'group', groupId}, actor(owner!))).cells).toContainEqual(reading);
        await savePermissionAdministration(input);
        expect((await readPermissionPolicyEdit(resource, {kind: 'group', groupId}, actor(owner!))).cells).toEqual([]);
    }));

    /** Newly relevant membership uses the existing raw Group frame and includes known subjects with no contributions. */
    it('assesses a new Group member and a backend-issued new Group identity through the actual final writers', withIntegrationDatabaseFixture(async () => {
        const [owner, , subject] = profiles;
        const resource = await root('packing', owner!);
        const created = await savePermissionAdministration({resource, session: actor(owner!), policies: [],
            groups: [{operation: 'create', name: 'Empty roster', members: [], changes: [reading]}]});
        const groupId = created.createdGroupIds[0]!;
        const baseline = await readPermissionGroupEdit(resource, groupId, actor(owner!));
        const input: PermissionAdministrationSave = {resource, session: actor(owner!), policies: [],
            groups: [{operation: 'update', groupId, editToken: baseline.editToken, members: [subject!.id]}]};
        const assessed = await preview(input);
        const selected = assessed.subjects.find(row => row.profileId === subject!.id)!;
        expect(selected.contributions!.records).toEqual([]);
        expect(selected.access[0]!.before?.find(row => row.capability === 'resource.read' && row.responsibility === 'use'))
            .toMatchObject({effectiveValue: 'unavailable', winningValue: null});
        expect(selected.access[0]!.proposed!.find(row => row.capability === 'resource.read' && row.responsibility === 'use')!.effectiveValue).toBe('allow');
        await savePermissionAdministration(input);
        expect((await readPermissionGroupEdit(resource, groupId, actor(owner!))).memberProfileIds).toEqual([subject!.id]);
        const prospective = randomUUID();
        const newGroup = await savePermissionAdministration({resource, session: actor(owner!), policies: [],
            groups: [{operation: 'create', groupId: prospective, name: 'Reviewed prospective identity', members: [], changes: []}]});
        expect(newGroup.createdGroupIds).toEqual([prospective]);
    }));

    /** Actual Event children and registration qualifications participate even when no ordinary overview would enumerate them. */
    it('assesses Event policy effects on every real descendant and retains broad-registration qualification', withIntegrationDatabaseFixture(async () => {
        const [owner, registrant, outsider] = profiles;
        const eventId = randomUUID();
        await AppDataSource.getRepository(Event).insert({id: eventId, owner: {id: owner!.id}, title: 'Actual parent', startDate: '2027-06-01', endDate: '2027-06-03'});
        const event: PermissionResourceReference = {resourceType: 'event', resourceId: eventId};
        const children = [await root('packing', owner!, eventId), await root('drivers', owner!, eventId)];
        await AppDataSource.getRepository(EventRegistration).save({event: {id: eventId}, profile: {id: registrant!.id}, arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await withLockedPermissionWrite(event, [], manager => writePermissionDecisions(manager, event, {kind: 'audience', audience: 'everyone'}, [reading]));
        for (const child of children) await withLockedPermissionWrite(child, [], manager => replacePermissionAcceptedPairs(manager, child, [reading]));
        // An empty actual personal header makes the nonregistrant a known subject without granting anything.
        const target = {kind: 'personal' as const, profileId: outsider!.id};
        const empty = await readPermissionPolicyEdit(event, target, actor(owner!));
        await savePermissionAdministration({resource: event, session: actor(owner!), policies: [{target, entry: 'add', changes: [], editToken: empty.editToken}], groups: []});
        const baseline = await readPermissionPolicyEdit(event, {kind: 'audience', audience: 'everyone'}, actor(owner!));
        const assessed = await preview({resource: event, session: actor(owner!), policies: [{target: {kind: 'audience', audience: 'everyone'},
            changes: [{...reading, value: 'deny'}], editToken: baseline.editToken}], groups: []});
        expect(assessed.scope).toHaveLength(3);
        for (const child of children) {
            const registered = assessed.subjects.find(row => row.profileId === registrant!.id)!.access.find(row => row.resource.resourceId === child.resourceId)!;
            const unregistered = assessed.subjects.find(row => row.profileId === outsider!.id)!.access.find(row => row.resource.resourceId === child.resourceId)!;
            expect(registered.before?.find(row => row.capability === 'resource.read' && row.responsibility === 'use')?.effectiveValue).toBe('allow');
            expect(registered.proposed?.find(row => row.capability === 'resource.read' && row.responsibility === 'use'))
                .toMatchObject({effectiveValue: 'unavailable', winningValue: 'deny'});
            expect(unregistered.before?.find(row => row.capability === 'resource.read' && row.responsibility === 'use'))
                .toMatchObject({effectiveValue: 'unavailable', winningValue: null});
        }
    }));

    /** Issuance alone affects no access-change assessment; corrupt actual commitments still refuse. */
    it('ignores issuer-only attribution and refuses a physically valid foreign-item commitment', withIntegrationDatabaseFixture(async () => {
        const [owner, subject] = profiles;
        const resource = await root('packing', owner!);
        const foreign = await root('packing', owner!);
        const input = {resource, session: actor(owner!), policies: [], groups: []};
        const before = await reviewPermissionAdministrationSave(input);
        const issuer = await persistIntegrationProfile();
        await withLockedPermissionWrite(resource, [], manager => createPermissionLink(manager, {resource, issuerProfileId: issuer.id, pairs: [reading]}));
        expect(await reviewPermissionAdministrationSave(input)).toEqual(before);
        expect(before).toMatchObject({status: 'no-affected-contributions', disclosure: 'complete', accessChanges: [], contributions: [], warnings: []});
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: foreign.resourceId}, title: 'Foreign item'});
        await AppDataSource.getRepository(PackingAssignment).save({entity: {id: resource.resourceId}, item: {id: item.id}, profile: {id: subject!.id}});
        await expect(preview({resource, session: actor(owner!), policies: [], groups: []})).rejects.toMatchObject({status: 503});
        await expect(inspectPreparedPermissionItemRemedy({operation: 'packing-unassign', resource, itemId: item.id}, actor(subject!)))
            .rejects.toMatchObject({status: 503});
    }));

    /** The same restricted review cannot signal whether a hidden access change has appeared. */
    it('reports the same limited coverage before and after a hidden consequence appears', withIntegrationDatabaseFixture(async () => {
        const [owner, , viewer] = profiles;
        const resource = await root('packing', owner!);
        const target = {kind: 'audience', audience: 'everyone'} as const;
        const description: PermissionCell = {capability: 'description.read', responsibility: 'use', value: 'allow'};
        await withLockedPermissionWrite(resource, [], manager => writePermissionDecisions(manager, resource, target, [description]));

        // Ordinary list Read and description delegation qualify Access without granting roster inspection.
        await grant(resource, viewer!, [reading, description, {...description, responsibility: 'share'}]);
        const baseline = await readPermissionPolicyEdit(resource, target, actor(viewer!));
        const input: PermissionAdministrationSave = {resource, session: actor(viewer!), groups: [],
            policies: [{target, editToken: baseline.editToken, changes: [{...description, value: 'deny'}]}]};
        const before = await reviewPermissionAdministrationSave(input);
        expect(before).toMatchObject({status: 'informational', disclosure: 'limited', accessChanges: [], contributions: [], warnings: [],
            audienceChanges: [{audience: 'everyone', pair: {capability: 'description.read', responsibility: 'use'},
                before: 'allow', proposed: 'deny'}]});

        // A new privately discovered participant does lose description access. The underlying assessment still sees it.
        const hidden = await persistIntegrationProfile({name: 'Restricted new participant'});
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: resource.resourceId},
            title: 'Private packing item'});
        await AppDataSource.getRepository(PackingAssignment).insert({entity: {id: resource.resourceId}, item: {id: item.id},
            profile: {id: hidden.id}});
        const assessment = await preview(input);
        const change = assessment.subjects.find(subject => subject.profileId === hidden.id)?.access[0];
        expect(change?.before?.find(pair => pair.capability === 'description.read' && pair.responsibility === 'use')?.effectiveValue).toBe('allow');
        expect(change?.proposed?.find(pair => pair.capability === 'description.read' && pair.responsibility === 'use')?.effectiveValue).toBe('unavailable');
        expect(await reviewPermissionAdministrationSave(input)).toEqual(before);
    }));

    /** A mixed review discloses only the qualified named participant, independently of the general audience. */
    it('limits names to actual Packing participants or current independently qualified policy and Group contexts', withIntegrationDatabaseFixture(async () => {
        const [owner, participant, viewer] = profiles;
        const groupOnly = await persistIntegrationProfile({name: 'Private Group-only subject'});
        const creator = await persistIntegrationProfile({name: 'Private unassigned item author'});
        const everyone = await persistIntegrationProfile({name: 'Private Everyone assignment'});
        const resource = await root('packing', owner!);
        const audience = {kind: 'audience' as const, audience: 'everyone' as const};
        await withLockedPermissionWrite(resource, [], manager => writePermissionDecisions(manager, resource, audience, [reading]));
        await grant(resource, viewer!, [reading, {...reading, responsibility: 'share'},
            {capability: 'participants.read', responsibility: 'use', value: 'allow'}]);
        await savePermissionAdministration({resource, session: actor(owner!), policies: [], groups: [
            {operation: 'create', name: 'Count-only Group for this viewer', members: [groupOnly.id], changes: [
                {capability: 'description.read', responsibility: 'use', value: 'deny'}]}]});
        const ordinary = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: resource.resourceId},
            profile: {id: creator.id}, title: 'Actual participant instructions'});
        const common = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: resource.resourceId},
            title: 'Everyone instructions', requiredByAll: true});
        await AppDataSource.getRepository(PackingAssignment).save([
            {entity: {id: resource.resourceId}, item: {id: ordinary.id}, profile: {id: participant!.id}},
            {entity: {id: resource.resourceId}, item: {id: common.id}, profile: {id: everyone.id}}]);
        const subject = {kind: 'personal', profileId: participant!.id} as const;
        await grant(resource, participant!, [reading]);
        const baseline = await readPermissionPolicyEdit(resource, audience, actor(viewer!));
        const personal = await readPermissionPolicyEdit(resource, subject, actor(viewer!));
        const input: PermissionAdministrationSave = {resource, session: actor(viewer!), policies: [
            {target: audience, changes: [{...reading, value: 'deny'}], editToken: baseline.editToken},
            {target: subject, changes: [{...reading, value: 'deny'}], editToken: personal.editToken}], groups: []};
        const privateAssessment = await preview(input);
        for (const profile of [groupOnly, creator, everyone]) expect(privateAssessment.subjects.some(row => row.profileId === profile.id)).toBe(true);
        const report = await reviewPermissionAdministrationSave(input);
        expect(report.accessChanges.some(row => row.subjectName === participant!.name)).toBe(true);
        expect(report.contributions.some(row => row.subjectName === participant!.name && row.content.kind === 'packing-assignment')).toBe(true);
        expect(report.disclosure).toBe('limited');
        for (const profile of [groupOnly, creator, everyone]) {
            expect(JSON.stringify(report)).not.toContain(profile.id);
            expect(JSON.stringify(report)).not.toContain(profile.name);
        }
        expect(report.contributions.some(row => row.content.kind === 'packing-assignment' && row.content.item.itemTitle === 'Everyone instructions')).toBe(false);
        const ownerBaseline = await readPermissionPolicyEdit(resource, audience, actor(owner!));
        const qualified = await reviewPermissionAdministrationSave({...input, session: actor(owner!),
            policies: [{...input.policies[0]!, editToken: ownerBaseline.editToken}]});
        expect(qualified).toMatchObject({status: 'informational', disclosure: 'limited', accessChanges: [], contributions: []});

        // A report and its confirmation must not distinguish a change to instructions outside the viewer's authority.
        await AppDataSource.getRepository(PackingItem).update(common.id, {title: 'Revised private Everyone instructions'});
        expect(await reviewPermissionAdministrationSave(input)).toEqual(report);
        await saveReviewedPermissionAdministration(input, {reviewToken: report.reviewToken, prospectiveGroupIds: []});
    }));

    /** A child participant bit never becomes authority to publish an Event-only registrant or unassigned slot author. */
    it('retains Activity source qualification for Event-only registrants and actual slot participants', withIntegrationDatabaseFixture(async () => {
        const [owner, participant, viewer] = profiles;
        const registrant = await persistIntegrationProfile({name: 'Private Event-only candidate'});
        const creator = await persistIntegrationProfile({name: 'Private unassigned slot author'});
        const eventId = randomUUID(), id = randomUUID();
        await AppDataSource.getRepository(Event).insert({id: eventId, owner: {id: owner!.id}, title: 'Private participant source',
            startDate: '2027-06-01', endDate: '2027-06-03'});
        await AppDataSource.getRepository(EventRegistration).save({event: {id: eventId}, profile: {id: registrant.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await AppDataSource.getRepository(ActivityPlan).insert({id, owner: {id: owner!.id}, event: {id: eventId},
            title: 'Current Activity source', startDate: '2027-06-01', endDate: '2027-06-03'});
        const resource: PermissionResourceReference = {resourceType: 'activity', resourceId: id};
        const audience = {kind: 'audience' as const, audience: 'everyone' as const};
        await withLockedPermissionWrite(resource, [], manager => writePermissionDecisions(manager, resource, audience, [reading]));
        await grant(resource, viewer!, [reading, {...reading, responsibility: 'share'},
            {capability: 'participants.read', responsibility: 'use', value: 'allow'}]);
        const slot = await AppDataSource.getRepository(ActivitySlot).save({id: randomUUID(), entity: {id}, profile: {id: creator.id},
            title: 'Actual assigned work', day: '2027-06-02'});
        await AppDataSource.getRepository(ActivityAssignment).save({entity: {id}, item: {id: slot.id}, profile: {id: participant!.id}});
        const subject = {kind: 'personal', profileId: participant!.id} as const;
        await grant(resource, participant!, [reading]);
        const baseline = await readPermissionPolicyEdit(resource, audience, actor(viewer!));
        const personal = await readPermissionPolicyEdit(resource, subject, actor(viewer!));
        const input: PermissionAdministrationSave = {resource, session: actor(viewer!), policies: [
            {target: audience, changes: [{...reading, value: 'deny'}], editToken: baseline.editToken},
            {target: subject, changes: [{...reading, value: 'deny'}], editToken: personal.editToken}], groups: []};
        const privateAssessment = await preview(input);
        expect(privateAssessment.subjects.some(row => row.profileId === registrant.id)).toBe(true);
        const report = await reviewPermissionAdministrationSave(input);
        expect(report.accessChanges.some(row => row.subjectName === participant!.name)).toBe(true);
        expect(report.contributions.some(row => row.subjectName === participant!.name && row.content.kind === 'activity-assignment')).toBe(true);
        for (const profile of [registrant, creator]) {
            expect(JSON.stringify(report)).not.toContain(profile.id);
            expect(JSON.stringify(report)).not.toContain(profile.name);
        }
        expect(report.disclosure).toBe('limited');
    }));

    /** A confirmed source remedy commits independently, and its changed consequences invalidate the abandoned policy preview. */
    it('offers only currently permitted own Packing removal and rechecks the original source command independently', withIntegrationDatabaseFixture(async () => {
        const [owner, peer, viewer] = profiles;
        const resource = await root('packing', owner!);
        await grant(resource, viewer!, [reading, {...reading, responsibility: 'share'},
            {capability: 'self.contribute', responsibility: 'use', value: 'allow'}]);
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: resource.resourceId}, title: 'Own current obligation'});
        await AppDataSource.getRepository(PackingAssignment).save([viewer!, peer!].map(profile =>
            ({entity: {id: resource.resourceId}, item: {id: item.id}, profile: {id: profile.id}})));
        const target = {kind: 'personal' as const, profileId: viewer!.id};
        const baseline = await readPermissionPolicyEdit(resource, target, actor(viewer!));
        const input: PermissionAdministrationSave = {resource, session: actor(viewer!), policies: [
            {target, changes: [{...reading, value: 'deny'}], editToken: baseline.editToken}], groups: []};
        const report = await reviewPermissionAdministrationSave(input);
        const remedy = report.contributions.flatMap(row => row.remedies).find(row => row.operation === 'packing-unassign');
        if (!remedy || !('itemId' in remedy)) throw new Error('Expected the actual own Packing remedy');
        expect(remedy).toEqual({operation: 'packing-unassign', resource, itemId: item.id});
        expect(report.contributions.every(row => row.subjectName === viewer!.name)).toBe(true);
        expect(await inspectPreparedPermissionItemRemedy(remedy, actor(viewer!))).toBe(true);
        expect(await inspectPreparedPermissionItemRemedy(remedy, actor(owner!))).toBe(false);
        await expect(inspectPreparedPermissionItemRemedy({...remedy, operation: 'drivers-leave'}, actor(viewer!)))
            .rejects.toMatchObject({status: 400});
        await grant(resource, viewer!, [{...reading, value: 'deny'}]);
        expect(await inspectPreparedPermissionItemRemedy(remedy, actor(viewer!))).toBe(true);
        await grant(resource, viewer!, [reading]);

        // Reading one's commitment is preserved without mutation Use; an older displayed action supplies no later authority.
        await grant(resource, viewer!, [{capability: 'self.contribute', responsibility: 'use', value: 'inherit'}]);
        await expect(applyPreparedPermissionItemRemedy(remedy, actor(viewer!))).rejects.toMatchObject({status: 403});
        const current = await readPermissionPolicyEdit(resource, target, actor(viewer!));
        const denied = await reviewPermissionAdministrationSave({...input, policies: [{...input.policies[0]!, editToken: current.editToken}]});
        expect(denied.contributions.every(row => row.remedies.length === 0)).toBe(true);
        expect(await AppDataSource.getRepository(PackingAssignment).countBy({item: {id: item.id}})).toBe(2);
        await grant(resource, viewer!, [{capability: 'self.contribute', responsibility: 'use', value: 'allow'}]);
        expect(await applyPreparedPermissionItemRemedy(remedy, actor(viewer!))).toMatchObject({selfAssigned: false});
        expect(await inspectPreparedPermissionItemRemedy(remedy, actor(viewer!))).toBe(false);
        expect(await AppDataSource.getRepository(PackingAssignment).countBy({item: {id: item.id}, profile: {id: viewer!.id}})).toBe(0);
        expect(await AppDataSource.getRepository(PackingAssignment).countBy({item: {id: item.id}, profile: {id: peer!.id}})).toBe(1);

        // No initiating Save ran. The separately committed remedy survives abandoning it and forces a deliberate new preview.
        await expect(saveReviewedPermissionAdministration(input,
            {reviewToken: report.reviewToken, prospectiveGroupIds: report.prospectiveGroupIds})).rejects.toMatchObject({status: 412});
        expect((await readPermissionPolicyEdit(resource, target, actor(owner!))).cells).toContainEqual(reading);
        expect(await AppDataSource.getRepository(PackingAssignment).countBy({item: {id: item.id}})).toBe(1);
    }));

    /** Own offer deletion remains distinct from broad removal, and passenger removal cannot change another person's place. */
    it('offers actual own Drivers remedies without turning a manager into the summarized subject', withIntegrationDatabaseFixture(async () => {
        const [owner, peer, viewer] = profiles;
        const resource = await root('drivers', owner!);
        await grant(resource, viewer!, [reading, {...reading, responsibility: 'share'},
            {capability: 'self.contribute', responsibility: 'use', value: 'allow'},
            {capability: 'items.remove', responsibility: 'use', value: 'allow'}]);
        const own = await AppDataSource.getRepository(DriversItem).save({id: randomUUID(), entity: {id: resource.resourceId},
            profile: {id: viewer!.id}, title: 'Own offer'});
        const other = await AppDataSource.getRepository(DriversItem).save({id: randomUUID(), entity: {id: resource.resourceId},
            profile: {id: peer!.id}, title: 'Passenger place'});
        await AppDataSource.getRepository(DriversAssignment).save([
            {entity: {id: resource.resourceId}, item: {id: own.id}, profile: {id: peer!.id}},
            {entity: {id: resource.resourceId}, item: {id: other.id}, profile: {id: viewer!.id}},
            {entity: {id: resource.resourceId}, item: {id: other.id}, profile: {id: owner!.id}}]);
        const target = {kind: 'personal' as const, profileId: viewer!.id};
        const baseline = await readPermissionPolicyEdit(resource, target, actor(viewer!));
        const input: PermissionAdministrationSave = {resource, session: actor(viewer!), policies: [
            {target, changes: [{...reading, value: 'deny'}], editToken: baseline.editToken}], groups: []};
        const report = await reviewPermissionAdministrationSave(input);
        const offered = report.contributions.flatMap(row => row.remedies);
        const remove = offered.find(row => row.operation === 'drivers-remove-offer');
        const leave = offered.find(row => row.operation === 'drivers-leave');
        if (!remove || !leave || !('itemId' in remove) || !('itemId' in leave)) throw new Error('Expected both actual own Drivers remedies');
        expect(remove).toEqual({operation: 'drivers-remove-offer', resource, itemId: own.id});
        expect(leave).toEqual({operation: 'drivers-leave', resource, itemId: other.id});
        expect(await inspectPreparedPermissionItemRemedy(remove, actor(viewer!))).toBe(true);
        expect(await inspectPreparedPermissionItemRemedy(leave, actor(viewer!))).toBe(true);
        expect(await inspectPreparedPermissionItemRemedy(remove, actor(peer!))).toBe(false);
        await expect(applyPreparedPermissionItemRemedy({...remove, itemId: other.id}, actor(viewer!))).rejects.toMatchObject({status: 403});
        expect(await AppDataSource.getRepository(DriversItem).countBy({id: other.id})).toBe(1);
        await applyPreparedPermissionItemRemedy(remove, actor(viewer!));
        await applyPreparedPermissionItemRemedy(leave, actor(viewer!));
        expect(await inspectPreparedPermissionItemRemedy(remove, actor(viewer!))).toBe(false);
        expect(await inspectPreparedPermissionItemRemedy(leave, actor(viewer!))).toBe(false);
        expect(await AppDataSource.getRepository(DriversItem).countBy({id: own.id})).toBe(0);
        expect(await AppDataSource.getRepository(DriversAssignment).countBy({item: {id: own.id}})).toBe(0);
        expect(await AppDataSource.getRepository(DriversAssignment).countBy({item: {id: other.id}, profile: {id: viewer!.id}})).toBe(0);
        expect(await AppDataSource.getRepository(DriversAssignment).countBy({item: {id: other.id}, profile: {id: owner!.id}})).toBe(1);
        expect((await readPermissionPolicyEdit(resource, target, actor(owner!))).cells).toContainEqual(reading);
    }));

    /** A winning upstream Group requires its own complete policy, without importing unrelated upstream editor prerequisites. */
    it('reads only the selected upstream Group while retaining complete local Save and selected-source refusal', withIntegrationDatabaseFixture(async () => {
        const [owner, subject, viewer] = profiles;
        const eventId = randomUUID();
        await AppDataSource.getRepository(Event).insert({id: eventId, owner: {id: viewer!.id}, title: 'Current Group source',
            startDate: '2027-06-01', endDate: '2027-06-03'});
        const event: PermissionResourceReference = {resourceType: 'event', resourceId: eventId};
        const resource = await root('packing', owner!, eventId);
        const created = await savePermissionAdministration({resource: event, session: actor(viewer!), policies: [], groups: [
            {operation: 'create', name: 'Actual selected source', members: [subject!.id], changes: [reading]}]});
        const groupId = created.createdGroupIds[0]!;
        await withLockedPermissionWrite(resource, [], manager => replacePermissionAcceptedPairs(manager, resource, [reading]));
        const description: PermissionCell = {capability: 'description.read', responsibility: 'use', value: 'allow'};
        await grant(resource, viewer!, [reading, description, {...description, responsibility: 'share'}]);
        await grant(resource, subject!, [description]);
        await grant(event, owner!, [reading]);
        const target = {kind: 'personal' as const, profileId: subject!.id};
        const baseline = await readPermissionPolicyEdit(resource, target, actor(viewer!));
        const input: PermissionAdministrationSave = {resource, session: actor(viewer!), policies: [
            {target, changes: [{...description, value: 'deny'}], editToken: baseline.editToken}], groups: []};

        // This unrelated canonical document is invalid while its applicable compiled vectors remain unchanged.
        const invalid = {version: 1 as const, cells: [['resource.read', 'use', 'allow'], ['resource.read', 'use', 'deny']] as const};
        await AppDataSource.getRepository(PermissionPersonalPolicy).update({...event, profile: {id: owner!.id}}, {policyData: {canonical: invalid}});
        const selected = await withLockedPermissionWrite(resource, [], manager =>
            readPermissionGroupPolicyOnManager(manager, event, groupId.toUpperCase(), PERMISSION_MAX_COMPILED_BYTES));
        expect(selected.canonical.cells).toEqual([reading]);
        const report = await reviewPermissionAdministrationSave(input);
        expect(report.accessChanges.some(row => row.subjectName === subject!.name)).toBe(true);
        expect(report.disclosure).toBe('limited');
        const limitedSession = actor(owner!);
        const limitedBaseline = await readPermissionPolicyEdit(resource, target, limitedSession);
        const limited = await reviewPermissionAdministrationSave({...input, session: limitedSession,
            policies: [{...input.policies[0]!, editToken: limitedBaseline.editToken}]});
        expect(limited.accessChanges.find(row => row.subjectName === subject!.name)?.pairs).toContainEqual({
            pair: {capability: 'description.read', responsibility: 'use'},
            before: {value: 'allow', attribution: 'limited'}, proposed: {value: 'unavailable', attribution: 'limited', explicitDeny: true},
        });
        expect(JSON.stringify(limited)).not.toContain(groupId);
        await expect(readPermissionPolicyEdit(event, {kind: 'audience', audience: 'everyone'}, actor(viewer!)))
            .rejects.toMatchObject({status: 503});

        // Missing or corrupt selected evidence is unavailable; neither preview repairs it nor substitutes an empty policy.
        await AppDataSource.getRepository(PermissionGroup).update(groupId, {policyData: {canonical: invalid}});
        await expect(reviewPermissionAdministrationSave(input)).rejects.toMatchObject({status: 503});
        expect((await AppDataSource.getRepository(PermissionGroup).findOneByOrFail({id: groupId})).policyData.canonical).toEqual(invalid);
        expect((await AppDataSource.getRepository(PermissionPersonalPolicy).findOneByOrFail({...event, profile: {id: owner!.id}})).policyData.canonical).toEqual(invalid);
    }));
});
