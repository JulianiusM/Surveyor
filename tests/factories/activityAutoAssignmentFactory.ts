/**
 * Builds pure Activity allocation scenes with explicit slots, participants and saved requirement inputs.
 * Defaults provide a small two-day plan and independent candidate identities; caller overrides isolate constraints
 * without running the recommendation engine.
 * The factory reuses scalar role/stay fixtures and never creates ORM instances, registrations or saved
 * recommendations.
 * Expected allocation/coverage results must be stated by cases rather than calculated here from the implementation
 * under test.
 */

import type {FairAssignmentContext, FairAssignmentSlot} from '../../src/types/server/ActivityTypes';

import type {ParticipantAttendance} from '../../src/types/shared/ActivityRequirementTypes';
import {
    createRoleRequirement,
    createStayRequirement,
} from './unitEntityFactory';

/**
 * Build scalar allocation-slot input for the supplied identity and civil day.
 * Default time bounds, capacity and assigned count can be replaced through explicit overrides without admitting or
 * saving an actual slot.
 * No feasibility or expected assignment is computed by this fixture.
 */
export function createAutoAssignmentSlot(
    id: string,
    day: string,
    overrides: Partial<FairAssignmentSlot> = {},
): FairAssignmentSlot {
    return {
        id,
        day,
        startTime: '09:00:00',
        endTime: '10:00:00',
        maxAssignees: 1,
        assignedCount: 0,
        ...overrides,
    };
}

/**
 * Build a stable participant projection using the supplied textual suffix in the fixture Profile key.
 * The suffix is padded to at least twelve characters, not validated as a UUID; overrides can replace identity,
 * attendance or role inputs.
 * This creates no Profile, Event registration or authority evidence.
 */
export function createAutoAssignmentParticipant(
    suffix: string,
    overrides: Partial<ParticipantAttendance> = {},
): ParticipantAttendance {
    return {
        profileId: `00000000-0000-4000-8000-${suffix.padStart(12, '0')}`,
        ...overrides,
    };
}

/**
 * Build a small pure allocation scene containing plan settings, two dated slots, two candidate participants and saved
 * requirement inputs.
 * Explicit overrides replace whole selected collections/settings; the production allocator is never invoked to
 * manufacture expected output.
 * The returned context has no persisted lifetime and makes no promise that all participant requirements fit the
 * offered capacity.
 */
export function createAutoAssignmentContext(
    overrides: Partial<FairAssignmentContext> = {},
): FairAssignmentContext {
    return {
        plan: {
            assignmentMode: 'REQUIRED',
            generalRequiredShifts: 2,
            roundingMode: 'CEIL',
            startDate: '2027-06-01',
            endDate: '2027-06-02',
            allowOverfillAfterFull: false,
            allowArrivalDayEvening: true,
            allowDepartureDayMorning: true,
        },
        slots: [
            createAutoAssignmentSlot('slot-a', '2027-06-01'),
            createAutoAssignmentSlot('slot-b', '2027-06-02'),
        ],
        participants: [
            createAutoAssignmentParticipant('1'),
            createAutoAssignmentParticipant('2'),
        ],
        roleRequirements: [createRoleRequirement(7, 1)],
        overrides: [],
        stayRequirements: [createStayRequirement(1, 1), createStayRequirement(2, 1)],
        existingAssignments: {},
        existingRecommendations: [],
        ...overrides,
    };
}
