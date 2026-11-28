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

/**
 * Owns the pure Activity requirement calculations shared by saved server analysis and browser drafts.
 * Exact saved lookup gives personal overrides precedence over role requirements and duration tables;
 * separate helpers construct rounded tables, compare capacity and search for an integer baseline.
 * Hypothetical role coverage uses maximum-cardinality/minimum-cost matching; its default objective
 * favors the largest general-demand reduction among maximum-cardinality matchings. Placements remain
 * analysis evidence, never persisted assignments. All inputs are plain projections: feature operations
 * own admission and DBAL owners load/save the rows around this calculation without changing its policy.
 */

import type {HypotheticalRoleCoverageOptions, RoleCoverageAssignmentEdge, ShiftRequirementCalculationOptions, BaselineRequirementOptions, RequirementDaysWindow as DaysWindow, RequirementRolePosition as RolePosition, RequirementFlowEdge as FlowEdge, RequirementHeapEntry as HeapEntry, RequirementCandidateEvaluation as CandidateEvaluation, RoundingMode, ParticipantAttendance, RequirementOverrideInput, RequirementOverrideLike, RoleRequirementInput, RoleRequirementLike, StayRequirementInput, ParticipantRequirementResult, ShiftSlot, ShiftParticipant, ShiftParticipantGroup, ShiftRequirementParticipantResult, ShiftRequirementComputationResult, ParticipantRequirementSummary, RequirementCapacitySummary, BaselineRequirementDiagnostics, BaselineRequirementComputationResult, RequirementCapacitySlot, RequirementAnalysisInput, RequirementAnalysisResult, HypotheticalRoleCoverageResult, RequirementPlanInput} from '../../types/shared/ActivityRequirementTypes';

/**
 * Count inclusive civil days between supplied ISO start/end keys using UTC-midnight coordinates.
 * Lexically reversed bounds return zero; otherwise invalid Date conversions throw RangeError.
 * Constant arithmetic avoids walking long saved ranges or depending on DST. Callers admit their
 * stored day grammar separately; this primitive preserves the existing Date parsing behavior.
 */
export function countInclusiveDays(start: string, end: string): number {
    if (start > end) return 0;

    // Civil UTC coordinates avoid DST and years-below-100 constructor behavior.
    // Constant arithmetic also makes admission of a large saved range inexpensive.
    const first = new Date(start + 'T00:00:00Z').getTime();
    const last = new Date(end + 'T00:00:00Z').getTime();
    if (!Number.isFinite(first) || !Number.isFinite(last)) throw new RangeError('Invalid time value');
    return Math.floor((last - first) / 86_400_000) + 1;
}

/**
 * Intersect the supplied plan interval with optional arrival/departure day keys.
 * An absent endpoint uses that side of the complete plan window. Return null for no overlap or
 * reversed effective bounds; otherwise return clipped start/end and their inclusive day count.
 * Date-key admission belongs to callers, and invalid dates reached by counting retain its error.
 */
export function clampAttendanceWindow(planStart: string, planEnd: string, arrival?: string | null, departure?: string | null): DaysWindow | null {
    const start = arrival && arrival > planStart ? arrival : planStart;
    const end = departure && departure < planEnd ? departure : planEnd;

    if (start > planEnd || end < planStart || start > end) return null;

    return {
        start,
        end,
        days: countInclusiveDays(start, end),
    };
}

/**
 * Apply the supplied saved rounding mode to a numeric proportional requirement or baseline estimate.
 * FLOOR and ROUND select their corresponding Math operations; the default branch preserves CEIL.
 * This helper does not sanitize the number or reround exact saved override/role/duration counts;
 * callers choose whether they are constructing a new value or resolving an existing one.
 */
export function applyRounding(value: number, mode: RoundingMode): number {

    // This is used when constructing proportional tables and baseline estimates;
    // exact saved requirements are resolved separately without another rounding.
    switch (mode) {
        case "FLOOR":
            return Math.floor(value);
        case "ROUND":
            return Math.round(value);
        default:
            return Math.ceil(value);
    }
}

/**
 * Derive the stable requirement-map key from the supplied participant's Profile identity.
 * A present profileId becomes profile:<id>; absent identity uses the shared participant:unknown
 * sentinel. No account/guest identity is inferred, so callers requiring distinct anonymous rows
 * must use the separate shift-participant key fallback or admit real Profile identities.
 */
export function toParticipantKey(participant: ParticipantAttendance): string {
    if (participant.profileId) return `profile:${participant.profileId}`;
    return "participant:unknown";
}

/**
 * Choose the supplied participant's diagnostic name without mutating its projection.
 * A truthy name wins, followed by a visible Profile-number fallback and finally Participant.
 * This is analysis text rather than a localized public identity projection; no account lookup,
 * whitespace normalization or authority decision is performed.
 */
export function toParticipantName(participant: ParticipantAttendance): string {
    if (participant.name) return participant.name;
    if (participant.profileId) return `Profile #${participant.profileId}`;
    return "Participant";
}

/**
 * Copy an override draft's supported fields and validate its exact required-shift count.
 * Optional role identity is converted numerically and absent Profile/role fields become null;
 * Profile presence is required before distinct missing, finite, integer and nonnegative count
 * checks. Errors preserve their established order/messages. The source draft is not mutated,
 * and feature owners still validate Profile/role containment and uniqueness.
 */
export function normalizeOverrideInput(input: RequirementOverrideInput): RequirementOverrideInput {

    // Normalize optional identifiers while retaining the submitted count for the
    // distinct missing, finite, integer and non-negative checks below.
    const normalized: RequirementOverrideInput = {
        id: input.id,
        roleId: input.roleId == null ? null : Number(input.roleId),
        profileId: input.profileId ?? null,
        requiredShifts: input.requiredShifts,
    };

    if (!normalized.profileId) {
        throw new Error("Override requires a userId or guestId");
    }

    if (normalized.requiredShifts == null || Number.isNaN(normalized.requiredShifts)) {
        throw new Error("Override required shifts must be defined");
    }

    if (!Number.isFinite(normalized.requiredShifts)) {
        throw new Error("Override required shifts must be finite");
    }

    if (!Number.isInteger(normalized.requiredShifts)) {
        throw new Error("Override required shifts must be an integer");
    }

    if (normalized.requiredShifts < 0) {
        throw new Error("Override required shifts must be non-negative");
    }

    return normalized;
}

/**
 * Normalize a role draft into its numeric identity and exact required-shift count.
 * A positive integer role is required before the separate missing, finite, integer and
 * nonnegative count checks, preserving first-error behavior. Returns a fresh supported-field
 * projection without mutating the input or checking whether that role belongs to a loaded plan.
 */
