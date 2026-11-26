/** Owns the authored permission capabilities, host operations and editor wording declarations. */

import type {
    PermissionAuthoredCapabilityDefinition,
    PermissionAuthoredOperationDefinition,
    PermissionAuthoredReadRequirement,
    PermissionCapabilityDefinition,
    PermissionCapabilityId,
    PermissionCapabilityWordingOverrides,
    PermissionContext,
    PermissionOperationDefinition,
    PermissionResourceType,
} from '../../../../types/server/PermissionTypes';

// These finite bindings describe only operations actually traced at the present hosts.
// They neither define resource identity nor limit the common policy model to these hosts.
const adoptedRootOperations: readonly PermissionResourceType[] = ['packing', 'drivers', 'activity', 'event'];
const adoptedItemOperations: readonly PermissionResourceType[] = ['packing', 'drivers', 'activity'];
const ordinary: readonly PermissionContext[] = ['ordinary'];
const information: readonly PermissionContext[] = ['ordinary', 'sourceInspection', 'retainedOwn'];
const ordinaryRead = [{context: 'ordinary', capabilities: ['resource.read']}] as const satisfies readonly PermissionAuthoredReadRequirement<string>[];
const descriptionRead = [{context: 'ordinary', capabilities: ['resource.read', 'description.read']}] as const satisfies readonly PermissionAuthoredReadRequirement<string>[];
const sharedTextRead = [{context: 'ordinary', capabilities: ['resource.read', 'activity.sharedText.read']}] as const satisfies readonly PermissionAuthoredReadRequirement<string>[];

/**
 * Bind the supplied finite hosts to authored contexts, prerequisite reads and optional projection/relationship metadata.
 * Return one plain operation record per resourceTypes entry, preserving input order and shared
 * authored collections for later freezing. This describes traced business operations only; it
 * neither limits common policy validity nor evaluates any actor or current resource state.
 */
function defineOperations<Read extends string = never>(
    resourceTypes: readonly PermissionResourceType[],
    contexts: readonly PermissionContext[],
    requiredReads: readonly PermissionAuthoredReadRequirement<Read>[],
    details: Pick<PermissionOperationDefinition, 'informationProjection' | 'requiredActor' | 'requiredRelationship'> = {},
): readonly PermissionAuthoredOperationDefinition<Read>[] {

    // Bind the authored business metadata to these hosts without using it to qualify policy settings.
    return resourceTypes.map(resourceType => ({resourceType, contexts, requiredReads, ...details}));
}

/**
 * Publish one host-operation definition with detached frozen prerequisite and context collections.
 * The supplied operation's nested required-read capability arrays are copied before freezing,
 * preventing a shared authored array from mutating published metadata. Returns a new frozen
 * record without adding applicability, authorization or runtime source evidence.
 */
function freezeOperation<Read extends string>(operation: PermissionAuthoredOperationDefinition<Read>): PermissionAuthoredOperationDefinition<Read> {

    // Copy every nested Read list before freezing the host's published metadata.
    const requiredReads = operation.requiredReads.map(requirement => Object.freeze({...requirement,
        capabilities: Object.freeze([...requirement.capabilities]),
    }));

    // Contexts and prerequisite collections cannot be changed through the shared definition.
    return Object.freeze({...operation,
        contexts: Object.freeze([...operation.contexts]),
        requiredReads: Object.freeze(requiredReads),
    });
}

/**
 * Publish the supplied capability's semantic metadata with immutable host-operation bindings.
 * Each operation passes through the detached nested-freezing owner before the array and outer
 * definition are frozen. The returned object retains the authored meaning/kind/owner rather
 * than deriving policy validity or current grants from its operation list.
 */
function defineCapability<Kind extends PermissionCapabilityDefinition['kind'], Read extends string = never>(
    definition: PermissionAuthoredCapabilityDefinition<Kind, Read>,
): PermissionAuthoredCapabilityDefinition<Kind, Read> {
    return Object.freeze({...definition, operations: Object.freeze(definition.operations.map(freezeOperation))});
}

