/**
 * Composes authored permission capabilities and responsibilities with their permanent pair allocations.
 * Policy validity and current feature operations are separate. Retired IDs remain allocated for decoding,
 * and the catalogue builder checks append-only amendments against supplied historical evidence.
 */

import type {
    PermissionCapabilityId,
    PermissionManagementResponsibility,
    PermissionOperationDefinition,
    PermissionPair,
    PermissionResourceType,
    PermissionResponsibility,
    PermissionCatalogue,
    PermissionCatalogueCapability,
    PermissionCatalogueDefinition,
    PermissionCatalogueAllocation,
    PermissionCataloguePair,
    PermissionCatalogueResponsibility,
    PermissionPairLedger,
    PermissionStoredPair
} from '../../../../types/server/PermissionTypes';

import {ENTITIES, isEntityType} from '../../../../common/lib/entityIdentity';
import {isPermissionIdentifier, permissionPairKey} from '../../../../common/lib/permissionIdentifiers';
import {getPermissionCapability, PERMISSION_CAPABILITIES} from './capabilities';
import {PERMISSION_RESPONSIBILITIES, PERMISSION_RESPONSIBILITY_DEFINITIONS} from './values';

export {getPermissionCapability, isPermissionVisibleInEditor, PERMISSION_CAPABILITIES, PERMISSION_CAPABILITY_WORDING} from './capabilities';

/** Permanent pair positions, authored independently for each capability. Append new IDs; never recycle or renumber.
 * A role defined in values.ts becomes valid only for capabilities that explicitly declare its pair here. */
export const PERMISSION_PAIR_IDS = Object.freeze({
    'resource.read': Object.freeze({use: 0, share: 1, appoint: 2, pass: 3}),
    'description.read': Object.freeze({use: 4, share: 5, appoint: 6, pass: 7}),
    'participants.read': Object.freeze({use: 8, share: 9, appoint: 10, pass: 11}),
    'self.contribute': Object.freeze({use: 12, share: 13, appoint: 14, pass: 15}),
    'items.add': Object.freeze({use: 16, share: 17, appoint: 18, pass: 19}),
    'items.title.edit': Object.freeze({use: 20, share: 21, appoint: 22, pass: 23}),
    'items.description.edit': Object.freeze({use: 24, share: 25, appoint: 26, pass: 27}),
    'items.remove': Object.freeze({use: 28, share: 29, appoint: 30, pass: 31}),
    'items.own.manage': Object.freeze({use: 32, share: 33, appoint: 34, pass: 35}),
    'assignments.others.manage': Object.freeze({use: 36, share: 37, appoint: 38, pass: 39}),
    'resource.title.edit': Object.freeze({use: 40, share: 41, appoint: 42, pass: 43}),
    'resource.description.edit': Object.freeze({use: 44, share: 45, appoint: 46, pass: 47}),
    'resource.header.edit': Object.freeze({use: 48, share: 49, appoint: 50, pass: 51}),
    'resource.archive.manage': Object.freeze({use: 52, share: 53, appoint: 54, pass: 55}),
    'resource.duplicate': Object.freeze({use: 56, share: 57, appoint: 58, pass: 59}),
    'resource.export': Object.freeze({use: 60, share: 61, appoint: 62, pass: 63}),
    'connections.read': Object.freeze({use: 64, share: 65, appoint: 66, pass: 67}),
    'connections.manage': Object.freeze({use: 68, share: 69, appoint: 70, pass: 71}),
    'packing.items.order': Object.freeze({use: 72, share: 73, appoint: 74, pass: 75}),
    'packing.items.capacity': Object.freeze({use: 76, share: 77, appoint: 78, pass: 79}),
    'packing.requiredByAll.edit': Object.freeze({use: 80, share: 81, appoint: 82, pass: 83}),
    'drivers.items.order': Object.freeze({use: 84, share: 85, appoint: 86, pass: 87}),
    'drivers.items.capacity': Object.freeze({use: 88, share: 89, appoint: 90, pass: 91}),
    'drivers.assignments.ownOffers.manage': Object.freeze({use: 92, share: 93, appoint: 94, pass: 95}),
    'activity.slots.order': Object.freeze({use: 96, share: 97, appoint: 98, pass: 99}),
    'activity.slots.capacity': Object.freeze({use: 100, share: 101, appoint: 102, pass: 103}),
    'activity.slots.times.edit': Object.freeze({use: 104, share: 105, appoint: 106, pass: 107}),
    'activity.slots.roles.configure': Object.freeze({use: 108, share: 109, appoint: 110, pass: 111}),
    'activity.roles.create': Object.freeze({use: 112, share: 113, appoint: 114, pass: 115}),
    'activity.sharedText.manage': Object.freeze({use: 116, share: 117, appoint: 118, pass: 119}),
    'activity.sharedText.edit': Object.freeze({use: 120, share: 121, appoint: 122, pass: 123}),
    'activity.sharedText.read': Object.freeze({use: 124, share: 125, appoint: 126, pass: 127}),
    'activity.assignments.own.manage': Object.freeze({use: 128, share: 129, appoint: 130, pass: 131}),
    'activity.assignments.ownSlots.manage': Object.freeze({use: 132, share: 133, appoint: 134, pass: 135}),
    'activity.requirements.manage': Object.freeze({use: 136, share: 137, appoint: 138, pass: 139}),
    'activity.dates.edit': Object.freeze({use: 140, share: 141, appoint: 142, pass: 143}),
    'event.attendance.read': Object.freeze({use: 144, share: 145, appoint: 146, pass: 147}),
    'event.contacts.read': Object.freeze({use: 148, share: 149, appoint: 150, pass: 151}),
    'event.dietary.read': Object.freeze({use: 152, share: 153, appoint: 154, pass: 155}),
    'event.attachments.read': Object.freeze({use: 180, share: 181, appoint: 182, pass: 183}),
    'event.configure': Object.freeze({use: 184, share: 185, appoint: 186, pass: 187}),
    'event.overbooking.allow': Object.freeze({use: 188, share: 189, appoint: 190, pass: 191}),
    'event.messages.send': Object.freeze({use: 192, share: 193, appoint: 194, pass: 195}),
    'event.participation.endCollectively': Object.freeze({use: 196, share: 197, appoint: 198, pass: 199}),
    'resource.delete': Object.freeze({use: 200, share: 201, appoint: 202, pass: 203}),
}) satisfies PermissionPairLedger<string, string>;

