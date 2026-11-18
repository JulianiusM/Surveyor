import type {ApiCommandPreparation} from '../../../../types/shared/ApiTypes';

/**
 * Owns Activity recommendation review, application and warning presentation workflows.
 * Submitted intent is reconciled with saved provenance/history, projected as a complete batch and
 * rechecked under the existing context locks before assignments and review state commit together.
 * Shared availability supplies pure warning facts; this owner classifies confirmable overlaps and
 * redacts sibling details after the full digest is formed. Recovery reads keep maintenance/enqueue disabled.
 */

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

import type {AssignmentCandidate, RecommendationApplicationSummary, RecommendationApplicationResult, RecommendationGenerationOutcome, ActivityRecommendationOperationInput, RecommendationWarningPreview, AssignmentWarning, AssignmentWarningPreview, RecommendationInput, RecommendationWarningResult, SlotAssignmentMap, RecommendationBatchInput, RecommendationCandidateInput, RecommendationProfileReference} from '../../../../types/server/ActivityTypes';
import type {ActivityRecommendationPopulation, ActivityRecommendationWorkspacePreparation,
    ActivityRecommendationApplicationPreparation, ActivityRecommendationWarningPreparation} from '../../../../types/server/ActivityTypes';

import {
    generateAndSaveRecommendations, queueAutoGenerateRecommendations, toRecommendationInput,
    normalizeRecommendationForPersistence, saveReviewedRecommendations, recommendationContext,
    applyActivityRecommendationOperations, buildLinkedPlanContext, projectActivityAssignees,
} from '../allocation/autoAssignment';
import {
    requireRequirementConfiguration, buildParticipantAttendanceMap, isActivityOversized,
} from '../participation/requirements';
import {requireRecommendationContext} from '../participation/context';
import type {EntityManager} from 'typeorm';
import Joi from 'joi';
import {activityRecommendationOperations, activityRecommendationStatuses} from '../../../../common/generated/domainChoices';
import {ENTITIES} from '../../../../common/lib/entityIdentity';
import {projectEventParticipants} from '../../lib/util';
import {uuidKey, sameUuid, indexByUuid} from '../../../../common/lib/uuid';
import type {ParticipantAttendance} from '../../../../types/shared/ActivityRequirementTypes';
import {
    toParticipantName, toParticipantKey,
} from '../../../../common/activity/requirements';
import {ActivityAssignmentRecommendation} from '../../database/entities/activity/ActivityAssignmentRecommendation';
import {ActivityPlan} from '../../database/entities/activity/ActivityPlan';
import * as recommendationService from '../../database/services/ActivityRecommendationService';
import * as activityService from '../../database/services/ActivityService';

import * as eventService from '../../database/services/EventService';
import {APIError} from '../../lib/errors';
import type {SessionLike, PermBundle} from '../../../../types/server/PermissionTypes';
import {Request} from 'express';
import crypto from 'node:crypto';
import {
    buildRecommendationWarnings, collectAssignmentWarnings, toAssignmentCandidate, normalizeRecommendationInput,
    recommendationInputKey, requireRecommendationWarningTargets,
} from '../participation/availability';
import {evaluateEntities, entityPermissionKey} from '../../permissions/legacy/evaluation';

import {ActivitySlot} from '../../database/entities/activity/ActivitySlot';

/** Decode review rows while preserving legacy statuses, operation defaults and collected form diagnostics. */
function preprocessRecommendationUpdate(body: any) {

    // Validate row shape and reassignment source semantics before returning normalized review input.
    const schema = Joi.object({
        recommendations: Joi.array()
            .items(
                Joi.object({
                    id: Joi.string().uuid().optional(),
                    itemId: Joi.string().uuid().required(),
                    profileId: Joi.string().uuid().required(),
                    status: Joi.string().valid(...activityRecommendationStatuses).optional(),
                    operation: Joi.string().valid(...activityRecommendationOperations).default("ASSIGN"),
                    sourceItemId: Joi.string().uuid().allow(null).optional(),
                    manual: Joi.boolean().optional(),
                    swapGroup: Joi.string().allow(null).optional().custom((value, helpers) =>
                        typeof value === 'string' && Array.from(value).length > 128 ? helpers.error('string.max', {limit: 128}) : value),
                }).custom((recommendation, helpers) => {

                    // A reassignment needs a distinct source; normal assignment/removal retain their existing shapes.
                    if (
                        recommendation.operation === "REASSIGN"
                        && (!recommendation.sourceItemId || sameUuid(recommendation.sourceItemId, recommendation.itemId))
                    ) {
                        return helpers.error("any.custom", {
                            message: "Reassignment requires a different source slot",
                        });
                    }
                    return recommendation;
                })
            )
            .default([]),
    });

    const {error, value} = schema.validate(body, {abortEarly: false, allowUnknown: true});
    if (error) {
        const msg = error.details.map((d: any) => d.message).join(', ');
        throw new APIError(msg, body, 400);
    }

    const validated = value as RecommendationBatchInput;
    return {recommendations: validated.recommendations.map((recommendation) => normalizeRecommendationInput(recommendation))};
}

/** Allow automatic generation only for an empty Required-mode workspace with a valid reached deadline. */
function shouldAutoGenerateRecommendations(plan: ActivityPlan, recommendations: unknown[]): boolean {

    // Free mode, absent deadline and existing rows bypass generation; only then interpret the saved instant.
    if (plan.assignmentMode === "FREE" || !plan.bindingDeadline || recommendations.length > 0) {
        return false;
    }

    const deadline = new Date(plan.bindingDeadline);
    if (Number.isNaN(deadline.getTime())) return false;

    return deadline.getTime() <= Date.now();
}

/**
 * Applied rows and automatic rejection restrictions are intentionally absent from the review
 * GUI. A subsequent save must merge that history back instead of treating omission as deletion.
 */
export function preserveRecommendationHistory(
    existing: ActivityAssignmentRecommendation[],
    submitted: RecommendationInput[],
): RecommendationInput[] {

    // Retain omitted applied/generated-rejection history, deduplicating by saved identity and operation key.
    const submittedIds = new Set(submitted.flatMap((recommendation) => recommendation.id ? [uuidKey(recommendation.id)] : []));
    const submittedKeys = new Set(submitted.map(recommendationInputKey));
    const hiddenHistory = existing
        .filter((recommendation) =>
            recommendation.status === "APPLIED"
            || (recommendation.status === "REJECTED" && !recommendation.manual))
        .filter((recommendation) => !submittedIds.has(uuidKey(recommendation.id)))
        .map(recommendation => toRecommendationInput(recommendation))
        .filter((recommendation) => !submittedKeys.has(recommendationInputKey(recommendation)));
    return [...submitted, ...hiddenHistory];
}

