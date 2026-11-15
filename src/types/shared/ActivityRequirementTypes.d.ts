/**
 * Owns Activity's plain attendance, exact saved-demand, weighted-capacity and tentative baseline contracts for the common requirements engine.
 * Server calculations and browser unsaved Rules analysis reuse these same numeric inputs, participant summaries and hypothetical role diagnostics.
 * API-owned mode/rounding/row vocabularies are adapted where calculation identities are numeric; slot refinements and matching options compose the existing shared inputs.
 * Graph/heap/candidate values describe one pure calculation lifetime. ORM records, coherent source loading, actor admission, public disclosure and explicit persistence stay with their existing callers.
 */

import type {
    ActivityRequirementRoleContract,
    ActivityRequirementStayContract,
    ActivityRoundingModeContract,
    ActivityAssignmentModeContract,
} from './ApiSchemas';

/**
 * Name the authored Activity rounding vocabulary used by shared requirement calculations.
 * Saved duration tables and tentative baseline generation use the same API-derived identity; calculations default to CEIL where their callers omit it.
 * This alias owns no second enum or rounding implementation.
 */
export type RoundingMode = ActivityRoundingModeContract;

/**
 * Supply the plain participant identity, optional attendance bounds and numeric role membership used by the common requirements engine.
 * Missing arrival/departure bounds let the calculator use that side of the plan window; profileId supplies its stable Profile key when present.
 * name is diagnostic input only. Server adapters and browser draft analysis build this value without making an ORM relation or an admitted public roster authoritative here.
 */
export interface ParticipantAttendance {
    profileId?: string | null;
    arrivalDate?: string | null;
    departureDate?: string | null;
    roleIds?: number[];
    name?: string | null;
}

/**
 * Describe one exact personal requirement override before or after adapter normalization.
 * The optional saved row ID breaks selection ties; nullable roleId distinguishes a general override from one attached to a participant role.
 * Analysis can inspect a supplied plain profileId or hydrated profile identity/name, while normalizeOverrideInput deliberately requires the plain identity and returns supported scalar fields only.
 * requiredShifts is the authoritative saved count; feature owners separately validate subject/role containment and duplicates.
 */
export interface RequirementOverrideInput {
    id?: number;
    roleId?: number | null;
    profileId?: string | null;
    profile?: { id?: string | null; name?: string | null } | null;
    requiredShifts: number;
}

/**
 * Accept saved or draft override projections whose optional role identity may still be textual.
 * Retain every personal/count field of RequirementOverrideInput while broadening only roleId to the numeric-or-string adapter boundary.
 * The common selector compares role identities numerically; this type does not normalize a row, resolve Profile ownership or weaken strict Save validation.
 */
export interface RequirementOverrideLike extends Omit<RequirementOverrideInput, "roleId"> {
    roleId?: number | string | null;
}

/**
 * Adapt the authored role-requirement row to the requirements engine's numeric role identity.
 * The generated contract continues to own its required-shift field and wire shape; only roleId changes representation for pure calculation.
 * The dedicated normalizer still checks positive integer role identity and exact nonnegative count before persistence.
 */
export type RoleRequirementInput = Omit<ActivityRequirementRoleContract, 'roleId'> & {roleId: number};

/**
 * Accept a configured role-requirement projection before its numeric identity conversion is complete.
 * Reuse the canonical numeric calculation row and broaden only roleId to number or string for saved/draft adapters.
 * Requirement resolution chooses the least matching configured count rather than adding all matching roles.
 */
export interface RoleRequirementLike extends Omit<RoleRequirementInput, "roleId"> {
    roleId: number | string;
}

/**
 * Name the authored duration-to-required-shifts row shared by saved Rules and tentative baseline tables.
 * stayDays identifies one inclusive attendance duration; requiredShifts is consumed verbatim when that duration wins saved requirement resolution.
 * Table creation owns proportional rounding, while separate validation owns integer/count validity and complete duration coverage.
 */
export type StayRequirementInput = ActivityRequirementStayContract;