/**
 * Build immutable normalized-permission lookups from explicit hosts, capabilities, responsibilities and pair allocations.
 * Reject malformed/duplicate identities, unsupported owners/delegation references and invalid or
 * reused permanent IDs. Retired allocations keep their identity/extent but do not become active
 * pairs. Optional previousPairs evidence additionally rejects renumbering and gap reuse. Returned
 * closures expose active applicability, retained decoding identity and delegation metadata without
 * executing business operations, persisting policy or changing active authorization.
 */
export function createPermissionCatalogue<Host extends string, Capability extends string, Responsibility extends string>(
    definition: PermissionCatalogueDefinition<Host, Capability, Responsibility>,
): PermissionCatalogue<Host, Capability, Responsibility> {

    // Admit the host vocabulary before any local capability ownership can refer to it.
    const hosts = new Set(definition.hosts);
    if (hosts.size !== definition.hosts.length || [...hosts].some(host => typeof host !== 'string' || !host.length)) {
        throw new RangeError('Invalid permission catalogue hosts');
    }
    const capabilities = new Map<string, PermissionCatalogueCapability<Host, Capability>>();
    const responsibilities = new Map<string, PermissionCatalogueResponsibility<Responsibility>>();

    // Copy only catalogue facts, so mutation of caller arrays or richer source objects cannot change published identity.
    for (const capability of definition.capabilities) {
        if (!isPermissionIdentifier(capability.id, 'capability') || capabilities.has(capability.id)
            || capability.owner !== 'common' && !hosts.has(capability.owner)) throw new RangeError('Invalid permission catalogue capability');
        capabilities.set(capability.id, Object.freeze({id: capability.id, owner: capability.owner}));
    }

    // Responsibilities have independent symbolic identities and explicit delegation targets.
    for (const responsibility of definition.responsibilities) {
        if (!isPermissionIdentifier(responsibility.id, 'responsibility') || responsibilities.has(responsibility.id)
            || typeof responsibility.meaning !== 'string' || !responsibility.meaning.length) throw new RangeError('Invalid permission catalogue responsibility');
        responsibilities.set(responsibility.id, Object.freeze({id: responsibility.id,
            meaning: responsibility.meaning, management: responsibility.management}));
    }

    // Resolve delegation only after all responsibility declarations exist; no ordering hierarchy is assumed.
    for (const responsibility of responsibilities.values()) {
        if (!responsibilities.has(responsibility.management)) throw new RangeError('Unknown permission management responsibility');
    }

    const byCapability = new Map<string, Map<string, PermissionCataloguePair<Capability, Responsibility>>>();
    const byId = new Map<number, PermissionCataloguePair<Capability, Responsibility>>();
    const allocatedByCapability = new Map<string, Map<string, PermissionCatalogueAllocation>>();
    const allocatedById = new Map<number, PermissionCatalogueAllocation>();

    // Every usable pair has one authored permanent ID; neither array order nor a role cross-product assigns positions.
    for (const pair of definition.pairs) {
        const declared = allocatedByCapability.get(pair.capability);
        const capability = capabilities.get(pair.capability), responsibility = responsibilities.get(pair.responsibility);
        if (!Number.isSafeInteger(pair.id) || pair.id < 0 || pair.id >= Number.MAX_SAFE_INTEGER
            || allocatedById.has(pair.id) || declared?.has(pair.responsibility)
            || !isPermissionIdentifier(pair.capability, 'capability') || !isPermissionIdentifier(pair.responsibility, 'responsibility')
            || pair.retired !== undefined && pair.retired !== true
            || !pair.retired && (!capability || !responsibility)) throw new RangeError('Invalid permission catalogue pair');
        const allocation = Object.freeze({id: pair.id, capability: pair.capability, responsibility: pair.responsibility,
            retired: pair.retired === true});
        allocatedById.set(pair.id, allocation);
        const allocated = declared ?? new Map<string, PermissionCatalogueAllocation>();
        allocated.set(pair.responsibility, allocation);
        allocatedByCapability.set(pair.capability, allocated);

        // Retirement changes current eligibility only. The old identity and physical extent stay allocated.
        if (allocation.retired) continue;
        const captured = Object.freeze({id: pair.id, capability: capability!.id, responsibility: responsibility!.id});
        byId.set(pair.id, captured);
        const selected = byCapability.get(pair.capability) ?? new Map<string, PermissionCataloguePair<Capability, Responsibility>>();
        selected.set(pair.responsibility, captured);
        byCapability.set(pair.capability, selected);
    }
    const pairs = Object.freeze([...byId.values()].sort((left, right) => left.id - right.id));
    const allocatedPairs = Object.freeze([...allocatedById.values()].sort((left, right) => left.id - right.id));
    const capabilityOrder = [...new Set(pairs.map(pair => pair.capability))];
    if (capabilityOrder.length !== capabilities.size) throw new RangeError('Permission capability has no declared pair');

    // Historical comparison is optional input evidence, distinct from building the current static ledger.
    if (definition.previousPairs) {
        const previousIds = new Set<number>();
        const previousTuples = new Set<string>();
        let previousMaximum = -1;

        // An additive amendment retains every old tuple at its old position, including gaps reserved by its highest ID.
        for (const previous of definition.previousPairs) {
            const key = permissionPairKey(previous.capability, previous.responsibility);
            if (previousIds.has(previous.id) || previousTuples.has(key) || allocation(previous.capability, previous.responsibility)?.id !== previous.id) {
                throw new RangeError('Permission catalogue amendment changes a published pair');
            }
            previousIds.add(previous.id);
            previousTuples.add(key);
            previousMaximum = Math.max(previousMaximum, previous.id);
        }
        if (allocatedPairs.some(pair => pair.id <= previousMaximum && !previousIds.has(pair.id))) {
            throw new RangeError('New permission pairs must append permanent IDs');
        }
    }

    const hostCapabilities = new Map<Host, readonly Capability[]>();
    const hostPairs = new Map<Host, readonly PermissionCataloguePair<Capability, Responsibility>[]>();

    // A host gets shared capability pairs and its own local pairs; operation adoption never broadens that set.
    for (const host of hosts) {
        const applicable = Object.freeze(capabilityOrder.filter(id => capabilities.get(id)!.owner === 'common'
            || capabilities.get(id)!.owner === host));
        const accepted = new Set(applicable);
        hostCapabilities.set(host, applicable);
        hostPairs.set(host, Object.freeze(pairs.filter(pair => accepted.has(pair.capability))));
    }

    /**
     * Look up the supplied exact capability/responsibility tuple among this catalogue's active pairs.
     * Return its immutable permanent-ID record or undefined. Retired or undeclared combinations do
     * not revive through this lookup; it does not validate a host, read policy or infer another
     * responsibility by cross-product.
     */
    function pair(capability: string, responsibility: string) {
        return byCapability.get(capability)?.get(responsibility);
    }

    /**
     * Look up the supplied exact tuple in this catalogue's permanent allocation ledger.
     * Return the immutable allocation, including its retired marker, or undefined when never declared.
     * Decoders can retain old identity without treating it as current eligibility or changing stored
     * cells; this lookup performs no host applicability or permission evaluation.
     */
    function allocation(capability: string, responsibility: string) {
        return allocatedByCapability.get(capability)?.get(responsibility);
    }

    /**
     * Return the supplied declared host's immutable active applicable pair list in permanent-ID order.
     * Common capabilities and that host's local capabilities are included; other host-owned pairs
     * remain excluded. Unknown hosts throw RangeError instead of borrowing a scope. The returned
     * list describes policy validity, independently of adopted operations or current actor grants.
     */
    function pairsFor(host: Host) {
        if (!hosts.has(host)) throw new RangeError('Unknown permission resource type');
        return hostPairs.get(host)!;
    }

    /**
     * Return the supplied declared host's immutable capability identities in their permanent pair order.
     * Only shared and host-owned active capabilities are included. Unknown hosts throw RangeError;
     * the result does not require an adopted operation at that host and does not authorize a read,
     * action or management cell for an actual recipient.
     */
    function capabilitiesFor(host: Host) {
        if (!hosts.has(host)) throw new RangeError('Unknown permission resource type');
        return hostCapabilities.get(host)!;
    }

    /**
     * Interpret supplied persisted tuple selections against this catalogue's retained allocation ledger.
     * The host is validated first; nonarray input throws TypeError, and unknown/duplicate allocations
     * or out-of-scope active pairs throw RangeError. Known retired tuples are omitted without
     * resurrecting authority or rewriting storage. Return an immutable active selection preserving
     * the input order rather than silently accepting malformed retained evidence.
     */
    function storedPairs(host: Host, values: readonly PermissionStoredPair[]) {

        // Admit the host/input container first, then distinguish retained allocation from active applicability.
        const applicable = new Set(capabilitiesFor(host));
        if (!Array.isArray(values)) throw new TypeError('Invalid stored permission selection');
        const selected: PermissionCataloguePair<Capability, Responsibility>[] = [];
        const seen = new Set<number>();
        for (const value of values) {
            const capability = value?.capability, responsibility = value?.responsibility;
            const allocated = value && allocation(capability, responsibility);
            if (!allocated || seen.has(allocated.id)) throw new RangeError('Invalid stored permission selection');
            seen.add(allocated.id);
            if (allocated.retired) continue;

            // A retired allocation contributes no current cell; a live foreign-host cell is malformed evidence.
            const active = pair(capability, responsibility)!;
            if (!applicable.has(active.capability)) throw new RangeError('Invalid stored permission selection');
            selected.push(active);
        }
        return Object.freeze(selected);
    }

    /**
     * Resolve the supplied declared responsibility's explicit management responsibility in this catalogue.
     * Unknown values throw RangeError. The returned symbolic identity comes from authored delegation
     * metadata rather than a numeric rank or implied hierarchy; the lookup itself grants no ability
     * to change another subject's policy.
     */
    function management(responsibility: Responsibility): Responsibility {
        const value = responsibilities.get(responsibility);
        if (!value) throw new RangeError('Unknown permission responsibility');
        return value.management;
    }
    return Object.freeze({pairs, allocatedPairs, bitLength: allocatedPairs.length ? allocatedPairs[allocatedPairs.length - 1]!.id + 1 : 0,
        pair, allocation, pairsFor, capabilitiesFor, storedPairs, management});
}

