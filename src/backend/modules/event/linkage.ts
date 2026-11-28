/** Own Event attachment discovery, reviewed relationship changes and current Event date/deadline context.
 * Feature controllers reuse one destination-admission policy and opaque actor/filter-scoped cursor search.
 * Locked association changes evaluate current authority, persist the relationship and invalidate dependent
 * inheritance/recommendation evidence. The shared DBAL retains identity, parent and root locks. */

import type {EventPropertyDateInput} from '../../../types/server/EventTypes';

/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import Joi from 'joi';
import crypto from 'node:crypto';
import settings from '../settings';
import type {EntityManager} from 'typeorm';
import type {Event} from '../database/entities/event/Event';

import type {SessionLike, PermissionAssociationBaseline, PermissionAssociationChange, PermissionAssociationOutcome, PermissionInheritanceBaseline, PermissionInheritanceChange, PermissionInheritanceOutcome, PermissionAssociationContext, PermissionAssociationAction, PermissionAuthorityContext, PermissionWriteOptions, PermissionPair, PermissionPairResult, PermissionRecipient, PermissionResourceReference, PermissionStoredPair} from '../../../types/server/PermissionTypes';
import type {ApiSessionAdmissionEvidence} from '../../../types/server/ApiServerTypes';
import type {EntityBase} from '../../../types/server/UserTypes';
import type {PermissionPreparedAssociationAction, PermissionPreparedAssociationEffect} from '../../../types/server/PermissionReviewTypes';
import {rewriteISOToZone, validateCalendarDate} from '../lib/calendar';
import {sameUuid, uuidKey} from '../../../common/lib/uuid';
import {APIError} from '../lib/errors';
import {basicEntityPropertyRules} from '../entity/properties';
import type {EventPropertyPreparation} from '../../../types/server/EventTypes';
import * as eventService from '../database/services/event/EventService';
import * as lifecycleService from '../database/services/EntityLifecycleService';
import {clearPermissionAcceptedPairs} from '../database/services/permissions/PermissionStorageService';
import {invalidateGeneratedRecommendations} from '../database/services/activity/ActivityRecommendationService';
import {invalidateEventContext} from '../activity/allocation/autoAssignment';
import {requireLockedArchiveRoot} from '../archive/lifecycle';

import {comparisonToken, requireFieldComparison} from '../api/transport';
import {
    capturePermissionAdministrationSession, loadPermissionAuthority, permissionAuthorityAllows,
    qualifiesPermissionInspection, requirePermissionAccessRead, requirePermissionCellAuthority, withPermissionAuthority,
} from '../permissions/management/administration';
import {assertPermissionPairs, isMandatoryPermissionPair} from '../permissions/evaluation/resolution';
import {readStoredPermissionPairs} from '../permissions/catalogue/catalogue';
import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';
import {isUuidIdentity} from '../../../common/lib/uuid';
import {readPermissionConnection} from '../database/services/permissions/EntityAdminService';
import {readCurrentPermissionAcceptedPairs, readPermissionAcceptedPairsOnManager,
    replacePermissionAcceptedPairs} from '../database/services/permissions/PermissionStorageService';
import {getPreparedPermissionsOnManager} from '../permissions/evaluation/evaluator';
import {preparedPermissionsAllow} from '../permissions/evaluation/compilation';
import {withPermissionActorRead} from '../permissions/reading/reading';

/** Identify the same finite Event-property rejection without exposing submitted values through API diagnostics. */
function eventPropertyRejectionCause(error: Joi.ValidationError): string | undefined {
    const detail = error.details[0];
    switch (detail?.path[0]) {
        case 'title': return 'EVENT_TITLE_INVALID';
        case 'startDate':
        case 'endDate': return 'EVENT_CALENDAR_DATE_INVALID';
        case 'maxParticipants': return 'EVENT_PARTICIPANT_LIMIT_INVALID';
        case 'description': return detail.type === 'string.max' ? 'EVENT_DESCRIPTION_TOO_LONG' : undefined;
        case 'location': return detail.type === 'string.max' ? 'EVENT_LOCATION_TOO_LONG' : undefined;
        case 'deadlineTz': return 'EVENT_TIMEZONE_INVALID';
        default: return undefined;
    }
}

