/**
 * Exercises Finance management serialization using actual Event/pool locks and normalized Event permissions.
 * SQL logger milestones coordinate real competing transactions without replacing repositories or inferring lock
 * acquisition from a started request. Cases cover both revocation orders, supplied-manager grant writers and the
 * distinct public-management/participant-owned paths; only external SMTP is replaced where delivery is irrelevant.
 */

import type {TestVoidCallback, TestValueFactory} from '../../src/types/tests/TestTypes';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import type {Request} from 'express';
import type {PermissionCapabilityId, PermissionStoredDecision} from '../../src/types/server/PermissionTypes';
import {afterAll, beforeAll, describe, expect, it, vi, afterEach} from 'vitest';
afterEach(drainIntegrationDatabaseFixtures);
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {captureApiActor, captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {PermissionAudiencePolicy} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import * as adminService from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import * as eventService from '../../src/backend/modules/database/services/event/EventService';
import * as invoiceService from '../../src/backend/modules/database/services/event/EventInvoiceService';
import * as invoiceOperations from '../../src/backend/modules/invoice/operations/invoiceOperations';
import {withInvoiceManagementEvent} from '../../src/backend/modules/invoice/operations/state';
import * as eventPoolController from '../../src/backend/controller/event/finance';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';

import mailer from '../../src/backend/modules/email';
import {
    createIntegrationEvent, persistIntegrationPermissionSession, persistIntegrationProfile, registerEventAttendance,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, initializeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';

let sharedOwner: Profile;
let sharedAdministrator: Profile;

/** Track guarded schema preparation and two real account/Profile actors before independent grant/pool stories. */
beforeAll(async () => {
    await drainIntegrationDatabaseFixtures();
    await withIntegrationDatabaseFixture(async function prepareOwnedFixture() {
        await initializeIntegrationDatabase();
        sharedOwner = await persistIntegrationProfile({name: 'Finance owner'});
        sharedAdministrator = await persistIntegrationProfile({name: 'Finance administrator'});

    })();
});

/** Drain owned database work before closing the shared datasource; observation cleanup remains with its case. */
afterAll(async () => { await drainIntegrationDatabaseFixtures(); await closeIntegrationDatabase(); });

/** Capture normalized Finance admission from a stored actor or an uninitialized public request. */
async function actor(profile?: Profile) {
    const request = profile ? await persistIntegrationPermissionSession(profile) : {session: {}, headers: {}} as Request;
    const admission = captureApiSessionAdmission(request);
    return {actor: await captureApiActor(request), admission};
}

/** Bind a permission edit to the actual Event lock using the shared policy writer. */
function setEventGrant(eventId: string, profile: Profile | null, capability: PermissionCapabilityId, value: PermissionStoredDecision['value']) {
    const resource = {resourceType: 'event', resourceId: eventId} as const;
    const target = profile ? {kind: 'personal', profileId: profile.id} as const : {kind: 'audience', audience: 'everyone'} as const;
    return adminService.withLockedPermissionWrite(resource, profile ? [profile.id] : [], manager =>
        writePermissionDecisions(manager, resource, target, [{capability, responsibility: 'use', value}]));
}

/** Real grants, Event rows and pool rows establish the same production ownership
 * as an admitted management command; only external SMTP is replaced in its test. */
async function grantFixture() {
    const owner = sharedOwner;
    const administrator = sharedAdministrator;
    const eventId = await createIntegrationEvent(owner.id, 'Finance grant serialization');
    const event = (await eventService.getEventById(eventId))!;
    await setEventGrant(eventId, null, 'resource.read', 'allow');
    await setEventGrant(eventId, null, 'event.configure', 'allow');
    return {eventId, event, owner, administrator};
}

/** Add a real pool to the admitted Event/grant fixture, leaving every competing operation on production writers. */
async function fixture() {
    const base = await grantFixture();
    const poolId = await eventPoolController.createInvoicePool(base.event, {name: 'Original pool', distribution: 'EQUAL', assignAll: true});
    return {...base, poolId};
}

/** Observe actual SQL without replacing a query, result, repository or service.
 * Named lock attempts let tests coordinate opposing real transactions without
 * sleeps or claims based on a request merely having started. */
function observeLocks(eventId: string, poolId?: string) {
    let eventAttempts = 0;
    let poolAttempt = false;
    const listeners = new Set<TestVoidCallback>();
    const original = AppDataSource.logger.logQuery.bind(AppDataSource.logger);

    /** Count matching SQL dispatches and wake predicates before forwarding original logging; an attempt is not an acquired lock. */
    const observer = vi.spyOn(AppDataSource.logger, 'logQuery').mockImplementation((query, parameters, runner) => {
        if (query.includes('FOR UPDATE')) {
            if (query.includes('FROM `events`') && parameters?.includes(eventId)) eventAttempts++;
            if (poolId !== undefined && query.includes('FROM `event_invoice_pools`') && parameters?.includes(poolId)) poolAttempt = true;
            for (const listener of listeners) listener();
        }
        original(query, parameters, runner);
    });

    /** Stop waiting on a missed milestone with a specific bounded diagnostic. */
    async function waitFor(ready: TestValueFactory<boolean>, description: string): Promise<void> {
        if (ready()) return;
        const reached = Promise.withResolvers<void>();
        const timeout = setTimeout(() => reached.reject(new Error(`Missing Finance lock milestone: ${description}`)), 3000);

        /** Resolve this waiter only when its actual observed attempt predicate is satisfied. */
        function changed(): void { if (ready()) reached.resolve(); }
        listeners.add(changed);
        try { await reached.promise; }
        finally { clearTimeout(timeout); listeners.delete(changed); }
    }
    return {event: (count: number) => waitFor(() => eventAttempts >= count, `Event attempt ${count}`),
        pool: () => waitFor(() => poolAttempt, 'pool attempt'), stop: () => observer.mockRestore()};
}

/** Register both Event-fence orderings and actual policy writer variants before checking participant and public authority. */
describe('Finance management authorization under the Event fence', () => {

    /** Hold the Event before a Finance write reaches its current-authority fence, revoke there and commit first.
     * The waiting operation must reject on its locked recheck and leave its requested pool edit unapplied. */
    it('rejects a previously admitted write when revocation commits before its Event lock', withIntegrationDatabaseFixture(async () => {
        const {eventId, poolId, administrator} = await fixture();
        const administratorActor = await actor(administrator);
        const resource = {resourceType: 'event', resourceId: eventId} as const;
        const entered = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();
        const revocation = adminService.withLockedPermissionWrite(resource, [], async manager => {
            entered.resolve();
            await release.promise;
            await writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'everyone'},
                [{capability: 'event.configure', responsibility: 'use', value: 'deny'}]);
        });
        await Promise.race([entered.promise, revocation]);
        const observed = observeLocks(eventId, poolId);
        const pending = eventPoolController.updateEventFinanceSettings(eventId, poolId,
            {distribution: 'EQUAL', description: 'Must not persist'}, administratorActor);
        const outcome = pending.then(value => ({value}), error => ({error}));
        try {
            await observed.event(1);

            // The pending command has passed initial admission and is now waiting
            // for this real Event fence. Revoke on its owning transaction first.
            release.resolve();
            await revocation;
            expect(await outcome).toMatchObject({error: {code: 'FORBIDDEN', status: 403}});
            expect((await invoiceService.getPoolWithInvoices(poolId))!.description).not.toBe('Must not persist');
        } finally {
            release.resolve();
            await outcome;
            await Promise.allSettled([revocation]);
            observed.stop();
        }
    }));

    /** Block Finance at its pool after it owns the Event, then attempt standalone or supplied-manager revocation.
     * The admitted edit must finish before revocation of either required Event grant. */
    it.each(['resource.read', 'event.configure'] as const)('holds an authorized write before a later %s revocation', withIntegrationDatabaseFixture(async capability => {
        const {eventId, poolId, administrator} = await fixture();
        const administratorActor = await actor(administrator);
        const blocker = AppDataSource.createQueryRunner();
        await blocker.connect();
        await blocker.startTransaction('READ COMMITTED');
        await blocker.manager.query('SELECT id FROM event_invoice_pools WHERE id = ? FOR UPDATE', [poolId]);
        const observed = observeLocks(eventId, poolId);
        const pending = eventPoolController.updateEventFinanceSettings(eventId, poolId,
            {distribution: 'EQUAL', description: 'Authorized result'}, administratorActor);
        const write = pending.then(value => ({value}), error => ({error}));
        let revocation: Promise<void> | undefined;
        try {
            await observed.pool();

            // Finance owns the Event and waits for the pool. The competing policy write must wait for that Event.
            revocation = setEventGrant(eventId, null, capability, 'deny');
            await observed.event(2);
            await expect(eventPoolController.admitEventFinanceOrganizer(eventId, administratorActor)).resolves.toMatchObject({id: eventId});
            await blocker.commitTransaction();
            expect(await write).not.toHaveProperty('error');
            await revocation;
            expect((await invoiceService.getPoolWithInvoices(poolId))!.description).toBe('Authorized result');
            await expect(eventPoolController.admitEventFinanceOrganizer(eventId, administratorActor)).rejects.toMatchObject({status: 403});
        } finally {
            if (blocker.isTransactionActive) await blocker.rollbackTransaction();
            await write;
            await revocation;
            observed.stop();
            await blocker.release();
        }
    }));

    /** Hold a qualified Event operation while each current policy write waits for its Event lock. */
    it.each(['add', 'remove', 'update', 'defaults'] as const)('coordinates the %s policy write with the Finance Event lock', withIntegrationDatabaseFixture(async action => {
        const {eventId, administrator} = await grantFixture();
        const additional = await persistIntegrationProfile({name: 'Additional Finance administrator'});
        const resource = {resourceType: 'event', resourceId: eventId} as const;
        const target = {kind: 'personal', profileId: additional.id} as const;
        if (action === 'remove' || action === 'update') await setEventGrant(eventId, additional, 'event.configure', 'allow');
        const personal = AppDataSource.getRepository(PermissionPersonalPolicy);
        const audience = AppDataSource.getRepository(PermissionAudiencePolicy);
        const readPersonal = () => personal.findOneBy({...resource, profile: {id: additional.id}});
        const readAudience = () => audience.findOneBy({...resource, audience: 'everyone'});
        const beforePersonal = await readPersonal();
        const beforeAudience = await readAudience();
        const entered = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();

        /** Retain the real Event transaction after its current-grant check until the competing writer's attempt is observed. */
        const held = withInvoiceManagementEvent({eventId, ...await actor(administrator)}, async function holdAuthorizedOperation() {
            entered.resolve();
            await release.promise;
        });
        let observed: ReturnType<typeof observeLocks> | undefined;
        let written: Promise<unknown> | undefined;
        try {
            await Promise.race([entered.promise, held]);
            observed = observeLocks(eventId);

            /** Invoke the selected production grant writer through its own source-lock entry. */
            switch (action) {
                case 'add': written = setEventGrant(eventId, additional, 'event.configure', 'allow'); break;
                case 'remove': written = adminService.withLockedPermissionWrite(resource, [additional.id], manager =>
                    adminService.removePermissionPolicy(manager, resource, target)); break;
                case 'update': written = setEventGrant(eventId, additional, 'event.configure', 'deny'); break;
                case 'defaults': written = setEventGrant(eventId, null, 'event.configure', 'deny'); break;
            }
            await observed.event(1);
            expect(await readPersonal()).toEqual(beforePersonal);
            expect(await readAudience()).toEqual(beforeAudience);
            release.resolve();
            await held;
            await written;
            if (action === 'add') expect(await readPersonal()).not.toBeNull();
            else if (action === 'remove') expect(await readPersonal()).toBeNull();
            else if (action === 'update') {
                const updated = await readPersonal();
                expect(updated?.id).toBe(beforePersonal?.id);
                expect(updated?.policyData).not.toEqual(beforePersonal?.policyData);
            } else {
                const updated = await readAudience();
                expect(updated?.id).toBe(beforeAudience?.id);
                expect(updated?.policyData).not.toEqual(beforeAudience?.policyData);
            }
        } finally {
            release.resolve();
            await Promise.allSettled([held, ...(written ? [written] : [])]);
            observed?.stop();
        }
    }));

    /** Exercise a public management create, then revoke management while retaining registered participants' own invoice/coverage paths.
     * Actual ownership and saved invoice/takeover outcomes, rather than organizer-page access, determine those later operations. */
    it('preserves public management and participant-owned operations as distinct grants', withIntegrationDatabaseFixture(async () => {
        const {eventId, event, poolId, owner, administrator} = await fixture();
        const anonymous = await actor();
        const publicPool = await eventPoolController.createEventFinancePool(eventId, {name: 'Public method pool', distribution: 'EQUAL'}, anonymous);
        expect((await invoiceService.getPoolWithInvoices(publicPool))!.name).toBe('Public method pool');

        // Removing management leaves only each real registration's participant-owned finance authority.
        await setEventGrant(eventId, null, 'event.configure', 'deny');
        await expect(eventPoolController.admitEventFinanceOrganizer(eventId, anonymous)).rejects.toMatchObject({status: 403});
        await registerEventAttendance(event.id, owner, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await registerEventAttendance(event.id, administrator, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const registration = (await eventService.getRegistrationFor(administrator.id, eventId))!;
        const beneficiary = (await eventService.getRegistrationFor(owner.id, eventId))!;
        const participant = await actor(administrator);
        const delivery = vi.spyOn(mailer, 'sendEmail').mockResolvedValue();
        try {
            await eventPoolController.updateEventFinanceTakeovers(eventId, poolId, {beneficiaries: [beneficiary.id]}, participant, false);
            const invoiceId = await invoiceOperations.persistSubmittedInvoice(poolId, registration.id, 5, 'Participant expense');
            await invoiceOperations.acceptSavedInvoice(poolId, invoiceId);
            await eventPoolController.closeEventInvoice(eventId, poolId, String(invoiceId), participant);
            expect((await invoiceService.getInvoiceWithRegistration(poolId, invoiceId))!.status).toBe('CLOSED');
            expect((await invoiceService.getPoolWithInvoices(poolId))!.takeovers).toHaveLength(1);
        } finally { delivery.mockRestore(); }
    }));
});
