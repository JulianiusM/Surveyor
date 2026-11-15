/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 */

/**
 * Generates deterministic default-role proposals from a complete captured Activity calculation context.
 * Common requirement/warning owners supply workload and eligibility. Placement prioritizes unmet work,
 * scarce alternatives and temporal distribution, then bounded repair/fairness passes may improve the
 * in-memory proposal set. Saved, reviewed and linked commitments remain source evidence; this pure
 * engine neither writes assignments nor grants authority or an unconditional optimality guarantee.
 */

import type {FairAssignmentTargetScore, FairAssignmentMetric, RecommendationInput, AssignmentCandidate, AttendancePolicy, FairAssignmentSlot, FairAssignmentContext, ParticipantState, PendingAssignment, FairAssignmentChoice} from '../../../../types/server/ActivityTypes';
import {
    toAssignmentCandidate, collectAssignmentWarnings, findOverlapConflicts,
} from '../participation/availability';

import type {ParticipantAttendance} from '../../../../types/shared/ActivityRequirementTypes';
import {
    calculateRequirementsForParticipants, countInclusiveDays, hasCompleteStayRequirements, toParticipantKey,
} from '../../../../common/activity/requirements';
import {compareSlotsByDayAndTime} from '../participation/timebox';

const MAX_REPAIR_DEPTH = 4;
const MAX_REPAIR_NODES = 2_000;
const MAX_FAIRNESS_MOVES = 2_000;

/** Select warnings that prohibit ordinary automatic placement; boundary notices alone remain advisory. */
function isBlockingWarning(type: string): boolean {
    return ["outside_attendance", "overlap", "arrival_time_restricted", "departure_time_restricted"].includes(type);
}

/** Rank assigned work relative to the participant's target, retaining the existing zero-target baseline/infinity rule. */
function fulfilledRatio(state: ParticipantState, assigned: number): number {
    if (state.required <= 0) return assigned > 0 ? Number.POSITIVE_INFINITY : 1;
    return assigned / state.required;
}

/** Apply one tie-break penalty when a candidate falls on either attendance boundary, including a same-day stay. */
function boundaryPenalty(participant: ParticipantAttendance, slot: FairAssignmentSlot): number {
    return Number(Boolean(
        (participant.arrivalDate && participant.arrivalDate === slot.day)
        || (participant.departureDate && participant.departureDate === slot.day),
    ));
}

const DAY_MS = 86_400_000;

/** Convert supplied clock components to scoring seconds; absent/nonfinite input stays unknown without clock-range validation. */
function timeSeconds(value?: string | null): number | null {
    if (!value) return null;
    const [hours, minutes, seconds] = value.split(":").map(Number);
    if (![hours, minutes, seconds ?? 0].every(Number.isFinite)) return null;
    return hours * 3_600 + minutes * 60 + (seconds ?? 0);
}

/** Choose a UTC scoring instant: valid interval midpoint, known start, then noon; an invalid civil day retains zero. */
function assignmentMoment(assignment: AssignmentCandidate): number {
    const dayStart = Date.parse(`${assignment.day}T00:00:00Z`);
    const start = timeSeconds(assignment.startTime);
    const end = timeSeconds(assignment.endTime);
    if (!Number.isFinite(dayStart)) return 0;
    if (start != null && end != null && end >= start) return dayStart + ((start + end) / 2) * 1_000;
    if (start != null) return dayStart + start * 1_000;
    return dayStart + DAY_MS / 2;
}

/** Locate an assignment within the inclusive plan-clamped stay on a zero-to-one scoring axis.
 * Invalid/empty ranges use the midpoint; this temporal preference does not decide attendance eligibility. */
function normalizedAttendanceMoment(
    plan: FairAssignmentContext["plan"],
    participant: ParticipantAttendance,
    assignment: AssignmentCandidate,
): number {
    const arrival = participant.arrivalDate && participant.arrivalDate > plan.startDate
        ? participant.arrivalDate
        : plan.startDate;
    const departure = participant.departureDate && participant.departureDate < plan.endDate
        ? participant.departureDate
        : plan.endDate;
    const start = Date.parse(`${arrival}T00:00:00Z`);
    const endExclusive = Date.parse(`${departure}T00:00:00Z`) + DAY_MS;
    if (!Number.isFinite(start) || !Number.isFinite(endExclusive) || endExclusive <= start) return 0.5;
    return Math.max(0, Math.min((assignmentMoment(assignment) - start) / (endExclusive - start), 1));
}

