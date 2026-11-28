/**
 * Owns information-limited description and roster projections for prepared permission readers.
 * An already admitted source context supplies independent description Read, while verified own/
 * owner/counterpart relationships can preserve specific roster identities without full roster Read.
 * Denied descriptions are omitted rather than converted into editable empty values, and hidden
 * roster counts measure distinct Profiles. Projection never changes canonical capacity, occupancy
 * or calculation inputs used by the feature.
 */

import type {PermissionDescriptionProjection, PermissionParticipantProjection, PermissionParticipantSource, PermissionReadContext} from '../../../../types/server/PermissionTypes';

import {APIError} from '../../lib/errors';
import {isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {permissionReadAllows} from '../reading/reading';

/**
 * Project a supplied description only when the already admitted read context contains independent description Use.
 * Denied information returns an empty object, preserving omission rather than an editable null.
 * Allowed absent values become description:null. The context must come from the source's own
 * read boundary; action permission or this helper alone cannot supply resource entry authority.
 */
export function projectPermissionDescription(context: PermissionReadContext,
    description: string | null | undefined): PermissionDescriptionProjection {

    // A denied value must not become null, a hidden control value or an edit-token input.
    if (!permissionReadAllows(context, {capability: 'description.read', responsibility: 'use'})) return {};
    return {description: description ?? null};
}

/**
 * Project supplied actual roster rows using full Read or verified own/counterpart relationship visibility.
 * viewerProfileId identifies the caller's own rows; sourceVisibleProfileIds must come from verified
 * source relationships. Validate every source Profile UUID, preserving original visible values/order
 * and counting distinct hidden Profiles rather than assignments or names. Invalid source identity
 * throws APIError 503. The projection does not alter canonical occupancy, capacity or calculations.
 */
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