/**
 * Preserve current-plan provenance by saved ID, then assignment details when that ID is absent or stale.
 * A new proposal receives a server-owned row identity. Rejected manual work is equivalent to deletion;
 * rejected generated work remains as hidden allocation memory.
 */
function reconcileSubmittedRecommendations(
    existing: ActivityAssignmentRecommendation[],
    submitted: RecommendationInput[],
): RecommendationInput[] {

    // A known current-plan row keeps priority when its assignment details are edited.
    // A stale or foreign ID cannot suppress the existing assignment-detail provenance lookup.
    const byId = indexByUuid(existing, (recommendation) => recommendation.id);
    const byKey = new Map(existing.map((recommendation) => [
        recommendationInputKey(toRecommendationInput(recommendation)),
        recommendation,
    ]));

    const resolved = submitted.map((recommendation): RecommendationInput => {
        const persisted = (recommendation.id ? byId.get(uuidKey(recommendation.id)) : undefined)
            ?? byKey.get(recommendationInputKey(recommendation));
        const manual = persisted?.manual ?? Boolean(recommendation.manual);
        return {
            ...recommendation,

            // Unknown client IDs cannot select saved rows outside this plan; genuine new manual work remains valid.
            id: persisted?.id,
            manual,
            ...(recommendation.swapGroup !== undefined ? {swapGroup: recommendation.swapGroup}
                : persisted?.pairingKnown ? {swapGroup: persisted.swapGroup ?? null} : {}),
            hidden: recommendation.status === "REJECTED" || recommendation.status === "APPLIED",
        };
    });

    requireRecommendationPairs(resolved, false);
    return resolved.filter((recommendation) => {

        // Remove rejected manual work and its reciprocal move together, retaining generated rejection memory.
        if (recommendation.manual && recommendation.status === "REJECTED") return false;
        if (!recommendation.manual || typeof recommendation.swapGroup !== 'string') {
            return true;
        }
        const rejectedReciprocal = resolved.some((candidate) =>
            candidate.manual
            && candidate.status === "REJECTED"
            && candidate.swapGroup === recommendation.swapGroup);
        return !rejectedReciprocal;
    });
}

/** Validate explicit pair intent without inferring any relationship from legacy endpoints. */
function requireRecommendationPairs(recommendations: RecommendationInput[], applying: boolean): void {
    const groups = new Map<string, RecommendationInput[]>();

    // Unknown legacy reassignments remain readable/savable, but an organizer
    // must explicitly classify an approved operation before applying it.
    for (const recommendation of recommendations) {
        if (recommendation.operation === 'REASSIGN' && recommendation.swapGroup === undefined
            && applying && recommendation.status === 'APPROVED') {
            throw new APIError('Choose a swap partner or an independent move before applying', {}, 409,
                {cause: 'ACTIVITY_SWAP_PAIR_REQUIRED'});
        }
        if (typeof recommendation.swapGroup !== 'string') continue;
        const group = groups.get(recommendation.swapGroup) ?? [];
        group.push(recommendation);
        groups.set(recommendation.swapGroup, group);
    }

    // A group is exactly two distinct participants moving between reciprocal
    // slots in this plan. Ordinary target validation retains plan ownership.
    for (const group of groups.values()) {
        const [first, second] = group;
        if (group.length !== 2 || first!.operation !== 'REASSIGN' || second!.operation !== 'REASSIGN'
            || sameUuid(first!.profileId, second!.profileId)
            || !sameUuid(first!.itemId, second!.sourceItemId) || !sameUuid(first!.sourceItemId, second!.itemId)) {
            throw new APIError('A swap must identify exactly two reciprocal moves', {}, 409,
                {cause: 'ACTIVITY_SWAP_PAIR_REQUIRED'});
        }
        if (applying && group.some(row => row.status === 'APPROVED') && group.some(row => row.status !== 'APPROVED')) {
            throw new APIError('Approve both swap legs before applying', {}, 409, {cause: 'ACTIVITY_SWAP_PAIR_REQUIRED'});
        }
    }
}

/** Retain the existing post-application generation gate for Required plans after their deadline. */
function shouldRegenerateRecommendationsAfterApply(plan: ActivityPlan): boolean {

    // A missing or malformed deadline never enables follow-up generation.
    if (plan.assignmentMode === "FREE" || !plan.bindingDeadline) return false;
    const deadline = new Date(plan.bindingDeadline);
    return !Number.isNaN(deadline.getTime()) && deadline.getTime() <= Date.now();
}

/** Classify existing workspace maintenance without persisting before consumed identity evidence is checked. */
function classifyWorkspaceMaintenance(recommendations: ActivityAssignmentRecommendation[], assignees: SlotAssignmentMap, enabled: boolean) {
    const fulfilledIds: string[] = [];
    const obsoletePendingIds: string[] = [];
    const obsoleteApprovedIds: string[] = [];
    if (!enabled) return {fulfilledIds, obsoletePendingIds, obsoleteApprovedIds};

    // Preserve the original status/pair rules and annotate only these loaded
    // presentation rows. The caller still owns the original three DBAL batches.
    for (const recommendation of recommendations) {
        if (!['PENDING', 'APPROVED'].includes(recommendation.status)) continue;
        const operation = recommendation.operation ?? 'ASSIGN';
        const hasTarget = (assignees[uuidKey(recommendation.item.id)] ?? [])
            .some(assignee => sameUuid(assignee.profileId, recommendation.profile.id));
        const sourceSlotId = operation === 'REASSIGN'
            ? recommendation.sourceItem?.id
            : operation === 'UNASSIGN' ? recommendation.item.id : undefined;
        const hasSource = sourceSlotId
            ? (assignees[uuidKey(sourceSlotId)] ?? []).some(assignee => sameUuid(assignee.profileId, recommendation.profile.id)) : false;
        const fulfilled = (operation === 'ASSIGN' && hasTarget)
            || (operation === 'REASSIGN' && hasTarget && !hasSource)
            || (operation === 'UNASSIGN' && !hasSource);
        if (fulfilled) {
            fulfilledIds.push(recommendation.id);
            recommendation.status = 'APPLIED';
        } else if (operation === 'REASSIGN' && (!hasSource || hasTarget)) {
            if (recommendation.status === 'PENDING') obsoletePendingIds.push(recommendation.id);
            else {
                obsoleteApprovedIds.push(recommendation.id);
                recommendation.status = 'REJECTED';
            }
        }
    }
    return {fulfilledIds, obsoletePendingIds, obsoleteApprovedIds};
}

