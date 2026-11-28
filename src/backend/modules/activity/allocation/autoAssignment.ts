/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 */

/**
 * Assembles Activity recommendation calculation contexts and coordinates guarded persistence/application.
 * Requirements and locked-context policy have their own participation owners; the pure fairness engine
 * receives complete captured values. Reviewed/generated history and assignment batches retain existing
 * transactions and freshness guards. One process-local coordinator owns scheduling/coalescing and uses
 * these same persistence operations, without granting request authority or changing saved work on reads.
 */

import type {
    RecommendationIdentityMode, AssignmentCandidate, SlotAssignmentMap,
    ActivityRecommendationPersistenceContext, ActivityLinkedPlanContext, AutoAssignmentContext,
    AutoAssignmentSlot, RecommendationInput, ActivityRecommendationContext,
    ActivityRecommendationOperationInput, ActivityRoleAssignmentReference,
    ActivityRecommendationPopulation, RecommendationJobExecutionScope, RecommendationJobReceipt,
} from '../../../../types/server/ActivityTypes';
import type {ApiCommandPreparation} from '../../../../types/shared/ApiTypes';

import type {EntityManager} from 'typeorm';
import {ActivityPlan} from '../../database/entities/activity/ActivityPlan';
import type {ActivitySlot} from '../../database/entities/activity/ActivitySlot';
import {ActivityAssignmentRecommendation} from '../../database/entities/activity/ActivityAssignmentRecommendation';

import type {ParticipantAttendance} from '../../../../types/shared/ActivityRequirementTypes';
import * as activityService from '../../database/services/activity/ActivityService';

import * as eventService from '../../database/services/event/EventService';

import * as recommendationService from '../../database/services/activity/ActivityRecommendationService';
import {APIError} from '../../lib/errors';
import {toAssignmentCandidate, normalizeRecommendationInput, recommendationInputKey} from '../participation/availability';
import type {ActivityAssignment} from '../../database/entities/activity/ActivityAssignment';
import {RecommendationJobCoordinator} from '../recommendations/recommendationJobs';
import {fingerprintRecommendationContext} from '../recommendations/recommendationFingerprint';
import {RecommendationQueueFullError} from '../recommendations/errors';
import {projectEventParticipants} from '../../lib/presentation/eventParticipants';
import {uuidKey, sameUuid, indexByUuid} from '../../../../common/lib/uuid';
import {generateFairRecommendations} from './fairAssignment';
import {
    countInclusiveDays, hasCompleteStayRequirements, toParticipantKey,
} from '../../../../common/activity/requirements';

import {requireActivityRequirementWork, requireRequirementConfiguration} from '../participation/requirements';
import {requireRecommendationContext} from '../participation/context';
import {assertActivityRoleCapacity, countActivityRoleLinks} from '../participation/roleCapacity';



/** Merge known participant identities in supplied group order.
 * Later nonnull attendance/name/role fields replace earlier values; missing
 * fields retain them, and the final result keeps stable participant-key order. */
export function mergeParticipants(...groups: ParticipantAttendance[][]): ParticipantAttendance[] {

    // Unknown identities cannot acquire an entry; each known key has one merge
    // target regardless of which captured source group supplied its fields.
    const participants = new Map<string, ParticipantAttendance>();
    for (const group of groups) {
        for (const source of group) {
            const participant = source.profileId ? {...source, profileId: uuidKey(source.profileId)} : source;
            const key = toParticipantKey(participant);
            if (key === "participant:unknown") continue;
            const existing = participants.get(key);
            participants.set(key, existing ? {
                ...existing,
                arrivalDate: participant.arrivalDate ?? existing.arrivalDate,
                departureDate: participant.departureDate ?? existing.departureDate,
                name: participant.name ?? existing.name,
                roleIds: participant.roleIds ?? existing.roleIds,
            } : participant);
        }
    }

    // Sort only the merged projection, preserving the input collections.
    return [...participants.values()].sort((a, b) => toParticipantKey(a).localeCompare(toParticipantKey(b)));
}