export function normalizeRoleRequirementInput(input: RoleRequirementInput): RoleRequirementInput {

    // Validate the role before the count so callers retain the same first error
    // when both fields are invalid.
    const normalized: RoleRequirementInput = {
        roleId: Number(input.roleId),
        requiredShifts: input.requiredShifts,
    };

    if (!Number.isInteger(normalized.roleId) || Number(normalized.roleId) <= 0) {
        throw new Error("Role id must be a positive integer");
    }

    if (normalized.requiredShifts == null || Number.isNaN(normalized.requiredShifts)) {
        throw new Error("Role required shifts must be defined");
    }

    if (!Number.isFinite(normalized.requiredShifts)) {
        throw new Error("Role required shifts must be finite");
    }

    if (!Number.isInteger(normalized.requiredShifts)) {
        throw new Error("Role required shifts must be an integer");
    }

    if (normalized.requiredShifts < 0) {
        throw new Error("Role required shifts must be non-negative");
    }

    return normalized;
}

/**
 * Copy and validate one stay-duration row from a draft or saved-value projection.
 * stayDays must be a positive integer and requiredShifts a nonnegative integer, with separate
 * errors preserving the existing order. Returns only those declared fields; completeness of
 * the plan's duration table and persistence remain separate caller responsibilities.
 */
export function normalizeStayRequirementInput(input: StayRequirementInput): StayRequirementInput {

    // Only the declared numeric inputs enter the normalized calculation value;
    // transport fields and any extra properties remain with the caller.
    const normalized: StayRequirementInput = {
        stayDays: input.stayDays,
        requiredShifts: input.requiredShifts,
    };

    // A duration identifies a positive number of civil days, while its required
    // shift count may be zero. Preserve the existing separate validation errors.
    if (!Number.isInteger(normalized.stayDays) || normalized.stayDays <= 0) {
        throw new Error("Stay duration must be a positive integer");
    }

    if (!Number.isInteger(normalized.requiredShifts) || normalized.requiredShifts < 0) {
        throw new Error("Stay duration required shifts must be a non-negative integer");
    }

    return normalized;
}

/**
 * Construct one rounded required-shift row for each duration from one through planDays.
 * Invalid/nonpositive plan lengths return an empty table. For a valid length, each count is the
 * fullStayRequirement multiplied by its duration ratio and rounded with roundingMode. These
 * created counts can later be saved and consumed verbatim; this helper does not validate the
 * full-stay value, persist the table or calculate an individual participant's precedence.
 */
export function buildProportionalStayRequirements(
    planDays: number,
    fullStayRequirement: number,
    roundingMode: RoundingMode,
): StayRequirementInput[] {
    if (!Number.isInteger(planDays) || planDays <= 0) return [];

    // Rounding belongs to table creation; consumers later use these saved counts
    // verbatim instead of recalculating each participant's fractional share.
    return Array.from({length: planDays}, (_, index) => {
        const stayDays = index + 1;
        return {
            stayDays,
            requiredShifts: applyRounding(fullStayRequirement * (stayDays / planDays), roundingMode),
        };
    });
}

/**
 * Deduplicate optional feasible slot identifiers by their String key while retaining first order/value.
 * Undefined produces an empty array; numeric and textual representations of the same identifier
 * refer to one feasible slot. The returned array is detached, but this projection does not
 * verify slot existence, attendance or whether the caller is allowed to use a particular slot.
 */
function normalizeFeasibleSlots(slotIds: Array<string | number> | undefined): Array<string | number> {
    if (!slotIds) return [];

    const seen = new Set<string>();
    const normalized: Array<string | number> = [];

    // Numeric and textual forms of the same identifier describe one feasible slot.
    for (const slotId of slotIds) {
        const key = String(slotId);
        if (seen.has(key)) continue;
        seen.add(key);
        normalized.push(slotId);
    }

    return normalized;
}

/**
 * Choose a requirement key for a generic shift-allocation participant.
 * Known Profile keys retain the exact saved-analysis spelling; otherwise participantId supplies
 * a participant:<id> fallback so generic rows need not collapse into the unknown sentinel.
 * Identity uniqueness and the meaning of that caller-provided fallback remain with the caller.
 */
function toShiftParticipantKey(participant: ShiftParticipant): string {
    const knownKey = toParticipantKey(participant);
    if (knownKey !== "participant:unknown") return knownKey;
    return `participant:${participant.participantId}`;
}

/**
 * Convert an optional numeric calculation value to a nonnegative truncated integer.
 * Nullish/nonfinite input returns the supplied fallback (zero by default); a finite negative
 * value clamps to zero. This tolerant arithmetic helper does not validate a submitted draft
 * or sanitize the fallback, so strict input admission uses the dedicated normalization checks.
 */
function ensureNonNegativeInteger(value: number | null | undefined, fallback = 0): number {
    if (value == null) return fallback;
    if (!Number.isFinite(value) || Number.isNaN(value)) return fallback;
    return Math.max(0, Math.trunc(value));
}

/**
 * Select the supplied participant's exact saved personal override from the candidate rows.
 * Hydrated profile.id and plain profileId resolve the same subject. Matching role-specific rows
 * precede a general row; the least required count wins among role matches, with saved IDs
 * breaking ties. General rows use lowest ID. Returns the original selected row or undefined,
 * without mutating arrays, validating ownership or recalculating its saved count.
 */
export function selectOverride(participant: ParticipantAttendance, overrides: RequirementOverrideLike[]): RequirementOverrideLike | undefined {
    const key = participant.profileId ?? null;
    const roleIds = participant.roleIds ?? [];

    // Accept hydrated relations and plain projections through the same profile
    // identity before considering the participant's current roles.
    const matching = overrides.filter((override) => {
        const profileId = override.profile?.id ?? override.profileId;
        return profileId != null && key === profileId;
    });
    const roleSpecific = matching
        .filter((override) => override.roleId != null && roleIds.includes(Number(override.roleId)))
        .sort((a, b) => {
            const requirementDifference = a.requiredShifts - b.requiredShifts;
            if (requirementDifference !== 0) return requirementDifference;
            return (a.id ?? 0) - (b.id ?? 0);
        });

    if (roleSpecific.length > 0) return roleSpecific[0];

    // A general override is eligible only when no role-specific override matched.
    return matching
        .filter((override) => override.roleId == null)
        .sort((a, b) => (a.id ?? 0) - (b.id ?? 0))[0];
}

/**
 * Resolve the least configured shift count among the supplied participant role IDs.
 * Candidate role identities are compared numerically, and matching counts pass through tolerant
 * nonnegative-integer arithmetic. Return null when no role matches, preserving a matching zero
 * as an authoritative fixed requirement. Requirements are alternatives rather than additive.
 */
