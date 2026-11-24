/** Own Event attachment discovery, reviewed relationship changes and current Event date/deadline context.
 * Feature controllers reuse one destination-admission policy and opaque actor/filter-scoped cursor search.
 * Locked association changes evaluate pre-change authority, persist the relationship and invalidate dependent
 * inheritance/recommendation evidence on the supplied manager. Guarded normalized permission-source entries
 * remain staged independently of live legacy routing; shared DBAL owners retain identity, parent and root locks. */

import type {EventDateReference, EntityContextInvalidation, ReviewedEventContextValidation, EventLinkOption, EventLinkOptionsQuery, EventLinkOptionsResult, EventPropertyDateInput} from '../../../types/server/EventTypes';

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
import {presentEventPickerOption, presentEventPickerOptions} from './reading/presentation';
import crypto from 'node:crypto';
import settings from '../settings';
import type {EntityManager} from 'typeorm';
import type {Event} from '../database/entities/event/Event';

import type {EntityDescriptor, PermView, SessionLike, PermissionAssociationBaseline, PermissionAssociationChange, PermissionAssociationOutcome, PermissionInheritanceBaseline, PermissionInheritanceChange, PermissionInheritanceOutcome, PermissionAssociationContext, PermissionAssociationAction, PermissionAuthorityContext, PermissionWriteOptions, PermissionPair, PermissionPairResult, PermissionRecipient, PermissionResourceReference, PermissionStoredPair} from '../../../types/server/PermissionTypes';
import type {ApiSessionAdmissionEvidence} from '../../../types/server/ApiServerTypes';
import type {EntityEventChangeResult, EntityMutationCompletion, EntityPropertyPresentation} from '../../../types/server/EntityTypes';
import type {EntityBase, EntityViewAdmission} from '../../../types/server/UserTypes';
import type {EntityType} from '../../../types/shared/UtilityTypes';
import type {LockedArchiveContext} from '../../../types/server/ArchiveTypes';
import type {PermissionPreparedAssociationAction, PermissionPreparedAssociationEffect} from '../../../types/server/PermissionReviewTypes';
import {eventMethodCandidatePermission, eventMethodPermission, mayPerformEventMethod, entityMethodPermission} from '../permissions/legacy/declarations';
import {entityPermissionKey, can, evaluateEntities, evaluateSubject, getEntityPermissionQueryScope} from '../permissions/legacy/evaluation';
import {rewriteISOToZone, validateCalendarDate} from '../lib/calendar';
import {sameUuid, uuidKey} from '../../../common/lib/uuid';
import {requireSessionProfileId} from '../lib/identity/session';
import {APIError} from '../lib/errors';
import {basicEntityPropertyRules} from '../entityProperties';
import type {EventPropertyPreparation} from '../../../types/server/EventTypes';
import * as eventService from '../database/services/EventService';
import * as lifecycleService from '../database/services/EntityLifecycleService';
import {clearPermissionAcceptedPairs} from '../database/services/PermissionStorageService';
import {invalidateGeneratedRecommendations} from '../database/services/ActivityRecommendationService';
import {archiveKey} from '../archive/policy';
import {getArchivePresentations, requireLockedArchiveRoot} from '../entityArchival';

import {comparisonToken, requireFieldComparison} from '../api/transport';
import {
    capturePermissionAdministrationSession, loadPermissionAuthority, permissionAuthorityAllows,
    qualifiesPermissionInspection, requirePermissionCellAuthority, withPermissionAuthority,
} from '../permissions/management/administration';
import {assertPermissionPairs, isMandatoryPermissionPair} from '../permissions/evaluation/resolution';
import {readStoredPermissionPairs} from '../permissions/catalogue/catalogue';
import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';
import {isUuidIdentity} from '../../../common/lib/uuid';
import {readPermissionConnection} from '../database/services/EntityAdminService';
import {readCurrentPermissionAcceptedPairs, readPermissionAcceptedPairsOnManager,
    replacePermissionAcceptedPairs} from '../database/services/PermissionStorageService';
import {getPreparedPermissionsOnManager} from '../permissions/evaluation/evaluator';
import {preparedPermissionsAllow} from '../permissions/evaluation/compilation';
import {withPermissionActorRead} from '../permissions/reading/reading';

/** Retain the direct Event form's date aliases before its existing field-authority check. */
export function normalizeEventPropertyAliases(body: any): Record<string, unknown> {
    const normalized = {...body};
    if (normalized.startDate === undefined && normalized.start !== undefined) normalized.startDate = normalized.start;
    if (normalized.endDate === undefined && normalized.end !== undefined) normalized.endDate = normalized.end;
    delete normalized.start;
    delete normalized.end;
    return normalized;
}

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
 * Prepare the existing sparse Event property grammar for both admitted legacy and normalized callers.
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

