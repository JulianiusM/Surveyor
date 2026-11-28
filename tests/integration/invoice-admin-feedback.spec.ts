/**
 * Exercises native invoice-administration finality and notifications against real saved invoices on the guarded schema.
 * External SMTP alone is held or rejected; actual accept/reject/close operations retain locking, validation and history.
 * Cases distinguish committed decisions from later delivery, competing reviews, idempotent closure and legacy recipient
 * naming. Direct saved actor inputs do not establish route admission, login or real mail-service delivery.
 */

import type {TestVoidCallback} from '../../src/types/tests/TestTypes';
import type {Request} from 'express';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import * as invoiceOperations from '../../src/backend/modules/invoice/operations/invoiceOperations';
import {afterAll, beforeAll, beforeEach, describe, expect, it, vi, afterEach} from 'vitest';
afterEach(drainIntegrationDatabaseFixtures);
import * as eventPoolController from '../../src/backend/controller/event/finance';
import * as invoiceService from '../../src/backend/modules/database/services/event/EventInvoiceService';
import * as eventService from '../../src/backend/modules/database/services/event/EventService';
import * as userService from '../../src/backend/modules/database/services/UserService';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import mailer from '../../src/backend/modules/email';
import {projectEventParticipants} from '../../src/backend/modules/lib/presentation/eventParticipants';
import {
    createIntegrationEvent, persistIntegrationPermissionSession, persistIntegrationProfile, registerEventAttendance,
} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, initializeIntegrationDatabase, drainIntegrationDatabaseFixtures,
    withIntegrationDatabaseFixture,
} from '../support/database';

let participant: Profile;
let sharedContext: Awaited<ReturnType<typeof createEventContext>>;
const sendEmail = vi.spyOn(mailer, 'sendEmail').mockResolvedValue(undefined);

/** Track schema/actor preparation and one registered Event context; every case creates its own pool and invoice. */
beforeAll(async () => {
    await drainIntegrationDatabaseFixtures();
    await withIntegrationDatabaseFixture(async function prepareOwnedFixture() {
        await initializeIntegrationDatabase();
        participant = await persistIntegrationProfile({name: 'Invoice feedback participant'});
        sharedContext = await createEventContext();

    })();
}, 120_000);

/** Clear delivery observations and restore successful SMTP substitution before each independent invoice decision. */
beforeEach(() => sendEmail.mockReset().mockResolvedValue(undefined));

/** Drain registered operations before restoring the mail boundary and closing the datasource. */
afterAll(async () => {
    await drainIntegrationDatabaseFixtures();
    sendEmail.mockRestore();
    await closeIntegrationDatabase();
});

/** Persist the participant-owned Event/registration once and return actual rows for isolated later invoice contexts. */
async function createEventContext() {
    const eventId = await createIntegrationEvent(participant.id, 'Invoice feedback');
    await registerEventAttendance(eventId, participant, {arrivalDate: '2027-06-01', departureDate: '2027-06-03'});
    const event = (await eventService.getEventById(eventId))!;
    const registration = (await eventService.getRegistrationFor(participant.id, eventId))!;
    return {event, registration};
}

/** Create a fresh pool and NEW submitted invoice, returning the saved participant as native Session input without a cookie journey. */
async function context() {
    const {event, registration} = sharedContext;
    const poolId = await invoiceService.createPool(event.id, 'Feedback pool', '', 'EQUAL', false, true, false, [], false);
    const invoiceId = await invoiceOperations.persistSubmittedInvoice(poolId, registration.id, 100, 'Shared travel');
    return {event, poolId, invoiceId, session: {profile: participant} as Request['session']};
}