export function resolveRoleFixedRequirement(roleRequirements: RoleRequirementLike[], roleIds: number[] | undefined): number | null {
    if (!roleIds || roleIds.length === 0) return null;

    let minRequirement = Number.POSITIVE_INFINITY;
    let hasMatch = false;

    // Multiple roles reduce to the least required count, never an additive total.
    for (const requirement of roleRequirements) {
        if (!roleIds.includes(Number(requirement.roleId))) continue;
        minRequirement = Math.min(minRequirement, ensureNonNegativeInteger(requirement.requiredShifts));
        hasMatch = true;
    }

    return hasMatch ? minRequirement : null;
}

/**
 * Check that a duration table has exactly one row for every day from one through planDays.
 * An invalid/nonpositive plan length or differing cardinality fails immediately. Numeric duration
 * keys must then form the complete unique range, detecting duplicates and missing middle days.
 * This checks coverage only; count values are validated by hasValidRequirementValues.
 */
export function hasCompleteStayRequirements(planDays: number, stayRequirements: Array<Pick<StayRequirementInput, "stayDays">>): boolean {
    if (!Number.isInteger(planDays) || planDays <= 0 || stayRequirements.length !== planDays) return false;

    // Cardinality alone cannot detect a duplicated duration or a missing middle day.
    const days = new Set(stayRequirements.map((requirement) => Number(requirement.stayDays)));
    return days.size === planDays && Array.from({length: planDays}, (_, index) => index + 1).every((day) => days.has(day));
}

/**
 * Check the value domain of supplied role, personal-override and stay-duration collections.
 * Roles and optional override-role IDs must be positive integers, overrides need a plain or
 * hydrated Profile identity, and all required counts are nonnegative integers. Stay durations
 * must be positive integers. Returns a boolean without mutation or thrown validation messages;
 * containment, duplicates and full duration coverage remain separate concerns.
 */
export function hasValidRequirementValues(
    roleRequirements: RoleRequirementLike[],
    overrides: RequirementOverrideLike[],
    stayRequirements: StayRequirementInput[],
): boolean {

    // Keep role, personal and duration validation in one analysis predicate; an
    // override accepts either its plain profile identifier or hydrated relation.

    /**
     * Check one count's exact integer/nonnegative domain for the three supplied collections.
     * This predicate returns a boolean without coercion or tolerance, unlike arithmetic fallback
     * helpers; invalid submitted counts must remain visible to configuration admission.
     */
    const nonNegativeInteger = (value: number): boolean => Number.isInteger(value) && value >= 0;
    return roleRequirements.every((requirement) =>
        Number.isInteger(Number(requirement.roleId))
        && Number(requirement.roleId) > 0
        && nonNegativeInteger(requirement.requiredShifts))
        && overrides.every((override) => {
            if (override.profileId == null && override.profile?.id == null) return false;
            const validRole = override.roleId == null
                || (Number.isInteger(Number(override.roleId)) && Number(override.roleId) > 0);
            return validRole && nonNegativeInteger(override.requiredShifts);
        })
        && stayRequirements.every((requirement) =>
            Number.isInteger(requirement.stayDays)
            && requirement.stayDays > 0
            && nonNegativeInteger(requirement.requiredShifts));
}

/**
 * Resolve one participant's exact requirement from a plan and saved role/override/duration rows.
 * Attendance is clipped first; no overlap yields zero. REQUIRED mode then selects a personal
 * override, the least matching role requirement, or the exact attendance-duration table entry;
 * an absent entry is unconfigured. Other assignment modes have no required count. Saved values
 * are never rerounded. The returned breakdown retains proportional/rounding context for explanation
 * without making that proportional estimate the authoritative saved requirement.
 */
export function calculateParticipantRequirement(
    plan: RequirementPlanInput,
    participant: ParticipantAttendance,
    roleRequirements: RoleRequirementLike[],
    overrides: RequirementOverrideLike[],
    stayRequirements: StayRequirementInput[] = [],
): ParticipantRequirementResult {

    // Clip attendance to the plan before selecting any requirement. Diagnostics
    // still retain the saved rounding mode when no attendance overlaps the plan.
    const roundingMode: RoundingMode = plan.roundingMode ?? "CEIL";
    const planDays = countInclusiveDays(plan.startDate, plan.endDate);
    const attendance = clampAttendanceWindow(plan.startDate, plan.endDate, participant.arrivalDate ?? undefined, participant.departureDate ?? undefined);
    if (!attendance || planDays === 0) {
        return {
            participantKey: toParticipantKey(participant),
            requiredShifts: 0,
            source: "none",
            breakdown: {
                attendanceDays: 0,
                planDays,
                proportionalRequirement: 0,
                appliedRounding: roundingMode,
            },
        };
    }

    const ratio = attendance.days / planDays;

    // Gather saved candidates without changing their exact counts; precedence is applied only below.
    let requiredShifts = 0;
    let source: ParticipantRequirementResult["source"] = "none";
    let roleRequirement: number | null = null;
    const stayDurationRequirement = stayRequirements.find(
        (requirement) => Number(requirement.stayDays) === attendance.days,
    )?.requiredShifts;
    const override = selectOverride(participant, overrides);
    const requirementFromOverride = override?.requiredShifts ?? null;

    if (plan.assignmentMode === "REQUIRED") {
        roleRequirement = resolveRoleFixedRequirement(roleRequirements, participant.roleIds);

        // Runtime values are exact. Rounding is confined to creation of the saved
        // stay-duration table, never applied again while resolving a participant.
        if (requirementFromOverride != null) {
            requiredShifts = requirementFromOverride;
            source = "override";
        } else if (roleRequirement != null) {
            requiredShifts = roleRequirement;
            source = "role";
        } else if (stayDurationRequirement != null) {
            requiredShifts = stayDurationRequirement;
            source = "general";
        } else {
            source = "unconfigured";
        }
    }

    return {
        participantKey: toParticipantKey(participant),
        requiredShifts,
        source,
        breakdown: {
            attendanceDays: attendance.days,
            planDays,
            proportionalRequirement: plan.generalRequiredShifts != null ? plan.generalRequiredShifts * ratio : 0,
            stayDurationRequirement,
            appliedRounding: roundingMode,
            roleRequirement: roleRequirement ?? undefined,
            overrideRequirement: requirementFromOverride ?? undefined,
        },
    };
}

/**
 * Apply exact saved requirement resolution to every supplied participant with the same configuration.
 * Return a Profile-keyed record of complete results, retaining iteration/replacement semantics:
 * later duplicate keys replace earlier entries, including the shared unknown-identity sentinel.
 * The helper changes neither participant rows nor assignments and performs no persistence.
 */
