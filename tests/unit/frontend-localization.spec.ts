/**
 * Exercises the single browser/server translator against generated language/message contracts and authored catalogs.
 * Cases protect independent request locale, regional fallback, complete plurals, Profile completion wording and
 * rich-node versus plain-notice admission.
 * Literal user text must remain uninterpreted, while malformed runtime keys/parameters and option injection are
 * rejected by production guards.
 * These are actual translator calls without a mounted component, mail transport or mutable locale singleton; catalog
 * discovery is shared rather than copied into a test translator.
 */

import type {TestFrontendLocalizationRich, TestFrontendLocalizationCall} from '../../src/types/tests/TestFrontendTypes';
import {describe, expect, it} from 'vitest';
import {
    assertRichMessageNodes, createTranslator, isPlainMessageKey, localeManifest, resolveLocale,
} from '../../src/common/localization/translator';

/** Exercise the actual shared translator with independent locale contexts and generated runtime contracts. */
describe('shared request-bound localization', () => {

    /** Compare retained completion keys in two catalogs without driving their Profile/account workflows. */
    it('declares and independently translates every retained Profile workflow completion in English and German', () => {
        const english = createTranslator('en');
        const german = createTranslator('de');
        expect(english.t('auth.activated')).toBe('Account successfully activated');
        expect(english.t('auth.logoutDone')).toBe('Logout successful');
        for (const key of [
            'profile.migrationCompleted', 'profile.migrationCompletedAccountDeleted', 'profile.migrationCompletedGuestDeleted',
            'profile.deactivationCompleted', 'profile.deactivationCompletedAccountDeleted', 'profile.deactivationCompletedGuestDeleted',
            'profile.accountDeleted',
        ] as const) {
            expect(isPlainMessageKey(key), key).toBe(true);
            expect(english.t(key), key).not.toBe(key);
            expect(german.t(key), key).not.toBe(key);
            expect(english.t(key).length, key).toBeGreaterThan(0);
            expect(german.t(key).length, key).toBeGreaterThan(0);
            expect(german.t(key), key).not.toBe(english.t(key));
        }
    });

    /** Validate named rich nodes and deliberately cross the runtime boundary with plain keys or bad parameters. */
    it('requires declared nodes and prevents node messages from becoming plain notices', () => {
        expect(isPlainMessageKey('common.save')).toBe(true);
        expect(isPlainMessageKey('activity.recommendations.scheduleHint')).toBe(false);
        expect(() => assertRichMessageNodes('activity.recommendations.scheduleHint', ['add'])).not.toThrow();
        expect(() => assertRichMessageNodes('activity.recommendations.scheduleHint', [])).toThrow('nodes differ');
        expect(() => assertRichMessageNodes('activity.recommendations.scheduleHint', ['add', 'other'])).toThrow('nodes differ');
        expect(() => assertRichMessageNodes('activity.progressIncomplete', ['assigned', 'assigned'])).toThrow('nodes differ');
        const rich = createTranslator('en').rich as TestFrontendLocalizationRich;
        expect(() => rich('common.save', {})).toThrow('no authored nodes');
        expect(() => rich('activity.progressComplete', {assigned: '{done}', required: 2})).toThrow('Invalid translation parameter');
    });

    /** Inspect shared manifest languages and resolve supported regional, unsupported and malformed hints. */
    it('discovers the same frontend languages for browser and server and resolves regional fallback', () => {
        expect(localeManifest.map(locale => locale.locale)).toEqual(expect.arrayContaining(['de', 'en']));
        expect(resolveLocale('DE-de')).toBe('de');
        expect(resolveLocale('en-GB')).toBe('en');
        expect(resolveLocale('de-Qaaa')).toBe('en');
        expect(resolveLocale('zz-ZZ')).toBe('en');
        expect(resolveLocale('invalid locale')).toBe('en');
    });

    /**
     * Interleave fixed translation contexts and an API message without changing a global locale or sending
     * mail.
     */
    it('keeps concurrent request and email translations bound to their own locale', async () => {
        const english = createTranslator('en');
        const german = createTranslator('de');
        const values = await Promise.all([Promise.resolve().then(() => english.t('common.save')),
        Promise.resolve().then(() => german.t('common.save')),
        Promise.resolve().then(() => english.t('api:errors.FORBIDDEN'))]);
        expect(values).toEqual(['Save', 'Speichern', 'You do not have permission for this action.']);
        expect(german.t('api:errors.PACKING_ITEM_FULL', {itemId: 'd506d78a-e2d7-4be9-bc95-04d83bbd22ec'}))
            .toBe('Für diesen Gegenstand liegen bereits genügend Zusagen vor.');
    });

    /** Compare singular/plural values and fallback grammar while preserving the established English caption. */
    it('selects complete plural forms using the resolved catalog language', () => {
        expect(createTranslator('de').t('packing.placeCount', {count: 1})).toBe('1 Platz');
        expect(createTranslator('de').t('packing.placeCount', {count: 0})).toBe('0 Plätze');
        expect(createTranslator('zz-ZZ').t('packing.placeCount', {count: 21})).toBe('21 places');
        expect(createTranslator('de').t('overview.matching', {count: 1})).toBe('1 passender Eintrag');
        expect(createTranslator('de').t('overview.matching', {count: 2})).toBe('2 passende Einträge');

        // Preserve the native English overview caption while other localized messages
        // continue selecting their complete cardinal forms from the same catalog owner.
        expect(createTranslator('en').t('overview.matching', {count: 1})).toBe('1 matching entities');
    });

    /** Interpolate markup-like scalar text literally so translation does not reinterpret or escape caller text. */
    it('leaves user text uninterpreted and never returns HTML-escaped plain text', () => {
        const {t} = createTranslator('en');
        const name = '<img src=x> {{count}} $t(common.save) {helpLink} & "guest"';
        expect(t('app.activeProfile', {name})).toBe(`Active profile: ${name}`);
    });

    /**
     * Cast past static typing to reject unknown keys, missing/wrong parameters and injected translation
     * options.
     */
    it('rejects malformed JavaScript callers and prevents translation option injection', () => {
        const {t} = createTranslator('de');
        const call = t as TestFrontendLocalizationCall;
        expect(() => call('missing.key')).toThrow('Unknown translation key');
        expect(() => call('app.activeProfile')).toThrow('Missing translation parameter');
        expect(() => call('packing.placeCount', {count: '1'})).toThrow('Invalid translation parameter');
        expect(() => call('packing.placeCount', {count: NaN})).toThrow('Invalid translation parameter');
        expect(() => call('app.activeProfile', {name: 'Guest', lng: 'en'})).toThrow('Unknown translation parameter');
    });
});
