/**
 * Selects saved Profiles for full-account login and explicit Profile switching.
 * Default choice uses a copied roster ordered by creation time, preferring its saved default before
 * the oldest fallback. Explicit selection must resolve to the admitted User's actual Profile through
 * UserService. This owner changes no roster/default or Session state; controllers retain generation
 * checks, transition callbacks, persistence and committed identity adoption. Guest selection remains separate.
 */

import type {EntityManager} from 'typeorm';
import type {SessionLike} from '../../../../types/server/PermissionTypes';
import {Profile} from '../../database/entities/user/Profile';
import * as userService from '../../database/services/UserService';
import {ExpectedError} from '../../lib/errors';

/**
 * Select a Profile from the supplied saved roster without changing its order or defaults.
 * Sort a copy by creation time, prefer the earliest saved explicit default, then fall back to the oldest
 * Profile when none is marked. An empty roster yields undefined; this selection does not prove that
 * the caller owns the roster or persist a replacement default.
 */
export function getDefaultProfile(profiles: Profile[]) {
    const sortedProfiles = profiles.toSorted((a, b) => a.track.createdAt.getTime() - b.track.createdAt.getTime());
    let profile = sortedProfiles.find(p => p.defaultForOwner);

    // An owner without an explicit default retains its oldest saved profile.
    profile ??= sortedProfiles[0];
    return profile;
}

/**
 * Resolve an actual Profile owned by the Session's full account in the optional manager scope.
 * Reject Guest/anonymous selection. An explicit profileId must belong to that User; otherwise choose
 * the saved default/oldest owned Profile and reject an empty roster. Return source evidence without
 * mutating Session identity; the controller retains transition callbacks, persistence and adoption.
 */
export async function selectAccountProfile(session: SessionLike, profileId?: string, manager?: EntityManager) {

    // Guest profiles belong to a separate identity and cannot use account profile
    // selection. A submitted identifier must belong to this account in the DB.
    if (!session.auth?.user) {
        throw new ExpectedError("Not logged in as user!", "error", 401);
    }

    let profile;
    if (profileId) {
        profile = await userService.getProfileById(profileId, manager);
        if (profile?.userId !== session.auth.user.id) {
            throw new ExpectedError("Invalid profile id", "error", 400, {}, {cause: 'PROFILE_SELECTION_INVALID'});
        }
    } else {
        const profiles = await userService.getProfilesForUser(session.auth.user.id, manager);
        if (profiles.length > 0) {
            profile = getDefaultProfile(profiles);
        } else {
            throw new ExpectedError("Invalid profile id", "error", 400, {}, {cause: 'PROFILE_SELECTION_INVALID'});
        }
    }
    return profile;
}