export function calculateRequirementsForParticipants(
    plan: RequirementPlanInput,
    participants: ParticipantAttendance[],
    roleRequirements: RoleRequirementLike[],
    overrides: RequirementOverrideLike[],
    stayRequirements: StayRequirementInput[] = [],
): Record<string, ParticipantRequirementResult> {

    // Preserve input iteration and key replacement semantics for repeated profiles.
    const result: Record<string, ParticipantRequirementResult> = {};
    for (const participant of participants) {
        const requirement = calculateParticipantRequirement(plan, participant, roleRequirements, overrides, stayRequirements);
        result[requirement.participantKey] = requirement;
    }
    return result;
}

/**
 * Combine exact saved requirements with caller-supplied assignment arrays for participant display.
 * Plan and requirement collections feed the shared resolver; assignments are counted by the same
 * participant key. Output retains participant order, source and optional attendance details,
 * clamping remaining work at zero when overassigned. Nothing changes actual assignments or
 * admits them based on these presentation totals.
 */
export function summarizeParticipantRequirements(
    plan: RequirementPlanInput,
    participants: ParticipantAttendance[],
    roleRequirements: RoleRequirementLike[],
    overrides: RequirementOverrideLike[],
    assignments: Record<string, unknown[]>,
    stayRequirements: StayRequirementInput[] = [],
): ParticipantRequirementSummary[] {

    // Calculate policy once, then project display counts without changing saved
    // assignments or allowing an over-assignment to produce negative remaining work.
    const requirementMap = calculateRequirementsForParticipants(plan, participants, roleRequirements, overrides, stayRequirements);

    return participants.map((participant) => {
        const participantKey = toParticipantKey(participant);
        const requirement = requirementMap[participantKey];
        const requiredShifts = requirement?.requiredShifts ?? 0;
        const assignedShifts = assignments[participantKey]?.length ?? 0;

        return {
            participantKey,
            name: participant.name ?? null,
            roleIds: participant.roleIds ?? [],
            requiredShifts,
            assignedShifts,
            remainingShifts: Math.max(requiredShifts - assignedShifts, 0),
            source: requirement?.source ?? "none",
            attendanceDays: requirement?.breakdown.attendanceDays ?? 0,
            attendance: participant.arrivalDate || participant.departureDate
                ? {arrivalDate: participant.arrivalDate, departureDate: participant.departureDate}
                : undefined,
        };
    });
}

/**
 * Insert entry into the supplied shortest-path minimum-distance heap in place.
 * Larger ancestors move down until the entry reaches an ordered position. The helper returns
 * no value and assumes the existing array already satisfies heap ordering; graph reachability
 * and stale-candidate handling belong to the surrounding residual-path algorithm.
 */
function pushHeap(heap: HeapEntry[], entry: HeapEntry): void {
    heap.push(entry);
    let index = heap.length - 1;

    // Move larger ancestors down until the new candidate satisfies heap ordering.
    while (index > 0) {
        const parent = Math.floor((index - 1) / 2);
        if (heap[parent].distance <= entry.distance) break;
        heap[index] = heap[parent];
        index = parent;
    }
    heap[index] = entry;
}

/**
 * Remove and return the least-distance entry from the supplied mutable shortest-path heap.
 * An empty array returns undefined. The last entry fills the root hole after smaller children
 * move upward, preserving ordering without sorting the whole work list. The caller separately
 * checks whether a returned candidate is stale against current shortest-path distances.
 */
function popHeap(heap: HeapEntry[]): HeapEntry | undefined {
    if (heap.length === 0) return undefined;
    const first = heap[0];
    const last = heap.pop()!;
    if (heap.length === 0) return first;

    // Fill the root hole with the last candidate, moving the cheaper child up
    // until that candidate can be placed without breaking minimum ordering.
    let index = 0;
    while (true) {
        const left = index * 2 + 1;
        const right = left + 1;
        if (left >= heap.length) break;
        const child = right < heap.length && heap[right].distance < heap[left].distance ? right : left;
        if (heap[child].distance >= last.distance) break;
        heap[index] = heap[child];
        index = child;
    }
    heap[index] = last;
    return first;
}

/**
 * Append a capacity/cost edge and its reverse residual edge to the supplied graph.
 * from/to are node indices; capacity is the forward allowance and cost its matching objective.
 * The reverse starts closed with negated cost and cross-references its partner by array index,
 * allowing later augmenting paths to undo an earlier match. Returns the live forward edge so
 * final capacity can identify selection; the graph is intentionally mutated in place.
 */
function addFlowEdge(graph: FlowEdge[][], from: number, to: number, capacity: number, cost: number): FlowEdge {
    const forward: FlowEdge = {to, reverseIndex: graph[to].length, capacity, cost};
    const reverse: FlowEdge = {to: from, reverseIndex: graph[from].length, capacity: 0, cost: -cost};
    graph[from].push(forward);
    graph[to].push(reverse);
    return forward;
}

/**
 * Check whether a hypothetical role position's day falls inside the participant's supplied attendance.
 * Present arrival/departure endpoints exclude earlier/later positions; absent endpoints impose
 * no bound on that side. This tests day overlap only, not role eligibility, time conflicts,
 * plan containment or authorization, all of which remain outside this pure matching predicate.
 */
function isParticipantAvailableForRoleSlot(participant: ParticipantAttendance, position: RolePosition): boolean {
    if (participant.arrivalDate && position.day < participant.arrivalDate) return false;
    if (participant.departureDate && position.day > participant.departureDate) return false;
    return true;
}

/**
 * Analyze maximum possible coverage of currently open named-role positions from plain options.
 * Slots supply role quantities/days; only identified participants with no existing role and no
 * personal override enter the candidate pool. Each can cover at most one position within their
 * attendance. Residual matching maximizes cardinality before requirement reduction (or optional
 * baselineWeight), with stable ordering for ties. Capacity conflicts are reported separately;
 * the function returns matches and actual before/after requirement evidence without saving roles,
 * creating assignments or repairing a role-capacity conflict.
 */