/** Workspace entry maintains saved proposals; the versioned recovery read
 * explicitly disables those effects while sharing the same safe presentation inputs.
 * Optional name provenance belongs only to versioned presentation, not standard JSON. */
export async function getRecommendations(planId: string, session?: SessionLike, maintain = true, includeNameProvenance = false,
    preparation?: ActivityRecommendationWorkspacePreparation) {
    const manager = preparation?.manager;
    const population = preparation ? 'registered-and-committed' : undefined;

    // Both entry and recovery use existing feature reads rather than a second domain model.
    const plan = await activityService.getActivityPlanById(planId, manager);
    if (!plan) {
        throw new APIError('Activity plan not found', {planId}, 404);
    }

    // Resolve the source first so every FK read uses its retained physical key.
    const [requirementConfig, initialRecommendations, slots, assignments, assignees] = await Promise.all([
        requireRequirementConfiguration(plan.id, manager, false),
        recommendationService.getRecommendations(plan.id, manager),
        activityService.getActivitySlotsFlat(plan.id, manager),
        activityService.getParticipantAssignmentsWithSlots(plan.id, manager),
        activityService.getActivitySlotAssigneeRows(plan.id, manager).then(projectActivityAssignees),
    ]);

    // Reuse this existing roster read before any maintenance can write: the
    // eventual attendance/name indexes consume these same Profile identities.
    // This remains the original nontransactional workflow, not an atomic snapshot.
    const eventParticipants = plan.event ? await eventService.getEventParticipantRows(plan.event.id, manager).then(projectEventParticipants) : [];
    const maintenance = classifyWorkspaceMaintenance(initialRecommendations, assignees, maintain);
    const recommendations = initialRecommendations.filter(
        (recommendation) => !maintenance.obsoletePendingIds.includes(recommendation.id),
    );
    const visibleRecommendations = recommendations.filter(
        (recommendation) => !recommendation.hidden && recommendation.status !== "APPLIED",
    );

    // The original batches remain together, after source proof and before job
    // admission/warnings. Classification changes no database state on rejection.
    if (maintain) {
        await Promise.all([
            recommendationService.markRecommendationsApplied(plan.id, maintenance.fulfilledIds, manager),
            recommendationService.deleteRecommendations(plan.id, maintenance.obsoletePendingIds, manager),
            recommendationService.markRecommendationsRejected(plan.id, maintenance.obsoleteApprovedIds, manager),
        ]);
    }
    let autoGenerationJob;

    // If the binding deadline passed and no recommendations exist, seed them automatically
    const generationRequested = maintain && !isActivityOversized(plan) && shouldAutoGenerateRecommendations(plan, recommendations);
    if (generationRequested && !preparation) {
        const queued = await queueAutoGenerateRecommendations(planId);
        autoGenerationJob = queued.job;
    }

    // Warnings retain their existing server projection and sibling privacy filtering.
    const normalized = visibleRecommendations.map((rec) => ({
        itemId: rec.item.id,
        profileId: rec.profile.id,
        status: rec.status,
        operation: rec.operation,
        sourceItemId: rec.sourceItem?.id ?? null,
        manual: rec.manual,
    }));

    const warnings = await collectRecommendationWarnings(planId, normalized, false, manager, [], population);
    const attendance = await buildParticipantAttendanceMap(
        plan,
        requirementConfig.overrides,
        assignments,
        normalized,
        eventParticipants,
        manager,
    );

    // Attendance also describes committed historical work. Restrict the manual picker
    // to the same current-event policy used by validation and automatic generation.
    const registeredProfileIds = new Set(eventParticipants.map((participant) => participant.profileId ? uuidKey(participant.profileId) : participant.profileId));
    if (preparation) for (const participantKey of Object.keys(assignments)) registeredProfileIds.add(uuidKey(participantKey.replace(/^profile:/u, '')));
    const restrictToRegistered = Boolean(plan.eventId) && !plan.allowExternalAssignees;

    /** Restrict picker options by current registration when external assignees are disabled, without dropping historical display rows. */
    function isSelectableParticipant(participant: ParticipantAttendance): boolean {
        return !restrictToRegistered || Boolean(participant.profileId && registeredProfileIds.has(uuidKey(participant.profileId)));
    }

    // Calculation keys are canonical; the workspace's selectors and saved rows
    // share the actual loaded profile spelling. Reuse already loaded references without another query.
    const profileReferences = indexByUuid([
        ...eventParticipants.flatMap((participant) => participant.profileId ? [{profileId: participant.profileId}] : []),
        ...recommendations.map((recommendation) => ({profileId: recommendation.profile.id})),
        ...Object.values(assignees).flat(),
    ], (participant) => participant.profileId);
    const participants = Object.values(attendance).filter(isSelectableParticipant).map((participant) => {
        const profileId = participant.profileId
            ? profileReferences.get(uuidKey(participant.profileId))?.profileId ?? participant.profileId
            : null;
        return {
            key: toParticipantKey({profileId}),
            profileId,
            label: toParticipantName({...participant, profileId}),
            ...(includeNameProvenance ? {nameIsFallback: !participant.name} : {}),
            arrivalDate: participant.arrivalDate ?? null,
            departureDate: participant.departureDate ?? null,
        };
    });

    const slotOptions = slots.map((slot) => ({
        id: slot.id,
        title: slot.title,
        day: slot.day,
        startTime: slot.startTime,
        endTime: slot.endTime,
    }));
    const slotById = indexByUuid(slotOptions, (slot) => slot.id);
    const existingAssignmentOptions = Object.entries(assignees).flatMap(([slotId, slotAssignees]) => {

        // A concurrently absent slot cannot provide an actionable assignment option.
        const item = slotById.get(uuidKey(slotId));
        if (!item) return [];
        return slotAssignees.map((assignee) => ({
            item,
            profile: {id: assignee.profileId, name: assignee.name},
            roles: assignee.roles,
        }));
    });

    return {
        recommendations: visibleRecommendations,
        warnings: preparation ? await preparation.presentWarnings(warnings) : await presentRecommendationWarnings(planId, warnings, session),
        participantOptions: participants, // Frontend expects participantOptions
        slots: slotOptions,
        existingAssignments: existingAssignmentOptions,
        autoGenerationJob,
        ...(preparation ? {generationRequested} : {}),
    };
}

