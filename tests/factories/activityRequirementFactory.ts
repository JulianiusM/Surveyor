/**
 * Supplies unsaved Activity requirement scenes and an explicit proportional stay schedule.
 * Integration callers use the schedule when persisting their own real plan fixtures; these factories
 * perform no validation, allocation, permission check or database write. Literal defaults and overrides
 * remain fixture choices rather than expected results computed by the production requirement analyzer.
 */
import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import {generateUniqueId} from '../../src/backend/modules/lib/identity/generation';
import {ActivityPlanRequirement} from '../../src/backend/modules/database/entities/activity/ActivityPlanRequirement';
import {
    ActivityPlanRequirementOverride,
} from '../../src/backend/modules/database/entities/activity/ActivityPlanRequirementOverride';
import {
    ActivityPlanStayRequirement,
} from '../../src/backend/modules/database/entities/activity/ActivityPlanStayRequirement';
import type {ParticipantAttendance} from '../../src/types/shared/ActivityRequirementTypes';

/** Construct an unsaved required-assignment plan with caller overrides applied after the fixed period and rounding defaults. */
export function createRequirementPlan(overrides: Partial<ActivityPlan> = {}): ActivityPlan {
    return Object.assign(new ActivityPlan(), {
        id: generateUniqueId(),
        assignmentMode: 'REQUIRED',
        generalRequiredShifts: 5,
        roundingMode: 'CEIL',
        startDate: '2027-06-01',
        endDate: '2027-06-10',
        ...overrides,
    });
}

/** Return plain three-day attendance, preserving any supplied Profile or date override without clamping it to a plan. */
export function createParticipantAttendance(overrides: Partial<ParticipantAttendance> = {}): ParticipantAttendance {
    return {
        profileId: '00000000-0000-4000-8000-000000000001',
        arrivalDate: '2027-06-01',
        departureDate: '2027-06-03',
        ...overrides,
    };
}

/** Construct one unsaved stay-length/shift row; the caller separately supplies its plan relationship and persistence. */
export function createStayRequirement(
    stayDays: number,
    requiredShifts: number,
): ActivityPlanStayRequirement {
    return Object.assign(new ActivityPlanStayRequirement(), {stayDays, requiredShifts});
}

/** Build one row per requested stay length with ceiling-proportional shifts; this is fixture input, not an analysis oracle. */
export function createStayRequirementSchedule(
    planDays: number,
    fullStayRequirement: number,
): ActivityPlanStayRequirement[] {
    return Array.from({length: planDays}, (_, index) => createStayRequirement(
        index + 1,
        Math.ceil(fullStayRequirement * ((index + 1) / planDays)),
    ));
}

/** Construct an unsaved role requirement with the helper's existing string role-ID spelling and supplied shift count. */
export function createRoleRequirement(
    roleId: number,
    requiredShifts: number,
): ActivityPlanRequirement {
    return Object.assign(new ActivityPlanRequirement(), {roleId: String(roleId), requiredShifts});
}

/** Create an unsaved Profile-linked override, retaining the supplied nullable role and required-shift values unchanged. */
export function createParticipantRequirementOverride(
    profileId: string,
    requiredShifts: number,
    roleId: number | null = null,
): ActivityPlanRequirementOverride {
    return Object.assign(new ActivityPlanRequirementOverride(), {
        profileId,
        profile: {id: profileId},
        roleId,
        requiredShifts,
    });
}

/** Return three fresh plain slot/capacity inputs; role relationships and expected analysis belong to the consuming scene. */
export function createRequirementCapacitySlots() {
    return [
        {id: 'slot-with-two-roles', maxAssignees: 3},
        {id: 'slot-with-one-role', maxAssignees: 3},
        {id: 'slot-without-roles', maxAssignees: 2},
    ];
}