/**
 * Retain one participant's exact resolved requirement together with the evidence needed to explain its source.
 * Outside attendance or FREE mode yields none; REQUIRED mode selects a personal override, a matching role or the exact saved duration row, and unconfigured means that last row is absent.
 * The breakdown keeps clipped attendance, plan length, saved candidates and proportional/rounding context. The proportional figure is explanatory and does not replace or reround the winning saved count.
 */
export interface ParticipantRequirementResult {
    participantKey: string;
    requiredShifts: number;
    source: "none" | "general" | "role" | "override" | "unconfigured";
    breakdown: {
        attendanceDays: number;
        planDays: number;
        proportionalRequirement: number;
        stayDurationRequirement?: number;
        appliedRounding: RoundingMode;
        roleRequirement?: number;
        overrideRequirement?: number;
    };
}

/**
 * Supply an identifier and demand quantity to the generic weighted shift-requirement calculation.
 * This compact input deliberately has no day, role, assignee or permission fields; callers supply feasible identifiers separately on participants or through a resolver.
 * Calculating totals from these rows neither creates assignments nor proves an individual can cover a particular slot.
 */
export interface ShiftSlot {
    slotId: string | number;
    capacity: number;
}

/**
 * Extend common attendance with the generic allocator's caller-owned row identity and feasibility/weight inputs.
 * An explicit fixed count takes precedence over a role-fixed count; remaining participants receive the baseline share.
 * Supplied attendanceFactor is clamped to the unit interval, otherwise relative feasible-slot count supplies weight. The calculation reports demand without assigning real slots or validating those identifiers against storage.
 */
export interface ShiftParticipant extends ParticipantAttendance {
    participantId: string | number;
    feasibleSlotIds?: Array<string | number>;
    explicitFixedShifts?: number | null;
    roleFixedRequirement?: number | null;
    attendanceFactor?: number;
}

/**
 * Identify which precedence branch contributed one generic participant's required shifts.
 * A nonnull explicit count wins over role-fixed; baseline receives the remaining attendance-weighted demand.
 * These groups explain arithmetic contributions and are unrelated to permissions, saved participant roles or matching outcomes.
 */
export type ShiftParticipantGroup = "explicit" | "role-fixed" | "baseline";

/**
 * Explain the fixed and baseline contributions calculated for one generic participant row.
 * Retain caller participantId, stable requirement key, selected precedence group, attendance weight and deduplicated feasible-slot count beside the final requiredShifts.
 * The two contribution fields expose which arithmetic branch supplied that count; none is a persisted assignment or a guarantee that matching can realize it.
 */
export interface ShiftRequirementParticipantResult {
    participantId: string | number;
    participantKey: string;
    requiredShifts: number;
    group: ShiftParticipantGroup;
    attendanceFactor: number;
    feasibleSlotCount: number;
    fixedContribution: number;
    baselineContribution: number;
}

/**
 * Report participant contributions and aggregate demand diagnostics from a shared requirements calculation.
 * totalRequiredShifts is slot demand; fixed/remaining/baseline and the summed result explain surplus or deficit after rounding.
 * The generic allocator allows covered overshoot in its feasible flag, while the baseline-table producer uses exact balance. Optional hypothetical coverage is explanatory role matching, so consumers must retain the producing operation's feasibility meaning.
 */
export interface ShiftRequirementComputationResult {
    participants: ShiftRequirementParticipantResult[];
    totalRequiredShifts: number;
    totalFixedShifts: number;
    remainingShifts: number;
    baseline: number;
    sumRequiredShifts: number;
    feasible: boolean;
    overshoot: number;
    deficit: number;
    hypotheticalRoleCoverage?: HypotheticalRoleCoverageResult;
}

/**
 * Present one supplied participant's resolved workload beside caller-supplied saved assignment counts.
 * Keep input order, diagnostic name/roles, source and attendance length; remainingShifts clamps excess work at zero instead of changing saved commitments.
 * Optional attendance reuses the common arrival/departure fields and stays absent unless at least one endpoint has a nonempty value. This analysis row performs no roster disclosure or authority decision.
 */
