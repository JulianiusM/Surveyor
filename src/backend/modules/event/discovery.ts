import type {PermissionConnectionPresentation} from '../../../types/PermissionAssociationTypes';
import type {SessionLike} from '../../../types/PermissionTypes';
import {getPermissionEventConnectionChoiceIds, readPermissionConnection} from '../database/services/EntityAdminService';
import {APIError} from '../lib/errors';
import {withPermissionQueryOnManager} from '../permissions/evaluator';
import {withPermissionActorRead} from '../permissions/reading';

/** Search the finite CN01 connection context without requiring ordinary Event Read.
 * This bounded source primitive supplies neither the legacy calendar cursor nor a public wire protocol.
 * P7's selector owner composes its calendar/creation workflows separately, using only permitted metadata. */
export function readPermissionEventConnectionChoices(session: SessionLike, term = '', limit = 25): Promise<readonly PermissionConnectionPresentation[]> {
    if (typeof term !== 'string' || term.length > 200 || !Number.isSafeInteger(limit) || limit < 1 || limit > 25) {
        throw new APIError('Invalid connection search', {}, 400);
    }
    const search = term.trim();
    return withPermissionActorRead(session, async (manager, recipient) => {
        // A connection workflow admits a controlled Profile and its own Uses; ordinary page entry is a separate context.
        if (!recipient.profileId) throw new APIError('A controlled Profile is required for connection selection', {}, 401);
        const result = await withPermissionQueryOnManager(manager, {resourceType: 'event', recipient, context: 'connection', requiredPairs: [
            {capability: 'connections.read', responsibility: 'use'}, {capability: 'connections.manage', responsibility: 'use'}]},
        () => {}, async function readConnectionChoices(query) {
            // SQL admits both actual connection Uses before title matching or LIMIT; no losing/hidden source becomes a placeholder.
            const choices: PermissionConnectionPresentation[] = [];
            for (const row of await getPermissionEventConnectionChoiceIds(query, search, limit)) {
                const resource = {resourceType: 'event' as const, resourceId: row.id};
                const connection = await readPermissionConnection(manager, resource);
                choices.push({resource, title: connection.title, ownerName: connection.ownerName, event: null});
            }
            return choices;
        });
        if (result.status !== 'complete') throw new APIError('Connection source unavailable', {}, 503);
        return result.value;
    });
}
