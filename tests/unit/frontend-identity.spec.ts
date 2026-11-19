/**
 * Protects browser/server identity entry, navigation and password guidance through their actual shared owners.
 * Generated Profile-name validation is exercised with real serialized PATCH requests; other cases preserve native
 * click behavior, Unicode code-point/UTF8 password constraints and confined return destinations.
 * Dashboard/configuration presentation and committed guest-link flash data keep their independent
 * context/status/notice rules instead of borrowing API admission.
 * HTTP delivery is controlled where needed; scalar DOM-shaped inputs establish predicate behavior without a mounted
 * browser, real authentication or persisted Session.
 */

import {beforeAll, describe, expect, it, vi} from 'vitest';
import {
    frontendIdentityPageEntry, frontendOverviewPageEntry, isNewPasswordValid, passwordCriteria, safeFrontendReturn,
} from '../../src/common/lib/frontendIdentity';
import {utf8ByteLength} from '../../src/common/lib/utf8';
import {readGuestLinkHandoff} from '../../src/backend/modules/lib/identity/frontendSession';
import {ApiProblem} from '../../src/backend/modules/api/errors';
import {validatedProblemBody} from '../../src/backend/modules/api/problem';
import {isOrdinaryNavigation} from '../../src/frontend/composables/navigation/pageEntry';
import {FrontendApi} from '../../src/frontend/app/transport/api';
import {IdentityAdministrationApi} from '../../src/frontend/features/identity/administrationApi';
import {InvalidInputError} from '../../src/frontend/app/transport/errors';
import {prepareFrontendInputContracts} from '../support/frontendContracts';

/**
 * Make the real generated Profile-update validators available before commands exercise the production transport
 * boundary.
 */
beforeAll(() => prepareFrontendInputContracts(['updateIdentityProfile']));

/**
 * Observe generated Profile-name admission and actual request serialization while controlling only HTTP
 * delivery.
 */
describe('generated profile-name command boundary', () => {

    /**
     * Reject fifty-one code points before fetch, then deliver the exact fifty-code-point PATCH once and decode
     * its mutation acknowledgement.
     */
    it('rejects fifty-one astral code points and preserves the exact fifty-code-point PATCH before confirmation', async () => {
        const delivered: Request[] = [];

        /**
         * Capture the actual serialized Request and return only a controlled valid acknowledgement; reject an
         * unexpected fetch input shape.
         */
        const request = vi.fn(async (input: RequestInfo | URL) => {
            if (!(input instanceof Request)) throw new Error('Expected a serialized Request');
            delivered.push(input);
            return new Response(JSON.stringify({changed: true}), {headers: {'Content-Type': 'application/json'}});
        });
        const api = new IdentityAdministrationApi(new FrontendApi(() => true, () => {}, request));
        const scope = {context: null, csrfToken: null, epoch: 0, locale: 'en'};

        // Invalid input must fail in generated admission before the controlled delivery callback sees a request.
        const failure = await api.update({name: '😀'.repeat(51), isDefault: false}, scope).catch(error => error);
        expect(failure).toBeInstanceOf(InvalidInputError);
        expect(failure.diagnostic).toMatchObject({field: {label: 'validation.fields.name'}, rule: 'maxLength', limit: 50});
        expect(request).not.toHaveBeenCalled();

        // A valid boundary-length value must retain its entered text, endpoint and HTTP method through serialization.
        await expect(api.update({name: '😀'.repeat(50), isDefault: false}, scope)).resolves.toEqual({changed: true});
        expect(delivered).toHaveLength(1);
        expect(delivered[0]!.method).toBe('PATCH');
        expect(new URL(delivered[0]!.url).pathname).toBe('/api/v1/profiles/current');
        expect(await delivered[0]!.json()).toEqual({name: '😀'.repeat(50), isDefault: false});
    });
});

/**
 * Check native-click preservation using scalar anchor/event inputs; this suite mounts no browser navigation
 * lifecycle.
 */
describe('ordinary link navigation admission', () => {

    /**
     * Accept ordinary direct/delegated self links and reject each modifier, nonprimary/prevented event,
     * alternate target and download attribute.
     */
    it('preserves native targets, downloads, prevented clicks and every modifier for direct and delegated links', () => {

        // The predicate reads only these scalar fields; this is no DOM lifetime.
        const anchor = {
            target: '_self',

            /**
             * Report no attributes on the baseline scalar anchor used by ordinary-click admission.
             * The same case supplies an explicit download-aware alternative to establish its separate
             * native-navigation refusal.
             * This is controlled predicate input rather than a real DOM element or browser attribute implementation.
             */
            hasAttribute() { return false; },
        } as unknown as HTMLAnchorElement;
        const event = {button: 0, defaultPrevented: false, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false,
            currentTarget: anchor} as unknown as MouseEvent;
        expect(isOrdinaryNavigation(event)).toBe(true);
        expect(isOrdinaryNavigation(event, anchor)).toBe(true);
        expect(isOrdinaryNavigation(event, {...anchor, target: ''} as HTMLAnchorElement)).toBe(true);
        for (const field of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey'] as const) {
            expect(isOrdinaryNavigation({...event, [field]: true} as MouseEvent), field).toBe(false);
        }
        expect(isOrdinaryNavigation({...event, button: 1} as MouseEvent)).toBe(false);
        expect(isOrdinaryNavigation({...event, defaultPrevented: true} as MouseEvent)).toBe(false);
        expect(isOrdinaryNavigation(event, {...anchor, target: '_blank'} as HTMLAnchorElement)).toBe(false);
        expect(isOrdinaryNavigation(event, {...anchor,

            /**
             * Report only the download attribute on this controlled alternate anchor.
             * The real ordinary-navigation predicate must preserve native download behavior for that input.
             * This scalar callback supplies attribute evidence without creating or querying a DOM element.
             */
            hasAttribute: (name: string) => name === 'download'} as HTMLAnchorElement)).toBe(false);
    });
});