/** Project already loaded assignments into the existing slot display map without querying or changing saved rows. */
export function projectActivityAssignees(assignments: readonly ActivityAssignment[]): SlotAssignmentMap {

    // Each saved assignment contributes once in returned row order. Name
    // absence uses the existing marker; empty names and role-title order remain intact.
    const map: SlotAssignmentMap = {};

    for (const assignment of assignments) {
        const slotId = uuidKey(assignment.item.id);

        const name = assignment.profile.name ?? "—";

        const roles = assignment.activityAssignmentRoles.map(
            (ar) => ar.role.title
        );

        const assignee = {
            id: assignment.id,
            profileId: assignment.profile.id,
            name,
            roles,
        };

        if (!map[slotId]) map[slotId] = [];
        map[slotId].push(assignee);
    }

    return map;
}

/** Recover profile participant identities from the existing assignment-key map.
 * Non-profile keys contribute nothing; this projection invents no attendance,
 * role or display data from the associated slot collections. */
export function participantsFromAssignments(assignments: Record<string, AssignmentCandidate[]>): ParticipantAttendance[] {

    // Preserve the established key split and profile-only selection semantics.
    return Object.keys(assignments).flatMap((key) => {
        const [type, id] = key.split(":");
        return type === "profile" ? [{profileId: uuidKey(id)}] : [];
    });
}

/**
 * Assemble foreign commitments once from the saved relationship. Sibling roles, counts and
 * requirements deliberately stay out of the local participant projection. An active move
 * reserves its target but cannot release a commitment owned by a different plan's transaction.
 */
export async function buildLinkedPlanContext(plan: ActivityPlan, manager?: EntityManager): Promise<ActivityLinkedPlanContext> {
    const context: ActivityLinkedPlanContext = {plans: [], commitments: {}};
    if (!plan.eventId) return context;

    // Resolve siblings from the saved event relationship before reading their assignment/proposal evidence.
    const siblings = await activityService.getLinkedActivityPlans(plan.eventId, plan.id, manager);
    const byId = indexByUuid(siblings, sibling => sibling.id);
    const ids = siblings.map((sibling) => sibling.id);
    const [assignments, recommendations] = await Promise.all([
        activityService.getAssignmentsForPlans(ids, manager),
        recommendationService.getRecommendationsForPlans(ids, manager),
    ]);

    /** Preserve the existing local civil-day window before selecting identity evidence. */
    function withinLocalDates(slot: ActivitySlot): boolean {
        return slot.day >= plan.startDate && slot.day <= plan.endDate;
    }

    // Only in-range commitments and active target reservations enter this
    // participant index. Out-of-range identities and unused history stay inert.
    const committed = assignments.filter(row => withinLocalDates(row.item));
    const reserved = recommendations.filter(row => ['PENDING', 'APPROVED'].includes(row.status)
        && row.operation !== 'UNASSIGN' && withinLocalDates(row.item));
    for (const sibling of siblings) {
        context.plans.push({id: sibling.id, assignmentMode: sibling.assignmentMode, startDate: sibling.startDate, endDate: sibling.endDate});
    }

    /** Reserve only commitments falling within this plan's date range, retaining their foreign provenance. */
    function addCommitment(profileId: string, slot: ActivitySlot, sibling: ActivityPlan, recommendation?: ActivityAssignmentRecommendation): void {
        const key = toParticipantKey({profileId: uuidKey(profileId)});
        context.commitments[key] ??= [];
        context.commitments[key].push({
            ...toAssignmentCandidate(slot), title: slot.title, planId: sibling.id,
            planTitle: sibling.title, assignmentMode: sibling.assignmentMode,
            recommendationId: recommendation?.id, recommendationStatus: recommendation?.status,
            operation: recommendation?.operation, sourceItemId: recommendation?.sourceItem?.id ?? null,
        });
    }

    // Saved assignments always reserve time; active non-removal proposals additionally reserve their targets.
    for (const assignment of committed) {
        const sibling = byId.get(uuidKey(assignment.entityId));
        if (sibling) addCommitment(assignment.profile.id, assignment.item, sibling);
    }
    for (const recommendation of reserved) {
        const sibling = byId.get(uuidKey(recommendation.entityId));
        if (sibling) addCommitment(recommendation.profile.id, recommendation.item, sibling, recommendation);
    }
    return context;
}

