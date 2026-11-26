/**
 * Checks the finite permission catalogue, permanent allocation identities and policy-editing recipes through their
 * actual production owners.
 * Independent historical pair and creation/preset fixtures distinguish published identities from current operation
 * bindings, sparse inheritance selection and partially approved defaults.
 * Synthetic future hosts and responsibilities exercise extensibility, immutability and invalid declarations without
 * activating new production vocabulary.
 * Draft cases cover editable-cell bounds, exact policy/resource identity, UUID comparison, selected Inherit and
 * all-or-nothing patch validation; no persistence, effective authority or installed policy is changed.
 */


import type {PermissionCapabilityId, PermissionPair, PermissionPolicyTarget, PermissionResourceType, PermissionCell, PermissionListPlanResourceType, PermissionPolicyDraft, PermissionTaskPresetId, PermissionCatalogueDefinition} from '../../src/types/server/PermissionTypes';

import {describe, expect, it} from 'vitest';
import {
    createPermissionCatalogue, getPermissionCapabilities, getPermissionCapability, getPermissionOperation,
    getPermissionPairs, isPermissionCapabilityApplicable, isPermissionPairApplicable, PERMISSION_CAPABILITIES,
    PERMISSION_CATALOGUE, PERMISSION_PAIR_IDS, getPermissionManagementResponsibility, isPermissionVisibleInEditor,
} from '../../src/backend/modules/permissions/catalogue/catalogue';
import {
    PERMISSION_AUDIENCES, PERMISSION_LOCAL_VALUES, PERMISSION_RESPONSIBILITIES,
    PERMISSION_RESPONSIBILITY_DEFINITIONS,
} from '../../src/backend/modules/permissions/catalogue/values';
import {
    createPermissionCreationDefaults, createPermissionInheritanceDefaults,
} from '../../src/backend/modules/permissions/catalogue/defaults';
import {
    applyPermissionPolicyPatch, getPermissionTaskPreset, preparePermissionBulkChange, preparePermissionTaskPreset,
} from '../../src/backend/modules/permissions/catalogue/presets';
import {ENTITIES} from '../../src/common/lib/entityIdentity';
import historicalPairIdentities from '../fixtures/permissions/permanent-pair-identities-2026-11-05.json';
import {permissionPairKey} from '../../src/common/lib/permissionIdentifiers';
import {
    createPermissionPolicyFixture, expectedCommonPermissionCapabilities, expectedPermissionPresets,
    expectedProfileCreationAllows, expectedUnselectedCreationUses, settledPermissionResourceTypes,
} from '../factories/permissionPolicyFactory';

const presetIds = ['basic-reading', 'self-contribution', 'own-item-authoring', 'assignment-coordination'] as const;
const firstFuturePairId = Math.max(...PERMISSION_CATALOGUE.allocatedPairs.map(pair => pair.id)) + 1;

// Independently transcribe the v054 operation declarations rather than deriving the expected recipe from production keys.
const eventCapabilities = [
    'resource.read', 'description.read', 'participants.read', 'self.contribute', 'assignments.others.manage',
    'resource.title.edit', 'resource.description.edit', 'resource.header.edit', 'resource.archive.manage',
    'resource.duplicate', 'resource.export', 'connections.read', 'connections.manage',
    'event.attendance.read', 'event.contacts.read', 'event.dietary.read', 'event.attachments.read',
    'event.configure', 'event.overbooking.allow', 'event.messages.send', 'event.participation.endCollectively',
] as const;

// Preserve a deliberately sparse allocation without freezing today's catalogue size.
const sparseFuturePairId = firstFuturePairId + 817;

/**
 * Serialize this test's finite capability/responsibility tuple for order-independent set comparisons.
 * The selected catalogue identifiers are controlled scalar strings; this helper is a comparison convenience, not the
 * production collision-safe identifier codec.
 * It neither resolves permission values nor selects a policy or resource identity.
 */
function pairKey(pair: PermissionPair): string {
    return `${pair.capability}:${pair.responsibility}`;
}

/**
 * Locate the explicitly stored draft cell for a capability and responsibility, defaulting the latter to ordinary Use.
 * Return the matching cell reference or undefined without filling sparse Inherit, following Event sources or
 * calculating an effective value.
 * Cases use the distinction between an absent cell and an authored value to inspect actual production patch/default
 * behavior.
 */
function explicitCell(draft: PermissionPolicyDraft, capability: PermissionCapabilityId,
    responsibility: PermissionPair['responsibility'] = 'use'): PermissionCell | undefined {
    return draft.cells.find(cell => cell.capability === capability && cell.responsibility === responsibility);
}

/**
 * Construct test-owned catalogue metadata that retains all current published pairs and adds one independent future
 * host.
 * Copy current capability/responsibility declarations before adding review/certify roles and deliberately sparse
 * permanent allocation IDs.
 * Return the definition for the real catalogue validator; no production registry, runtime operation binding or
 * approval is modified.
 */
function futureCatalogueDefinition(): PermissionCatalogueDefinition<string, string, string> {

    // Retain the real published pair identities while adding one independent host and two declared roles.
    return {hosts: [...Object.values(ENTITIES), 'future'],
        capabilities: [...Object.entries(PERMISSION_CAPABILITIES).map(([id, definition]) => ({id, owner: definition.owner})),
            {id: 'future.resource.read', owner: 'future'}],
        responsibilities: [...PERMISSION_RESPONSIBILITIES.map(id => ({id, ...PERMISSION_RESPONSIBILITY_DEFINITIONS[id]})),
            {id: 'review', meaning: 'Review the separately declared capability cell.', management: 'certify'},
            {id: 'certify', meaning: 'Certify the separately declared capability cell.', management: 'certify'}],
        pairs: [...PERMISSION_CATALOGUE.pairs,
            {id: firstFuturePairId, capability: 'future.resource.read', responsibility: 'use'},
            {id: firstFuturePairId + 1, capability: 'future.resource.read', responsibility: 'share'},
            {id: firstFuturePairId + 2, capability: 'future.resource.read', responsibility: 'appoint'},
            {id: firstFuturePairId + 3, capability: 'future.resource.read', responsibility: 'pass'},
            {id: firstFuturePairId + 4, capability: 'future.resource.read', responsibility: 'review'},
            {id: firstFuturePairId + 5, capability: 'future.resource.read', responsibility: 'certify'},
            {id: sparseFuturePairId, capability: 'resource.read', responsibility: 'review'}],
        previousPairs: PERMISSION_CATALOGUE.pairs};
}

/**
 * Validate synthetic catalogue extensions against physical bounds and immutable historical allocation
 * identities.
 */