export function calculateHypotheticalRoleCoverage(options: HypotheticalRoleCoverageOptions): HypotheticalRoleCoverageResult {
    const positions: RolePosition[] = [];
    const roleCapacityConflicts: HypotheticalRoleCoverageResult["roleCapacityConflicts"] = [];

    // Expand each open role quantity into a unit position in stable slot/role order.
    // An overcommitted role quota is reported, rather than silently reduced or treated as real assignment capacity.
    for (const slot of [...options.slots].sort((a, b) => String(a.id).localeCompare(String(b.id)))) {
        const slotCapacity = ensureNonNegativeInteger(slot.maxAssignees);
        const roleCapacity = (slot.roles ?? []).reduce(
            (total, role) => total + ensureNonNegativeInteger(role.maxQty),
            0,
        );
        if (roleCapacity > slotCapacity) {
            roleCapacityConflicts.push({slotId: slot.id, roleCapacity, slotCapacity});
        }

        for (const role of [...(slot.roles ?? [])].sort((a, b) => a.roleId - b.roleId)) {
            const openQty = Math.max(
                ensureNonNegativeInteger(role.maxQty) - ensureNonNegativeInteger(role.assignedQty),
                0,
            );
            for (let ordinal = 0; ordinal < openQty; ordinal += 1) {
                if (slot.day) positions.push({
                    slotId: slot.id,
                    day: slot.day,
                    roleId: role.roleId,
                    ordinal,
                });
            }
        }
    }

    // Only the unassigned general pool can hypothetically absorb a role; saved personal overrides
    // and existing role memberships remain authoritative throughout this counterfactual analysis.
    const overriddenParticipantIds = new Set(
        options.overrides
            .map((override) => override.profile?.id ?? override.profileId)
            .filter((profileId): profileId is string => Boolean(profileId)),
    );
    const participants = options.participants
        .filter((participant) => (participant.roleIds ?? []).length === 0)

        // Personal overrides are authoritative and stay verbatim even in the
        // hypothetical end state; only the remaining general pool can absorb
        // an as-yet-unfilled named role.
        .filter((participant) => !participant.profileId || !overriddenParticipantIds.has(participant.profileId))
        .filter((participant) => toParticipantKey(participant) !== "participant:unknown")
        .sort((a, b) => toParticipantKey(a).localeCompare(toParticipantKey(b)));

    if (participants.length === 0 || positions.length === 0) {
        return {
            matches: [],
            openRoleCount: positions.length,
            filledRoleCount: 0,
            unfilledRoleCount: positions.length,
            removedRequiredShifts: 0,
            roleCapacityConflicts,
        };
    }

    // Unit source->participant->position->sink paths enforce one position per participant and vice versa.
    // Negative benefit costs choose the largest demand reduction among maximum-cardinality matchings;
    // the multiplier keeps stable tie ranks subordinate to the scaled requirement benefit.
    const source = 0;
    const participantOffset = 1;
    const positionOffset = participantOffset + participants.length;
    const sink = positionOffset + positions.length;
    const graph: FlowEdge[][] = Array.from({length: sink + 1}, () => []);
    const matchEdges: Array<RoleCoverageAssignmentEdge> = [];
    const maximumMatches = Math.min(participants.length, positions.length);
    const benefitMultiplier = (participants.length * positions.length + 1) * (maximumMatches + 1);

    participants.forEach(

        /**
         * Add the supplied participant's unit-capacity source edge and all attendance-compatible role edges.
         * participantIndex selects this row's graph node and stable tie rank. The current requirement is
         * resolved once; each hypothetical role retains before/after evidence without changing the input.
         */
        function addParticipantMatches(participant, participantIndex) {

            // Calculate the current requirement once before evaluating possible role changes.
            addFlowEdge(graph, source, participantOffset + participantIndex, 1, 0);
            const before = calculateParticipantRequirement(
                options.plan,
                participant,
                options.roleRequirements,
                options.overrides,
                options.stayRequirements,
            ).requiredShifts;

            positions.forEach(

                /**
                 * Add one attendance-compatible edge from this participant to the supplied open role position.
                 * positionIndex selects its graph node and tie rank. Optional baselineWeight controls selection
                 * cost only; the returned analysis still retains actual before/after saved requirement counts.
                 */
                function addAvailablePosition(position, positionIndex) {

                    // A hypothetical role cannot extend this participant's attendance.
                    if (!isParticipantAvailableForRoleSlot(participant, position)) return;
                    const hypotheticalParticipant = {...participant, roleIds: [position.roleId]};
                    const after = calculateParticipantRequirement(
                        options.plan,
                        hypotheticalParticipant,
                        options.roleRequirements,
                        options.overrides,
                        options.stayRequirements,
                    ).requiredShifts;
                    const benefit = options.baselineWeight
                        ? options.baselineWeight(participant, position.roleId)
                        : before - after;
                    const normalizedBenefit = Math.round(benefit * 1_000);
                    const deterministicRank = participantIndex * positions.length + positionIndex;
                    const edge = addFlowEdge(
                        graph,
                        participantOffset + participantIndex,
                        positionOffset + positionIndex,
                        1,
                        -normalizedBenefit * benefitMultiplier + deterministicRank,
                    );
                    matchEdges.push({participantIndex, positionIndex, edge, requirementBefore: before, requirementAfter: after});
            });
        });

    // Every role position can accept one flow unit, independently of which eligible participant supplies it.
    positions.forEach((_, positionIndex) => addFlowEdge(graph, positionOffset + positionIndex, sink, 1, 0));

    // Initial shortest-path potentials are cheap because the first residual graph is a DAG.
    // Subsequent Dijkstra passes keep matching practical for hundreds of participants.
    const potential = Array<number>(graph.length).fill(0);
    const minimumPositionCost = Array<number>(positions.length).fill(Number.POSITIVE_INFINITY);
    for (const matchEdge of matchEdges) {
        minimumPositionCost[matchEdge.positionIndex] = Math.min(
            minimumPositionCost[matchEdge.positionIndex],
            matchEdge.edge.cost,
        );
    }
    positions.forEach((_, positionIndex) => {
        const cost = minimumPositionCost[positionIndex];
        potential[positionOffset + positionIndex] = Number.isFinite(cost) ? cost : 0;
    });
    potential[sink] = positions.length > 0
        ? Math.min(...positions.map((_, positionIndex) => potential[positionOffset + positionIndex]))
        : 0;

    while (true) {

        // Find another residual augmenting path. Reverse edges allow an earlier match to move when
        // that frees a position for someone else, so greedy participant order cannot lose coverage.
        const distance = Array<number>(graph.length).fill(Number.POSITIVE_INFINITY);
        const previousNode = Array<number>(graph.length).fill(-1);
        const previousEdge = Array<number>(graph.length).fill(-1);
        distance[source] = 0;

        const heap: HeapEntry[] = [];
        pushHeap(heap, {node: source, distance: 0});
        while (heap.length > 0) {
            const current = popHeap(heap)!;
            if (current.distance !== distance[current.node]) continue;
            graph[current.node].forEach((edge, edgeIndex) => {
                if (edge.capacity <= 0) return;
                const reducedCost = Math.max(edge.cost + potential[current.node] - potential[edge.to], 0);
                const candidateDistance = current.distance + reducedCost;
                if (candidateDistance >= distance[edge.to]) return;
                distance[edge.to] = candidateDistance;
                previousNode[edge.to] = current.node;
                previousEdge[edge.to] = edgeIndex;
                pushHeap(heap, {node: edge.to, distance: candidateDistance});
            });
        }

        // Stop only when no augmenting path exists: cardinality wins even when its total cost is positive.
        if (previousNode[sink] < 0) break;

        // Preserve reduced-cost shortest paths for the next pass, then consume forward capacity and
        // open its reverse edge so the next path can revise any previous participant/position choice.
        for (let node = 0; node < graph.length; node += 1) {
            if (Number.isFinite(distance[node])) potential[node] += distance[node];
        }
        for (let node = sink; node !== source; node = previousNode[node]) {
            const edge = graph[previousNode[node]][previousEdge[node]];
            edge.capacity -= 1;
            graph[node][edge.reverseIndex].capacity += 1;
        }
    }

    // A consumed live forward edge identifies the final matching after all possible reassignments.
    // Sort its explanatory output independently of heap traversal; no placement is written to persistence.
    const matches = matchEdges
        .filter(({edge}) => edge.capacity === 0)
        .map(({participantIndex, positionIndex, requirementBefore, requirementAfter}) => ({
            participantKey: toParticipantKey(participants[participantIndex]),
            slotId: positions[positionIndex].slotId,
            roleId: positions[positionIndex].roleId,
            requirementBefore,
            requirementAfter,
            removedRequirement: requirementBefore - requirementAfter,
        }))
        .sort((a, b) => {
            const slotDifference = String(a.slotId).localeCompare(String(b.slotId));
            if (slotDifference !== 0) return slotDifference;
            if (a.roleId !== b.roleId) return a.roleId - b.roleId;
            return a.participantKey.localeCompare(b.participantKey);
        });

    return {
        matches,
        openRoleCount: positions.length,
        filledRoleCount: matches.length,
        unfilledRoleCount: positions.length - matches.length,
        removedRequiredShifts: matches.reduce((total, match) => total + match.removedRequirement, 0),
        roleCapacityConflicts,
    };
}