/** Preserve saved row identity for review; context memory deliberately excludes it from allocation fingerprints. */
export function toRecommendationInput(recommendation: ActivityAssignmentRecommendation,
    identity: RecommendationIdentityMode = 'saved'): RecommendationInput {

    // Populate one fresh result in original property order. Memory never reads or inserts a saved row ID.
    const input = (identity === 'memory' ? {} : {id: recommendation.id}) as RecommendationInput;
    input.itemId = recommendation.item.id;
    input.profileId = recommendation.profile.id;
    input.status = recommendation.status;
    input.operation = recommendation.operation;
    input.sourceItemId = recommendation.sourceItem?.id ?? null;
    input.manual = recommendation.manual;
    input.hidden = recommendation.hidden;
    if (recommendation.pairingKnown) input.swapGroup = recommendation.swapGroup ?? null;
    if (identity === 'saved') return input;
    const memory = normalizeRecommendationInput(input, 'canonical');
    delete memory.id;
    return memory;
}

/** Validation belongs at the command boundary, including generated internal commands. */
export function normalizeRecommendationForPersistence(input: RecommendationInput): RecommendationInput {
    if (!input.itemId || !input.profileId) throw new APIError('Recommendation requires a slot and profile', input, 400);
    if (input.operation === 'REASSIGN' && (!input.sourceItemId || sameUuid(input.sourceItemId, input.itemId))) {
        throw new APIError('Reassignment requires a different source slot', input, 400, {cause: 'ACTIVITY_RECOMMENDATION_SOURCE_INVALID'});
    }
    return normalizeRecommendationInput(input);
}

/** Review commands recheck their original event/date context after acquiring the root lock. */
export async function saveReviewedRecommendations(
    planId: string, recommendations: RecommendationInput[], expected: ActivityRecommendationPersistenceContext,
    manager?: EntityManager,
): Promise<void> {
    const normalized = recommendations.map(normalizeRecommendationForPersistence);

    /** Revalidate relationship/date evidence under the owning transaction before replacing reviewed rows. */
    async function saveReviewed(manager: EntityManager): Promise<void> {

        // A concurrent relationship or date change must fail before any existing review history is replaced.
        const plan = await requireRecommendationContext(manager, planId, expected);

        // Persist through the held physical Root key; review evidence keeps its logical scope.
        await recommendationService.replaceRecommendations(plan.id, normalized, manager);
    }
    if (manager) await saveReviewed(manager);
    else await activityService.withActivityTransaction(saveReviewed);
}

/**
 * Atomically reconciles generated work without erasing manual drafts or review history.
 * Only generated pending rows are replaceable. A participant/slot pair matching rejection memory is
 * re-exposed as rejected instead of being inserted as a new pending recommendation.
 */
