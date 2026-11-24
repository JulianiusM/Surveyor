/**
 * Exercises actual server-owned resource/creation admission across all five features with controlled root-loading
 * callbacks.
 * Independent entry projections protect anonymous/attached distinctions, guest-title privacy, Event-token navigation,
 * physical/requested identity spelling and account-required creation.
 * Other cases retain invalid Session/provider evidence on admission failure and native controller diagnostics that
 * reject before persistence or completion.
 * Root reads/transaction callbacks are fixture boundaries, not real SQL locks; production flow configuration, schemas
 * and early controller guards remain in use.
 */

import type {TestOptionalValueCallback, TestValueConsumer} from '../../src/types/tests/TestTypes';
import type {TestFrontendEntryAdmissionDone} from '../../src/types/tests/TestFrontendTypes';
import type {Request} from 'express';
import type {EntityType} from '../../src/types/shared/UtilityTypes';
import type {EntityBase} from '../../src/types/server/UserTypes';
import type {GuestFlow} from '../../src/types/server/GuestFlowTypes';
import type {ApiSessionAdmissionEvidence} from '../../src/types/server/ApiServerTypes';
import {describe, expect, it} from 'vitest';
import {
    getAccountPageEntry, loginUserWithSession, registerUserWithSession, resetPasswordWithSession,
} from '../../src/backend/controller/userController';
import {getEntityViewAdmission} from '../../src/backend/modules/event/linkage';
import {requirePackingCreation} from '../../src/backend/controller/packingController';
import {requireDriversCreation} from '../../src/backend/controller/driversController';
import {
    preprocessCreate as preprocessSurveyCreation, requireSurveyCreation,
} from '../../src/backend/controller/surveyController';
import {
    preprocessCreate as preprocessActivityCreation, readActivityCreateContext,
} from '../../src/backend/controller/activityController';
import {requireEventCreation} from '../../src/backend/controller/eventController';
import {readPreparedCreationContext} from '../../src/backend/controller/entity/creation';
import {createGuestFlow} from '../../src/backend/middleware/guestFlowFactory';
import {packingFlow} from '../../src/backend/routes/packingFlow';
import {driversFlow} from '../../src/backend/routes/driversFlow';
import {surveyFlow} from '../../src/backend/routes/surveyFlow';
import {activityFlow} from '../../src/backend/routes/activityFlow';
import {eventFlow} from '../../src/backend/routes/eventFlow';
import {captureApiActor} from '../../src/backend/modules/api/session';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {User} from '../../src/backend/modules/database/entities/user/User';
import {Guest} from '../../src/backend/modules/database/entities/user/Guest';

const resourceTypes: EntityType[] = ['packing', 'drivers', 'survey', 'activity', 'event'];
const resourceId = '84305c09-5386-47bc-b62d-520b8a8edbb2';

/**
 * Reuse the supplied production GuestFlow configuration while substituting only root retrieval/transaction callback
 * delivery with the selected row or absence.
 * This lets real entry/admission/projection code run without initializing persistence or manufacturing a second flow
 * policy.
 * The fixture callback supplies no database lock or rollback guarantee; persistence behavior is outside this unit
 * boundary.
 */
function fixtureFlow<Type extends EntityType, Root extends EntityBase>(flow: GuestFlow<Type, Root>, root: EntityBase | null) {
    const row = root as Root | null;
    return createGuestFlow({...flow.config,

        /**
         * Return the enclosing controlled root row or null to the actual flow's resource lookup.
         * The row identity is fixed by this fixture invocation rather than selected through a repository query.
         * The remaining production configuration still chooses entry/admission and public projection.
         */
        async loadRoot() { return row; },

        /**
         * Invoke the supplied real flow operation with the enclosing controlled row or null.
         * The ignored identifier does not perform a lookup, and this facade establishes no transaction, lock or
         * rollback guarantee.
         * The case observes actual feature entry decisions while database coordination remains outside the unit
         * boundary.
         */
        async withRoot(_id, operation) { return operation(row); },
    });
}