/** One finite catalogue: module records and database rows never add keys to it. */
export const PERMISSION_CAPABILITIES = Object.freeze({
    'resource.read': defineCapability({owner: 'common', kind: 'admission',
        operations: defineOperations(adoptedRootOperations, ordinary, [])}),
    'description.read': defineCapability({owner: 'common', kind: 'information',
        operations: defineOperations(adoptedRootOperations, information, ordinaryRead, {informationProjection: 'description'})}),
    'participants.read': defineCapability({owner: 'common', kind: 'information',
        operations: defineOperations(adoptedRootOperations, ['ordinary', 'sourceInspection'], ordinaryRead, {informationProjection: 'participants'})}),
    'self.contribute': defineCapability({owner: 'common', kind: 'action',
        operations: defineOperations(['packing', 'drivers', 'event'], ordinary, ordinaryRead, {requiredActor: 'profile'})}),
    'items.add': defineCapability({owner: 'common', kind: 'action',
        operations: defineOperations(adoptedItemOperations, ordinary, ordinaryRead, {requiredActor: 'profile'})}),
    'items.title.edit': defineCapability({owner: 'common', kind: 'action',
        operations: defineOperations(adoptedItemOperations, ordinary, ordinaryRead)}),
    'items.description.edit': defineCapability({owner: 'common', kind: 'action',
        operations: defineOperations(adoptedItemOperations, ordinary, ordinaryRead)}),
    'items.remove': defineCapability({owner: 'common', kind: 'action',
        operations: defineOperations(adoptedItemOperations, ordinary, ordinaryRead)}),
    'items.own.manage': defineCapability({owner: 'common', kind: 'action',
        operations: defineOperations(adoptedItemOperations, ordinary, ordinaryRead, {requiredActor: 'profile', requiredRelationship: 'itemOwner'})}),
    'assignments.others.manage': defineCapability({owner: 'common', kind: 'action',
        operations: defineOperations(adoptedRootOperations, ordinary, ordinaryRead)}),
    'resource.title.edit': defineCapability({owner: 'common', kind: 'action',
        operations: defineOperations(adoptedRootOperations, ordinary, ordinaryRead)}),
    'resource.description.edit': defineCapability({owner: 'common', kind: 'action',
        operations: defineOperations(adoptedRootOperations, ordinary, descriptionRead)}),
    'resource.header.edit': defineCapability({owner: 'common', kind: 'action',
        operations: defineOperations(adoptedRootOperations, ordinary, ordinaryRead)}),
    'resource.archive.manage': defineCapability({owner: 'common', kind: 'action',
        operations: defineOperations(adoptedRootOperations, ordinary, ordinaryRead)}),
    'resource.delete': defineCapability({owner: 'common', kind: 'action', initialAudienceValue: 'inherit',
        operations: defineOperations(adoptedRootOperations, ordinary, ordinaryRead, {requiredActor: 'profile'})}),
    'resource.duplicate': defineCapability({owner: 'common', kind: 'action',
        operations: defineOperations(adoptedRootOperations, ordinary, ordinaryRead, {requiredActor: 'fullAccount'})}),
    'resource.export': defineCapability({owner: 'common', kind: 'action',
        operations: defineOperations(['activity', 'event'], ordinary, ordinaryRead)}),
    'connections.read': defineCapability({owner: 'common', kind: 'information',
        operations: defineOperations(adoptedRootOperations, ['connection'], [], {informationProjection: 'connections'})}),
    'connections.manage': defineCapability({owner: 'common', kind: 'action',
        operations: defineOperations(adoptedRootOperations, ['connection'], [{context: 'connection', capabilities: ['connections.read']}] as const)}),
    'packing.items.order': defineCapability({owner: 'packing', kind: 'action',
        operations: defineOperations(['packing'], ordinary, ordinaryRead)}),
    'packing.items.capacity': defineCapability({owner: 'packing', kind: 'action',
        operations: defineOperations(['packing'], ordinary, ordinaryRead)}),
    'packing.requiredByAll.edit': defineCapability({owner: 'packing', kind: 'action',
        operations: defineOperations(['packing'], ordinary, ordinaryRead)}),
    'drivers.items.order': defineCapability({owner: 'drivers', kind: 'action',
        operations: defineOperations(['drivers'], ordinary, ordinaryRead)}),
    'drivers.items.capacity': defineCapability({owner: 'drivers', kind: 'action',
        operations: defineOperations(['drivers'], ordinary, ordinaryRead)}),
    'drivers.assignments.ownOffers.manage': defineCapability({owner: 'drivers', kind: 'action',
        operations: defineOperations(['drivers'], ordinary, ordinaryRead, {requiredActor: 'profile', requiredRelationship: 'offerOwner'})}),
    'activity.slots.order': defineCapability({owner: 'activity', kind: 'action',
        operations: defineOperations(['activity'], ordinary, ordinaryRead)}),
    'activity.slots.capacity': defineCapability({owner: 'activity', kind: 'action',
        operations: defineOperations(['activity'], ordinary, ordinaryRead)}),
    'activity.slots.times.edit': defineCapability({owner: 'activity', kind: 'action',
        operations: defineOperations(['activity'], ordinary, ordinaryRead)}),
    'activity.slots.roles.configure': defineCapability({owner: 'activity', kind: 'action',
        operations: defineOperations(['activity'], ordinary, ordinaryRead)}),
    'activity.roles.create': defineCapability({owner: 'activity', kind: 'action',
        operations: defineOperations(['activity'], ordinary, ordinaryRead)}),
    'activity.sharedText.manage': defineCapability({owner: 'activity', kind: 'action',
        operations: defineOperations(['activity'], ordinary, sharedTextRead)}),
    'activity.sharedText.edit': defineCapability({owner: 'activity', kind: 'action',
        operations: defineOperations(['activity'], ordinary, sharedTextRead)}),
    'activity.sharedText.read': defineCapability({owner: 'activity', kind: 'information',
        operations: defineOperations(['activity'], information, ordinaryRead, {informationProjection: 'activitySharedText'})}),
    'activity.assignments.own.manage': defineCapability({owner: 'activity', kind: 'action',
        operations: defineOperations(['activity'], ordinary, ordinaryRead, {requiredActor: 'profile'})}),
    'activity.assignments.ownSlots.manage': defineCapability({owner: 'activity', kind: 'action',
        operations: defineOperations(['activity'], ordinary, ordinaryRead, {requiredActor: 'profile', requiredRelationship: 'slotOwner'})}),
    'activity.requirements.manage': defineCapability({owner: 'activity', kind: 'action',
        operations: defineOperations(['activity'], ordinary, ordinaryRead)}),
    'activity.dates.edit': defineCapability({owner: 'activity', kind: 'action',
        operations: defineOperations(['activity'], ordinary, ordinaryRead)}),
    'event.attendance.read': defineCapability({owner: 'event', kind: 'information',
        operations: defineOperations(['event'], ['ordinary', 'sourceInspection'], ordinaryRead, {informationProjection: 'eventAttendance'})}),
    'event.contacts.read': defineCapability({owner: 'event', kind: 'information',
        operations: defineOperations(['event'], ['ordinary', 'sourceInspection'], ordinaryRead, {informationProjection: 'eventContacts'})}),
    'event.dietary.read': defineCapability({owner: 'event', kind: 'information',
        operations: defineOperations(['event'], ['ordinary', 'sourceInspection'], ordinaryRead, {informationProjection: 'eventDietary'})}),
    'event.attachments.read': defineCapability({owner: 'event', kind: 'information',
        operations: defineOperations(['event'], ordinary, ordinaryRead)}),
    'event.configure': defineCapability({owner: 'event', kind: 'action',
        operations: defineOperations(['event'], ordinary, ordinaryRead)}),
    'event.overbooking.allow': defineCapability({owner: 'event', kind: 'action',
        operations: []}),
    'event.messages.send': defineCapability({owner: 'event', kind: 'action',
        operations: defineOperations(['event'], ordinary, ordinaryRead, {requiredActor: 'profile'})}),
    'event.participation.endCollectively': defineCapability({owner: 'event', kind: 'action',
        operations: defineOperations(['event'], ordinary, ordinaryRead)}),
});