export async function saveGeneratedRecommendations(
    planId: string,
    recommendations: RecommendationInput[],
    expected?: ActivityRecommendationPersistenceContext,
    manager?: EntityManager,
    population?: ActivityRecommendationPopulation,
): Promise<void> {

    /** Reconcile generated candidates only after the locked context and optional input fingerprint still match. */
    async function saveGenerated(manager: EntityManager): Promise<void> {

        // Lock and validate first; no generated row is invalidated until its original input is confirmed current.
        const plan = await requireRecommendationContext(manager, planId, expected);

        // Every FK query/write below uses that current physical plan, while the
        // submitted job identity and fingerprint comparison remain unchanged.
        if (expected?.inputFingerprint) {
            const current = await buildPlanRecommendationContext(plan.id, undefined, manager, population);
            if (fingerprintRecommendationContext(current) !== expected.inputFingerprint) {
                throw new APIError('Activity plan inputs changed; generate recommendations again', {reason: 'activity-context-changed'}, 409, {cause: 'ACTIVITY_CONTEXT_CHANGED'});
            }
        }
        const normalized = recommendations.map(normalizeRecommendationForPersistence);
        await recommendationService.invalidateGeneratedRecommendations(manager, plan.id);

        if (!normalized.length) return;
        const preserved = await recommendationService.getRecommendations(plan.id, manager);

        // Accepted/manual work is deduplicated by the complete operation. Rejection memory
        // deliberately uses only participant plus target slot: regenerating another kind of
        // suggestion for that same target must not silently undo the organizer's rejection.
        const preservedKeys = new Set(preserved
            .filter((row) => row.status !== "REJECTED")
            .map((row) => recommendationInputKey(toRecommendationInput(row))));
        const rejectedByTarget = new Map(preserved
            .filter((row) => row.status === "REJECTED")
            .map((row) => [`${uuidKey(row.item.id)}:${uuidKey(row.profile.id)}`, row]));
        const rows: RecommendationInput[] = [];
        for (const recommendation of normalized) {
            const rejectedMemory = rejectedByTarget.get(`${uuidKey(recommendation.itemId)}:${uuidKey(String(recommendation.profileId))}`);
            if (rejectedMemory) {
                rows.push({
                    ...toRecommendationInput(rejectedMemory),
                    operation: recommendation.operation ?? "ASSIGN",
                    sourceItemId: recommendation.sourceItemId ?? null,
                    manual: false,
                    hidden: false,
                });
                continue;
            }
            if (preservedKeys.has(recommendationInputKey(recommendation))) continue;
            rows.push({...recommendation, id: undefined, status: 'PENDING', manual: false, hidden: false});
        }
        await recommendationService.saveRecommendations(plan.id, rows, manager);
    }
    if (manager) await saveGenerated(manager);
    else await activityService.withActivityTransaction(saveGenerated);
}

/** The final persistence check needs the relationship and dates that this read actually used. */
export function recommendationContext(plan: Pick<ActivityPlan, 'eventId' | 'startDate' | 'endDate'>): ActivityRecommendationContext {
    return {eventId: plan.eventId ? uuidKey(plan.eventId) : null, startDate: plan.startDate, endDate: plan.endDate};
}

/**
 * Assemble algorithm input at the feature boundary. Current registration and the explicit
 * external-assignee policy select participants; saved overrides contribute requirements only.
 * The worker receives values, never repositories or an independent authorization decision.
 */