export interface ParticipantRequirementSummary {
    participantKey: string;
    name?: string | null;
    roleIds?: number[];
    requiredShifts: number;
    assignedShifts: number;
    remainingShifts: number;
    source: ParticipantRequirementResult["source"];
    attendanceDays: number;
    attendance?: Pick<ParticipantAttendance, 'arrivalDate' | 'departureDate'>;
}

/**
 * Compare total slot capacity with requirement demand after the hypothetical role analysis.
 * difference is availableSlots minus requiredSlots; configurationComplete separately reports whether REQUIRED mode has complete valid saved duration/role/override inputs.
 * Role-capacity conflicts and possible requirement changes remain in optional hypotheticalRoleCoverage. Matching or exact aggregate balance does not establish a feasible real assignment.
 */
export interface RequirementCapacitySummary {
    availableSlots: number;
    requiredSlots: number;
    difference: number;
    configurationComplete: boolean;
    hypotheticalRoleCoverage?: HypotheticalRoleCoverageResult;
}

/**
 * Explain the selected integer baseline's effect on saved-style requirement demand.
 * exact reports capacity equality; baselineInfluencesRequirements distinguishes a useful stay-based search from fixed demand which does not respond to it.
 * Fixed contribution and effective stay-based participant counts accompany the optional reason, which can remain meaningful even when totals happen to match. These diagnostics never rewrite personal or role-fixed counts.
 */
export interface BaselineRequirementDiagnostics {
    exact: boolean;
    baselineInfluencesRequirements: boolean;
    fixedRequiredShifts: number;
    stayBasedParticipantCount: number;
    reason?: "fixed-requirements-fill-capacity" | "no-stay-based-participants" | "integer-rounding-gap";
}

/**
 * Return the chosen tentative stay-duration table together with its participant and capacity explanation.
 * Reuse the common contribution/demand result and add projected total/difference plus baseline-specific diagnostics; this producer sets feasible only for exact balance.
 * Browser Calculate and server analysis may display or collect the proposed rows, but the result itself persists no Rules configuration or assignments.
 */
export interface BaselineRequirementComputationResult extends ShiftRequirementComputationResult {
    stayRequirements: StayRequirementInput[];
    projectedRequiredShifts: number;
    projectedDifference: number;
    diagnostics: BaselineRequirementDiagnostics;
}

/**
 * Supply the plain slot identity, optional civil day, timebox, total capacity and named-role quantities used by common analysis.
 * Capacity totals can use a row without day; hypothetical role positions require one, while the baseline search uses the stricter BaselineSlotInput.
 * This value is a calculation projection rather than a saved ActivitySlot, an assignee roster or a grant to use its capacity.
 */
export interface RequirementCapacitySlot {
    id: string | number;
    day?: string;
    startTime?: string | null;
    endTime?: string | null;
    maxAssignees?: number | null;
    roles?: HypotheticalRoleCapacity[];
}

/**
 * Gather one complete saved configuration or unsaved Rules projection for the shared participant/capacity analysis.
 * The same plan, attendance, role/override/duration rows and slot capacities feed both outputs; optional assignedShiftCounts supplies existing work by stable participant key.
 * Server source owners and browser numeric adapters retain coherence and identity conversion. This input contains no database manager, transport admission or draft persistence operation.
 */
export interface RequirementAnalysisInput {
    plan: RequirementPlanInput;
    participants: ParticipantAttendance[];
    roleRequirements: RoleRequirementLike[];
    overrides: RequirementOverrideLike[];
    stayRequirements: StayRequirementInput[];
    slots: RequirementCapacitySlot[];
    assignedShiftCounts?: Record<string, number>;
}

/**
 * Pair participant workload summaries and independently calculated capacity diagnostics from one analysis input.
 * Consumers receive both views of the same supplied configuration without replacing lexical editor values or changing saved assignments.
 * Neither the result nor its aggregate counts admit undisclosed participants or authorize a Rules Save.
 */
export interface RequirementAnalysisResult {
    participants: ParticipantRequirementSummary[];
    capacitySummary: RequirementCapacitySummary;
}

/**
 * Describe one numeric role quota attached to a calculation slot.
 * maxQty is the configured quantity, and optional assignedQty removes already occupied positions before hypothetical matching expands the remaining units.
 * The matching engine reports role-versus-slot capacity conflicts separately and never creates a role link from this projection.
 */
