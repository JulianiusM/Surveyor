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

/** Persist Event roots, attendance and deadline-link records, and compose their raw identity-scoped reads.
 * Feature owners supply admission, calendar validation and disclosure decisions. Supplied managers retain
 * their transaction; standalone entry points open only their declared boundary. Event/pool/token lock
 * ordering and UUID-versus-opaque-text comparisons stay explicit so callers can reuse the same storage scope. */
import type {EventStorageAction, DIETARY, EventLinkOptionsQuery, EventSettingsPatch, EventDateReference, EventRegistrationLinkPatch} from '../../../../types/server/EventTypes';
import type {BaseEntity} from '../entities/abstract/resources';
import {sqlUuidEqual, sqlTextEqual} from '../utils/textComparison';
import {
    Brackets, EntityManager, Equal, IsNull, LessThan, LessThanOrEqual, MoreThan, MoreThanOrEqual, Not, Raw,
    type ObjectLiteral, type SelectQueryBuilder,
} from 'typeorm';

import type {EntityPermissionQueryScope} from '../../../../types/server/PermissionTypes';
import {WithRequired} from '../../../../types/shared/UtilityTypes';
import {generateUniqueId, uuidKey} from '../../lib/identity/uuid';
import {generateUniqueToken} from '../../lib/util';
import {now} from '../../lib/calendar';
import {AppDataSource} from '../dataSource';
import {ActivityPlan} from '../entities/activity/ActivityPlan';
import {DriversList} from '../entities/drivers/DriversList';
import {Event} from '../entities/event/Event';
import {EventRegBypassLink} from '../entities/event/EventRegBypassLink';
import {EventRegistration} from '../entities/event/EventRegistration';
import {EventRegistrationDietary} from '../entities/event/EventRegistrationDietary';
import {PackingList} from '../entities/packing/PackingList';
import * as entityAdminService from './EntityAdminService';
import {invalidateEventPools, lockEventPools, registerForDefaultPools} from './EventInvoiceService';
import {lockResolvedRootIdentity, preparedRootReference} from './EntityLifecycleService';
import { prepareProfileReference, profileReferencePredicate } from './UserService';

// ─────────────────────────────────────────────────────────────────────────────
// Events (CRUD)
// ─────────────────────────────────────────────────────────────────────────────

/** Read only card fields after the permission owner has constrained and authorized the actual candidate relation. */
export async function getPermissionAttachmentCardRows(query: SelectQueryBuilder<ObjectLiteral>): Promise<BaseEntity[]> {

    // Only this admitted child's ordinary card/appearance columns are selected. Owner, private parent
    // and business collections remain absent; header storage references stay inside the source callback.
    const alias = query.alias;
    return query.select([`${alias}.id`, `${alias}.title`, `${alias}.description`, `${alias}.headerImg`, `${alias}.archivedAt`]).orderBy(`${alias}.created_at`, 'ASC')
        .addOrderBy(`${alias}.id`, 'ASC').getMany() as Promise<BaseEntity[]>;
}

/** Insert an Event with a generated identity and explicit owner in a fresh READ COMMITTED transaction.
 * Return its ID after commit. Metadata cannot replace identity/ownership, and native INSERT failures
 * reject the transaction rather than updating an existing primary-key row. */
export async function createEventTx(
    ownerId: string,
    eventData: WithRequired<Partial<Event>, "title" | "startDate" | "endDate">,
) {
    return await AppDataSource.transaction('READ COMMITTED', async (manager) => {
        const id = uuidKey(generateUniqueId());
        const repo = manager.getRepository(Event);

        // Generate the storage identity inside this creation transaction and use
        // INSERT so a primary-key collision cannot become an update.

        const ev = repo.create({
            ...eventData,
            id,
            owner: {id: ownerId},
        });

        await repo.insert(ev);
        return id;
    });
}

/** Delete the selected Event on the feature operation's manager. */
export async function deleteEvent(eventId: string, manager: EntityManager = AppDataSource.manager): Promise<void> {
    await manager.getRepository(Event).delete({id: eventId});
}

