/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at http://www.apache.org/licenses/LICENSE-2.0
 */

/**
 * Coordinates shared entity lifecycle presentation, manual archive/restore commands and scheduled sweeps.
 * Pure archive policy owns inheritance/cutoffs; the DBAL owns coherent snapshots, lock order and writes.
 * This feature checks current root/parent authority and prepares requested receipts before commit,
 * keeping private placement, automatic scheduling and permanent deletion as distinct operations.
 * Prepared normalized entries recheck original Session and finite archival authority, while native
 * callers retain their existing owner/legacy admission and default postcommit lifecycle presentation.
 */

import Joi from 'joi';
import type {EntityManager} from 'typeorm';
import type {ApiSessionAdmissionEvidence} from '../../types/server/ApiServerTypes';
import type {ApiCommandPreparation} from '../../types/shared/ApiTypes';
import type {MutationResultContract} from '../../types/shared/ApiSchemas';
import {archiveKey, automaticArchiveCutoff, isEffectivelyArchived, validateArchiveAfterDays} from './archive/policy';
import {ApiProblem} from './api/errors';
import {declaredApiProblem} from './api/problem';
import {APIError} from './lib/errors';
import {requireSessionProfileId} from './lib/identity/session';
import {entityPermissionKey, evaluateEntities} from './permissions/legacy/evaluation';
import {sameUuid, uuidKey} from '../../common/lib/uuid';
import {createHourlyJob} from './lib/jobs';
import * as lifecycleService from './database/services/EntityLifecycleService';
import * as userService from './database/services/UserService';
import type {ArchivePresentation, ArchiveReference, ArchiveSnapshotEntry, ArchiveState, ArchiveTarget, LockedArchiveContext, PersonalVisibility, ArchiveAutomationPatch, PermissionArchiveReference} from '../../types/server/ArchiveTypes';
import type {EntityDescriptor, PermView, SessionLike, PermissionAuthorityAction} from '../../types/server/PermissionTypes';
import type {EntityMutationCompletion, EntityMutationOutcome} from '../../types/server/EntityTypes';
import type {Entity} from '../../types/server/UserTypes';
import settings from './settings';
import {permissionAuthorityReadContext, withPermissionOperationAuthority} from './permissions/management/administration';
import {permissionOperationAllowed} from './permissions/reading/reading';

// These guards are local to this application process. Database eligibility checks
// remain necessary because another process may run the same sweep concurrently.
let running: Promise<number> | undefined;

/** Run one metadata-only sweep with the initialized settings and a single captured time. */
export async function runEntityArchival(now: Date = new Date()): Promise<number> {

    // A disabled job still rejects invalid configuration consistently at startup.
    // The switch stops automatic writes only; manual archival is a separate API path.
    validateArchiveAfterDays(settings.value.autoArchiveAfterDays, now);
    if (!settings.value.autoArchiveEnabled) {
        return 0;
    }

    // Startup and timer calls share the same in-flight sweep. SQL eligibility
    // rechecks additionally protect against another application process's job.
    if (running) {
        return running;
    }
    running = archiveExpiredEntities(settings.value.autoArchiveAfterDays, now);
    try {
        const archived = await running;
        if (archived > 0) {
            console.log(`[entity-archival] Archived ${archived} entit${archived === 1 ? 'y' : 'ies'}.`);
        }
        return archived;
    } finally {

        // Release the guard after both success and failure. A rejected sweep must not
        // leave the hourly job permanently attached to the same rejected promise.
        running = undefined;
    }
}

/** Report the shared job's rejected sweep through its existing operational error channel without retrying the write. */
function reportArchivalFailure(error: unknown): void {
    console.error('[entity-archival] Archival failed:', error);
}

/** The shared timer owns registration; this module retains sweep/overlap policy. */
export const startEntityArchivalJob = createHourlyJob(runEntityArchival, reportArchivalFailure,
    () => settings.value.maintenanceJobIntervalMs);

/** Interpret locking reads; the feature rejects deletion or a parent changed after discovery. */
export function requireLockedArchiveRoot(context: LockedArchiveContext): ArchiveTarget {
    const root = context.root;
    if (!root || context.initialEventId === undefined) throw new APIError('Entity not found.', {}, 404);
    if (root.eventId !== context.initialEventId && !sameUuid(root.eventId, context.initialEventId)
        || (root.eventId && !context.parents.has(uuidKey(root.eventId)))) {
        throw new APIError('The linked event changed. Reload and try again.', {}, 409);
    }
    return root;
}