export interface HypotheticalRoleCapacity {
    roleId: number;
    maxQty: number;
    assignedQty?: number;
}

/**
 * Explain one hypothetical participant-to-role position selected by residual matching.
 * Retain stable participant key, supplied slot identity, numeric role identity and actual requirement counts before and after assuming that role.
 * removedRequirement is their signed difference, not a persisted reduction or a promise that choosing a role always lowers demand.
 */
export interface HypotheticalRoleMatch {
    participantKey: string;
    slotId: string | number;
    roleId: number;
    requirementBefore: number;
    requirementAfter: number;
    removedRequirement: number;
}

/**
 * Report hypothetical named-role matches, open/filled/unfilled position counts and their aggregate signed requirement difference.
 * roleCapacityConflicts independently records slots whose configured role quantities exceed total slot capacity, even when no candidate match exists.
 * The result explains a counterfactual analysis; it neither assigns roles nor repairs those conflicts, and its before-minus-after deltas need not be positive.
 */
export interface HypotheticalRoleCoverageResult {
    matches: HypotheticalRoleMatch[];
    openRoleCount: number;
    filledRoleCount: number;
    unfilledRoleCount: number;
    removedRequiredShifts: number;
    roleCapacityConflicts: Array<{
        slotId: string | number;
        roleCapacity: number;
        slotCapacity: number;
    }>;
}

/**
 * Supply only the plan mode, saved/general rounding context and inclusive civil-date window needed by pure requirement resolution.
 * The mode and rounding vocabulary derive from the API owner, with nullable/omitted general and rounding values retaining their existing calculation fallbacks.
 * Saved REQUIRED resolution uses exact override/role/duration counts; generalRequiredShifts supports proportional explanation/table creation rather than becoming a missing-duration fallback.
 */
export interface RequirementPlanInput {
    assignmentMode: ActivityAssignmentMode;
    generalRequiredShifts?: number | null;
    roundingMode?: RoundingMode | null;
    startDate: string;
    endDate: string;
}

/**
 * Require a civil day on the canonical capacity-slot projection used by tentative baseline search.
 * The search counts slot identities inside each participant's clipped attendance, so a missing day cannot supply its feasibility explanation.
 * All other optional time/capacity/role fields remain owned by RequirementCapacitySlot; requiring day adds no saved entity or assignment policy.
 */
export interface BaselineSlotInput extends RequirementCapacitySlot {
    day: string;
}

/**
 * Select the stored Rules collection requested by an independently bounded read page.
 * Stays, role requirements and personal overrides share pagination mechanics while retaining their own row shapes and feature admission.
 * This discriminator is not a requirement-precedence group or a command to replace a collection.
 */
export type RequirementPageSection = 'stays' | 'roles' | 'overrides';

/**
 * Retain the clipped inclusive civil-date interval used by attendance and baseline analysis.
 * start/end are its bounded day strings and days is their inclusive length; absent overlap is represented by the caller's null result instead of an empty instance.
 * The window carries no timezone instant or authorization state.
 */
export interface RequirementDaysWindow {
    start: string;
    end: string;
    days: number;
}

/**
 * Identify one expanded unit of an open named-role quota inside the hypothetical matching graph.
 * slotId/day/roleId identify its supplied scheduling context, and zero-based ordinal distinguishes repeated positions for that same quota.
 * It is temporary calculation state, not a saved slot-role mapping or actual participant assignment.
 */
export interface RequirementRolePosition {
    slotId: string | number;
    day: string;
    roleId: number;
    ordinal: number;
}

/**
 * Retain one live adjacency edge in the hypothetical role matching residual graph.
 * to identifies the destination node; reverseIndex locates its partner edge, capacity changes during augmentation and cost carries requirement benefit plus deterministic tie ordering.
 * Reverse edges permit undoing earlier choices. These mutable graph values stay inside one calculation and never describe database relationships.
 */
export interface RequirementFlowEdge {
    to: number;
    reverseIndex: number;
    capacity: number;
    cost: number;
}