/** JSON Event selectors use explicit null descriptions; domain selection retains its optional value contract. */
export function projectEntityEventOption(event: EventLinkOption) {
    return presentEventPickerOption({...event, description: event.description ?? null});
}

/** Adapt the one authorized Event search to the shared list-selector representation. */
export async function searchEntityEvents(query: unknown, session: SessionLike) {
    const result = await getEventLinkOptions(query, session);
    return presentEventPickerOptions(result.items.map(projectEntityEventOption),
        result.selected ? projectEntityEventOption(result.selected) : null, result.nextCursor);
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

/** Project one already admitted Event into selector metadata, with current deadline/archive display flags.
 * Return no permission or private attendance data; discovery does not authorize a later attachment write. */
export function projectEventLinkOption(event: Event): EventLinkOption {
    return {
        id: event.id, title: event.title, description: event.description ?? undefined,
        startDate: event.startDate, endDate: event.endDate, archived: event.archivedAt !== null,
        deadlinePassed: !!event.bindingDeadline && new Date(event.bindingDeadline).getTime() < Date.now(),
    };
}

/**
 * Authorize the actual attachment target through the common event method policy.
 * A selected URL is discovery only; creation/relink adapters call this owner again.
 *
 * @param manager Transaction used for current permission evidence by a locked caller.
 * @param knownEvent That caller's selected, locked event row; null means the row
 * disappeared, while undefined retains the ordinary lookup. The row belongs to eventId.
 */
export async function authorizeEventLink(eventId: string | null | undefined, session: SessionLike,
    manager?: EntityManager, knownEvent?: Event | null): Promise<Event | null> {
    requireSessionProfileId(session);
    if (eventId === null || eventId === undefined || eventId === '') return null;
    const {error} = Joi.string().uuid().validate(eventId);
    if (error) throw new APIError('Invalid event.', {}, 400);

    // Direct callers keep their existing lookup. A controller operating under a
    // DBAL-managed parent lock supplies that exact row and transaction instead;
    // both paths apply this same attachment policy without another permission owner.
    const event = knownEvent === undefined ? await eventService.getEventById(eventId) : knownEvent;
    if (!event) throw new APIError('Event not found.', {}, 404);

    // Ownership, individual grants and audience membership all use the same engine.
    const allowed = await can({kind: 'entity', entity: {
            entityType: 'event', entityId: event.id, ownerId: event.ownerId, eventId: event.id,
        }}, session, eventMethodPermission('manageAssignments'), undefined, manager);
    if (!allowed) throw new APIError('Not allowed to attach entities to this event.', {}, 403);
    return event;
}

/**
 * Resolve an optional initial selection without disclosing a rejected event. Direct calls
 * forms and features share this read projection; submitting an event still
 * performs its own mandatory authorization. Operational failures must remain errors.
 */
export async function readEventLinkSelection(input: unknown, session: SessionLike): Promise<EventLinkOption | null> {
    if (typeof input !== 'string' || input === '') return null;
    try {
        const event = await authorizeEventLink(input, session);
        return event ? projectEventLinkOption(event) : null;
    } catch (error) {
        if (!(error instanceof APIError)) throw error;
        return null;
    }
}

/** Search all historical states without turning candidate discovery into an ACL implementation. */
export async function getEventLinkOptions(query: unknown, session: SessionLike): Promise<EventLinkOptionsResult> {
    const profileId = requireSessionProfileId(session);
    const schema = Joi.object({
        q: Joi.string().trim().max(200).allow('').default(''),
        from: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).custom(validateCalendarDate),
        to: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).custom(validateCalendarDate),
        period: Joi.string().valid('all', 'upcoming', 'ongoing', 'ended').default('all'),
        archive: Joi.string().valid('all', 'active', 'archived').default('all'),
        deadline: Joi.string().valid('all', 'open', 'passed').default('all'),
        cursor: Joi.string().max(2048), selectedId: Joi.string().uuid().custom(uuidKey),
    }).unknown(false).required();
    const {value, error} = schema.validate(query);
    if (error || (value.from && value.to && value.from > value.to)) throw new APIError('Invalid event filters.', {}, 400,
        {cause: !error ? 'EVENT_SEARCH_RANGE_INVALID' : undefined});
    const {cursor, selectedId, ...filters} = value as EventLinkOptionsQuery;
    const scope = JSON.stringify({profileId, ...filters});
    let position = cursor ? decodeEventCursor<EventDateReference>(cursor, scope) : undefined;
    const result: EventLinkOptionsResult = {items: [], nextCursor: null};
    if (selectedId) {

        // An unauthorized formerly selected event is omitted, never echoed with a title.
        result.selected = await readEventLinkSelection(selectedId, session);
    }

    // SQL prefilters the engine's exact one-bit eligibility inputs before LIMIT. Thousands
    // of denied rows therefore do not become empty user-facing pages. A final evaluation is
    // still required because grants may change between SQL discovery and this batch read.
    // The SQL candidate filter uses a necessary bit; the controller still checks
    // the complete method rule after loading candidates, before disclosure.
    const permissionScope = getEntityPermissionQueryScope(session, eventMethodCandidatePermission('manageAssignments'));
    const referenceTime = new Date();
    while (true) {
        const candidates = await eventService.getEventLinkCandidates(filters, permissionScope, referenceTime, position);
        if (!candidates.length) return result;
        const descriptors = candidates.map(event => ({entityType: 'event' as const, entityId: event.id, ownerId: event.ownerId, eventId: event.id}));
        const permissions = await evaluateEntities(descriptors, session);
        for (const event of candidates) {
            const permission = permissions.get(entityPermissionKey('event', event.id));
            if (!permission || !mayPerformEventMethod(permission, 'manageAssignments')) {
                position = {startDate: event.startDate, id: event.id};
                continue;
            }

            // Read one authorized lookahead result. Only then emit a continuation after the
            // last displayed item, avoiding a misleading Next page button on a terminal page.
            if (result.items.length === 25) {
                result.nextCursor = encodeEventCursor(position!, scope);
                return result;
            }
            result.items.push(projectEventLinkOption(event));
            position = {startDate: event.startDate, id: event.id};
        }
        if (candidates.length < 100) return result;
    }
}

