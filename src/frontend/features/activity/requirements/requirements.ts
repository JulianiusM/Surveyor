/**
 * Owns the Activity Rules editor's conversion between admitted wire settings, lexical form drafts and pure analysis inputs.
 * ActivityRequirements uses these helpers to initialize rows, collect a deliberate Save, and preview unsaved demand/capacity
 * through the same common requirements engine as the backend. Server admission, persistence and saved recommendation
 * state remain outside this owner; local previews cannot create assignments or prove that a proposed schedule is feasible.
 */



import type {ActivityRequirementsInputContract} from '../../../../types/shared/ApiSchemas';
import type {ActivityRequirementConfiguration, ActivityRequirementCoverage, ActivityRequirementDraft} from '../../../../types/browser/FrontendActivityTypes';
import type {Translator} from '../../../../types/shared/LocalizationTypes';
import {applyRounding, calculateRequirementAnalysis, countInclusiveDays} from '../../../../common/activity/requirements';
import type {RequirementAnalysisInput} from '../../../../types/shared/ActivityRequirementTypes';

/**
 * Project an optional saved deadline instant into the browser-local minute string used by the Rules datetime control.
 * Missing or unparseable values produce an empty draft. Valid values use local Date getters with two-digit time parts;
 * this is the existing editor representation, not an Event-zone conversion or a change to the stored ISO instant.
 */
