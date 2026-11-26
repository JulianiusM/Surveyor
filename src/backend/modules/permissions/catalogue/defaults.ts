/**
 * Owns selected normalized permission starters for creation and new Event associations.
 * Each host recipe states its chosen local audience cells explicitly. Event creation uses its
 * finite v054 business declarations. Linked-tool inheritance distinguishes optional accepted
 * pairs from the two mandatory positive floors.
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
    PermissionEventPolicyStarter,
    PermissionInheritanceDefaults,
    PermissionListPlanResourceType,
    PermissionPolicyDraft
} from '../../../../types/server/PermissionTypes';

import {getPermissionCapability, getPermissionOperation, getPermissionPairs} from './catalogue';
import {PERMISSION_AUDIENCES} from './values';
import {isMandatoryPermissionPair} from '../evaluation/resolution';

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

// All four initial values are settled for these twenty-one Event declarations.
// Later catalogue additions remain unresolved until their own starter is selected.
const eventCreationCapabilities = new Set<PermissionCapabilityId>([
    'resource.read', 'description.read', 'participants.read', 'self.contribute', 'assignments.others.manage',
    'resource.title.edit', 'resource.description.edit', 'resource.header.edit', 'resource.archive.manage',
    'resource.duplicate', 'resource.export', 'connections.read', 'connections.manage',
    'event.attendance.read', 'event.contacts.read', 'event.dietary.read', 'event.attachments.read',
    'event.configure', 'event.overbooking.allow', 'event.messages.send', 'event.participation.endCollectively',
]);

// E30-04 selects only these common optional Uses for genuine Event-linked tool creation.
const commonEventToolInheritance: readonly PermissionCapabilityId[] = [
    'resource.read', 'description.read', 'participants.read', 'assignments.others.manage',
    'resource.title.edit', 'resource.description.edit', 'resource.header.edit', 'resource.archive.manage', 'resource.duplicate',
];

/**
 * Select the explicitly authored audience Allow recipe for a creation host already admitted by the caller.
 * Event starts with the selected registration policy. List/plan hosts share description/profile
 * reading and add their finite feature-specific actions. These are local initializer inputs.
 */
function creationAllows(resourceType: PermissionResourceType, eventStarter: PermissionEventPolicyStarter): readonly PermissionAudienceInitializer[] {

    if (resourceType === 'event') {
        const profile: readonly PermissionCapabilityId[] = ['resource.read', 'self.contribute'];
        if (eventStarter === 'casual') {
            return [{audience: 'everyone', allowedCapabilities: ['description.read']},
                {audience: 'profile', allowedCapabilities: [...profile, 'participants.read', 'event.attachments.read']}];
        }
        return [{audience: 'everyone', allowedCapabilities: ['description.read']},
            {audience: 'profile', allowedCapabilities: profile},
            {audience: 'participant', allowedCapabilities: ['event.attachments.read']}];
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
 * Only the original independent responsibilities participate. Event uses its finite declared
 * scope; list/plan hosts distinguish management from Use coverage. False means unresolved.
 */
function knownCreationStarter(resourceType: PermissionResourceType, pair: PermissionPair): boolean {
    if (!selectedStarterResponsibilities.includes(pair.responsibility)) return false;
    if (getPermissionCapability(pair.capability).initialAudienceValue === 'inherit') {
        return getPermissionOperation(resourceType, pair.capability) !== null;
    }
    if (resourceType === 'event') {
        return eventCreationCapabilities.has(pair.capability);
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
 * Each finite starter supplies Allow or deliberate Inherit for its selected pairs. Unselected catalogue
 * pairs remain unresolved. Unsupported hosts throw RangeError. The result supports creation, recovery and
 * Duplicate as fresh drafts without evaluating or writing policy.
 */
export function createPermissionCreationDefaults(resourceType: 'event', eventStarter?: PermissionEventPolicyStarter): PermissionCreationDefaults;
export function createPermissionCreationDefaults(resourceType: PermissionResourceType): PermissionCreationDefaults;
export function createPermissionCreationDefaults(resourceType: PermissionResourceType,
    eventStarter: PermissionEventPolicyStarter = 'registration'): PermissionCreationDefaults {
    if (eventStarter !== 'registration' && (eventStarter !== 'casual' || resourceType !== 'event')) {
        throw new RangeError('Unsupported Event policy starter.');
    }
    const pairs = getPermissionPairs(resourceType);

    // A universal policy identity does not select new module-owned creation behavior.
    // Only the explicitly chosen recipes may initialize saved authority at creation.
    if (resourceType !== 'event' && !moduleCreationCapabilities[resourceType]) {
        throw new RangeError('Permission creation defaults have not been selected for this resource.');
    }
    const allowedByAudience = creationAllows(resourceType, eventStarter);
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
 * Other hosts throw RangeError. Only exact shared Use operations available at both hosts enter
 * the recipe. Optional accepted pairs remain separate from mandatory positive connection floors.
 */
export function createPermissionInheritanceDefaults(resourceType: PermissionListPlanResourceType): PermissionInheritanceDefaults {
    if (resourceType !== 'packing' && resourceType !== 'drivers' && resourceType !== 'activity') {
        throw new RangeError('Event inheritance starters are not defined for this resource.');
    }
    const optionalPairs: PermissionPair[] = [];
    const mandatoryPairs: PermissionPair[] = [];
    const supportedUses = [...commonEventToolInheritance, resourceType === 'activity' ? 'resource.export' : 'self.contribute'];

    // Each pair is selected independently from actual common operations at both hosts.
    for (const pair of getPermissionPairs(resourceType)) {
        const mandatory = isMandatoryPermissionPair(pair);
        if (pair.responsibility !== 'use' || !mandatory && !supportedUses.includes(pair.capability)) continue;
        if (!getPermissionOperation('event', pair.capability) || !getPermissionOperation(resourceType, pair.capability)) {
            throw new RangeError('The inheritance starter contains an unsupported shared capability.');
        }
        (mandatory ? mandatoryPairs : optionalPairs).push({...pair});
    }

    // Required connection inputs remain separate positive-only floors. A local optional
    // deselection cannot suppress them; no grant or persistent policy is written by this helper.
    return {resourceType, sourceResourceType: 'event', optionalPairs, mandatoryPairs};
}