describe('explicit permanent permission catalogue identities', () => {

    /** Compare shared Unicode bounds and collision-safe tuple keys while allowing longer responsibility names. */
    it('shares physical Unicode identifier bounds without a role-count ceiling or a new key grammar', () => {
        const definition = futureCatalogueDefinition();
        expect(() => createPermissionCatalogue({...definition,
            capabilities: definition.capabilities.map(capability => capability.id === 'future.resource.read'
                ? {...capability, id: 'x'.repeat(97)} : capability)})).toThrow(RangeError);
        expect(() => createPermissionCatalogue({...definition,
            responsibilities: [...definition.responsibilities, {id: 'x'.repeat(25), meaning: 'Too long for the shared symbolic key.', management: 'use'}]})).toThrow(RangeError);
        expect(permissionPairKey('a:b', 'c')).not.toBe(permissionPairKey('a', 'b:c'));
        expect(permissionPairKey('a', 'b ')).not.toBe(permissionPairKey('a', 'b'));
    });

    /**
     * Inspect all current management relationships and attempt mutation through the published immutable
     * records.
     */
    it('declares management relationships as immutable metadata while retaining all current independent meanings', () => {
        expect(Object.keys(PERMISSION_RESPONSIBILITY_DEFINITIONS)).toEqual(PERMISSION_RESPONSIBILITIES);
        for (const responsibility of PERMISSION_RESPONSIBILITIES) {
            const definition = PERMISSION_RESPONSIBILITY_DEFINITIONS[responsibility];
            expect(definition.meaning.length).toBeGreaterThan(0);
            expect(getPermissionManagementResponsibility(responsibility)).toBe(definition.management);
        }
        expect(Reflect.set(PERMISSION_RESPONSIBILITY_DEFINITIONS.use, 'management', 'pass')).toBe(false);
        expect(Reflect.set(PERMISSION_PAIR_IDS['resource.read'], 'use', 9)).toBe(false);
    });

    /**
     * Extend a test-owned definition with a future host and sparse allocation without expanding unrelated
     * hosts.
     */
    it('adds a host with six responsibilities and a sparse permanent ID without manufacturing other supported pairs', () => {
        const future = createPermissionCatalogue(futureCatalogueDefinition());
        expect(future.pairsFor('future').filter(pair => pair.capability === 'future.resource.read')
            .map(pair => pair.responsibility)).toEqual(['use', 'share', 'appoint', 'pass', 'review', 'certify']);
        expect(future.management('review')).toBe('certify');
        expect(future.management('certify')).toBe('certify');
        expect(future.pair('resource.read', 'review')?.id).toBe(sparseFuturePairId);
        expect(future.pair('description.read', 'review')).toBeUndefined();
        expect(future.pair('resource.read', 'certify')).toBeUndefined();
        expect(future.pairsFor('survey').some(pair => pair.capability === 'future.resource.read')).toBe(false);
        expect(future.bitLength).toBe(sparseFuturePairId + 1);
        expect(PERMISSION_RESPONSIBILITIES).toEqual(['use', 'share', 'appoint', 'pass']);
        expect(PERMISSION_CATALOGUE.pair('future.resource.read', 'use')).toBeUndefined();
    });

    /** Reverse definition input order to require the same permanent IDs and ordered host lookup results. */
    it('keeps all old pair IDs and host lookups identical when definition inputs are reordered', () => {
        const definition = futureCatalogueDefinition();
        const original = createPermissionCatalogue(definition);
        const reordered = createPermissionCatalogue({...definition, hosts: [...definition.hosts].reverse(),
            capabilities: [...definition.capabilities].reverse(), responsibilities: [...definition.responsibilities].reverse(),
            pairs: [...definition.pairs].reverse()});
        expect(reordered.pairs).toEqual(original.pairs);
        expect(reordered.capabilitiesFor('future')).toEqual(original.capabilitiesFor('future'));
        expect(reordered.pairsFor('survey')).toEqual(original.pairsFor('survey'));
        for (const previous of PERMISSION_CATALOGUE.pairs) {
            expect(reordered.pair(previous.capability, previous.responsibility)?.id).toBe(previous.id);
        }
    });

    /** Mutate original declaration objects after construction and probe frozen published values for isolation. */
    it('detaches and freezes authored facts without exposing its mutable indexes', () => {
        const pair = {id: 47, capability: 'future.read', responsibility: 'exercise'};
        const role = {id: 'exercise', meaning: 'Exercise the future action.', management: 'exercise'};
        const hosts = ['future'];
        const catalogue = createPermissionCatalogue({hosts, capabilities: [{id: 'future.read', owner: 'future'}],
            responsibilities: [role], pairs: [pair]});
        pair.id = 88;
        role.management = 'unknown';
        hosts.push('unplanned');
        expect(catalogue.pair('future.read', 'exercise')?.id).toBe(47);
        expect(catalogue.management('exercise')).toBe('exercise');
        expect(() => catalogue.pairsFor('unplanned')).toThrow(RangeError);
        expect(Object.isFrozen(catalogue.pairs)).toBe(true);
        expect(Object.isFrozen(catalogue.pairsFor('future'))).toBe(true);
        expect(Reflect.set(catalogue.pair('future.read', 'exercise')!, 'id', 88)).toBe(false);
    });

    /** Submit conflicting IDs, tuples and unresolved metadata references to the actual catalogue validator. */
    it('refuses duplicate, undeclared or invalid identities and unknown management references', () => {
        const definition = futureCatalogueDefinition();
        for (const pair of [
            {id: 0, capability: 'future.resource.read', responsibility: 'certify'},
            {id: sparseFuturePairId + 1000, capability: 'resource.read', responsibility: 'use'},
            {id: sparseFuturePairId + 1000, capability: 'missing', responsibility: 'use'},
            {id: sparseFuturePairId + 1000, capability: 'resource.read', responsibility: 'missing'},
            {id: 1.5, capability: 'resource.read', responsibility: 'certify'},
            {id: -1, capability: 'resource.read', responsibility: 'certify'},
        ]) expect(() => createPermissionCatalogue({...definition, pairs: [...definition.pairs, pair]})).toThrow(RangeError);
        expect(() => createPermissionCatalogue({...definition,
            responsibilities: definition.responsibilities.map(role => role.id === 'review' ? {...role, management: 'missing'} : role)})).toThrow(RangeError);
        expect(() => createPermissionCatalogue({...definition,
            capabilities: [...definition.capabilities, {id: 'missing.read', owner: 'unknown'}]})).toThrow(RangeError);
    });

    /** Preserve published allocations and distinguish a forbidden historical gap fill from a valid append. */
    it('rejects published allocation removal, reassignment and filling an earlier reserved gap', () => {
        const definition = futureCatalogueDefinition();
        expect(() => createPermissionCatalogue({...definition, pairs: definition.pairs.filter(pair => pair.id !== 0)})).toThrow('published pair');
        expect(() => createPermissionCatalogue({...definition,
            pairs: definition.pairs.map(pair => pair.id === 0 ? {...pair, id: sparseFuturePairId + 1000} : pair)})).toThrow('published pair');
        const current = createPermissionCatalogue(definition);
        expect(() => createPermissionCatalogue({...definition, previousPairs: current.pairs,
            pairs: [...definition.pairs, {id: sparseFuturePairId - 1, capability: 'description.read', responsibility: 'review'}]})).toThrow('append');
        const appended = createPermissionCatalogue({...definition, previousPairs: current.pairs,
            pairs: [...definition.pairs, {id: sparseFuturePairId + 1, capability: 'description.read', responsibility: 'review'}]});
        expect(appended.pair('description.read', 'review')?.id).toBe(sparseFuturePairId + 1);
    });

    /** Remove active metadata while retaining retired allocations, immutable history and encoded bit length. */
    it('retires capability and responsibility metadata without losing historical identities or the highest allocated word', () => {
        const definition = futureCatalogueDefinition();
        const original = createPermissionCatalogue(definition);
        const retired = createPermissionCatalogue({...definition,
            capabilities: definition.capabilities.filter(capability => capability.id !== 'future.resource.read'),
            responsibilities: definition.responsibilities.filter(responsibility => responsibility.id !== 'review'),
            pairs: definition.pairs.map(pair => pair.capability === 'future.resource.read' || pair.responsibility === 'review'
                ? {...pair, retired: true as const} : pair),
            previousPairs: original.allocatedPairs});
        expect(retired.pair('future.resource.read', 'use')).toBeUndefined();
        expect(retired.pair('resource.read', 'review')).toBeUndefined();
        expect(retired.pairsFor('future').some(pair => pair.capability === 'future.resource.read')).toBe(false);
        expect(retired.allocation('future.resource.read', 'use')).toEqual({id: firstFuturePairId, capability: 'future.resource.read', responsibility: 'use', retired: true});
        expect(retired.allocation('resource.read', 'review')).toEqual({id: sparseFuturePairId, capability: 'resource.read', responsibility: 'review', retired: true});
        expect(retired.allocatedPairs).toHaveLength(original.allocatedPairs.length);
        expect(retired.bitLength).toBe(original.bitLength);
        expect(Reflect.set(retired.allocation('resource.read', 'review')!, 'retired', false)).toBe(false);
        expect(() => retired.management('review')).toThrow(RangeError);
    });

    /** Retire one pair without retiring its capability/role, then compare gap rejection with a later allocation. */
    it('retires one pair independently and still appends after the highest historical allocation', () => {
        const definition = futureCatalogueDefinition();
        const original = createPermissionCatalogue(definition);
        const pairs = definition.pairs.map(pair => pair.id === sparseFuturePairId ? {...pair, retired: true as const} : pair);
        const retired = createPermissionCatalogue({...definition, pairs, previousPairs: original.allocatedPairs});
        expect(retired.pair('resource.read', 'review')).toBeUndefined();
        expect(retired.pair('future.resource.read', 'review')?.id).toBe(firstFuturePairId + 4);
        expect(retired.bitLength).toBe(sparseFuturePairId + 1);
        expect(() => createPermissionCatalogue({...definition, previousPairs: retired.allocatedPairs,
            pairs: [...pairs, {id: sparseFuturePairId - 1, capability: 'description.read', responsibility: 'review'}]})).toThrow('append');
        const appended = createPermissionCatalogue({...definition, previousPairs: retired.allocatedPairs,
            pairs: [...pairs, {id: sparseFuturePairId + 1, capability: 'description.read', responsibility: 'review'}]});
        expect(appended.pair('description.read', 'review')?.id).toBe(sparseFuturePairId + 1);
    });

    /** Inspect each host's applicable public pairs to keep allocation IDs outside scalar policy selections. */
    it('publishes scalar policy pairs separately from their encoding identities', () => {
        for (const resourceType of Object.values(ENTITIES)) {
            for (const pair of getPermissionPairs(resourceType)) {
                expect(Object.keys(pair).sort()).toEqual(['capability', 'responsibility']);
                expect(isPermissionPairApplicable(resourceType, pair)).toBe(true);
            }
        }
    });
});