/** Feature wording can override either field. Other contexts use the capability's default translation. */
export const PERMISSION_CAPABILITY_WORDING = {
    packing: {
        'self.contribute': {label: 'permissions.capabilityOverrides.packing.self.contribute.label',
            help: 'permissions.capabilityOverrides.packing.self.contribute.help'},
    },
    drivers: {
        'self.contribute': {label: 'permissions.capabilityOverrides.drivers.self.contribute.label',
            help: 'permissions.capabilityOverrides.drivers.self.contribute.help'},
    },
    event: {
        'self.contribute': {label: 'permissions.capabilityOverrides.event.self.contribute.label',
            help: 'permissions.capabilityOverrides.event.self.contribute.help'},
        'assignments.others.manage': {help: 'permissions.capabilityOverrides.event.assignments.others.manage.help'},
    },
} as const satisfies PermissionCapabilityWordingOverrides;

/**
 * Return the immutable semantic/operation definition for one exact declared capability identity.
 * Own-key membership rejects unknown strings and prototype names with RangeError before lookup.
 * The definition carries authored meaning rather than current policy/source facts; callers must
 * separately decide applicability, operation admission and effective rights.
 */
export function getPermissionCapability(capability: PermissionCapabilityId): PermissionCapabilityDefinition {

    // Object.hasOwn excludes prototype names supplied through untyped callers.
    if (!Object.hasOwn(PERMISSION_CAPABILITIES, capability)) throw new RangeError('Unknown permission capability');
    return PERMISSION_CAPABILITIES[capability];
}

/** Editor hosts with explicit approval to keep their full applicable catalogue. */
export const PERMISSION_EDITOR_VISIBILITY_EXCEPTIONS = Object.freeze(['event'] as const);

/** Select visible editor choices for a declared host without changing valid policies or operation admission. */
export function isPermissionVisibleInEditor(resourceType: PermissionResourceType, capability: PermissionCapabilityId): boolean {
    const {owner} = getPermissionCapability(capability);
    if (owner !== 'common' && owner !== resourceType) return false;

    if (owner === resourceType || PERMISSION_EDITOR_VISIBILITY_EXCEPTIONS.some(host => host === resourceType)) return true;

    // A shared capability is used here when a local operation exercises it or needs it as a prerequisite.
    const definitions: Readonly<Record<string, PermissionCapabilityDefinition>> = PERMISSION_CAPABILITIES;
    return Object.entries(definitions).some(([candidate, definition]) => {

        // Only operations the catalogue assigns to this host can make a shared choice useful here.
        if (definition.owner !== 'common' && definition.owner !== resourceType) return false;
        const operation = definition.operations.find(operation => operation.resourceType === resourceType);
        return operation !== undefined && (candidate === capability
            || operation.requiredReads.some(requirement => requirement.capabilities.some(read => read === capability)));
    });
}