const resourceFixtures = {

    /**
     * Adapt the actual packing guest-flow configuration to the supplied controlled root or null.
     * Delegate to fixtureFlow so the production entry/admission/projection remains the implementation under test.
     * The fixture substitutes lookup and transaction callback delivery only; it creates no database lock, saved
     * resource or Session.
     */
    packing: (root: EntityBase | null) => fixtureFlow(packingFlow, root),

    /**
     * Adapt the actual drivers guest-flow configuration to the supplied controlled root or null.
     * Delegate to fixtureFlow so the production entry/admission/projection remains the implementation under test.
     * The fixture substitutes lookup and transaction callback delivery only; it creates no database lock, saved
     * resource or Session.
     */
    drivers: (root: EntityBase | null) => fixtureFlow(driversFlow, root),

    /**
     * Adapt the actual survey guest-flow configuration to the supplied controlled root or null.
     * Delegate to fixtureFlow so the production entry/admission/projection remains the implementation under test.
     * The fixture substitutes lookup and transaction callback delivery only; it creates no database lock, saved
     * resource or Session.
     */
    survey: (root: EntityBase | null) => fixtureFlow(surveyFlow, root),

    /**
     * Adapt the actual activity guest-flow configuration to the supplied controlled root or null.
     * Delegate to fixtureFlow so the production entry/admission/projection remains the implementation under test.
     * The fixture substitutes lookup and transaction callback delivery only; it creates no database lock, saved
     * resource or Session.
     */
    activity: (root: EntityBase | null) => fixtureFlow(activityFlow, root),

    /**
     * Adapt the actual event guest-flow configuration to the supplied controlled root or null.
     * Delegate to fixtureFlow so the production entry/admission/projection remains the implementation under test.
     * The fixture substitutes lookup and transaction callback delivery only; it creates no database lock, saved
     * resource or Session.
     */
    event: (root: EntityBase | null) => fixtureFlow(eventFlow, root),
};

const requireCreation = {
    packing: requirePackingCreation,
    drivers: requireDriversCreation,
    survey: requireSurveyCreation,
    activity: readActivityCreateContext,
    event: requireEventCreation,
};