/** Save private placement only after its current target and overview membership
 * have been checked under the caller's existing lifecycle lock and manager. */
export async function savePersonalVisibility(profileId: string, reference: ArchiveReference, visibility: PersonalVisibility,
    manager: EntityManager, context: LockedArchiveContext): Promise<void> {

    // A previously rendered card supplies no authority after deletion or membership
    // loss. These checks still precede the only preference write on this transaction.
    const root = requireLockedArchiveRoot(context);
    if (!await userService.isOverviewMember(profileId, {...reference, id: root.id}, manager)) throw new APIError('This entity is not in your overview', {}, 403, {cause: 'OVERVIEW_MEMBERSHIP_LOST'});
    await userService.setVisibility(profileId, reference, visibility, manager);
}

// ─────────────────────────────────────────────────────────────────────────────
// Shared entity lifecycle administration
// Archival changes discovery, while deletion remains a separate owner action.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Resolve archival authority for an existing root, using the same rule for pages and commands.
 * Surveys deliberately retain their owner-only administration model. Other roots use
 * the permission engine's effective EDIT_META grant, which already includes ownership.
 * Anonymous viewers may read an archival notice but must never receive management controls.
 */
function mayManageArchival(reference: ArchiveReference, state: ArchiveState, session: SessionLike, permissions?: PermView): boolean {
    if (!session.profile) {
        return false;
    }
    if (reference.type === 'survey') {
        return sameUuid(session.profile.id, state.ownerId);
    }
    return permissions?.has('EDIT_META') ?? false;
}

/**
 * Derive lifecycle policy from raw, coherent reads. The DBAL supplies both timestamps;
 * deciding inheritance and independent scheduling stays in this feature. Overview
 * callers pass their existing snapshot so projection cannot race their page/count reads.
 */
export async function getArchiveStates(references: ArchiveReference[], snapshot?: Map<string, ArchiveSnapshotEntry>): Promise<Map<string, ArchiveState>> {
    const inputs = snapshot ?? await lifecycleService.getArchiveSnapshot(references);
    const states = new Map<string, ArchiveState>();
    for (const [key, {reference, root, parent}] of inputs) {
        states.set(key, {
            archived: isEffectivelyArchived(root.archivedAt, parent?.archivedAt ?? null),
            directArchived: root.archivedAt !== null,
            inheritedFromEventId: parent?.archivedAt ? parent.id : null,
            eventId: root.eventId,
            ownerId: root.ownerId,
            autoArchivePaused: Boolean(root.autoArchivePaused),
            hasAutomaticSchedule: hasIndependentSchedule(reference, root),
        });
    }
    return states;
}

/** Qualify lifecycle controls from their current direct/inherited state and the caller's independent archival authority. */
export function projectArchiveActions(state: ArchiveState, canManage: boolean): Pick<ArchivePresentation,
    'canManage' | 'canArchive' | 'canRestore' | 'canManageAutomation'> {
    return {canManage, canArchive: canManage && !state.directArchived,
        canRestore: canManage && state.directArchived && !state.inheritedFromEventId,
        canManageAutomation: canManage && state.hasAutomaticSchedule};
}

/**
 * Build card and page capabilities from one lifecycle snapshot and batched permissions.
 * The result is keyed by archiveKey(type + id), so callers can join it to heterogeneous
 * overview cards without making their templates interpret permissions or inherited state.
 * Only requested roots are returned; additional parent events are internal permission inputs.
 */
