/**
 * Constructs unsaved instances using the real ORM entity classes for persistence and workflow integration fixtures.
 * Helpers supply account/Profile, Activity slot, Packing item and Drivers item defaults while retaining explicit
 * caller overrides.
 * Construction preserves entity prototypes and metadata and allocates UUID candidates through the same shared
 * generator as creation owners. Repository/feature owners retain validation, constraints and commits.
 * Pure algorithm tests use the scalar unit factory instead of importing this decorator graph.
 */

import {generateUniqueId} from '../../src/backend/modules/lib/identity/generation';
import {ActivitySlot} from '../../src/backend/modules/database/entities/activity/ActivitySlot';
import {DriversItem} from '../../src/backend/modules/database/entities/drivers/DriversItem';
import {PackingItem} from '../../src/backend/modules/database/entities/packing/PackingItem';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {User} from '../../src/backend/modules/database/entities/user/User';

let sequence = 0;

/**
 * Allocate the next process-local integer used to distinguish this factory's account labels.
 * Increment the private sequence once and return its value without consulting storage or reserving a database key.
 * Callers still rely on real persistence constraints; this counter supplies readable fixture text only.
 */
function nextSequence(): number {
    sequence += 1;
    return sequence;
}

/**
 * Construct an unsaved real User instance with distinct account labels and active status for integration setup.
 * Apply caller overrides after the defaults so scenarios retain control of credentials, identity and deliberately
 * unusual values.
 * Preserve the ORM prototype without inserting, hashing a password or admitting an application Session.
 */
export function createUserEntity(overrides: Partial<User> = {}): User {
    const suffix = nextSequence();
    return Object.assign(new User(), {
        username: `integration-user-${suffix}`,
        name: `Integration User ${suffix}`,
        email: `integration-${suffix}@example.com`,
        isActive: true,
        ...overrides,
    });
}

/**
 * Construct an unsaved real Profile related to the supplied User and carrying a fresh UUID.
 * Default its display name and user type from that account, then apply explicit caller overrides last.
 * The repository remains responsible for relation persistence, constraints and any generated ownership columns.
 */
export function createProfileEntity(user: User, overrides: Partial<Profile> = {}): Profile {
    return Object.assign(new Profile(), {
        id: generateUniqueId(),
        name: user.name,
        migrationToken: null,
        migrationTokenExpiration: null,
        type: 'user',
        user,
        ...overrides,
    });
}

/**
 * Construct an unsaved real ActivitySlot with one dated breakfast interval and finite capacity.
 * Apply caller overrides last so workflow setup can select plan, day, clock bounds, ID and ordering explicitly.
 * Retain ORM metadata/prototype without persisting an assignment, validating a plan or calculating requirements.
 */
export function createActivitySlotEntity(overrides: Partial<ActivitySlot> = {}): ActivitySlot {
    return Object.assign(new ActivitySlot(), {
        id: generateUniqueId(),
        title: 'Breakfast setup',
        description: 'Prepare the dining hall',
        day: '2026-08-06',
        pos: 1,
        startTime: '08:00',
        endTime: '09:00',
        maxAssignees: 2,
        ...overrides,
    });
}

/**
 * Construct an unsaved real PackingItem with a fresh UUID and ordinary one-place non-Everyone defaults.
 * Apply caller overrides after title, description and position to preserve each scenario's intended item input.
 * This factory performs no capacity admission, list creation, repository write or assignment.
 */
export function createPackingItemEntity(overrides: Partial<PackingItem> = {}): PackingItem {
    return Object.assign(new PackingItem(), {
        id: generateUniqueId(),
        title: 'Group tent',
        description: 'Shared sleeping tent',
        pos: 1,
        maxAssignees: 1,
        requiredByAll: false,
        ...overrides,
    });
}

/**
 * Construct an unsaved real DriversItem with a fresh UUID, pickup wording and three passenger places.
 * Retain caller overrides for identity, ordering and native creation variants without inventing a driver relationship.
 * The feature/service operation remains responsible for validation, offering Profile and persistence.
 */
export function createDriversItemEntity(overrides: Partial<DriversItem> = {}): DriversItem {
    return Object.assign(new DriversItem(), {
        id: generateUniqueId(),
        title: 'Airport pickup',
        description: 'Collect arriving participants',
        pos: 1,
        maxAssignees: 3,
        ...overrides,
    });
}
