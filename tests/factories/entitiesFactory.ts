/**
 * Builds plain resource metadata and independently expected dashboard cards for projection tests.
 * The base fixture supplies saved scalar fields; the expected-card builder derives the public route/header presence
 * for an explicitly supplied resource type.
 * Neither builder loads ORM relations, calculates authorization or calls the production dashboard projection.
 * Callers must add version/privacy assertions separately where opaque image versions are part of the behavior under
 * test.
 */

import type {Entity, EntityBase} from '../../src/types/server/UserTypes';
import type {EntityType} from '../../src/types/shared/UtilityTypes';

/**
 * Build plain saved-resource metadata for projection tests, applying caller overrides last.
 * The defaults deliberately include absent optional relations/image data; the result has no ORM methods or persisted
 * lifetime.
 * Overrides may supply synthetic identities because this helper does not admit or create application resources.
 */
export function createEntityBase(overrides: Partial<EntityBase> = {}): EntityBase {
    return {
        id: 'entity-1',
        title: 'Summer Camp',
        ownerId: 'owner-1',
        description: null,
        eventId: undefined,
        headerImg: null,
        ...overrides,
    };
}

/**
 * State the expected public card fields for an explicitly supplied entity type and scalar metadata overrides.
 * The type and selected identity determine the document route, and image presence determines whether a header route is
 * expected.
 * This fixture does not call the dashboard projector or calculate opaque image versions; callers assert those
 * additional guarantees separately.
 */
export function createExpectedEntity(entityType: EntityType, overrides: Partial<EntityBase> = {}): Entity {
    const entity = createEntityBase(overrides);
    const url = `/${entityType}/${entity.id}`;

    return {
        id: entity.id,
        title: entity.title,
        ownerId: entity.ownerId,
        description: entity.description,
        eventId: entity.eventId,
        imageUrl: entity.headerImg ? `${url}/header` : undefined,
        type: entityType,
        url,
    };
}
