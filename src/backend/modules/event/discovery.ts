/** Prepare title-only Event connection choices and actual selector output on one admitted source snapshot.
 * Connection Uses never authorize private calendar, description, archive or deadline filters. */

import type {EntityManager} from 'typeorm';
import type {PermissionConnectionPresentation, PermissionConnectionPosition, PermissionRecipient, SessionLike} from '../../../types/PermissionTypes';
import type {components} from '../../../types/api/v1';
import {getPermissionEventConnectionChoiceIds, readPermissionConnection} from '../database/services/EntityAdminService';
import {resolveRootIdentityIds} from '../database/services/EntityLifecycleService';
import {APIError} from '../lib/apiError';
import {isUuidIdentity, uuidKey} from '../lib/util';
import {withPermissionQueryOnManager} from '../permissions/evaluator';
import {withPermissionActorRead} from '../permissions/reading';
import {encodeEventCursor, decodeEventCursor} from './linkage';
import {presentEventPickerOption, presentEventPickerOptions} from './presentation';

const connectionPairs = [
    {capability: 'connections.read', responsibility: 'use'},
    {capability: 'connections.manage', responsibility: 'use'},
] as const;

/** Capture bounded scalar search before actor admission can yield. */
function captureSearch(term: unknown, limit: number): string {
    if (typeof term !== 'string' || term.length > 200 || !Number.isSafeInteger(limit) || limit < 1 || limit > 25) {
        throw new APIError('Invalid connection search', {}, 400);
    }
    return term.trim();
}

/** Query complete connection authority before title matching, selected resolution, seek or LIMIT. */
async function connectionChoices(manager: EntityManager, recipient: PermissionRecipient, search: string, limit: number,
    position?: PermissionConnectionPosition, selectedId?: string): Promise<PermissionConnectionPresentation[]> {
    if (!recipient.profileId) throw new APIError('A controlled Profile is required for connection selection', {}, 401);
    const result = await withPermissionQueryOnManager(manager, {resourceType: 'event', recipient,
        context: 'connection', requiredPairs: connectionPairs}, query => {
        if (selectedId) query.where({id: selectedId});
    }, async function readConnectionChoices(query) {

        // Only independently admitted ids reach minimal connection projection. This query owner also
        // resolves selected ids without a title filter; no hidden source becomes a placeholder.
        const choices: PermissionConnectionPresentation[] = [];
        for (const row of await getPermissionEventConnectionChoiceIds(query, search, limit, position)) {
            const resource = {resourceType: 'event' as const, resourceId: row.id};
            const connection = await readPermissionConnection(manager, resource);
            choices.push({resource, title: connection.title, ownerName: connection.ownerName, event: null});
        }
        return choices;
    });
    if (result.status !== 'complete') throw new APIError('Connection source unavailable', {}, 503);
    return result.value;
}

/** Retain the existing bounded internal connection context without requiring ordinary Event Read. */
export function readPermissionEventConnectionChoices(session: SessionLike, term = '', limit = 25): Promise<readonly PermissionConnectionPresentation[]> {
    const search = captureSearch(term, limit);
    return withPermissionActorRead(session, (manager, recipient) => connectionChoices(manager, recipient, search, limit));
}

/** Prepare the actual selector with public title/id paging and independently resolved selected context.
 * Unsupported private filters are rejected rather than applied or silently ignored. */
export function readPermissionEventPickerOptions(query: unknown, session: SessionLike): Promise<components['schemas']['EventPickerOptions']> {
    if (!query || typeof query !== 'object' || Array.isArray(query)) throw new APIError('Invalid connection search', {}, 400);
    const input = {...query} as Record<string, unknown>;
    const search = captureSearch(input.q ?? '', 25);
    if (Object.keys(input).some(key => !['q', 'from', 'to', 'period', 'archive', 'deadline', 'cursor', 'selectedId'].includes(key))
        || input.from !== undefined || input.to !== undefined
        || ['period', 'archive', 'deadline'].some(key => input[key] !== undefined && input[key] !== 'all')
        || input.cursor !== undefined && (typeof input.cursor !== 'string' || input.cursor.length > 2048)
        || input.selectedId !== undefined && !isUuidIdentity(input.selectedId)) {
        throw new APIError('Connection search supports title filters only', {}, 400);
    }
    const cursor = input.cursor as string | undefined;
    const selectedId = input.selectedId ? uuidKey(input.selectedId as string) : undefined;
    return withPermissionActorRead(session, async function readPickerOptions(manager, recipient) {

        // Reuse the existing authenticated cursor envelope with a distinct actor/search/source scope.
        // No calendar, description or archive input enters this public title/id seek position.
        const scope = JSON.stringify({source: 'permission-connection-title', profileId: recipient.profileId, q: search});
        const position = cursor ? decodeEventCursor<PermissionConnectionPosition>(cursor, scope) : undefined;
        if (position && (!isUuidIdentity(position.id) || typeof position.title !== 'string')) {
            throw new APIError('Invalid connection search cursor', {}, 400);
        }
        const choices = await connectionChoices(manager, recipient, search, 26, position);
        const page = choices.slice(0, 25);
        const last = page.at(-1);
        const nextCursor = choices.length > 25 && last
            ? encodeEventCursor<PermissionConnectionPosition>({id: last.resource.resourceId, title: last.title}, scope) : null;
        const physicalSelected = selectedId ? (await resolveRootIdentityIds(manager, 'event', [selectedId]))[0] : undefined;
        const selected = physicalSelected ? (await connectionChoices(manager, recipient, '', 1, undefined, physicalSelected))[0] : undefined;

        // Live calendar selectors share this actual wire owner. Limited connection output emits only
        // its admitted title/id metadata and advertises its real supported filter context.
        return presentEventPickerOptions(page.map(choice => presentEventPickerOption({id: choice.resource.resourceId, title: choice.title})),
            selected ? presentEventPickerOption({id: selected.resource.resourceId, title: selected.title}) : null,
            nextCursor, false);
    });
}