export const PERMISSION_CATALOGUE = createPermissionCatalogue({
    hosts: Object.values(ENTITIES),
    capabilities: Object.entries(PERMISSION_CAPABILITIES).map(([id, definition]) => ({id: id as PermissionCapabilityId, owner: definition.owner})),
    responsibilities: PERMISSION_RESPONSIBILITIES.map(id => ({id, ...PERMISSION_RESPONSIBILITY_DEFINITIONS[id]})),
    pairs: Object.entries(PERMISSION_PAIR_IDS).flatMap(([capability, responsibilities]) => Object.entries(responsibilities)
        .map(([responsibility, value]) => ({...(typeof value === 'number' ? {id: value} : value), capability, responsibility}))),
});

const applicablePolicyPairs = new Map(Object.values(ENTITIES).map(host => [host,
    Object.freeze(PERMISSION_CATALOGUE.pairsFor(host).map(({capability, responsibility}) => Object.freeze({capability, responsibility}))),
] as const));

/**
 * Return one declared resource type's immutable applicable normalized pairs in permanent-ID order.
 * Unknown runtime hosts throw RangeError. This prebuilt projection omits allocation IDs while
 * retaining exact capability/responsibility identity; policy validity remains separate from
 * business-operation adoption, creation defaults and an actual actor's effective rights.
 */
