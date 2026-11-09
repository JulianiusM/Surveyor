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
import type {ParticipantAttendance} from '../../src/types/ActivityRequirementTypes';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import type {User} from '../../src/backend/modules/database/entities/user/User';

let sequence = 0;

/** Scalar input for pure algorithms; this fixture supplies no ORM behavior. */
export function createUserFixture(overrides: Partial<User> = {}): User {
    const suffix = ++sequence;
    return {username: `unit-user-${suffix}`, name: `Unit User ${suffix}`,
        email: `unit-${suffix}@example.com`, isActive: true, ...overrides} as User;
}

/** A plain relation projection, never a hydrated or persistent Profile. */
export function createProfileFixture(user: User, overrides: Partial<Profile> = {}): Profile {
    return {id: randomUUID(), name: user.name, type: 'user', user, ...overrides} as Profile;
}

/** Preserve the existing slot data while avoiding decorator-graph preparation. */
export function createActivitySlotFixture(overrides: Partial<ActivitySlot> = {}): ActivitySlot {
    return {title: 'Breakfast setup', description: 'Prepare the dining hall', day: '2026-08-06',
        pos: 1, startTime: '08:00', endTime: '09:00', maxAssignees: 2, ...overrides} as ActivitySlot;
}

/** Pure requirement algorithms consume these stored scalar fields, without ORM methods. */
export function createRequirementPlan(overrides: Partial<ActivityPlan> = {}): ActivityPlan {
    return {assignmentMode: 'REQUIRED', generalRequiredShifts: 5, roundingMode: 'CEIL',
        startDate: '2027-06-01', endDate: '2027-06-10', ...overrides} as ActivityPlan;
}

export function createParticipantAttendance(overrides: Partial<ParticipantAttendance> = {}): ParticipantAttendance {
    return {profileId: '00000000-0000-4000-8000-000000000001', arrivalDate: '2027-06-01',
        departureDate: '2027-06-03', ...overrides};
}

export function createStayRequirement(stayDays: number, requiredShifts: number): ActivityPlanStayRequirement {
    return {stayDays, requiredShifts} as ActivityPlanStayRequirement;
}

export function createStayRequirementSchedule(planDays: number, fullStayRequirement: number): ActivityPlanStayRequirement[] {
    return Array.from({length: planDays}, (_, index) => createStayRequirement(index + 1,
        Math.ceil(fullStayRequirement * ((index + 1) / planDays))));
}

export function createRoleRequirement(roleId: number, requiredShifts: number): ActivityPlanRequirement {

    // Hydrated legacy role IDs are strings at this algorithm boundary. Supply
    // only consumed fields; this fixture does not claim an ORM entity lifetime.
    return {roleId: String(roleId), requiredShifts} as unknown as ActivityPlanRequirement;
}

export function createParticipantRequirementOverride(profileId: string, requiredShifts: number,
    roleId: number | null = null): ActivityPlanRequirementOverride {
    return {profileId, profile: {id: profileId}, roleId, requiredShifts} as ActivityPlanRequirementOverride;
}

export function createRequirementCapacitySlots() {
    return [{id: 'slot-with-two-roles', maxAssignees: 3}, {id: 'slot-with-one-role', maxAssignees: 3},
        {id: 'slot-without-roles', maxAssignees: 2}];
}