/** Read a prepared physical Event key on the supplied manager; return null without choosing an admission error. */
export async function getEventById(eventId: string, manager: EntityManager = AppDataSource.manager) {
    return await manager.getRepository(Event).findOneBy({id: preparedRootReference(eventId)});
}

/** Read one bounded Event representation with all DBAL callers sharing its snapshot.
 * The controller interprets absence and owns disclosure; this operation acquires
 * no write lock and never consumes a registration token during page prefetch. */
export async function withEventReadSnapshot<T>(eventId: string,
    action: EventStorageAction<T>): Promise<T> {
    return AppDataSource.transaction('REPEATABLE READ', async function readEventSnapshot(manager) {

        // Keep the root and its separately selected children/counts on this manager.
        return action(manager, await getEventById(eventId, manager));
    });
}

/** Return this owner's stored Events without applying date, archival or permission-view filtering. */
export async function getEventsByOwnerId(ownerId: string) {
    return await AppDataSource.getRepository(Event).findBy({owner: {id: ownerId}});
}

/** Store the supplied title only; field admission, validation and comparison belong to the calling feature. */
export async function updateEventTitle(eventId: string, title: string) {
    await AppDataSource.getRepository(Event).update(eventId, {title});
}

/** Store the supplied nullable description without changing other Event metadata. */
export async function updateEventDescription(eventId: string, description: string | null) {
    await AppDataSource.getRepository(Event).update(eventId, {description});
}

/** Map supplied legacy settings names to stored columns, preserving omitted values and skipping an empty patch. */
export async function updateEventMeta(eventId: string, fields: EventSettingsPatch) {
    const patch: Partial<Event> = {};
    if (fields.location !== undefined) patch.location = fields.location;
    if (fields.maxParticipants !== undefined) patch.maxParticipants = fields.maxParticipants;
    if (fields.bindingDeadline !== undefined) patch.bindingDeadline = fields.bindingDeadline;
    if (fields.allowRegDateUpdateAfterDeadline !== undefined) patch.allowRegDateUpdatesAfterDeadline = fields.allowRegDateUpdateAfterDeadline;
    if (fields.allowRegCancelAfterDeadline !== undefined) patch.allowRegCancelationAfterDeadline = fields.allowRegCancelAfterDeadline;
    if (fields.requireDietaryInfo !== undefined) patch.requireDietaryInfo = fields.requireDietaryInfo;
    if (fields.allowDietComment !== undefined) patch.allowDietComment = fields.allowDietComment;
    if (fields.allowDietUpdateAfterDeadline !== undefined) patch.allowRegDietUpdateAfterDeadline = fields.allowDietUpdateAfterDeadline;
    if (fields.timezone !== undefined) patch.timezone = fields.timezone;
    if (Object.keys(patch).length === 0) return;
    await AppDataSource.getRepository(Event).update(eventId, patch);
}

/** Persist both caller-validated Event dates together; this entry point performs no attendance-date rewrite. */
export async function updateEventDates(eventId: string, startDate: string, endDate: string) {
    await AppDataSource.getRepository(Event).update(eventId, {startDate, endDate});
}

/** Read unarchived owned Events not ended before the current UTC day, ordered by start date. */
export async function getActiveEventsByOwnerId(ownerId: string) {
    const today = new Date().toISOString().slice(0, 10); // 'YYYY-MM-DD'
    return await AppDataSource.getRepository(Event).find({
        where: {
            owner: {id: ownerId},
            endDate: MoreThanOrEqual(today),
            archivedAt: IsNull(),
        },
        order: {startDate: 'ASC'},
    });
}