/**
 * Prepare the sparse Event property submission for the held metadata owner.
 * Keep checkbox/date coercion, nullable clearing, positive capacity, timezone validation and diagnostic
 * priority together. Permission checks and the selected supported field set remain caller-owned; this
 * pure preparation does not read current dates, write state or decide deadline authority.
 */
export function prepareEventProperties(body: unknown): EventPropertyPreparation {
    const checkbox = Joi.boolean().truthy('on').falsy('off', '');
    const date = Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).custom(validateCalendarDate);
    const schema = Joi.object({
        ...basicEntityPropertyRules(),
        startDate: date, endDate: date,
        location: Joi.string().max(255).allow('', null),
        bindingDeadline: Joi.string().allow('', null),
        allowRegDateUpdatesAfterDeadline: checkbox,
        allowRegCancelationAfterDeadline: checkbox,
        requireDietaryInfo: checkbox,
        allowDietComment: checkbox,
        allowRegDietUpdateAfterDeadline: checkbox,
        maxParticipants: Joi.number().integer().positive().allow('', null),
        deadlineTz: Joi.string().max(255).allow(''),
    }).min(1).unknown(false);
    const {error, value} = schema.validate(body, {abortEarly: false});
    if (error) throw new APIError(error.message, {}, 400, {cause: eventPropertyRejectionCause(error)});
    const patch: Partial<Event> = {};
    for (const field of ['title', 'description', 'startDate', 'endDate', 'location',
        'allowRegDateUpdatesAfterDeadline', 'allowRegCancelationAfterDeadline',
        'requireDietaryInfo', 'allowDietComment', 'allowRegDietUpdateAfterDeadline'] as const) {
        if (value[field] !== undefined) Object.assign(patch, {[field]: value[field] === '' ? null : value[field]});
    }
    if (value.maxParticipants !== undefined) patch.maxParticipants = value.maxParticipants || null;
    if (value.deadlineTz !== undefined) {
        try { new Intl.DateTimeFormat('en', {timeZone: value.deadlineTz || 'UTC'}); }
        catch { throw new APIError('Invalid time zone.', {}, 400, {cause: 'EVENT_TIMEZONE_INVALID'}); }
        patch.timezone = value.deadlineTz || null;
    }
    return {patch, dates: {bindingDeadline: value.bindingDeadline, deadlineTz: value.deadlineTz}};
}

/** Save admitted Event properties against current dates and timezone under the existing root lock. */
export async function saveEventProperties(eventId: string, patch: Partial<Event>, dates: EventPropertyDateInput,
    manager?: EntityManager): Promise<void> {

    /** Merge the sparse patch with its locked date/zone context before writing;
     * omitted deadlines stay unchanged and supplied invalid deadlines reject. */
    async function updateLocked(manager: EntityManager, prepared?: Event | null): Promise<void> {

        // An earlier request row cannot choose omitted dates or timezone after
        // another editor has committed a change.
        const current = prepared === undefined ? await eventService.lockEvent(manager, eventId) : prepared;
        if (!current) throw new APIError('Event not found', {}, 404);
        const startDate = patch.startDate ?? current.startDate;
        const endDate = patch.endDate ?? current.endDate;
        if (startDate > endDate) throw new APIError('Start date must be before end date', {}, 400, {cause: 'EVENT_START_AFTER_END'});

        // An omitted deadline is never rewritten. A supplied local deadline uses
        // the submitted zone or the locked row's current zone, as before.
        if (dates.bindingDeadline !== undefined) {
            try {
                patch.bindingDeadline = dates.bindingDeadline
                    ? rewriteISOToZone(dates.bindingDeadline, dates.deadlineTz || current.timezone || 'UTC') : null;
                if (patch.bindingDeadline && !Number.isFinite(Date.parse(patch.bindingDeadline))) throw new Error('Invalid deadline');
            } catch {
                throw new APIError('Invalid binding deadline or time zone.', {}, 400, {cause: 'EVENT_DEADLINE_INVALID'});
            }
        }

        // Persist only the already normalized sparse patch after every range
        // and deadline check has completed on this transaction's context.
        await eventService.updateEventProperties(current.id, patch, manager);
    }

    // Versioned metadata supplies its existing lock/field comparison transaction.
    // Direct callers retain the original service-managed transaction unchanged.
    if (manager) await updateLocked(manager);
    else await eventService.withEventTransaction(updateLocked, eventId);
}

