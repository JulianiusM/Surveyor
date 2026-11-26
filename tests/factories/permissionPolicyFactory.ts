/**
 * Owns independently stated finite permission-initializer and manual-preset expectations plus a detached draft
 * builder.
 * Expected common meanings, deliberately unselected Uses and host-specific starter/preset contents are test evidence,
 * not copied calls to the production initializer.
 * The draft builder clones target/cells without evaluating an actor, reading storage or inferring effective authority.
 * Adding a catalogue entry must not silently expand these deliberate creation or task selections.
 */

import type {PermissionCapabilityId, PermissionPolicyTarget, PermissionResourceType, PermissionCell, PermissionPolicyDraft, PermissionPresetResourceType, PermissionTaskPresetId} from '../../src/types/server/PermissionTypes';

export const settledPermissionResourceTypes = ['packing', 'drivers', 'activity'] as const;

/** Finite shared capability meanings remain independent of current host operations. */
export const expectedCommonPermissionCapabilities = [
    'resource.read', 'description.read', 'participants.read', 'self.contribute', 'items.add', 'items.title.edit',
    'items.description.edit', 'items.remove', 'items.own.manage', 'assignments.others.manage', 'resource.title.edit',
    'resource.description.edit', 'resource.header.edit', 'resource.archive.manage', 'resource.duplicate',
    'resource.export', 'connections.read', 'connections.manage', 'resource.delete',
] as const satisfies readonly PermissionCapabilityId[];

/** Shared policy validity alone selects neither a new host operation nor its creation Use input. */
export const expectedUnselectedCreationUses: Readonly<Record<PermissionPresetResourceType, readonly PermissionCapabilityId[]>> = {
    packing: ['resource.export'],
    drivers: ['resource.export'],
    activity: ['self.contribute'],
};

/** Approved Profile Use starters, independently recorded from the production initializer. */
export const expectedProfileCreationAllows: Readonly<Record<PermissionPresetResourceType, readonly PermissionCapabilityId[]>> = {
    packing: ['resource.read', 'participants.read', 'self.contribute', 'items.own.manage'],
    drivers: ['resource.read', 'participants.read', 'self.contribute', 'items.add', 'items.own.manage',
        'drivers.assignments.ownOffers.manage'],
    activity: ['resource.read', 'items.own.manage', 'activity.sharedText.read', 'activity.sharedText.edit',
        'activity.assignments.own.manage', 'activity.assignments.ownSlots.manage'],
};

/** Finite manual task contents; neither management rights nor unrelated operations are implicit. */
export const expectedPermissionPresets: Readonly<Record<PermissionPresetResourceType,
    Readonly<Record<PermissionTaskPresetId, readonly PermissionCapabilityId[]>>>> = {
    packing: {
        'basic-reading': ['resource.read', 'description.read'],
        'self-contribution': ['resource.read', 'description.read', 'self.contribute'],
        'own-item-authoring': ['resource.read', 'description.read', 'items.add', 'items.own.manage'],
        'assignment-coordination': ['resource.read', 'description.read', 'participants.read', 'assignments.others.manage'],
    },
    drivers: {
        'basic-reading': ['resource.read', 'description.read'],
        'self-contribution': ['resource.read', 'description.read', 'self.contribute'],
        'own-item-authoring': ['resource.read', 'description.read', 'items.add', 'items.own.manage'],
        'assignment-coordination': ['resource.read', 'description.read', 'participants.read', 'assignments.others.manage'],
    },
    activity: {
        'basic-reading': ['resource.read', 'description.read', 'activity.sharedText.read'],
        'self-contribution': ['resource.read', 'description.read', 'activity.sharedText.read', 'activity.assignments.own.manage'],
        'own-item-authoring': ['resource.read', 'description.read', 'activity.sharedText.read', 'items.add', 'items.own.manage'],
        'assignment-coordination': ['resource.read', 'description.read', 'activity.sharedText.read',
            'participants.read', 'assignments.others.manage'],
    },
};

/**
 * Build a detached local policy draft for the supplied resource type, target, cells and optional resource ID.
 * The audience/Profile target and every cell are shallow-cloned so later fixture edits do not mutate the caller's
 * originals.
 * No actor is evaluated, no default or implicit grant is added, and nothing is read from or written to policy storage.
 */
export function createPermissionPolicyFixture(resourceType: PermissionResourceType = 'packing',
    cells: readonly PermissionCell[] = [],
    target: PermissionPolicyTarget = {kind: 'audience', audience: 'profile'}, resourceId?: string): PermissionPolicyDraft {
    return {resourceType, ...(resourceId === undefined ? {} : {resourceId}),
        target: {...target}, cells: cells.map(cell => ({...cell}))};
}
