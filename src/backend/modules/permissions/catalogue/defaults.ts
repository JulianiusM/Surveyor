/**
 * Owns selected normalized permission starters for creation and new Event associations.
 * Packing, Drivers and Activity recipes state their chosen local audience cells explicitly; Event
 * creation maps the current legacy defaults and retains unresolved cells for the Event rework.
 * Separate inheritance starters distinguish optional accepted pairs from mandatory positive floors.
 * These pure fresh drafts support creation/recovery/Duplicate preparation without evaluating an
 * actor, saving policy or resetting an existing resource/association.
 */

import type {
    PermissionCapabilityId,
    PermissionPair,
    PermissionResourceType,
    PermissionResponsibility,
    PermissionAudienceInitializer,
    PermissionCell,
    PermissionCreationDefaults,
    PermissionInheritanceDefaults,
    PermissionListPlanResourceType,
    PermissionPolicyDraft
} from '../../../../types/server/PermissionTypes';

import {getPermissionPairs, isPermissionPairApplicable} from './catalogue';
import {PERMISSION_AUDIENCES} from './values';
import {isMandatoryPermissionPair} from '../evaluation/resolution';
import {getInitialPerms, hasPerm, PERM} from '../../lib/permissions';

// This explicit starter snapshot preserves the selected coordinator defaults and
// finite common coverage. Reading future catalogue entries must not expand these choices.
const currentSharedCapabilities: readonly PermissionCapabilityId[] = [
    'resource.read', 'description.read', 'participants.read', 'self.contribute', 'items.add',
    'items.title.edit', 'items.description.edit', 'items.remove', 'items.own.manage',
    'assignments.others.manage', 'resource.title.edit', 'resource.description.edit', 'resource.header.edit',
    'resource.archive.manage', 'resource.duplicate', 'resource.export', 'connections.read', 'connections.manage',
];

// These approved recipes select the original four independent cells only. A future
// responsibility can be policy-valid without being silently added to old starters.
const selectedStarterResponsibilities: readonly PermissionResponsibility[] = ['use', 'share', 'appoint', 'pass'];

// These common Use starters have actual selected inputs on all three list/plan hosts.
// Common policy validity alone does not select a starter for an unbound host operation.
const commonCreationUse: readonly PermissionCapabilityId[] = [
    'resource.read', 'description.read', 'participants.read', 'items.add', 'items.title.edit',
    'items.description.edit', 'items.remove', 'items.own.manage', 'assignments.others.manage',
    'resource.title.edit', 'resource.description.edit', 'resource.header.edit', 'resource.archive.manage',
    'resource.duplicate', 'connections.read', 'connections.manage',
];

const moduleCreationCapabilities: Readonly<Partial<Record<PermissionResourceType, readonly PermissionCapabilityId[]>>> = {
    packing: ['packing.items.order', 'packing.items.capacity', 'packing.requiredByAll.edit'],
    drivers: ['drivers.items.order', 'drivers.items.capacity', 'drivers.assignments.ownOffers.manage'],
    activity: ['activity.slots.order', 'activity.slots.capacity', 'activity.slots.times.edit',
        'activity.slots.roles.configure', 'activity.roles.create', 'activity.sharedText.manage',
        'activity.sharedText.edit', 'activity.sharedText.read', 'activity.assignments.own.manage',
        'activity.assignments.ownSlots.manage', 'activity.requirements.manage', 'activity.dates.edit'],
};

const profileReading: readonly PermissionCapabilityId[] = ['resource.read', 'items.own.manage'];
const profileListActions: readonly PermissionCapabilityId[] = ['participants.read', 'self.contribute'];
const profileActivityActions: readonly PermissionCapabilityId[] = [
    'activity.sharedText.read', 'activity.sharedText.edit', 'activity.assignments.own.manage',
    'activity.assignments.ownSlots.manage',
];