/** A known parent relationship or assignment-management grant alone does not authorize navigation. */
export function getAuthorizedEventUrl(eventId: string, permissions: PermView): string | null {
    return permissions.has('ACCESS_VIEW') ? `/event/${encodeURIComponent(eventId)}` : null;
}

/** Resolve navigation for an already loaded parent without borrowing child authority.
 * Optional managers retain the caller's snapshot; no parent is fetched again. */
export async function readAuthorizedEventUrl(event: Pick<Event, 'id' | 'ownerId'> | null | undefined,
    session: SessionLike, manager?: EntityManager): Promise<string | null> {
    if (!event) return null;

    // Evaluate only this parent's descriptor on the supplied read connection.
    const views = await evaluateEntities([{entityType: 'event', entityId: event.id,
        ownerId: event.ownerId, eventId: event.id}], session, manager);
    return getAuthorizedEventUrl(event.id, views.get(entityPermissionKey('event', event.id))!);
}

/** Share parent-field disclosure without granting navigation from a relationship.
 * Shared presentation omits protected labels/dates; versioned adapters may map
 * those absent fields to their authored null shape. Only ACCESS_VIEW supplies a URL. */
export function projectCurrentEntityEvent(
    event: Pick<Event, 'id' | 'title' | 'startDate' | 'endDate'>,
    permissions: PermView,
): NonNullable<EntityPropertyPresentation['currentEvent']> {
    const current: NonNullable<EntityPropertyPresentation['currentEvent']> = {id: event.id};
    if (permissions.has('ACCESS_VIEW') || permissions.has('MANAGE_ASSIGNMENTS')) {
        current.title = event.title;
        current.startDate = event.startDate;
        current.endDate = event.endDate;

        // Field visibility and permission to follow the parent link are separate.
        const url = getAuthorizedEventUrl(event.id, permissions);
        if (url) current.url = url;
    }
    return current;
}

/** Normalize only already disclosed parent fields to the settings wire shape.
 * A missing parent stays null; this projection performs no reads or grant decisions. */
export function projectEntitySettingsEvent(parent: EntityPropertyPresentation['currentEvent']) {
    if (!parent) return null;
    return {id: parent.id, title: parent.title ?? null, startDate: parent.startDate ?? null,
        endDate: parent.endDate ?? null, url: parent.url?.replace(/^\/event(?=\/|$)/u, '/event') ?? null};
}