export async function buildPlanRecommendationContext(
    planId: string,
    existingRecommendations?: ActivityAssignmentRecommendation[],
    manager?: EntityManager,
    population?: ActivityRecommendationPopulation,
): Promise<AutoAssignmentContext> {
    if (!manager) {

        /** Assemble all sources on the supplied snapshot manager without opening another nested read boundary. */
        async function readContext(snapshot: EntityManager): Promise<AutoAssignmentContext> {
            return buildPlanRecommendationContext(planId, existingRecommendations, snapshot, population);
        }
        return activityService.withActivityReadSnapshot(readContext);
    }
    const plan = await activityService.getActivityPlanById(planId, manager);
    if (!plan) throw new APIError('Activity plan not found', {planId}, 404);
    requireActivityRequirementWork(plan);
    const [requirementConfig, slots, existingAssignments, participantRoles] = await Promise.all([
        requireRequirementConfiguration(plan.id, manager),
        activityService.getActivitySlotsFlat(plan.id, manager) as Promise<AutoAssignmentSlot[]>,
        activityService.getParticipantAssignmentsWithSlots(plan.id, manager),
        activityService.getParticipantRolesForPlan(plan.id, manager),
    ]);

    existingRecommendations ??= await recommendationService.getRecommendations(plan.id, manager);
    const recommendationMemory = existingRecommendations.map(recommendation => toRecommendationInput(recommendation, 'memory'));
    const eventParticipants = plan.event
        ? await eventService.getEventParticipantRows(plan.event.id, manager).then(projectEventParticipants)
        : [];
    const participants = mergeParticipants(
        eventParticipants.map((participant) => ({
            profileId: participant.profileId ?? undefined,
            arrivalDate: participant.arrivalDate ?? undefined,
            departureDate: participant.departureDate ?? undefined,
            name: participant.name ?? undefined,
        })),

        // Existing external assignees remain eligible only under the plan's established
        // external policy (or for a standalone plan). Retained overrides are requirements,
        // never an independent source of participants after a relationship changes.
        population === 'registered-and-committed' || !plan.event || plan.allowExternalAssignees
            ? participantsFromAssignments(existingAssignments) : [],
    );
    const participantByKey = new Map(participants.map((participant) => [toParticipantKey(participant), participant]));
    for (const participantRole of participantRoles) {
        const participant = participantByKey.get(participantRole.participantKey);
        if (participant) participant.roleIds = participantRole.roleIds;
    }

    const context: AutoAssignmentContext = {
        plan: {
            eventId: plan.eventId ? uuidKey(plan.eventId) : null,
            allowExternalAssignees: plan.allowExternalAssignees,
            assignmentMode: plan.assignmentMode,
            generalRequiredShifts: plan.generalRequiredShifts,
            roundingMode: plan.roundingMode,
            startDate: plan.startDate,
            endDate: plan.endDate,
            allowOverfillAfterFull: plan.allowOverfillAfterFull,
            allowArrivalDayEvening: plan.allowArrivalDayEvening,
            allowDepartureDayMorning: plan.allowDepartureDayMorning,
        },
        slots: slots.map(slot => ({...slot, id: uuidKey(slot.id)})),
        participants,
        roleRequirements: requirementConfig.roleRequirements,
        overrides: requirementConfig.overrides,
        stayRequirements: requirementConfig.stayRequirements,
        existingAssignments: Object.fromEntries(Object.entries(existingAssignments).map(([key, assignments]) => [
            key, assignments.map(assignment => ({...assignment, id: uuidKey(assignment.id)})),
        ])),
        existingRecommendations: recommendationMemory,
        linkedPlans: await buildLinkedPlanContext(plan, manager),
    };

    // Warning consumers retain loaded references. Only this fresh worker snapshot
    // keys linked UUID values for deterministic calculation and fingerprinting.
    const linked = context.linkedPlans!;
    context.linkedPlans = {
        plans: linked.plans.map(plan => ({...plan, id: uuidKey(plan.id)})),
        commitments: Object.fromEntries(Object.entries(linked.commitments).map(([key, assignments]) => [key,
            assignments.map(assignment => ({...assignment, id: uuidKey(assignment.id),
                planId: assignment.planId ? uuidKey(assignment.planId) : assignment.planId,
                recommendationId: assignment.recommendationId ? uuidKey(assignment.recommendationId) : assignment.recommendationId,
                sourceItemId: assignment.sourceItemId ? uuidKey(assignment.sourceItemId) : assignment.sourceItemId})),
        ])),
    };
    return context;
}

/**
 * Applies a reviewed recommendation batch atomically. Reassignments release all
 * source slots before capacity is checked for their targets, which also makes a
 * two-row swap safe regardless of row order.
 */
