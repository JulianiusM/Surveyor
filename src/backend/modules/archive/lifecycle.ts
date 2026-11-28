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
 * The operational commands recheck the original Session and current archival authority. Survey retains
 * its native owner-only admission and uses the same archive and restore persistence.
 */

import Joi from 'joi';
import type {EntityManager} from 'typeorm';
import type {ApiSessionAdmissionEvidence} from '../../../types/server/ApiServerTypes';
import type {ApiCommandPreparation} from '../../../types/shared/ApiTypes';
import type {MutationResultContract} from '../../../types/shared/ApiSchemas';
import {automaticArchiveCutoff, isEffectivelyArchived, validateArchiveAfterDays} from './policy';
import {ApiProblem} from '../api/errors';
import {declaredApiProblem} from '../api/problem';
import {APIError} from '../lib/errors';
import {requireSessionProfileId} from '../lib/identity/session';
import {sameUuid, uuidKey} from '../../../common/lib/uuid';
import {createHourlyJob} from '../lib/jobs';
import * as lifecycleService from '../database/services/EntityLifecycleService';
import type {ArchivePresentation, ArchiveReference, ArchiveSnapshotEntry, ArchiveState, ArchiveTarget, LockedArchiveContext, ArchiveAutomationPatch, PermissionArchiveReference} from '../../../types/server/ArchiveTypes';
import type {SessionLike, PermissionAuthorityAction} from '../../../types/server/PermissionTypes';
import type {EntityMutationOutcome} from '../../../types/server/EntityTypes';
import settings from '../settings';
import {permissionAuthorityReadContext, withPermissionOperationAuthority} from '../permissions/management/administration';
import {permissionOperationAllowed} from '../permissions/reading/reading';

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

// ─────────────────────────────────────────────────────────────────────────────
// Shared entity lifecycle administration
// Archival changes discovery, while deletion remains a separate owner action.
// ─────────────────────────────────────────────────────────────────────────────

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

/** Check inherent Survey ownership on the current locked root. */
function requireSurveyArchiveOwner(root: ArchiveTarget, profileId?: string): void {
    if (!sameUuid(profileId, root.ownerId)) throw new APIError('Not allowed to manage archival', {}, 403);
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

/** Use shared archival persistence for a standalone Survey after rechecking its locked owner. */
export async function setOwnedSurveyArchive(id: string, archived: boolean, session: SessionLike): Promise<void> {
    const reference: ArchiveReference = {type: 'survey', id};
    const archivedAt = archived ? new Date() : undefined;
    requireSessionProfileId(session);
    await lifecycleService.withLockedArchiveTarget(reference, async function changeOwnedSurveyArchive(manager, context) {
        const root = requireLockedArchiveRoot(context);
        requireSurveyArchiveOwner(root, session.profile?.id);

        // Capture the archive time before waiting. Restore keeps the shared unconditional marker write.
        if (archivedAt) await archiveRoot(manager, reference, root, archivedAt);
        else await restoreRoot(manager, reference, context);
    });
}

/** Persist the supported schedule pause without changing the archive timestamp or inventing linked-root schedules. */
async function pauseRoot(manager: EntityManager, reference: ArchiveReference, root: ArchiveTarget, paused: boolean): Promise<EntityMutationOutcome> {
    if (!hasIndependentSchedule(reference, root)) throw new APIError('Automatic archival is controlled by an event or a standalone activity plan.', {}, 409, {cause: 'ARCHIVE_SCHEDULE_UNAVAILABLE'});
    await lifecycleService.updateLifecycleMetadata(manager, {...reference, id: root.id}, {autoArchivePaused: paused});
    return {changed: root.autoArchivePaused !== paused, root: {...root, autoArchivePaused: paused}};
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
 * Archive one root through the shared direct-marker implementation.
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
 * independent Event/Activity schedule. Translate the inherited conflict through its established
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
 * and the reply contains only the saved mutation outcome.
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