/** Shared optimistic-context validation for root property controllers, under their row lock. */
export function assertEntityPropertyContext(entity: EntityBase | null, expectedEventId?: string | null): asserts entity is EntityBase {
    if (!entity) throw new APIError('Entity not found.', {}, 404);
    if (expectedEventId !== undefined && (entity.eventId ?? null) !== expectedEventId
        && !sameUuid(entity.eventId, expectedEventId)) throw new APIError('The linked event changed. Reload and try again.', {}, 409);
}

/** Change one explicit association through the shared direct/versioned owner.
 * Normalize the submitted old/new parent first, then evaluate source/target
 * authority under the DBAL's parent/root locks. Authorized unchanged choices
 * acknowledge a no-op before comparison; actual changes additionally require the
 * captured relationship and any versioned reviewed-token callback. Controller errors,
 * post-change archival presentation and view-admission redirects remain intact. */
export function changeEntityEvent(type: EntityType, entity: EntityBase, body: unknown, session: SessionLike,
    invalidateContext?: EntityContextInvalidation, validateReviewedContext?: ReviewedEventContextValidation): Promise<EntityEventChangeResult>;

/** A feature receipt replaces only postcommit presentation, sharing the same locked business operation. */
export function changeEntityEvent<Result>(type: EntityType, entity: EntityBase, body: unknown, session: SessionLike,
    invalidateContext: (EntityContextInvalidation) | undefined,
    validateReviewedContext: (ReviewedEventContextValidation) | undefined,
    completion: EntityMutationCompletion<Result>): Promise<Result>;

/** Keep shared presentation compatible while preparing an explicit feature completion before its final commit. */
export async function changeEntityEvent<Result>(type: EntityType, entity: EntityBase, body: unknown, session: SessionLike,
    invalidateContext?: EntityContextInvalidation, validateReviewedContext?: ReviewedEventContextValidation,
    completion?: EntityMutationCompletion<Result>): Promise<EntityEventChangeResult | Result> {

    // Admit the existing profile/feature contract and normalize the explicit
    // relationship command before asking the DBAL to choose its parent locks.
    requireSessionProfileId(session);
    if (!['activity', 'packing', 'drivers'].includes(type)) throw new APIError('This entity cannot be linked to an event.', {}, 400);
    const schema = Joi.object({eventId: Joi.string().uuid().custom(uuidKey).allow(null).required(), expectedEventId: Joi.string().uuid().custom(uuidKey).allow(null).required()}).unknown(false).required();
    const {value, error} = schema.validate(body);
    if (error) throw new APIError(error.message, {}, 400);
    const reference = {type, id: entity.id};

    /** Decide against this transaction's locked relationship and current grants;
     * persistence and any recommendation invalidation use the same manager. */
    async function changeLocked(manager: EntityManager, context: LockedArchiveContext) {

        // Source and destination authority remain independent. A selected event
        // must exist and permit attachment even for an unchanged relationship.
        const root = requireLockedArchiveRoot(context);
        const target = value.eventId ? context.parents.get(uuidKey(value.eventId)) : null;
        if (value.eventId && !target) throw new APIError('Event not found.', {}, 404);
        const descriptors: EntityDescriptor[] = [{entityType: type, entityId: root.id, ownerId: root.ownerId, eventId: root.eventId}];
        if (target) descriptors.push({entityType: 'event', entityId: target.id, ownerId: target.ownerId, eventId: target.id});
        const permissions = await evaluateEntities(descriptors, session, manager);
        if (!permissions.get(entityPermissionKey(type, root.id))?.has(entityMethodPermission('changeEvent'))) throw new APIError('Not allowed to change the linked event.', {}, 403);
        if (target && !permissions.get(entityPermissionKey('event', target.id))?.has('MANAGE_ASSIGNMENTS')) throw new APIError('Not allowed to attach entities to this event.', {}, 403);

        // An authorized unchanged choice performs no write. Direct and versioned both
        // retain this harmless outcome before expected-parent/token comparison;
        // only an actual relationship change needs the reviewed precondition.
        const eventId = target?.id ?? null;
        const changed = root.eventId !== eventId && !sameUuid(root.eventId, eventId);
        let resultingRoot = root;
        if (changed) {
            if (root.eventId !== value.expectedEventId && !sameUuid(root.eventId, value.expectedEventId)) throw new APIError('The linked event changed. Reload and try again.', {}, 409);

            // Versioned adapters can require a reviewed settings token inside these same locks.
            await validateReviewedContext?.(manager);

            // Invalidating under the plan lock prevents an old job from surviving A-to-B-to-A.
            // If persistence later rolls back, conservative cancellation cannot corrupt saved work.
            invalidateContext?.(root.id);
            await lifecycleService.updateEventAssociation(manager, {type, id: root.id}, eventId);

            // The real relationship feature owns this consequence. Both writes
            // remain on its locked transaction, so an old selection cannot revive.
            await clearPermissionAcceptedPairs(manager, {resourceType: type, resourceId: root.id});
            if (type === 'activity') await invalidateGeneratedRecommendations(manager, root.id);
            resultingRoot = {...root, eventId};
        }

        // A prepared receipt uses the resulting association on this same manager.
        // Failure still rolls back the write; an authorized no-op reaches this step
        // without examining expected-parent or comparison evidence above.
        const outcome = {changed, root: resultingRoot};
        const prepared = completion ? await completion.prepare(manager, outcome) : undefined;
        return {...outcome, prepared};
    }

    // The DBAL commits only after the locked action and any explicit receipt
    // preparation finish. Direct callers retain their existing later projection.
    const {changed, root, prepared} = await lifecycleService.withLockedArchiveTarget(reference, changeLocked, value.eventId ? [value.eventId] : []);

    // The supplied callback has already prepared its exact result, including a
    // legitimate undefined result. No later query can reject that completed write.
    if (completion) return prepared as Result;

    const archive = (await getArchivePresentations([reference], session)).get(archiveKey(reference));

    // Re-evaluate the resulting relationship, including unlink, using the same admission
    // contract as the page route. Stored old-event grants no longer describe the new page.
    const redirectUrl = await canAccessEntityView(type, root, session) ? undefined : '/users/dashboard';
    return {archive, redirectUrl, changed};
}