export async function applyActivityRecommendationOperations(
    planId: string,
    operations: ActivityRecommendationOperationInput[],
    expected?: ActivityRecommendationContext,
    manager?: EntityManager,
    population?: ActivityRecommendationPopulation,
): Promise<void> {
    if (operations.length === 0) return;

    /** Validate and apply the complete reviewed write set under the current plan,
     * slot and assignment locks. Source removals and target additions are staged
     * together so capacity checks admit reciprocal swaps before persistence. */
    async function applyOperations(manager: EntityManager): Promise<void> {
        const plan = await requireRecommendationContext(manager, planId, expected);

        // Lock every referenced target/source and reject foreign or vanished
        // slots before examining assignment membership or constructing changes.
        const referencedSlotIds = [...new Set(operations.flatMap((operation) => [
            operation.itemId,
            ...(operation.sourceItemId ? [operation.sourceItemId] : []),
        ]).map(uuidKey))];
        const slots = await activityService.getLockedActivitySlots(manager, referencedSlotIds);
        if (slots.length !== referencedSlotIds.length || slots.some((slot) => !sameUuid(slot.entityId, planId))) {
            throw new APIError("Recommendation slot does not belong to this activity plan", {planId}, 400, {cause: 'ACTIVITY_RECOMMENDATION_TARGET_INVALID'});
        }
        const slotById = indexByUuid(slots, slot => slot.id);

        // Compare operations with the same locked assignment baseline. No staged
        // removal or addition changes the database until the whole batch passes.
        const assignments = await activityService.getLockedPlanAssignments(manager, plan.id);
        const registered = plan.eventId ? await activityService.getRegisteredProfileIds(manager, plan.eventId) : [];

        /** Key an actual slot/Profile pair by shared UUID value while preserving physical references for writes. */
        function pairKey(itemId: string, profileId: string): string {
            return `${uuidKey(itemId)}:${uuidKey(profileId)}`;
        }
        const assignmentByPair = new Map(
            assignments.map((assignment) => [pairKey(assignment.item.id, assignment.profile.id), assignment]),
        );

        // Retained drafts can name profiles from a former event. Recheck eligibility using
        // the now-locked relationship; saved overrides alone never authorize an assignment.
        if (plan.eventId) {
            const allowedProfiles = new Set(registered.map(uuidKey));
            if (population === 'registered-and-committed' || plan.allowExternalAssignees) {
                for (const assignment of assignments) allowedProfiles.add(uuidKey(assignment.profile.id));
            }
            for (const operation of operations) {
                if (!allowedProfiles.has(uuidKey(operation.profileId))) {
                    throw new APIError('Recommendations must target participants registered for this event', operation, 400, {cause: 'ACTIVITY_RECOMMENDATION_PARTICIPANT_REQUIRED'});
                }
            }
        }
        const removals = new Map<number, ActivityAssignment>();
        const additions: ActivityRecommendationOperationInput[] = [];
        const additionPairs = new Set<string>();

        // Each source may change once, and each proposed target pair must remain
        // unique; automatic moves cannot release an assignment holding named roles.
        for (const operation of operations) {
            const targetPair = pairKey(operation.itemId, operation.profileId);
            if (operation.operation === "ASSIGN") {
                if (assignmentByPair.has(targetPair) || additionPairs.has(targetPair)) {
                    throw new APIError("Participant is already assigned to the recommendation slot", operation, 409, {cause: 'ACTIVITY_RECOMMENDATION_ALREADY_ASSIGNED'});
                }
                additionPairs.add(targetPair);
                additions.push(operation);
                continue;
            }

            const sourceItemId = operation.operation === "REASSIGN"
                ? operation.sourceItemId
                : operation.itemId;
            if (!sourceItemId) {
                throw new APIError("Reassignment requires a source slot", operation, 400, {cause: 'ACTIVITY_RECOMMENDATION_SOURCE_INVALID'});
            }
            const source = assignmentByPair.get(pairKey(sourceItemId, operation.profileId));
            if (!source) {
                throw new APIError("Recommendation source assignment no longer exists", operation, 409, {cause: 'ACTIVITY_RECOMMENDATION_SOURCE_MISSING'});
            }
            if (removals.has(source.id)) {
                throw new APIError("An assignment can only be changed once per recommendation batch", operation, 409, {cause: 'ACTIVITY_RECOMMENDATION_CHANGE_DUPLICATE'});
            }

            if (operation.operation === "REASSIGN") {
                if (sameUuid(sourceItemId, operation.itemId)) {
                    throw new APIError("Reassignment target must differ from its source", operation, 400, {cause: 'ACTIVITY_RECOMMENDATION_SOURCE_INVALID'});
                }
                if (source.activityAssignmentRoles.some(({role}) => !role.isDefault)) {
                    throw new APIError("Assignments with named roles cannot be automatically reassigned", operation, 409, {cause: 'ACTIVITY_RECOMMENDATION_NAMED_ROLE'});
                }
                if (assignmentByPair.has(targetPair) || additionPairs.has(targetPair)) {
                    throw new APIError("Participant is already assigned to the recommendation slot", operation, 409, {cause: 'ACTIVITY_RECOMMENDATION_ALREADY_ASSIGNED'});
                }
                additionPairs.add(targetPair);
                additions.push(operation);
            }
            removals.set(source.id, source);
        }

        const projectedCounts = new Map<string, number>();

        // Calculate final occupancy before any write. Removing every source first permits
        // reciprocal moves between full slots; validating additions against the original
        // occupancy would wrongly reject those swaps or make the result depend on row order.
        for (const assignment of assignments) {
            if (!removals.has(assignment.id)) {
                const slotKey = uuidKey(assignment.item.id);
                projectedCounts.set(slotKey, (projectedCounts.get(slotKey) ?? 0) + 1);
            }
        }
        for (const addition of additions) {
            const target = slotById.get(uuidKey(addition.itemId))!;
            const count = projectedCounts.get(uuidKey(target.id)) ?? 0;
            if (!plan.allowOverfillAfterFull && target.maxAssignees != null && count >= target.maxAssignees) {
                throw new APIError("This activity slot is already full", addition, 409, {cause: 'ACTIVITY_FULL'});
            }
            projectedCounts.set(uuidKey(target.id), count + 1);
        }

        // Only the feature operation decides which removals/additions are valid. The DBAL receives
        // the resulting write set and applies it in this still-locked transaction.
        const rows: ActivityRoleAssignmentReference[] = [];
        if (additions.length) {
            let defaultRole = await activityService.getActivityRoleByName(manager, plan.id, 'default');
            if (defaultRole) {
                const roleId = defaultRole.id;
                const targetIds = [...new Set(additions.map(addition => uuidKey(addition.itemId)))];
                const configured = await activityService.getConfiguredSlotRoles(manager, targetIds, plan.id);
                const maxima = new Map(configured.filter(offer => offer.role.id === roleId && offer.maxQty != null)
                    .map(offer => [uuidKey(offer.itemId), offer.maxQty!]));
                const roleCounts = new Map<string, number>();

                // Use the same projected removals as slot capacity. A retained assignment consumes only its actual default links.
                for (const assignment of assignments) {
                    const slotKey = uuidKey(assignment.item.id);
                    if (!maxima.has(slotKey) || removals.has(assignment.id)) continue;
                    roleCounts.set(slotKey, (roleCounts.get(slotKey) ?? 0) + countActivityRoleLinks(assignment, roleId));
                }
                for (const addition of additions) {
                    const slotKey = uuidKey(addition.itemId);
                    const count = (roleCounts.get(slotKey) ?? 0) + 1;
                    assertActivityRoleCapacity(count, maxima.get(slotKey), addition);
                    roleCounts.set(slotKey, count);
                }
            } else {
                [defaultRole] = await activityService.ensureRoleId(plan.id, 'default', true, undefined, manager);
            }
            for (const addition of additions) rows.push({...addition,
                itemId: slotById.get(uuidKey(addition.itemId))!.id, roleId: defaultRole.id});
        }
        await activityService.writeAssignmentChanges(manager, plan.id, [...removals.keys()], rows);
    }
    if (manager) await applyOperations(manager);
    else await activityService.withActivityTransaction(applyOperations);
}

