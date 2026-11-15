/**
 * Builds scalar-only identity and Activity input fixtures for pure utility, requirement and allocation tests.
 * Type-only entity references describe the consumed fields; returned casts do not create hydrated entities or claim
 * database validation.
 * The helpers distinguish independent user/Profile projections, saved slot metadata, attendance and participant/role
 * overrides.
 * Use the integration entity factory when real ORM relationships, generated identifiers or transactional behavior are
 * part of the assertion.
 */

import {randomUUID} from 'node:crypto';
import type {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import type {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import type {
    ActivityPlanRequirement,
} from '../../src/backend/modules/database/entities/activity/ActivityPlanRequirement';
import type {
    ActivityPlanRequirementOverride,
} from '../../src/backend/modules/database/entities/activity/ActivityPlanRequirementOverride';
import type {
    ActivityPlanStayRequirement,
} from '../../src/backend/modules/database/entities/activity/ActivityPlanStayRequirement';
import type {ParticipantAttendance} from '../../src/types/shared/ActivityRequirementTypes';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import type {User} from '../../src/backend/modules/database/entities/user/User';

let sequence = 0;

/**
 * Build a plain account projection for pure algorithms, with a unique process-local label and caller overrides applied
 * last.
 * The sequence avoids accidental name/email collisions within one test process; it does not allocate a database
 * account or hash credentials.
 * The User assertion describes consumed fields only and supplies no ORM behavior.
 */
export function createUserFixture(overrides: Partial<User> = {}): User {
    const suffix = ++sequence;
    return {username: `unit-user-${suffix}`, name: `Unit User ${suffix}`,
        email: `unit-${suffix}@example.com`, isActive: true, ...overrides} as User;
}

/**
 * Build a plain Profile relation projection for the supplied account and optional field overrides.
 * A fresh UUID and the account's name are defaults; explicit overrides may replace them for identity/admission
 * scenarios.
 * The result is not hydrated or saved, and linking this object does not establish actual ownership or permission.
 */
export function createProfileFixture(user: User, overrides: Partial<Profile> = {}): Profile {
    return {id: randomUUID(), name: user.name, type: 'user', user, ...overrides} as Profile;
}

/**
 * Build scalar slot metadata for pure schedule and allocation tests, with explicit overrides applied last.
 * Default day, times and capacity provide a complete calculation input; the ActivitySlot assertion creates no entity
 * instance or database row.
 * Use the integration factory when constraints, relation loading or generated identifiers are part of the test.
 */
export function createActivitySlotFixture(overrides: Partial<ActivitySlot> = {}): ActivitySlot {
    return {title: 'Breakfast setup', description: 'Prepare the dining hall', day: '2026-08-06',
        pos: 1, startTime: '08:00', endTime: '09:00', maxAssignees: 2, ...overrides} as ActivitySlot;
}

/**
 * Build the saved scalar plan settings consumed by pure requirement calculations.
 * Overrides may replace the date window, assignment mode, rounding rule or baseline requirement without running
 * validation.
 * The returned ActivityPlan assertion supplies no decorators, persistence or defaulting behavior beyond the explicitly
 * written fixture fields.
 */
export function createRequirementPlan(overrides: Partial<ActivityPlan> = {}): ActivityPlan {
    return {assignmentMode: 'REQUIRED', generalRequiredShifts: 5, roundingMode: 'CEIL',
        startDate: '2027-06-01', endDate: '2027-06-10', ...overrides} as ActivityPlan;
}

/**
 * Build a fresh participant attendance projection for requirement calculations.
 * The default Profile identity and partial-stay dates can be replaced through overrides, including null dates for
 * full-window attendance.
 * This data does not register the participant or prove any Event relationship.
 */
export function createParticipantAttendance(overrides: Partial<ParticipantAttendance> = {}): ParticipantAttendance {
    return {profileId: '00000000-0000-4000-8000-000000000001', arrivalDate: '2027-06-01',
        departureDate: '2027-06-03', ...overrides};
}

/**
 * Build one scalar stay-length/required-shifts row from the supplied numeric values.
 * Both values are retained verbatim so cases can exercise calculation boundaries; no validation, table lookup or
 * persistence occurs.
 * The entity assertion exists only to match the consuming algorithm's historical input annotation.
 */
export function createStayRequirement(stayDays: number, requiredShifts: number): ActivityPlanStayRequirement {
    return {stayDays, requiredShifts} as ActivityPlanStayRequirement;
}

/** Build plain stay rows with ceiling-proportional shifts for each requested day; callers supply valid fixture bounds and independent expected analysis. */
export function createStayRequirementSchedule(planDays: number, fullStayRequirement: number): ActivityPlanStayRequirement[] {
    return Array.from({length: planDays}, (_, index) => createStayRequirement(index + 1,
        Math.ceil(fullStayRequirement * ((index + 1) / planDays))));
}

/**
 * Build a scalar role requirement using the historical hydrated string spelling of the supplied numeric role ID.
 * The requiredShifts value is retained without recalculation; only the fields consumed by the pure algorithm are
 * supplied.
 * This does not hydrate a role relation or establish plan containment.
 */
export function createRoleRequirement(roleId: number, requiredShifts: number): ActivityPlanRequirement {

    // Hydrated legacy role IDs are strings at this algorithm boundary. Supply
    // only consumed fields; this fixture does not claim an ORM entity lifetime.
    return {roleId: String(roleId), requiredShifts} as unknown as ActivityPlanRequirement;
}

/**
 * Build a scalar personal requirement override for the supplied Profile ID and shift count.
 * The optional role ID defaults to null; both the scalar Profile key and minimal relation key are populated for the
 * algorithm's supported input forms.
 * No Profile lookup, plan ownership check or database write occurs.
 */
export function createParticipantRequirementOverride(profileId: string, requiredShifts: number,
    roleId: number | null = null): ActivityPlanRequirementOverride {
    return {profileId, profile: {id: profileId}, roleId, requiredShifts} as ActivityPlanRequirementOverride;
}

/**
 * Return a fresh capacity scene with two-role, one-role and role-free slot identities.
 * The fixed scalar capacities provide an independent fixture for requirement/coverage tests, not an assignment
 * algorithm.
 * No slot relations or persisted assignments are implied by these records.
 */
export function createRequirementCapacitySlots() {
    return [{id: 'slot-with-two-roles', maxAssignees: 3}, {id: 'slot-with-one-role', maxAssignees: 3},
        {id: 'slot-without-roles', maxAssignees: 2}];
}