export async function getArchivePresentations(
    references: ArchiveReference[],
    session: SessionLike,
    snapshot?: Map<string, ArchiveSnapshotEntry>,
    manager?: EntityManager,
): Promise<Map<string, ArchivePresentation>> {

    // Reuse an existing overview/transaction snapshot. Without one, direct callers
    // keep their ordinary reads; a supplied manager keeps lifecycle and grants in
    // the versioned caller's same transaction, rather than starting a second read.
    const currentSnapshot = snapshot ?? await lifecycleService.getArchiveSnapshot(references, manager);
    const states = await getArchiveStates(references, currentSnapshot);

    // Linked events are internal permission inputs, including when discovery
    // selected only a child. Parent restoration links require their own view grant.
    const permissionTargets = new Map<string, ArchiveReference>();
    for (const reference of references) {

        // Queries resolve equivalent UUID spellings to one stored row. Use that
        // exact descriptor ID for permission inputs rather than the caller's alias.
        const stored = currentSnapshot.get(archiveKey(reference))?.reference;
        if (stored) permissionTargets.set(archiveKey(stored), stored);
    }
    for (const state of states.values()) {
        if (state.eventId) {
            const event: ArchiveReference = {type: 'event', id: state.eventId};
            const stored = currentSnapshot.get(archiveKey(event))?.reference;
            if (stored) permissionTargets.set(archiveKey(stored), stored);
        }
    }

    // Describe each existing root once for the shared permission evaluator. Surveys bypass
    // this path because their archival authority comes from ownership, not shared ACL grants.
    // For an event, its own ID supplies participant-audience membership; children use eventId.
    const descriptors: EntityDescriptor[] = [];
    for (const [key, reference] of permissionTargets) {
        const state = states.get(key);
        if (!state || reference.type === 'survey') {
            continue;
        }
        descriptors.push({
            entityType: reference.type,
            entityId: reference.id,
            ownerId: state.ownerId,
            eventId: reference.type === 'event' ? reference.id : state.eventId,
        });
    }
    const permissions = descriptors.length ? await evaluateEntities(descriptors, session, manager) : undefined;

    const presentations = new Map<string, ArchivePresentation>();
    for (const reference of references) {
        const key = archiveKey(reference);
        const state = states.get(key);
        if (!state) {

            // A root deleted after overview discovery must not leave behind an actionable card.
            continue;
        }
        const stored = permissionTargets.get(key)!;
        const canManage = mayManageArchival(reference, state, session,
            permissions?.get(entityPermissionKey(stored.type, stored.id)));

        // Keep authority distinct from currently available commands. An inherited archive
        // still allows a child to gain its own archive marker, but only restoring the parent
        // can remove inheritance. Automation controls exist only for independently dated roots.
        const presentation: ArchivePresentation = {...state, ...projectArchiveActions(state, canManage)};

        // Explain the governing event only to a viewer who may open it. Do not expose an
        // actionable parent link merely because the child is visible or independently owned.
        if (state.inheritedFromEventId) {
            const event = permissionTargets.get(archiveKey({type: 'event', id: state.inheritedFromEventId}));
            if (event && permissions?.get(entityPermissionKey(event.type, event.id))?.has('ACCESS_VIEW')) {
                presentation.eventUrl = `/event/${state.inheritedFromEventId}`;
            }
        }
        presentations.set(key, presentation);
    }
    return presentations;
}

/**
 * Prepare explicit renderer data for an entity page and its attached overview cards.
 * One presentation read gives the root notice and children a consistent lifecycle snapshot
 * during concurrent event archival. Missing children are omitted after permanent deletion;
 * the caller's original entity/card objects are left unchanged.
 */
export async function getArchiveView(reference: ArchiveReference, related: Entity[], session: SessionLike) {
    const states = await getArchivePresentations([reference, ...related], session);
    const relatedEntities: Entity[] = [];
    for (const item of related) {
        const archive = states.get(archiveKey(item));
        if (archive) {
            relatedEntities.push({...item, archive});
        }
    }
    return {archive: states.get(archiveKey(reference)), relatedEntities};
}

/**
 * Validate a command's narrow JSON contract, never a patch to persisted lifecycle fields.
 * Callers supply schemas that reject unknown keys. Disable coercion so values such as
 * "false" cannot silently become an accepted automation choice; absent bodies become {}.
 */
function validateArchiveBody<T>(schema: Joi.ObjectSchema<T>, body: unknown): T {
    const {error, value} = schema.validate(body ?? {}, {abortEarly: false, convert: false});
    if (error) {
        throw new APIError('Invalid archive request', {}, 400);
    }
    return value;
}

/** Check current authority against the locked root, using only ownership for a Survey. */
async function requireArchiveManagement(reference: ArchiveReference, root: ArchiveTarget, session: SessionLike, manager: EntityManager): Promise<void> {
    const descriptors: EntityDescriptor[] = [{entityType: reference.type, entityId: root.id, ownerId: root.ownerId,
        eventId: reference.type === 'event' ? root.id : root.eventId}];
    const allowed = reference.type === 'survey' ? sameUuid(session.profile?.id, root.ownerId)
        : (await evaluateEntities(descriptors, session, manager)).get(entityPermissionKey(reference.type, root.id))?.has('EDIT_META');
    if (!allowed) throw new APIError('Not allowed to manage archival', {}, 403);
}

/** Independent schedules exist only for standalone Event/Activity roots; this feature interprets the stored parent relation without writing it. */
function hasIndependentSchedule(reference: ArchiveReference, root: ArchiveTarget): boolean {
    return (reference.type === 'event' || reference.type === 'activity') && root.eventId === null;
}