/** Register actual review transitions and delivery observations without making SMTP acknowledgement part of financial success. */
describe('invoice administration feedback and committed decisions', () => {

    /** Hold one SMTP promise across accept/reject/close and require the real operation to settle with its saved decision first.
     * Reload status/effective correction and recipient evidence, then release and drain the owned delivery observation. */
    it.each(['accept', 'reject', 'close'] as const)('acknowledges a committed %s without waiting for SMTP delivery', withIntegrationDatabaseFixture(async (action) => {
        const {event, poolId, invoiceId, session} = await context();
        if (action === 'close') await invoiceOperations.acceptSavedInvoice(poolId, invoiceId);
        let releaseDelivery!: TestVoidCallback;
        const delivery = new Promise<void>(resolve => { releaseDelivery = resolve; });
        sendEmail.mockReturnValueOnce(delivery);
        const admission = action === 'close' ? captureApiSessionAdmission(await persistIntegrationPermissionSession(participant)) : undefined;
        const operation = action === 'accept'
            ? eventPoolController.approveInvoice(event, poolId, String(invoiceId), {correctedAmount: 75}, session)
            : action === 'reject'
                ? eventPoolController.declineInvoice(event, poolId, String(invoiceId), {rejectionReason: 'Duplicate receipt'}, session)
                : eventPoolController.closeEventInvoice(event.id, poolId, String(invoiceId), {actor: session, admission: admission!});
        let settled = false;
        let failure: unknown;

        // Observe financial completion independently of the deliberately unresolved mail side effect.
        const observed = operation.then(() => { settled = true; }, error => { failure = error; settled = true; });
        try {
            await vi.waitFor(() => expect(sendEmail).toHaveBeenCalledOnce(), {timeout: 5000});
            await new Promise<void>(resolve => setImmediate(resolve));
            expect(settled).toBe(true);
            expect(failure).toBeUndefined();
            const saved = (await invoiceService.getInvoiceWithRegistration(poolId, invoiceId))!;
            expect(saved.status).toBe(action === 'accept' ? 'APPROVED' : action === 'reject' ? 'REJECTED' : 'CLOSED');
            if (action === 'accept') expect(Number(saved.correctedAmount)).toBe(75);
            if (action === 'reject') expect(saved.rejectionReason).toBe('Duplicate receipt');
            expect(sendEmail.mock.calls[0][0]).toEqual({name: participant.name, address: participant.user!.email});
        } finally {
            releaseDelivery();
            await observed;
        }
    }), 15_000);

    /** Reject the external SMTP call and require approval success plus the actual saved corrected amount.
     * Delivery failure is reported separately instead of undoing or replaying the financial transition. */
    it('keeps a saved approval successful when email delivery fails', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, invoiceId, session} = await context();
        const report = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        sendEmail.mockRejectedValueOnce(new Error('SMTP unavailable'));
        try {
            await expect(eventPoolController.approveInvoice(event, poolId, String(invoiceId), {correctedAmount: 65}, session)).resolves.toBeUndefined();
            const saved = (await invoiceService.getInvoiceWithRegistration(poolId, invoiceId))!;
            expect(saved.status).toBe('APPROVED');
            expect(Number(saved.correctedAmount)).toBe(65);
            expect(report).toHaveBeenCalled();
        } finally { report.mockRestore(); }
    }));

    /** Submit an invalid negative correction to a NEW invoice and require rejection with unchanged status and no mail request.
     * This checks admission before effects rather than using a delivery failure as rollback evidence. */
    it('rejects invalid financial changes before saving or requesting an email', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, invoiceId, session} = await context();
        await expect(eventPoolController.approveInvoice(event, poolId, String(invoiceId), {correctedAmount: -1}, session)).rejects.toThrow();
        expect((await invoiceService.getInvoiceWithRegistration(poolId, invoiceId))!.status).toBe('NEW');
        expect(sendEmail).not.toHaveBeenCalled();
    }));

    /** Race two real corrections against one NEW invoice and require exactly one successful review/notification.
     * Compare the notification amount with the reloaded winning correction instead of assuming which request wins. */
    it('sends only the committed correction when two organizers review the same invoice', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, invoiceId, session} = await context();
        const results = await Promise.allSettled([80, 90].map(correctedAmount =>
            eventPoolController.approveInvoice(event, poolId, String(invoiceId), {correctedAmount}, session)));
        expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
        expect(results.filter(result => result.status === 'rejected')).toHaveLength(1);
        expect(sendEmail).toHaveBeenCalledOnce();
        const saved = (await invoiceService.getInvoiceWithRegistration(poolId, invoiceId))!;
        expect(sendEmail.mock.calls[0][2]).toMatchObject({details: expect.arrayContaining([
                {label: 'Your accepted invoice amount', value: Number(saved.correctedAmount).toFixed(2)},
            ])});
    }));

    /** Close one approved invoice through two concurrent native calls and require their shared saved CLOSED state.
     * Idempotent acknowledgement must not duplicate the one real notification request. */
    it('confirms repeated concurrent closure without duplicate notifications', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, invoiceId, session} = await context();
        await invoiceOperations.acceptSavedInvoice(poolId, invoiceId);
        const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(participant));
        await Promise.all([1, 2].map(() => eventPoolController.closeEventInvoice(event.id, poolId, String(invoiceId), {actor: session, admission})));
        expect((await invoiceService.getInvoiceWithRegistration(poolId, invoiceId))!.status).toBe('CLOSED');
        expect(sendEmail).toHaveBeenCalledOnce();
    }));

    /** Persist a legacy blank Profile name and compare approval recipient and participant-list fallback to the real account name.
     * Restore the shared actor's name afterward so this fixture condition cannot leak into another case. */
    it('uses the account name for invoice recipients and participant lists when a legacy profile name is blank', withIntegrationDatabaseFixture(async () => {
        const {event, poolId, invoiceId, session} = await context();
        await userService.updateProfileName(participant.id, ' \n ');
        try {
            await eventPoolController.approveInvoice(event, poolId, String(invoiceId), {}, session);
            expect(sendEmail.mock.calls[0][0]).toEqual({name: participant.user!.name, address: participant.user!.email});
            expect((await eventService.getEventParticipantRows(event.id).then(projectEventParticipants))[0].name).toBe(participant.user!.name);
        } finally {
            await userService.updateProfileName(participant.id, participant.name);
        }
    }));
});