// A grant can be revoked between candidate discovery and evaluation. Cursor positions may
// therefore refer to a now-private event: encrypt them rather than exposing an encoded ID.
// They are process-local navigation state; a restart simply requires restarting the search.
const eventCursorKey = crypto.randomBytes(32);

/** Authenticate both the seek position and the profile/filter scope as one opaque token. */
export function encodeEventCursor<Position>(position: Position, scope: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', eventCursorKey, iv);
    const encrypted = Buffer.concat([cipher.update(JSON.stringify({position, scope}), 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}

/** Reject changed filters, another profile's token, and modified bytes before querying. */
export function decodeEventCursor<Position>(token: string, scope: string): Position {
    try {

        // Reassemble the original IV/tag/ciphertext envelope. GCM must authenticate
        // the bytes before their decoded seek position can become query input.
        const bytes = Buffer.from(token, 'base64url');
        const decipher = crypto.createDecipheriv('aes-256-gcm', eventCursorKey, bytes.subarray(0, 12));
        decipher.setAuthTag(bytes.subarray(12, 28));
        const decoded = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8'));

        // A valid process-local token still belongs to its captured actor/filter
        // scope; another search must restart rather than adopt that position.
        if (decoded.scope !== scope) throw new Error('Cursor scope changed');
        return decoded.position;
    } catch {

        // Malformed, tampered and stale-scope tokens share the existing bounded
        // reset diagnostic; cryptographic/parser details stay private.
        throw new APIError('Search expired or changed. Reset filters and try again.', {}, 400, {cause: 'EVENT_SEARCH_EXPIRED'});
    }
}

/** Shared optimistic-context validation for root property controllers, under their row lock. */
export function assertEntityPropertyContext(entity: EntityBase | null, expectedEventId?: string | null): asserts entity is EntityBase {
    if (!entity) throw new APIError('Entity not found.', {}, 404);
    if (expectedEventId !== undefined && (entity.eventId ?? null) !== expectedEventId
        && !sameUuid(entity.eventId, expectedEventId)) throw new APIError('The linked event changed. Reload and try again.', {}, 409);
}

export const permissionConnectionUses: readonly PermissionPair[] = [
    {capability: 'connections.read', responsibility: 'use'},
    {capability: 'connections.manage', responsibility: 'use'},
];

/** Require current Event connection Read without imposing ordinary entry, and report independent management. */
export async function readEventConnectionAuthority(manager: EntityManager, eventId: string, recipient: PermissionRecipient) {
    const [id] = await lifecycleService.resolveRootIdentityIds(manager, 'event', [eventId]);
    if (!id) throw new APIError('Not allowed to inspect this Event connection.', {}, 403);
    const result = await getPreparedPermissionsOnManager(manager, {resource: {resourceType: 'event', resourceId: id}, recipient});
    if (result.status !== 'complete') throw new APIError('Connection source unavailable', {}, 503);
    if (!preparedPermissionsAllow(result.policy, [permissionConnectionUses[0]!])) {
        throw new APIError('Not allowed to inspect this Event connection.', {}, 403);
    }
    return {id, mayManage: preparedPermissionsAllow(result.policy, permissionConnectionUses)};
}

/** Keep comparison evidence stable for exact tuple sets without exposing the stored source choices. */
function orderedPermissionPairs(pairs: readonly PermissionStoredPair[]) {
    return pairs.map(pair => ({capability: pair.capability, responsibility: pair.responsibility}))
        .sort(comparePermissionStoredPairs);
}

/** Exact symbolic identities use byte-independent lexical ordering rather than locale/case equivalence. */
function comparePermissionStoredPairs(left: PermissionStoredPair, right: PermissionStoredPair): number {
    const leftKey = permissionPairKey(left.capability, left.responsibility);
    const rightKey = permissionPairKey(right.capability, right.responsibility);
    return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
}

/** Bind private values before the existing field-hash wrapper; neither reader can guess the other's fields. */
function privatePermissionAssociationValue(context: Pick<PermissionAuthorityContext, 'resource' | 'recipient'>, field: string, value: unknown): string {

    // Qualified policy managers can inspect optional choices without connection identity; connection Read can inspect identity without
    // policy choices. Blinding both values prevents dictionary probes in either protected baseline.
    return crypto.createHmac('sha256', settings.value.sessionSecret).update(JSON.stringify({
        domain: `permission-association-${field}`,
        resource: {resourceType: context.resource.resourceType, resourceId: uuidKey(context.resource.resourceId)},
        recipient: context.recipient, value,
    })).digest('base64url');
}

/** Association and whole-set selection comparisons reuse the existing current-value owner. */
function permissionAssociationToken(context: Pick<PermissionAuthorityContext, 'resource' | 'recipient' | 'session'>,
    eventId: string | null | undefined, acceptedPairs: readonly PermissionStoredPair[]): string {

    // Stable configured-key reuse preserves changed-then-restored current values and ordinary restarts.
    const association = eventId ? uuidKey(eventId) : null;
    return comparisonToken(`permission-association:${context.resource.resourceType}`, uuidKey(context.resource.resourceId), context.session,
        {association: privatePermissionAssociationValue(context, 'association', association),
            accepted: privatePermissionAssociationValue(context, 'accepted', orderedPermissionPairs(acceptedPairs))});
}

/** Validate and detach an explicit optional selection before transaction admission or source reads. */
function captureOptionalPermissionPairs(resource: PermissionResourceReference, pairs: readonly PermissionPair[]): readonly PermissionPair[] {
    if (!Array.isArray(pairs)) throw new TypeError('Optional inheritance requires an explicit pair selection');
    assertPermissionPairs(resource.resourceType, pairs);
    assertPermissionPairs('event', pairs);
    if (pairs.some(isMandatoryPermissionPair)) throw new TypeError('Mandatory connection Use is not an optional selection');
    return pairs.map(pair => ({capability: pair.capability, responsibility: pair.responsibility}));
}

/** Both independent connection Uses are necessary; neither implies the other or ordinary content Read. */
function requirePermissionConnections(authority: readonly PermissionPairResult[]): void {
    if (!permissionConnectionUses.every(pair => permissionAuthorityAllows(authority, pair))) {
        throw new APIError('Not allowed to manage this Event connection.', {}, 403);
    }
}

/** Generic policy validity never invents an Event-association operation on an unrelated root. */
function requirePermissionAssociationSupport(manager: EntityManager, resource: PermissionResourceReference): void {
    if (!lifecycleService.getRootEventColumn(manager, resource.resourceType)) {
        throw new APIError('This resource has no Event relationship.', {}, 400);
    }
}

/** Compare exact active choices; a source change never revives an old optional selection. */
function changedOptionalPermissionPairs(current: readonly PermissionPair[], proposed: readonly PermissionPair[]): readonly PermissionPair[] {
    const before = new Set(current.map(pair => permissionPairKey(pair.capability, pair.responsibility)));
    const after = new Set(proposed.map(pair => permissionPairKey(pair.capability, pair.responsibility)));
    return [...current.filter(pair => !after.has(permissionPairKey(pair.capability, pair.responsibility))),
        ...proposed.filter(pair => !before.has(permissionPairKey(pair.capability, pair.responsibility)))];
}

/** Validate the exact optional-pair evidence used by the relationship token, independently of policy inspection. */
async function readAssociationAcceptedPairs(manager: EntityManager, resource: PermissionResourceReference,
    locked: boolean): Promise<readonly PermissionStoredPair[]> {
    try {
        const acceptedPairs = await (locked ? readCurrentPermissionAcceptedPairs : readPermissionAcceptedPairsOnManager)(manager, resource);
        readStoredPermissionPairs(resource.resourceType, acceptedPairs);
        readStoredPermissionPairs('event', acceptedPairs);
        return acceptedPairs;
    } catch (error) {
        throw new APIError('Permission source incomplete', {}, 503, {cause: error});
    }
}

/**
 * Compose standalone connection/selection work with only its actual held acceptance evidence.
 * The shared authority owner retains identity, Event/root locks and applicable compiled validation;
 * this feature validates both catalogue sides of the accepted tuples without inspecting unrelated
 * canonical policies or Group membership. Genuine joint Save supplies its full Access context directly.
 */
function withPermissionAssociation<Result>(resource: PermissionResourceReference, session: SessionLike,
    action: PermissionAssociationAction<Result>, options?: PermissionWriteOptions, policyAccess = false): Promise<Result> {
    return withPermissionAuthority(resource, session, [], async (manager, context) => {

        // Optional policy editing needs ordinary Read. Connection-only admission retains its own two Uses.
        if (policyAccess) requirePermissionAccessRead(context.authority);
        const acceptedPairs = await readAssociationAcceptedPairs(manager, context.resource, true);
        return action(manager, {...context, access: {acceptedPairs}});
    }, options);
}

/** Read the connection and its comparison token after current actor and source admission. */
export async function readPermissionAssociation(resource: PermissionResourceReference,
    session: SessionLike, sessionEntry?: PermissionWriteOptions['session']): Promise<PermissionAssociationBaseline> {
    return withPermissionAssociation(resource, session, async (manager, context) => {
        requirePermissionAssociationSupport(manager, context.resource);
        if (!permissionAuthorityAllows(context.authority, permissionConnectionUses[0]!)) {
            throw new APIError('Not allowed to inspect this Event connection.', {}, 403);
        }

        // The DBAL selects no description, contacts, dates or ordinary contents. A
        // connection title is deliberately visible even when business entry is denied.
        const connection = await readPermissionConnection(manager, context.resource);
        return {connection: {resource: context.resource, title: connection.title, ownerName: connection.ownerName,
            event: connection.eventId ? {id: connection.eventId, title: connection.eventTitle!} : null},
            editToken: permissionAssociationToken(context, context.write.root?.eventId, context.access.acceptedPairs)};
    }, sessionEntry ? {session: sessionEntry} : undefined);
}

/**
 * Prepare the exact existing Event-side unlink draft in the independent connection context.
 * Require current authority on the known Event, then prove the selected physical relationship
 * before opening its optional-pair comparison evidence. The existing reviewed command owns the write.
 */
export function readPermissionEventUnlinkBaseline(eventId: string, resource: PermissionResourceReference,
    admission: ApiSessionAdmissionEvidence): Promise<Pick<PermissionAssociationChange, 'eventId' | 'expectedEventId' | 'side' | 'editToken'>> {
    const expectedEventId = uuidKey(eventId);
    const reference = {type: resource.resourceType, id: uuidKey(resource.resourceId)};
    return withPermissionActorRead(admission, async function prepareUnlink(manager, recipient, session) {
        if (!recipient.profileId) throw new APIError('A controlled Profile is required for unlinking.', {}, 401);
        const event = await readEventConnectionAuthority(manager, expectedEventId, recipient);
        if (!event.mayManage) throw new APIError('Not allowed to manage this Event connection.', {}, 403);

        // No unrelated child authority, titles or policy sources are consulted for a stale or foreign selection.
        const id = await lifecycleService.readEventConnectionChildIdentity(manager, event.id, reference);
        if (!id) throw new APIError('The Event connection changed.', {}, 409);
        const current = {resourceType: reference.type, resourceId: id};
        const accepted = await readAssociationAcceptedPairs(manager, current, false);
        return {eventId: null, expectedEventId, side: 'event',
            editToken: permissionAssociationToken({resource: current, session, recipient}, event.id, accepted)};
    }, 'snapshot');
}

/** Policy source choices retain separate owner/management inspection qualification. */
export async function readPermissionInheritance(resource: PermissionResourceReference,
    session: SessionLike, sessionEntry?: PermissionWriteOptions['session']): Promise<PermissionInheritanceBaseline> {
    return withPermissionAssociation(resource, session, async (_manager, context) => {
        if (!qualifiesPermissionInspection(context.authority)) throw new APIError('Not allowed to inspect permission settings.', {}, 403);

        // Retired stored pairs remain part of the comparison baseline but do not
        // become editable active choices or get silently rewritten during a read.
        const optionalPairs = readStoredPermissionPairs(context.resource.resourceType, context.access.acceptedPairs)
            .filter(pair => !isMandatoryPermissionPair(pair));
        return {optionalPairs, editToken: permissionAssociationToken(context, context.write.root?.eventId, context.access.acceptedPairs)};
    }, sessionEntry ? {session: sessionEntry} : undefined, true);
}

/** Qualify an actual relationship/selection request without writing, for both coherent assessment and its eventual persistence. */
export function preparePermissionAssociation(manager: EntityManager, context: PermissionAssociationContext,
    input: PermissionAssociationChange): Promise<PermissionPreparedAssociationEffect> {
    return preparePermissionAssociationOperation(manager, context, input, true);
}

/** Keep source actions and separately authorized optional edits on one persistence owner.
 * The private operation selector comes only from these two feature entries, never submitted request data. */
async function preparePermissionAssociationOperation(manager: EntityManager, context: PermissionAssociationContext,
    input: PermissionAssociationChange, associationAction: boolean): Promise<PermissionPreparedAssociationEffect> {
    const captured = capturePermissionAssociationChange(context.resource, input);
    const root = requireLockedArchiveRoot(context.write);
    requirePermissionAssociationSupport(manager, context.resource);
    const currentEventId = root.eventId ?? null;
    const eventId = captured.eventId;
    const changed = currentEventId !== eventId && !sameUuid(currentEventId, eventId);
    const currentOptional = readStoredPermissionPairs(context.resource.resourceType, context.access.acceptedPairs)
        .filter(pair => !isMandatoryPermissionPair(pair));
    const desired = captured.optionalPairs;
    const optionalChanges = desired ? changedOptionalPermissionPairs(currentOptional, desired) : [];

    // An Event-side request must act through its nominated Event even if the child now stands alone.
    // Check authority on that Event before revealing whether this child is still attached there.
    if (associationAction && captured.side === 'event') {
        const expected = captured.expectedEventId && context.write.parents.get(uuidKey(captured.expectedEventId));
        if (!expected) throw new APIError('Not allowed to manage this Event connection.', {}, 403);
        requirePermissionConnections(await loadPermissionAuthority(manager, {resourceType: 'event', resourceId: expected.id}, context.recipient));
        if (!sameUuid(currentEventId, expected.id)) throw new APIError('The Event connection changed.', {}, 409);
    }

    // No-op acknowledgements still disclose actual state. A guessed equal source/selection must never succeed
    // for an unqualified Profile merely because the change set is empty.
    if (!associationAction && changed) throw new APIError('The Event connection changed.', {}, 409);
    if (associationAction && !changed) requirePermissionConnections(context.authority);
    if (desired !== undefined && !qualifiesPermissionInspection(context.authority)) {
        throw new APIError('Not allowed to inspect permission settings.', {}, 403);
    }

    // Only a real relationship change selects the attach/replace/unlink matrix.
    // Optional-only changes retain their per-cell management scope without extra connection rights.
    if (changed) {
        if (eventId) {

            // Require this known child's independent consent before exposing a
            // destination's missing/existing distinction through command errors.
            const independent = await loadPermissionAuthority(manager, context.resource, context.recipient, true);
            requirePermissionConnections(independent);
            const target = context.write.parents.get(uuidKey(eventId));
            if (!target) throw new APIError('Event not found.', {}, 404);
            const destination = await loadPermissionAuthority(manager,
                {resourceType: 'event', resourceId: target.id}, context.recipient);
            requirePermissionConnections(destination);
        } else if (captured.side !== 'event') requirePermissionConnections(context.authority);
    }

    // Optional choices for a new source are deliberate new selections. Ending a
    // source itself follows connection authority and does not require per-recipient revocation powers.
    if (desired) requirePermissionCellAuthority(context.authority, changed ? desired : optionalChanges);
    if (changed || optionalChanges.length) {
        const fields = changed ? ['association', 'accepted'] : ['accepted'];
        requireFieldComparison(captured.editToken, permissionAssociationToken(context, currentEventId, context.access.acceptedPairs), fields);
        if (currentEventId !== captured.expectedEventId && !sameUuid(currentEventId, captured.expectedEventId)) {
            throw new APIError('The Event connection changed. Reload and try again.', {}, 409);
        }
    }
    let acceptedPairs: readonly PermissionStoredPair[] = changed ? [] : context.access.acceptedPairs;
    const acceptanceChanged = desired !== undefined && (changed || optionalChanges.length > 0);
    if (desired && (changed || optionalChanges.length)) {
        if (!eventId) throw new APIError('Optional inheritance requires a linked Event.', {}, 400);

        // Active edits on the same association preserve historical/mandatory raw
        // evidence outside the editor. A replaced association retains none of it.
        const active = new Set(currentOptional.map(pair => permissionPairKey(pair.capability, pair.responsibility)));
        const retained = changed ? [] : context.access.acceptedPairs.filter(pair => !active.has(permissionPairKey(pair.capability, pair.responsibility)));
        acceptedPairs = [...desired, ...retained];
    }
    return Object.freeze({resource: Object.freeze({...context.resource}), previousEventId: currentEventId,
        eventId, relationshipChanged: changed, acceptanceChanged,
        acceptedPairs: Object.freeze(acceptedPairs.map(pair => Object.freeze({...pair})))});
}

/** Persist the exact source-qualified effect on its original held context, retaining native relationship and Activity consequences. */
export async function applyPreparedPermissionAssociation(manager: EntityManager, context: PermissionAuthorityContext,
    effect: PermissionPreparedAssociationEffect): Promise<PermissionAssociationOutcome> {
    const root = requireLockedArchiveRoot(context.write);
    if (effect.resource.resourceType !== context.resource.resourceType || !sameUuid(effect.resource.resourceId, root.id)
        || (root.eventId ?? null) !== effect.previousEventId && !sameUuid(root.eventId, effect.previousEventId)) {
        throw new APIError('Prepared Event connection context changed.', {}, 409);
    }
    if (effect.relationshipChanged) {

        // Cancel running Activity work under the same root lock, including when a later move restores the original Event.
        const activity = context.resource.resourceType === 'activity';
        if (activity) invalidateEventContext(root.id);
        await lifecycleService.updateEventAssociation(manager, {type: context.resource.resourceType, id: root.id}, effect.eventId);
        await clearPermissionAcceptedPairs(manager, context.resource);
        if (activity) await invalidateGeneratedRecommendations(manager, root.id);
    }
    if (effect.acceptanceChanged) await replacePermissionAcceptedPairs(manager, context.resource, effect.acceptedPairs);
    return {changed: effect.relationshipChanged || effect.acceptanceChanged, eventId: effect.eventId};
}

/** Validate actual relation/selection identities and copy only the admitted command scalars. */
export function capturePermissionAssociationChange(resource: PermissionResourceReference,
    input: PermissionAssociationChange): PermissionAssociationChange {
    if (!input || (input.eventId !== null && !isUuidIdentity(input.eventId))
        || input.expectedEventId !== null && !isUuidIdentity(input.expectedEventId)
        || input.side !== undefined && input.side !== 'child' && input.side !== 'event'
        || input.side === 'event' && input.eventId !== null) throw new TypeError('Invalid Event association command');
    return {eventId: input.eventId ? uuidKey(input.eventId) : null,
        expectedEventId: input.expectedEventId ? uuidKey(input.expectedEventId) : null,
        side: input.side, editToken: input.editToken,
        ...(input.optionalPairs !== undefined ? {optionalPairs: captureOptionalPermissionPairs(resource, input.optionalPairs)} : {})};
}

/** Qualify a standalone relationship draft on the existing identity, reviewed/proposed parent and child locks. */
export function withPreparedPermissionAssociation<Result>(resource: PermissionResourceReference, input: PermissionAssociationChange,
    session: SessionLike, action: PermissionPreparedAssociationAction<Result>,
    sessionEntry?: PermissionWriteOptions['session']): Promise<Result> {
    const captured = capturePermissionAssociationChange(resource, input);
    const actor = capturePermissionAdministrationSession(session);

    // Both proposed and reviewed parents are declared before root coordination.
    // The common entry also refuses discovery/current-parent movement before reads.
    const eventIds = [captured.eventId, captured.expectedEventId].filter((id): id is string => id !== null);
    return withPermissionAssociation(resource, actor, async (manager, context) => {
        const effect = await preparePermissionAssociation(manager, context, captured);
        return action(manager, context, effect, captured);
    }, {additionalEventIds: eventIds, ...(sessionEntry ? {session: sessionEntry} : {})}, captured.optionalPairs !== undefined);
}

/** Apply the known relationship effect using the low-level source operation. Workflow callers use reviewed Save. */
export async function changePermissionAssociation(resource: PermissionResourceReference, input: PermissionAssociationChange,
    session: SessionLike): Promise<PermissionAssociationOutcome> {
    return withPreparedPermissionAssociation(resource, input, session, applyPreparedPermissionAssociation);
}

/** Qualify optional choices on the actual current association without acquiring connection-inspection rights. */
export function withPreparedPermissionInheritance<Result>(resource: PermissionResourceReference, input: PermissionInheritanceChange,
    session: SessionLike, action: PermissionPreparedAssociationAction<Result>,
    sessionEntry?: PermissionWriteOptions['session']): Promise<Result> {
    const optionalPairs = captureOptionalPermissionPairs(resource, input.optionalPairs);
    const editToken = input.editToken;
    return withPermissionAssociation(resource, session, async (manager, context) => {
        if (!qualifiesPermissionInspection(context.authority)) throw new APIError('Not allowed to inspect permission settings.', {}, 403);
        const eventId = context.write.root!.eventId ?? null;
        if (!eventId) throw new APIError('Optional inheritance requires a linked Event.', {}, 400);
        const captured = {eventId, expectedEventId: eventId, optionalPairs, editToken};
        const effect = await preparePermissionAssociationOperation(manager, context, captured, false);
        return action(manager, context, effect, captured);
    }, sessionEntry ? {session: sessionEntry} : undefined, true);
}

/** Apply already-qualified optional choices through the low-level source operation, exposing only the change flag. */
export async function replacePermissionInheritance(resource: PermissionResourceReference, input: PermissionInheritanceChange,
    session: SessionLike): Promise<PermissionInheritanceOutcome> {
    return withPreparedPermissionInheritance(resource, input, session, async (manager, context, effect) => {
        const result = await applyPreparedPermissionAssociation(manager, context, effect);

        // Editing local source choices never grants connection Read or reveals the protected Event UUID.
        return {changed: result.changed};
    });
}