/**
 * Compare saved requirement demand with supplied slot capacity after hypothetical role coverage.
 * Plan/participants and requirement collections feed the same exact resolver and matching engine;
 * the largest matched general-demand reduction is subtracted from current requirements. Return
 * available/required/difference totals, matching evidence and REQUIRED-mode configuration coverage
 * and value validity. These totals are analysis, not a guarantee of a feasible real assignment.
 */
export function calculateRequirementCapacitySummary(
    plan: RequirementPlanInput,
    participants: ParticipantAttendance[],
    roleRequirements: RoleRequirementLike[],
    overrides: RequirementOverrideLike[],
    stayRequirements: StayRequirementInput[],
    slots: RequirementCapacitySlot[],
): RequirementCapacitySummary {

    // Start with the current participant requirements, then remove only the
    // reduction supported by the hypothetical role matching calculation.
    const requirements = calculateRequirementsForParticipants(
        plan,
        participants,
        roleRequirements,
        overrides,
        stayRequirements,
    );

    const actualRequiredSlots = Object.values(requirements).reduce(
        (total, requirement) => total + requirement.requiredShifts,
        0,
    );

    const hypotheticalRoleCoverage = calculateHypotheticalRoleCoverage({
        plan,
        participants,
        roleRequirements,
        overrides,
        stayRequirements,
        slots,
    });
    const requiredSlots = actualRequiredSlots - hypotheticalRoleCoverage.removedRequiredShifts;

    // Capacity and configuration completeness are separate facts; neither proves actual slot feasibility.
    const availableSlots = slots.reduce(
        (total, slot) => total + ensureNonNegativeInteger(slot.maxAssignees),
        0,
    );

    return {
        availableSlots,
        requiredSlots,
        difference: availableSlots - requiredSlots,
        configurationComplete: plan.assignmentMode !== "REQUIRED"
            || (hasCompleteStayRequirements(countInclusiveDays(plan.startDate, plan.endDate), stayRequirements)
                && hasValidRequirementValues(roleRequirements, overrides, stayRequirements)),
        hypotheticalRoleCoverage,
    };
}

/**
 * Build canonical saved/draft participant and capacity analysis from one plain input projection.
 * Resolve exact requirements, combine optional keyed assignment counts, and retain participant
 * order plus source/attendance explanations. Capacity is independently calculated from the same
 * configuration. Both server and browser consume this owner without database/DOM dependencies;
 * no hypothetical role, draft setting or real assignment is persisted by the calculation.
 */
export function calculateRequirementAnalysis(input: RequirementAnalysisInput): RequirementAnalysisResult {

    // Resolve shared policy once for participant rows, then calculate capacity
    // independently from the same supplied plan/configuration without persistence.
    const requirementMap = calculateRequirementsForParticipants(
        input.plan,
        input.participants,
        input.roleRequirements,
        input.overrides,
        input.stayRequirements,
    );
    const participants = input.participants.map((participant) => {
        const participantKey = toParticipantKey(participant);
        const requirement = requirementMap[participantKey];
        const assignedShifts = Math.max(0, Math.trunc(input.assignedShiftCounts?.[participantKey] ?? 0));
        const requiredShifts = requirement?.requiredShifts ?? 0;

        return {
            participantKey,
            name: participant.name ?? null,
            roleIds: participant.roleIds ?? [],
            requiredShifts,
            assignedShifts,
            remainingShifts: Math.max(requiredShifts - assignedShifts, 0),
            source: requirement?.source ?? "none",
            attendanceDays: requirement?.breakdown.attendanceDays ?? 0,
            attendance: participant.arrivalDate || participant.departureDate
                ? {arrivalDate: participant.arrivalDate, departureDate: participant.departureDate}
                : undefined,
        } satisfies ParticipantRequirementSummary;
    });

    return {
        participants,
        capacitySummary: calculateRequirementCapacitySummary(
            input.plan,
            input.participants,
            input.roleRequirements,
            input.overrides,
            input.stayRequirements,
            input.slots,
        ),
    };
}

/**
 * Allocate generic slot demand across supplied fixed and attendance-weighted shift participants.
 * An optional feasibility resolver overrides supplied slot IDs when it returns a value. Explicit
 * fixed counts precede role-fixed counts; remaining demand is divided only among baseline weights,
 * with the selected rounding mode applied to the baseline and individual shares. Return per-row
 * contributions plus surplus/deficit and feasibility diagnostics. This weighted allocation is
 * distinct from exact saved duration-table lookup and does not assign anyone to a real slot.
 */