/**
 * Check selected shared meanings and actual operation bindings without treating policy validity as host
 * behavior.
 */
describe('finite permission catalogue contracts', () => {

    /**
     * Compare the independent historical subset against current allocation history without freezing catalogue
     * size.
     */
    it('retains historical pair identities except the explicitly removed provisional Event allocations', () => {

        // This fixture freezes earlier meanings, never the current catalogue's size
        // or vocabulary. New capabilities/roles do not require updating this test.
        for (const pair of historicalPairIdentities.pairs) {
            const allocation = PERMISSION_CATALOGUE.allocation(pair.capability, pair.responsibility);
            if (pair.id >= 156 && pair.id <= 179) {
                expect(allocation).toBeUndefined();
                expect(PERMISSION_CATALOGUE.allocatedPairs.some(entry => entry.id === pair.id)).toBe(false);
            } else {
                expect(allocation?.id).toBe(pair.id);
            }
        }
    });

    /** Inspect representative literal kinds for information, action and admission catalogue entries. */
    it('keeps Read prerequisites finite while retaining literal catalogue kinds', () => {

        // This independent historical subset allows added information fields;
        // it does not freeze the current catalogue's complete future vocabulary.

        // A broad helper return would erase these discriminators and prevent
        // catalogue-only information additions from entering the derived Read type.

        expect(getPermissionCapability('description.read').kind).toBe('information');
        expect(getPermissionCapability('event.attachments.read').kind).toBe('information');
        expect(getPermissionCapability('resource.read').kind).toBe('admission');
    });

    it('allocates v054 Event declarations without remapping retired provisional cells', () => {
        const retired = ['event.location.edit', 'event.dates.edit', 'event.capacity.edit',
            'event.registration.use', 'event.registration.manage', 'event.admin.access'];
        for (const capability of retired) {
            for (const responsibility of ['use', 'share', 'appoint', 'pass'] as const) {
                expect(PERMISSION_CATALOGUE.allocation(capability, responsibility)).toBeUndefined();
            }
        }
        expect(PERMISSION_CATALOGUE.pair('event.configure', 'use')?.id).toBe(184);
        expect(PERMISSION_CATALOGUE.pair('event.overbooking.allow', 'use')?.id).toBe(188);
        expect(getPermissionPairs('event')).toContainEqual({capability: 'event.overbooking.allow', responsibility: 'use'});
        expect(getPermissionOperation('event', 'event.overbooking.allow')).toBeNull();
        expect(PERMISSION_CATALOGUE.pair('event.participation.endCollectively', 'pass')?.id).toBe(199);
    });

    /** Check the current finite values, audiences and management chain against explicitly authored expectations. */
    it('keeps the four independent responsibilities and three local values explicit', () => {
        expect(PERMISSION_RESPONSIBILITIES).toEqual(['use', 'share', 'appoint', 'pass']);
        expect(PERMISSION_LOCAL_VALUES).toEqual(['inherit', 'allow', 'deny']);
        expect(PERMISSION_AUDIENCES).toEqual(['everyone', 'profile', 'guest', 'fullAccount', 'participant']);
        for (const [responsibility, management] of [
            ['use', 'share'], ['share', 'appoint'], ['appoint', 'pass'], ['pass', 'pass'],
        ] as const) expect(getPermissionManagementResponsibility(responsibility), responsibility).toBe(management);
    });

    /** Compare every host's common capability set with the independent fixture and reject duplicate publication. */
    it.each(Object.values(ENTITIES))('keeps shared policy identities valid at %s independently of host operations', resourceType => {
        const capabilities = getPermissionCapabilities(resourceType);
        expect(capabilities.filter(capability => getPermissionCapability(capability).owner === 'common').sort())
            .toEqual([...expectedCommonPermissionCapabilities].sort());
        expect(new Set(capabilities).size).toBe(capabilities.length);
        for (const capability of capabilities) {
            expect(isPermissionCapabilityApplicable(resourceType, capability)).toBe(true);
            expect(getPermissionCapability(capability)).toBeDefined();
        }
    });

    it('preserves Event and owning feature permissions while omitting unused shared editor choices', () => {
        for (const [resourceType, capability] of [
            ['packing', 'resource.export'], ['drivers', 'resource.export'], ['activity', 'self.contribute'],
        ] as const) {
            expect(isPermissionVisibleInEditor(resourceType, capability)).toBe(false);
            expect(getPermissionPairs(resourceType)).toContainEqual({capability, responsibility: 'use'});
        }
        for (const resourceType of Object.values(ENTITIES)) {
            for (const capability of getPermissionCapabilities(resourceType)) {
                if (resourceType === 'event' || getPermissionCapability(capability).owner === resourceType) {
                    expect(isPermissionVisibleInEditor(resourceType, capability)).toBe(true);
                }
            }
        }

        expect(isPermissionVisibleInEditor('activity', 'resource.export')).toBe(true);
        expect(isPermissionVisibleInEditor('packing', 'description.read')).toBe(true);
        expect(isPermissionVisibleInEditor('drivers', 'self.contribute')).toBe(true);
        expect(isPermissionVisibleInEditor('packing', 'drivers.items.order')).toBe(false);
    });

    /** Contrast valid common Event policy identities with missing Event and foreign-feature operation bindings. */
    it('binds Event participation without borrowing item or Activity operations', () => {
        for (const capability of ['items.add', 'items.own.manage'] as const) {
            expect(isPermissionCapabilityApplicable('event', capability)).toBe(true);
            expect(getPermissionOperation('event', capability)).toBeNull();
        }
        expect(getPermissionOperation('event', 'self.contribute')).not.toBeNull();
        expect(getPermissionOperation('event', 'assignments.others.manage')).not.toBeNull();
        for (const capability of ['drivers.assignments.ownOffers.manage', 'activity.assignments.own.manage',
            'activity.sharedText.manage', 'activity.slots.order'] as const) {
            expect(isPermissionCapabilityApplicable('event', capability)).toBe(false);
            expect(getPermissionOperation('event', capability)).toBeNull();
        }
    });

    /** Inspect Activity-specific validity and bindings separately from shared identities on Packing/Drivers. */
    it('keeps Activity-only information and assignment operations out of list modules', () => {
        for (const resourceType of ['packing', 'drivers'] as const) {
            expect(isPermissionCapabilityApplicable(resourceType, 'activity.sharedText.read')).toBe(false);
            expect(isPermissionCapabilityApplicable(resourceType, 'activity.assignments.ownSlots.manage')).toBe(false);
        }
        expect(isPermissionCapabilityApplicable('activity', 'self.contribute')).toBe(true);
        expect(getPermissionOperation('activity', 'self.contribute')).toBeNull();
        expect(getPermissionOperation('activity', 'activity.assignments.own.manage')).not.toBeNull();
        expect(isPermissionCapabilityApplicable('packing', 'drivers.assignments.ownOffers.manage')).toBe(false);
    });

    /**
     * Cross-check each feature's capacity/order ownership and the distinct relationship required by own-item
     * actions.
     */
    it('keeps capacity and ordering module-specific rather than making similarly named actions equivalent', () => {
        for (const [resourceType, capacity, order] of [
            ['packing', 'packing.items.capacity', 'packing.items.order'],
            ['drivers', 'drivers.items.capacity', 'drivers.items.order'],
            ['activity', 'activity.slots.capacity', 'activity.slots.order'],
        ] as const) {
            expect(getPermissionCapability(capacity).owner).toBe(resourceType);
            expect(getPermissionCapability(order).owner).toBe(resourceType);
            for (const other of Object.values(ENTITIES)) {
                expect(isPermissionCapabilityApplicable(other, capacity)).toBe(other === resourceType);
                expect(isPermissionCapabilityApplicable(other, order)).toBe(other === resourceType);
            }
        }
        expect(getPermissionOperation('packing', 'items.own.manage')?.requiredRelationship).toBe('itemOwner');
        expect(getPermissionOperation('drivers', 'drivers.assignments.ownOffers.manage')?.requiredRelationship).toBe('offerOwner');
        expect(getPermissionOperation('activity', 'activity.assignments.ownSlots.manage')?.requiredRelationship).toBe('slotOwner');
    });

    /** Require finite capability lookup to reject invented IDs and inherited object-property names. */
    it('rejects unknown and prototype property names instead of accepting record-generated capabilities', () => {
        expect(() => getPermissionCapability('activity.role.123.read' as PermissionCapabilityId)).toThrow(RangeError);
        expect(() => getPermissionCapability('toString' as PermissionCapabilityId)).toThrow(RangeError);
    });

    /** Probe the listed unselected Event split names through both capability and operation lookup. */
    it('does not publish any unapproved independent Event split as a policy capability', () => {
        for (const capability of ['event.deadline.edit', 'event.registrationPolicy.edit', 'event.dietaryPolicy.manage', 'event.finance.manage']) {
            expect(() => getPermissionCapability(capability as PermissionCapabilityId)).toThrow(RangeError);
            expect(() => getPermissionOperation('event', capability as PermissionCapabilityId)).toThrow(RangeError);
        }
    });

    /**
     * Keep Survey's common policy vocabulary while refusing unsupported creation and malformed runtime
     * selectors.
     */
    it('keeps generic Survey validity separate from finite approved creation recipes and invalid runtime input', () => {
        expect([...getPermissionCapabilities('survey')].sort()).toEqual([...expectedCommonPermissionCapabilities].sort());
        expect(isPermissionCapabilityApplicable('survey', 'items.own.manage')).toBe(true);
        expect(isPermissionCapabilityApplicable('survey', 'activity.sharedText.read')).toBe(false);
        expect(getPermissionOperation('survey', 'items.own.manage')).toBeNull();
        expect(() => getPermissionCapabilities('unknown-host' as PermissionResourceType)).toThrow(RangeError);
        expect(() => createPermissionCreationDefaults('survey')).toThrow(RangeError);
        expect(() => getPermissionManagementResponsibility('owner' as PermissionPair['responsibility'])).toThrow(RangeError);
    });

    /** Attempt nested operation/prerequisite mutations and re-read the original published description contract. */
    it('protects published nested catalogue metadata from caller mutation', () => {
        const definition = getPermissionCapability('resource.description.edit');
        const operation = getPermissionOperation('packing', 'resource.description.edit')!;
        expect(Reflect.set(definition, 'label', 'Changed by a caller')).toBe(false);
        expect(Reflect.set(definition.operations, '0', {...operation, resourceType: 'event'})).toBe(false);
        expect(Reflect.set(operation, 'resourceType', 'survey')).toBe(false);
        expect(Reflect.set(operation.contexts, '0', 'initialClaim')).toBe(false);
        expect(Reflect.set(operation.requiredReads[0]!, 'context', 'initialClaim')).toBe(false);
        expect(Reflect.set(operation.requiredReads[0]!.capabilities, '0', 'participants.read')).toBe(false);
        expect(getPermissionOperation('packing', 'resource.description.edit')?.requiredReads).toEqual([
            {context: 'ordinary', capabilities: ['resource.read', 'description.read']},
        ]);
    });
});