/** Reconcile submitted review provenance, persist the validated history and return current safe warnings. */
export async function updateRecommendations(planId: string, body: any, session?: SessionLike) {

    // Load the owning plan and existing rows before resolving client intent against persisted provenance.
    const plan = await activityService.getActivityPlanById(planId);
    if (!plan) throw new APIError('Activity plan not found', {planId}, 404);
    const submitted = preprocessRecommendationUpdate(body).recommendations;
    const existingRecommendations = await recommendationService.getRecommendations(plan.id);
    const recommendations = reconcileSubmittedRecommendations(existingRecommendations, submitted);
    await validateRecommendationTargets(planId, recommendations, true);
    await saveReviewedRecommendations(
        planId,
        preserveRecommendationHistory(existingRecommendations, recommendations),
        recommendationContext(plan),
    );
    const warnings = await collectRecommendationWarnings(planId, recommendations);
    return {message: 'Recommendations updated', warnings: await presentRecommendationWarnings(planId, warnings, session)};
}

/**
 * Resolve owned identity, assignment-detail provenance and review states once for preview and application.
 * New manual rows remain valid without granting unknown client IDs authority over saved rows.
 */
export async function loadRecommendationReview(planId: string, body: any, manager: EntityManager, heldPlan?: ActivityPlan,
    population?: ActivityRecommendationPopulation) {

    // Use either the submitted review or current saved rows, then validate and normalize within the supplied snapshot.
    const plan = heldPlan ?? await activityService.getActivityPlanById(planId, manager);
    if (!plan) throw new APIError('Activity plan not found', {planId}, 404);
    const existing = await recommendationService.getRecommendations(plan.id, manager);
    const reviewed = body?.recommendations !== undefined
        ? reconcileSubmittedRecommendations(existing, preprocessRecommendationUpdate(body).recommendations)
        : existing.map(recommendation => toRecommendationInput(recommendation));
    await validateRecommendationTargets(planId, reviewed, true, manager, population);
    return {existing, reviewed: reviewed.map(normalizeRecommendationForPersistence)};
}

/** Block the same pair of reciprocal moves together, preserving the existing swap contract. */
function includeBlockedSwapLegs(recommendations: RecommendationInput[], blocked: Set<string>): void {

    // Only explicit reviewed provenance can carry blocking to another move.
    // Independent reciprocal operations never acquire an inferred partner.
    for (const recommendation of recommendations) {
        if (typeof recommendation.swapGroup !== 'string') continue;
        const reciprocal = recommendations.find((candidate) => candidate !== recommendation
            && candidate.swapGroup === recommendation.swapGroup);
        if (reciprocal && (blocked.has(recommendationInputKey(recommendation)) || blocked.has(recommendationInputKey(reciprocal)))) {
            blocked.add(recommendationInputKey(recommendation));
            blocked.add(recommendationInputKey(reciprocal));
        }
    }
}

/** Separate hard eligibility/capacity failures from overlap warnings that may be acknowledged. */
function hasBlockingRecommendationWarning(result: RecommendationWarningResult): boolean {

    // Only confirmable overlaps may proceed; all named hard constraints block the candidate.
    for (const warning of result.warnings) {
        if (warning.type === 'overlap') {
            if (!warning.confirmable) return true;
        } else if (['ineligible_participant', 'outside_attendance', 'arrival_time_restricted',
            'departure_time_restricted', 'over_capacity'].includes(warning.type)) return true;
    }
    return false;
}

/**
 * Recompute the projected schedule whenever a blocked operation is removed. Its source then
 * remains occupied, so another operation cannot rely on a removal that will never commit.
 * All overlap exceptions require a separate acknowledgement of the resulting final conflicts.
 */
export async function prepareRecommendationApplication(planId: string, reviewed: RecommendationInput[], manager: EntityManager,
    population?: ActivityRecommendationPopulation) {
    requireRecommendationPairs(reviewed, true);

    // Start from approved rows and repeatedly remove blocked operations until the projected occupancy is stable.
    const approved = reviewed.filter((recommendation) => recommendation.status === 'APPROVED');
    let applicable = approved;
    const blocked = new Set<string>();
    const resultsByKey = new Map<string, RecommendationWarningResult>();
    while (applicable.length > 0) {
        const selected = new Set(applicable.map(recommendationInputKey));
        const otherProposals = reviewed.filter((recommendation) => !selected.has(recommendationInputKey(recommendation)));
        const results = await collectRecommendationWarnings(planId, applicable, false, manager, otherProposals, population);
        const newlyBlocked = new Set<string>();
        for (const result of results) {
            const key = recommendationInputKey(result.recommendation);
            resultsByKey.set(key, result);
            if (hasBlockingRecommendationWarning(result)) newlyBlocked.add(key);
        }
        includeBlockedSwapLegs(applicable, newlyBlocked);
        if (newlyBlocked.size === 0) break;
        for (const key of newlyBlocked) blocked.add(key);
        applicable = applicable.filter((recommendation) => !blocked.has(recommendationInputKey(recommendation)));
    }
    const warnings: RecommendationWarningResult[] = [];
    const confirmable: RecommendationWarningResult[] = [];
    for (const recommendation of approved) {
        const result = resultsByKey.get(recommendationInputKey(recommendation));
        if (!result) continue;
        warnings.push(result);
        if (!blocked.has(recommendationInputKey(recommendation))) confirmable.push(result);
    }
    return {applicable, warnings, skipped: blocked.size, overlapConfirmation: overlapConfirmation(planId, confirmable)};
}

/** Read-only draft preview: staging and confirmation share the server's full event collision model. */
export async function getRecommendationWarningPreview(
    planId: string, body: any, session?: SessionLike,
): Promise<RecommendationWarningPreview> {

    /** Prepare draft warnings on one read snapshot without persisting review or assignment changes. */
    async function previewReview(manager: EntityManager): Promise<RecommendationWarningPreview> {
        return previewRecommendationReview(planId, body, manager, session);
    }
    return activityService.withActivityReadSnapshot(previewReview);
}

/** Prepare the complete read-only review/application warning model and opaque digest before source-qualified human projection. */
export async function previewRecommendationReview(planId: string, body: any, manager: EntityManager, session?: SessionLike,
    preparation?: ActivityRecommendationWarningPreparation): Promise<RecommendationWarningPreview> {
    const population = preparation ? 'registered-and-committed' : undefined;

    // Resolve current provenance and the complete application projection before selecting any human warning facts.
    const {reviewed} = await loadRecommendationReview(planId, body, manager, undefined, population);
    const prepared = await prepareRecommendationApplication(planId, reviewed, manager, population);
    const warnings = await collectRecommendationWarnings(planId, reviewed, false, manager, [], population);

    // Approved rows retain actual blocked-source consequences; projection never changes the complete confirmation digest.
    const byKey = new Map(prepared.warnings.map((result) => [recommendationInputKey(result.recommendation), result]));
    const combined = warnings.map((result) => byKey.get(recommendationInputKey(result.recommendation)) ?? result);
    return {warnings: preparation ? await preparation.presentWarnings(combined) : await presentRecommendationWarnings(planId, combined, session, manager),
        overlapConfirmation: prepared.overlapConfirmation};
}