/** Retain the legacy active owned/administered collection; interactive link candidates use their separate query. */
export async function getActiveManagedEvents(profileId: string) {

    // Legacy active-membership query: deliberately narrower than the administration overview.
    // Interactive creation/linking uses permission-filtered getEventLinkCandidates instead,
    // so this helper's date and archival restrictions do not define selectable destinations.
    const today = new Date().toISOString().slice(0, 10); // 'YYYY-MM-DD'
    return entityAdminService.createManagedEntityQuery(AppDataSource.getRepository(Event), 'event', profileId)
        .andWhere({endDate: MoreThanOrEqual(today), archivedAt: IsNull()})
        .orderBy('entity.startDate', 'ASC').getMany();
}

/** Retain the existing RC boundary, optionally preparing/locking its selected Event before feature work. */
export async function withEventTransaction<T>(action: EventStorageAction<T>,
    eventId?: string): Promise<T> {

    /** Only this known RC entry resolves logical spelling; current APIs receive prepared physical keys. */
    async function enter(manager: EntityManager): Promise<T> {
        const physical = eventId === undefined ? null : await lockResolvedRootIdentity(manager, {type: 'event', id: eventId});
        const event = physical ? await lockEvent(manager, physical) : null;
        return action(manager, event);
    }
    return AppDataSource.transaction('READ COMMITTED', enter);
}

/** Lock the latest persisted row; absence is returned for the controller to interpret. */
export async function lockEvent(manager: EntityManager, eventId: string): Promise<Event | null> {
    return manager.getRepository(Event).findOne({where: {id: eventId}, lock: {mode: 'pessimistic_write'}});
}

/** Coordinate attendance writes under the Event root and stable pool locks.
 * The supplied feature operation owns admission and missing-row decisions; this
 * DBAL boundary only retains the current rows and transaction connection. */
export async function withLockedRegistration<T>(eventId: string,
    operation: EventStorageAction<T>): Promise<T> {

    /** Hold parent/root coordination before any pool or deadline-token work. */
    async function writeLocked(manager: EntityManager, event: Event | null): Promise<T> {

        // Pool coordination always follows the root. The feature may subsequently
        // lock a token and reuse these pool locks while persisting attendance.
        if (event) await lockEventPools(manager, event.id);
        return operation(manager, event);
    }
    return withEventTransaction(writeLocked, eventId);
}

/** Store an already normalized patch using the controller's current locking transaction. */
export async function updateEventProperties(eventId: string, patch: Partial<Event>, manager: EntityManager = AppDataSource.manager): Promise<void> {
    await manager.getRepository(Event).update(eventId, patch);
}

/**
 * Bounded candidates, not authorized options. The controller batches the existing permission
 * engine over these rows; filtering by overview membership here would miss audience grants.
 * A stable date/id seek lets it continue past denied candidates without exposing their identity.
 */
export async function getEventLinkCandidates(
    filters: EventLinkOptionsQuery,
    scope: EntityPermissionQueryScope,
    referenceTime: Date,
    after?: EventDateReference,
    limit = 100,
): Promise<Event[]> {
    const query = AppDataSource.getRepository(Event).createQueryBuilder('event');
    entityAdminService.addEntityPermissionCandidates(query, 'event', scope, 'event.id');

    // Calendar filters use one controller-captured UTC day; deadlines compare instants.
    // The same clock is reused across candidate batches so midnight cannot shift a page.
    const today = referenceTime.toISOString().slice(0, 10);
    if (filters.q) {

        // Search text is literal, not SQL's pattern language. Escape the chosen escape
        // character first as part of the same replacement, then add only our own wildcards.
        const term = `%${filters.q.replace(/[!%_]/g, '!$&')}%`;
        query.andWhere("(event.title LIKE :term ESCAPE '!' OR event.description LIKE :term ESCAPE '!')", {term});
    }

    // From/to select overlapping date periods, rather than only events beginning inside them.
    if (filters.from) query.andWhere({endDate: MoreThanOrEqual(filters.from)});
    if (filters.to) query.andWhere({startDate: LessThanOrEqual(filters.to)});
    if (filters.period === 'upcoming') query.andWhere({startDate: MoreThan(today)});
    if (filters.period === 'ongoing') query.andWhere({startDate: LessThanOrEqual(today), endDate: MoreThanOrEqual(today)});
    if (filters.period === 'ended') query.andWhere({endDate: LessThan(today)});

    // Archive and deadline are independent dimensions; neither implies a calendar period.
    if (filters.archive === 'active') query.andWhere({archivedAt: IsNull()});
    if (filters.archive === 'archived') query.andWhere({archivedAt: Not(IsNull())});
    if (filters.deadline === 'open') query.andWhere([{bindingDeadline: IsNull()}, {bindingDeadline: MoreThanOrEqual(referenceTime)}]);
    if (filters.deadline === 'passed') query.andWhere({bindingDeadline: LessThan(referenceTime)});
    if (after) query.andWhere([{startDate: MoreThan(after.startDate)}, {startDate: Equal(after.startDate), id: MoreThan(after.id)}]);
    return query.orderBy('event.startDate', 'ASC').addOrderBy('event.id', 'ASC').take(limit).getMany();
}