// Background persistence and HTTP edits consume the same locked feature operation.
// The coordinator performs scheduling/cache work and never chooses a database write policy.
const recommendationJobCoordinator = new RecommendationJobCoordinator({
    loadContext: loadRecommendationJobContext,
    persist: saveGeneratedRecommendations,
});

/** Recheck generation eligibility when a queued job actually begins. */
async function loadRecommendationJobContext(planId: string): Promise<AutoAssignmentContext> {

    // Queue waiting does not preserve an earlier assignment mode or input set.
    const context = await buildPlanRecommendationContext(planId);
    if (context.plan.assignmentMode === 'FREE') {
        throw new APIError('Automatic recommendations are disabled in free assignment mode', {planId}, 409, {cause: 'ACTIVITY_RECOMMENDATIONS_DISABLED'});
    }
    return context;
}

/**
 * Used under the plan lock after validation by relationship/date mutations. A later rollback
 * may conservatively cancel an in-flight calculation, but never changes saved assignments.
 */
export function invalidateEventContext(planId: string): void {
    recommendationJobCoordinator.invalidate(uuidKey(planId));
}

/** Refresh recommendations after application; jobs use the same persistence guard. */
export async function generateAndSaveRecommendations(planId: string, existing: ActivityAssignmentRecommendation[],
    scope?: RecommendationJobExecutionScope): Promise<RecommendationInput[]> {

    // Capture the saved input identity before computing recommendations outside the write transaction.
    const context = scope ? await scope.loadContext(planId) : await buildPlanRecommendationContext(planId, existing);
    const fingerprint = fingerprintRecommendationContext(context);
    const recommendations = generateFairRecommendations(context);

    // Reject stale computation before entering persistence, which repeats this guard under its own locks.
    const freshContext = scope ? await scope.loadContext(planId) : await buildPlanRecommendationContext(planId);
    if (fingerprintRecommendationContext(freshContext) !== fingerprint) {
        throw new APIError('Plan inputs changed while recommendations were being calculated', {}, 409, {cause: 'ACTIVITY_CONTEXT_CHANGED'});
    }

    // Persist against the exact event/date context and input fingerprint used by this calculation.
    await (scope?.persist ?? saveGeneratedRecommendations)(planId, recommendations, {
        eventId: context.plan.eventId ?? null,
        startDate: context.plan.startDate,
        endDate: context.plan.endDate,
        inputFingerprint: fingerprint,
    });
    return recommendations;
}

