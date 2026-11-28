/**
 * Records deliberate legacy bitmask ownership and query-audience behavior as a comparison reference during permission
 * rework.
 * Scalar account/Profile/Guest fixtures distinguish logical UUID equality, selected-Profile ownership and
 * account-versus-guest audience composition.
 * An account without an active Profile cannot borrow Profile audiences, while detached Profile identity remains
 * visible without invented account membership.
 * These pure calls preserve the old model's semantics; they do not activate or redefine normalized catalogue
 * inheritance or current database authorization.
 */

import {describe, expect, it} from 'vitest';
import type {SessionLike} from '../../src/types/server/PermissionTypes';
import type {Guest} from '../../src/backend/modules/database/entities/user/Guest';
import {predecessorQueryScope as getEntityPermissionQueryScope, isPredecessorOwner as isOwner} from '../fixtures/permissions/predecessorScope';
import {PERM} from '../../src/backend/modules/lib/permissions';
import {createProfileFixture, createUserFixture} from '../factories/unitEntityFactory';

const profileId = 'abcdef00-0000-4000-8000-000000000001';
const otherProfileId = 'abcdef00-0000-4000-8000-000000000002';
const account = createUserFixture({id: 1});
const accountProfile = createProfileFixture(account, {id: profileId});
const guest = Object.assign({} as Guest, {id: 'abcdef00-0000-4000-8000-000000000003', username: 'Guest', token: 'guest-token'});

/**
 * Inspect the historical owner predicate and discovery-audience projection using explicit scalar Session relations.
 * The selected Profile determines ownership and extra audiences; an account alone, a sibling Profile and a detached Profile retain distinct outcomes.
 * These pure comparison cases establish neither current identity control nor database permission evaluation or normalized permission inheritance.
 */
describe('legacy permission comparison reference', () => {

    /**
     * Pass the single declared uppercase owner spelling alongside the fixture account and its selected Profile.
     * Require synchronous true from the actual UUID-aware owner predicate without resolving another Profile or rewriting the input.
     * This comparison consumes supplied identity facts only; it does not establish persisted ownership or current account control.
     */
    it.each([profileId.toUpperCase()])('compares owner UUID values synchronously for %s', ownerId => {

        // Letter case does not create another UUID or require Profile namespace retrieval.
        const session: SessionLike = {profile: accountProfile, auth: {user: account}};
        const owns = isOwner(session, ownerId);
        expect(owns).toBe(true);
    });

    /**
     * Build a second selected Profile for the very same fixture account while retaining the first Profile as the resource owner.
     * Require false from the actual owner predicate because account membership cannot substitute one Profile for another.
     * Both Profiles are plain unit projections; no namespace lookup or stored relationship is created.
     */
    it('does not confuse another Profile of the same account with the resource owner', () => {

        // One account can own several Profiles; resource ownership belongs to the selected one.
        const sibling = createProfileFixture(account, {id: otherProfileId});
        expect(isOwner({profile: sibling, auth: {user: account}}, profileId)).toBe(false);
    });

    /**
     * Supply the explicit owner Profile with its Guest relation and require the actual owner predicate to return true.
     * Contrast an empty Session, which has no selected Profile and must return false for the same owner identity.
     * The scalar equality check neither loads Guest credentials nor substitutes an administrator grant for ownership.
     */
    it('keeps ownership available to a selected guest Profile', () => {
        expect(isOwner({profile: {id: profileId, guest}, auth: {guest}}, profileId)).toBe(true);

        // Check missing selected identity separately from the positive Guest owner comparison.
        expect(isOwner({}, profileId)).toBe(false);
    });

    /**
     * Supply the fixture selected Profile with its account relation and ask the real discovery scope owner for ACCESS_VIEW.
     * Require the exact Profile identity, declared mask and legacy public/authenticated/guest audience sequence.
     * The legacy guest channel deliberately includes accounts; this necessary-bit query scope is not a complete authorization result.
     */
    it('activates ordinary account audiences through the active Profile', () => {

        // This is the old bitmask audience model; normalized account branches remain separate.
        const session: SessionLike = {profile: accountProfile, auth: {user: account}};
        expect(getEntityPermissionQueryScope(session, 'ACCESS_VIEW')).toEqual({profileId,
            audiences: ['public', 'authenticated', 'guest'], requiredMask: PERM.ACCESS_VIEW});
    });

    /**
     * Supply a selected Guest Profile with the explicit Guest relation and request the actual ACCESS_VIEW discovery scope.
     * Require the literal public/guest audience sequence, selected Profile ID and declared mask, with no authenticated channel.
     * No persisted participation, credential validity or complete resource permission is inferred by this pure scope projection.
     */
    it('keeps a guest Profile in the public and guest audiences', () => {
        const session: SessionLike = {profile: {id: profileId, guest}, auth: {guest}};
        expect(getEntityPermissionQueryScope(session, 'ACCESS_VIEW')).toEqual({profileId,
            audiences: ['public', 'guest'], requiredMask: PERM.ACCESS_VIEW});
    });

    /**
     * Supply the fixture account in Session authentication while deliberately omitting a selected Profile.
     * Require null Profile scope and only the public audience under the exact ACCESS_VIEW mask.
     * The actual legacy scope owner must not borrow Profile audience relations from the account-only input; no database read is involved.
     */
    it('does not infer active Profile audiences from an account session alone', () => {
        expect(getEntityPermissionQueryScope({auth: {user: account}}, 'ACCESS_VIEW')).toEqual({profileId: null,
            audiences: ['public'], requiredMask: PERM.ACCESS_VIEW});
    });

    /**
     * Supply an explicit selected Profile ID without either an account or Guest relation.
     * Require that same Profile scope and the public audience only, retaining the declared ACCESS_VIEW mask.
     * Keeping identity in this discovery projection must not manufacture an account/Guest branch, stored participation or effective grant.
     */
    it('retains a detached Profile identity without inventing account or guest audiences', () => {
        expect(getEntityPermissionQueryScope({profile: {id: profileId}}, 'ACCESS_VIEW')).toEqual({profileId,
            audiences: ['public'], requiredMask: PERM.ACCESS_VIEW});
    });
});
