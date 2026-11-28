/**
 * Prepares authorized Event connection choices for the shared permission selectors.
 * The shared actor/snapshot and query owners require a controlled Profile and conjoin both mandatory
 * connection Uses with captured candidate scope before executing bounded title/identity result queries.
 * Return bounded title/identity context without treating connection authority as ordinary Event Read.
 * Reject unsupported date, description,
 * archive or deadline filtering; independently resolve an already selected Event on that same source.
 * The existing shared selector presenter owns wire shape and linkage owns cursor envelopes. These
 * functions activate no route, create no relationship and disclose no private calendar or participant data.
 * Inventory separately admits one Event's actual connections and qualifies each ordinary Open independently.
 */


import type {EventPickerOptionsContract, NormalizedPermissionEventConnectionInventoryContract,
    NormalizedPermissionEventConnectionInventoryQueryContract} from '../../../../types/shared/ApiSchemas';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {PermissionChildSettingsEvent} from '../../../../types/server/EventTypes';
import type {ArchiveReference} from '../../../../types/server/ArchiveTypes';
import type {EntityBase} from '../../../../types/server/UserTypes';
import type {EntityManager} from 'typeorm';
import type {PermissionConnectionPresentation, PermissionConnectionPosition, PermissionReadContext, PermissionRecipient, SessionLike} from '../../../../types/server/PermissionTypes';

