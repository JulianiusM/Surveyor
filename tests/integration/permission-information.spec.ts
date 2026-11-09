import {contractValidator} from '../../src/backend/modules/api/contracts';
import {readPermissionEventView, readPermissionEventParticipantsView} from '../../src/backend/modules/event/reading';
import {randomUUID} from 'node:crypto';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import type {
    PermissionCell, PermissionHeaderTarget, PermissionResourceReference,
} from '../../src/types/PermissionTypes';

import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import type {components} from '../../src/types/api/v1';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {DriversItem} from '../../src/backend/modules/database/entities/drivers/DriversItem';
import {DriversAssignment} from '../../src/backend/modules/database/entities/drivers/DriversAssignment';
import {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {EventRegistrationDietary} from '../../src/backend/modules/database/entities/event/EventRegistrationDietary';
import {EventInvoicePool} from '../../src/backend/modules/database/entities/event/EventInvoicePool';
import {EventInvoice} from '../../src/backend/modules/database/entities/event/EventInvoice';
import {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import {ActivityAssignment} from '../../src/backend/modules/database/entities/activity/ActivityAssignment';
import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import {
    ActivityPlanStayRequirement,
} from '../../src/backend/modules/database/entities/activity/ActivityPlanStayRequirement';
import {
    ActivityPlanRequirementOverride,
} from '../../src/backend/modules/database/entities/activity/ActivityPlanRequirementOverride';
import {ActivityPlanTextField} from '../../src/backend/modules/database/entities/activity/ActivityPlanTextField';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/EntityAdminService';
import {getRootRepository} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/policies';
import {readPermissionListContent, readPermissionListView} from '../../src/backend/modules/lists/reading';
import {readPermissionDescription, readPermissionRootMetadata} from '../../src/backend/modules/permissions/metadata';
import {
    readPermissionActivityContent, readPermissionActivityExport, readPermissionActivityText, readPermissionActivityView,
} from '../../src/backend/modules/activity/reading';
import {
    readPermissionEventAttachmentCards, readPermissionEventThingsToDo, readPermissionEventContent, readPermissionEventInformation,
    readPermissionEventParticipantExport,
} from '../../src/backend/modules/event/reading';
import {
    projectPermissionInvoiceFinanceInformation, readPermissionOwnInvoice, readPermissionOwnInvoiceProof,
    readPermissionEventFinance,
} from '../../src/backend/modules/invoice/reading';
import {withPermissionActorRead} from '../../src/backend/modules/permissions/reading';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';

const reading: PermissionCell = {capability: 'resource.read', responsibility: 'use', value: 'allow'};
const descriptions: PermissionCell = {capability: 'description.read', responsibility: 'use', value: 'allow'};

function session(profile: Profile) {
    return {profile, auth: {user: profile.user!}};
}

/** Actual resource rows are separate from policy definitions and carry no fabricated default grants. */
async function resource(type: PermissionResourceReference['resourceType'], owner: Profile, eventId?: string) {
    const row = await getRootRepository(AppDataSource.manager, type).save({id: randomUUID(), owner: {id: owner.id},
        title: `${type} content`, description: 'Private root description', startDate: '2027-06-01', endDate: '2027-06-03',
        ...(eventId ? {event: {id: eventId}} : {})});
    return {resourceType: type, resourceId: row.id} satisfies PermissionResourceReference;
}

/** Fixture grants use the real shared canonical writer and its actual identity/root transaction. */
async function write(reference: PermissionResourceReference, target: PermissionHeaderTarget, cells: readonly PermissionCell[]) {
    await withLockedPermissionWrite(reference, target.kind === 'personal' ? [target.profileId] : [], manager =>
        writePermissionDecisions(manager, reference, target, cells));
}

describe('permission-scoped source information', () => {
    beforeAll(async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
    beforeEach(drainIntegrationDatabaseFixtures);
    afterEach(drainIntegrationDatabaseFixtures);
    afterAll(async () => { await drainIntegrationDatabaseFixtures(); await closeIntegrationDatabase(); });

    it('admits linked Packing contents only for qualified recipients and keeps hidden roster identities out of the payload', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const outsider = await persistIntegrationProfile();
        const hiddenA = await persistIntegrationProfile({name: 'Same hidden name'});
        const hiddenB = await persistIntegrationProfile({name: 'Same hidden name'});
        const event = await resource('event', owner);
        const root = await resource('packing', owner, event.resourceId);
        await write(event, {kind: 'audience', audience: 'profile'}, [reading]);
        await AppDataSource.getRepository(PermissionAcceptance).save({...root, capability: reading.capability, responsibility: reading.responsibility});
        await AppDataSource.getRepository(EventRegistration).save({event: {id: event.resourceId}, profile: {id: viewer.id},
            arrivalDate: '2027-06-01', departureDate: '2027-06-03'});

        // Item ownership supplies no Packing-wide participant shortcut. Duplicate assignments and equal names
        // remain distinct occupancy rows but only two distinct hidden Profiles in this exact item roster.
        const item = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: root.resourceId},
            profile: {id: viewer.id}, title: 'Visible item title', description: 'Visible item description', maxAssignees: 1});
        await AppDataSource.getRepository(PackingAssignment).save([viewer, hiddenA, hiddenB, hiddenB].map(profile =>
            ({entity: {id: root.resourceId}, item: {id: item.id}, profile: {id: profile.id}})));
        const everyone = await AppDataSource.getRepository(PackingItem).save({id: randomUUID(), entity: {id: root.resourceId},
            profile: {id: owner.id}, title: 'Everyone item', requiredByAll: true, maxAssignees: 5, pos: 1});
        await AppDataSource.getRepository(PackingAssignment).save({entity: {id: root.resourceId}, item: {id: everyone.id}, profile: {id: hiddenA.id}});

        await expect(readPermissionListContent('packing', root.resourceId, session(outsider))).rejects.toMatchObject({status: 403});
        const content = await readPermissionListContent('packing', root.resourceId, session(viewer));
        expect(Object.hasOwn(content, 'description')).toBe(false);
        expect(content.counters).toEqual({open: 0, empty: 0});
        const visible = content.items.find(row => row.id === item.id)!;
        expect(visible).toMatchObject({title: item.title, description: item.description, assignedCount: 4, selfAssigned: true,
            participants: {rows: [{profileId: viewer.id, name: viewer.name, role: 'assignee'}], hiddenCount: 2}});
        expect(Object.hasOwn(content.items.find(row => row.id === everyone.id)!, 'participants')).toBe(false);
        const payload = JSON.stringify(content);
        for (const secret of [hiddenA.id, hiddenB.id, hiddenA.name, hiddenA.user!.email, 'Private root description']) {
            expect(payload).not.toContain(secret);
        }

        // The actual generated page representation preserves those same omissions and has no invented command context.
        const ordinaryView = await readPermissionListView('packing', root.resourceId, session(viewer));
        expect(contractValidator('PackingListView')(ordinaryView)).toBe(true);
        expect(ordinaryView.items.find(row => row.id === item.id)).toMatchObject({assignedCount: 4,
            assignees: [{name: viewer.name}], hiddenParticipantCount: 2});
        expect(Object.hasOwn(ordinaryView.items.find(row => row.id === everyone.id)!, 'assignees')).toBe(false);
        for (const field of ['description', 'capabilities', 'orderToken', 'currentEventId', 'inheritedArchived']) {
            expect(Object.hasOwn(ordinaryView, field)).toBe(false);
        }
        expect(JSON.stringify(ordinaryView)).not.toContain('assignmentId');
        expect(JSON.stringify(ordinaryView)).not.toContain('editToken');

        // A named same-pair Event grant admits the unregistered helper without opening the hidden roster.
        await write(event, {kind: 'personal', profileId: outsider.id}, [reading]);
        expect((await readPermissionListContent('packing', root.resourceId, session(outsider))).items).toHaveLength(2);
    }));

    it('uses actual Drivers counterpart relationships without exposing peer passengers or a private parent', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const driver = await persistIntegrationProfile({name: 'Actual driver'});
        const passenger = await persistIntegrationProfile({name: 'Actual passenger'});
        const peer = await persistIntegrationProfile({name: 'Private peer'});
        const outsider = await persistIntegrationProfile();
        const event = await resource('event', owner);
        const root = await resource('drivers', owner, event.resourceId);
        await write(event, {kind: 'audience', audience: 'profile'}, [{...reading, value: 'deny'}]);
        for (const profile of [driver, passenger, outsider]) await write(root, {kind: 'personal', profileId: profile.id}, [reading]);
        const offer = await AppDataSource.getRepository(DriversItem).save({id: randomUUID(), entity: {id: root.resourceId}, profile: {id: driver.id},
            title: 'Stored offer title', description: 'Offer logistics', maxAssignees: 2});
        await AppDataSource.getRepository(DriversAssignment).save([passenger, peer, peer].map(profile =>
            ({entity: {id: root.resourceId}, item: {id: offer.id}, profile: {id: profile.id}})));
        const passengerView = await readPermissionListContent('drivers', root.resourceId, session(passenger));
        expect(passengerView.items[0]).toMatchObject({title: 'Stored offer title', assignedCount: 3, selfAssigned: true,
            participants: {rows: [{profileId: driver.id, name: driver.name, role: 'driver'},
                {profileId: passenger.id, name: passenger.name, role: 'passenger'}], hiddenCount: 1}});
        const payload = JSON.stringify(passengerView);
        expect(payload).not.toContain(peer.id);
        expect(payload).not.toContain(peer.name);
        expect(Object.hasOwn(passengerView, 'eventId')).toBe(false);
        expect(Object.hasOwn(passengerView.counters, 'participants')).toBe(false);
        const driverView = await readPermissionListContent('drivers', root.resourceId, session(driver));
        expect(driverView.items[0]!.participants).toMatchObject({hiddenCount: 0});
        expect(driverView.items[0]!.participants!.rows.map(row => row.profileId)).toEqual([driver.id, passenger.id, peer.id, peer.id]);
        const outsiderView = await readPermissionListContent('drivers', root.resourceId, session(outsider));
        expect(outsiderView.items[0]!.participants).toEqual({rows: [], hiddenCount: 3});
        expect(outsiderView.counters).toEqual({open: 0, empty: 0});

        const ordinaryView = await readPermissionListView('drivers', root.resourceId, session(outsider));
        expect(contractValidator('DriversListView')(ordinaryView)).toBe(true);
        expect(ordinaryView.items[0]).toMatchObject({assignedCount: 3, assignees: [], hiddenParticipantCount: 3});
        expect(Object.hasOwn(ordinaryView.items[0]!, 'driverName')).toBe(false);
        expect(Object.hasOwn(ordinaryView, 'currentEventId')).toBe(false);
        expect(Object.hasOwn(ordinaryView, 'inheritedArchived')).toBe(false);
        expect(Object.hasOwn(ordinaryView, 'capabilities')).toBe(false);
        expect(JSON.stringify(ordinaryView)).not.toContain(peer.name);
    }));

    it('omits denied root descriptions and distinguishes admitted empty values from missing information', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const root = await resource('packing', owner);
        const target = {kind: 'personal' as const, profileId: viewer.id};
        await write(root, target, [reading, {...descriptions, value: 'deny'},
            {capability: 'resource.description.edit', responsibility: 'use', value: 'allow'}]);
        expect(Object.hasOwn(await readPermissionListContent('packing', root.resourceId, session(viewer)), 'description')).toBe(false);
        const request = {resource: root, session: session(viewer)};
        expect(await readPermissionRootMetadata(request)).toEqual({resource: root, title: 'packing content'});
        await expect(readPermissionDescription(request)).rejects.toMatchObject({status: 403});
        await write(root, target, [descriptions]);
        expect(await readPermissionDescription(request)).toEqual({description: 'Private root description'});
        expect((await readPermissionListContent('packing', root.resourceId, session(viewer))).description).toBe('Private root description');
        await getRootRepository(AppDataSource.manager, 'packing').update(root.resourceId, {description: null});
        const empty = await readPermissionListContent('packing', root.resourceId, session(viewer));
        expect(Object.hasOwn(empty, 'description')).toBe(true);
        expect(empty.description).toBeNull();
        expect(await readPermissionDescription(request)).toEqual({description: null});
        await write(root, target, [{...reading, value: 'deny'}]);
        await expect(readPermissionDescription(request)).rejects.toMatchObject({status: 403});
    }));

    it('withholds all Activity shared-text metadata without its independent Read, including from text authors', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const outsider = await persistIntegrationProfile();
        const root = await resource('activity', owner);
        const field = await AppDataSource.getRepository(ActivityPlanTextField).save({id: randomUUID(), entity: {id: root.resourceId},
            title: 'Private field title', text: 'Full private field contents'});
        const target = {kind: 'personal' as const, profileId: viewer.id};
        await write(root, target, [reading,
            {capability: 'activity.sharedText.edit', responsibility: 'use', value: 'allow'},
            {capability: 'activity.sharedText.manage', responsibility: 'use', value: 'allow'}]);
        expect(await readPermissionActivityText(root.resourceId, session(viewer))).toEqual({});
        await write(root, target, [{capability: 'activity.sharedText.read', responsibility: 'use', value: 'allow'}]);
        expect(await readPermissionActivityText(root.resourceId, session(viewer)))
            .toEqual({textFields: [{id: field.id, title: field.title, text: field.text}]});
        await write(root, {kind: 'personal', profileId: outsider.id}, [{capability: 'activity.sharedText.read', responsibility: 'use', value: 'allow'}]);
        await expect(readPermissionActivityText(root.resourceId, session(outsider))).rejects.toMatchObject({status: 403});
    }));

    it('separates Event contextual identities and complete information families from directory and export grants', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const hidden = await persistIntegrationProfile({name: 'Private Event participant'});
        const event = await resource('event', owner);
        const target = {kind: 'personal' as const, profileId: viewer.id};
        await write(event, target, [reading]);
        const registrations = await AppDataSource.getRepository(EventRegistration).save([viewer, hidden].map(profile =>
            ({event: {id: event.resourceId}, profile: {id: profile.id}, arrivalDate: '2027-06-01', departureDate: '2027-06-02'})));
        await AppDataSource.getRepository(EventRegistrationDietary).save([
            {registration: {id: registrations[0]!.id}, choice: 'MEAT'},
            {registration: {id: registrations[1]!.id}, choice: 'MEAT'},
            {registration: {id: registrations[1]!.id}, choice: 'FISH'},
            {registration: {id: registrations[1]!.id}, choice: 'ALLERGIES', additionalInfo: 'nuts; nuts; sesame'},
            {registration: {id: registrations[1]!.id}, choice: 'COMMENT', additionalInfo: 'Saved private food note'},
        ]);
        const own = await readPermissionEventInformation(event.resourceId, session(viewer));
        expect(own.participants).toMatchObject({hiddenCount: 1, rows: [{profileId: viewer.id,
            attendance: {arrivalDate: '2027-06-01', departureDate: '2027-06-02'}, dietaryChoices: [{choice: 'MEAT', additionalInfo: null}]}]});
        expect(Object.hasOwn(own, 'dateTotals')).toBe(false);
        expect(Object.hasOwn(own, 'dietary')).toBe(false);
        expect(JSON.stringify(own)).not.toContain(hidden.name);

        // The actual roster wire owner keeps own attendance/dietary while denied contacts, summaries and other identities stay absent.
        const ownRoster = await readPermissionEventParticipantsView(event.resourceId, session(viewer));
        expect(contractValidator('EventParticipants')(ownRoster)).toBe(true);
        expect(ownRoster.participants).toEqual([{id: String(registrations[0]!.id), profileId: viewer.id, name: viewer.name,
            arrivalDate: '2027-06-01', departureDate: '2027-06-02', dietary: [{choice: 'MEAT', additionalInfo: null}]}]);
        expect(ownRoster.hiddenParticipantCount).toBe(1);
        for (const family of ['totals', 'dateTotals', 'allergies', 'comments']) expect(Object.hasOwn(ownRoster, family)).toBe(false);
        expect(Number.isFinite(Date.parse(ownRoster.generatedAt))).toBe(true);
        await AppDataSource.getRepository(Event).update(event.resourceId, {maxParticipants: 2, location: 'Actual Event location',
            bindingDeadline: '2027-05-01T12:00:00Z', timezone: 'Europe/Berlin', requireDietaryInfo: true});
        const page = await readPermissionEventContent(event.resourceId, session(viewer));
        expect(page).toMatchObject({resource: event, title: 'event content', startDate: '2027-06-01', endDate: '2027-06-03',
            location: 'Actual Event location', bindingDeadline: '2027-05-01T12:00:00.000Z', timezone: 'Europe/Berlin',
            maxParticipants: 2, isFull: true, requireDietaryInfo: true,
            registration: {registrationId: registrations[0]!.id, arrivalDate: '2027-06-01', departureDate: '2027-06-02',
                dietaryChoices: [{choice: 'MEAT', additionalInfo: null}]}});
        expect(Object.hasOwn(page, 'description')).toBe(false);
        expect(Object.hasOwn(page, 'registrationCount')).toBe(false);
        expect(Object.hasOwn(page, 'capabilities')).toBe(false);
        expect(JSON.stringify(page)).not.toContain(hidden.name);

        // The actual generated page DTO shares the source boundary and never fabricates command or finance evidence.
        const ordinaryView = await readPermissionEventView(event.resourceId, session(viewer));
        expect(contractValidator('EventView')(ordinaryView)).toBe(true);
        expect(ordinaryView).toMatchObject({id: event.resourceId, isFull: true,
            registration: {id: String(registrations[0]!.id), dietary: ['MEAT']}, hasInvoicePools: false,
            information: {participants: false, attachments: false}});
        for (const field of ['description', 'registrationCount', 'capabilities', 'resource']) {
            expect(Object.hasOwn(ordinaryView, field)).toBe(false);
        }
        expect(JSON.stringify(ordinaryView)).not.toContain(hidden.name);
        await write(event, {kind: 'audience', audience: 'everyone'}, [reading]);
        const anonymousPage = await readPermissionEventContent(event.resourceId, {});
        expect(anonymousPage).toMatchObject({isFull: true, registration: null});
        expect(Object.hasOwn(anonymousPage, 'registrationCount')).toBe(false);
        await write(event, target, [{capability: 'event.contacts.read', responsibility: 'use', value: 'allow'}]);
        const contacts = await readPermissionEventInformation(event.resourceId, session(viewer));
        const contact = contacts.participants.rows.find(row => row.profileId === hidden.id)!;
        expect(contact).toEqual({registrationId: registrations[1]!.id, profileId: hidden.id, name: hidden.name, email: hidden.user!.email});
        expect(Object.hasOwn(contacts, 'dateTotals')).toBe(false);

        // Contact information grants contextual names without granting another person's attendance or dietary values.
        const contactRoster = await readPermissionEventParticipantsView(event.resourceId, session(viewer));
        expect(contractValidator('EventParticipants')(contactRoster)).toBe(true);
        expect(contactRoster.participants.find(person => person.profileId === hidden.id)).toEqual({id: String(registrations[1]!.id),
            profileId: hidden.id, name: hidden.name, email: hidden.user!.email});
        expect((await readPermissionEventView(event.resourceId, session(viewer))).information)
            .toEqual({participants: true, attachments: false});
        await write(event, target, [{capability: 'event.attendance.read', responsibility: 'use', value: 'allow'},
            {capability: 'event.dietary.read', responsibility: 'use', value: 'allow'},
            {capability: 'event.contacts.read', responsibility: 'use', value: 'deny'}]);
        const information = await readPermissionEventInformation(event.resourceId, session(viewer));
        expect(information.dateTotals).toEqual({'2027-06-01': 2, '2027-06-02': 2, '2027-06-03': 0});
        expect(information.dietary).toEqual({totals: {JUST_MEAT: 1, MEAT_OR_FISH: 1, ALLERGIES: 1, COMMENT: 1},
            allergies: ['nuts', 'sesame'], comments: ['Saved private food note']});
        expect(information.participants.rows.every(row => !Object.hasOwn(row, 'email'))).toBe(true);

        // Specialized complete summaries flow through the shared real DTO assembler without a visible-roster recount.
        const informationRoster = await readPermissionEventParticipantsView(event.resourceId, session(viewer));
        expect(contractValidator('EventParticipants')(informationRoster)).toBe(true);
        expect(informationRoster.dateTotals).toEqual([{date: '2027-06-01', count: 2}, {date: '2027-06-02', count: 2}, {date: '2027-06-03', count: 0}]);
        expect(informationRoster.totals).toEqual([{key: 'JUST_MEAT', count: 1}, {key: 'MEAT_OR_FISH', count: 1},
            {key: 'ALLERGIES', count: 1}, {key: 'COMMENT', count: 1}]);
        expect(informationRoster.allergies).toEqual(['nuts', 'sesame']);
        expect(informationRoster.comments).toEqual(['Saved private food note']);
        expect(informationRoster.participants.every(person => !Object.hasOwn(person, 'email'))).toBe(true);
        await write(event, target, [{capability: 'resource.export', responsibility: 'use', value: 'allow'}]);
        await expect(readPermissionEventParticipantExport(event.resourceId, session(viewer))).rejects.toMatchObject({status: 403});
        await write(event, target, [{capability: 'participants.read', responsibility: 'use', value: 'allow'},
            {capability: 'event.attendance.read', responsibility: 'use', value: 'deny'},
            {capability: 'event.dietary.read', responsibility: 'use', value: 'deny'}]);
        const exported = await readPermissionEventParticipantExport(event.resourceId, session(viewer));
        expect(exported).toMatchObject({startDate: page.startDate, endDate: page.endDate, location: page.location,
            bindingDeadline: page.bindingDeadline, timezone: page.timezone, maxParticipants: 2});
        expect((await readPermissionEventContent(event.resourceId, session(viewer))).registrationCount).toBe(2);
        expect(Object.hasOwn(exported, 'description')).toBe(false);
        expect(Object.hasOwn(exported, 'dateTotals')).toBe(false);
        expect(Object.hasOwn(exported, 'dietary')).toBe(false);
        const exportedOther = exported.participants.rows.find(row => row.profileId === hidden.id)!;
        expect(exportedOther).toEqual({registrationId: registrations[1]!.id, profileId: hidden.id, name: hidden.name});
    }));

    it('enriches only visible Activity commitments with actual Event attendance without requiring Event page Read', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const peer = await persistIntegrationProfile({name: 'Hidden Activity peer'});
        const eventOnly = await persistIntegrationProfile({name: 'Event-only person'});
        const event = await resource('event', owner);
        const plan = await resource('activity', owner, event.resourceId);
        await AppDataSource.getRepository(ActivityPlan).update(plan.resourceId, {assignmentMode: 'REQUIRED'});
        await AppDataSource.getRepository(ActivityPlanStayRequirement).save({entity: {id: plan.resourceId}, stayDays: 2, requiredShifts: 6});
        await AppDataSource.getRepository(ActivityPlanRequirementOverride).save({entity: {id: plan.resourceId},
            profile: {id: viewer.id}, requiredShifts: 9});
        const target = {kind: 'personal' as const, profileId: viewer.id};
        await write(event, target, [{...reading, value: 'deny'},
            {capability: 'event.attendance.read', responsibility: 'use', value: 'allow'}]);
        await write(plan, target, [reading, {capability: 'resource.export', responsibility: 'use', value: 'allow'}]);
        await AppDataSource.getRepository(EventRegistration).save([viewer, peer, eventOnly].map(profile =>
            ({event: {id: event.resourceId}, profile: {id: profile.id}, arrivalDate: '2027-06-02', departureDate: '2027-06-03'})));
        const slots = await AppDataSource.getRepository(ActivitySlot).save([
            {id: randomUUID(), entity: {id: plan.resourceId}, profile: {id: owner.id}, title: 'Other slot', day: '2027-06-02', pos: 0},
            {id: randomUUID(), entity: {id: plan.resourceId}, profile: {id: viewer.id}, title: 'Owned slot', day: '2027-06-02', pos: 1},
        ]);
        await AppDataSource.getRepository(ActivityAssignment).save([
            ...[viewer, peer, peer].map(profile => ({entity: {id: plan.resourceId}, item: {id: slots[0]!.id}, profile: {id: profile.id}})),
            {entity: {id: plan.resourceId}, item: {id: slots[1]!.id}, profile: {id: peer.id}},
        ]);
        await expect(readPermissionEventInformation(event.resourceId, session(viewer))).rejects.toMatchObject({status: 403});
        const content = await readPermissionActivityContent(plan.resourceId, session(viewer));
        expect(content.slots[0]).toMatchObject({assignedCount: 3, participants: {hiddenCount: 1, rows: [
            {profileId: viewer.id, attendance: {arrivalDate: '2027-06-02', departureDate: '2027-06-03'}}]}});
        expect(content.slots[1]!.participants).toMatchObject({hiddenCount: 0, rows: [{profileId: peer.id}]});
        expect(content.participants).toMatchObject({hiddenCount: 1, rows: [{profileId: viewer.id,
            workload: {assignedShifts: 1, requiredShifts: 9, remainingShifts: 8, source: 'override', assignmentMode: 'REQUIRED'}, attendanceDays: 2}]});
        expect(content.requirementProgress).toEqual({assignedShifts: 1, requiredShifts: 9, remainingShifts: 8,
            source: 'override', assignmentMode: 'REQUIRED'});
        expect(Object.hasOwn(content.slots[1]!.participants.rows[0]!, 'workload')).toBe(false);
        expect(JSON.stringify(content)).not.toContain(eventOnly.id);
        expect(JSON.stringify(content)).not.toContain(eventOnly.name);
        expect(JSON.stringify(content)).not.toContain(event.resourceId);
        await write(event, target, [{capability: 'event.attendance.read', responsibility: 'use', value: 'deny'}]);
        const exported = await readPermissionActivityExport(plan.resourceId, session(viewer));
        expect(exported.slots[0]!.participants.rows.every(row => !Object.hasOwn(row, 'attendance'))).toBe(true);
        expect(Object.hasOwn(exported, 'textFields')).toBe(false);
        expect(Object.hasOwn(exported, 'description')).toBe(false);
        expect(exported.slots[0]!.assignedCount).toBe(3);
        expect(exported.participants.rows.every(row => !Object.hasOwn(row, 'attendanceDays') && !Object.hasOwn(row, 'attendance'))).toBe(true);
        expect(exported.participants.rows[0]!.workload).toEqual(content.participants.rows[0]!.workload);

        // Actual wire assembly retains canonical occupancy/workload while excluding denied source information and all controls.
        const ordinaryView = await readPermissionActivityView(plan.resourceId, session(viewer));
        expect(contractValidator('ActivityView')(ordinaryView)).toBe(true);
        expect(ordinaryView.slots[0]).toMatchObject({assignedCount: 3, assignees: [{name: viewer.name}], hiddenParticipantCount: 1});
        expect(ordinaryView.participants?.[0]).toMatchObject({assignedShifts: 1, requiredShifts: 9, remainingShifts: 8});
        for (const field of ['description', 'capabilities', 'orderToken', 'canSelfAssign', 'currentEventId', 'inheritedArchived', 'textFields', 'allRoles']) {
            expect(Object.hasOwn(ordinaryView, field)).toBe(false);
        }
        expect(ordinaryView.participants?.every(person => !Object.hasOwn(person, 'attendance') && !Object.hasOwn(person, 'attendanceDays'))).toBe(true);
        expect(JSON.stringify(ordinaryView)).not.toContain('assignmentId');
        expect(JSON.stringify(ordinaryView)).not.toContain('editToken');
        expect(JSON.stringify(ordinaryView)).not.toContain(eventOnly.name);
        await write(plan, target, [{capability: 'participants.read', responsibility: 'use', value: 'allow'}]);
        const readableRoster = await readPermissionActivityContent(plan.resourceId, session(viewer));
        expect(readableRoster.participants).toMatchObject({hiddenCount: 0});
        expect(readableRoster.participants.rows.find(row => row.profileId === peer.id)!.workload)
            .toEqual({assignedShifts: 3, requiredShifts: 6, remainingShifts: 3, source: 'general', assignmentMode: 'REQUIRED'});
        expect(JSON.stringify(readableRoster)).not.toContain('roleRequirements');
        expect(JSON.stringify(readableRoster)).not.toContain('overrides');
        expect(JSON.stringify(readableRoster)).not.toContain(eventOnly.id);
        await write(event, target, [{capability: 'participants.read', responsibility: 'use', value: 'allow'}]);
        const qualifiedEventRoster = await readPermissionActivityContent(plan.resourceId, session(viewer));
        const qualifiedCandidate = qualifiedEventRoster.participants.rows.find(row => row.profileId === eventOnly.id)!;
        expect(qualifiedCandidate.workload).toEqual({assignedShifts: 0, requiredShifts: 6, remainingShifts: 6,
            source: 'general', assignmentMode: 'REQUIRED'});
        expect(Object.hasOwn(qualifiedCandidate, 'attendance')).toBe(false);
        expect(Object.hasOwn(qualifiedCandidate, 'attendanceDays')).toBe(false);
    }));

    it('authorizes actual Event attachment collections under all three gates before producing cards', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const event = await resource('event', owner);
        const readable = await resource('packing', owner, event.resourceId);
        const hidden = await resource('drivers', owner, event.resourceId);
        const foreignEvent = await resource('event', owner);
        const foreign = await resource('activity', owner, foreignEvent.resourceId);
        const target = {kind: 'personal' as const, profileId: viewer.id};
        await write(event, target, [reading, {capability: 'event.attachments.read', responsibility: 'use', value: 'allow'}]);
        await write(readable, target, [reading]);
        await write(foreign, target, [reading]);

        // This is an unregistered viewer with independent named grants, independent of Event registration.
        const cards = await readPermissionEventAttachmentCards(event.resourceId, session(viewer));
        expect(cards).toEqual([{resource: readable, title: 'packing content'}]);
        expect(JSON.stringify(cards)).not.toContain(hidden.resourceId);
        expect(JSON.stringify(cards)).not.toContain(foreign.resourceId);
        const ordinaryThings = await readPermissionEventThingsToDo(event.resourceId, session(viewer));
        expect(contractValidator('EventThingsToDo')(ordinaryThings)).toBe(true);
        expect(ordinaryThings.items.map(card => card.id)).toEqual([readable.resourceId]);
        expect(Object.hasOwn(ordinaryThings.items[0]!, 'capabilities')).toBe(false);
        expect(Object.hasOwn(ordinaryThings.items[0]!, 'inheritedArchived')).toBe(false);
        expect(JSON.stringify(ordinaryThings)).not.toContain(hidden.resourceId);
        await write(readable, target, [descriptions]);
        expect((await readPermissionEventAttachmentCards(event.resourceId, session(viewer)))[0]!.description).toBe('Private root description');
        await write(event, target, [{capability: 'event.attachments.read', responsibility: 'use', value: 'deny'}]);
        await expect(readPermissionEventAttachmentCards(event.resourceId, session(viewer))).rejects.toMatchObject({status: 403});
        await write(event, target, [{...reading, value: 'deny'}, {capability: 'event.attachments.read', responsibility: 'use', value: 'allow'}]);
        await expect(readPermissionEventAttachmentCards(event.resourceId, session(viewer))).rejects.toMatchObject({status: 403});
    }));

    it('retains actual own invoices and guarded proofs while independently omitting Event contacts', withIntegrationDatabaseFixture(async () => {
        const owner = await persistIntegrationProfile();
        const viewer = await persistIntegrationProfile();
        const outsider = await persistIntegrationProfile();
        const event = await resource('event', owner);
        const foreignEvent = await resource('event', owner);

        // Retained binary text schemas keep this spelling; native UUID storage canonicalizes it. The caller
        // still submits the equivalent lowercase UUID, so every downstream prepared read needs actual keys.
        const storedEventId = event.resourceId.toUpperCase();
        await getRootRepository(AppDataSource.manager, 'event').update(event.resourceId, {id: storedEventId});
        const registration = await AppDataSource.getRepository(EventRegistration).save({event: {id: storedEventId},
            profile: {id: viewer.id}, arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const pool = await AppDataSource.getRepository(EventInvoicePool).save({id: randomUUID().toUpperCase(),
            event: {id: storedEventId}, name: 'Own invoice pool'});
        const invoice = await AppDataSource.getRepository(EventInvoice).save({pool: {id: pool.id}, registration: {id: registration.id},
            recordedByProfile: {id: outsider.id}, amount: '12.34', description: 'Saved own amount', status: 'NEW'});
        const target = {kind: 'personal' as const, profileId: viewer.id};
        await write(event, target, [{...reading, value: 'deny'}]);

        /** Exercise the internal information adapter's admitted-finance input, not a new organizer entry route.
         * Actual source identities and saved amounts are loaded on its one held manager; the adapter must
         * retain financial data while removing every contact family before transport or client search. */
        async function financeProjection(targetEventId = event.resourceId) {
            return withPermissionActorRead(session(viewer), async (manager, recipient) => {
                const savedPool = await manager.getRepository(EventInvoicePool).findOneByOrFail({id: pool.id});
                const savedInvoice = await manager.getRepository(EventInvoice).findOneByOrFail({id: invoice.id});
                const savedRegistration = await manager.getRepository(EventRegistration).findOneOrFail({where: {id: registration.id},
                    relations: {profile: {user: true, guest: true}}});
                const person = {id: String(savedRegistration.id), name: savedRegistration.profile.name,
                    email: savedRegistration.profile.user?.email || savedRegistration.profile.guest?.email || null};
                const view: components['schemas']['FinanceView'] = {audience: 'organizer', registrationId: person.id,
                    participants: [person], shares: [], pools: [{id: savedPool.id, name: savedPool.name,
                        description: savedPool.description ?? null, status: savedPool.status,
                        isDefault: Boolean(savedPool.isDefault), needsRecalculation: Boolean(savedPool.needsRecalculation),
                        hasPendingTakeovers: false, coverageKnown: false, coverageGroups: [], pendingCoverageGroups: [],
                        assignedCount: 1, assignAll: Boolean(savedPool.assignAll), revision: savedPool.calculationRevision,
                        canSubmit: savedPool.status === 'OPEN' && Boolean(savedPool.assignAll),
                        summary: null, calculation: null, exampleCalculation: null, coverageChoices: [person]}],
                    invoices: [{id: String(savedInvoice.id), poolId: savedPool.id, poolName: savedPool.name,
                        revision: savedPool.calculationRevision, status: savedInvoice.status, amount: savedInvoice.amount,
                        description: savedInvoice.description ?? null, correctedAmount: savedInvoice.correctedAmount ?? null,
                        correctedDescription: savedInvoice.correctedDescription ?? null, rejectionReason: savedInvoice.rejectionReason ?? null,
                        createdAt: savedInvoice.track.createdAt.toISOString(), organizerRecorded: Boolean(savedInvoice.recordedByProfileId),
                        recordedByName: savedInvoice.recordedByName ?? null, participantName: person.name, participantEmail: person.email,
                        proofOriginalName: savedInvoice.proofOriginalName ?? null, proofUrl: null,
                        canRetract: savedInvoice.status === 'NEW', canClose: savedInvoice.status === 'APPROVED'}]};
                return projectPermissionInvoiceFinanceInformation(manager, targetEventId, recipient, view);
            });
        }
        const content = await readPermissionOwnInvoice(event.resourceId, pool.id.toLowerCase(), invoice.id, session(viewer));
        expect(content).toMatchObject({amount: '12.34', participant: {registrationId: registration.id, name: viewer.name}});
        expect(Object.hasOwn(content.participant, 'email')).toBe(false);
        expect(JSON.stringify(content)).not.toContain('proofPath');
        const privateContacts = await financeProjection();
        expect(Object.hasOwn(privateContacts.participants![0]!, 'email')).toBe(false);
        expect(Object.hasOwn(privateContacts.invoices[0]!, 'participantEmail')).toBe(false);
        expect(Object.hasOwn(privateContacts.pools[0]!.coverageChoices![0]!, 'email')).toBe(false);
        expect(privateContacts.invoices[0]!.amount).toBe('12.34');
        expect(JSON.stringify(privateContacts)).not.toContain(viewer.user!.email);

        // The real finance assembly uses the same audience, accounting and roster
        // owners as the live controller, without requiring ordinary Event entry.
        const finance = await readPermissionEventFinance(event.resourceId, session(viewer));
        expect(contractValidator('FinanceView')(finance)).toBe(true);
        expect(finance.invoices).toHaveLength(1);
        expect(finance.invoices[0]).toMatchObject({id: String(invoice.id), amount: '12.34', canRetract: true});
        expect(Object.hasOwn(finance.invoices[0]!, 'participantEmail')).toBe(false);
        expect(Object.hasOwn(finance.pools[0]!.coverageChoices![0]!, 'email')).toBe(false);
        expect(JSON.stringify(finance)).not.toContain(viewer.user!.email);
        await expect(readPermissionEventFinance(event.resourceId, session(outsider))).rejects.toMatchObject({code: 'FORBIDDEN'});

        await write(event, target, [{capability: 'event.contacts.read', responsibility: 'use', value: 'allow'}]);
        expect((await readPermissionOwnInvoice(event.resourceId, pool.id.toLowerCase(), invoice.id, session(viewer))).participant.email).toBe(viewer.user!.email);
        const contacts = await financeProjection();
        expect(contacts.participants![0]!.email).toBe(viewer.user!.email);
        expect(contacts.invoices[0]!.participantEmail).toBe(viewer.user!.email);
        expect(contacts.pools[0]!.coverageChoices![0]!.email).toBe(viewer.user!.email);
        expect((await readPermissionEventFinance(event.resourceId, session(viewer))).pools[0]!.coverageChoices![0]!.email).toBe(viewer.user!.email);
        await expect(financeProjection(foreignEvent.resourceId)).rejects.toMatchObject({status: 503});

        // Recorder identity alone supplies no personal financial right or proof ownership.
        await expect(readPermissionOwnInvoice(event.resourceId, pool.id, invoice.id, session(outsider))).rejects.toMatchObject({status: 403});
        await expect(readPermissionOwnInvoiceProof(event.resourceId, pool.id, invoice.id, session(outsider))).rejects.toMatchObject({status: 403});
        await expect(readPermissionOwnInvoiceProof(event.resourceId, pool.id, invoice.id, session(viewer))).rejects.toMatchObject({status: 404});
        await expect(readPermissionOwnInvoice(foreignEvent.resourceId, pool.id, invoice.id, session(viewer))).rejects.toMatchObject({status: 404});
    }));
});