/** Inspect operation metadata for independent information outputs, ordinary entry and retained-own contexts. */
describe('information projection and independent reading contexts', () => {

    /** Inspect own-record information contexts without adding ordinary entry or initial-claim authority. */
    it.each([
        ['description.read', 'description'], ['activity.sharedText.read', 'activitySharedText'],
    ] as const)('keeps %s readable in an already admitted own-record context without granting ordinary entry', (id, projection) => {
        const definition = getPermissionCapability(id);
        const operation = getPermissionOperation('activity', id)!;
        expect(definition.kind).toBe('information');
        expect(operation.informationProjection).toBe(projection);
        expect(operation.contexts).toEqual(expect.arrayContaining(['ordinary', 'sourceInspection', 'retainedOwn']));
        expect(operation.contexts).not.toContain('initialClaim');
        expect(operation.requiredReads).toContainEqual({context: 'ordinary', capabilities: ['resource.read']});
        expect(operation.requiredReads.some(requirement => requirement.context === 'retainedOwn')).toBe(false);
    });

    /** Check ordinary edit prerequisites for both resource entry and the specific information being authored. */
    it('requires the information being edited and resource Read for ordinary description/shared-text authoring', () => {
        expect(getPermissionOperation('packing', 'resource.description.edit')?.requiredReads).toContainEqual({
            context: 'ordinary', capabilities: ['resource.read', 'description.read'],
        });
        for (const capability of ['activity.sharedText.manage', 'activity.sharedText.edit'] as const) {
            expect(getPermissionOperation('activity', capability)?.requiredReads).toContainEqual({
                context: 'ordinary', capabilities: ['resource.read', 'activity.sharedText.read'],
            });
        }
    });

    /** Inspect connection-only contexts and their own information prerequisite without borrowing content Read. */
    it('keeps connection inspection and management separate from ordinary content Read', () => {
        expect(getPermissionOperation('event', 'connections.read')?.contexts).toEqual(['connection']);
        expect(getPermissionOperation('event', 'connections.read')?.informationProjection).toBe('connections');
        expect(getPermissionOperation('event', 'connections.read')?.requiredReads).toEqual([]);
        expect(getPermissionOperation('event', 'connections.manage')?.requiredReads).toEqual([
            {context: 'connection', capabilities: ['connections.read']},
        ]);
    });

    /** Compare information projections and export prerequisite metadata across Event, Activity and Packing. */
    it('separates Event information outputs and keeps export admission independent of actual output reads', () => {
        expect(getPermissionOperation('event', 'event.attendance.read')?.informationProjection).toBe('eventAttendance');
        expect(getPermissionOperation('event', 'event.contacts.read')?.informationProjection).toBe('eventContacts');
        expect(getPermissionOperation('event', 'event.dietary.read')?.informationProjection).toBe('eventDietary');
        expect(getPermissionOperation('packing', 'participants.read')?.informationProjection).toBe('participants');
        expect(getPermissionOperation('event', 'resource.export')?.requiredReads).toEqual([
            {context: 'ordinary', capabilities: ['resource.read']},
        ]);
        expect(getPermissionOperation('activity', 'resource.export')?.requiredReads).toEqual([
            {context: 'ordinary', capabilities: ['resource.read']},
        ]);
        expect(isPermissionCapabilityApplicable('packing', 'resource.export')).toBe(true);
        expect(getPermissionOperation('packing', 'resource.export')).toBeNull();
    });

    /** Keep each embedded Event projection independently inspectable without declaring a retained-own guarantee. */
    it.each(['event.attendance.read', 'event.contacts.read', 'event.dietary.read'] as const)(
        'keeps embedded %s independent of Event page entry and guaranteed own-record reading', capability => {
            const operation = getPermissionOperation('event', capability)!;
            expect(operation.contexts).toContain('sourceInspection');
            expect(operation.requiredReads.filter(requirement => requirement.context === 'sourceInspection')).toEqual([]);
            expect(operation.requiredReads).toContainEqual({context: 'ordinary', capabilities: ['resource.read']});
            expect(operation.contexts).not.toContain('retainedOwn');

            // Retained own logistics/dietary facts use the independently admitted source
            // relationship. Broad Event information permissions cannot gate that own output.
            expect(operation.contexts).not.toContain('access');
            expect(operation.contexts).not.toContain('initialClaim');
        });
});