export function calculateShiftRequirementsForParticipants(
    slots: ShiftSlot[],
    participants: ShiftParticipant[],
    options?: ShiftRequirementCalculationOptions
): ShiftRequirementComputationResult {
    const roundingMode = options?.roundingMode ?? "CEIL";
    const resolveSlots = options?.resolveFeasibleSlots;

    const slotDemand = slots.reduce((total, slot) => total + Math.max(0, slot.capacity ?? 0), 0);

    /**
     * Normalize a supplied participant's feasible identifiers and select its fixed-count group.
     * The optional resolver may replace feasibility, with nullish results falling back to saved input.
     * Return calculation state only; explicit personal counts precede role-fixed requirements.
     */
    const participantStates = participants.map(function resolveParticipantState(participant) {

        // A caller resolver may narrow feasibility; fall back to the participant's
        // supplied identifiers when it yields no value, then deduplicate once.
        const resolvedSlots = resolveSlots ? resolveSlots(participant) : participant.feasibleSlotIds;
        const feasibleSlotIds = normalizeFeasibleSlots(resolvedSlots ?? participant.feasibleSlotIds);
        const participantKey = toShiftParticipantKey(participant);

        let group: ShiftParticipantGroup = "baseline";
        if (participant.explicitFixedShifts != null) {
            group = "explicit";
        } else if (participant.roleFixedRequirement != null) {
            group = "role-fixed";
        }

        return {
            participant,
            participantKey,
            feasibleSlotIds,
            feasibleSlotCount: feasibleSlotIds.length,
            group,
        };
    });

    // Explicit attendance factors clamp to [0,1]; otherwise relative feasible-slot count supplies weight.
    const maxFeasibleSlots = participantStates.reduce((max, p) => Math.max(max, p.feasibleSlotCount), 0);

    const withAttendance = participantStates.map((state) => {
        const attendanceFactor = state.participant.attendanceFactor != null
            ? Math.max(0, Math.min(state.participant.attendanceFactor, 1))
            : maxFeasibleSlots > 0 ? state.feasibleSlotCount / maxFeasibleSlots : 0;
        return {...state, attendanceFactor};
    });

    /**
     * Resolve the supplied normalized state's contribution before distributing remaining demand.
     * Explicit and role-fixed groups use tolerant nonnegative integer counts; a baseline row contributes
     * zero here so its attendance weight alone participates in the later demand divisor.
     */
    const fixedContributions = withAttendance.map(function resolveFixedContribution(state) {

        // A submitted personal count takes precedence over the role-fixed count;
        // baseline participants leave all demand to the weighted calculation.
        if (state.group === "explicit") {
            return ensureNonNegativeInteger(state.participant.explicitFixedShifts);
        }

        if (state.group === "role-fixed") {
            return ensureNonNegativeInteger(state.participant.roleFixedRequirement);
        }

        return 0;
    });

    // Fixed requirements may already exceed demand; retain that excess for final diagnostics while
    // preventing a negative remaining pool from creating negative baseline work.
    const totalFixedShifts = fixedContributions.reduce((total, value) => total + value, 0);
    const rawRemainingShifts = slotDemand - totalFixedShifts;
    const remainingShifts = Math.max(rawRemainingShifts, 0);

    // Only baseline participants contribute attendance weight to the divisor;
    // an empty pool with remaining demand is explicitly infeasible.
    const baselinePool = withAttendance
        .filter((state) => state.group === "baseline")
        .reduce((total, state) => total + state.attendanceFactor, 0);

    const infeasibleBaseline = remainingShifts > 0 && baselinePool === 0;
    const baseline = remainingShifts === 0 || baselinePool === 0 ? 0 : applyRounding(remainingShifts / baselinePool, roundingMode);

    /**
     * Project one normalized state and its aligned fixed-contribution index into participant diagnostics.
     * Baseline rows receive their rounded weighted share; other groups retain the resolved fixed count.
     * Return both components and feasibility inputs without creating an actual slot assignment.
     */
    const participantResults: ShiftRequirementParticipantResult[] = withAttendance.map(function projectParticipantRequirement(state, index) {

        // Baseline weighting applies only to the baseline group; explicit and role
        // groups retain the previously resolved exact fixed contribution.
        const fixedContribution = fixedContributions[index];
        const baselineContribution = state.group === "baseline"
            ? applyRounding(state.attendanceFactor * baseline, roundingMode)
            : 0;
        const requiredShifts = state.group === "baseline" ? baselineContribution : fixedContribution;

        return {
            participantId: state.participant.participantId,
            participantKey: state.participantKey,
            requiredShifts,
            group: state.group,
            attendanceFactor: state.attendanceFactor,
            feasibleSlotCount: state.feasibleSlotCount,
            fixedContribution,
            baselineContribution,
        };
    });

    // Rounding may leave surplus or deficit. A positive surplus is allowed by this diagnostic,
    // while any uncovered demand or an empty weighted pool makes the result infeasible.
    const sumRequiredShifts = participantResults.reduce((total, result) => total + result.requiredShifts, 0);
    const overshoot = Math.max(sumRequiredShifts - slotDemand, 0);
    const deficit = Math.max(slotDemand - sumRequiredShifts, 0);

    const feasible = !infeasibleBaseline && deficit === 0;

    return {
        participants: participantResults,
        totalRequiredShifts: slotDemand,
        totalFixedShifts,
        remainingShifts,
        baseline,
        sumRequiredShifts,
        feasible,
        overshoot,
        deficit,
    };
}

/**
 * Search for the closest integer stay-based baseline against the supplied plan's slot demand.
 * Candidate duration tables use the saved rounding mode; each is evaluated through exact override/
 * role precedence and hypothetical role coverage. A bounded binary crossing search compares its
 * nearest neighbors, preferring the lower integer on equal distance. Fixed-only configurations
 * remain distinguishable when the baseline cannot influence demand. Return the chosen table,
 * participant contributions and diagnostics without changing assignments, settings or persistence.
 */