export function getPermissionPairs(resourceType: PermissionResourceType): readonly PermissionPair[] {
    const pairs = applicablePolicyPairs.get(resourceType);
    if (!pairs) throw new RangeError('Unknown permission resource type');
    return pairs;
}

/**
 * Interpret supplied persisted pairs for a resource type through the one historical allocation ledger.
 * Unknown/duplicate tuples and currently out-of-scope active pairs remain errors, while explicitly
 * retired allocations are omitted. Return frozen exact tuple projections without IDs, preserving
 * selection order and stored bytes. This does not compile, activate or mutate a policy.
 */
export function readStoredPermissionPairs(resourceType: PermissionResourceType, pairs: readonly PermissionStoredPair[]): readonly PermissionPair[] {
    return Object.freeze(PERMISSION_CATALOGUE.storedPairs(resourceType, pairs)
        .map(({capability, responsibility}) => Object.freeze({capability, responsibility})));
}

/**
 * Test whether a pair is currently declared and policy-valid at the supplied resource type.
 * Host/capability admission may throw RangeError for unknown identities; an undeclared responsibility
 * combination returns false rather than becoming valid through a role cross-product. No adopted
 * operation or current actor result is required for shared policy validity.
 */
export function isPermissionPairApplicable(resourceType: PermissionResourceType, pair: PermissionPair): boolean {
    return isPermissionCapabilityApplicable(resourceType, pair.capability)
        && PERMISSION_CATALOGUE.pair(pair.capability, pair.responsibility) !== undefined;
}