/** Compare fresh creation drafts with selected finite recipes while retaining unresolved Use choices explicitly. */
describe('approved local creation defaults', () => {

    /**
     * Check audience coverage and selected Allow starters against the authored host fixtures, including
     * unresolved Use.
     */
    it.each(settledPermissionResourceTypes)('covers settled %s starters and exposes unselected semantic-only Use separately', resourceType => {
        const result = createPermissionCreationDefaults(resourceType);
        expect(result.completeness).toBe('partial');
        expect(result.unresolved).toEqual(expectedUnselectedCreationUses[resourceType]
            .map(capability => ({capability, responsibility: 'use'})));
        expect(result.policies.map(policy => policy.target)).toEqual(PERMISSION_AUDIENCES.map(audience => ({kind: 'audience', audience})));

        // Coverage is independent from positive starters: an intentional Inherit must remain
        // distinguishable from a valid shared identity without a selected host Use starter.
        const expectedPairs = getPermissionCapabilities(resourceType).flatMap(capability =>
            PERMISSION_RESPONSIBILITIES.filter(responsibility => responsibility !== 'use'
                || !expectedUnselectedCreationUses[resourceType].includes(capability))
                .map(responsibility => pairKey({capability, responsibility})));
        for (const policy of result.policies) {
            expect(policy.resourceType).toBe(resourceType);
            expect(policy.cells.map(pairKey).sort()).toEqual([...expectedPairs].sort());
            for (const capability of getPermissionCapabilities(resourceType)) {
                if (getPermissionOperation(resourceType, capability)) expect(explicitCell(policy, capability)).toBeDefined();
            }
            if (policy.target.kind !== 'audience') throw new Error('A creation initializer must select an audience.');
            const expected = policy.target.audience === 'profile' ? expectedProfileCreationAllows[resourceType]
                : policy.target.audience === 'everyone' ? ['description.read'] : [];
            const allowed = policy.cells.filter(cell => cell.value === 'allow');
            expect(allowed.map(cell => cell.capability).sort()).toEqual([...expected].sort());
            expect(allowed.every(cell => cell.responsibility === 'use')).toBe(true);
            expect(policy.cells.some(cell => cell.value === 'deny')).toBe(false);
            expect(policy.cells.filter(cell => cell.responsibility !== 'use').every(cell => cell.value === 'inherit')).toBe(true);
            for (const capability of ['resource.header.edit', 'connections.read', 'connections.manage', 'resource.delete'] as const) {
                expect(explicitCell(policy, capability)?.value).toBe('inherit');
            }
        }
    });

    /** Check every Event declaration and responsibility against the selected registration starter. */
    it('starts Event with four audience Use Allows and exposes unselected catalogue pairs', () => {
        const result = createPermissionCreationDefaults('event');
        const expectedPairs = [...eventCapabilities, 'resource.delete' as const].flatMap(capability =>
            (['use', 'share', 'appoint', 'pass'] as const).map(responsibility => pairKey({capability, responsibility})));
        expect(result.completeness).toBe('partial');
        expect(result.unresolved).toEqual(getPermissionPairs('event').filter(pair => !expectedPairs.includes(pairKey(pair))));
        expect(result.unresolved).toContainEqual({capability: 'items.own.manage', responsibility: 'use'});
        expect(result.policies.map(policy => policy.target)).toEqual(PERMISSION_AUDIENCES.map(audience => ({kind: 'audience', audience})));
        for (const policy of result.policies) {
            if (policy.target.kind !== 'audience') throw new Error('An Event creation initializer must select an audience.');
            const allowed = policy.target.audience === 'profile' ? ['resource.read', 'self.contribute']
                : policy.target.audience === 'everyone' ? ['description.read']
                    : policy.target.audience === 'participant' ? ['event.attachments.read'] : [];
            expect(policy.cells.map(pairKey).sort()).toEqual([...expectedPairs].sort());
            for (const cell of policy.cells) {
                expect(cell.value).toBe(cell.responsibility === 'use' && allowed.includes(cell.capability) ? 'allow' : 'inherit');
            }
        }
    });

    it('changes only roster and card Uses when the Event owner explicitly selects the Casual policy draft', () => {
        const base = createPermissionCreationDefaults('event');
        const casual = createPermissionCreationDefaults('event', 'casual');
        const expected = base.policies.map(policy => ({...policy, cells: policy.cells.map(cell => {
            if (policy.target.kind !== 'audience' || cell.responsibility !== 'use') return cell;
            if (policy.target.audience === 'profile'
                && (cell.capability === 'participants.read' || cell.capability === 'event.attachments.read')) {
                return {...cell, value: 'allow'};
            }
            if (policy.target.audience === 'participant' && cell.capability === 'event.attachments.read') {
                return {...cell, value: 'inherit'};
            }
            return cell;
        })}));
        expect(casual).toEqual({...base, policies: expected});
        expect(createPermissionCreationDefaults('event')).toEqual(base);
    });

    /**
     * Mutate one returned draft and request another to require independent target/cell objects and original
     * values.
     */
    it('returns fresh starter policy/target/cell values for independent creation and retry drafts', () => {
        const first = createPermissionCreationDefaults('packing');
        const profile = first.policies.find(policy => policy.target.kind === 'audience' && policy.target.audience === 'profile')!;
        const read = explicitCell(profile, 'resource.read')!;

        // Even an untyped editor which mutates its local starter cannot alter the next
        // creation/recovery input or the static catalogue shared by another request.
        expect(Reflect.set(read, 'value', 'deny')).toBe(true);
        expect(Reflect.set(profile.target, 'audience', 'guest')).toBe(true);
        const second = createPermissionCreationDefaults('packing');
        const next = second.policies.find(policy => policy.target.kind === 'audience' && policy.target.audience === 'profile')!;
        expect(explicitCell(next, 'resource.read')?.value).toBe('allow');
        expect(next).not.toBe(profile);
        expect(explicitCell(next, 'resource.read')).not.toBe(read);
    });
});