/**
 * Pair a residual-graph node index with its current shortest-path distance for the calculation's minimum heap.
 * The heap orders candidate distances during successive matching augmentations; stale entries can be compared with the separate distance table.
 * This is invocation-local algorithm state and contains no participant identity or persisted priority.
 */
export interface RequirementHeapEntry {
    node: number;
    distance: number;
}

/**
 * Keep one proposed integer baseline, its generated stay table and the matching capacity summary together.
 * The baseline search caches these coherent evaluations by candidate value so repeated comparisons do not recompute different pieces.
 * The cache lives for that calculation only and saving the chosen table remains an explicit caller operation.
 */
export interface RequirementCandidateEvaluation {
    baseline: number;
    stayRequirements: StayRequirementInput[];
    capacitySummary: RequirementCapacitySummary;
}

/**
 * Select the common analysis inputs required for hypothetical named-role matching and its optional selection-cost hook.
 * Saved assignment counts are deliberately excluded: configured role occupancy is supplied on slots, while matches remain counterfactual.
 * The shared input composition prevents configuration fields drifting between analysis paths; baselineWeight changes edge preference only, not the returned actual before/after requirement evidence.
 */
export type HypotheticalRoleCoverageOptions = Omit<RequirementAnalysisInput, 'assignedShiftCounts'> & {

    /**
     * Return a caller-selected numeric benefit for assigning the supplied plain participant to numeric roleId.
     * The matching engine scales that value into its selection cost instead of using the ordinary before-minus-after count; stable tie ordering remains subordinate.
     * Returned matches still retain actual before/after requirement counts, and this callback saves nothing or supplies attendance/role authority.
     */
    baselineWeight?: (participant: ParticipantAttendance, roleId: number) => number;
};

/**
 * Retain a participant-position candidate and the exact live forward edge added to the residual graph.
 * Participant and position indexes reconnect an exhausted selected edge to its stable input rows, while requirementBefore/After preserve explanatory evidence.
 * This temporary reference lets final matching project results without rerunning policy or creating a real assignment.
 */
export type RoleCoverageAssignmentEdge = {
    participantIndex: number;
    positionIndex: number;
    edge: RequirementFlowEdge;
    requirementBefore: number;
    requirementAfter: number;
};

/**
 * Configure the generic weighted allocator's feasibility input and rounding vocabulary.
 * An optional resolver can replace each participant's supplied feasible identifiers; the selected rounding mode applies to the baseline and its weighted shares.
 * These options introduce no actual slot lookup, attendance enforcement, role assignment or persistence.
 */
export type ShiftRequirementCalculationOptions = {

    /**
     * Return the feasible slot identifiers for the supplied generic participant row.
     * When present, this callback's array replaces that row's supplied identifiers before String-key deduplication; the existing runtime nullish fallback retains participant input.
     * The calculator does not look up or validate those slots, and this hook neither assigns a participant nor changes its fixed requirement precedence.
     */
    resolveFeasibleSlots?: (participant: ShiftParticipant) => Array<string | number>;
    roundingMode?: RoundingMode
};

/**
 * Supply the saved plan window/rounding context and complete participant, role/override and dated capacity inputs for baseline-table search.
 * The operation constructs tentative duration rows itself, so no existing stay table is supplied here; fixed personal/role counts remain authoritative during candidate evaluation.
 * All values are plain shared calculation inputs. The caller separately decides whether the returned proposal may be displayed or saved.
 */
export type BaselineRequirementOptions = {
    plan: Pick<RequirementPlanInput, "startDate" | "endDate" | "roundingMode">;
    slots: BaselineSlotInput[];
    participants: ParticipantAttendance[];
    roleRequirements: RoleRequirementLike[];
    overrides: RequirementOverrideLike[];
};

/**
 * Name the authored Activity FREE/REQUIRED calculation mode without copying its wire vocabulary.
 * Saved requirement resolution uses this mode to select configured demand; tentative baseline search explicitly analyzes REQUIRED mode while building a proposal.
 * Changing a local value does not persist a plan setting or authorize an assignment.
 */
export type ActivityAssignmentMode = ActivityAssignmentModeContract;