/**
 * Load every owned or explicitly administered event, including ended and archived ones.
 * The overview controller decides main/hidden placement after loading lifecycle state;
 * filtering dates here would make delegated administrators lose historical access.
 */
export async function getManagedEvents(profileId: string) {
    return entityAdminService.createManagedEntityQuery(AppDataSource.getRepository(Event), 'event', profileId)
        .orderBy('entity.startDate', 'ASC').getMany();
}

// ─────────────────────────────────────────────────────────────────────────────
// Registration persistence; admission belongs to the Event registration feature.
// ─────────────────────────────────────────────────────────────────────────────

/** Persist a registration, dietary rows and default-pool enrollment together,
 * reusing a supplied manager or the established Event transaction.
 * @param eventId Actual physical key from the caller's admitted Event, not a differently cased request/cache key. */
export async function register(
    eventId: string,
    arrivalDate: string,
    departureDate: string,
    profileId: string,
    dietaryChoices?: DIETARY[] | null,
    dietaryAllergies?: string | null,
    dietComment?: string | null,
    manager?: EntityManager,
) {

    /** Coordinate pool inputs before updating membership and its dependent records. */
    async function persistRegistration(manager: EntityManager) {

        // Pool locks serialize enrollment/date changes with financial calculation;
        // the existing registration row is reused when this profile already joined.
        await lockEventPools(manager, eventId);
        const repo = manager.getRepository(EventRegistration);
        let reg = await eventRegistrationQuery(eventId, manager, profileId).take(1).getOne();
        if (reg) {
            reg.arrivalDate = arrivalDate;
            reg.departureDate = departureDate;
            reg = await repo.save(reg);
        } else {
            reg = repo.create({
                event: {id: eventId},
                profile: {id: profileId},
                arrivalDate: arrivalDate,
                departureDate: departureDate
            });
            reg = await repo.save(reg);
        }

        // Dependent dietary/enrollment writes precede invalidation on the same
        // manager, so the caller's commit exposes one coherent set of inputs.
        await replaceDietaryChoicesTx(manager, reg.id, dietaryChoices, dietaryAllergies, dietComment);
        await registerForDefaultPools(manager, reg);
        await invalidateEventPools(manager, eventId);
        return reg.id;
    }
    return manager ? persistRegistration(manager) : withEventTransaction(persistRegistration);
}

/** Read the latest matching registration and its dietary rows using the shared Profile/Event identity predicates. */
export async function getRegistrationFor(profileId: string, eventId: string, manager: EntityManager = AppDataSource.manager) {

    // Registration history legitimately contains several records. Preserve its
    // latest-record rule and dietary projection while sharing exact raw FK scope.
    return getEventRegistrationInputQuery(profileId, [eventId], manager)
        .leftJoinAndSelect('registration.dietaryChoices', 'dietaryChoices')
        .orderBy('registration.id', 'DESC').take(1).getOne();
}

/** Read this Event's complete raw history without hydrating or reinterpreting Profile evidence. */
export async function getRegistrationsForEvent(eventId: string, manager: EntityManager = AppDataSource.manager) {
    return eventRegistrationQuery(eventId, manager).getMany();
}