function localDeadline(value: string | null): string {
    if (!value) return '';
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return '';

    /**
     * Pad one already parsed local date/time part to at least two decimal characters for the datetime draft.
     * The caller supplies the native Date's month/day/hour/minute values, so this helper only formats their spelling
     * and performs no range validation, truncation or time-zone calculation.
     */
    const pad = (part: number) => String(part).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Initialize editable Rules values and row identities from one admitted ActivityRequirements snapshot.
 * Saved duration rows override proportional suggestions, including explicit zero; only absent rows derive the plan's
 * rounded stay-length suggestion. Copy role/override IDs and names without lookup, keep scalar inputs lexical, and
 * start the explicit removed-override list empty. The result is a new local draft and does not persist calculated rows.
 */
export function createRequirementDraft(config: ActivityRequirementConfiguration): ActivityRequirementDraft {

    // Index admitted saved row values before constructing independent lexical editor rows.
    const days = countInclusiveDays(config.plan.startDate, config.plan.endDate);
    const stays = new Map(config.stayRequirements.map(row => [row.stayDays, row.requiredShifts]));
    const roles = new Map(config.roleRequirements.map(row => [row.roleId, row.requiredShifts]));

    // Saved duration rows take precedence. Only absent rows inherit the configured
    // rounded proportional suggestion; this does not persist a calculation.
    return {
        assignmentMode: config.plan.assignmentMode,
        generalRequiredShifts: config.plan.generalRequiredShifts == null ? '' : String(config.plan.generalRequiredShifts),
        roundingMode: config.plan.roundingMode ?? '', bindingDeadline: localDeadline(config.plan.bindingDeadline),
        allowOverfillAfterFull: config.plan.allowOverfillAfterFull, allowExternalAssignees: config.plan.allowExternalAssignees,
        allowArrivalDayEvening: config.plan.allowArrivalDayEvening, allowDepartureDayMorning: config.plan.allowDepartureDayMorning,
        roles: config.allRoles.map(role => ({roleId: role.id, value: roles.has(role.id) ? String(roles.get(role.id)) : ''})),
        stays: Array.from({length: days}, (_, offset) => {
            const stayDays = offset + 1;
            const saved = stays.get(stayDays);
            const value = saved ?? (config.plan.generalRequiredShifts == null ? null
                : applyRounding(config.plan.generalRequiredShifts * stayDays / days, config.plan.roundingMode ?? 'CEIL'));
            return {stayDays, value: value == null ? '' : String(value)};
        }),
        overrides: config.overrides.map((row, key) => ({key, id: row.id, profileId: row.profileId ?? '', profileName: row.profileName,
            roleId: row.roleId == null ? '' : String(row.roleId), value: String(row.requiredShifts)})),
        removedOverrideIds: [],
    };
}

/**
 * Collect the lexical Rules draft into the generated Save input while preserving the existing collector meanings.
 * Empty general/rounding/deadline values clear their nullable fields; a valid local deadline becomes an ISO instant.
 * An invalid nonempty deadline also becomes null rather than reaching generated validation as invalid text.
 * Empty or negative/NaN role rows are omitted, duration rows retain numeric conversion for validation, and override
 * rows with empty profileId are omitted while retained counts keep the existing Number-or-zero fallback.
 * Include explicit removed IDs only when present; the generated
 * validator and locked server operation still own validity and authorization.
 */
export function requirementInput(draft: ActivityRequirementDraft): ActivityRequirementsInputContract {
    const deadline = draft.bindingDeadline ? new Date(draft.bindingDeadline) : null;

    // Empty role rows are absent, while empty override counts retain zero.
    // Negative/NaN role rows are omitted exactly as in the collector.
    return {
        assignmentMode: draft.assignmentMode, generalRequiredShifts: draft.generalRequiredShifts.trim() ? Number(draft.generalRequiredShifts) : null,
        roundingMode: draft.roundingMode || null, bindingDeadline: deadline && Number.isFinite(deadline.getTime()) ? deadline.toISOString() : null,
        allowOverfillAfterFull: draft.allowOverfillAfterFull, allowExternalAssignees: draft.allowExternalAssignees,
        allowArrivalDayEvening: draft.allowArrivalDayEvening, allowDepartureDayMorning: draft.allowDepartureDayMorning,
        roleRequirements: draft.roles.filter(row => row.value.trim() !== '' && Number(row.value) >= 0)
            .map(row => ({roleId: row.roleId, requiredShifts: Number(row.value)})),
        stayRequirements: draft.stays.filter(row => row.value.trim() !== '')
            .map(row => ({stayDays: row.stayDays, requiredShifts: Number(row.value)})),
        overrides: draft.overrides.filter(row => !!row.profileId).map(row => ({...(row.id == null ? {} : {id: row.id}),
            profileId: row.profileId, roleId: row.roleId || null, requiredShifts: Number(row.value) || 0})),
        ...(draft.removedOverrideIds.length ? {removedOverrideIds: [...draft.removedOverrideIds]} : {}),
    };
}

/**
 * Adapt the admitted configuration and current lexical draft to the pure numeric requirements-engine contract.
 * Reuse requirementInput so Analyze and Calculate see the same scalar/row collection rules, then convert wire role
 * and override IDs to the engine's numeric representation. Carry the same canonical participants, slot capacities
 * and saved assignment counts; this constructs an input value without changing the cached wire snapshot or draft.
 */
export function requirementAnalysisInput(config: ActivityRequirementConfiguration, draft: ActivityRequirementDraft) {
    const input = requirementInput(draft);

    // Wire data and drafts keep canonical string identities. Convert only at
    // this shared domain-engine boundary: Analyze and Calculate must see the
    // same numeric role membership and override ordering as the engine.
    return {plan: {...config.plan, ...input},
        participants: config.calculationContext.participants.map(person => ({...person, roleIds: person.roleIds.map(Number)})),
        roleRequirements: input.roleRequirements.map(row => ({...row, roleId: Number(row.roleId)})),
        overrides: input.overrides.map(row => ({...row, id: row.id == null ? undefined : Number(row.id),
            roleId: row.roleId == null ? null : Number(row.roleId)})),
        stayRequirements: input.stayRequirements,
        slots: config.calculationContext.slots.map(slot => ({...slot,
            roles: slot.roles.map(role => ({...role, roleId: Number(role.roleId)}))})),
        assignedShiftCounts: config.calculationContext.assignedShiftCounts} satisfies RequirementAnalysisInput;
}

/**
 * Run the common requirements engine over the current admitted configuration plus unsaved draft.
 * Adapt its participant results back to the existing presentation shape, marking missing or empty names as generated fallbacks,
 * string role IDs and role labels from the admitted saved participant map. Return fresh analysis/coverage data
 * without fetching identities, updating assignments or replacing the editor's lexical values.
 */
export function analyzeRequirementDraft(config: ActivityRequirementConfiguration, draft: ActivityRequirementDraft) {
    const analysis = calculateRequirementAnalysis(requirementAnalysisInput(config, draft));
    const saved = new Map(config.participants.map(person => [person.participantKey, person]));

    // Keep absent raw names distinguishable from user text. The shared participant
    // renderer localizes its generic fallback without deriving a name from an ID.
    return {...analysis, participants: analysis.participants.map(person => ({...person, name: person.name ?? '', nameIsFallback: !person.name,
            count: person.assignedShifts, roleIds: (person.roleIds ?? []).map(String), roles: saved.get(person.participantKey)?.roles ?? [],
            attendance: person.attendance ? {arrivalDate: person.attendance.arrivalDate ?? null, departureDate: person.attendance.departureDate ?? null} : null,
            assignmentMode: draft.assignmentMode}))};
}

/**
 * Choose localized coverage status from one computed capacity summary and the current Rules mode/overfill draft.
 * Distinguish inactive rules, incomplete duration configuration, exact demand, permitted excess and hard-cap conflicts;
 * include absolute difference/count wording where required. A reported role-capacity conflict overrides the selected
 * status. The returned label/variant/icon describe demand only and neither assign roles nor establish feasibility.
 */
export function requirementCoverage(config: ReturnType<typeof analyzeRequirementDraft>['capacitySummary'], draft: ActivityRequirementDraft,
    t: Translator): ActivityRequirementCoverage {

    // Compare aggregate demand with available capacity without changing either saved figure.
    let status: ActivityRequirementCoverage;
    const difference = config.requiredSlots - config.availableSlots;
    const amount = Math.abs(difference);

    // Incomplete duration configuration and role quota conflicts override totals,
    // because an apparently exact count cannot make either configuration valid.
    if (draft.assignmentMode !== 'REQUIRED') status = {state: 'inactive', variant: 'secondary', icon: 'bi-sliders',
        title: t('activity.requirements.freeCoverage'), detail: t('activity.requirements.freeCoverageDetail')};
    else if (!config.configurationComplete) status = {state: 'conflict', variant: 'danger', icon: 'bi-exclamation-octagon-fill',
        title: t('activity.requirements.invalidCoverage'), detail: t('activity.requirements.invalidCoverageDetail')};
    else if (difference === 0) status = {state: 'exact', variant: 'success', icon: 'bi-check-circle-fill',
        title: t('activity.requirements.exactCoverage'), detail: t('activity.requirements.exactCoverageDetail')};
    else if (draft.allowOverfillAfterFull && difference > 0) status = {state: 'acceptable', variant: 'warning', icon: 'bi-arrow-up-circle-fill',
        title: t('activity.requirements.aboveCapacity', {amount}), detail: t(amount === 1 ? 'activity.requirements.overfillDetailOne' : 'activity.requirements.overfillDetailMany')};
    else if (draft.allowOverfillAfterFull) status = {state: 'conflict', variant: 'danger', icon: 'bi-exclamation-octagon-fill',
        title: t('activity.requirements.shortCapacity', {amount}), detail: t('activity.requirements.shortCapacityDetail', {count: amount})};
    else if (difference > 0) status = {state: 'conflict', variant: 'danger', icon: 'bi-exclamation-octagon-fill',
        title: t('activity.requirements.exceededCapacity', {amount}), detail: t('activity.requirements.exceededCapacityDetail', {count: amount})};
    else status = {state: 'acceptable', variant: 'warning', icon: 'bi-arrow-down-circle-fill',
        title: t('activity.requirements.belowCapacity', {amount}), detail: t('activity.requirements.belowCapacityDetail', {count: amount})};

    // An impossible named-role capacity remains a conflict even when the aggregate demand count looks acceptable.
    if (config.hypotheticalRoleCoverage?.roleCapacityConflicts.length) return {state: 'conflict', variant: 'danger', icon: 'bi-exclamation-octagon-fill',
        title: t('activity.requirements.roleCapacity'), detail: t('activity.requirements.roleCapacityDetail')};

    // Publish the selected display contract; the editor and server retain their separate mutation boundaries.
    return status;
}