/**
 * Compare the shared new-password predicate and displayed criteria with literal Unicode length/byte boundaries,
 * without authenticating a password.
 */
describe('shared new-password admission and guidance', () => {

    /**
     * Keep the fifteen-code-point minimum separate from the seventy-two-byte maximum and admit category-free
     * secrets exactly at the stated bounds.
     */
    it('counts Unicode code points independently of the byte limit and accepts category-free secrets', () => {
        expect(passwordCriteria('😀'.repeat(14))).toEqual({length: false, bytes: true});
        expect(passwordCriteria('😀'.repeat(15))).toEqual({length: true, bytes: true});
        expect(passwordCriteria('😀'.repeat(19))).toEqual({length: true, bytes: false});
        for (const password of ['a'.repeat(15), '7'.repeat(15), ' '.repeat(15), ','.repeat(15),
            '😀'.repeat(15), '😀'.repeat(18), '界'.repeat(24), 'é'.repeat(36), 'e\u0301'.repeat(15), 'a'.repeat(72)]) {
            expect(isNewPasswordValid(password)).toBe(true);
        }
        for (const password of ['', 'a'.repeat(14), '😀'.repeat(14), '😀'.repeat(19), '界'.repeat(25), 'é'.repeat(37), 'a'.repeat(73)]) {
            expect(isNewPasswordValid(password)).toBe(false);
        }
        for (const value of [undefined, null, 15, {}, []]) expect(isNewPasswordValid(value)).toBe(false);
    });

    /**
     * Assert literal byte totals for multibyte text and trailing spaces, proving decomposed input is measured
     * without trimming or normalization.
     */
    it('measures original UTF-8 bytes without trimming or Unicode normalization', () => {
        expect(utf8ByteLength('界'.repeat(24))).toBe(72);
        expect(utf8ByteLength('😀'.repeat(18))).toBe(72);
        expect(utf8ByteLength('a'.repeat(72) + ' ')).toBe(73);
        expect(isNewPasswordValid('a'.repeat(72) + ' ')).toBe(false);
        const decomposed = 'e\u0301'.repeat(24);
        expect(utf8ByteLength(decomposed)).toBe(72);
        expect(utf8ByteLength(decomposed + ' ')).toBe(73);
        expect(isNewPasswordValid(decomposed)).toBe(true);
        expect(isNewPasswordValid(decomposed + ' ')).toBe(false);
        expect(decomposed).not.toBe(decomposed.normalize('NFC'));
    });
});

/**
 * Exercise confined return-path serialization and fallback independently of destination read authority or
 * browser routing.
 */
describe('frontend identity destinations', () => {

    /**
     * Preserve admitted route spelling, query and fragment while allowing the URL parser to normalize an
     * internal dot segment.
     */
    it('preserves owned path, query and fragment while normalizing dot segments', () => {
        expect(safeFrontendReturn('/packing/abc?locale=de#items')).toBe('/packing/abc?locale=de#items');
        expect(safeFrontendReturn('/help/../packing')).toBe('/packing');
        expect(safeFrontendReturn('/?locale=de')).toBe('/?locale=de');
        expect(safeFrontendReturn('/PACKING/abc?locale=de#items')).toBe('/PACKING/abc?locale=de#items');
        expect(safeFrontendReturn('/packing/nested')).toBe('/packing/nested');
    });

    /**
     * Map each supplied unsafe or unrelated return value to the literal Dashboard fallback, including controls,
     * backslashes and path escapes.
     */
    it.each([undefined, [], 'https://outside.invalid', '//outside.invalid', '/packing\\nested',
        '/../../api/private', '/../outside', '/frontend-pilotish',
        '/frontend-pilot/help', '/home',
        '/\r\nLocation: https://outside.invalid', 'javascript:alert(1)'])
        ('keeps an unsafe or unrelated return inside the frontend: %j', value => {
            expect(safeFrontendReturn(value)).toBe('/users/dashboard');
        });
});

/**
 * Check Dashboard entry presentation from projected Session facts; private Dashboard content still requires
 * independent server reads.
 */