/**
 * Persist review state, validated assignments and applied history under the same event/plan
 * locks. Confirmation is checked before any write; a changed conflict leaves the draft intact.
 */
export async function applyRecommendations(planId: string, body?: any, session?: SessionLike,
    prepare?: ApiCommandPreparation<RecommendationApplicationSummary>): Promise<RecommendationApplicationResult> {

    /** Retain the existing transaction around the shared reviewed application and its synchronous preparation. */
    async function applyReviewed(manager: EntityManager) {
        const result = await applyRecommendationReview(planId, body, manager, session);
        prepare?.(result.summary);
        return result;
    }
    const result = await activityService.withActivityTransaction(applyReviewed);
    let generationOutcome: RecommendationGenerationOutcome = 'not-required';
    if (result.regenerate) {
        try {

            // Generation retains its own snapshots, freshness guards and transaction.
            // It never replays the assignment operation whose commit already finished.
            const history = await recommendationService.getRecommendations(result.physicalPlanId);
            await generateAndSaveRecommendations(planId, history);
            generationOutcome = 'complete';
        } catch (error) {
            generationOutcome = 'failed';
            console.error('[activity] Suggestion refresh failed after committed application:', error);
        }
    }

    // Only select a finite outcome after commit; response projection/preparation
    // has already finished and cannot turn this success into business rejection.
    return {...result.summary, generationOutcome};
}

/**
 * Apply one complete reviewed batch on its actual caller-owned transaction, retaining provenance,
 * complete collision/overlap acknowledgement, native capacity/role/default rules and status history.
 * Legacy and normalized callers share these writes. A normalized caller supplies its separate current
 * information projection and asserts the actual FK-write set before replacement/additions begin.
 */
export async function applyRecommendationReview(planId: string, body: any, manager: EntityManager, session?: SessionLike,
    preparation?: ActivityRecommendationApplicationPreparation) {
    const population = preparation ? 'registered-and-committed' : undefined;

    // Lock and recheck plan context before calculating the final applicable set or persisting review state.
    const plan = await requireRecommendationContext(manager, planId);
    const {existing, reviewed} = await loadRecommendationReview(planId, body, manager, plan, population);
    const prepared = await prepareRecommendationApplication(planId, reviewed, manager, population);
    requireOverlapConfirmation(prepared.overlapConfirmation, body?.overlapConfirmation);

    // Review replacement and assignment changes occur only after the final collision acknowledgement passes.
    const replacement = body?.recommendations !== undefined ? preserveRecommendationHistory(existing, reviewed) : undefined;
    const operations: ActivityRecommendationOperationInput[] = [];
    const appliedKeys = new Set<string>();
    for (const recommendation of prepared.applicable) {
        operations.push({itemId: recommendation.itemId, profileId: recommendation.profileId!,
            operation: recommendation.operation ?? 'ASSIGN', sourceItemId: recommendation.sourceItemId});
        appliedKeys.add(recommendationInputKey(recommendation));
    }
    preparation?.requireProfileReferences([
        ...(replacement?.map(row => uuidKey(row.profileId!)) ?? []),
        ...operations.filter(row => row.operation !== 'UNASSIGN').map(row => uuidKey(row.profileId)),
    ]);
    if (replacement) await recommendationService.replaceRecommendations(plan.id, replacement, manager);
    await applyActivityRecommendationOperations(planId, operations, recommendationContext(plan), manager, population);

    // Mark only the persisted rows actually applied in this same transaction before projecting safe warnings.
    const persisted = await recommendationService.getRecommendations(plan.id, manager);
    const appliedIds: string[] = [];
    for (const recommendation of persisted) {
        if (recommendation.status === 'APPROVED' && appliedKeys.has(recommendationInputKey(toRecommendationInput(recommendation)))) {
            appliedIds.push(recommendation.id);
        }
    }
    await recommendationService.markRecommendationsApplied(plan.id, appliedIds, manager);
    const summary: RecommendationApplicationSummary = {
        message: 'Applied ' + operations.length + ' recommendation' + (operations.length === 1 ? '' : 's'),
        applied: operations.length, skipped: prepared.skipped,
        warnings: preparation ? await preparation.presentWarnings(prepared.warnings)
            : await presentRecommendationWarnings(planId, prepared.warnings, session, manager)};

    // Each caller prepares its complete finite receipts before its own transaction can commit.
    return {regenerate: summary.applied > 0 && shouldRegenerateRecommendationsAfterApply(plan), summary, physicalPlanId: plan.id};
}

/** Classify manual/required-priority overlap exceptions at the feature boundary while retaining complete collision evidence. */
function classifyRecommendationOverlaps(plan: ActivityPlan, results: RecommendationWarningResult[]): void {
    for (const result of results) {
        for (const warning of result.warnings) {
            if (warning.type !== 'overlap') continue;
            const details = warning.overlapDetails ?? [];

            // Required-plan priority applies only when every observed conflict belongs to a foreign free plan.
            // Manual proposals may also be confirmed; neither exception changes the collision evidence.
            const requiredPriority = plan.assignmentMode === 'REQUIRED' && details.length > 0
                && details.every((conflict) => conflict.planId && !sameUuid(conflict.planId, plan.id) && conflict.assignmentMode === 'FREE');
            warning.requiredPriority = requiredPriority;
            warning.confirmable = Boolean(result.recommendation.manual) || requiredPriority;
            if (warning.overlapTarget) {
                warning.overlapTarget = {...warning.overlapTarget, planId: plan.id, assignmentMode: plan.assignmentMode};
            }
        }
    }
}

/**
 * Bind confirmation to the operation and complete observed collision state. The browser receives
 * only an opaque digest; changing a sibling's mode, timebox, proposal or assignment revokes it.
 * This is acknowledgement, not authorization: all ownership/eligibility checks still run.
 */
