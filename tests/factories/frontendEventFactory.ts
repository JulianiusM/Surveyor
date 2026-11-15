/**
 * Supplies complete generated Event/session wire fixtures for real mounted Event consumers.
 * The session carries one explicit test actor, deployment compatibility and shell context; Event overrides can isolate
 * independently admitted content/action fields.
 * The default view keeps registration, registration count and capabilities explicit so omitted projections can be
 * tested deliberately.
 * These values are controlled HTTP fixtures, not real authentication, persisted registration or server authorization
 * evidence.
 */


import type {SessionViewContract} from '../../src/types/shared/ApiSchemas';
import type {TestSessionProof} from '../../src/types/tests/TestIdentityTypes';
import type {TestEventActionView} from '../../src/types/tests/TestFrontendTypes';

import {apiCompatibility} from '../../.generated/api/v1/policy.mjs';

export const frontendEventId = '11111111-1111-4111-8111-111111111111';

/**
 * Create a complete controlled account SessionView with fixed actor, context/CSRF and shell metadata.
 * Use the actual generated compatibility value so mounted consumers exercise their ordinary decoding/admission shape.
 * The object is fixture input rather than a cookie, persisted User or proof of server-side Profile control.
 */
export function createFrontendEventSession(): SessionViewContract & TestSessionProof {
    return {kind: 'account', deployment: {buildId: 'fixture', apiCompatibility},
        context: 'event-organizer-context-1234567890', csrfToken: 'event-organizer-csrf-1234567890', locale: 'en',
        activeProfile: {id: frontendEventId, name: 'Organizer'}, profiles: [{id: frontendEventId, name: 'Organizer'}],
        loginUrl: '/users/login', logoutUrl: '/users/logout',
        shell: {version: 'test', imprintUrl: '/imprint', privacyPolicyUrl: '/privacy', localLoginEnabled: true,
            oidcEnabled: false, oidcName: 'SSO'}};
}

/**
 * Create an ordinary bounded Event wire projection with explicit dates, registration absence and capabilities.
 * Apply supplied shallow overrides last so cases can intentionally omit or narrow independently admitted fields.
 * Return controlled data without registering a participant, deciding authorization or constructing a persistence
 * entity.
 */
export function createFrontendEventView(overrides: Partial<TestEventActionView> = {}): TestEventActionView {
    return {id: frontendEventId, title: 'Event fixture', description: null, headerUrl: null, headerVersion: null,
        startDate: '2027-06-01', endDate: '2027-06-03', location: null, bindingDeadline: null,
        timezone: 'UTC', maxParticipants: null, requireDietaryInfo: true, allowDietComment: true,
        allowRegDateUpdatesAfterDeadline: false, allowRegCancelationAfterDeadline: false, allowRegDietUpdateAfterDeadline: false,
        registrationCount: 0, isFull: false, hasInvoicePools: false, registration: null,
        capabilities: {register: true, admin: false, participants: false, manageRegistrations: false,
            items: false, settings: false, exportParticipants: false, manageAssignments: false},
        archive: {direct: false, inherited: false, archivedAt: null, autoArchivePaused: false, eventUrl: null}, ...overrides};
}