/** Persist a direct marker once while retaining the original first timestamp and actual changed outcome. */
async function archiveRoot(manager: EntityManager, reference: ArchiveReference, root: ArchiveTarget, now: Date): Promise<EntityMutationOutcome> {
    const changed = !root.archivedAt;
    if (changed) await lifecycleService.updateLifecycleMetadata(manager, {...reference, id: root.id}, {archivedAt: now});
    return {changed, root: changed ? {...root, archivedAt: now} : root};
}

/** Restore only direct state; inherited archival refuses, and an independent schedule is paused by the same write. */
async function restoreRoot(manager: EntityManager, reference: ArchiveReference, context: LockedArchiveContext): Promise<EntityMutationOutcome> {
    const root = requireLockedArchiveRoot(context);
    const parent = root.eventId ? context.parents.get(uuidKey(root.eventId)) : null;
    if (parent?.archivedAt) throw new APIError('Restore the linked event before restoring this entity.', {eventId: parent.id}, 409);

    // Preserve the source operation's unconditional write/changed acknowledgement, even when direct archival was already clear.
    const patch = hasIndependentSchedule(reference, root) ? {archivedAt: null, autoArchivePaused: true} : {archivedAt: null};
    await lifecycleService.updateLifecycleMetadata(manager, {...reference, id: root.id}, patch);
    return {changed: true, root: {...root, ...patch}};
}

/** Persist the supported schedule pause without changing the archive timestamp or inventing linked-root schedules. */
async function pauseRoot(manager: EntityManager, reference: ArchiveReference, root: ArchiveTarget, paused: boolean): Promise<EntityMutationOutcome> {
    if (!hasIndependentSchedule(reference, root)) throw new APIError('Automatic archival is controlled by an event or a standalone activity plan.', {}, 409, {cause: 'ARCHIVE_SCHEDULE_UNAVAILABLE'});
    await lifecycleService.updateLifecycleMetadata(manager, {...reference, id: root.id}, {autoArchivePaused: paused});
    return {changed: root.autoArchivePaused !== paused, root: {...root, autoArchivePaused: paused}};
}

/** Set only direct archival; retries preserve the first timestamp and never copy it to children. */
export function archiveEntity(reference: ArchiveReference, body: unknown, session: SessionLike,
    now?: Date): Promise<ArchivePresentation | undefined>;

/** A feature can prepare its receipt under the existing archive lock without requesting shared presentation. */
export function archiveEntity<Result>(reference: ArchiveReference, body: unknown, session: SessionLike,
    now: Date | undefined, completion: EntityMutationCompletion<Result>): Promise<Result>;

/** Share archival policy and persistence, selecting prepared completion only when explicitly requested. */
export async function archiveEntity<Result>(reference: ArchiveReference, body: unknown, session: SessionLike,
    now: Date = new Date(), completion?: EntityMutationCompletion<Result>): Promise<ArchivePresentation | undefined | Result> {

    // Preserve command/profile/clock admission before the DBAL obtains lifecycle locks.
    validateArchiveBody(Joi.object({}).unknown(false), body);
    requireSessionProfileId(session);
    if (!Number.isFinite(now.getTime())) throw new APIError('Invalid archival time.', {}, 400);

    /** Authorize the current root and prepare a requested receipt before the direct marker commits. */
    async function archiveLocked(manager: EntityManager, context: LockedArchiveContext): Promise<Result | undefined> {
        const root = requireLockedArchiveRoot(context);
        await requireArchiveManagement(reference, root, session, manager);

        // Repeated archive commands retain the first timestamp and perform no additional write.
        const outcome = await archiveRoot(manager, reference, root, now);
        return completion ? completion.prepare(manager, outcome) : undefined;
    }
    const prepared = await lifecycleService.withLockedArchiveTarget(reference, archiveLocked);

    // Explicit feature receipts already passed their fallible preparation before commit.
    // The original presentation read remains the default for direct archive callers.
    if (completion) return prepared as Result;
    return (await getArchivePresentations([reference], session)).get(archiveKey(reference));
}

/**
 * A child cannot undo its parent's archive. Restoration also pauses an independent automatic
 * schedule in the same write, so the next sweep cannot immediately undo this explicit action.
 */
export function restoreEntity(reference: ArchiveReference, body: unknown, session: SessionLike): Promise<ArchivePresentation | undefined>;