// TODO(PERMISSION-EVENT-REWORK-DEFAULTS): replace this provisional mapping when the Event rework selects the
// initial policy and catalogue. Legacy ACCESS_CREATE is retained only in the native mask because it guards no
// Event operation. Attachment-card Use grants neither the child's own Read nor connection authority.
const eventCreationUseByLegacyBit: ReadonlyMap<number, readonly PermissionCapabilityId[]> = new Map([
    [PERM.ACCESS_VIEW, ['resource.read']],
    [PERM.ACCESS_REGISTRATION, ['event.registration.use']],
    [PERM.ACCESS_ITEMS, ['event.attachments.read']],
    [PERM.ACCESS_PARTICIPANTS, ['participants.read', 'event.attendance.read', 'event.contacts.read', 'event.dietary.read']],
]);
const selectedEventCreationUses = new Set<PermissionCapabilityId>([
    'resource.header.edit', 'connections.read', 'connections.manage',
    ...[...eventCreationUseByLegacyBit.values()].flat(),
]);

/**
 * Select the explicitly authored audience Allow recipe for a creation host already admitted by the caller.
 * Event translates actual initial masks. Other selected list/plan hosts share description/profile
 * reading and add only their finite feature-specific actions. Returned capability selections are
 * local initializer inputs rather than effective rights or accepted upstream Event sources.
 */
function creationAllows(resourceType: PermissionResourceType): readonly PermissionAudienceInitializer[] {

    // Legacy Public permissions reached visitors using a Profile. Keep Participation on its own source
    // and read both native defaults from the existing owner so another numeric mask cannot drift here.
    if (resourceType === 'event') {
        const legacy = getInitialPerms('event');
        const sources = [{audience: 'profile', mask: legacy.public}, {audience: 'participant', mask: legacy.participant}] as const;
        return sources.map(({audience, mask}) => ({audience,
            allowedCapabilities: [...eventCreationUseByLegacyBit].flatMap(([bit, capabilities]) => hasPerm(mask ?? 0, bit) ? capabilities : []),
        }));
    }

    // Build a fresh Profile selection so feature-specific additions cannot change the shared starter arrays.
    const profile = [...profileReading];
    if (resourceType === 'activity') {
        profile.push(...profileActivityActions);
    } else {
        profile.push(...profileListActions);
        if (resourceType === 'drivers') profile.push('items.add', 'drivers.assignments.ownOffers.manage');
    }
    return [{audience: 'everyone', allowedCapabilities: ['description.read']},
        {audience: 'profile', allowedCapabilities: profile}];
}

/**
 * Check whether a host/pair has an explicitly selected creation value in the finite starter recipe.
 * Only the original independent responsibilities participate. Event uses the provisional mapping
 * and separately selected Inherit cells; list/plan hosts distinguish shared/feature management coverage from Use
 * coverage. False means unresolved, never an implicit Inherit inferred from broader policy validity.
 */
function knownCreationStarter(resourceType: PermissionResourceType, pair: PermissionPair): boolean {
    if (!selectedStarterResponsibilities.includes(pair.responsibility)) return false;
    if (resourceType === 'event') {
        return pair.responsibility === 'use' && selectedEventCreationUses.has(pair.capability);
    }

    const moduleCapabilities = moduleCreationCapabilities[resourceType];
    if (!moduleCapabilities) return false;

    // Creation selects Inherit independently across the current finite list/plan policy keys,
    // including semantic-only shared cells. They select no unaddressed Event management values.
    if (pair.responsibility !== 'use') {
        return currentSharedCapabilities.includes(pair.capability)
            || moduleCapabilities.includes(pair.capability);
    }

    // Use starter coverage is a separate finite choice, not inferred from management-cell validity.
    if (commonCreationUse.includes(pair.capability) || moduleCapabilities.includes(pair.capability)) {
        return true;
    }
    return resourceType === 'activity' ? pair.capability === 'resource.export' : pair.capability === 'self.contribute';
}