export function overlapConfirmation(planId: string, results: RecommendationWarningResult[]): string | undefined {
    const collisions: string[] = [];

    // Normalize every confirmable collision with its complete foreign assignment/proposal state.
    for (const result of results) {
        for (const warning of result.warnings) {
            if (warning.type !== 'overlap' || !warning.confirmable) continue;
            const details: string[] = [];
            for (const conflict of warning.overlapDetails ?? []) {
                details.push(JSON.stringify([
                    conflict.planId ? uuidKey(conflict.planId) : conflict.planId, uuidKey(conflict.id),
                    conflict.day, conflict.startTime, conflict.endTime, conflict.assignmentMode,
                    conflict.recommendationId ? uuidKey(conflict.recommendationId) : conflict.recommendationId,
                    conflict.recommendationStatus, conflict.operation,
                    conflict.sourceItemId ? uuidKey(conflict.sourceItemId) : conflict.sourceItemId,
                ]));
            }
            const target = warning.overlapTarget;
            const targetIdentity = target ? {...target, id: uuidKey(target.id),
                planId: target.planId ? uuidKey(target.planId) : target.planId,
                recommendationId: target.recommendationId ? uuidKey(target.recommendationId) : target.recommendationId,
                sourceItemId: target.sourceItemId ? uuidKey(target.sourceItemId) : target.sourceItemId} : target;
            collisions.push(JSON.stringify([recommendationInputKey(result.recommendation), targetIdentity,
            warning.requiredPriority, details.sort()]));
        }
    }
    if (!collisions.length) return undefined;

    // Stable ordering makes the digest independent of query order while binding it to this plan and review.
    return crypto.createHash('sha256').update(JSON.stringify([uuidKey(planId), collisions.sort()])).digest('hex');
}

/** Require deliberate confirmation of the current overlap review when one exists. */
export function requireOverlapConfirmation(expected: string | undefined, submitted: unknown): void {

    // An older review digest cannot approve changed or newly discovered collisions.
    if (expected && submitted !== expected) {
        throw new APIError('Review the current overlap warnings and confirm again before applying this assignment',
            {reason: 'activity-overlap-confirmation-required'}, 409, {cause: 'ACTIVITY_OVERLAP_CONFIRMATION_REQUIRED'});
    }
}

/**
 * Detection includes every sibling, while disclosure follows the existing permission engine.
 * Do not expose hidden foreign IDs, titles or proposal state through warning details. The generic
 * warning remains useful, and the already-computed opaque confirmation still covers hidden data.
 */
export async function presentRecommendationWarnings(
    planId: string, results: RecommendationWarningResult[], session?: SessionLike, manager?: EntityManager,
): Promise<RecommendationWarningResult[]> {

    // Determine which sibling plans may disclose their details before projecting any warning content.
    const plan = await activityService.getActivityPlanById(planId, manager);
    const siblings = plan?.eventId ? await activityService.getLinkedActivityPlans(plan.eventId, plan.id, manager) : [];
    const visible = new Set<string>();
    if (session) {
        const descriptors = siblings.map((sibling) => ({
            entityType: ENTITIES.ACTIVITY, entityId: sibling.id, ownerId: sibling.ownerId, eventId: sibling.eventId,
        }));
        const permissions = await evaluateEntities(descriptors, session, manager);
        for (const sibling of siblings) {
            const permission = permissions.get(entityPermissionKey('activity', sibling.id));
            if (permission?.has('ACCESS_VIEW') && permission.has('ACCESS_PARTICIPANTS')) visible.add(uuidKey(sibling.id));
        }
    }
    const presented: RecommendationWarningResult[] = [];
    for (const result of results) {
        const warnings: AssignmentWarning[] = [];
        for (const warning of result.warnings) {
            if (warning.type !== 'overlap') {
                warnings.push(warning);
                continue;
            }
            const details: AssignmentCandidate[] = [];
            for (const conflict of warning.overlapDetails ?? []) {
                if (!conflict.planId || sameUuid(conflict.planId, planId) || visible.has(uuidKey(conflict.planId))) details.push(conflict);
            }
            warnings.push({...warning, conflicts: details.map((conflict) => conflict.id), overlapDetails: details});
        }
        presented.push({recommendation: result.recommendation, warnings});
    }
    return presented;
}

/** Build one projected warning set from current saved context and the supplied candidate batch. */
export async function collectRecommendationWarnings(
    planId: string, recommendations: RecommendationInput[], validateTargets = true, manager?: EntityManager,
    otherProposals: RecommendationInput[] = [],
    population?: ActivityRecommendationPopulation,
): Promise<RecommendationWarningResult[]> {

    // Read and validate the candidate targets before combining local and linked-plan commitments.
    if (!manager) {

        /** Reuse one captured manager for every warning source instead of recursively opening another snapshot. */
        async function readWarnings(snapshot: EntityManager): Promise<RecommendationWarningResult[]> {
            return collectRecommendationWarnings(planId, recommendations, validateTargets, snapshot, otherProposals, population);
        }
        return activityService.withActivityReadSnapshot(readWarnings);
    }
    if (validateTargets) await validateRecommendationTargets(planId, recommendations, false, manager, population);
    const activeRecommendations = recommendations.filter(
        (recommendation) => recommendation.status == null
            || recommendation.status === "PENDING"
            || recommendation.status === "APPROVED",
    );
    const plan = await activityService.getActivityPlanById(planId, manager);
    if (!plan) throw new APIError('Activity plan not found', {planId}, 404);
    const [requirementConfig, slots, existingAssignments] = await Promise.all([
        requireRequirementConfiguration(plan.id, manager, false),
        activityService.getActivitySlotsFlat(plan.id, manager),
        activityService.getParticipantAssignmentsWithSlots(plan.id, manager),
    ]);

    // Preserve the warning engine's structural target outcome before qualifying
    // participant groups. Normal mutation-target validation already proves these
    // same active Profile inputs on this manager.
    const slotsById = requireRecommendationWarningTargets(slots, activeRecommendations);

    const slotCapacities: Record<string, number> = {};
    if (plan && !plan.allowOverfillAfterFull) {
        const assignedCounts: Record<string, number> = {};
        for (const assignments of Object.values(existingAssignments)) {
            for (const assignment of assignments) {
                const key = uuidKey(assignment.id);
                assignedCounts[key] = (assignedCounts[key] ?? 0) + 1;
            }
        }

        for (const slot of slots) {
            if (slot.maxAssignees != null) {
                const key = uuidKey(slot.id);
                slotCapacities[key] = Math.max((slot.maxAssignees ?? 0) - (assignedCounts[key] ?? 0), 0);
            }
        }
    }

    const eventParticipants = plan?.event ? await eventService.getEventParticipantRows(plan.event.id, manager).then(projectEventParticipants) : [];
    const participantAttendance = plan
        ? await buildParticipantAttendanceMap(
            plan,
            requirementConfig.overrides,
            existingAssignments,
            activeRecommendations.map((recommendation) => ({
                itemId: recommendation.itemId,
                profileId: recommendation.profileId!,
            })),
            eventParticipants,
            manager,
        )
        : {};

    const linkedAssignments = plan ? (await buildLinkedPlanContext(plan, manager)).commitments : {};

    // Unselected local proposals reserve their targets for diagnostics, but never release
    // their sources or consume ordinary capacity in the batch that is actually being applied.
    const reservedProposals = otherProposals.filter(row => ['PENDING', 'APPROVED'].includes(row.status ?? 'PENDING')
        && row.operation !== 'UNASSIGN' && slotsById.has(uuidKey(row.itemId)));
    for (const proposal of reservedProposals) {
        const slot = slotsById.get(uuidKey(proposal.itemId));
        if (!slot) continue;
        const key = toParticipantKey({profileId: proposal.profileId ? uuidKey(proposal.profileId) : proposal.profileId});
        linkedAssignments[key] ??= [];
        linkedAssignments[key].push({...toAssignmentCandidate(slot), title: slot.title, planId,
            assignmentMode: plan?.assignmentMode, recommendationId: proposal.id, recommendationStatus: proposal.status});
    }
    const warnings = buildRecommendationWarnings({
        slots,
        recommendations: activeRecommendations,
        existingAssignments,
        linkedAssignments,
        participantAttendance,
        slotCapacities,
        allowOverfill: Boolean(plan?.allowOverfillAfterFull),
        attendancePolicy: {
            allowArrivalDayEvening: plan?.allowArrivalDayEvening,
            allowDepartureDayMorning: plan?.allowDepartureDayMorning,
        },
    });

    // The review read must remain available after relinking. Keep old drafts/history
    // visible with a precise warning, while mutation paths still reject ineligible targets.
    if (!validateTargets && plan?.eventId) {
        const eligible = new Set(eventParticipants.map((participant) => participant.profileId ? uuidKey(participant.profileId) : participant.profileId));
        if (population === 'registered-and-committed' || plan.allowExternalAssignees) {
            for (const participantKey of Object.keys(existingAssignments)) {
                eligible.add(uuidKey(participantKey.replace(/^profile:/, '')));
            }
        }
        for (const warning of warnings) {
            if (warning.recommendation.profileId && !eligible.has(uuidKey(warning.recommendation.profileId))) {
                warning.warnings.push({type: 'ineligible_participant'});
            }
        }
    }
    if (plan) classifyRecommendationOverlaps(plan, warnings);
    return warnings;
}