/**
 * Shared guest-flow page admission, also used after reassociation. A profile may open a
 * standalone entity. Attached roots additionally admit event members or an explicit child
 * ACCESS_VIEW grant; linking alone never grants admission to an unregistered editor.
 */
export async function getEntityViewAdmission(type: EntityType, entity: Pick<EntityBase, 'id' | 'ownerId' | 'eventId'>,
    session: SessionLike, manager?: EntityManager, knownPermissions?: PermView): Promise<EntityViewAdmission> {

    // The linked-event rejection deliberately precedes guest registration. A missing
    // profile must not turn an attached entity's document 400 into a standalone login redirect.
    if (!session.profile) return entity.eventId ? 'event-registration-required' : 'guest';
    if (!entity.eventId) return 'render';
    if (await eventService.isRegisteredForEvent(session.profile.id, entity.eventId, manager)) return 'render';

    // Snapshot callers reuse their existing permission view and transaction, preventing
    // admission from combining a projection with membership from a different DB snapshot.
    const permissions = knownPermissions ?? await evaluateSubject({kind: 'entity', entity: {
            entityType: type, entityId: entity.id, ownerId: entity.ownerId, eventId: entity.eventId,
        }}, session, undefined, manager);
    return permissions.has('ACCESS_VIEW') ? 'render' : 'event-registration-required';
}

/** Boolean compatibility adapter for existing direct callers and reassociation redirects. */
export async function canAccessEntityView(type: EntityType, entity: Pick<EntityBase, 'id' | 'ownerId' | 'eventId'>, session: SessionLike): Promise<boolean> {
    return await getEntityViewAdmission(type, entity, session) === 'render';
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
    action: PermissionAssociationAction<Result>, options?: PermissionWriteOptions): Promise<Result> {
    return withPermissionAuthority(resource, session, [], async (manager, context) => {

        // Both tuple sides are required evidence for this source operation, independently from unrelated Access policies.
        const acceptedPairs = await readAssociationAcceptedPairs(manager, context.resource, true);
        return action(manager, {...context, access: {acceptedPairs}});
    }, options);
}

/** Read only connection identifiers after current actor/source admission, independently of ordinary Read.
 * This dormant guarded baseline does not replace live legacy endpoints before assessment/cutover adoption. */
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
    }, sessionEntry ? {session: sessionEntry} : undefined);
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

        // Relationship replacement always clears old optional evidence, then performs the same source-owned invalidation.
        await lifecycleService.updateEventAssociation(manager, {type: context.resource.resourceType, id: root.id}, effect.eventId);
        await clearPermissionAcceptedPairs(manager, context.resource);
        if (context.resource.resourceType === 'activity') await invalidateGeneratedRecommendations(manager, root.id);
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
    }, {additionalEventIds: eventIds, ...(sessionEntry ? {session: sessionEntry} : {})});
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
    }, sessionEntry ? {session: sessionEntry} : undefined);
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