/** Match current normalized positions to required midpoint anchors, then choose
 * the earliest unused anchor. Exhausted anchors retain the midpoint fallback;
 * the caller's positions are never reordered or modified. */
function nextTemporalAnchor(positions: number[], required: number): number {

    // Center each required assignment's target within its equal share of the stay.
    const available = Array.from({length: required}, (_, index) => (index + 0.5) / required);

    // Consume the closest remaining target for each existing position before
    // choosing the next one; sorted positions keep greedy matching deterministic.
    for (const position of [...positions].sort((a, b) => a - b)) {
        if (available.length === 0) break;
        let closestIndex = 0;
        for (let index = 1; index < available.length; index += 1) {
            if (Math.abs(position - available[index]) < Math.abs(position - available[closestIndex])) {
                closestIndex = index;
            }
        }
        available.splice(closestIndex, 1);
    }

    // When several anchors are still unused, allocate them in chronological
    // order. This prevents identical participants from consuming one another's
    // late anchors during the first fairness round.
    return available[0] ?? 0.5;
}

/**
 * Allocates only default-role recommendations. Named roles stay a manual decision;
 * their capacities affect requirement analysis, not this recommendation output.
 */
export function generateFairRecommendations(context: FairAssignmentContext): RecommendationInput[] {

    // FREE mode has no targets, so it must remain a constant-time bypass.
    if (context.plan.assignmentMode === "FREE") return [];

    const planDays = countInclusiveDays(context.plan.startDate, context.plan.endDate);
    if (!hasCompleteStayRequirements(planDays, context.stayRequirements)) {
        throw new Error(`Required mode needs saved stay-duration requirements for days 1 through ${planDays}`);
    }

    // Stable slot identity breaks time/order ties before any placement or later repair scoring.
    const slots = [...context.slots].sort((a, b) => {
        const timeDifference = compareSlotsByDayAndTime(a, b);
        return timeDifference !== 0 ? timeDifference : a.id.localeCompare(b.id);
    });
    const slotById = new Map(slots.map((slot) => [slot.id, slot]));
    const policy: AttendancePolicy = {
        allowArrivalDayEvening: context.plan.allowArrivalDayEvening ?? true,
        allowDepartureDayMorning: context.plan.allowDepartureDayMorning ?? true,
    };
    const requirements = calculateRequirementsForParticipants(
        context.plan,
        context.participants,
        context.roleRequirements,
        context.overrides,
        context.stayRequirements,
    );
    const lockedRecommendations: Record<string, AssignmentCandidate[]> = {};
    const reviewedTargets: Record<string, AssignmentCandidate[]> = {};
    for (const recommendation of context.existingRecommendations ?? []) {

        // Manual drafts and reviewed moves reserve their targets without releasing sources
        // or changing the established count/temporal model for approved ASSIGN rows.
        const operation = recommendation.operation ?? 'ASSIGN';
        if (recommendation.profileId && ['PENDING', 'APPROVED'].includes(recommendation.status ?? 'PENDING')
            && (recommendation.manual || recommendation.status === 'APPROVED') && operation !== 'UNASSIGN'
            && !(recommendation.status === 'APPROVED' && operation === 'ASSIGN')) {
            const target = slotById.get(recommendation.itemId);
            if (target) {
                const key = toParticipantKey({profileId: recommendation.profileId});
                reviewedTargets[key] ??= [];
                reviewedTargets[key].push(toAssignmentCandidate(target));
            }
        }
        if (
            recommendation.status !== "APPROVED"
            || (recommendation.operation ?? "ASSIGN") !== "ASSIGN"
            || !recommendation.profileId
        ) continue;
        const slot = slotById.get(recommendation.itemId);
        if (!slot) continue;
        const key = `profile:${recommendation.profileId}`;
        if ((context.existingAssignments[key] ?? []).some((assignment) => assignment.id === slot.id)) continue;
        lockedRecommendations[key] ??= [];
        if (!lockedRecommendations[key].some((assignment) => assignment.id === slot.id)) {
            lockedRecommendations[key].push(toAssignmentCandidate(slot));
        }
    }

    // Count captured work and approved additions once per known Profile before calculating any remaining deficit.
    const participants = context.participants
        .map((participant): ParticipantState => {
            const key = toParticipantKey(participant);
            return {
                key,
                participant,
                required: requirements[key]?.requiredShifts ?? 0,
                actualCount: (context.existingAssignments[key]?.length ?? 0) + (lockedRecommendations[key]?.length ?? 0),
                alternativeCount: 0,
            };
        })
        .filter((state) => state.key !== "participant:unknown" && state.participant.profileId)
        .sort((a, b) => a.key.localeCompare(b.key));
    const participantByKey = new Map(participants.map((participant) => [participant.key, participant]));
    const actualSlotCount = new Map<string, number>();
    for (const assignments of Object.values(context.existingAssignments)) {
        for (const assignment of assignments) {
            actualSlotCount.set(assignment.id, (actualSlotCount.get(assignment.id) ?? 0) + 1);
        }
    }
    for (const assignments of Object.values(lockedRecommendations)) {
        for (const assignment of assignments) {
            actualSlotCount.set(assignment.id, (actualSlotCount.get(assignment.id) ?? 0) + 1);
        }
    }
    for (const slot of slots) {
        actualSlotCount.set(
            slot.id,
            Math.max(actualSlotCount.get(slot.id) ?? 0, Math.max(0, slot.assignedCount ?? 0)),
        );
    }

    // Rejection memory remains a participant/target exclusion; base eligibility reserves fixed, reviewed and linked time.
    const rejected = new Set(
        (context.existingRecommendations ?? [])
            .filter((recommendation) => recommendation.status === "REJECTED")
            .map((recommendation) => `${recommendation.itemId}:${recommendation.profileId}`),
    );
    const baseEligibility = new Map<string, Set<string>>();
    for (const state of participants) {
        const eligible = new Set<string>();
        for (const slot of slots) {
            const warnings = collectAssignmentWarnings(
                toAssignmentCandidate(slot),
                state.participant,
                [
                    ...(context.existingAssignments[state.key] ?? []),
                    ...(lockedRecommendations[state.key] ?? []),
                    ...(reviewedTargets[state.key] ?? []),
                    ...(context.linkedPlans?.commitments[state.key] ?? []),
                ],
                policy,
            );
            if (!warnings.some((warning) => isBlockingWarning(warning.type))) eligible.add(slot.id);
        }
        state.alternativeCount = eligible.size;
        baseEligibility.set(state.key, eligible);
    }
    const baseSlotEligibilityCount = new Map(
        slots.map((slot) => [
            slot.id,
            participants.reduce(
                (count, participant) => count + Number(
                    (baseEligibility.get(participant.key)?.has(slot.id) ?? false)
                    && !rejected.has(`${slot.id}:${participant.participant.profileId}`),
                ),
                0,
            ),
        ]),
    );

    const pending: PendingAssignment[] = [];
    const pendingByParticipant = new Map<string, Set<PendingAssignment>>();
    const pendingBySlot = new Map<string, Set<PendingAssignment>>();
    const retainedPairs = new Set(
        (context.existingRecommendations ?? [])
            .filter((recommendation) => recommendation.status === "PENDING" && recommendation.profileId)
            .map((recommendation) => `${recommendation.itemId}:profile:${recommendation.profileId}`),
    );

    /** Add one trial operation to the ordered result and both membership indexes; no saved source is mutated. */
    const addPending = (assignment: PendingAssignment): void => {
        pending.push(assignment);
        const participantAssignments = pendingByParticipant.get(assignment.participantKey) ?? new Set();
        participantAssignments.add(assignment);
        pendingByParticipant.set(assignment.participantKey, participantAssignments);
        const slotAssignments = pendingBySlot.get(assignment.slotId) ?? new Set();
        slotAssignments.add(assignment);
        pendingBySlot.set(assignment.slotId, slotAssignments);
    };

    /** Undo one trial operation in all three collections when its repair branch cannot succeed. */
    const removePending = (assignment: PendingAssignment): void => {
        const index = pending.indexOf(assignment);
        if (index >= 0) pending.splice(index, 1);
        pendingByParticipant.get(assignment.participantKey)?.delete(assignment);
        pendingBySlot.get(assignment.slotId)?.delete(assignment);
    };

    /** Move a trial target and its slot index together, preserving its participant and optional captured source. */
    const movePendingSlot = (assignment: PendingAssignment, slotId: string): void => {
        pendingBySlot.get(assignment.slotId)?.delete(assignment);
        assignment.slotId = slotId;
        const assignments = pendingBySlot.get(slotId) ?? new Set();
        assignments.add(assignment);
        pendingBySlot.set(slotId, assignments);
    };

    /** Reattribute a trial addition and participant index together for a reversible fairness comparison. */
    const movePendingParticipant = (assignment: PendingAssignment, participantKey: string): void => {
        pendingByParticipant.get(assignment.participantKey)?.delete(assignment);
        assignment.participantKey = participantKey;
        const assignments = pendingByParticipant.get(participantKey) ?? new Set();
        assignments.add(assignment);
        pendingByParticipant.set(participantKey, assignments);
    };

    /** Return a fresh ordered trial-membership array so repair callers can iterate while updating the indexes. */
    const pendingForParticipant = (participantKey: string): PendingAssignment[] =>
        [...(pendingByParticipant.get(participantKey) ?? [])];

    /** Count captured commitments plus pending additions, without counting moves twice. */
    const participantCount = (participantKey: string): number => {

        // Relocations already retain their source commitment in actualCount.
        const state = participantByKey.get(participantKey);
        const addedAssignments = pendingForParticipant(participantKey)
            .filter((assignment) => !assignment.sourceSlotId)
            .length;
        return (state?.actualCount ?? 0) + addedAssignments;
    };

    /** Project final local occupancy by adding pending targets and subtracting their relocated captured sources. */
    const slotCount = (slotId: string): number =>
        (actualSlotCount.get(slotId) ?? 0)
        + (pendingBySlot.get(slotId)?.size ?? 0)
        - pending.filter((assignment) => assignment.sourceSlotId === slotId).length;

    /** Treat absent capacity as unlimited and clamp supplied negative capacities to zero for placement. */
    const slotCapacity = (slotId: string): number => {
        const capacity = slotById.get(slotId)?.maxAssignees;
        return capacity == null ? Number.POSITIVE_INFINITY : Math.max(0, capacity);
    };

    /** Project this participant's current trial commitments for eligibility/scoring.
     * An excluded trial move is omitted; other moved sources are replaced with
     * their proposed targets without changing captured assignments. */
    const assignmentsForParticipant = (participantKey: string, excluded?: PendingAssignment): AssignmentCandidate[] => {

        // Build the same trial view from the remaining pending operations.
        const relevantPending = pendingForParticipant(participantKey)
            .filter((assignment) => assignment !== excluded);
        const movedSourceSlots = new Set(
            relevantPending.map((assignment) => assignment.sourceSlotId).filter(Boolean) as string[],
        );

        // Remove only source slots replaced by those moves, retaining fixed and
        // approved commitments before adding their known proposed target slots.
        const actual = [
            ...(context.existingAssignments[participantKey] ?? []),
            ...(lockedRecommendations[participantKey] ?? []),
        ].filter((assignment) => !movedSourceSlots.has(assignment.id));
        const proposed = relevantPending
            .map((assignment) => slotById.get(assignment.slotId))
            .filter((slot): slot is FairAssignmentSlot => Boolean(slot))
            .map((slot) => toAssignmentCandidate(slot));
        return [...actual, ...proposed];
    };

    /** Find the next unused distribution anchor within this participant's stay.
     * Zero requirements keep the existing bypass; trial exclusions use the same
     * commitment projection as the surrounding repair/scoring operations. */
    const temporalTarget = (state: ParticipantState, excluded?: PendingAssignment): number => {

        // Normalize current commitments before selecting the next required anchor.
        if (state.required <= 0) return 0;
        const current = assignmentsForParticipant(state.key, excluded)
            .map((assignment) => normalizedAttendanceMoment(context.plan, state.participant, assignment));
        return nextTemporalAnchor(current, state.required);
    };

    /** Score squared distance to the participant's next unused stay anchor, optionally excluding one trial move. */
    const temporalIncrement = (
        state: ParticipantState,
        slot: FairAssignmentSlot,
        excluded?: PendingAssignment,
    ): number => {
        const candidate = normalizedAttendanceMoment(context.plan, state.participant, toAssignmentCandidate(slot));
        const target = temporalTarget(state, excluded);
        const distance = candidate - target;
        return distance * distance;
    };

    /** Test this trial target against rejection memory, baseline and current trial conflicts.
     * Reviewed targets and sibling commitments reserve their established timeboxes;
     * the helper only evaluates eligibility and never modifies pending work. */
    const canTake = (state: ParticipantState, slot: FairAssignmentSlot, excluded?: PendingAssignment): boolean => {

        // Cheap remembered/baseline exclusions precede the current trial projection.
        if (rejected.has(`${slot.id}:${state.participant.profileId}`)) return false;
        if (!baseEligibility.get(state.key)?.has(slot.id)) return false;
        const currentAssignments = [...assignmentsForParticipant(state.key, excluded), ...(reviewedTargets[state.key] ?? [])];
        if (currentAssignments.some((assignment) => assignment.id === slot.id)) return false;

        // Apply shared attendance/overlap policy against the same
        // trial commitments plus captured sibling-plan reservations.
        const warnings = collectAssignmentWarnings(
            toAssignmentCandidate(slot),
            state.participant,
            [...currentAssignments, ...(context.linkedPlans?.commitments[state.key] ?? [])],
            policy,
        );
        return !warnings.some((warning) => isBlockingWarning(warning.type));
    };

    /** Check a local default-role source against retained review and current trial
     * commitments without moving it. The repair caller owns capacity and rollback;
     * this predicate applies the same attendance/overlap policy as new placements. */
    const canReassign = (
        state: ParticipantState,
        slot: FairAssignmentSlot,
        source: AssignmentCandidate,
    ): boolean => {
        if (source.id === slot.id || source.hasNamedRole) return false;

        // A manual/approved removal still owns its local source until it is applied.
        // Automatic repair must not invalidate that retained operation.
        if ((context.existingRecommendations ?? []).some((recommendation) =>
            recommendation.profileId === state.participant.profileId
            && ['PENDING', 'APPROVED'].includes(recommendation.status ?? 'PENDING')
            && (recommendation.manual || recommendation.status === 'APPROVED')
            && (recommendation.operation === 'REASSIGN' ? recommendation.sourceItemId
                : recommendation.operation === 'UNASSIGN' ? recommendation.itemId : null) === source.id)) return false;

        // One source cannot back two trial operations, and remembered rejections
        // remain binding even when an existing assignment supplies the work.
        if (pending.some((assignment) => assignment.sourceSlotId === source.id)) return false;
        if (rejected.has(`${slot.id}:${state.participant.profileId}`)) return false;

        // Replace only this source in the projected local commitments. Reviewed
        // targets and sibling-plan reservations still participate in conflicts.
        const projected = [...assignmentsForParticipant(state.key), ...(reviewedTargets[state.key] ?? [])]
            .filter((assignment) => assignment.id !== source.id);
        if (projected.some((assignment) => assignment.id === slot.id)) return false;
        const warnings = collectAssignmentWarnings(
            toAssignmentCandidate(slot),
            state.participant,
            [...projected, ...(context.linkedPlans?.commitments[state.key] ?? [])],
            policy,
        );
        return !warnings.some((warning) => isBlockingWarning(warning.type));
    };

    /** Return unmet target work after captured commitments and trial additions, never a negative surplus. */
    const deficit = (state: ParticipantState): number => Math.max(state.required - participantCount(state.key), 0);

    /** Rank candidates for one slot by fulfillment/deficit, load, temporal fit, scarce alternatives and stable tie breaks. */
    const candidateOrder = (slot: FairAssignmentSlot, a: ParticipantState, b: ParticipantState): number => {
        const countA = participantCount(a.key);
        const countB = participantCount(b.key);
        const ratioA = fulfilledRatio(a, countA);
        const ratioB = fulfilledRatio(b, countB);
        if (ratioA !== ratioB) return ratioA < ratioB ? -1 : 1;
        const deficitDifference = deficit(b) - deficit(a);
        if (deficitDifference !== 0) return deficitDifference;
        const excessDifference = Math.max(countA - a.required, 0) - Math.max(countB - b.required, 0);
        if (excessDifference !== 0) return excessDifference;
        if (countA !== countB) return countA - countB;
        const temporalDifference = temporalIncrement(a, slot) - temporalIncrement(b, slot);
        if (temporalDifference !== 0) return temporalDifference;
        if (a.alternativeCount !== b.alternativeCount) return a.alternativeCount - b.alternativeCount;
        const retainedA = Number(retainedPairs.has(`${slot.id}:${a.key}`));
        const retainedB = Number(retainedPairs.has(`${slot.id}:${b.key}`));
        if (retainedA !== retainedB) return retainedB - retainedA;
        const boundaryDifference = boundaryPenalty(a.participant, slot) - boundaryPenalty(b.participant, slot);
        if (boundaryDifference !== 0) return boundaryDifference;
        return a.key.localeCompare(b.key);
    };

    /** Select currently eligible participants with unmet work in this slot's deterministic candidate order. */
    const eligibleDeficitParticipants = (slot: FairAssignmentSlot): ParticipantState[] => participants
        .filter((state) => deficit(state) > 0 && canTake(state, slot))
        .sort((a, b) => candidateOrder(slot, a, b));

    /** Select repair vacancies, considering scarce eligible choices and remaining capacity before stable slot order. */
    const underfilledSlots = (): FairAssignmentSlot[] => slots
        .filter((slot) => slotCount(slot.id) < slotCapacity(slot.id))
        .filter((slot) => Number.isFinite(slotCapacity(slot.id)) || eligibleDeficitParticipants(slot).length > 0)
        .sort((a, b) => {
            const candidateDifference = eligibleDeficitParticipants(a).length - eligibleDeficitParticipants(b).length;
            if (candidateDifference !== 0) return candidateDifference;
            const remainingA = slotCapacity(a.id) - slotCount(a.id);
            const remainingB = slotCapacity(b.id) - slotCount(b.id);
            if (remainingA !== remainingB) return remainingA - remainingB;
            return slots.indexOf(a) - slots.indexOf(b);
        });

    let repairNodes = 0;

    /** Fill a vacancy through bounded in-memory augmenting paths. Successful paths
     * retain their trial moves; failed branches restore them. Existing saved
     * assignments stay untouched, including immovable named/reviewed sources. */
    const repairHole = (slot: FairAssignmentSlot, depth: number, visitedSlots: Set<string>): boolean => {

        // The node budget spans all attempted paths, including failed branches.
        if (depth > MAX_REPAIR_DEPTH || repairNodes >= MAX_REPAIR_NODES) return false;
        repairNodes += 1;

        // Prefer a direct eligible deficit before displacing another proposal.
        const direct = eligibleDeficitParticipants(slot)[0];
        if (direct) {
            addPending({
                slotId: slot.id,
                participantKey: direct.key,
                retained: retainedPairs.has(`${slot.id}:${direct.key}`),
            });
            return true;
        }

        // Temporarily move pending work, repair its vacated slot, and undo both
        // visited-path state and the move when that branch cannot complete.
        const movable = [...participants].sort((a, b) => candidateOrder(slot, a, b));
        for (const state of movable) {
            for (const assignment of [...pendingForParticipant(state.key)].sort((a, b) => {
                const temporalDifference = temporalIncrement(state, slot, a) - temporalIncrement(state, slot, b);
                if (temporalDifference !== 0) return temporalDifference;
                if (a.retained !== b.retained) return Number(a.retained) - Number(b.retained);
                return a.slotId.localeCompare(b.slotId);
            })) {
                const oldSlot = slotById.get(assignment.slotId);
                if (!oldSlot || visitedSlots.has(oldSlot.id) || !canTake(state, slot, assignment)) continue;
                const previousSlotId = assignment.slotId;
                movePendingSlot(assignment, slot.id);
                visitedSlots.add(oldSlot.id);
                if (repairHole(oldSlot, depth + 1, visitedSlots)) return true;
                visitedSlots.delete(oldSlot.id);
                movePendingSlot(assignment, previousSlotId);
            }
        }

        // If pending work alone cannot repair the hole, allow a participant's
        // committed default-role assignment to move. The vacated source must be
        // repaired as part of the same bounded augmenting path.
        for (const state of movable) {
            const sources = [...(context.existingAssignments[state.key] ?? [])]
                .sort((a, b) => a.id.localeCompare(b.id));
            for (const source of sources) {
                const oldSlot = slotById.get(source.id);
                if (!oldSlot || visitedSlots.has(oldSlot.id) || !canReassign(state, slot, source)) continue;
                const reassignment: PendingAssignment = {
                    slotId: slot.id,
                    participantKey: state.key,
                    retained: false,
                    sourceSlotId: source.id,
                };
                addPending(reassignment);
                const sourceCapacity = slotCapacity(oldSlot.id);
                if (
                    !Number.isFinite(sourceCapacity)
                    || slotCount(oldSlot.id) >= sourceCapacity
                    || repairHole(oldSlot, depth + 1, new Set([...visitedSlots, oldSlot.id]))
                ) {
                    return true;
                }
                removePending(reassignment);
            }
        }
        return false;
    };

    /** Choose the next underserved participant by fulfillment, deficit and alternatives before stable identity. */
    const nextParticipantOrder = (a: ParticipantState, b: ParticipantState): number => {
        const countA = participantCount(a.key);
        const countB = participantCount(b.key);
        const ratioA = fulfilledRatio(a, countA);
        const ratioB = fulfilledRatio(b, countB);
        if (ratioA !== ratioB) return ratioA < ratioB ? -1 : 1;
        const deficitDifference = deficit(b) - deficit(a);
        if (deficitDifference !== 0) return deficitDifference;
        if (a.alternativeCount !== b.alternativeCount) return a.alternativeCount - b.alternativeCount;
        return a.key.localeCompare(b.key);
    };

    /** Compare score tuples lexicographically, retaining the current choice on ties. */
    const precedesScore = (candidate: number[], current: number[]): boolean => {

        // The first unequal dimension alone chooses the better existing score.
        for (let index = 0; index < candidate.length; index += 1) {
            if (candidate[index] !== current[index]) return candidate[index] < current[index];
        }
        return false;
    };

    // First place ordinary eligible work within capacity, preferring scarce slots before temporal and retention ties.
    while (true) {
        const underserved = participants
            .filter((state) => deficit(state) > 0)
            .sort(nextParticipantOrder);
        let choice: FairAssignmentChoice | undefined;
        for (const state of underserved) {
            const anchor = temporalTarget(state);
            let target: FairAssignmentSlot | undefined;
            let targetScore: FairAssignmentTargetScore | undefined;
            for (let slotIndex = 0; slotIndex < slots.length; slotIndex += 1) {
                const slot = slots[slotIndex];
                if (slotCount(slot.id) >= slotCapacity(slot.id) || !canTake(state, slot)) continue;
                const distance = normalizedAttendanceMoment(context.plan, state.participant, toAssignmentCandidate(slot)) - anchor;
                const score: FairAssignmentTargetScore = [
                    baseSlotEligibilityCount.get(slot.id) ?? 0,
                    distance * distance,
                    -Number(retainedPairs.has(`${slot.id}:${state.key}`)),
                    boundaryPenalty(state.participant, slot),
                    slotIndex,
                ];
                if (!targetScore || precedesScore(score, targetScore)) {
                    target = slot;
                    targetScore = score;
                }
            }
            if (target) {
                choice = {state, slot: target};
                break;
            }
        }
        if (!choice) break;
        addPending({
            slotId: choice.slot.id,
            participantKey: choice.state.key,
            retained: retainedPairs.has(`${choice.slot.id}:${choice.state.key}`),
        });
    }

    // Bounded repair may relocate trial targets or propose default-role source moves; captured saved rows stay unchanged.
    let repaired = true;
    while (repaired && repairNodes < MAX_REPAIR_NODES) {
        repaired = false;
        for (const slot of underfilledSlots()) {
            if (repairHole(slot, 0, new Set([slot.id]))) {
                repaired = true;
                break;
            }
        }
    }

    // Same-slot ownership swaps improve fairness while preserving every filled position.

    /** Measure worst normalized remaining deficit, then its squared population sum, for reversible ownership trials. */
    const fairnessMetric = (): FairAssignmentMetric => {
        const normalizedDeficits = participants.map((state) => state.required > 0
            ? deficit(state) / state.required
            : 0);
        return [
            normalizedDeficits.length > 0 ? Math.max(...normalizedDeficits) : 0,
            normalizedDeficits.reduce((total, value) => total + value * value, 0),
        ];
    };

    /** Accept a strict lexicographic deficit improvement; ties preserve the current proposal ownership. */
    const improvesFairness = (after: FairAssignmentMetric, before: FairAssignmentMetric): boolean =>
        after[0] < before[0] || (after[0] === before[0] && after[1] < before[1]);
    let fairnessMoves = 0;
    let fairnessImproved = true;
    while (fairnessImproved && fairnessMoves < MAX_FAIRNESS_MOVES) {
        fairnessImproved = false;
        for (const assignment of pending) {
            if (assignment.sourceSlotId) continue;
            const slot = slotById.get(assignment.slotId);
            const current = participantByKey.get(assignment.participantKey);
            if (!slot || !current) continue;
            for (const replacement of eligibleDeficitParticipants(slot)) {
                if (replacement.key === current.key || !canTake(replacement, slot)) continue;
                const before = fairnessMetric();
                movePendingParticipant(assignment, replacement.key);
                const after = fairnessMetric();
                fairnessMoves += 1;
                if (improvesFairness(after, before)) {
                    assignment.retained = false;
                    fairnessImproved = true;
                    break;
                }
                movePendingParticipant(assignment, current.key);
            }
            if (fairnessImproved) break;
        }
    }

    // Overfill is a last-resort fairness phase after all normal fill and repair paths are exhausted.
    if (context.plan.allowOverfillAfterFull) {
        while (true) {
            const underserved = participants
                .filter((state) => deficit(state) > 0)
                .sort((a, b) => {
                    const ratioA = fulfilledRatio(a, participantCount(a.key));
                    const ratioB = fulfilledRatio(b, participantCount(b.key));
                    if (ratioA !== ratioB) return ratioA < ratioB ? -1 : 1;
                    const deficitDifference = deficit(b) - deficit(a);
                    return deficitDifference !== 0 ? deficitDifference : a.key.localeCompare(b.key);
                });
            if (underserved.length === 0) break;

            let assigned = false;
            for (const state of underserved) {
                const target = slots
                    .filter((slot) => canTake(state, slot))
                    .filter((slot) => slotCount(slot.id) >= slotCapacity(slot.id))
                    .sort((a, b) => {
                        const overfillDifference = (slotCount(a.id) - slotCapacity(a.id)) - (slotCount(b.id) - slotCapacity(b.id));
                        if (overfillDifference !== 0) return overfillDifference;
                        const temporalDifference = temporalIncrement(state, a) - temporalIncrement(state, b);
                        if (temporalDifference !== 0) return temporalDifference;
                        const boundaryDifference = boundaryPenalty(state.participant, a) - boundaryPenalty(state.participant, b);
                        return boundaryDifference !== 0 ? boundaryDifference : slots.indexOf(a) - slots.indexOf(b);
                    })[0];
                if (!target) continue;
                addPending({
                    slotId: target.id,
                    participantKey: state.key,
                    retained: retainedPairs.has(`${target.id}:${state.key}`),
                });
                assigned = true;
                break;
            }
            if (!assigned) break;
        }
    }

    // Required work takes precedence over optional commitments only after normal placement,
    // bounded repair and permitted overlap-free overfill have exhausted their opportunities.
    // Keep this phase separate so a good temporal anchor never outweighs avoiding an overlap.
    // It adds local proposals, never moves foreign assignments or changes local shift targets.

    /** Choose a remaining required target that conflicts only with foreign FREE
     * work after ordinary placement/repair is exhausted. Rank eligible targets
     * deterministically; this selection never edits the foreign commitments. */
    function choosePrioritySlot(state: ParticipantState): FairAssignmentSlot | undefined {
        const linked = context.linkedPlans?.commitments[state.key] ?? [];
        const local = [...assignmentsForParticipant(state.key), ...(reviewedTargets[state.key] ?? [])];
        let selected: FairAssignmentSlot | undefined;
        let selectedScore: number[] | undefined;

        // Keep local rejection, capacity and attendance rules before considering
        // the narrow priority exception for sibling-plan commitments.
        for (let index = 0; index < slots.length; index++) {
            const slot = slots[index];
            if (rejected.has(`${slot.id}:${state.participant.profileId}`)) continue;
            if (local.some((assignment) => assignment.id === slot.id)) continue;
            if (!context.plan.allowOverfillAfterFull && slotCount(slot.id) >= slotCapacity(slot.id)) continue;
            const warnings = collectAssignmentWarnings(toAssignmentCandidate(slot), state.participant, local, policy);
            if (warnings.some((warning) => isBlockingWarning(warning.type))) continue;

            // A priority proposal must overlap foreign optional work, and none
            // of those conflicts may belong to a REQUIRED plan.
            const conflicts = findOverlapConflicts(toAssignmentCandidate(slot), linked);
            if (!conflicts.length) continue;
            const overlapping = linked.filter((assignment) => conflicts.includes(assignment.id));
            if (overlapping.some((assignment) => assignment.assignmentMode !== 'FREE')) continue;

            // Prefer fewer conflicts, then less overfill, temporal/boundary fit
            // and finally the stable slot order used by ordinary placement.
            const score = [
                conflicts.length,
                Math.max(slotCount(slot.id) - slotCapacity(slot.id) + 1, 0),
                temporalIncrement(state, slot),
                boundaryPenalty(state.participant, slot),
                index,
            ];
            if (!selectedScore || precedesScore(score, selectedScore)) {
                selected = slot;
                selectedScore = score;
            }
        }
        return selected;
    }
    while (true) {
        const underserved = participants.filter((state) => deficit(state) > 0).sort(nextParticipantOrder);
        let placed = false;
        for (const state of underserved) {
            const slot = choosePrioritySlot(state);
            if (!slot) continue;
            addPending({slotId: slot.id, participantKey: state.key, retained: false});
            placed = true;
            break;
        }
        if (!placed) break;
    }

    return pending
        .map((assignment): RecommendationInput => ({
            itemId: assignment.slotId,
            profileId: participantByKey.get(assignment.participantKey)?.participant.profileId ?? null,
            status: "PENDING",
            operation: assignment.sourceSlotId ? "REASSIGN" : "ASSIGN",
            sourceItemId: assignment.sourceSlotId ?? null,

            // The allocator constructs independent moves, never inferred swaps.
            swapGroup: null,
        }))
        .sort((a, b) => `${a.itemId}:${a.profileId}`.localeCompare(`${b.itemId}:${b.profileId}`));
}