/** Admit explicit generation against saved requirements before enqueueing any work. */
export async function queueAutoGenerateRecommendations(planId: string, manager?: EntityManager,
    scope?: RecommendationJobExecutionScope, prepare?: ApiCommandPreparation<RecommendationJobReceipt>) {

    // Free assignment and incomplete stay requirements cannot start a useful job.
    const plan = await activityService.getActivityPlanById(planId, manager);
    if (!plan) throw new APIError('Activity plan not found', {planId}, 404);
    requireActivityRequirementWork(plan);
    if (plan.assignmentMode === "FREE") {
        throw new APIError('Automatic recommendations are disabled in free assignment mode', {planId}, 409, {cause: 'ACTIVITY_RECOMMENDATIONS_DISABLED'});
    }
    const requirementConfig = await requireRequirementConfiguration(plan.id, manager);
    const planDays = countInclusiveDays(plan.startDate, plan.endDate);
    if (!hasCompleteStayRequirements(planDays, requirementConfig.stayRequirements)) {
        throw new APIError(
            `Automatic recommendations need saved stay-duration requirements for days 1 through ${planDays}`,
            {planId},
            409,
            {cause: 'ACTIVITY_GENERATION_REQUIREMENTS_INCOMPLETE'},
        );
    }

    // The coordinator retains coalescing and queue capacity. Its trusted queue
    // failure carries the existing bounded retry advice rather than private text.
    try {
        const queued = recommendationJobCoordinator.enqueue(uuidKey(plan.id), scope, prepare);
        return {
            message: queued.coalesced ? 'Recommendation job already queued' : 'Recommendation job queued',
            job: queued.job,
            coalesced: queued.coalesced,
        };
    } catch (error) {
        if (error instanceof RecommendationQueueFullError) {
            throw new APIError(error.message, {retryAfter: 5}, 503, {cause: error});
        }
        throw error;
    }
}

/** Disclose a process-local job only within its originating Activity plan. */
export async function getAutoRecommendationJob(planId: string, jobId: string) {

    // A cached job identifier never authorizes access to another plan's result.
    const job = recommendationJobCoordinator.get(uuidKey(jobId));
    if (!job || !sameUuid(job.planId, planId)) {
        throw new APIError('Recommendation job not found', {planId, jobId}, 404);
    }
    return {job};
}