/** Prepare an explicit feature receipt inside the shared restoration transaction. */
export function restoreEntity<Result>(reference: ArchiveReference, body: unknown, session: SessionLike,
    completion: EntityMutationCompletion<Result>): Promise<Result>;

/** Keep restoration presentation compatible while allowing precommit feature completion. */
export async function restoreEntity<Result>(reference: ArchiveReference, body: unknown, session: SessionLike,
    completion?: EntityMutationCompletion<Result>): Promise<ArchivePresentation | undefined | Result> {

    // Restoration accepts only its existing narrow command and an admitted profile.
    validateArchiveBody(Joi.object({}).unknown(false), body);
    requireSessionProfileId(session);

    /** Recheck parent inheritance, perform the established patch and prepare its receipt under the lock. */
    async function restoreLocked(manager: EntityManager, context: LockedArchiveContext): Promise<Result | undefined> {
        const root = requireLockedArchiveRoot(context);
        await requireArchiveManagement(reference, root, session, manager);

        // The same held restoration implementation supplies both direct and prepared operation outcomes.
        const outcome = await restoreRoot(manager, reference, context);
        return completion ? completion.prepare(manager, outcome) : undefined;
    }
    const prepared = await lifecycleService.withLockedArchiveTarget(reference, restoreLocked);

    // The explicit completion replaces only unused postcommit presentation; direct defaults remain intact.
    if (completion) return prepared as Result;
    return (await getArchivePresentations([reference], session)).get(archiveKey(reference));
}

/** Direct pause/resume retains its existing postcommit presentation. */
export function setAutomaticArchival(reference: ArchiveReference, body: unknown, session: SessionLike): Promise<ArchivePresentation | undefined>;

/** A scoped adapter can prepare its acknowledgement under the existing lifecycle locks. */
export function setAutomaticArchival<Result>(reference: ArchiveReference, body: unknown, session: SessionLike,
    completion: EntityMutationCompletion<Result>): Promise<Result>;

/** Explicit pause/resume affects scheduling only, never the current archive timestamp. */
export async function setAutomaticArchival<Result>(reference: ArchiveReference, body: unknown, session: SessionLike,
    completion?: EntityMutationCompletion<Result>): Promise<ArchivePresentation | undefined | Result> {

    // Admission and the schedule rule remain in their existing feature owner.
    const schema = Joi.object<ArchiveAutomationPatch>({paused: Joi.boolean().required()}).unknown(false);
    const value = validateArchiveBody(schema, body);
    requireSessionProfileId(session);

    /** Check the locked root and schedule, persist only its pause flag, then prepare an optional result before this transaction commits. */
    async function setPauseLocked(manager: EntityManager, context: LockedArchiveContext): Promise<Result | undefined> {
        const root = requireLockedArchiveRoot(context);
        await requireArchiveManagement(reference, root, session, manager);
        const outcome = await pauseRoot(manager, reference, root, value.paused);

        // The feature can recheck its captured parent scope and serialize a reply
        // before commit; direct callers keep their original presentation below.
        return completion ? completion.prepare(manager, outcome) : undefined;
    }
    const prepared = await lifecycleService.withLockedArchiveTarget(reference, setPauseLocked);
    if (completion) return prepared as Result;
    return (await getArchivePresentations([reference], session)).get(archiveKey(reference));
}

/**
 * Qualify only the adopted archival operation on its existing Session/actor/Event/root transaction.
 * Capture source and exact original Session evidence before waiting, then reuse the configured-store
 * generation validator in the coordinator's first lock stage. Current applicable authority and ordinary
 * Read precede lifecycle decisions. A scoped caller can require the held relationship and its own host admission
 * on this transaction before evaluating the command, without opening another lifecycle transaction.
 */
function withArchiveAuthority<Result>(reference: PermissionArchiveReference, input: ApiSessionAdmissionEvidence,
    action: PermissionAuthorityAction<Result>, admit?: PermissionAuthorityAction<void>): Promise<Result> {
    const resource = {resourceType: reference.type, resourceId: reference.id};
    return withPermissionOperationAuthority(resource, input, [], async (manager, context) => {

        // Validate the held host relationship before computing the child action's outcome.
        await admit?.(manager, context);
        if (!permissionOperationAllowed(permissionAuthorityReadContext(context), 'resource.archive.manage')) throw new ApiProblem('FORBIDDEN');
        return action(manager, context);
    });
}

