/**
 * Exercises the nonfinancial retained-own component over actual assignments, offers, roles and dietary rows.
 * Ordinary Deny does not erase saved responsibilities; independent information grants still protect
 * containing descriptions/shared text. Event narrowing supplies no parent disclosure or subject authority.
 * A physically valid cross-root assignment must refuse the whole component before returning instructions.
 * These fixtures create no notice, contribution-history table, finance calculation or live route switch.
 */

import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, describe, expect, it} from 'vitest';
import type {PermissionCell, PermissionResourceReference} from '../../src/types/server/PermissionTypes';
import type {NormalizedPermissionContributionRecordContract} from '../../src/types/shared/ApiSchemas';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';

import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {readPreparedPermissionOwnContributionPage, readPreparedPermissionOwnContributions} from '../../src/backend/controller/entity/access';
import {readPreparedEventParticipantContributions} from '../../src/backend/controller/eventController';
import {readPreparedPermissionOwnInvoiceProof} from '../../src/backend/controller/eventPoolController';
import {rotateFrontendSessionContext} from '../../src/backend/modules/lib/identity/frontendSession';
import {persistSession} from '../../src/backend/modules/lib/identity/session';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/EntityAdminService';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {readPermissionOwnContributionComponent, readPermissionOwnContributions} from '../../src/backend/modules/permissions/delivery/contributions';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {DriversItem} from '../../src/backend/modules/database/entities/drivers/DriversItem';
import {DriversAssignment} from '../../src/backend/modules/database/entities/drivers/DriversAssignment';
import {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import {ActivityAssignment} from '../../src/backend/modules/database/entities/activity/ActivityAssignment';
import {ActivityRole} from '../../src/backend/modules/database/entities/activity/ActivityRole';
import {ActivityAssignmentRole} from '../../src/backend/modules/database/entities/activity/ActivityAssignmentRole';
import {ActivityPlanTextField} from '../../src/backend/modules/database/entities/activity/ActivityPlanTextField';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {EventRegistrationDietary} from '../../src/backend/modules/database/entities/event/EventRegistrationDietary';
import {EventInvoicePool} from '../../src/backend/modules/database/entities/event/EventInvoicePool';
import {EventInvoice} from '../../src/backend/modules/database/entities/event/EventInvoice';
import {EventInvoiceShare} from '../../src/backend/modules/database/entities/event/EventInvoiceShare';
import {EventPoolAssignment} from '../../src/backend/modules/database/entities/event/EventPoolAssignment';
import {EventPoolTakeover} from '../../src/backend/modules/database/entities/event/EventPoolTakeover';
import {EventInvoiceSurcharge} from '../../src/backend/modules/database/entities/event/EventInvoiceSurcharge';
import {deleteRegistration, withLockedRegistration} from '../../src/backend/modules/database/services/EventService';
import {readEventRegistrationFinanceReview} from '../../src/backend/modules/invoice/reading/contributions';
import {persistIntegrationPermissionSession, persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {observeQuery} from '../support/queryScheduling';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase, withIntegrationDatabaseFixture,
} from '../support/database';

let profiles: readonly Profile[];

/** Represent an actual seeded account/Profile pair; later source admission still verifies its current controller. */
function session(profile: Profile) {
    return {profile, auth: {user: profile.user!}};
}

/** Create a real containing root with private description and optional actual Event linkage for each source witness. */
async function root(type: PermissionResourceReference['resourceType'], owner: Profile, eventId?: string) {
    const id = randomUUID();
    const values = {id, title: `${type} retained source`, description: 'Private containing description', owner: {id: owner.id},
        ...(eventId ? {event: {id: eventId}} : {})};
    if (type === 'event') await AppDataSource.getRepository(Event).insert({...values, startDate: '2027-06-01', endDate: '2027-06-03'});
    else if (type === 'activity') await AppDataSource.getRepository(ActivityPlan).insert({...values, startDate: '2027-06-01', endDate: '2027-06-03'});
    else await getRootRepository(AppDataSource.manager, type).insert(values);
    return {resourceType: type, resourceId: id} satisfies PermissionResourceReference;
}

/** Apply explicit fixture policies through the real coordinated writer without replacing any permission result. */
async function grant(resource: PermissionResourceReference, subject: Profile, cells: readonly PermissionCell[]) {
    await withLockedPermissionWrite(resource, [subject.id], async manager => {
        await writePermissionDecisions(manager, resource, {kind: 'personal', profileId: subject.id}, cells);
    });
}

describe('nonfinancial retained-own permission component', () => {
    beforeAll(async () => {
        await withIntegrationDatabaseFixture(async () => {
            await initializeIntegrationDatabase();
            profiles = [await persistIntegrationProfile({name: 'Contribution owner'}),
                await persistIntegrationProfile({name: 'Contribution viewer'}), await persistIntegrationProfile({name: 'Hidden peer passenger'})];
        })();
    }, 300_000);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(async () => {
        await drainIntegrationDatabaseFixtures();
        await closeIntegrationDatabase();
    });

    it('pages actual Drivers places independently of their containing offers', withIntegrationDatabaseFixture(async function driverPages() {
        const [owner, viewer, peer] = profiles;
        const event = await root('event', owner!);
        const list = await root('drivers', owner!, event.resourceId);
        const repository = AppDataSource.getRepository(DriversItem);
        const rides = await repository.save([
            {id: randomUUID(), entity: {id: list.resourceId}, profile: {id: owner!.id}, title: 'Repeated saved place'},
            {id: randomUUID(), entity: {id: list.resourceId}, profile: {id: viewer!.id}, title: 'Own empty offer'},
        ]);
        await AppDataSource.getRepository(DriversAssignment).insert([
            ...Array.from({length: 23}, () => ({entity: {id: list.resourceId}, item: {id: rides[0]!.id}, profile: {id: viewer!.id}})),
            {entity: {id: list.resourceId}, item: {id: rides[0]!.id}, profile: {id: peer!.id}},
        ]);

        // An owned offer and each saved place get one record, while the passenger sees no peer name.
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(viewer!));
        const query = {eventId: event.resourceId};
        const offers = await readPreparedPermissionOwnContributionPage(admission, query);
        expect(offers.records).toMatchObject([{content: {kind: 'drivers-offer', item: {itemTitle: 'Own empty offer'}, passengers: []}}]);
        const first = await readPreparedPermissionOwnContributionPage(admission, {...query, cursor: offers.nextCursor!});
        expect(first.records).toHaveLength(20);
        const second = await readPreparedPermissionOwnContributionPage(admission, {...query, cursor: first.nextCursor!});
        expect(second.records).toHaveLength(3);
        for (const {content} of [...first.records, ...second.records]) {
            expect(content).toMatchObject({kind: 'drivers-passenger', driver: owner!.name, item: {itemTitle: 'Repeated saved place'}});
            expect(JSON.stringify(content)).not.toContain(peer!.name);
        }
    }));

    /** Traverse the same large Event while bounding the selected base source keys and keeping cursor scope private. */
    it('pages live own assignments inside one Event before loading their source graphs', withIntegrationDatabaseFixture(async function pagedOwnSources() {
        const [owner, viewer, peer] = profiles;
        const event = await root('event', owner!);
        const other = await root('event', owner!);
        const list = await root('packing', owner!, event.resourceId);
        const outside = await root('packing', owner!, other.resourceId);
        const items = await AppDataSource.getRepository(PackingItem).save(Array.from({length: 25}, (_, index) =>
            ({id: randomUUID(), entity: {id: index === 24 ? outside.resourceId : list.resourceId}, title: 'Own task ' + index})));
        await AppDataSource.getRepository(PackingAssignment).insert(items.map((item, index) => ({
            entity: {id: index === 24 ? outside.resourceId : list.resourceId}, item: {id: item.id}, profile: {id: viewer!.id},
        })));
        const request = await persistIntegrationPermissionSession(viewer!);
        const admission = captureApiSessionAdmission(request);
        const query = {eventId: event.resourceId};
        const sql: string[] = [];
        const observer = observeQuery(statement => { sql.push(statement); return false; });
        let first;
        let later;
        try {
            first = await readPreparedPermissionOwnContributionPage(admission, query);
            expect(first.records).toHaveLength(20);
            expect(first.nextCursor).toEqual(expect.any(String));
            later = await readPreparedPermissionOwnContributionPage(admission, {...query, cursor: first.nextCursor!});
        } finally { observer.stop(); }
        expect(later!.records).toHaveLength(4);
        expect(sql.filter(statement => /FROM .*packing_assignments.*source/iu.test(statement)))
            .toSatisfy((statements: string[]) => statements.length === 2 && statements.every(statement => /LIMIT 21/iu.test(statement)));
        expect([...first!.records, ...later!.records].map(row => row.content.kind === 'packing-assignment' ? row.content.item.itemTitle : null).sort())
            .toEqual(Array.from({length: 24}, (_, index) => 'Own task ' + index).sort());
        expect([...first!.records, ...later!.records].every(row => row.context.mayOpen === false && !Object.hasOwn(row.context, 'resource'))).toBe(true);
        await expect(readPreparedPermissionOwnContributionPage(admission, {eventId: other.resourceId, cursor: first!.nextCursor!}))
            .rejects.toMatchObject({code: 'VALIDATION_FAILED'});
        const peerAdmission = captureApiSessionAdmission(await persistIntegrationPermissionSession(peer!));
        await expect(readPreparedPermissionOwnContributionPage(peerAdmission, {...query, cursor: first!.nextCursor!}))
            .rejects.toMatchObject({code: 'VALIDATION_FAILED'});
        rotateFrontendSessionContext(request.session);
        await persistSession(request.session);
        await expect(readPreparedPermissionOwnContributionPage(admission, query)).rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED'});
    }));

    /** Organizer scope is one active Event row and each displayed source uses the actual coordinator's information rights. */
    it('inspects one current Event registration with constant limited coverage and independent source privacy', withIntegrationDatabaseFixture(async function oneParticipant() {
        const [owner, viewer, subject] = profiles;
        const event = await root('event', owner!);
        const other = await root('event', owner!);
        const eventRows = await AppDataSource.getRepository(EventRegistration).save([event, other].map(resource => ({
            event: {id: resource.resourceId}, profile: {id: subject!.id}, arrivalDate: '2027-06-01', departureDate: '2027-06-03',
        })));
        const sibling = await AppDataSource.getRepository(EventRegistration).save({event: {id: event.resourceId},
            profile: {id: subject!.id}, arrivalDate: '2027-06-02', departureDate: '2027-06-03'});
        await AppDataSource.getRepository(EventRegistrationDietary).save([eventRows[0]!, sibling].map((row, index) => ({
            registration: {id: row.id}, choice: 'ALLERGIES', additionalInfo: index ? 'Same Profile sibling note' : 'Exact selected registration note',
        })));
        const read = {capability: 'resource.read', responsibility: 'use', value: 'allow'} as const;
        const participants = {capability: 'participants.read', responsibility: 'use', value: 'allow'} as const;
        const coordination = {capability: 'assignments.others.manage', responsibility: 'use', value: 'allow'} as const;
        await grant(event, viewer!, [read, participants, coordination]);
        const visible = await root('packing', owner!, event.resourceId);
        const hidden = await root('packing', owner!, event.resourceId);
        await grant(visible, viewer!, [read, participants]);
        const items = await AppDataSource.getRepository(PackingItem).save([visible, hidden].map((resource, index) =>
            ({id: randomUUID(), entity: {id: resource.resourceId}, title: index ? 'Hidden contributor instructions' : 'Visible contributor instructions'})));
        const assignments = await AppDataSource.getRepository(PackingAssignment).save(items.map((item, index) => ({
            entity: {id: index ? hidden.resourceId : visible.resourceId}, item: {id: item.id}, profile: {id: subject!.id},
        })));
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(viewer!));
        const id = String(eventRows[0]!.id);
        const report = await readPreparedEventParticipantContributions(event.resourceId, id, admission);
        expect(report).toMatchObject({scope: 'event-participant', coverage: 'limited'});
        expect(JSON.stringify(report)).toContain('Visible contributor instructions');
        expect(JSON.stringify(report)).not.toContain('Hidden contributor instructions');
        expect(JSON.stringify(report)).not.toContain('arrivalDate');
        await grant(event, viewer!, [{...participants, value: 'inherit'},
            {capability: 'event.contacts.read', responsibility: 'use', value: 'allow'}]);
        expect(await readPreparedEventParticipantContributions(event.resourceId, id, admission)).toEqual(report);
        await grant(event, viewer!, [{capability: 'event.dietary.read', responsibility: 'use', value: 'allow'}]);

        // The selected registration ID reaches SQL before its dietary rows are hydrated.
        const hydrationParameters: (readonly unknown[])[] = [];
        const observer = observeQuery((statement, parameters) => {
            if (/FROM `event_registrations` `registration`.*JOIN `event_registration_dietary` `dietary`/iu.test(statement)) {
                hydrationParameters.push(parameters ?? []);
            }
            return false;
        });
        let dietaryReport;
        try {
            dietaryReport = await readPreparedEventParticipantContributions(event.resourceId, id, admission);
        } finally { observer.stop(); }
        expect(hydrationParameters).toEqual([expect.arrayContaining([eventRows[0]!.id])]);
        expect(hydrationParameters[0]).not.toContain(sibling.id);
        expect(JSON.stringify(dietaryReport)).toContain('Exact selected registration note');
        expect(JSON.stringify(dietaryReport)).not.toContain('Same Profile sibling note');
        await AppDataSource.getRepository(PackingAssignment).delete(assignments[1]!.id);
        expect(await readPreparedEventParticipantContributions(event.resourceId, id, admission)).toEqual(dietaryReport);
        await expect(readPreparedEventParticipantContributions(event.resourceId, String(eventRows[1]!.id), admission))
            .rejects.toMatchObject({code: 'NOT_FOUND'});
        await AppDataSource.getRepository(EventRegistration).delete(eventRows[0]!.id);
        await expect(readPreparedEventParticipantContributions(event.resourceId, id, admission))
            .rejects.toMatchObject({code: 'NOT_FOUND'});
    }));

    /** Retain all exact own instructions despite ordinary Deny, while preventing peer and independent-information leakage. */
    it('retains saved own records, empty offers and unoffered assigned roles independently of ordinary entry', withIntegrationDatabaseFixture(async () => {
        const [owner, viewer, peer] = profiles;
        const event = await root('event', owner!);
        const packing = await root('packing', owner!, event.resourceId);
        const drivers = await root('drivers', owner!, event.resourceId);
        const activity = await root('activity', owner!, event.resourceId);
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: packing.resourceId},
            profile: {id: peer!.id}, title: 'Packing instructions', description: 'Full saved packing description'});
        await AppDataSource.getRepository(PackingAssignment).save({entity: {id: packing.resourceId}, item: {id: item.id}, profile: {id: viewer!.id}});
        await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: packing.resourceId},
            profile: {id: viewer!.id}, title: 'Unassigned owned Packing item', requiredByAll: true});
        const emptyOffer = await AppDataSource.getRepository(DriversItem).save({id: randomUUID(), entity: {id: drivers.resourceId},
            profile: {id: viewer!.id}, title: 'Empty owned offer', description: 'Own offer logistics', maxAssignees: 3});
        const offer = await AppDataSource.getRepository(DriversItem).save({id: randomUUID(), entity: {id: drivers.resourceId},
            profile: {id: owner!.id}, title: 'Passenger instructions', description: 'Passenger logistics'});
        await AppDataSource.getRepository(DriversAssignment).save([viewer!, peer!].map(profile =>
            ({entity: {id: drivers.resourceId}, item: {id: offer.id}, profile: {id: profile.id}})));
        const slot = await AppDataSource.getRepository(ActivitySlot).save({id: randomUUID(), entity: {id: activity.resourceId},
            profile: {id: peer!.id}, title: 'Saved work', description: 'Full saved work instructions', day: '2027-06-02', startTime: '10:00:00', endTime: '11:00:00'});
        const assignment = await AppDataSource.getRepository(ActivityAssignment).save({entity: {id: activity.resourceId}, item: {id: slot.id}, profile: {id: viewer!.id}});
        const role = await AppDataSource.getRepository(ActivityRole).save({entity: {id: activity.resourceId}, title: 'Assigned responsibility', description: 'Full assigned role instructions'});
        await AppDataSource.getRepository(ActivityAssignmentRole).save({assignment: {id: assignment.id}, role: {id: role.id}});
        await AppDataSource.getRepository(ActivitySlot).save({id: randomUUID(), entity: {id: activity.resourceId}, profile: {id: viewer!.id}, title: 'Owned unassigned slot', day: '2027-06-02'});
        await AppDataSource.getRepository(ActivityPlanTextField).insert({id: randomUUID(), entity: {id: activity.resourceId}, title: 'Shared instructions', text: 'Independent shared text'});
        const registration = await AppDataSource.getRepository(EventRegistration).save({event: {id: event.resourceId}, profile: {id: viewer!.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await AppDataSource.getRepository(EventRegistrationDietary).save({registration: {id: registration.id}, choice: 'ALLERGIES', additionalInfo: 'Saved allergy instructions'});
        await AppDataSource.getRepository(Event).update(event.resourceId, {requireDietaryInfo: false, allowDietComment: false});
        for (const reference of [event, packing, drivers, activity]) await grant(reference, viewer!, [{capability: 'resource.read', responsibility: 'use', value: 'deny'}]);

        // Relationship-derived fields survive, but no ordinary Open, peer passenger or containing text is manufactured.
        const first = await readPermissionOwnContributionComponent(session(viewer!), event.resourceId);
        expect(first.scope).toBe('nonfinancial');
        expect(first.records).toHaveLength(5);
        expect(first.records.every(row => !row.mayOpen && !Object.hasOwn(row, 'description'))).toBe(true);
        expect(first.records.find(row => row.kind === 'drivers-offer')).toMatchObject({sourceId: emptyOffer.id, passengers: [], capacity: 3});
        expect(first.records.find(row => row.kind === 'drivers-passenger')).toMatchObject({driver: owner!.name, itemDescription: 'Passenger logistics'});
        expect(JSON.stringify(first)).not.toContain(peer!.name);
        expect(first.records.find(row => row.kind === 'activity-assignment')).toMatchObject({day: '2027-06-02', startTime: '10:00:00', endTime: '11:00:00',
            roles: [{title: 'Assigned responsibility', description: 'Full assigned role instructions'}]});
        expect(first.records.find(row => row.kind === 'event-registration')).toMatchObject({dietary: [{choice: 'ALLERGIES', additionalInfo: 'Saved allergy instructions'}]});
        expect(JSON.stringify(first)).not.toContain('Independent shared text');

        // Independent information grants add their full contents without requiring ordinary page entry.
        await grant(event, viewer!, [{capability: 'description.read', responsibility: 'use', value: 'allow'}]);
        await grant(activity, viewer!, [{capability: 'activity.sharedText.read', responsibility: 'use', value: 'allow'}]);
        const information = await readPermissionOwnContributionComponent(session(viewer!), event.resourceId);
        expect(information.records.find(row => row.kind === 'event-registration')).toMatchObject({mayOpen: false, description: 'Private containing description'});
        expect(information.records.find(row => row.kind === 'activity-assignment')).toMatchObject({mayOpen: false, sharedText: [{title: 'Shared instructions', text: 'Independent shared text'}]});
        expect(JSON.stringify(information)).not.toContain('migrationToken');
    }));

    /** A known Event only narrows actual relationships, and another Profile's controller cannot use the subject's retained basis. */
    it('narrows by actual Event without revealing its private fields or borrowing another Profile control', withIntegrationDatabaseFixture(async () => {
        const [owner, viewer, peer] = profiles;
        const event = await root('event', owner!);
        const otherEvent = await root('event', owner!);
        await AppDataSource.getRepository(Event).update(event.resourceId, {title: 'Private parent Event identity'});
        const packing = await root('packing', owner!, event.resourceId);
        const other = await root('packing', owner!, otherEvent.resourceId);
        for (const reference of [packing, other]) {
            const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: reference.resourceId}, title: 'Actual saved assignment'});
            await AppDataSource.getRepository(PackingAssignment).save({entity: {id: reference.resourceId}, item: {id: item.id}, profile: {id: viewer!.id}});
        }
        const result = await readPermissionOwnContributionComponent(session(viewer!), event.resourceId);
        expect(result.records).toHaveLength(1);
        expect(result.records[0]!.resource).toEqual(packing);
        expect(JSON.stringify(result)).not.toContain('Private parent Event identity');
        await expect(readPermissionOwnContributionComponent({profile: {id: viewer!.id}, auth: {user: peer!.user!}}, event.resourceId)).rejects.toMatchObject({status: 403});
        await expect(readPermissionOwnContributionComponent({}, event.resourceId)).rejects.toMatchObject({status: 401});
    }));

    /** Independent physical FKs can admit a wrong-root assignment; preserve that source row for whole-component refusal. */
    it('refuses mismatched own item containment before projecting filtered or unfiltered contributions', withIntegrationDatabaseFixture(async () => {
        const [owner, viewer] = profiles;
        const event = await root('event', owner!);
        const packing = await root('packing', owner!, event.resourceId);
        const foreign = await root('packing', owner!);
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: foreign.resourceId}, title: 'Foreign instructions'});
        const assignment = await AppDataSource.getRepository(PackingAssignment).save({entity: {id: packing.resourceId}, item: {id: item.id}, profile: {id: viewer!.id}});
        try {
            await expect(readPermissionOwnContributionComponent(session(viewer!))).rejects.toMatchObject({status: 503});
            await expect(readPermissionOwnContributionComponent(session(viewer!), event.resourceId)).rejects.toMatchObject({status: 503});
        } finally {
            await AppDataSource.getRepository(PackingAssignment).delete(assignment.id);
        }
        expect((await readPermissionOwnContributionComponent(session(viewer!), event.resourceId)).records).toEqual([]);
    }));

    /** Frozen beneficiary evidence survives closed-pool exclusion and later edits without exposing a payer's full balance. */
    it('retains closed beneficiary and own invoice evidence while separating pending inputs and signed own settlement', withIntegrationDatabaseFixture(async () => {
        const [owner, viewer, peer] = profiles;
        const event = await root('event', owner!);
        await grant(event, viewer!, [{capability: 'resource.read', responsibility: 'use', value: 'deny'}]);
        const registrations = await AppDataSource.getRepository(EventRegistration).save([owner!, viewer!, peer!].map(profile =>
            ({event: {id: event.resourceId}, profile: {id: profile.id}, arrivalDate: '2027-06-01', departureDate: '2027-06-03'})));
        const [payer, subject, other] = registrations;
        const pool = await AppDataSource.getRepository(EventInvoicePool).save({id: randomUUID(), event: {id: event.resourceId},
            name: 'Closed responsibility', status: 'CLOSED', assignAll: false, needsRecalculation: true, calculationSnapshot: {
                version: 1, settings: {distributionMethod: 'EQUAL', description: null, isDefault: false, assignAll: false,
                    subtractPersonalInvoices: true, sendCalculationEmails: false}, externalFingerprint: '', externalRegistrationIds: [],
                assignments: [{registrationId: subject!.id, factor: 2, isExempt: false}],
                surcharges: [{registrationId: subject!.id, amount: -3, note: 'Saved rebate', subtractFromPool: true}],
                takeovers: [{payerRegistrationId: payer!.id, beneficiaryRegistrationId: subject!.id}],
                settledRegistrationIds: [subject!.id],
            }});
        await AppDataSource.getRepository(EventPoolAssignment).save({pool: {id: pool.id}, registration: {id: subject!.id}, factor: 9, isExempt: true});
        await AppDataSource.getRepository(EventPoolTakeover).save({pool: {id: pool.id}, payerRegistration: {id: other!.id}, beneficiaryRegistration: {id: subject!.id}});
        await AppDataSource.getRepository(EventInvoiceSurcharge).save({pool: {id: pool.id}, registration: {id: subject!.id},
            amount: '999.00', note: 'PRIVATE pending adjustment', subtractFromPool: false});
        await AppDataSource.getRepository(EventInvoiceShare).save({pool: {id: pool.id}, registration: {id: payer!.id},
            baseShareAmount: 42, extraAmount: 0, invoiceCreditAmount: 0, paymentCreditAmount: 0, shareAmount: 42, isPaid: false});
        const invoice = await AppDataSource.getRepository(EventInvoice).save({pool: {id: pool.id}, registration: {id: subject!.id},
            recordedByProfile: {id: owner!.id}, recordedByName: 'Original recorder', amount: '12.34', correctedAmount: '11.34',
            description: 'Original own receipt', correctedDescription: 'Corrected own receipt', status: 'CLOSED',
            proofPath: '/PRIVATE-proof-storage/receipt.pdf', proofOriginalName: 'receipt.pdf'});
        const recorderOnly = await AppDataSource.getRepository(EventInvoice).save({pool: {id: pool.id}, recordedByProfile: {id: viewer!.id},
            amount: '66.00', description: 'PRIVATE recorder-only expense', status: 'NEW'});
        const organizerPool = await AppDataSource.getRepository(EventInvoicePool).save({id: randomUUID(), event: {id: event.resourceId},
            name: 'Organizer-only participation', status: 'ORGANIZER_ONLY', assignAll: false});
        await AppDataSource.getRepository(EventPoolAssignment).save({pool: {id: organizerPool.id}, registration: {id: subject!.id}, factor: 0, isExempt: true});

        const result = await readPermissionOwnContributions(session(viewer!), event.resourceId);
        expect(result.scope).toBe('own-current-sources');
        const beneficiary = result.records.find(row => row.kind === 'financial-participation' && row.pool.id === pool.id);
        expect(beneficiary).toMatchObject({mayOpen: false, pool: {needsRecalculation: true}, membership: {basis: 'saved', factor: 2, isExempt: false},
            adjustments: [{amount: '-3.00', note: 'Saved rebate', subtractFromPool: true}], coverageKnown: true,
            settledShareNotice: {label: expect.any(String), description: expect.any(String)},
            coveredBy: {registrationId: payer!.id, name: owner!.name}, payer: null});
        expect(result.records.find(row => row.kind === 'own-invoice')).toMatchObject({sourceId: invoice.id,
            registrationId: subject!.id, canRetract: false, canClose: false,
            invoice: {amount: '12.34', correctedAmount: '11.34', recordedByName: 'Original recorder',
                proof: {eventId: event.resourceId, poolId: pool.id, invoiceId: invoice.id}}});
        expect(result.records.find(row => row.kind === 'financial-participation' && row.pool.id === organizerPool.id))
            .toMatchObject({membership: {basis: 'current', factor: 0, isExempt: true}, payer: null});
        for (const hidden of ['PRIVATE', peer!.name, '42.00', 'participantEmail', 'proofPath', 'proofUrl']) {
            expect(JSON.stringify(result)).not.toContain(hidden);
        }

        // The prepared host reads both source families through the same stored Session and keeps its Event filter private.
        const request = await persistIntegrationPermissionSession(viewer!);
        const admission = captureApiSessionAdmission(request);
        const outside = await root('packing', owner!);
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: outside.resourceId}, title: 'Outside Event'});
        await AppDataSource.getRepository(PackingAssignment).insert({entity: {id: outside.resourceId}, item: {id: item.id}, profile: {id: viewer!.id}});
        const prepared = await readPreparedPermissionOwnContributions(admission, event.resourceId);
        expect(prepared.scope).toBe('own-current-sources');
        expect(prepared.records.find(row => row.content.kind === 'own-invoice')).toMatchObject({
            context: {title: 'event retained source', ownerName: owner!.name, mayOpen: false},
            content: {invoice: {amount: '12.34', correctedAmount: '11.34', hasProof: true}},
        });
        expect(prepared.records.every(row => !Object.hasOwn(row.context, 'resource'))).toBe(true);
        for (const hidden of ['Outside Event', 'sourceId', 'proofPath', 'proofUrl', '/PRIVATE-proof-storage', 'canRetract', 'canClose']) {
            expect(JSON.stringify(prepared)).not.toContain(hidden);
        }
        /** Ignore the randomized cursor bytes but preserve each observable page boundary and whether it has a successor. */
        async function contributionPages(): Promise<NormalizedPermissionContributionRecordContract[][]> {
            const pages: NormalizedPermissionContributionRecordContract[][] = [];
            let cursor: string | undefined;
            for (let index = 0; index < 5; index++) {
                const page = await readPreparedPermissionOwnContributionPage(admission, {eventId: event.resourceId, cursor});
                pages.push(page.records);
                cursor = page.nextCursor ?? undefined;
                if (!cursor) break;
            }
            expect(cursor).toBeUndefined();
            return pages;
        }
        const pages = await contributionPages();
        const paged = pages.flat();
        expect(paged).toHaveLength(prepared.records.length);
        expect(paged).toEqual(expect.arrayContaining(prepared.records));
        await AppDataSource.getRepository(EventInvoicePool).insert({id: randomUUID(), event: {id: event.resourceId},
            name: 'Private unrelated pool', status: 'ORGANIZER_ONLY', assignAll: false});
        expect(await contributionPages()).toEqual(pages);
        expect((await readPreparedPermissionOwnContributions(admission)).records).toEqual(expect.arrayContaining([
            expect.objectContaining({content: {kind: 'packing-assignment', item: {itemTitle: 'Outside Event', itemDescription: null}}}),
        ]));

        // Restoring resource Read enables Open independently of the retained source. Stored rotation rejects the prior request.
        await grant(event, viewer!, [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]);
        rotateFrontendSessionContext(request.session);
        await persistSession(request.session);
        await expect(readPreparedPermissionOwnContributions(admission, event.resourceId))
            .rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED', status: 409});

        // The old request generation likewise cannot open a proof from a previously delivered invoice reference.
        await expect(readPreparedPermissionOwnInvoiceProof({poolId: pool.id, invoiceId: String(invoice.id)}, admission))
            .rejects.toMatchObject({code: 'SESSION_CONTEXT_CHANGED', status: 409});
        const refreshed = await readPreparedPermissionOwnContributions(captureApiSessionAdmission(request), event.resourceId);
        expect(refreshed.records.every(row => row.context.mayOpen
            && row.context.resource?.resourceId === event.resourceId)).toBe(true);

        // A corrective saved row remains distinct from coverage and keeps signed refund/settlement meaning.
        const correction = await AppDataSource.getRepository(EventInvoiceShare).save({pool: {id: pool.id}, registration: {id: subject!.id},
            baseShareAmount: 0, extraAmount: -5, invoiceCreditAmount: 0, paymentCreditAmount: 0, shareAmount: -5, isPaid: true});
        const corrected = await readPermissionOwnContributions(session(viewer!), event.resourceId);
        expect(corrected.records.find(row => row.kind === 'financial-participation' && row.sourceId === String(correction.id)))
            .toMatchObject({payer: {share: {amount: '-5.00', status: 'settled', isPaid: true, notes: [],
                coveredNames: [], settledShareNotice: {label: expect.any(String), description: expect.any(String)}},
                components: expect.arrayContaining([{key: 'shareAmount', label: expect.any(String), amount: -5}])}});

        // Open and organizer-only coverage follows actual takeover rows. Closed applied coverage uses the saved snapshot.
        const currentTakeover = await AppDataSource.getRepository(EventPoolTakeover).save({pool: {id: organizerPool.id},
            payerRegistration: {id: other!.id}, beneficiaryRegistration: {id: subject!.id}});
        const rollback = new Error('Restore cancellation fixture');
        await expect(withLockedRegistration(event.resourceId, async function compareRegistrationCascade(manager) {
            const plan = await readEventRegistrationFinanceReview(manager, event.resourceId, {kind: 'remove', registrationIds: [subject!.id]});
            const removed = plan.registrations.find(row => row.registrationId === subject!.id)!;
            expect(removed.before).toEqual(expect.arrayContaining([expect.objectContaining({kind: 'own-invoice', sourceId: invoice.id})]));
            expect(removed.proposed).toEqual([]);
            expect(plan.pools.find(row => row.poolId === pool.id)).toMatchObject({removedInvoiceIds: [invoice.id], removedShareIds: [correction.id]});
            expect(plan.pools.find(row => row.poolId === organizerPool.id)).toMatchObject({removedTakeoverIds: [currentTakeover.id]});
            const peer = plan.registrations.find(row => row.registrationId === other!.id)!;
            expect(peer.before).toMatchObject([{kind: 'financial-participation', pool: {id: organizerPool.id}}]);
            expect(peer.proposed).toEqual([]);

            // Preview never removes invoice evidence. Compare the proposal with a real writer/readback on this disposable transaction.
            const invoices = manager.getRepository(EventInvoice);
            expect(await invoices.existsBy({id: invoice.id})).toBe(true);
            expect(await deleteRegistration(event.resourceId, subject!.id, manager)).toBe(true);
            const actual = await readEventRegistrationFinanceReview(manager, event.resourceId, {kind: 'remove', registrationIds: []});
            expect(actual.registrations.some(row => row.registrationId === subject!.id)).toBe(false);
            for (const row of actual.registrations) {
                const expected = plan.registrations.find(previous => previous.registrationId === row.registrationId)!.proposed;
                expect(row.before).toHaveLength(expected.length);
                expect(row.before).toEqual(expect.arrayContaining([...expected]));
            }
            const closed = await manager.getRepository(EventInvoicePool).findOneByOrFail({id: pool.id});
            expect(closed.calculationSnapshot).toEqual(pool.calculationSnapshot);
            expect(await invoices.existsBy({id: invoice.id})).toBe(false);
            expect(await invoices.existsBy({id: recorderOnly.id})).toBe(true);
            throw rollback;
        })).rejects.toBe(rollback);
        expect(await AppDataSource.getRepository(EventInvoice).existsBy({id: invoice.id})).toBe(true);
    }));

    /** Independent physical FKs must not turn a foreign Event's financial record into a retained own result. */
    it('refuses cross-Event pool registration containment before any complete own projection', withIntegrationDatabaseFixture(async () => {
        const [owner, viewer] = profiles;
        const event = await root('event', owner!);
        const foreign = await root('event', owner!);
        for (const reference of [event, foreign]) await AppDataSource.getRepository(EventRegistration).save({event: {id: reference.resourceId},
            profile: {id: viewer!.id}, arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const registration = await AppDataSource.getRepository(EventRegistration).findOneByOrFail({event: {id: foreign.resourceId}, profile: {id: viewer!.id}});
        const pool = await AppDataSource.getRepository(EventInvoicePool).save({id: randomUUID(), event: {id: event.resourceId}, name: 'Actual pool', assignAll: false});
        const share = await AppDataSource.getRepository(EventInvoiceShare).save({pool: {id: pool.id}, registration: {id: registration.id},
            baseShareAmount: 1, extraAmount: 0, invoiceCreditAmount: 0, paymentCreditAmount: 0, shareAmount: 1, isPaid: false});
        try {
            await expect(readPermissionOwnContributions(session(viewer!), event.resourceId)).rejects.toMatchObject({status: 503});
        } finally {
            await AppDataSource.getRepository(EventInvoiceShare).delete(share.id);
        }
        expect((await readPermissionOwnContributions(session(viewer!), event.resourceId)).records.map(row => row.kind)).toEqual(['event-registration']);
    }));
});
