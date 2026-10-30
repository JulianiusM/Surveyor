import type {PermissionCapabilityId, PermissionPolicyTarget, PermissionResourceType} from '../../src/types/PermissionPolicyTypes';
import type {PermissionCell, PermissionPolicyDraft, PermissionPresetResourceType,
    PermissionTaskPresetId} from '../../src/types/PermissionDraftTypes';

export const settledPermissionResourceTypes = ['packing', 'drivers', 'activity'] as const;

/** Exact shared meanings from EC01 and the finite shared contract, independent of host operations. */
export const expectedCommonPermissionCapabilities = [
    'resource.read', 'description.read', 'participants.read', 'self.contribute', 'items.add', 'items.title.edit',
    'items.description.edit', 'items.remove', 'items.own.manage', 'assignments.others.manage', 'resource.title.edit',
    'resource.description.edit', 'resource.header.edit', 'resource.archive.manage', 'resource.duplicate',
    'resource.export', 'connections.read', 'connections.manage',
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

/** Build one local policy without an actor, evaluator, database or implied effective authority. */
export function createPermissionPolicyFixture(resourceType: PermissionResourceType = 'packing',
    cells: readonly PermissionCell[] = [],
    target: PermissionPolicyTarget = {kind: 'audience', audience: 'profile'}, resourceId?: string): PermissionPolicyDraft {
    return {resourceType, ...(resourceId === undefined ? {} : {resourceId}),
        target: {...target}, cells: cells.map(cell => ({...cell}))};
}
