import type {
    E2eCoreFactoryCreateE2EPasswordResetAccountUserProfile, E2ELoginCredentials,
} from '../../src/types/TestIdentityTypes';
import type {
    E2ECreateCase, E2EEventForm, E2ESurveyForm, E2EActivityPlanForm, E2EDriversListForm, E2EPackingListForm,
} from '../../src/types/TestDomainTypes';
import type {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import type {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {randomUUID} from 'node:crypto';

export function createE2ELogin(): E2ELoginCredentials {
    return {
        username: process.env.E2E_ADMIN_USERNAME ?? 'tester',
        password: process.env.E2E_ADMIN_PASSWORD ?? 'passw0rd!',
    };
}

/** An isolated password-reset account uses no shared seed identity or external mailbox.
 * The keyword persists these inputs through the built application's TypeORM metadata. */
export function createE2EPasswordResetAccount(passwordHash: string): E2eCoreFactoryCreateE2EPasswordResetAccountUserProfile {
    const username = `reset-${randomUUID().slice(0, 12)}`;
    return {
        user: {username, name: username, email: `${username}@example.invalid`, password: passwordHash,
            isActive: true, resetToken: randomUUID(), resetTokenExpiration: new Date(Date.now() + 3_600_000)},
        profile: {name: username, defaultForOwner: true},
    };
}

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