/** Read ordered registration rows with the profile/contact and dietary relations required by business projections. */
export async function getEventParticipantRows(eventId: string, manager: EntityManager = AppDataSource.manager): Promise<EventRegistration[]> {

    // The supplied manager retains the caller's snapshot. Display fallbacks and
    // disclosure decisions belong to the business presentation owners.
    const repo = manager.getRepository(EventRegistration);
    return repo.find({
        where: {event: {id: eventId}},
        relations: {
            profile: {
                user: true,
                guest: true,
            },
            dietaryChoices: true
        },
        order: {id: 'ASC'},
    });
}

/** Delete this profile's Event registration and stale affected pool calculations.
 * @param eventId Actual physical key from the caller's admitted Event; current deletion does not resolve UUID spelling. */
export async function deleteRegistrationFor(eventId: string, profileId: string) {

    // Hold pool coordination before deletion and invalidate only when a row was
    // actually removed, keeping the existing READ COMMITTED transaction boundary.
    await AppDataSource.transaction('READ COMMITTED', async (manager) => {

        // Resolve only the conditional Profile case fallback on this manager.
        // The current DELETE keeps both full raw FKs and introduces no COUNT
        // subquery that could acquire implicit source locks during mutation.
        const profile = await prepareProfileReference(manager, profileId);
        await lockEventPools(manager, eventId);
        const result = await manager.getRepository(EventRegistration).delete({event: physicalEventReference(eventId), profile});
        if (result.affected) await invalidateEventPools(manager, eventId);
    });
}

/** Replace a registration's dietary rows on the supplied transaction, keeping
 * distinct choices and their existing allergy-versus-comment text selection. */
async function replaceDietaryChoicesTx(
    manager: EntityManager,
    registrationId: number,
    choices?: DIETARY[] | null,
    allergyInfo?: string | null,
    dietComment?: string | null,
) {

    // Empty input deliberately clears the previous collection. Otherwise insert
    // one row per distinct choice after deletion using this same manager.
    const repo = manager.getRepository(EventRegistrationDietary);
    await repo.delete({registration: {id: registrationId}});
    if (!choices || !choices.length) return;
    const unique = Array.from(new Set(choices));
    const rows = unique.map(c => repo.create({
        registration: {id: registrationId},
        choice: c,
        additionalInfo: c === "ALLERGIES" ? allergyInfo : dietComment
    }));
    await repo.save(rows);
}

/** Replace a registration's dietary collection in its established standalone transaction. */
export async function replaceDietaryChoices(
    registrationId: number,
    choices?: DIETARY[] | null,
    allergy?: string | null,
    comment?: string | null,
) {

    // Delegate row normalization/replacement to the same helper used by registration;
    // only this standalone entry point opens its own transaction.
    await AppDataSource.transaction('READ COMMITTED', async (manager) => {
        await replaceDietaryChoicesTx(manager, registrationId, choices, allergy, comment);
    });
}

/**
 * Get all Events a profile is registered at.
 * - Sorted by event start date descending.
 */
export async function getRegisteredEventsFor(profileId: string): Promise<Event[]> {

    // Preserve the profile's registration relation for existing overview consumers;
    // other participants' registrations are not needed in this collection.
    return getEventParticipationQuery(profileId)
        .leftJoinAndSelect('event.registrations', 'registrations',
            `${registrationProfilePredicate(AppDataSource.manager, 'registrations')} AND ${registrationEventPredicate(AppDataSource.manager, 'registrations')}`, {profileId})
        .orderBy('event.startDate', 'DESC').getMany();
}

/** Keep registration selection and its existing overview projection on the same Profile identity rule. */
function registrationProfilePredicate(manager: EntityManager, alias: string): string {

    // Profile FKs share the common UUID-value comparison across driver storage types.
    return profileReferencePredicate(manager, `${alias ? alias + '.' : ''}profile_id`, ':profileId');
}