/** Separate optional accepted Event pairs from mandatory floors using fresh new-association selections. */
describe('enabled finite new-association inheritance defaults', () => {

    /**
     * Compare each host's inherited selection with the independently authored shared pair set and mandatory
     * exclusions.
     */
    it.each(settledPermissionResourceTypes)('accepts exact current shared Event sources on %s without module proxies', resourceType => {
        const defaults = createPermissionInheritanceDefaults(resourceType);
        const mandatory = [{capability: 'connections.read', responsibility: 'use'},
            {capability: 'connections.manage', responsibility: 'use'}] as const;
        const mandatoryKeys = mandatory.map(pairKey);

        // This oracle is authored from the finite shared contract and independent
        // responsibility choices, not the production catalogue or initializer recipe.
        const capabilities = ['resource.read', 'description.read', 'participants.read', 'assignments.others.manage',
            'resource.title.edit', 'resource.description.edit', 'resource.header.edit', 'resource.archive.manage', 'resource.duplicate',
            resourceType === 'activity' ? 'resource.export' : 'self.contribute'] as const;
        const expected = capabilities.map(capability => ({capability, responsibility: 'use'} as const));

        expect(defaults.resourceType).toBe(resourceType);
        expect(defaults.sourceResourceType).toBe('event');
        expect(defaults.mandatoryPairs).toEqual(mandatory);
        expect(defaults.optionalPairs.map(pairKey).sort()).toEqual(expected.map(pairKey).sort());
        expect(defaults.optionalPairs).toHaveLength(expected.length);
        expect(new Set(defaults.optionalPairs.map(pairKey)).size).toBe(expected.length);
        expect(defaults.optionalPairs.some(pair => mandatoryKeys.includes(pairKey(pair)))).toBe(false);
        for (const pair of [...defaults.optionalPairs, ...defaults.mandatoryPairs]) {
            expect(getPermissionCapability(pair.capability).owner).toBe('common');
            expect(isPermissionCapabilityApplicable('event', pair.capability)).toBe(true);
            expect(isPermissionCapabilityApplicable(resourceType, pair.capability)).toBe(true);
            expect(pair).not.toHaveProperty('value');
        }
        expect(defaults.optionalPairs.every(pair => pair.responsibility === 'use')).toBe(true);
    });

    /**
     * Mutate returned optional/mandatory pairs and require new inheritance and local creation drafts to stay
     * intact.
     */
    it('keeps local policies and independent retry selections isolated from optional deselection', () => {
        const initial = createPermissionInheritanceDefaults('packing');
        const localBefore = createPermissionCreationDefaults('packing');
        expect(Reflect.set(initial.optionalPairs[0]!, 'responsibility', 'pass')).toBe(true);
        expect(Reflect.set(initial.mandatoryPairs[0]!, 'capability', 'resource.read')).toBe(true);
        const next = createPermissionInheritanceDefaults('packing');
        expect(next.optionalPairs[0]).toEqual({capability: 'resource.read', responsibility: 'use'});
        expect(next.mandatoryPairs[0]).toEqual({capability: 'connections.read', responsibility: 'use'});
        expect(next.optionalPairs).not.toBe(initial.optionalPairs);
        expect(next.mandatoryPairs[0]).not.toBe(initial.mandatoryPairs[0]);
        expect(createPermissionCreationDefaults('packing')).toEqual(localBefore);
    });

    /**
     * Reject Event/Survey selectors at the finite new-association recipe boundary without converting existing
     * data.
     */
    it('refuses unsupported new-association hosts instead of treating them as existing-association conversion', () => {
        expect(() => createPermissionInheritanceDefaults('event' as PermissionListPlanResourceType)).toThrow(RangeError);
        expect(() => createPermissionInheritanceDefaults('survey' as PermissionListPlanResourceType)).toThrow(RangeError);
    });
});

