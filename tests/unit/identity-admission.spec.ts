/**
 * Exercises the shared identity HTTP pressure budgets through the real admission owner and installed in-memory counter
 * store.
 * Explicit request/account/recipient inputs distinguish all-attempt, client-failure, resolved-account, in-flight and
 * mail-recipient pressure across aliases and clients.
 * Controlled counter reads and fake time expose expiry/replacement-window races without replacing authentication rules
 * or charging operational failures as invalid credentials.
 * Each created owner is disposed and timers/spies restored after cases; no actual credentials, account lookup, HTTP
 * socket or external mailbox is used.
 */

import type {TestVoidCallback} from '../../src/types/tests/TestTypes';
import type {Request, Response} from 'express';
import type {IdentityAdmission, IdentityAdmissionLimits} from '../../src/types/server/IdentityTypes';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {createIdentityAdmission} from '../../src/backend/middleware/identityAdmission';
import settings from '../../src/backend/modules/settings';
import {MemoryStore} from 'express-rate-limit';

const owners: IdentityAdmission[] = [];

/**
 * Dispose every case-created limiter before restoring real time and spies, including after a rejected
 * assertion.
 */
afterEach(() => { for (const owner of owners.splice(0)) owner.dispose(); vi.useRealTimers(); vi.restoreAllMocks(); });

/**
 * Create the actual identity-admission owner using current settings plus the supplied bounded fixture overrides.
 * Register each owner for the suite's disposal hook so its store resources and counters do not escape the case.
 * This helper starts no HTTP server or identity lookup; cases call the public admission lifecycle directly.
 */
function admission(overrides: Partial<IdentityAdmissionLimits> = {}): IdentityAdmission {
    const owner = createIdentityAdmission({...settings.value, ...overrides});
    owners.push(owner);
    return owner;
}

/**
 * Build the client address and actual login-path projection read by identity pressure admission.
 * The supplied IP is used consistently for request and socket identity; no Express app, proxy inference or
 * authenticated Session is fabricated.
 * This fixture supplies only controlled admission input, leaving the real limiter/store to compute budgets.
 */
function request(ip = '192.0.2.1'): Request {
    return {ip, socket: {remoteAddress: ip}, originalUrl: '/api/v1/auth/login'} as unknown as Request;
}

/**
 * Capture named string headers set by actual identity admission in a minimal Express response shape.
 * Return both the response facade and its header map so cases independently inspect retry-delay evidence.
 * No response status/body, socket delivery or substitute limiter result is supplied.
 */
function response() {
    const headers: Record<string, string> = {};
    const res = {

        /**
         * Retain the exact named header/value chosen by production identity admission and preserve chaining.
         * This observation method derives no retry delay and performs no HTTP serialization.
         * The enclosing case independently checks the captured pressure feedback.
         */
        set(name: string, value: string) { headers[name] = value; return this; },
    } as unknown as Response;
    return {res, headers};
}

/**
 * Construct an ordinary fixture Error with the exact INVALID_CREDENTIALS cause recognized by production attempt
 * accounting.
 * The private diagnostic text is controlled test data; the helper performs no password check or public response
 * projection.
 * Cases deliberately contrast this credential failure with operational errors and successful completion.
 */
const invalidCredentials = () => new Error('Credential rejection', {cause: 'INVALID_CREDENTIALS'});

/**
 * Exercise real admission counters with controlled principals and time, keeping each pressure scope
 * independently observable.
 */
