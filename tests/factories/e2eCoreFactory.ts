/**
 * Builds input values and independent expected detail text for integrated browser creation and identity journeys.
 * Each resource fixture uses the native form field names, including serialized Activity slots and Packing items;
 * callers may replace complete top-level fields.
 * Login values come from the dedicated E2E configuration, while password-reset accounts receive unique fictitious
 * mailbox and token data.
 * These factories perform no HTTP, hashing, authentication or persistence; the consuming keywords own those real
 * application operations.
 */

import type {E2eCoreFactoryCreateE2EPasswordResetAccountUserProfile, E2ELoginCredentials} from '../../src/types/tests/TestIdentityTypes';
import type {E2ECreateCase, E2EEventForm, E2ESurveyForm, E2EActivityPlanForm, E2EDriversListForm, E2EPackingListForm} from '../../src/types/tests/TestDomainTypes';
import type {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import type {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import type {NormalizedPermissionAudienceContract, NormalizedPermissionCreationSettingsContract} from '../../src/types/shared/ApiSchemas';
import {randomUUID} from 'node:crypto';

/** Set explicit local Use grants for a selected audience in the disposable creation fixture. */
export function initialAudienceAllows(audience: NormalizedPermissionAudienceContract, ...capabilities: string[]):
    NormalizedPermissionCreationSettingsContract['policies'][number] {
    return {target: {kind: 'audience', audience}, cells: capabilities.map(capability => ({
        capability, responsibility: 'use', value: 'allow',
    }))};
}

/**
 * Return the configured E2E seed account's username and password, with the existing local fixture defaults.
 * The result is input for the real login route and does not establish a Session or validate credentials.
 * Only the dedicated E2E variables are consulted; this factory neither creates an account nor changes the running
 * application's configuration.
 */
export function createE2ELogin(): E2ELoginCredentials {
    return {
        username: process.env.E2E_ADMIN_USERNAME ?? 'tester',
        password: process.env.E2E_ADMIN_PASSWORD ?? 'passw0rd!',
    };
}

/**
 * Build one unique active account and default Profile input using the caller's already-computed password hash.
 * The account has an example.invalid address, independent reset token and one-hour expiration relative to construction
 * time.
 * Return unsaved scalar inputs; the persistence keyword owns real ORM construction, relations and cleanup, and no
 * reset mail is sent here.
 */
export function createE2EPasswordResetAccount(passwordHash: string): E2eCoreFactoryCreateE2EPasswordResetAccountUserProfile {
    const username = `reset-${randomUUID().slice(0, 12)}`;
    return {
        user: {username, name: username, email: `${username}@example.invalid`, password: passwordHash,
            isActive: true, resetToken: randomUUID(), resetTokenExpiration: new Date(Date.now() + 3_600_000)},
        profile: {name: username, defaultForOwner: true},
    };
}

/**
 * Build the native Event creation form and independent expected title, description and location text.
 * The default spans three saved calendar days with explicit registration/dietary fields and an empty deadline.
 * Top-level overrides replace the selected whole value, including form; the helper does not merge nested form fields
 * or submit anything.
 */
export function createE2EEvent(overrides: Partial<E2ECreateCase<E2EEventForm>> = {}): E2ECreateCase<E2EEventForm> {
    return {
        title: 'E2E Core Event',
        createPath: '/event/create',
        expectedViewText: 'E2E Core Event',
        expectedDetailTexts: ['E2E Core Event', 'Core workflow event created by smoke E2E', 'E2E Camp Site'],
        form: {
            title: 'E2E Core Event',
            description: 'Core workflow event created by smoke E2E',
            startDate: '2026-08-05',
            endDate: '2026-08-07',
            location: 'E2E Camp Site',
            maxParticipants: '30',
            bindingDeadline: '',
            deadlineTz: 'UTC',
            requireDietaryInfo: 'on',
            allowDietComment: 'on',
        },
        ...overrides,
    };
}

/**
 * Build a native monthly Survey creation case with one Monday/first-week combination and expected visible detail text.
 * Form values remain strings under the actual indexed form field names consumed by the creation route.
 * Top-level overrides replace complete selected values; no combination generation, ballot or persisted Survey is
 * produced here.
 */
export function createE2ESurvey(overrides: Partial<E2ECreateCase<E2ESurveyForm>> = {}): E2ECreateCase<E2ESurveyForm> {
    return {
        title: 'E2E Core Survey',
        createPath: '/survey/create',
        expectedViewText: 'E2E Core Survey',
        expectedDetailTexts: ['E2E Core Survey', 'Monday of the month'],
        form: {
            title: 'E2E Core Survey',
            description: 'Choose a date',
            'combinations[0][weekday]': 'MON',
            'combinations[0][week]': '1',
        },
        ...overrides,
    };
}

/**
 * Build an Activity creation case with a scalar breakfast slot serialized under its saved day.
 * The fixed slot identifier and independent expected title/description text make the native creation result
 * observable.
 * Top-level overrides replace complete fields; type-only entity references create no ORM instance, assignment or
 * recommendation.
 */
export function createE2EActivityPlan(overrides: Partial<E2ECreateCase<E2EActivityPlanForm>> = {}): E2ECreateCase<E2EActivityPlanForm> {
    const slot: Partial<ActivitySlot> = {id: '44444444-4444-4444-8444-444444444444', day: '2026-08-05', pos: 0, title: 'Breakfast help', description: 'Serve breakfast', startTime: '08:00', endTime: '09:00', maxAssignees: 2};

    return {
        title: 'E2E Core Activity Plan',
        createPath: '/activity/create',
        expectedViewText: 'E2E Core Activity Plan',
        expectedDetailTexts: ['E2E Core Activity Plan', 'Shared camp duties', 'Breakfast help', 'Serve breakfast'],
        form: {
            title: 'E2E Core Activity Plan',
            description: 'Shared camp duties',
            startDate: '2026-08-05',
            endDate: '2026-08-07',
            slots: JSON.stringify({'2026-08-05': [slot]}),
        },
        ...overrides,
    };
}

/**
 * Build the native Drivers list form with its independent expected title and description text.
 * The fixture contains list metadata only; consuming scenarios add rides, linked Events or explicit grants when those
 * are required.
 * Top-level overrides replace complete selected values and this factory performs no creation request or persistence.
 */
export function createE2EDriversList(overrides: Partial<E2ECreateCase<E2EDriversListForm>> = {}): E2ECreateCase<E2EDriversListForm> {
    return {
        title: 'E2E Core Drivers List',
        createPath: '/drivers/create',
        expectedViewText: 'E2E Core Drivers List',
        expectedDetailTexts: ['E2E Core Drivers List', 'Airport pickup coordination'],
        form: {
            title: 'E2E Core Drivers List',
            description: 'Airport pickup coordination',
        },
        ...overrides,
    };
}

/**
 * Build a native Packing list creation case containing one serialized Tent item with explicit capacity and per-person
 * flag.
 * Expected title/description/item text is stated independently of the created response for later real-page assertions.
 * Top-level overrides replace whole fields; the type-only item reference initializes no ORM relation or assignment.
 */
export function createE2EPackingList(overrides: Partial<E2ECreateCase<E2EPackingListForm>> = {}): E2ECreateCase<E2EPackingListForm> {
    const items: Partial<PackingItem>[] = [{title: 'Tent', description: 'Two person tent', maxAssignees: 1, requiredByAll: false}];

    return {
        title: 'E2E Core Packing List',
        createPath: '/packing/create',
        expectedViewText: 'E2E Core Packing List',
        expectedDetailTexts: ['E2E Core Packing List', 'Shared equipment', 'Tent', 'Two person tent'],
        form: {
            title: 'E2E Core Packing List',
            description: 'Shared equipment',
            items: JSON.stringify(items),
        },
        ...overrides,
    };
}
