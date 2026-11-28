/**
 * Owns current-value identity for Activity recommendation calculation inputs.
 * The job coordinator uses these hashes for result-cache reuse and late freshness checks; the feature's
 * generated-recommendation writer repeats the same comparison under its existing transaction. Project
 * allocation facts, reviewed/manual decisions and sibling commitment provenance, then order collections
 * and object keys before hashing. This is an input comparison, not a saved revision counter or permission
 * decision; these helpers read supplied values only and neither load a plan nor write recommendations.
 */
import crypto from 'node:crypto';
import type {AutoAssignmentContext} from '../../../../types/server/ActivityTypes';

/**
 * Build a recursively key-ordered value from the supplied plain allocation-context data.
 * Keep each array's caller-selected order, sort enumerable object entries by key and recurse into their
 * values; primitive and absent values pass through. Return new containers for later JSON serialization,
 * without validating the context, changing source objects or assigning semantic order to array members.
 */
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

/**
 * Select the supplied context's sibling commitment facts for the common allocation fingerprint.
 * Order participant keys and each participant's commitment records, retaining plan/mode/time plus proposal
 * identity, status and move provenance. Return sibling plan summaries ordered by ID, or empty collections
 * when no linked context exists. The caller has already admitted these facts; this mapping discovers no
 * sibling data, counts no current-plan shifts and changes no recommendation or source relationship.
 */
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

/**
 * Hash the exact selected allocation inputs from one feature-built Activity context.
 * Retain plan configuration, slot capacity/times, participant attendance/roles, requirement overrides,
 * saved assignments and sibling commitments. Sort the existing unordered collections; omit replaceable
 * generated PENDING output while retaining manual and reviewed decisions, including rejection memory.
 * Return the SHA-256 hex digest of recursively ordered JSON without mutating or validating input. Cache
 * and persistence callers compare that value; the hash supplies no authority or historical revision.
 */
export function fingerprintRecommendationContext(context: AutoAssignmentContext): string {

    // Project each input family and sort only its existing unordered collections.
    const stableContext = {
        plan: context.plan,

        // Slot labels are presentation; time, capacity and occupancy can change allocation decisions.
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

        // Participant identity, attendance and named-role membership form the current allocation audience.
        participants: context.participants.map((participant) => ({
            profileId: participant.profileId,
            arrivalDate: participant.arrivalDate,
            departureDate: participant.departureDate,
            roleIds: [...(participant.roleIds ?? [])].sort((a, b) => a - b),
        })).sort((a, b) => String(a.profileId).localeCompare(String(b.profileId))),

        // Normalize numeric requirement identities while retaining explicit counts and personal overrides.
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

        // Existing commitments affect capacity and collisions even when their displayed labels do not.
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

        // Generated pending rows are replaceable output. Manual proposals and reviewed decisions
        // remain part of current input identity and rejection memory.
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

    // Canonical object-key order and SHA-256 identify current values without a stored revision counter.
    return crypto
        .createHash("sha256")
        .update(JSON.stringify(canonicalize(stableContext)))
        .digest("hex");
}