export function calculateBaselineRequirementForPlan(options: BaselineRequirementOptions): BaselineRequirementComputationResult {

    // Capacity and attendance use the same inclusive civil-date window as the
    // saved requirement analysis. No transport or ORM entity is needed here.
    const planDays = countInclusiveDays(options.plan.startDate, options.plan.endDate);
    const slotDemand = options.slots.reduce(
        (total, slot) => total + ensureNonNegativeInteger(slot.maxAssignees ?? 0, 0),
        0,
    );
    const requirementPlan: RequirementPlanInput = {
        ...options.plan,
        assignmentMode: "REQUIRED",
        generalRequiredShifts: null,
    };

    /**
     * Count supplied plan slots whose day falls inside this participant's clipped attendance window.
     * A participant outside the plan returns zero. The count measures available slot identities,
     * independently of their capacities or actual assignment feasibility, and never changes attendance.
     */
    const feasibleSlotCount = (participant: ParticipantAttendance): number => {

        // A participant outside the plan contributes no feasible baseline slots.
        const attendance = clampAttendanceWindow(
            options.plan.startDate,
            options.plan.endDate,
            participant.arrivalDate ?? undefined,
            participant.departureDate ?? undefined,
        );
        if (!attendance) return 0;
        return options.slots
            .filter((slot) => slot.day >= attendance.start && slot.day <= attendance.end)
            .length;
    };

    /**
     * Measure the supplied participant's clipped inclusive attendance as a fraction of the plan length.
     * Nonoverlap or a zero-day plan contributes zero; missing attendance endpoints retain the full-window
     * fallback. This explanatory weight does not prorate authoritative personal or role-fixed counts.
     */
    const attendanceFactorFor = (participant: ParticipantAttendance): number => {
        const attendance = clampAttendanceWindow(
            options.plan.startDate,
            options.plan.endDate,
            participant.arrivalDate ?? undefined,
            participant.departureDate ?? undefined,
        );
        return attendance && planDays > 0 ? attendance.days / planDays : 0;
    };

    // Candidate analysis includes override precedence and hypothetical role
    // coverage. Cache complete evaluations while searching the integer range.
    const candidateCache = new Map<number, CandidateEvaluation>();

    /**
     * Evaluate a candidate baseline through the same duration-table and capacity engines as saved analysis.
     * The candidate is converted to a nonnegative integer and cached for this search invocation only.
     * Return its complete table and matching diagnostics together; no candidate is persisted or applied
     * to real assignments while the binary search compares alternatives.
     */
    const evaluate = (candidate: number): CandidateEvaluation => {

        // Reuse a complete candidate result during the bounded search; callers
        // receive the duration table and the matching capacity diagnostics together.
        const baseline = ensureNonNegativeInteger(candidate);
        const cached = candidateCache.get(baseline);
        if (cached) return cached;
        const stayRequirements = buildProportionalStayRequirements(
            planDays,
            baseline,
            options.plan.roundingMode ?? "CEIL",
        );
        const capacitySummary = calculateRequirementCapacitySummary(
            requirementPlan,
            options.participants,
            options.roleRequirements,
            options.overrides,
            stayRequirements,
            options.slots,
        );
        const result = {baseline, stayRequirements, capacitySummary};
        candidateCache.set(baseline, result);
        return result;
    };

    // Compare zero with a bounded upper candidate before searching. Fixed-only
    // requirements may be insensitive to every possible stay-based baseline.
    const zero = evaluate(0);
    const rawUpperBound = Math.max(1, (slotDemand + zero.capacitySummary.requiredSlots + 1) * Math.max(planDays, 1));
    const upperBound = Math.min(rawUpperBound, Math.floor(Number.MAX_SAFE_INTEGER / 4));
    const upper = evaluate(upperBound);
    const baselineInfluencesRequirements = upper.capacitySummary.requiredSlots !== zero.capacitySummary.requiredSlots;

    let chosen = zero;
    if (zero.capacitySummary.requiredSlots < slotDemand && baselineInfluencesRequirements) {
        if (upper.capacitySummary.requiredSlots >= slotDemand) {

            // Find the first baseline reaching demand, then choose its closer
            // neighbor. Equal distance retains the lower integer baseline.
            let low = 0;
            let high = upperBound;
            while (low < high) {
                const middle = Math.floor((low + high) / 2);
                if (evaluate(middle).capacitySummary.requiredSlots >= slotDemand) high = middle;
                else low = middle + 1;
            }
            const crossing = evaluate(low);
            const predecessor = evaluate(Math.max(low - 1, 0));
            const crossingDifference = Math.abs(crossing.capacitySummary.difference);
            const predecessorDifference = Math.abs(predecessor.capacitySummary.difference);
            chosen = predecessorDifference <= crossingDifference ? predecessor : crossing;
        } else {
            chosen = upper;
        }
    }

    // Participant diagnostics use the chosen hypothetical role placements only
    // for analysis. These placements remain distinct from real assignments.
    const hypotheticalRoleByParticipant = new Map(
        (chosen.capacitySummary.hypotheticalRoleCoverage?.matches ?? [])
            .map((match) => [match.participantKey, match.roleId]),
    );
    const participantResults = options.participants.map((participant, index): ShiftRequirementParticipantResult => {
        const participantKey = toParticipantKey(participant);
        const hypotheticalRoleId = hypotheticalRoleByParticipant.get(participantKey);
        const effectiveParticipant = hypotheticalRoleId == null
            ? participant
            : {...participant, roleIds: [hypotheticalRoleId]};
        const explicitOverride = selectOverride(effectiveParticipant, options.overrides);
        const roleFixedRequirement = explicitOverride == null
            ? resolveRoleFixedRequirement(options.roleRequirements, effectiveParticipant.roleIds)
            : null;
        const requirement = calculateParticipantRequirement(
            requirementPlan,
            effectiveParticipant,
            options.roleRequirements,
            options.overrides,
            chosen.stayRequirements,
        );
        const group: ShiftParticipantGroup = explicitOverride != null
            ? "explicit"
            : roleFixedRequirement != null ? "role-fixed" : "baseline";
        const fixedContribution = group === "baseline" ? 0 : requirement.requiredShifts;

        return {
            participantId: participantKey === "participant:unknown" ? `participant:${index}` : participantKey,
            participantKey,
            requiredShifts: requirement.requiredShifts,
            group,
            attendanceFactor: attendanceFactorFor(participant),
            feasibleSlotCount: feasibleSlotCount(participant),
            fixedContribution,
            baselineContribution: group === "baseline" ? requirement.requiredShifts : 0,
        };
    });

    // Aggregate the chosen projection and explain why exact capacity may be
    // unreachable without changing fixed requirements or integer rounding.
    const fixedRequiredShifts = participantResults.reduce(
        (total, participant) => total + participant.fixedContribution,
        0,
    );
    const stayBasedParticipantCount = participantResults.filter(
        (participant) => participant.group === "baseline" && participant.attendanceFactor > 0,
    ).length;
    const sumRequiredShifts = chosen.capacitySummary.requiredSlots;
    const exact = chosen.capacitySummary.difference === 0;
    let reason: BaselineRequirementDiagnostics["reason"];
    if (!baselineInfluencesRequirements) reason = "no-stay-based-participants";
    else if (chosen.baseline === 0 && fixedRequiredShifts >= slotDemand && slotDemand > 0) reason = "fixed-requirements-fill-capacity";
    else if (!exact) reason = "integer-rounding-gap";

    return {
        participants: participantResults,
        totalRequiredShifts: slotDemand,
        totalFixedShifts: fixedRequiredShifts,
        remainingShifts: Math.max(slotDemand - fixedRequiredShifts, 0),
        baseline: chosen.baseline,
        sumRequiredShifts,
        feasible: exact,
        overshoot: Math.max(sumRequiredShifts - slotDemand, 0),
        deficit: Math.max(slotDemand - sumRequiredShifts, 0),
        hypotheticalRoleCoverage: chosen.capacitySummary.hypotheticalRoleCoverage,
        stayRequirements: chosen.stayRequirements,
        projectedRequiredShifts: sumRequiredShifts,
        projectedDifference: chosen.capacitySummary.difference,
        diagnostics: {
            exact,
            baselineInfluencesRequirements,
            fixedRequiredShifts,
            stayBasedParticipantCount,
            reason,
        },
    };
}
