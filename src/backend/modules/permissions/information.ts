/** Project independently permitted descriptions and actual roster identities without changing canonical calculation inputs. */

import type {
    PermissionDescriptionProjection, PermissionParticipantProjection, PermissionParticipantSource,
    PermissionReadContext,
} from '../../../types/PermissionTypes';

import {APIError} from '../lib/apiError';
import {isUuidIdentity, sameUuid, uuidKey} from '../lib/util';
import {permissionReadAllows} from './reading';

/** Omit unreadable root descriptions before constructing a DTO or browser snapshot.
 * This helper supplies no entry context: the source owner must already have admitted the resource. */
export function projectPermissionDescription(context: PermissionReadContext,
    description: string | null | undefined): PermissionDescriptionProjection {

    // A denied value must not become null, a hidden control value or an edit-token input.
    if (!permissionReadAllows(context, {capability: 'description.read', responsibility: 'use'})) return {};
    return {description: description ?? null};
}

/** Project one actual roster without changing canonical occupancy, capacity or calculation inputs.
 * Additional identities must come from the source owner's verified own/owner/counterpart relationships,
 * never from submitted IDs or another resource. This is not a global hidden-resource counter. */
export function projectPermissionParticipants<Row>(rows: readonly PermissionParticipantSource<Row>[],
    viewerProfileId: string | null, mayReadAll: boolean,
    sourceVisibleProfileIds: readonly string[] = []): PermissionParticipantProjection<Row> {
    const additional = new Set<string>();
    for (const profileId of sourceVisibleProfileIds) {
        if (!isUuidIdentity(profileId)) throw new APIError('Participant source unavailable', {}, 503);
        additional.add(uuidKey(profileId));
    }
    const visible: Row[] = [];
    const hidden = new Set<string>();

    // Select permitted relationship rows first, then count distinct remaining Profiles. Neither name
    // collisions nor duplicate assignments may change the omission count or expose a hidden identity.
    for (const row of rows) {
        if (!isUuidIdentity(row.profileId)) throw new APIError('Participant source unavailable', {}, 503);
        const key = uuidKey(row.profileId);
        if (mayReadAll || sameUuid(row.profileId, viewerProfileId) || additional.has(key)) visible.push(row.value);
        else hidden.add(key);
    }
    return {rows: visible, hiddenCount: hidden.size};
}
