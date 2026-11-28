/**
 * Exercises pure identity-name, persisted-owner and guest-migration-token guards used by account/Profile workflows.
 * Unicode examples preserve exact entered text and complete code points while distinguishing provider display
 * projection from admission of existing names.
 * Current Profile ownership uses UUID value equality for guests while capability tokens remain exact and expire at the
 * current instant.
 * A restored fake clock isolates expiry checks; no account, Profile, migration, Session or mailbox is persisted by
 * this suite.
 */

import type {TestLocalRegistrationNames} from '../../src/types/tests/TestIdentityTypes';
import {afterEach, describe, expect, it, vi} from 'vitest';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {
    requireCurrentMigrationToken,
    requireCurrentProfileOwner
} from '../../src/backend/modules/identity/profiles/lifecycle';
import {
    requireIdentityName,
    requireLocalRegistrationNames
} from '../../src/backend/modules/identity/validation';
import {
    projectProviderDisplayName
} from '../../src/backend/modules/identity/authentication/oidcProvisioning';

/** Restore wall-clock behavior after the expiry guard case, even when its assertions reject. */
afterEach(() => vi.useRealTimers());

/** Check local registration's shared Unicode name bound and its established private validation-error shape. */
describe('local registration name admission', () => {

    /**
     * Admit fifty complete astral code points unchanged and reject either overlong registration name without
     * echoing input.
     */
    it('counts Unicode code points through the authored schema without changing entered text', () => {
        const names = ['😀'.repeat(50), '😀'.repeat(50)] as TestLocalRegistrationNames;
        expect(() => requireLocalRegistrationNames(...names)).not.toThrow();
        expect(names).toEqual(['😀'.repeat(50), '😀'.repeat(50)]);
        for (const names of [['u'.repeat(51), 'Display name'], ['username', '😀'.repeat(51)]]) {
            expect(() => requireLocalRegistrationNames(...names as TestLocalRegistrationNames))
                .toThrowError(expect.objectContaining({name: 'ValidationError', cause: 'VALIDATION_FAILED', data: {}}));
        }
    });
});

/**
 * Distinguish exact-name admission from the bounded prefix projection used only when provisioning provider
 * display names.
 */
describe('shared stored identity names', () => {

    /**
     * Preserve whitespace and composed/decomposed spelling while rejecting missing, empty or overlong names
     * through the shared problem code.
     */
    it('admits the same complete Unicode names without trimming or normalization', () => {
        for (const name of ['😀'.repeat(50), 'a'.repeat(50), 'é', 'e\u0301', '  Name cafe\u0301  ']) {
            expect(() => requireIdentityName(name)).not.toThrow();
        }
        for (const name of ['😀'.repeat(51), 'a'.repeat(51), '', null, undefined]) {
            expect(() => requireIdentityName(name)).toThrowError(expect.objectContaining({code: 'VALIDATION_FAILED'}));
        }
    });

    /**
     * Keep the exact fifty-code-point prefix, including a combining mark, and avoid splitting astral characters
     * when truncating a new provider label.
     */
    it('projects only a new provider display name at complete code-point boundaries', () => {
        const exact = '😀'.repeat(48) + 'e\u0301';
        expect(projectProviderDisplayName(exact)).toBe(exact);
        expect(projectProviderDisplayName(exact + ' omitted')).toBe(exact);
        expect(projectProviderDisplayName('  Provider display  ')).toBe('  Provider display  ');
        expect(projectProviderDisplayName('😀'.repeat(51))).toBe('😀'.repeat(50));
    });
});

/**
 * Exercise current-owner and current-capability guards directly on supplied Profile facts, without proving
 * database locks or transfer completion.
 */
describe('current profile migration admission', () => {

    /**
     * Accept the current numeric account owner, then reject the same captured actor after transfer or
     * disappearance of the supplied Profile.
     */
    it('requires the captured principal to remain the persisted profile owner', () => {
        const profile = {id: '00000000-0000-4000-8000-000000000001', userId: 12} as Profile;
        const actor = {auth: {user: {id: 12}}, profile};
        expect(() => requireCurrentProfileOwner(profile, actor)).not.toThrow();
        profile.userId = 34;
        expect(() => requireCurrentProfileOwner(profile, actor)).toThrowError(expect.objectContaining({code: 'SESSION_CONTEXT_CHANGED'}));
        expect(() => requireCurrentProfileOwner(null, actor)).toThrowError(expect.objectContaining({code: 'SESSION_CONTEXT_CHANGED'}));
    });

    /**
     * Compare Guest UUID values without case sensitivity while preserving case-sensitive token matching and
     * rejecting detached Guest ownership.
     */
    it('normalizes guest UUID identity while retaining the exact migration capability', () => {
        const guestId = 'abcdef01-0000-4000-8000-000000000001';
        const profile = {guestId: guestId.toUpperCase(), migrationToken: 'CaseSensitive',
            migrationTokenExpiration: new Date(Date.now() + 60_000)} as Profile;
        expect(() => requireCurrentProfileOwner(profile, {auth: {guest: {id: guestId}}})).not.toThrow();
        expect(() => requireCurrentMigrationToken(profile, 'CaseSensitive')).not.toThrow();
        expect(() => requireCurrentMigrationToken(profile, 'casesensitive')).toThrowError(expect.objectContaining({cause: 'TOKEN_INVALID'}));
        profile.guestId = undefined;
        expect(() => requireCurrentProfileOwner(profile, {auth: {guest: {id: guestId}}})).toThrow();
    });

    /**
     * Admit a token one millisecond before expiry, reject it at the boundary, and reject its later removal
     * despite a refreshed expiry.
     */
    it('rejects expiration at the current instant and token removal after admission', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-10-28T10:00:00Z'));
        const profile = {migrationToken: 'current', migrationTokenExpiration: new Date(Date.now() + 1)} as Profile;
        expect(() => requireCurrentMigrationToken(profile, 'current')).not.toThrow();
        vi.advanceTimersByTime(1);
        expect(() => requireCurrentMigrationToken(profile, 'current')).toThrowError(expect.objectContaining({cause: 'TOKEN_INVALID'}));
        profile.migrationTokenExpiration = new Date(Date.now() + 60_000);
        profile.migrationToken = null;
        expect(() => requireCurrentMigrationToken(profile, 'current')).toThrowError(expect.objectContaining({cause: 'TOKEN_INVALID'}));
    });
});