/** Count one logical Event namespace inside an existing plain read without selecting owners or lifecycle facts. */
function eventIdentityCount(manager: EntityManager, key: string): SelectQueryBuilder<Event> {
    return manager.getRepository(Event).createQueryBuilder('identityEvent').select('COUNT(*)')
        .where(sqlUuidEqual('identityEvent.id', key));
}

/** Keep byte-exact Event references and qualify only added UUID-case fallback on the same read snapshot. */
function eventReferencePredicate(manager: EntityManager, stored: string, key: string): string {

    // The count is native ORM composition in this statement, never another
    // lookup/lock stage. Exact historical references require no existence gate.
    const count = eventIdentityCount(manager, key);
    return `(${sqlUuidEqual(stored, key)} AND (${sqlTextEqual(stored, key)} OR (${count.getQuery()}) = 1))`;
}

/** Scope current mutations/locks by the actual Event FK, without adding a source-reading subquery. */
function physicalEventReference(eventId: string) {

    // Held-root callers pass the prepared physical key. Native FK comparison
    // preserves its original scope, including native UUID and empty exact keys.
    return Raw(alias => `${alias} = :physicalEventKey AND ${sqlUuidEqual(alias, ':physicalEventKey')}`,
        {physicalEventKey: eventId});
}

/** Bind a registration to its actual Event while refusing a case-different physical companion. */
function registrationEventPredicate(manager: EntityManager, alias: string, eventExpression = 'event.id'): string {
    return eventReferencePredicate(manager, `${alias ? alias + '.' : ''}event_id`, eventExpression);
}

/** Scope raw registration records without adding a Root/Profile lookup or interpreting their history. */
function eventRegistrationQuery(eventId: string, manager: EntityManager, profileId?: string) {

    // Selected-profile reads share the actual participation identity owner;
    // raw Event history/counts deliberately add no Profile validity requirement.
    const query = profileId === undefined ? manager.getRepository(EventRegistration).createQueryBuilder('registration')
        : getEventRegistrationSourceQuery(profileId, manager);
    return query.andWhere(registrationEventPredicate(manager, 'registration', ':registrationEventId'), {registrationEventId: eventId});
}

/**
 * Registration defines participation regardless of dates or archival state.
 * Return a query so overview discovery can load events while a visibility write
 * can add a single event ID and check membership using its transaction manager.
 */
export function getEventParticipationQuery(profileId: string, manager: EntityManager = AppDataSource.manager) {
    return manager.getRepository(Event).createQueryBuilder('event')
        .whereExists(getEventRegistrationSourceQuery(profileId, manager).andWhere(registrationEventPredicate(manager, 'registration')));
}

/** Reuse the actual registration owner when permission reads must inspect its physical source identities. */
export function getEventRegistrationSourceQuery(profileId: string, manager: EntityManager = AppDataSource.manager,
    inspectCollationAliases = false) {

    // Normal participation requires exact UUID identity. Prepared permission-source
    // readers can also inspect legacy physical candidates so malformed evidence
    // becomes failure rather than disappearing before source validation.
    const exact = inspectCollationAliases
        ? sqlUuidEqual('registration.profile_id', ':profileId')
        : registrationProfilePredicate(manager, 'registration');
    const query = manager.getRepository(EventRegistration).createQueryBuilder('registration');

    // An absent actor is not the identity of a retained empty Profile/FK value.
    if (!profileId) return query.where('0');
    return query.where(inspectCollationAliases ? `(registration.profile_id = :profileId OR ${exact})` : exact, {profileId});
}

/** Keep a bounded actual Event scope on either registration or ownership source queries. */
function constrainEventSourceIds<T extends ObjectLiteral>(query: SelectQueryBuilder<T>, eventIds: readonly string[], manager: EntityManager): SelectQueryBuilder<T> {
    if (!eventIds.length) return query.andWhere('0');

    // Use the same Event identity rule for direct reads and batch caches. Values
    // stay bound, and an appended scope never replaces the source's Profile filter.
    query.andWhere(new Brackets(where => {

        // Group only the supplied Event identities; the outer AND retains the
        // registration or ownership source constraints on every alternative.
        for (const [index, id] of eventIds.entries()) {
            const parameter = `membershipEvent${index}`;
            where.orWhere(eventReferencePredicate(manager, 'event.id', `:${parameter}`), {[parameter]: id});
        }
    }));
    return query;
}