/** Compare actual entry policy across production flow configurations while substituting only root/session I/O. */
describe('shared server-owned page admission', () => {

    /** Exercise the early standalone/attached/Profile-presence branches without reaching membership storage. */
    it('preserves standalone guest entry and attached anonymous denial before any DB-dependent checks', async () => {
        const root = {id: 'source', ownerId: 'owner', eventId: null};
        expect(await getEntityViewAdmission('packing', root, {})).toBe('guest');
        expect(await getEntityViewAdmission('packing', {...root, eventId: 'event'}, {})).toBe('event-registration-required');
        expect(await getEntityViewAdmission('packing', root, {profile: new Profile()})).toBe('render');
    });

    /**
     * Check each flow's missing/anonymous entry and public guest projection, with extra Packing Profile
     * controls.
     */
    it.each(resourceTypes)('shares %s guest/detail admission without disclosing private root fields', async type => {
        const root = {id: resourceId, title: 'Public guest title', ownerId: 'private-owner', description: 'Private detail'};
        const session = {profile: new Profile()};
        const flow = resourceFixtures[type](root);
        expect(await resourceFixtures[type](null).readResourceEntry(resourceId, 'guest', session))
            .toEqual({entry: {kind: 'denied', status: 404, messageKey: `${type}.notFound`}, guest: null});
        expect(await flow.readResourceEntry(resourceId, 'detail', {}))
            .toEqual({entry: {kind: 'redirect', url: `/${type}/${resourceId}/guest`, notice: null}, guest: null});
        const guest = await flow.readResourceEntry(resourceId, 'guest', {});
        expect(guest).toEqual({entry: {kind: 'render'}, guest: {id: resourceId, title: 'Public guest title'}});
        expect(contractValidator('EntityResourceEntry')(guest)).toBe(true);
        if (type === 'packing') {
            expect(await flow.readResourceEntry(resourceId, 'detail', session)).toEqual({entry: {kind: 'render'}, guest: null});
            expect(await flow.readResourceEntry(resourceId, 'guest', session))
                .toEqual({entry: {kind: 'redirect', url: `/${type}/${resourceId}`, notice: null}, guest: null});
            expect(await flow.readGuestEntry(resourceId)).toEqual({id: resourceId, title: 'Public guest title'});
            expect(root.description).toBe('Private detail');
        }
    });

    /** Compare attached anonymous detail refusal with the separately available public guest-title projection. */
    it.each(['packing', 'drivers', 'activity'] as const)('keeps %s attached denial before anonymous detail redirects', async type => {
        const root = {id: resourceId, title: 'Public title', ownerId: 'owner', eventId: 'private-event'};
        const flow = resourceFixtures[type](root);
        expect(await flow.readResourceEntry(resourceId, 'detail', {}))
            .toEqual({entry: {kind: 'denied', status: 400, messageKey: `${type}.eventRegistrationRequired`}, guest: null});
        expect(await flow.readResourceEntry(resourceId, 'guest', {}))
            .toEqual({entry: {kind: 'render'}, guest: {id: resourceId, title: 'Public title'}});
    });

    /** Pass an opaque registration token through both Event entry redirects without executing registration. */
    it('carries Event token navigation without changing the token or making attendance', async () => {
        const root = {id: resourceId, title: 'Event', ownerId: 'owner'};
        const query = new URLSearchParams({regToken: 'opaque +&? token'});
        const flow = resourceFixtures.event(root);
        expect(await flow.readResourceEntry(resourceId, 'detail', {}, query.get('regToken')!))
            .toEqual({entry: {kind: 'redirect', url: `/event/${resourceId}/guest?${query}`, notice: null}, guest: null});
        expect(await flow.readResourceEntry(resourceId, 'guest', {profile: new Profile()}, query.get('regToken')!))
            .toEqual({entry: {kind: 'redirect', url: `/event/${resourceId}?${query}`, notice: null}, guest: null});
        expect(query.get('regToken')).toBe('opaque +&? token');
    });

    /**
     * Use an upper-case requested UUID to compare feature redirect/guest identities against the unchanged
     * stored row.
     */
    it('preserves feature-owned input identifier spelling without changing the authoritative row', async () => {
        const root = {id: resourceId, title: 'Public title', ownerId: 'owner'};
        const requestedId = resourceId.toUpperCase();
        for (const type of ['activity', 'survey', 'event'] as const) {
            const entry = await resourceFixtures[type](root).readResourceEntry(requestedId, 'detail', {});
            expect(entry.entry).toEqual({kind: 'redirect', url: `/${type}/${requestedId}/guest`, notice: null});
        }
        expect((await resourceFixtures.activity(root).readResourceEntry(requestedId, 'guest', {})).guest)
            .toEqual({id: requestedId, title: 'Public title'});
        expect((await resourceFixtures.event(root).readResourceEntry(requestedId, 'guest', {})).guest)
            .toEqual({id: resourceId, title: 'Public title'});
        expect(root.id).toBe(resourceId);
    });

    /**
     * Compare account-required creation entries, selected-Event field presence and feature-specific admitted
     * contexts.
     */
    it('adopts common creation admission in every feature while retaining event-context and Survey differences', async () => {
        const admission: ApiSessionAdmissionEvidence = {sessionId: 'anonymous-creation', identity: {}, recognized: false, cookiePresent: false};
        const entries = [
            packingFlow.readCreateEntry({}, '/packing/source/duplicate', 'private-event', admission),
            driversFlow.readCreateEntry({}, '/drivers/source/duplicate', 'private-event', admission),
            surveyFlow.readCreateEntry({}, '/survey/source/duplicate'),
            activityFlow.readCreateEntry({}, '/activity/source/duplicate', 'private-event', admission),
            eventFlow.readCreateEntry({}, '/event/source/duplicate', undefined, admission),
        ];
        const results = await Promise.all(entries);
        for (const [index, type] of resourceTypes.entries()) {
            expect(results[index]).toMatchObject({entry: {kind: 'redirect',
                    url: `/users/login?next=${encodeURIComponent(`/${type}/source/duplicate`)}`,
                    notice: {kind: 'info', messageKey: 'auth.accountRequired'}}, context: null});
        }
        expect(results[0]).toHaveProperty('selectedEvent', null);
        expect(results[1]).toHaveProperty('selectedEvent', null);
        expect(results[3]).toHaveProperty('selectedEvent', null);
        expect(results[2]).not.toHaveProperty('selectedEvent');
        expect(results[4]).not.toHaveProperty('selectedEvent');

        // Account/Profile combinations then exercise admitted context shapes without creating a resource.
        const account = {auth: {user: new User()}, profile: Object.assign(new Profile(), {id: resourceId})};
        const ordinaryPacking = await packingFlow.readCreateEntry({}, '/packing/source/duplicate', undefined, admission);
        expect(Object.hasOwn(ordinaryPacking, 'selectedEvent')).toBe(false);
        expect(contractValidator('NormalizedPermissionCreationEntry')(ordinaryPacking)).toBe(true);
        expect(contractValidator('NormalizedPermissionCreationEntry')(results[0])).toBe(true);
        expect(getAccountPageEntry({auth: {guest: new Guest()}, profile: new Profile()}, '/users/login', '/activity/source/duplicate').kind)
            .toBe('redirect');
        expect(readPreparedCreationContext('packing', account).resourceType).toBe('packing');
        const withoutProfile = {auth: {user: new User()}};
        expect((await packingFlow.readCreateEntry(withoutProfile, undefined, undefined,
            {...admission, identity: withoutProfile, recognized: true})).context).toBeNull();
        expect(await surveyFlow.readCreateEntry(account)).toEqual({entry: {kind: 'render'}, context: {}});
        expect(readPreparedCreationContext('event', account).resourceType).toBe('event');
    });

    /**
     * Compare anonymous, guest and full-account command guards while retaining Event's idless-Profile
     * exception.
     */
    it.each(resourceTypes)('retains %s creation command identity and account diagnostics', type => {
        expect(() => requireCreation[type]({})).toThrowError(expect.objectContaining({code: 'AUTH_REQUIRED'}));
        const profile = Object.assign(new Profile(), {id: 'profile'});
        expect(() => requireCreation[type]({profile, auth: {guest: new Guest()}}))
            .toThrowError(expect.objectContaining({code: 'FORBIDDEN'}));
        expect(() => requireCreation[type]({profile, auth: {user: new User()}})).not.toThrow();

        // Event historically admits an account's profile object; other commands
        // require an identifier. Preserve that contract rather than tightening it.
        const idless = {profile: new Profile(), auth: {user: new User()}};
        if (type === 'event') expect(() => requireCreation[type](idless)).not.toThrow();
        else expect(() => requireCreation[type](idless)).toThrowError(expect.objectContaining({code: 'AUTH_REQUIRED'}));
    });

    /**
     * Reject inconsistent captured Session identity while preserving provider evidence for a later native
     * logout.
     */
    it('keeps document logout evidence until native logout', async () => {

        /**
         * Build the deliberately inconsistent stored account/guest Session used to test admission refusal without
         * erasing provider logout evidence.
         * Controlled store get/createSession and save callbacks provide the middleware API shape without opening a
         * Session store.
         * The actual capture operation must reject this evidence while leaving tokens/auth data available to later
         * explicit native logout.
         */
        function request(): Request {
            const stored = {auth: {user: new User(), guest: new Guest()}, profile: new Profile(),
                frontendContext: 'captured-context', frontendCsrfToken: 'captured-csrf',
                tokens: {id_token: 'provider-logout-evidence'},

                /**
                 * Complete this controlled Session save callback without opening a store or persisting data.
                 * Admission is expected to reject the inconsistent identity before a successful Session write matters.
                 * The callback supplies the middleware method contract; it proves no transaction or commit.
                 */
                save(done: TestOptionalValueCallback<unknown, void>) { done(); }};
            return {session: stored, sessionID: 'fixture', sessionStore: {

                /**
                 * Return this fixture's deliberately inconsistent stored Session to the actual actor capture.
                 * The supplied key is ignored because this unit controls one record without a backing store.
                 * Preserve the original object and report no retrieval failure through the Node-style callback.
                 */
                get(_id: string, done: TestFrontendEntryAdmissionDone<typeof stored>) { done(null, stored); },

                /**
                 * Attach the same controlled stored Session object to the supplied request.
                 * This models the store's hydration callback shape without fabricating another identity or saving data.
                 * The actual admission owner must still reject its conflicting account and guest evidence.
                 */
                createSession(req: Request) { req.session = stored as unknown as Request['session']; },
                }} as unknown as Request;
        }
        const document = request();
        await expect(captureApiActor(document)).rejects.toMatchObject({code: 'AUTH_REQUIRED'});
        expect(document.session.tokens).toEqual({id_token: 'provider-logout-evidence'});
        expect(document.session.auth?.user).toBeDefined();

        // Admission rejects invalid server evidence without clearing it. Explicit
        // native logout remains the owner of provider cleanup and session writes.
    });

    /** Propagate the exact controlled store error without replacing the existing Session context. */
    it('does not mistake an unavailable session store for an expired identity', async () => {
        const failure = new Error('fixture store unavailable');
        const req = {session: {frontendContext: 'known'}, sessionID: 'fixture',
            sessionStore: {

                /**
                 * Deliver the exact controlled retrieval failure to actor capture's store callback.
                 * Return no replacement Session and perform no lookup or write for the ignored identifier.
                 * The surrounding assertion requires that storage unavailability remain distinct from expired identity.
                 */
                get(_id: string, done: TestValueConsumer<Error>) { done(failure); }}} as unknown as Request;
        await expect(captureApiActor(req)).rejects.toBe(failure);
        expect(req.session.frontendContext).toBe('known');
    });
});

