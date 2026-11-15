/**
 * Owns application resource-root and item identities shared by server features and browser-safe consumers.
 * The generated API vocabulary supplies root values and their conventional uppercase registry keys;
 * the item registry retains the existing internal item spellings. Feature operations still declare their
 * own finite supported hosts, relationships and defaults: a known root type supplies no domain authority.
 */

import {entityRootTypes} from '../generated/domainChoices';
import type {EntityType, EntityTypeRegistry} from '../../types/shared/UtilityTypes';

/** Root names are derived from the same authored enum that constrains API resource projections. */
export const ENTITIES = Object.fromEntries(entityRootTypes.map(type => [type.toUpperCase(), type])) as EntityTypeRegistry;

/** Internal item names retain their established spellings independently of which feature operations are exposed. */
export const ENTITY_ITEMS = {
    ACTIVITY: 'activitySlot',
    DRIVERS: 'driversItem',
    EVENT: 'eventRegistration',
    PACKING: 'packingItem',
    SURVEY: 'surveyItem',
} as const;

/**
 * Check an untrusted value against the shared application-root vocabulary before source lookup.
 * Only an exact declared string returns true; item identities, aliases and unknown future strings fail.
 * This pure classification performs no discovery, persistence or feature authorization.
 */
export function isEntityType(value: unknown): value is EntityType {
    return typeof value === 'string' && Object.values(ENTITIES).includes(value as EntityType);
}
