import {describe, expect, it} from 'vitest';
import type {SessionLike} from '../../src/types/PermissionTypes';
import type {Guest} from '../../src/backend/modules/database/entities/user/Guest';
import {getEntityPermissionQueryScope, isOwner} from '../../src/backend/modules/permissionEngine';
import {PERM} from '../../src/backend/modules/lib/permissions';
import {createProfileFixture, createUserFixture} from '../factories/unitEntityFactory';

const profileId = 'abcdef00-0000-4000-8000-000000000001';
const otherProfileId = 'abcdef00-0000-4000-8000-000000000002';
const account = createUserFixture({id: 1});
const accountProfile = createProfileFixture(account, {id: profileId});
const guest = Object.assign({} as Guest, {id: 'abcdef00-0000-4000-8000-000000000003', username: 'Guest', token: 'guest-token'});

describe('legacy permission comparison reference', () => {
    it.each([profileId.toUpperCase()])('compares owner UUID values synchronously for %s', ownerId => {

        // Letter case does not create another UUID or require Profile namespace retrieval.
        const session: SessionLike = {profile: accountProfile, auth: {user: account}};
        const owns = isOwner(session, ownerId);
        expect(owns).toBe(true);
    });

    it('does not confuse another Profile of the same account with the resource owner', () => {

        // One account can own several Profiles; resource ownership belongs to the selected one.
        const sibling = createProfileFixture(account, {id: otherProfileId});
        expect(isOwner({profile: sibling, auth: {user: account}}, profileId)).toBe(false);
    });

    it('keeps ownership available to a selected guest Profile', () => {
        expect(isOwner({profile: {id: profileId, guest}, auth: {guest}}, profileId)).toBe(true);
        expect(isOwner({}, profileId)).toBe(false);
    });

    it('activates ordinary account audiences through the active Profile', () => {

        // This is the old bitmask audience model; normalized account branches remain separate.
        const session: SessionLike = {profile: accountProfile, auth: {user: account}};
        expect(getEntityPermissionQueryScope(session, 'ACCESS_VIEW')).toEqual({profileId,
            audiences: ['public', 'authenticated', 'guest'], requiredMask: PERM.ACCESS_VIEW});
    });

    it('keeps a guest Profile in the public and guest audiences', () => {
        const session: SessionLike = {profile: {id: profileId, guest}, auth: {guest}};
        expect(getEntityPermissionQueryScope(session, 'ACCESS_VIEW')).toEqual({profileId,
            audiences: ['public', 'guest'], requiredMask: PERM.ACCESS_VIEW});
    });

    it('does not infer active Profile audiences from an account session alone', () => {
        expect(getEntityPermissionQueryScope({auth: {user: account}}, 'ACCESS_VIEW')).toEqual({profileId: null,
            audiences: ['public'], requiredMask: PERM.ACCESS_VIEW});
    });

    it('retains a detached Profile identity without inventing account or guest audiences', () => {
        expect(getEntityPermissionQueryScope({profile: {id: profileId}}, 'ACCESS_VIEW')).toEqual({profileId,
            audiences: ['public'], requiredMask: PERM.ACCESS_VIEW});
    });
});