// Actual native guards share the already required controller graph.
describe('native creation and identity early rejection wiring', () => {

    /** Pass malformed Activity/Survey draft structures to the real preprocessors and require early rejection. */
    it('rejects malformed Activity slot rows and empty Survey combinations before persistence', () => {
        expect(() => preprocessActivityCreation({title: 'Camp activity plan', description: 'Shared schedule',
            startDate: '2027-06-01', endDate: '2027-06-03', slots: '{}'})).toThrow('slots');
        expect(() => preprocessSurveyCreation({title: 'Camp date survey', description: 'Choose dates', combinations: []}))
            .toThrow('combinations');
    });

    /**
     * Compare native login/register/reset errors against literal expectations before completion, store or mail
     * access.
     */
    it('retains native controller validation wording, cause and renderer data from the shared catalog', async () => {

        // These production early-rejection paths require no persistence or mail.
        // Literal expectations remain independent of the catalog implementation.
        const req = {} as Request;

        /**
         * Fail immediately if an invalid identity input reaches response preparation/completion.
         * The enclosing cases expect native login, registration or reset validation to reject before this callback is
         * reached.
         * No success receipt or Session write is fabricated by this sentinel.
         */
        function unusedCompletion(): never { throw new Error('Invalid input must reject before completion'); }
        const options = {context: null, prepareResult: unusedCompletion};
        await expect(loginUserWithSession({username: '', password: ''}, req, options)).rejects.toMatchObject({
            message: 'Invalid username/email or password', cause: 'INVALID_CREDENTIALS', template: 'users/login', data: {username: ''},
        });
        await expect(registerUserWithSession({username: 'entered', displayname: 'Entered name', email: 'entered@example.invalid',
            password: 'First-password!A1', password_repeat: 'Second-password!A1'}, req, options)).rejects.toMatchObject({
            message: 'Passwords do not match.', cause: 'PASSWORD_MISMATCH', template: 'users/register',
            data: {username: 'entered', email: 'entered@example.invalid'},
        });
        await expect(resetPasswordWithSession('unread-token', {password: 'first', confirmPassword: 'second'}, req, options)).rejects.toMatchObject({
            message: 'Passwords do not match!', cause: 'PASSWORD_MISMATCH', template: 'users/reset-password', data: {token: 'unread-token'},
        });
    });
});