describe('personal Dashboard page admission', () => {

    /**
     * Render for the explicitly supplied account fixture with an active Profile; this finite case does not
     * claim a separate Guest witness.
     */
    it.each(['account'] as const)('admits an existing %s profile without redirect or another read', kind => {
        expect(frontendOverviewPageEntry({kind, activeProfile: {id: 'profile', name: 'Current profile'}})).toEqual({kind: 'render'});
    });

    /**
     * Redirect an anonymous visitor with the exact admitted destination and typed notice, replacing a foreign
     * destination with Dashboard.
     */
    it('keeps an anonymous visitor on the native Login journey with exact owned destination and typed notice', () => {
        const destination = '/USERS/DASHBOARD/?owner_main_q=equipment&locale=de#overview-owner';
        expect(frontendOverviewPageEntry({kind: 'anonymous', activeProfile: null}, destination)).toEqual({kind: 'redirect',
            url: '/users/login?next=' + encodeURIComponent(destination),
            notice: {kind: 'info', messageKey: 'auth.loginRequired'}});
        expect(frontendOverviewPageEntry({kind: 'anonymous', activeProfile: null}, 'https://outside.invalid')).toMatchObject({
            url: '/users/login?next=%2Fusers%2Fdashboard'});
    });
});

/**
 * Decode private Guest-link flash only for the exact committed context, without consuming flash or validating
 * the bearer URL itself.
 */
describe('committed guest-link document handoff', () => {
    const handoff = {context: 'committed-guest-context',
        personalLink: 'https://surveyor.example/guest/example/login/private-token'};

    /**
     * Return the supplied link for its matching context and withhold the same stored value after the context
     * changes.
     */
    it('discloses the existing private-link feedback only to its admitted committed context', () => {
        const stored = JSON.stringify(handoff);
        expect(readGuestLinkHandoff(stored, handoff.context)).toEqual(handoff);
        expect(readGuestLinkHandoff(stored, 'later-account-context')).toBeUndefined();
    });

    /**
     * Discard missing, legacy, malformed and wrong-shape flash values rather than infer link authority from
     * their contents.
     */
    it.each([undefined, handoff.personalLink, '{malformed',
        JSON.stringify({...handoff, personalLink: 123}), JSON.stringify({personalLink: handoff.personalLink})])
        ('discards unscoped or malformed flash data without admitting a private link: %j', value => {
            expect(readGuestLinkHandoff(value, handoff.context)).toBeUndefined();
        });
});

/**
 * Keep native identity entry outcomes distinct from generated API problem status and preserve the provider
 * handoff's confined return target.
 */
describe('native identity configuration presentation', () => {

    /**
     * Assert the listed disabled-local GET denials and POST denials without extending that finite matrix to
     * unrelated operations.
     */
    it('retains every native disabled-local GET and POST binding independently of API status', () => {
        for (const operation of ['forgot', 'reset', 'activate'] as const) {
            const entry = frontendIdentityPageEntry(operation, {localLoginEnabled: false, oidcEnabled: true});
            expect(entry).toEqual({kind: 'denied', status: 500, messageKey: 'auth.localLoginDisabled'});
        }
        for (const operation of ['login', 'register', 'forgot', 'reset'] as const) {
            expect(frontendIdentityPageEntry(operation, {localLoginEnabled: false, oidcEnabled: false}, undefined, 'POST'))
                .toEqual({kind: 'denied', status: 500, messageKey: 'auth.localLoginDisabled'});
        }
    });

    /**
     * Deny disabled explicit provider entry while retaining the local-independent Guest recovery POST
     * presentation.
     */
    it('denies a disabled OIDC entry while leaving guest recovery independent of local login', () => {
        const login = {localLoginEnabled: false, oidcEnabled: false};
        expect(frontendIdentityPageEntry('oidc', login)).toEqual({kind: 'denied', status: 500, messageKey: 'auth.oidcDisabled'});
        expect(frontendIdentityPageEntry('recovery', login, undefined, 'POST')).toEqual({kind: 'render'});
    });

    /**
     * Preserve the exact escaped provider return on native registration handoff while asserting the separate
     * authored LOCAL_LOGIN_DISABLED API problem.
     */
    it('keeps native presentation separate from the authored API 403 and preserves the exact provider return', () => {
        const next = '/packing/source/duplicate?eventId=parent&locale=de#details';
        const entry = frontendIdentityPageEntry('register', {localLoginEnabled: false, oidcEnabled: true}, next);
        expect(entry).toEqual({kind: 'redirect', url: `/users/oidc/login?next=${encodeURIComponent(next)}`, notice: null});
        for (const operation of ['login', 'register'] as const) {
            expect(frontendIdentityPageEntry(operation, {localLoginEnabled: false, oidcEnabled: false}, next))
                .toEqual({kind: 'denied', status: 403, messageKey: 'auth.localLoginDisabled'});
        }
        const problem = validatedProblemBody(new ApiProblem('LOCAL_LOGIN_DISABLED'), 'en');
        expect(problem).toMatchObject({status: 403, code: 'LOCAL_LOGIN_DISABLED', messageKey: 'api:errors.LOCAL_LOGIN_DISABLED'});
    });
});