/**
 * Build fresh audience-policy initialization drafts for the supplied resource type.
 * Packing/Drivers/Activity use explicit settled recipes; Event combines its current default mapping,
 * selected Inherit values and unresolved pairs. Unsupported hosts throw RangeError. Each applicable selected cell
 * gets Allow or deliberate Inherit, with omissions tracked separately rather than silently
 * defaulted. The result supports creation/recovery/Duplicate without evaluating or writing policy,
 * and must never reset an existing root's authority.
 */
export function createPermissionCreationDefaults(resourceType: PermissionResourceType): PermissionCreationDefaults {
    const pairs = getPermissionPairs(resourceType);

    // A universal policy identity does not select new module-owned creation behavior.
    // Only the explicitly chosen recipes may initialize saved authority at creation.
    if (resourceType !== 'event' && !moduleCreationCapabilities[resourceType]) {
        throw new RangeError('Permission creation defaults have not been selected for this resource.');
    }
    const allowedByAudience = creationAllows(resourceType);
    const unresolved: PermissionPair[] = [];
    const policies: PermissionPolicyDraft[] = [];

    // Record every unselected pair once, independently of its audience projection. Semantic
    // validity is not authority to initialize new shared cells by analogy with other hosts.
    for (const pair of pairs) if (!knownCreationStarter(resourceType, pair)) unresolved.push({...pair});

    // Dense settled cells distinguish intentional Inherit from unresolved omissions.
    // Every returned array is fresh, so one feature-owned draft cannot alter another starter.
    for (const audience of PERMISSION_AUDIENCES) {
        const allowed = allowedByAudience.find(initializer => initializer.audience === audience)?.allowedCapabilities ?? [];
        const cells: PermissionCell[] = [];
        for (const pair of pairs) {
            if (!knownCreationStarter(resourceType, pair)) continue;
            const value = pair.responsibility === 'use' && allowed.includes(pair.capability) ? 'allow' : 'inherit';
            cells.push({...pair, value});
        }
        policies.push({resourceType, target: {kind: 'audience', audience}, cells});
    }
    return {resourceType, completeness: unresolved.length ? 'partial' : 'complete', policies, unresolved};
}

/**
 * Build the selected finite new-Event-association starter for a Packing, Drivers or Activity host.
 * Other hosts throw RangeError. Only explicit shared pairs/responsibilities enter the recipe,
 * and each must also apply to Event. Optional accepted pairs remain separate from mandatory
 * positive connection floors. Return fresh engineering inputs without evaluating a source,
 * persisting authority or initializing an existing association.
 */
export function createPermissionInheritanceDefaults(resourceType: PermissionListPlanResourceType): PermissionInheritanceDefaults {
    if (resourceType !== 'packing' && resourceType !== 'drivers' && resourceType !== 'activity') {
        throw new RangeError('Event inheritance starters are not defined for this resource.');
    }
    const optionalPairs: PermissionPair[] = [];
    const mandatoryPairs: PermissionPair[] = [];

    // Accept only exact same-identity pairs. Each responsibility is selected independently;
    // an evaluator still needs the current winning Event result and its registration/group/named qualification.
    for (const pair of getPermissionPairs(resourceType)) {
        if (!currentSharedCapabilities.includes(pair.capability) || !selectedStarterResponsibilities.includes(pair.responsibility)) continue;
        if (!isPermissionPairApplicable('event', pair)) throw new RangeError('The inheritance starter contains an unsupported shared capability.');
        if (isMandatoryPermissionPair(pair)) mandatoryPairs.push({...pair});
        else optionalPairs.push({...pair});
    }

    // Required connection inputs remain separate positive-only floors. A local optional
    // deselection cannot suppress them; no grant or persistent policy is written by this helper.
    return {resourceType, sourceResourceType: 'event', optionalPairs, mandatoryPairs};
}