/**
 * Archive one adopted root through the same direct-marker implementation as the native lifecycle entry.
 * Detach the new entry's clock before locks can wait. Retry retains the first timestamp and false changed
 * outcome, and fallible receipt preparation stays before commit. No records, files, policies or ordinary
 * actions are removed, and private parent identity is absent from the generated mutation result.
 */
export async function archivePermissionEntity(reference: PermissionArchiveReference, input: ApiSessionAdmissionEvidence,
    prepare?: ApiCommandPreparation<MutationResultContract>, now: Date = new Date(),
    admit?: PermissionAuthorityAction<void>): Promise<MutationResultContract> {
    const at = new Date(now.getTime());
    if (!Number.isFinite(at.getTime())) throw new APIError('Invalid archival time.', {}, 400);
    try {
        return await withArchiveAuthority(reference, input, async (manager, context) => {

            // The held physical root and original writer determine both the saved timestamp and this transaction's receipt.
            const outcome = await archiveRoot(manager, {type: context.resource.resourceType, id: context.resource.resourceId},
                requireLockedArchiveRoot(context.write), at);
            const result = {changed: outcome.changed};
            prepare?.(result);
            return result;
        }, admit);
    } catch (error) {
        throw classifyArchiveCommandError(error, true);
    }
}

/**
 * Restore direct state under current archival authority while retaining inherited-parent and schedule rules.
 * The shared writer keeps the native unconditional changed acknowledgement and pauses only an existing
 * independent Event/Activity schedule. Translate the original inherited conflict through its established
 * safe classifier, without turning it into parent Read/connection authority or revealing a parent link.
 */
export async function restorePermissionEntity(reference: PermissionArchiveReference, input: ApiSessionAdmissionEvidence,
    prepare?: ApiCommandPreparation<MutationResultContract>, admit?: PermissionAuthorityAction<void>): Promise<MutationResultContract> {
    try {
        return await withArchiveAuthority(reference, input, async (manager, context) => {

            // The original restore core refuses inherited archival before its exact current metadata write.
            const outcome = await restoreRoot(manager, {type: context.resource.resourceType, id: context.resource.resourceId}, context.write);
            const result = {changed: outcome.changed};
            prepare?.(result);
            return result;
        }, admit);
    } catch (error) {
        throw classifyArchiveCommandError(error, false);
    }
}

/**
 * Pause/resume an actual independent schedule through the native held writer and narrow boolean grammar.
 * Linked Activity and undated Packing/Drivers retain the existing unavailable-schedule refusal. The
 * current archive timestamp and business sources survive; preparation can roll back this same write,
 * and the reply supplies no postcommit legacy permission projection or protected Event context.
 */
export async function setPermissionAutomaticArchival(reference: PermissionArchiveReference, body: unknown,
    input: ApiSessionAdmissionEvidence, prepare?: ApiCommandPreparation<MutationResultContract>,
    admit?: PermissionAuthorityAction<void>): Promise<MutationResultContract> {
    const paused = validateArchiveBody(Joi.object<ArchiveAutomationPatch>({paused: Joi.boolean().required()}).unknown(false), body).paused;
    try {
        return await withArchiveAuthority(reference, input, async (manager, context) => {

            // Schedule support comes from the current saved root, never the caller's selected host or stale presentation.
            const outcome = await pauseRoot(manager, {type: context.resource.resourceType, id: context.resource.resourceId},
                requireLockedArchiveRoot(context.write), paused);
            const result = {changed: outcome.changed};
            prepare?.(result);
            return result;
        }, admit);
    } catch (error) {
        throw classifyArchiveCommandError(error, true);
    }
}

/** Keep inherited restoration distinct from a changed root/parent relationship. */
export function classifyArchiveCommandError(error: unknown, archived: boolean): unknown {
    if (error instanceof ApiProblem) return error;

    // A feature-owned schedule diagnostic is more specific than the generic
    // parent-change fallback. Feature prose/data never cross this adapter.
    const declared = declaredApiProblem(error);
    if (declared) return declared;
    if (error instanceof APIError && error.status === 409) {
        return new ApiProblem(!archived && Object.hasOwn(error.data, 'eventId') ? 'ARCHIVE_INHERITED' : 'ENTITY_CONTEXT_CHANGED');
    }
    return error;
}

/** Scheduled orchestration validates one clock/cutoff before the DBAL's conditional batch writes. */
export async function archiveExpiredEntities(afterDays: number, now: Date = new Date()): Promise<number> {
    return lifecycleService.archiveExpiredEntities(automaticArchiveCutoff(afterDays, now), now);
}