describe('shared identity HTTP budgets', () => {

    /**
     * Retain failures from different submitted names after a successful login; the next rejection must expose a
     * positive retry delay.
     */
    it('retains the client failure budget across changed identifiers and successful authentication', async () => {
        const owner = admission({authLoginFailureClientLimit: 3});

        // Spend two client failures on distinct resolved accounts before admitting successful credentials.
        for (const [index, name] of ['first', 'second'].entries()) {
            const attempt = await owner.login(request(), response().res, name);
            await attempt.account(index + 1);
            await attempt.finish(invalidCredentials());
        }
        const success = await owner.login(request(), response().res, 'valid@example.test');
        await success.account(7);
        await success.verified();
        await success.succeeded();
        await success.finish();

        // Success clears only its account history; a third failed client attempt exhausts the original client budget.
        const thirdFailure = await owner.login(request(), response().res, 'another-name');
        await thirdFailure.account(null);
        await thirdFailure.finish(invalidCredentials());
        const blocked = response();
        await expect(owner.login(request(), blocked.res, 'new-spelling')).rejects.toMatchObject({code: 'RATE_LIMITED', status: 429});
        expect(Number(blocked.headers['Retry-After'])).toBeGreaterThan(0);
    });

    /**
     * Resolve differently spelled identifiers from different clients to one account, then prove success resets
     * that account's failure history.
     */
    it('collapses resolved username/email aliases across clients and clears only successful account history', async () => {
        const owner = admission({authLoginAccountLimit: 2, authLoginFailureClientLimit: 20});

        // A successful alias resolves to the same account and releases its earlier failed-credential history.
        const first = await owner.login(request('192.0.2.1'), response().res, 'CaseAlias');
        await first.account(42);
        await first.finish(invalidCredentials());
        const success = await owner.login(request('192.0.2.2'), response().res, 'mail@example.test');
        await success.account(42);
        await success.verified();
        await success.succeeded();
        await success.finish();

        // Two new failures consume that account budget across clients; another alias cannot obtain a reservation.
        for (const [index, alias] of ['casealias', 'MAIL@example.test'].entries()) {
            const failure = await owner.login(request('192.0.2.' + (index + 3)), response().res, alias);
            await failure.account(42);
            await failure.finish(invalidCredentials());
        }
        const blocked = await owner.login(request('192.0.2.5'), response().res, 'another-accepted-alias');
        await expect(blocked.account(42)).rejects.toMatchObject({code: 'RATE_LIMITED'});
        await blocked.finish();
    });

    /**
     * Fill the failure allowance with unfinished checks, then recover one place by finishing an operational
     * error instead of invalid credentials.
     */
    it('reserves in-flight credential work and does not charge operational failures', async () => {
        const owner = admission({authLoginFailureClientLimit: 2});
        const first = await owner.login(request(), response().res, 'one');
        const second = await owner.login(request(), response().res, 'two');
        await expect(owner.login(request(), response().res, 'three')).rejects.toMatchObject({code: 'RATE_LIMITED'});
        await first.finish(new Error('Identity lookup unavailable'));
        const replacement = await owner.login(request(), response().res, 'four');
        await replacement.finish();
        await second.finish();
    });

    /**
     * Contrast failed-credential and all-attempt limits, then advance the installed store beyond both windows
     * to recover admission.
     */
    it('keeps all-attempt admission separate and expires failures through the installed store', async () => {
        vi.useFakeTimers();
        const owner = admission({authLoginClientLimit: 20, authLoginFailureClientLimit: 1, authLoginWindowMinutes: 1});

        // Exhaust only the failed-credential budget on this owner; a second owner isolates total-attempt accounting.
        const failure = await owner.login(request(), response().res, 'unknown');
        await failure.account(null);
        await failure.finish(invalidCredentials());
        await expect(owner.login(request(), response().res, 'other')).rejects.toMatchObject({code: 'RATE_LIMITED'});

        // Operational and successful work release failure reservations, but
        // both still consume the independent all-attempt counter.
        const attempts = admission({authLoginClientLimit: 2, authLoginFailureClientLimit: 20, authLoginWindowMinutes: 1});
        const operational = await attempts.login(request(), response().res, 'lookup');
        await operational.finish(new Error('Identity lookup unavailable'));
        const success = await attempts.login(request(), response().res, 'valid');
        await success.account(7);
        await success.verified();
        await success.succeeded();
        await success.finish();
        await expect(attempts.login(request(), response().res, 'third')).rejects.toMatchObject({code: 'RATE_LIMITED'});

        // Expiry must restore both independently exhausted budgets without manually resetting store keys.
        await vi.advanceTimersByTimeAsync(60_001);
        const nextWindow = await owner.login(request(), response().res, 'unknown');
        await nextWindow.finish();
        await (await attempts.login(request(), response().res, 'next-window')).finish();
    });

    /**
     * Exhaust one recipient through case variants from separate clients; retain generic rate-limit feedback and
     * allow another recipient.
     */
    it('shares recipient pressure across case variants and request sources while retaining generic rejection', async () => {
        const owner = admission({authMailRecipientLimit: 2});
        await owner.mail(request('192.0.2.1'), response().res, 'Recipient@example.test');
        await owner.mail(request('192.0.2.2'), response().res, 'recipient@EXAMPLE.test');
        const blocked = response();
        await expect(owner.mail(request('192.0.2.3'), blocked.res, 'recipient@example.test'))
            .rejects.toMatchObject({code: 'RATE_LIMITED', params: {}});
        expect(blocked.headers['Retry-After']).toBeDefined();
        await owner.mail(request('192.0.2.4'), response().res, 'unknown@example.test');
    });

    /** Verify early recovery client admission and the shared normalized recipient limit. */
    it('charges recovery clients before recipient lookup without charging them twice', async function admitsRecoveryMailInOrder() {
        const owner = admission({authMailClientLimit: 2, authMailRecipientLimit: 1});

        // Checking a recipient must leave the same client with its second attempt available.
        const firstRecipient = await owner.admitMailClient(request(), response().res);
        await firstRecipient(' Recovery@EXAMPLE.test ');
        const secondRecipient = await owner.admitMailClient(request(), response().res);

        // The second request counts even while lookup is pending, and its admitted
        // recipient check can still finish after the client has exhausted its budget.
        const blockedClient = response();
        await expect(owner.admitMailClient(request(), blockedClient.res)).rejects.toMatchObject({code: 'RATE_LIMITED', status: 429});
        expect(Number(blockedClient.headers['Retry-After'])).toBeGreaterThan(0);
        await secondRecipient('different@example.test');

        // Ordinary identity mail sees the same normalized recipient pressure from another client.
        const blockedRecipient = response();
        await expect(owner.mail(request('192.0.2.2'), blockedRecipient.res, 'recovery@example.test'))
            .rejects.toMatchObject({code: 'RATE_LIMITED', status: 429, params: {}});
        expect(Number(blockedRecipient.headers['Retry-After'])).toBeGreaterThan(0);
    });

    /**
     * Delay an old reservation's real store read across expiry, then prove its release cannot subtract a newer
     * window's failure.
     */
    it('cannot release a later failure when an older reservation straddles counter expiry', async () => {
        vi.useFakeTimers();
        const owner = admission({authLoginFailureClientLimit: 1, authLoginWindowMinutes: 1});
        const read = MemoryStore.prototype.get;
        let releaseRead!: TestVoidCallback;
        const delayed = new Promise<void>(resolve => { releaseRead = resolve; });
        let markReadEntered!: TestVoidCallback;
        const readEntered = new Promise<void>(resolve => { markReadEntered = resolve; });
        let held = false;

        // Exercise a counter read settling after expiry, rather than asserting
        // private call counts. Its result can now describe a successor window.
        vi.spyOn(MemoryStore.prototype, 'get').mockImplementation(

            /**
             * Hold the first real MemoryStore read until the case releases its counter-expiry boundary.
             * After release, delegate to the original get with the same store/key so its result can describe the
             * successor window.
             * Later reads proceed normally; the case's finally releases the hold and awaits the original finishing
             * operation.
             */
            async function getAfterExpiry(this: MemoryStore, key: string) {
                if (!held) { held = true; markReadEntered(); await delayed; }
                return read.call(this, key);
            });
        const older = await owner.login(request(), response().res, 'old-request');
        const finishing = older.finish();
        try {

            // Let a new window record a real failure while the old completion is still awaiting its store observation.
            await readEntered;
            await vi.advanceTimersByTimeAsync(60_001);
            const newer = await owner.login(request(), response().res, 'new-request');
            await newer.account(null);
            await newer.finish(invalidCredentials());
            releaseRead();
            await finishing;
            await expect(owner.login(request(), response().res, 'third-request')).rejects.toMatchObject({code: 'RATE_LIMITED'});
        } finally {

            // Always release and observe the held completion before the suite disposes stores and restores time.
            releaseRead();
            await finishing;
        }
    });

    /**
     * For each public operation, exhaust one client's independent budget while preserving admission from a
     * second client.
     */
    it.each(['signup', 'guestCreation', 'guestLookup'] as const)('bounds shared %s attempts across consumers', async operation => {
        const owner = admission({authSignupClientLimit: 2, authGuestCreationClientLimit: 2, authGuestLookupClientLimit: 2});
        await owner[operation](request(), response().res);
        await owner[operation](request(), response().res);
        await expect(owner[operation](request(), response().res)).rejects.toMatchObject({code: 'RATE_LIMITED'});
        await owner[operation](request('192.0.2.2'), response().res);
    });

    /** Verify separate capability and provider limits, client isolation and the installed retry window. */
    it('isolates capability and provider request budgets', async function verifyCapabilityAndOidcBudgets() {
        vi.useFakeTimers();
        const owner = admission({authCapabilityClientLimit: 1, authCapabilityWindowMinutes: 1,
            authOidcClientLimit: 1, authOidcWindowMinutes: 1});

        // Exhaust the shared capability budget while the same client still has OIDC capacity.
        await owner.capability(request(), response().res);
        const blockedCapability = response();
        await expect(owner.capability(request(), blockedCapability.res)).rejects.toMatchObject({code: 'RATE_LIMITED', status: 429});
        expect(Number(blockedCapability.headers['Retry-After'])).toBe(60);
        await owner.oidc(request(), response().res);
        const blockedOidc = response();
        await expect(owner.oidc(request(), blockedOidc.res)).rejects.toMatchObject({code: 'RATE_LIMITED', status: 429});
        expect(Number(blockedOidc.headers['Retry-After'])).toBe(60);

        // Another client retains its own capacity; the first client's counters expire normally.
        await owner.capability(request('192.0.2.2'), response().res);
        await owner.oidc(request('192.0.2.2'), response().res);
        await vi.advanceTimersByTimeAsync(60_001);
        await owner.capability(request(), response().res);
        await owner.oidc(request(), response().res);
    });
});