import {getPermissionEventConnectionChoiceIds, readPermissionConnection, readPermissionConnections} from '../../database/services/permissions/EntityAdminService';
import {readEventConnectionChildPage, resolveRootIdentityIds} from '../../database/services/EntityLifecycleService';
import {getEventById} from '../../database/services/event/EventService';
import {APIError} from '../../lib/errors';
import {canonicalUuid, isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {getPreparedPermissionBatchOnManager, withPermissionQueryOnManager} from '../../permissions/evaluation/evaluator';
import {preparedPermissionsAllow} from '../../permissions/evaluation/compilation';
import {readPermissionSourceContext, withPermissionActorRead} from '../../permissions/reading/reading';
import {encodeEventCursor, decodeEventCursor, readEventConnectionAuthority} from '../linkage';
import {presentEventPickerOption, presentEventPickerOptions} from './presentation';

const connectionPairs = [
    {capability: 'connections.read', responsibility: 'use'},
    {capability: 'connections.manage', responsibility: 'use'},
] as const;

const connectionInventoryPageSize = 24;

/** Read parent calendar and appearance context only under independent Event Read. */
export async function readPermissionChildReadableEvent(manager: EntityManager, root: EntityBase, context: PermissionReadContext) {
    if (!root.eventId) return null;
    try {
        const parent = await readPermissionSourceContext(manager, {resourceType: 'event', resourceId: root.eventId}, context.recipient);
        return await getEventById(parent.resource.resourceId, manager);
    } catch (error) {
        if (error instanceof APIError && error.status === 403) return null;
        throw error;
    }
}

/** Supply the current child Settings comparison with the applicable Event or minimal connection fields. */
export async function readPermissionChildSettingsEvent(manager: EntityManager, root: EntityBase, context: PermissionReadContext,
    mayManageConnection: boolean): Promise<PermissionChildSettingsEvent> {
    const parent = await readPermissionChildReadableEvent(manager, root, context);
    if (parent) return {currentEvent: {id: parent.id, title: parent.title, startDate: parent.startDate, endDate: parent.endDate,
        url: '/event/' + encodeURIComponent(parent.id)}, parentReadable: true};

    // Connection Read may provide comparison identity and title independently from ordinary Event Read.
    const connection = root.eventId && mayManageConnection ? await readPermissionConnection(manager, context.resource) : null;
    return {currentEvent: connection?.eventId ? {id: connection.eventId, title: connection.eventTitle,
        startDate: null, endDate: null, url: null} : null, parentReadable: !root.eventId};
}

/**
 * Deliver one held page of an Event's actual connections without ordinary Event or child Read.
 * The Event's connection Read establishes the mandatory related child access. Independent child
 * Read is queried only for the Open affordance, with no child business records or counts loaded.
 */
export function readPermissionEventConnectionInventory(eventId: string, input: NormalizedPermissionEventConnectionInventoryQueryContract,
    admission: ApiSessionAdmissionEvidence): Promise<NormalizedPermissionEventConnectionInventoryContract> {
    if (!admission.recognized || !admission.identity.profile) throw new APIError('A controlled Profile is required for connection inventory.', {}, 401);
    const event = canonicalUuid(eventId);
    const cursor = input.cursor;
    const sessionScope = [admission.sessionId, admission.identity.frontendContext];

    return withPermissionActorRead(admission, async function readInventory(manager, recipient) {

        // Admit the Event before selecting child IDs. The cursor is valid only for this Event and reader scope.
        const current = await readEventConnectionAuthority(manager, event, recipient);
        const scope = JSON.stringify(['event-connection-inventory', event, recipient.accountKind, recipient.profileId, sessionScope]);
        const position = cursor ? decodeEventCursor<ArchiveReference>(cursor, scope) : undefined;
        const selected = await readEventConnectionChildPage(manager, current.id, connectionInventoryPageSize + 1, position);
        const page = selected.slice(0, connectionInventoryPageSize);
        const connections = await readInventoryConnections(manager, current.id, page, recipient);
        return {connections, mayUnlink: current.mayManage,
            nextCursor: selected.length > connectionInventoryPageSize ? encodeEventCursor(page.at(-1)!, scope) : null};
    }, 'snapshot');
}

/** Apply ordinary Open to this exact bounded page and project the minimal joined connection fields. */
async function readInventoryConnections(manager: EntityManager, event: string, page: readonly ArchiveReference[],
    recipient: PermissionRecipient): Promise<NormalizedPermissionEventConnectionInventoryContract['connections']> {
    const references = page.map(row => ({resourceType: row.type, resourceId: row.id}));
    const read = await getPreparedPermissionBatchOnManager(manager, recipient, references);
    if (read.status !== 'complete') throw new APIError('Connection source unavailable', {}, 503);

    // Related child keys arrive in native type order. Hydrate each group with one minimal projection query.
    const connections: NormalizedPermissionEventConnectionInventoryContract['connections'] = [];
    let offset = 0;
    for (const type of new Set(page.map(row => row.type))) {
        const ids = page.filter(row => row.type === type).map(row => row.id);
        const rows = await readPermissionConnections(manager, type, ids);
        for (const row of rows) {
            if (!row.eventId || !sameUuid(row.eventId, event) || row.eventTitle === null) {
                throw new APIError('Connection source unavailable', {}, 503);
            }
            const mayOpen = preparedPermissionsAllow(read.policies[offset++]!, [{capability: 'resource.read', responsibility: 'use'}]);
            connections.push({connection: {resource: {resourceType: type, resourceId: row.id}, title: row.title,
                ownerName: row.ownerName, event: {id: row.eventId, title: row.eventTitle}}, mayOpen});
        }
    }
    return connections;
}

/**
 * Capture the supplied search term before actor admission can yield, enforcing the public discovery bounds.
 * Require a string of at most 200 characters and a safe integer limit from 1 through 25; otherwise
 * raise the existing 400. Return trimmed text without querying a source, applying a private filter
 * or interpreting text as a cursor or Event identity. The picker separately requests one lookahead row.
 */
function captureSearch(term: unknown, limit: number): string {

    // Reject malformed public search bounds before a held actor/source read can begin.
    if (typeof term !== 'string' || term.length > 200 || !Number.isSafeInteger(limit) || limit < 1 || limit > 25) {
        throw new APIError('Invalid connection search', {}, 400);
    }
    return term.trim();
}

/**
 * Read title-only Event connection choices for the supplied recipient on manager's held source snapshot.
 * Require a controlled Profile and capture the optional selected-ID candidate predicate. The shared
 * query owner conjoins both mandatory connection Uses before title/seek/limit result execution.
 * Project each admitted row through the existing minimal connection source and return complete results only; incomplete
 * authority/source evidence raises 503. The optional selectedId read uses an empty search from its caller,
 * and these choices neither require ordinary Event Read nor grant private information or attachment access.
 */
async function connectionChoices(manager: EntityManager, recipient: PermissionRecipient, search: string, limit: number,
    position?: PermissionConnectionPosition, selectedId?: string): Promise<PermissionConnectionPresentation[]> {

    // Only the actual controlled recipient may enter the connection query; both required Uses stay independent.
    if (!recipient.profileId) throw new APIError('A controlled Profile is required for connection selection', {}, 401);
    const result = await withPermissionQueryOnManager(manager, {resourceType: 'event', recipient,
        context: 'connection', requiredPairs: connectionPairs}, query => {
        if (selectedId) query.where({id: selectedId});
    },

        /**
         * Project the enclosing connection query's already authorized Event IDs into minimal connection values.
         * Apply only the captured public title search/limit/position, then resolve each actual source on the
         * same manager. Return identity, title and owner-name context with no parent Event value. This callback
         * does not authorize another relation or substitute a placeholder when a selected source disappears.
         */
        async function readConnectionChoices(query) {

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

/**
 * Capture bounded title search/limit and read internal connection context for the supplied session.
 * The shared actor owner rechecks actual Profile control and supplies the held manager/recipient to
 * the one connection query. Return its admitted minimal values without a wire calendar projection,
 * ordinary Event calendar fields or relationship writes.
 */
export function readPermissionEventConnectionChoices(session: SessionLike, term = '', limit = 25): Promise<readonly PermissionConnectionPresentation[]> {
    const search = captureSearch(term, limit);
    return withPermissionActorRead(session, (manager, recipient) => connectionChoices(manager, recipient, search, limit));
}

/** Resolve only the explicitly selected destination on this already admitted source snapshot. */
export async function readPermissionEventConnectionSelection(manager: EntityManager, recipient: PermissionRecipient, id: string) {
    if (!isUuidIdentity(id)) throw new APIError('Invalid connection selection', {}, 400);
    if (!recipient.profileId) return null;
    const [selected] = await connectionChoices(manager, recipient, '', 1, undefined, canonicalUuid(id));
    return selected ? presentEventPickerOption({id: selected.resource.resourceId, title: selected.title}) : null;
}

/**
 * Prepare the existing Event picker envelope from captured title-only query input and session.
 * Copy the input before asynchronous admission, validate its finite scalar keys and reject nontrivial
 * private filters instead of ignoring them. Bound cursor length and selected UUID, then read a current
 * actor-scoped page plus independently admitted selected context. Return the shared generated envelope
 * with supported-detail-filters=false. Ordinary Event and child Read use their independent entry owners.
 */
export function readPermissionEventPickerOptions(query: unknown, session: SessionLike | ApiSessionAdmissionEvidence): Promise<EventPickerOptionsContract> {

    // Capture accepted scalar input now; later actor admission cannot retarget a caller-mutated query object.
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
    return withPermissionActorRead(session,

        /**
         * Read the captured title-search page and selected Event under this admitted actor and manager.
         * Bind the encrypted cursor envelope to source/Profile/search, validate its decoded title/UUID and
         * request 26 authorized choices to produce a 25-row page with lookahead. Encode the last displayed
         * position only when another row exists. Resolve selected UUID to its physical key separately and
         * query it without the title filter; missing/ineligible selection stays null. Present only title/ID
         * metadata and explicit limited-filter support, without exposing cursor internals or private fields.
         */
        async function readPickerOptions(manager, recipient) {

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
