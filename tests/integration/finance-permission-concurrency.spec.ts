/**
 * Exercises Finance management-grant serialization using actual Event/pool locks and saved legacy permissions.
 * SQL logger milestones coordinate real competing transactions without replacing repositories or inferring lock
 * acquisition from a started request. Cases cover both revocation orders, supplied-manager grant writers and the
 * distinct public-management/participant-owned paths; only external SMTP is replaced where delivery is irrelevant.
 */

import type {TestVoidCallback, TestValueFactory} from '../../src/types/tests/TestTypes';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import type {SessionLike} from '../../src/types/server/PermissionTypes';
import {afterAll, beforeAll, describe, expect, it, vi, afterEach} from 'vitest';
afterEach(drainIntegrationDatabaseFixtures);
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import * as adminService from '../../src/backend/modules/database/services/EntityAdminService';
import * as eventService from '../../src/backend/modules/database/services/EventService';
import * as invoiceService from '../../src/backend/modules/database/services/EventInvoiceService';
import * as invoiceOperations from '../../src/backend/modules/invoice/operations/invoiceOperations';
import {withInvoiceManagementEvent} from '../../src/backend/modules/invoice/operations/state';
import * as eventPoolController from '../../src/backend/controller/eventPoolController';

import {PERM} from '../../src/backend/modules/lib/permissions';
import mailer from '../../src/backend/modules/email';
import {
    createIntegrationEvent, persistIntegrationProfile, registerEventAttendance,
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

/** Supply a saved direct-call account/Profile actor; this fixture does not simulate authentication or browser evidence. */
function actor(profile: Profile): SessionLike { return {profile, auth: {user: profile.user!}}; }

/** Real grants, Event rows and pool rows establish the same production ownership
 * as an admitted management command; only external SMTP is replaced in its test. */
async function grantFixture() {
    const owner = sharedOwner;
    const administrator = sharedAdministrator;
    const eventId = await createIntegrationEvent(owner.id, 'Finance grant serialization');
    const event = (await eventService.getEventById(eventId))!;
    await adminService.updatePerms('event', eventId, {public: 0, authenticated: 0, guest: 0, participant: 0});
    await adminService.addAdmin('event', eventId, administrator.id, PERM.MANAGE_ASSIGNMENTS);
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

/** Register both Event-fence orderings and actual grant-writer variants before checking independent participant/public authority. */
describe('Finance management authorization under the Event fence', () => {

    /** Hold the Event before a Finance write reaches its current-authority fence, revoke there and commit first.
     * The waiting operation must reject on its locked recheck and leave its requested pool edit unapplied. */
    it('rejects a previously admitted write when revocation commits before its Event lock', withIntegrationDatabaseFixture(async () => {
        const {eventId, poolId, administrator} = await fixture();
        const blocker = AppDataSource.createQueryRunner();
        await blocker.connect();
        await blocker.startTransaction('READ COMMITTED');
        await eventService.lockEvent(blocker.manager, eventId);
        const observed = observeLocks(eventId, poolId);
        const pending = eventPoolController.updateEventFinanceSettings(eventId, poolId, {distribution: 'EQUAL', description: 'Must not persist'}, actor(administrator));
        const outcome = pending.then(value => ({value}), error => ({error}));
        try {
            await observed.event(1);

            // The pending command has passed initial admission and is now waiting
            // for this real Event fence. Revoke on its owning transaction first.
            await adminService.updateAdminPerms('event', eventId, administrator.id, 0, blocker.manager);
            await blocker.commitTransaction();
            expect(await outcome).toMatchObject({error: {code: 'FORBIDDEN', status: 403}});
            expect((await invoiceService.getPoolWithInvoices(poolId))!.description).not.toBe('Must not persist');
        } finally {
            if (blocker.isTransactionActive) await blocker.rollbackTransaction();
            await outcome;
            observed.stop();
            await blocker.release();
        }
    }));

    /** Block Finance at its pool after it owns the Event, then attempt standalone or supplied-manager revocation.
     * The admitted edit must finish before revocation, preserving the actual serialized pool result and final removed grant. */
    it.each(['standalone', 'active manager'] as const)('holds an authorized write before a later %s revocation', withIntegrationDatabaseFixture(async mode => {
        const {eventId, poolId, administrator} = await fixture();
        const blocker = AppDataSource.createQueryRunner();
        await blocker.connect();
        await blocker.startTransaction('READ COMMITTED');
        await blocker.manager.query('SELECT id FROM event_invoice_pools WHERE id = ? FOR UPDATE', [poolId]);
        const observed = observeLocks(eventId, poolId);
        const pending = eventPoolController.updateEventFinanceSettings(eventId, poolId, {distribution: 'EQUAL', description: 'Authorized result'}, actor(administrator));
        const write = pending.then(value => ({value}), error => ({error}));
        let revocation: Promise<void> | undefined;
        try {
            await observed.pool();

            // Finance owns Event and now waits for pool. A matching grant writer
            // must wait for that Event even when it already owns a transaction.
            revocation = mode === 'standalone' ? adminService.removeAdmin('event', eventId, administrator.id)
                : AppDataSource.transaction(manager => adminService.removeAdmin('event', eventId, administrator.id, manager));
            await observed.event(2);
            expect(await adminService.getProfilePerms('event', eventId, administrator.id)).toBe(PERM.MANAGE_ASSIGNMENTS);
            await blocker.commitTransaction();
            expect(await write).not.toHaveProperty('error');
            await revocation;
            expect((await invoiceService.getPoolWithInvoices(poolId))!.description).toBe('Authorized result');
            expect(await adminService.getProfilePerms('event', eventId, administrator.id)).toBe(0);
        } finally {
            if (blocker.isTransactionActive) await blocker.rollbackTransaction();
            await write;
            await revocation;
            observed.stop();
            await blocker.release();
        }
    }));

    /** Hold a genuinely authorized Event operation while each actual administrator/default writer receives an active manager.
     * Observe its lock attempt and unchanged grants before release, then require only that selected writer's persisted effect. */
    it.each(['add', 'remove', 'update', 'defaults'] as const)('coordinates the %s writer on its supplied active manager', withIntegrationDatabaseFixture(async action => {
        const {eventId, administrator} = await grantFixture();
        const additional = await persistIntegrationProfile({name: 'Additional Finance administrator'});
        await adminService.updatePerms('event', eventId, {public: PERM.MANAGE_ASSIGNMENTS});
        const entered = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();

        /** Retain the real Event transaction after its current-grant check until the competing writer's attempt is observed. */
        const held = withInvoiceManagementEvent({eventId, actor: actor(administrator)}, async function holdAuthorizedOperation() {
            entered.resolve();
            await release.promise;
        });
        let observed: ReturnType<typeof observeLocks> | undefined;
        let written: Promise<unknown> | undefined;
        try {
            await Promise.race([entered.promise, held]);
            observed = observeLocks(eventId);

            /** Invoke the selected production grant writer on the actual transaction manager, preserving its Event-lock coordination. */
            written = AppDataSource.transaction(async function writeGrant(manager) {
                switch (action) {
                    case 'add': return adminService.addAdmin('event', eventId, additional.id, 0, undefined, manager);
                    case 'remove': return adminService.removeAdmin('event', eventId, administrator.id, manager);
                    case 'update': return adminService.updateAdminPerms('event', eventId, administrator.id, 0, manager);
                    case 'defaults': return adminService.updatePerms('event', eventId, {public: 0}, manager);
                }
            });
            await observed.event(1);
            expect(await adminService.getAdminGrant('event', eventId, additional.id)).toBeNull();
            expect(await adminService.getProfilePerms('event', eventId, administrator.id)).toBe(PERM.MANAGE_ASSIGNMENTS);
            expect((await adminService.getDefaultPerms('event', eventId)).public).toBe(PERM.MANAGE_ASSIGNMENTS);
            release.resolve();
            await held;
            await written;
            if (action === 'add') expect(await adminService.getAdminGrant('event', eventId, additional.id)).not.toBeNull();
            else if (action === 'defaults') expect((await adminService.getDefaultPerms('event', eventId)).public).toBe(0);
            else expect(await adminService.getProfilePerms('event', eventId, administrator.id)).toBe(0);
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
        await adminService.updatePerms('event', eventId, {public: PERM.MANAGE_ASSIGNMENTS});
        const publicPool = await eventPoolController.createEventFinancePool(eventId, {name: 'Public method pool', distribution: 'EQUAL'}, {});
        expect((await invoiceService.getPoolWithInvoices(publicPool))!.name).toBe('Public method pool');

        // Removing management leaves only each real registration's participant-owned finance authority.
        await adminService.updatePerms('event', eventId, {public: 0});
        await adminService.removeAdmin('event', eventId, administrator.id);
        await registerEventAttendance(event.id, owner, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        await registerEventAttendance(event.id, administrator, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
        const registration = (await eventService.getRegistrationFor(administrator.id, eventId))!;
        const beneficiary = (await eventService.getRegistrationFor(owner.id, eventId))!;
        const delivery = vi.spyOn(mailer, 'sendEmail').mockResolvedValue();
        try {
            await eventPoolController.updateEventFinanceTakeovers(eventId, poolId, {beneficiaries: [beneficiary.id]}, actor(administrator), false);
            const invoiceId = await invoiceOperations.persistSubmittedInvoice(poolId, registration.id, 5, 'Participant expense');
            await invoiceOperations.acceptSavedInvoice(poolId, invoiceId);
            await eventPoolController.closeEventInvoice(eventId, poolId, String(invoiceId), actor(administrator));
            expect((await invoiceService.getInvoiceWithRegistration(poolId, invoiceId))!.status).toBe('CLOSED');
            expect((await invoiceService.getPoolWithInvoices(poolId))!.takeovers).toHaveLength(1);
        } finally { delivery.mockRestore(); }
    }));
});