/** Resolve real registration FKs at actual Events without hydrating unrelated participant data. */
export function getEventRegistrationInputQuery(profileId: string, eventIds: readonly string[], manager: EntityManager = AppDataSource.manager) {
    const query = getEventRegistrationSourceQuery(profileId, manager)
        .innerJoin(Event, 'event', registrationEventPredicate(manager, 'registration'));
    return constrainEventSourceIds(query, eventIds, manager);
}

/** Delete an Event-scoped registration and report whether a stored row was removed.
 * @param eventId Actual physical key from the caller's admitted Event; current deletion does not resolve UUID spelling. */
export async function deleteRegistration(eventId: string, regId: string | number) {

    // Serialize against pool calculations, scope deletion to this Event, then mark
    // calculation inputs stale only after an effective delete in the same transaction.
    return AppDataSource.transaction('READ COMMITTED', async (manager) => {
        await lockEventPools(manager, eventId);
        const res = await manager.getRepository(EventRegistration).delete({id: Number(regId), event: physicalEventReference(eventId)});
        if (res.affected) await invalidateEventPools(manager, eventId);
        return (res?.affected ?? 0) > 0;
    });
}

/** Persist caller-validated dates and invalidate financial inputs on the same transaction.
 * @param eventId Actual physical key from the caller's admitted Event, also used for pool coordination. */
export async function updateRegistrationDates(eventId: string, regId: number, arrivalDate: string, departureDate: string) {

    // Take pool locks before reading/updating the Event-scoped registration; an
    // absent row returns false without a write or recalculation invalidation.
    return AppDataSource.transaction('READ COMMITTED', async (manager) => {
        await lockEventPools(manager, eventId);
        const repo = manager.getRepository(EventRegistration);
        const reg = await eventRegistrationQuery(eventId, manager).andWhere({id: regId}).getOne();
        if (!reg) return false;
        reg.arrivalDate = arrivalDate;
        reg.departureDate = departureDate;
        await repo.save(reg);
        await invalidateEventPools(manager, eventId);
        return true;
    });
}

/** Return raw Event registration cardinality; the shared registration feature decides capacity admission. */
export async function getEventRegistrationCount(eventId: string, manager: EntityManager = AppDataSource.manager): Promise<number> {
    return eventRegistrationQuery(eventId, manager).getCount();
}

/** Preserve live legacy registration-or-Event-owner membership through the original native queries.
 * The supplied manager owns both sequential reads; normalized permission participation sources remain separate. */
export async function isRegisteredForEvent(profileId: string, eventId: string, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(EventRegistration);

    // Check if profile is registered (use separate queries for clarity)
    let isRegistered = await repo.exists({
        where: {event: {id: eventId}, profile: {id: profileId}}
    });

    // Also check if profile is the event owner
    if (!isRegistered) {
        isRegistered = await manager.getRepository(Event).exists({
            where: {id: eventId, owner: {id: profileId}}
        });
    }

    return isRegistered;
}

// ---------------- Associated content (event-scoped) ----------------
// These collections are raw candidates; the feature separately admits each child.

/** Return stored Activity children of this Event without deciding their lifecycle or information visibility. */
export async function getActivityPlansForEvent(eventId: string) {
    return await AppDataSource.getRepository(ActivityPlan).findBy({event: {id: eventId}});
}

/** Return stored Packing children of this Event for the caller's independent child-admission projection. */
export async function getPackingListsForEvent(eventId: string) {
    return await AppDataSource.getRepository(PackingList).findBy({event: {id: eventId}});
}

/** Return stored Drivers children of this Event without promoting association to a child permission grant. */
export async function getDriverListsForEvent(eventId: string) {
    return await AppDataSource.getRepository(DriversList).findBy({event: {id: eventId}});
}