/** Prepare complete finite Use tasks within editable selections without mutating the source draft. */
describe('finite manual task presets', () => {

    /** Compare all listed task/host recipes with their independent finite capability expectations. */
    it('keeps every complete approved task definition on every settled host', () => {
        for (const resourceType of settledPermissionResourceTypes) for (const id of presetIds) {
            expect(getPermissionTaskPreset(resourceType, id).capabilities, `${resourceType}/${id}`)
                .toEqual(expectedPermissionPresets[resourceType][id]);
        }
    });

    /** Omit one required Use cell while supplying its Share cell so the fixed task must block without a patch. */
    it('blocks a complete fixed preset when one declared Use cell cannot be edited', () => {
        const draft = createPermissionPolicyFixture('activity', [{capability: 'items.add', responsibility: 'use', value: 'deny'}]);
        const before = structuredClone(draft);
        const result = preparePermissionTaskPreset(draft, 'own-item-authoring', [
            {capability: 'resource.read', responsibility: 'use'},
            {capability: 'description.read', responsibility: 'use'},
            {capability: 'items.add', responsibility: 'use'},
            {capability: 'items.own.manage', responsibility: 'use'},

            // Management of shared-text Read is not its missing ordinary Use cell.
            {capability: 'activity.sharedText.read', responsibility: 'share'},
        ]);
        expect(result).toEqual({status: 'blocked', blocked: [{capability: 'activity.sharedText.read', responsibility: 'use'}]});
        expect('patch' in result).toBe(false);
        expect(draft).toEqual(before);
    });

    /** Apply a prepared reading patch and compare unrelated decisions plus the unchanged source draft. */
    it('sets only declared Use cells and preserves unrelated Deny and management decisions', () => {
        const draft = createPermissionPolicyFixture('packing', [
            {capability: 'resource.read', responsibility: 'use', value: 'deny'},
            {capability: 'resource.read', responsibility: 'share', value: 'deny'},
            {capability: 'items.add', responsibility: 'use', value: 'allow'},
            {capability: 'items.own.manage', responsibility: 'pass', value: 'allow'},
        ]);
        const result = preparePermissionTaskPreset(draft, 'basic-reading', [
            {capability: 'resource.read', responsibility: 'use'}, {capability: 'description.read', responsibility: 'use'},
        ]);
        expect(result.status).toBe('ready');
        if (result.status !== 'ready') throw new Error('The complete editable reading task must be prepared.');
        const next = applyPermissionPolicyPatch(draft, result.patch);
        expect(result.patch.changes).toEqual([
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'description.read', responsibility: 'use', value: 'allow'},
        ]);
        expect(explicitCell(next, 'resource.read', 'share')?.value).toBe('deny');
        expect(explicitCell(next, 'items.add')?.value).toBe('allow');
        expect(explicitCell(next, 'items.own.manage', 'pass')?.value).toBe('allow');
        expect(explicitCell(draft, 'resource.read')?.value).toBe('deny');
    });

    /** Event consumes three finite shared tasks, excluding own-item authoring and protected information additions. */
    it('uses the exact shared Event task presets without expanding their scope', () => {
        expect(() => getPermissionTaskPreset('packing', 'ADMIN' as PermissionTaskPresetId)).toThrow(RangeError);
        expect(getPermissionTaskPreset('event', 'basic-reading').capabilities).toEqual(['resource.read', 'description.read']);
        expect(getPermissionTaskPreset('event', 'self-contribution').capabilities)
            .toEqual(['resource.read', 'description.read', 'self.contribute']);
        expect(getPermissionTaskPreset('event', 'assignment-coordination').capabilities)
            .toEqual(['resource.read', 'description.read', 'participants.read', 'assignments.others.manage']);
        expect(() => getPermissionTaskPreset('event', 'own-item-authoring')).toThrow(RangeError);
    });
});