/** Validate referenced slots, optional assignment state and participant eligibility without writing proposals.
 * Reuse the supplied manager when present; otherwise retain the existing independent DBAL reads rather than an atomic snapshot. */
export async function validateRecommendationTargets(planId: string, recommendations: RecommendationCandidateInput[], validateAssignmentState = false,
    manager?: EntityManager, population?: ActivityRecommendationPopulation) {

    // Read only this plan's current activities and commitments through the DBAL.
    const plan = await activityService.getActivityPlanById(planId, manager);
    if (!plan) {
        throw new APIError('Activity plan not found', {planId}, 404);
    }
    const [slots, assignees] = await Promise.all([
        activityService.getActivitySlotsFlat(plan.id, manager),
        activityService.getActivitySlotAssigneeRows(plan.id, manager).then(projectActivityAssignees),
    ]);

    const allowedSlotIds = new Set(slots.map((slot) => uuidKey(slot.id)));
    const invalidSlot = recommendations.find((recommendation) => !allowedSlotIds.has(uuidKey(recommendation.itemId)));
    if (invalidSlot) {
        throw new APIError('Recommendation slot does not belong to this activity plan', invalidSlot, 400, {cause: 'ACTIVITY_RECOMMENDATION_TARGET_INVALID'});
    }
    const invalidSourceSlot = recommendations.find(
        (recommendation) => recommendation.sourceItemId && !allowedSlotIds.has(uuidKey(recommendation.sourceItemId)),
    );
    if (invalidSourceSlot) {
        throw new APIError('Recommendation source slot does not belong to this activity plan', invalidSourceSlot, 400, {cause: 'ACTIVITY_RECOMMENDATION_TARGET_INVALID'});
    }

    // Only live submitted intents enter Profile pair/source/eligibility tests.
    // Applied or rejected history and unrelated roster namespaces stay inert.
    const activeProfileInputs = recommendations.filter(row => !['APPLIED', 'REJECTED'].includes(row.status ?? 'PENDING'));

    // Applying a batch additionally requires consistent source/target pairs;
    // history rows already applied or rejected are not pending assignment intents.
    if (validateAssignmentState) {
        const targetPairs = new Set<string>();
        const sourcePairs = new Set<string>();
        for (const recommendation of recommendations) {
            if (["APPLIED", "REJECTED"].includes(recommendation.status ?? "PENDING")) continue;
            const operation = recommendation.operation ?? "ASSIGN";
            const targetPair = `${uuidKey(recommendation.itemId)}:${recommendation.profileId ? uuidKey(recommendation.profileId) : recommendation.profileId}`;
            if (operation !== "UNASSIGN") {
                if (targetPairs.has(targetPair)) {
                    throw new APIError('Duplicate recommendation target', recommendation, 409, {cause: 'ACTIVITY_RECOMMENDATION_DUPLICATE'});
                }
                targetPairs.add(targetPair);
            }
            const targetAssignees = assignees[uuidKey(recommendation.itemId)] ?? [];
            const targetAssignment = targetAssignees.find(
                (assignee) => sameUuid(assignee.profileId, recommendation.profileId),
            );
            if (operation === "ASSIGN" && targetAssignment) {
                throw new APIError('Participant is already assigned to the recommendation slot', recommendation, 409, {cause: 'ACTIVITY_RECOMMENDATION_ALREADY_ASSIGNED'});
            }
            const sourceItemId = operation === "REASSIGN"
                ? recommendation.sourceItemId
                : operation === "UNASSIGN"
                    ? recommendation.itemId
                    : null;
            if (sourceItemId) {
                const sourcePair = `${uuidKey(sourceItemId)}:${recommendation.profileId ? uuidKey(recommendation.profileId) : recommendation.profileId}`;
                if (sourcePairs.has(sourcePair)) {
                    throw new APIError('An assignment can only be changed once per recommendation batch', recommendation, 409, {cause: 'ACTIVITY_RECOMMENDATION_CHANGE_DUPLICATE'});
                }
                sourcePairs.add(sourcePair);
                const sourceAssignment = (assignees[uuidKey(sourceItemId)] ?? []).find(
                    (assignee) => sameUuid(assignee.profileId, recommendation.profileId),
                );
                if (!sourceAssignment) {
                    throw new APIError('Recommendation source assignment no longer exists', recommendation, 409, {cause: 'ACTIVITY_RECOMMENDATION_SOURCE_MISSING'});
                }
                if (
                    operation === "REASSIGN"
                    && sourceAssignment.roles.some((role) => role !== "default")
                ) {
                    throw new APIError(
                        'Assignments with named roles cannot be automatically reassigned',
                        recommendation,
                        409,
                        {cause: 'ACTIVITY_RECOMMENDATION_NAMED_ROLE'},
                    );
                }
            }
            if (operation === "REASSIGN" && targetAssignment) {
                throw new APIError('Participant is already assigned to the recommendation slot', recommendation, 409, {cause: 'ACTIVITY_RECOMMENDATION_ALREADY_ASSIGNED'});
            }
        }
    }

    // Linked-event membership constrains new recommendations. Existing assignees
    // remain eligible only through the plan's explicit external-assignee setting.
    if (!plan.event?.id) return;

    const eventParticipants = await eventService.getEventParticipantRows(plan.event.id, manager).then(projectEventParticipants);
    const allowedProfileIds = new Set(
        eventParticipants.flatMap((participant) => participant.profileId ? [uuidKey(participant.profileId)] : []),
    );
    if (population === 'registered-and-committed' || plan.allowExternalAssignees) {
        Object.values(assignees).flat().forEach((assignee) => allowedProfileIds.add(uuidKey(assignee.profileId)));
    }
    const invalidProfile = recommendations.find(
        (recommendation) => !['APPLIED', 'REJECTED'].includes(recommendation.status ?? 'PENDING')
            && recommendation.profileId && !allowedProfileIds.has(uuidKey(recommendation.profileId)),
    );
    if (invalidProfile) {
        throw new APIError('Recommendations must target participants registered for this event', invalidProfile, 400, {cause: 'ACTIVITY_RECOMMENDATION_PARTICIPANT_REQUIRED'});
    }
}

