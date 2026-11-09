/** Stable allocation-input identity shared by queued generation and persistence freshness checks. */
import crypto from 'node:crypto';
import type {AutoAssignmentContext} from '../../../types/ActivityTypes';

/** Recursively sort object keys while retaining array order and scalar values.
 * The resulting plain structure makes equivalent captured inputs hash alike. */
function canonicalize(value: unknown): unknown {

    // Arrays retain their caller-selected order; object members acquire a stable
    // order before their nested values are normalized by this same operation.
    if (Array.isArray(value)) return value.map(canonicalize);
    if (value && typeof value === "object") {
        return Object.fromEntries(
            Object.entries(value as Record<string, unknown>)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([key, entry]) => [key, canonicalize(entry)]),
        );
    }
    return value;
}

/** Normalize sibling commitments with straightforward loops; display labels do not affect allocation. */
function summarizeLinkedPlans(context: AutoAssignmentContext): unknown {

    // Select allocation/provenance facts only, then order each participant's
    // commitments before the containing context receives its canonical hash.
    const linked = context.linkedPlans;
    const commitments: Record<string, unknown[]> = {};
    for (const key of Object.keys(linked?.commitments ?? {}).sort()) {
        const normalized: unknown[] = [];
        for (const assignment of linked!.commitments[key]) {
            normalized.push({
                id: assignment.id, planId: assignment.planId, assignmentMode: assignment.assignmentMode,
                day: assignment.day, startTime: assignment.startTime, endTime: assignment.endTime,
                recommendationId: assignment.recommendationId, recommendationStatus: assignment.recommendationStatus,
                operation: assignment.operation, sourceItemId: assignment.sourceItemId,
            });
        }
        normalized.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
        commitments[key] = normalized;
    }
    return {plans: [...(linked?.plans ?? [])].sort((a, b) => a.id.localeCompare(b.id)), commitments};
}

/** Hash the captured allocation inputs and reviewed recommendation decisions.
 * Stable ordering excludes presentation-only fields while retaining sibling
 * commitments that can invalidate cached or running recommendation work. */
export function fingerprintRecommendationContext(context: AutoAssignmentContext): string {

    // Project each input family and sort only its existing unordered collections.
    const stableContext = {
        plan: context.plan,
        slots: context.slots.map((slot) => ({
            id: slot.id,
            day: slot.day,
            startTime: slot.startTime,
            endTime: slot.endTime,
            pos: slot.pos,
            maxAssignees: slot.maxAssignees,
            assignedCount: slot.assignedCount,
            isArrivalEvening: slot.isArrivalEvening,
            isDepartureMorning: slot.isDepartureMorning,
        })).sort((a, b) => a.id.localeCompare(b.id)),
        participants: context.participants.map((participant) => ({
            profileId: participant.profileId,
            arrivalDate: participant.arrivalDate,
            departureDate: participant.departureDate,
            roleIds: [...(participant.roleIds ?? [])].sort((a, b) => a - b),
        })).sort((a, b) => String(a.profileId).localeCompare(String(b.profileId))),
        roleRequirements: context.roleRequirements.map((requirement) => ({
            roleId: Number(requirement.roleId),
            requiredShifts: requirement.requiredShifts,
        })).sort((a, b) => a.roleId - b.roleId),
        overrides: context.overrides.map((override) => ({
            profileId: override.profile?.id ?? override.profileId,
            roleId: override.roleId == null ? null : Number(override.roleId),
            requiredShifts: override.requiredShifts,
        })).sort((a, b) => `${a.profileId}:${a.roleId}`.localeCompare(`${b.profileId}:${b.roleId}`)),
        stayRequirements: context.stayRequirements.map((requirement) => ({
            stayDays: requirement.stayDays,
            requiredShifts: requirement.requiredShifts,
        })).sort((a, b) => a.stayDays - b.stayDays),
        existingAssignments: Object.fromEntries(
            Object.entries(context.existingAssignments)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([participantKey, assignments]) => [
                    participantKey,
                    assignments.map((assignment) => ({
                        id: assignment.id,
                        day: assignment.day,
                        startTime: assignment.startTime,
                        endTime: assignment.endTime,
                        pos: assignment.pos,
                        hasNamedRole: assignment.hasNamedRole,
                    })).sort((a, b) => a.id.localeCompare(b.id)),
                ]),
        ),

        // Pending rows are replaceable output, not plan input. Reviewed decisions
        // remain part of the revision and rejection memory.
        existingRecommendations: (context.existingRecommendations ?? [])
            .filter((recommendation) => recommendation.status !== "PENDING" || recommendation.manual)
            .sort((a, b) =>
                `${a.operation ?? "ASSIGN"}:${a.sourceItemId ?? ""}:${a.itemId}:${a.profileId}:${a.status}`
                    .localeCompare(
                        `${b.operation ?? "ASSIGN"}:${b.sourceItemId ?? ""}:${b.itemId}:${b.profileId}:${b.status}`,
                    )),

        // Sibling pending proposals are input here, although this plan's generated pending
        // rows remain replaceable output above. Include provenance and operation state so
        // changed priority, a reassignment, or a proposal deletion revokes cached work.
        linkedPlans: summarizeLinkedPlans(context),
    };

    // Canonical object-key order and SHA-256 supply the existing revision identity.
    return crypto
        .createHash("sha256")
        .update(JSON.stringify(canonicalize(stableContext)))
        .digest("hex");
}