/** Bound in-memory patches to editable pairs and exact selected policy/resource scope, preserving sparse values. */
describe('scoped bulk and sparse local draft changes', () => {

    /**
     * Prepare a valid shared Event cell independently of absent operation bindings and preserve its other
     * responsibility.
     */
    it('allows a shared Event policy cell even when that host has no current operation binding', () => {
        const draft = createPermissionPolicyFixture('event', [
            {capability: 'items.own.manage', responsibility: 'share', value: 'deny'},
        ]);
        const {patch} = preparePermissionBulkChange(draft, 'use', 'allow', [
            {capability: 'items.own.manage', responsibility: 'use'},
        ]);
        expect(patch.changes).toEqual([{capability: 'items.own.manage', responsibility: 'use', value: 'allow'}]);
        const next = applyPermissionPolicyPatch(draft, patch);
        expect(explicitCell(next, 'items.own.manage')?.value).toBe('allow');
        expect(explicitCell(next, 'items.own.manage', 'share')?.value).toBe('deny');
        expect(getPermissionOperation('event', 'items.own.manage')).toBeNull();
        expect(explicitCell(draft, 'items.own.manage')).toBeUndefined();
    });

    /**
     * Vary the selected value while distinguishing editable Share cells from unrelated Use/Pass and excluded
     * Share.
     */
    it.each(PERMISSION_LOCAL_VALUES)('changes only the chosen editable responsibility to %s', value => {
        const draft = createPermissionPolicyFixture('packing', [
            {capability: 'resource.read', responsibility: 'use', value: 'deny'},
            {capability: 'resource.read', responsibility: 'share', value: 'allow'},
            {capability: 'description.read', responsibility: 'share', value: 'deny'},
            {capability: 'items.add', responsibility: 'share', value: 'allow'},
            {capability: 'items.add', responsibility: 'pass', value: 'deny'},
        ]);
        const {patch, excluded} = preparePermissionBulkChange(draft, 'share', value, [
            {capability: 'resource.read', responsibility: 'share'},
            {capability: 'description.read', responsibility: 'share'},
            {capability: 'items.add', responsibility: 'use'},
        ]);
        expect(patch.changes).toEqual([
            {capability: 'resource.read', responsibility: 'share', value},
            {capability: 'description.read', responsibility: 'share', value},
        ]);
        expect(excluded).toContainEqual({capability: 'items.add', responsibility: 'share'});
        expect(excluded).toHaveLength(getPermissionCapabilities('packing').length - 2);
        const next = applyPermissionPolicyPatch(draft, patch);
        expect(explicitCell(next, 'resource.read')?.value).toBe('deny');
        expect(explicitCell(next, 'items.add', 'share')?.value).toBe('allow');
        expect(explicitCell(next, 'items.add', 'pass')?.value).toBe('deny');
    });

    /** Supply no editable cells to require an empty patch, complete exclusions and an unchanged resulting draft. */
    it('reports all selected-responsibility cells as excluded when none are editable', () => {
        const draft = createPermissionPolicyFixture('drivers');
        const result = preparePermissionBulkChange(draft, 'use', 'deny', []);
        expect(result.patch.changes).toEqual([]);
        expect(result.excluded).toHaveLength(getPermissionCapabilities('drivers').length);
        expect(result.excluded.every(pair => pair.responsibility === 'use')).toBe(true);
        expect(applyPermissionPolicyPatch(draft, result.patch)).toEqual(draft);
    });

    /** Apply explicit Inherit for each supported target kind without erasing its selected policy header. */
    it.each([
        {kind: 'audience', audience: 'profile'},
        {kind: 'personal', profileId: 'profile-a'},
        {kind: 'group', groupId: 'group-a'},
    ] satisfies PermissionPolicyTarget[])('keeps sparse Inherit on the selected $kind policy without erasing its header', target => {
        const draft = createPermissionPolicyFixture('packing', [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'description.read', responsibility: 'use', value: 'deny'},
        ], target);
        const result = applyPermissionPolicyPatch(draft, {resourceType: 'packing', target: {...target},
            changes: [{capability: 'resource.read', responsibility: 'use', value: 'inherit'}]});
        expect(result.target).toEqual(target);
        expect(explicitCell(result, 'resource.read')?.value).toBe('inherit');
        expect(explicitCell(result, 'description.read')?.value).toBe('deny');
        expect(draft.cells[0]?.value).toBe('allow');
    });

    /** Change target or host independently to require scope rejection before any source-draft mutation. */
    it('rejects cross-policy and cross-resource patches without mutating the original draft', () => {
        const draft = createPermissionPolicyFixture('packing', [], {kind: 'personal', profileId: 'profile-a'});
        const changes: PermissionCell[] = [{capability: 'resource.read', responsibility: 'use', value: 'allow'}];
        expect(() => applyPermissionPolicyPatch(draft, {resourceType: 'packing',
            target: {kind: 'personal', profileId: 'profile-b'}, changes})).toThrow(RangeError);
        expect(() => applyPermissionPolicyPatch(draft, {resourceType: 'drivers', target: draft.target, changes})).toThrow(RangeError);
        expect(draft.cells).toEqual([]);
    });

    /** Apply case-equivalent UUID scope while preserving the draft's original identities and source cells. */
    it.each(['personal', 'group'] as const)('compares actual %s and resource UUIDs through the shared identity owner', kind => {
        const resourceId = 'aabbccdd-1234-5678-9012-aabbccddeeff';
        const subjectId = '11223344-aabb-ccdd-eeff-123456789abc';
        const target: PermissionPolicyTarget = kind === 'personal'
            ? {kind, profileId: subjectId} : {kind, groupId: subjectId};
        const changedTarget: PermissionPolicyTarget = kind === 'personal'
            ? {kind, profileId: subjectId.toUpperCase()} : {kind, groupId: subjectId.toUpperCase()};
        const draft = createPermissionPolicyFixture('packing', [], target, resourceId);
        const before = structuredClone(draft);
        const next = applyPermissionPolicyPatch(draft, {resourceType: 'packing', resourceId: resourceId.toUpperCase(),
            target: changedTarget, changes: [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]});
        expect(explicitCell(next, 'resource.read')?.value).toBe('allow');
        expect(next.resourceId).toBe(resourceId);
        expect(next.target).toEqual(target);
        expect(draft).toEqual(before);
    });

    /** Vary opaque subject/root casing to require exact textual scope rather than UUID-style normalization. */
    it('does not case-fold opaque creation-selection text while comparing UUID identities', () => {
        const draft = createPermissionPolicyFixture('packing', [], {kind: 'personal', profileId: 'Profile-A'}, 'Root-A');
        const changes: PermissionCell[] = [{capability: 'resource.read', responsibility: 'use', value: 'allow'}];
        expect(() => applyPermissionPolicyPatch(draft, {resourceType: 'packing', resourceId: 'Root-A',
            target: {kind: 'personal', profileId: 'profile-a'}, changes})).toThrow(RangeError);
        expect(() => applyPermissionPolicyPatch(draft, {resourceType: 'packing', resourceId: 'root-a',
            target: draft.target, changes})).toThrow(RangeError);
    });

    /** Prepare both patch families for an existing root and reject reuse at another root or creation scope. */
    it('binds prepared preset/bulk patches to the exact existing root and keeps creation scope distinct', () => {
        const draft = createPermissionPolicyFixture('packing', [], {kind: 'audience', audience: 'profile'}, 'root-a');
        const editable: PermissionPair[] = [{capability: 'resource.read', responsibility: 'use'},
            {capability: 'description.read', responsibility: 'use'}];
        const task = preparePermissionTaskPreset(draft, 'basic-reading', editable);
        if (task.status !== 'ready') throw new Error('The complete editable reading task must be prepared.');
        const bulk = preparePermissionBulkChange(draft, 'use', 'deny', editable);
        expect(task.patch.resourceId).toBe('root-a');
        expect(bulk.patch.resourceId).toBe('root-a');
        expect(applyPermissionPolicyPatch(draft, task.patch).resourceId).toBe('root-a');
        expect(() => applyPermissionPolicyPatch({...draft, resourceId: 'root-b'}, task.patch)).toThrow(RangeError);
        expect(() => applyPermissionPolicyPatch(createPermissionPolicyFixture(), task.patch)).toThrow(RangeError);
        const creationPatch = preparePermissionBulkChange(createPermissionPolicyFixture(), 'use', 'deny', editable).patch;
        expect(() => applyPermissionPolicyPatch(draft, creationPatch)).toThrow(RangeError);
    });

    /** Reject a contradictory repeated tuple and a foreign-feature pair without partially changing the draft. */
    it('rejects contradictory repeated tuples and inapplicable changes as a whole', () => {
        const draft = createPermissionPolicyFixture();
        expect(() => applyPermissionPolicyPatch(draft, {resourceType: 'packing', target: draft.target, changes: [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'resource.read', responsibility: 'use', value: 'deny'},
        ]})).toThrow(RangeError);
        expect(() => applyPermissionPolicyPatch(draft, {resourceType: 'packing', target: draft.target, changes: [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'activity.sharedText.read', responsibility: 'use', value: 'allow'},
        ]})).toThrow(RangeError);
        expect(draft.cells).toEqual([]);
    });

    /** Apply a common Survey policy patch without requiring or creating a Survey business-operation binding. */
    it('prepares generic Survey policy cells without adopting a creation recipe or business operation', () => {
        const draft = createPermissionPolicyFixture('survey');
        const editable = [{capability: 'resource.read', responsibility: 'use'}] as const;
        const prepared = preparePermissionBulkChange(draft, 'use', 'allow', editable);
        expect(prepared.patch.resourceType).toBe('survey');
        expect(applyPermissionPolicyPatch(draft, prepared.patch).cells).toEqual([
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
        ]);
        expect(getPermissionOperation('survey', 'items.own.manage')).toBeNull();
    });

    /** Submit an empty draft with an unsupported host to require validation before cell iteration. */
    it('rejects an unknown root instead of treating the absence of cells as valid scope', () => {
        const draft = createPermissionPolicyFixture('unknown-host' as PermissionResourceType);
        expect(() => preparePermissionBulkChange(draft, 'use', 'allow', [])).toThrow(RangeError);
        expect(() => applyPermissionPolicyPatch(draft, {resourceType: draft.resourceType, target: draft.target, changes: []})).toThrow(RangeError);
    });

    /** Reject each malformed selected target before preparing any bulk changes, including an empty draft. */
    it.each([
        {kind: 'audience', audience: 'administrators'},
        {kind: 'personal', profileId: ''},
        {kind: 'group', groupId: ''},
        {kind: 'owner'},
    ])('rejects an invalid selected policy without preparing a partial bulk patch: %j', target => {
        const draft = createPermissionPolicyFixture('packing', [], target as PermissionPolicyTarget);
        expect(() => preparePermissionBulkChange(draft, 'use', 'allow', [])).toThrow(RangeError);
        expect(draft.cells).toEqual([]);
    });

    /** Compare an invalid present-empty root with valid undefined creation scope at bulk preparation. */
    it('rejects an empty present root identity while keeping undefined reserved for creation', () => {
        const draft = createPermissionPolicyFixture('packing', [], {kind: 'audience', audience: 'profile'}, '');
        expect(() => preparePermissionBulkChange(draft, 'use', 'allow', [])).toThrow(RangeError);
        expect(preparePermissionBulkChange(createPermissionPolicyFixture(), 'use', 'allow', []).patch.resourceId).toBeUndefined();
    });
});