/**
 * Return the immutable active capability vocabulary policy-valid for the supplied resource type.
 * The catalogue includes common identities and that host's local meanings in permanent pair order,
 * rejecting unknown hosts. This says nothing about an adopted business operation, selected starter
 * or recipient grant and does not change any stored permission definition.
 */
export function getPermissionCapabilities(resourceType: PermissionResourceType): readonly PermissionCapabilityId[] {
    return PERMISSION_CATALOGUE.capabilitiesFor(resourceType);
}

/**
 * Check whether a declared capability is shared or owned by the supplied known resource type.
 * Unknown hosts or capability identities throw RangeError. A shared identity stays policy-valid
 * even when no operation is adopted at this host; the result neither selects a default value
 * nor grants authority to exercise or manage that capability.
 */
export function isPermissionCapabilityApplicable(resourceType: PermissionResourceType, capability: PermissionCapabilityId): boolean {
    if (!isEntityType(resourceType)) throw new RangeError('Unknown permission resource type');
    const definition = getPermissionCapability(capability);
    return definition.owner === 'common' || definition.owner === resourceType;
}

/**
 * Return a capability's explicitly adopted operation metadata for the supplied known host, or null.
 * Unknown host/capability identities throw RangeError. Missing adoption leaves policy validity
 * unchanged rather than borrowing an Event operation or another feature's behavior. This static
 * lookup performs no admission, prerequisite read, relationship check or policy evaluation.
 */
export function getPermissionOperation(
    resourceType: PermissionResourceType,
    capability: PermissionCapabilityId,
): PermissionOperationDefinition | null {
    if (!isEntityType(resourceType)) throw new RangeError('Unknown permission resource type');
    return getPermissionCapability(capability).operations.find(operation => operation.resourceType === resourceType) ?? null;
}

/**
 * Select the authored independent responsibility needed to change a cell of the supplied responsibility.
 * The catalogue rejects unknown values and returns its explicit management mapping, including
 * self-management where declared. This selects a required policy key; it does not evaluate
 * whether an acting subject actually holds that management authority.
 */
export function getPermissionManagementResponsibility(responsibility: PermissionResponsibility): PermissionManagementResponsibility {
    return PERMISSION_CATALOGUE.management(responsibility) as PermissionManagementResponsibility;
}
