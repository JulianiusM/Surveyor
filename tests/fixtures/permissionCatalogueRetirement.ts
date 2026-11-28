/** Supplies fixture-owned retired declarations to the production catalogue constructor. */

import type {PermissionPair, PermissionResourceType, PermissionStoredPair} from '../../src/types/server/PermissionTypes';
import {ENTITIES} from '../../src/common/lib/entityIdentity';
import {PERMISSION_RESPONSIBILITIES, PERMISSION_RESPONSIBILITY_DEFINITIONS} from '../../src/backend/modules/permissions/catalogue/values';

const retiredCapability = 'event.attachments.read';

/** Change declaration inputs for a synthetic later catalogue; leave production policy algorithms intact. */
export function retirementCatalogueFixture(actual: typeof import('../../src/backend/modules/permissions/catalogue/catalogue')) {

    // Retire the fixture's former Event capability and retain a high historical pair to exercise variable storage.
    const current = actual.createPermissionCatalogue({
        hosts: Object.values(ENTITIES),
        capabilities: Object.entries(actual.PERMISSION_CAPABILITIES)
            .filter(([id]) => id !== retiredCapability)
            .map(([id, definition]) => ({id, owner: definition.owner})),
        responsibilities: PERMISSION_RESPONSIBILITIES.map(id => ({id, ...PERMISSION_RESPONSIBILITY_DEFINITIONS[id]})),
        pairs: [...actual.PERMISSION_CATALOGUE.allocatedPairs.map(({id, capability, responsibility, retired}) => ({
            id, capability, responsibility, ...(retired || capability === retiredCapability ? {retired: true as const} : {}),
        })), {id: 1001, capability: 'retired.earlier.read', responsibility: 'historical', retired: true}],
    });

    // Point the usual module-level readers at this declaration set. The actual constructor retains all pair rules.
    return {...actual, PERMISSION_CATALOGUE: current,
        getPermissionCapabilities: (type: PermissionResourceType) => current.capabilitiesFor(type),
        getPermissionPairs: (type: PermissionResourceType) => current.pairsFor(type)
            .map(({capability, responsibility}) => ({capability, responsibility})),
        isPermissionPairApplicable: (type: PermissionResourceType, pair: PermissionPair) =>
            current.pair(pair.capability, pair.responsibility) !== undefined && current.capabilitiesFor(type).includes(pair.capability),
        readStoredPermissionPairs: (type: PermissionResourceType, pairs: readonly PermissionStoredPair[]) => current.storedPairs(type, pairs)
            .map(({capability, responsibility}) => ({capability, responsibility})),
    };
}