/** Select self by default; an explicit other profile requires the existing assignment-management grant. */
function resolveWarningTarget(
    session: Request["session"],
    permData: PermBundle | undefined,
    body: RecommendationProfileReference = {},
) {

    // Check delegated authority before accepting a submitted identity; anonymous self selection remains an error.
    if (body.profileId) {
        const isManager = permData?.entity?.has('MANAGE_ASSIGNMENTS');
        if (!isManager) {
            throw new APIError("Insufficient permissions to view warnings for other participants", body, 403);
        }
        return {profileId: uuidKey(body.profileId)};
    }

    if (session?.profile?.id) return {profileId: uuidKey(session.profile.id)};

    throw new APIError("Unknown profile", body, 401);
}

/** Return the established warning-only result through the shared snapshot preview, retaining its target admission and redaction. */
export async function getAssignmentWarnings(
    planId: string,
    slotId: string,
    session: Request["session"],
    permData?: PermBundle,
    body?: RecommendationProfileReference,
) {
    return (await getAssignmentWarningPreview(planId, slotId, session, permData, body)).warnings;
}

/** The existing warning read remains available; HTTP clients also receive its confirmation digest. */
export async function getAssignmentWarningPreview(
    planId: string, slotId: string, session: Request['session'], permData?: PermBundle,
    body?: RecommendationProfileReference,
): Promise<AssignmentWarningPreview> {
    const target = resolveWarningTarget(session, permData, body);

    /** Read one target/slot snapshot, compute its confirmation evidence, then redact hidden sibling details. */
    async function previewAssignment(manager: EntityManager): Promise<AssignmentWarningPreview> {

        // Resolve actual slot ownership before any collision evidence is returned.
        const plan = await activityService.getActivityPlanById(planId, manager);
        const slot = await activityService.getActivitySlotById(slotId, manager);
        if (!plan || !slot || !sameUuid(slot.entityId, planId)) {
            throw new APIError('Activity slot not found in this plan', {planId, slotId}, 404);
        }
        const warnings = await collectManualAssignmentWarnings(plan, slot, target.profileId!, manager);
        const raw = [{recommendation: {itemId: slotId, profileId: target.profileId, manual: true}, warnings}];

        // The digest covers full collisions before presentation removes private foreign-plan fields.
        const confirmation = overlapConfirmation(planId, raw);
        const presented = await presentRecommendationWarnings(planId, raw, session, manager);
        return {warnings: presented[0].warnings, overlapConfirmation: confirmation};
    }
    return activityService.withActivityReadSnapshot(previewAssignment);
}

/** Shared by the participant preview and the still-locked signup command, including role signups. */
export async function collectManualAssignmentWarnings(
    plan: ActivityPlan, slot: ActivitySlot, profileId: string, manager: EntityManager,
): Promise<AssignmentWarning[]> {

    // Gather attendance and all saved commitments through the caller manager before evaluating this participant.
    const participantKey = toParticipantKey({profileId: uuidKey(profileId)});
    const [configuration, assignments, assignees, recommendations, linked, eventParticipants] = await Promise.all([
        requireRequirementConfiguration(plan.id, manager, false),
        activityService.getParticipantAssignmentsWithSlots(plan.id, manager),
        activityService.getActivitySlotAssigneeRows(plan.id, manager).then(projectActivityAssignees),
        recommendationService.getRecommendations(plan.id, manager),
        buildLinkedPlanContext(plan, manager),
        plan.eventId ? eventService.getEventParticipantRows(plan.eventId, manager).then(projectEventParticipants) : Promise.resolve([]),
    ]);
    const attendance = await buildParticipantAttendanceMap(plan, configuration.overrides, assignments, [], eventParticipants, manager);
    const commitments = [...(assignments[participantKey] ?? []), ...(linked.commitments[participantKey] ?? [])];
    for (const recommendation of recommendations) {
        if (sameUuid(recommendation.profile.id, profileId) && ['PENDING', 'APPROVED'].includes(recommendation.status)
            && recommendation.operation !== 'UNASSIGN') {
            commitments.push({...toAssignmentCandidate(recommendation.item), title: recommendation.item.title,
                recommendationId: recommendation.id, recommendationStatus: recommendation.status});
        }
    }
    const warnings = collectAssignmentWarnings(
        toAssignmentCandidate(slot),
        attendance[participantKey] ?? {profileId},
        commitments,
        {
            allowArrivalDayEvening: plan.allowArrivalDayEvening,
            allowDepartureDayMorning: plan.allowDepartureDayMorning,
        },
    );

    if (typeof slot.maxAssignees === "number") {
        const currentCount = assignees[uuidKey(slot.id)]?.length ?? 0;
        if (currentCount >= slot.maxAssignees) {
            warnings.push({type: "over_capacity"});
        }
    }

    for (const warning of warnings) {
        if (warning.type === 'overlap') {
            warning.confirmable = true;
            if (warning.overlapTarget) {
                warning.overlapTarget = {...warning.overlapTarget, planId: plan.id, assignmentMode: plan.assignmentMode};
            }
        }
    }
    return warnings;
}