// ---------- Registration Bypass Links ----------

/** Insert the caller-approved deadline link with numeric User attribution.
 * @param eventId Actual physical key from the caller's admitted Event, used unchanged for the new FK. */
export async function createDeadlineBypassLink(
    eventId: string,
    createdBy: number,
    opts?: EventRegistrationLinkPatch
) {
    const token = generateUniqueToken();
    const repo = AppDataSource.getRepository(EventRegBypassLink);
    const row = repo.create({
        id: generateUniqueId(),
        event: {id: eventId},
        token,
        createdBy,
        maxUses: opts?.maxUses ?? 1,
        usedCount: 0,
        expiresAt: opts?.expiresAt ?? null,
    });
    await repo.save(row);
    return {id: row.id, token: row.token};
}

/** Read this Event's deadline links newest first; feature owners decide management admission and safe projection. */
export async function listDeadlineBypassLinks(eventId: string) {
    return deadlineBypassQuery(eventId, AppDataSource.manager).orderBy('link.track.createdAt', 'DESC').getMany();
}

/** Revoke this Event's link without changing its usage or expiry rules.
 * @param eventId Actual physical key from the caller's admitted Event; current mutation does not resolve UUID spelling. */
export async function revokeDeadlineBypassLink(eventId: string, linkId: string) {
    await AppDataSource.getRepository(EventRegBypassLink).update({id: linkId, event: physicalEventReference(eventId)}, {revokedAt: now()});
}

/** Scope deadline-link records to their exact stored Event FK without changing opaque token or usage policy. */
function deadlineBypassQuery(eventId: string, manager: EntityManager, physical = false) {
    const query = manager.getRepository(EventRegBypassLink).createQueryBuilder('link');

    // Current token locking retains its physical scope without introducing an
    // implicit Event lock through a count subquery. Plain reads qualify fallback.
    return physical ? query.where({event: physicalEventReference(eventId)})
        : query.where(eventReferencePredicate(manager, 'link.event_id', ':deadlineEventId'), {deadlineEventId: eventId});
}

/** Load token state; the Event registration feature owns deadline and usage eligibility. */
export async function getDeadlineBypassToken(eventId: string, token: string, manager: EntityManager = AppDataSource.manager) {

    // Keep native equality available to the token index, then reject case,
    // accent and padding aliases of this opaque submitted security value.
    return deadlineBypassQuery(eventId, manager).andWhere('link.token = :deadlineToken', {deadlineToken: token})
        .andWhere(sqlTextEqual('link.token', ':deadlineToken')).take(1).getOne();
}

/** Lock token data on the supplied registration transaction before feature eligibility checks.
 * @param eventId Actual physical key from the caller's current admitted Event; no Event lookup or additional lock is acquired. */
export async function lockDeadlineBypassLink(manager: EntityManager, eventId: string, linkId: string): Promise<EventRegBypassLink | null> {
    return deadlineBypassQuery(eventId, manager, true).andWhere({id: linkId}).setLock('pessimistic_write').getOne();
}

/**
 * Record consumption after the feature checks the locked row. The caller must use the
 * same transaction for this write and registration: failure rolls both operations back.
 */
export async function consumeDeadlineBypassToken(
    linkId: string,
    profileId: string,
    manager: EntityManager,
): Promise<void> {
    await manager.getRepository(EventRegBypassLink).createQueryBuilder()
        .update(EventRegBypassLink)
        .set({usedCount: () => 'used_count + 1', profile: {id: profileId}, usedAt: () => 'CURRENT_TIMESTAMP'})
        .where({id: Equal(linkId)})
        .execute();
}

/** Store the selected header reference on the supplied manager; the image owner manages file lifetime and rollback. */
export async function updateHeaderImage(eventId: string, headerImg?: string | null, manager: EntityManager = AppDataSource.manager) {
    await manager.getRepository(Event).update(eventId, {headerImg});
}
