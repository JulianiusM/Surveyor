import type {
    PermissionAudience,
    PermissionCapabilityDefinition,
    PermissionCapabilityId,
    PermissionContext,
    PermissionLocalValue,
    PermissionOperationDefinition,
    PermissionReadRequirement,
    PermissionResourceType,
    PermissionResponsibility,
} from '../../../types/PermissionPolicyTypes';

// These declarations describe the dormant target model. The active permissionEngine
// still owns mask-based runtime authorization until a separately authorized cutover.
export const PERMISSION_RESPONSIBILITIES = Object.freeze(['use', 'share', 'appoint', 'pass'] as const);
export const PERMISSION_RESOURCE_TYPES = Object.freeze(['packing', 'drivers', 'activity', 'event'] as const);
export const PERMISSION_AUDIENCES = Object.freeze(['everyone', 'profile', 'guest', 'fullAccount', 'participant'] as const satisfies readonly PermissionAudience[]);
export const PERMISSION_LOCAL_VALUES = Object.freeze(['inherit', 'allow', 'deny'] as const satisfies readonly PermissionLocalValue[]);

const roots: readonly PermissionResourceType[] = ['packing', 'drivers', 'activity', 'event'];
const itemRoots: readonly PermissionResourceType[] = ['packing', 'drivers', 'activity'];
const ordinary: readonly PermissionContext[] = ['ordinary'];
const information: readonly PermissionContext[] = ['ordinary', 'sourceInspection', 'retainedOwn'];
const ordinaryRead: readonly PermissionReadRequirement[] = [{context: 'ordinary', capabilities: ['resource.read']}];
const descriptionRead: readonly PermissionReadRequirement[] = [{context: 'ordinary', capabilities: ['resource.read', 'description.read']}];
const sharedTextRead: readonly PermissionReadRequirement[] = [{context: 'ordinary', capabilities: ['resource.read', 'activity.sharedText.read']}];

/** Declare only operations currently interpreted by these hosts; this list never bounds common policy validity. */
function defineOperations(
    resourceTypes: readonly PermissionResourceType[],
    contexts: readonly PermissionContext[],
    requiredReads: readonly PermissionReadRequirement[],
    informationProjection?: PermissionOperationDefinition['informationProjection'],
    requiredRelationship?: PermissionOperationDefinition['requiredRelationship'],
): readonly PermissionOperationDefinition[] {
    // Bind the authored business metadata to these hosts without using it to qualify policy settings.
    return resourceTypes.map(resourceType => ({resourceType, contexts, requiredReads,
        ...(informationProjection ? {informationProjection} : {}),
        ...(requiredRelationship ? {requiredRelationship} : {}),
    }));
}

/** Copy prerequisite collections before publishing a host binding, so shared authored inputs stay private. */
function freezeOperation(operation: PermissionOperationDefinition): PermissionOperationDefinition {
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

/** Publish an immutable semantic definition with separate immutable host-operation bindings. */
function defineCapability(definition: PermissionCapabilityDefinition): PermissionCapabilityDefinition {
    return Object.freeze({...definition, operations: Object.freeze(definition.operations.map(freezeOperation))});
}

/** One finite catalogue: module records and database rows never add keys to it. */
export const PERMISSION_CAPABILITIES = Object.freeze({
    'resource.read': defineCapability({owner: 'common', kind: 'admission',
        label: 'Read resource', help: 'Open this resource as the actual viewer; protected information and actions have separate checks.',
        operations: defineOperations(roots, ordinary, [])}),
    'description.read': defineCapability({owner: 'common', kind: 'information',
        label: 'Read general description', help: 'Read the full general description inside an independently permitted context; this does not open the resource.',
        operations: defineOperations(roots, information, ordinaryRead, 'description')}),
    'participants.read': defineCapability({owner: 'common', kind: 'information',
        label: 'Read participants', help: 'Read local participant relationships; Event attendance, contacts and dietary information remain separate.',
        operations: defineOperations(roots, ['ordinary', 'sourceInspection'], ordinaryRead, 'participants')}),
    'self.contribute': defineCapability({owner: 'common', kind: 'action',
        label: 'Contribute for oneself', help: 'Use the supported self-contribution action at this host with current permission, eligibility and business validation.',
        operations: defineOperations(['packing', 'drivers'], ordinary, ordinaryRead)}),
    'items.add': defineCapability({owner: 'common', kind: 'action',
        label: 'Add items', help: 'Create a complete valid entry; later-field edit rights are separate and Packing needed-by-everyone has its own check.',
        operations: defineOperations(itemRoots, ordinary, ordinaryRead)}),
    'items.title.edit': defineCapability({owner: 'common', kind: 'action',
        label: 'Edit item titles', help: 'Edit stored item titles without changing participant Profile names or other fields.',
        operations: defineOperations(itemRoots, ordinary, ordinaryRead)}),
    'items.description.edit': defineCapability({owner: 'common', kind: 'action',
        label: 'Edit item descriptions', help: 'Edit existing entry descriptions independently of the resource general description.',
        operations: defineOperations(itemRoots, ordinary, ordinaryRead)}),
    'items.remove': defineCapability({owner: 'common', kind: 'action',
        label: 'Remove items', help: 'Remove a whole entry with its existing dependent-record effects; this does not authorize deleting the resource.',
        operations: defineOperations(itemRoots, ordinary, ordinaryRead)}),
    'items.own.manage': defineCapability({owner: 'common', kind: 'action',
        label: 'Manage own items', help: 'Author and remove actually owned entries through finite host alternatives; collection-wide actions and assignment coordination remain separate.',
        operations: defineOperations(itemRoots, ordinary, ordinaryRead, undefined, 'itemOwner')}),
    'assignments.others.manage': defineCapability({owner: 'common', kind: 'action',
        label: 'Manage other people\'s assignments', help: 'Use existing assignment removal; Activity additionally supports current-assignee roles and its recommendation workflow. No new impersonation or transfer is added.',
        operations: defineOperations(itemRoots, ordinary, ordinaryRead)}),
    'resource.title.edit': defineCapability({owner: 'common', kind: 'action',
        label: 'Edit resource title', help: 'Edit the containing resource title, independently of item titles.',
        operations: defineOperations(roots, ordinary, ordinaryRead)}),
    'resource.description.edit': defineCapability({owner: 'common', kind: 'action',
        label: 'Edit general description', help: 'Edit the full readable general description; this does not authorize other metadata.',
        operations: defineOperations(roots, ordinary, descriptionRead)}),
    'resource.header.edit': defineCapability({owner: 'common', kind: 'action',
        label: 'Maintain header image', help: 'Upload, replace or remove the header through the existing guarded file operation.',
        operations: defineOperations(roots, ordinary, ordinaryRead)}),
    'resource.archive.manage': defineCapability({owner: 'common', kind: 'action',
        label: 'Manage archival', help: 'Archive, restore and manage supported independent scheduling; this does not delete records or override parent archival.',
        operations: defineOperations(roots, ordinary, ordinaryRead)}),
    'resource.duplicate': defineCapability({owner: 'common', kind: 'action',
        label: 'Duplicate resource', help: 'Duplicate only readable supported source content through normal full-account destination creation and destination defaults.',
        operations: defineOperations(roots, ordinary, ordinaryRead)}),
    'resource.export': defineCapability({owner: 'common', kind: 'action',
        label: 'Export data', help: 'Export supported current data; each protected output still needs its own Read and the host defines the available format.',
        operations: [...defineOperations(['activity'], ordinary, ordinaryRead),
            ...defineOperations(['event'], ordinary, [...ordinaryRead, {context: 'ordinary', capabilities: ['participants.read']}])]}),
    'connections.read': defineCapability({owner: 'common', kind: 'information',
        label: 'Read Event connections', help: 'Inspect the approved actual title, type, relationship and owner display only; this grants no ordinary content access.',
        operations: defineOperations(roots, ['connection'], [], 'connections')}),
    'connections.manage': defineCapability({owner: 'common', kind: 'action',
        label: 'Manage Event connections', help: 'Use independently authorized attach, replace or unlink operations; required consent and the real association remain source-owned.',
        operations: defineOperations(roots, ['connection'], [{context: 'connection', capabilities: ['connections.read']}])}),
    'packing.items.order': defineCapability({owner: 'packing', kind: 'action',
        label: 'Arrange Packing items', help: 'Reorder the Packing collection; owning its entries does not grant ordering.',
        operations: defineOperations(['packing'], ordinary, ordinaryRead)}),
    'packing.items.capacity': defineCapability({owner: 'packing', kind: 'action',
        label: 'Change Packing item capacity', help: 'Change saved capacity without silently removing assignments.',
        operations: defineOperations(['packing'], ordinary, ordinaryRead)}),
    'packing.requiredByAll.edit': defineCapability({owner: 'packing', kind: 'action',
        label: 'Set needed-by-everyone', help: 'Set or clear needed-by-everyone, including initial true values; item creation and ownership do not bypass this authority.',
        operations: defineOperations(['packing'], ordinary, ordinaryRead)}),
    'drivers.items.order': defineCapability({owner: 'drivers', kind: 'action',
        label: 'Arrange rides', help: 'Reorder offers independently of their ownership and capacities.',
        operations: defineOperations(['drivers'], ordinary, ordinaryRead)}),
    'drivers.items.capacity': defineCapability({owner: 'drivers', kind: 'action',
        label: 'Change ride capacity', help: 'Change saved passenger capacity without removing passengers; provider ownership occupies no passenger place.',
        operations: defineOperations(['drivers'], ordinary, ordinaryRead)}),
    'drivers.assignments.ownOffers.manage': defineCapability({owner: 'drivers', kind: 'action',
        label: 'Manage passengers on own offers', help: 'Remove an existing passenger from an actually owned offer; do not add or transfer another passenger.',
        operations: defineOperations(['drivers'], ordinary, ordinaryRead, undefined, 'offerOwner')}),
    'activity.slots.order': defineCapability({owner: 'activity', kind: 'action',
        label: 'Arrange slots', help: 'Use existing Activity collection ordering with its chronology and saved-position rules.',
        operations: defineOperations(['activity'], ordinary, ordinaryRead)}),
    'activity.slots.capacity': defineCapability({owner: 'activity', kind: 'action',
        label: 'Change slot capacity', help: 'Change saved slot capacity without removing assignments or recalculating recommendations automatically.',
        operations: defineOperations(['activity'], ordinary, ordinaryRead)}),
    'activity.slots.times.edit': defineCapability({owner: 'activity', kind: 'action',
        label: 'Edit slot times', help: 'Edit an existing slot\'s start and end times, independently of whole-plan dates.',
        operations: defineOperations(['activity'], ordinary, ordinaryRead)}),
    'activity.slots.roles.configure': defineCapability({owner: 'activity', kind: 'action',
        label: 'Configure offered slot roles', help: 'Add or remove existing plan roles offered by a slot; creating plan roles and assigning people are separate.',
        operations: defineOperations(['activity'], ordinary, ordinaryRead)}),
    'activity.roles.create': defineCapability({owner: 'activity', kind: 'action',
        label: 'Create plan roles', help: 'Create supported plan-role definitions; this does not configure slots or assign people.',
        operations: defineOperations(['activity'], ordinary, ordinaryRead)}),
    'activity.sharedText.manage': defineCapability({owner: 'activity', kind: 'action',
        label: 'Manage shared-text fields', help: 'Create fields, edit their titles and remove whole fields; existing-content editing is separate.',
        operations: defineOperations(['activity'], ordinary, sharedTextRead)}),
    'activity.sharedText.edit': defineCapability({owner: 'activity', kind: 'action',
        label: 'Edit shared-text contents', help: 'Edit existing readable field contents while preserving unsubmitted titles and values.',
        operations: defineOperations(['activity'], ordinary, sharedTextRead)}),
    'activity.sharedText.read': defineCapability({owner: 'activity', kind: 'information',
        label: 'Read shared-text fields', help: 'Read current field titles and full contents together; denial also hides protected counts, hints and prefill.',
        operations: defineOperations(['activity'], information, ordinaryRead, 'activitySharedText')}),
    'activity.assignments.own.manage': defineCapability({owner: 'activity', kind: 'action',
        label: 'Manage own assignments', help: 'Take or leave a slot through the existing guarded operation; permission is independent of Event registration and the old external-assignee switch.',
        operations: defineOperations(['activity'], ordinary, ordinaryRead)}),
    'activity.assignments.ownSlots.manage': defineCapability({owner: 'activity', kind: 'action',
        label: 'Manage assignments on own slots', help: 'Remove current assignees or change roles among existing same-slot assignees within configured quotas; do not add people or create roles.',
        operations: defineOperations(['activity'], ordinary, ordinaryRead, undefined, 'slotOwner')}),
    'activity.requirements.manage': defineCapability({owner: 'activity', kind: 'action',
        label: 'Manage participation requirements', help: 'Use existing requirement and workload operations; this alone grants no recommendation workspace or raw private inputs.',
        operations: defineOperations(['activity'], ordinary, ordinaryRead)}),
    'activity.dates.edit': defineCapability({owner: 'activity', kind: 'action',
        label: 'Change plan dates', help: 'Change the valid whole-plan date range without excluding, moving or deleting saved slots.',
        operations: defineOperations(['activity'], ordinary, ordinaryRead)}),
    'event.attendance.read': defineCapability({owner: 'event', kind: 'information',
        label: 'Read attendance information', help: 'Read saved arrival/departure and existing date totals in an independently permitted Event or Activity context.',
        operations: defineOperations(['event'], ['ordinary', 'sourceInspection'], ordinaryRead, 'eventAttendance')}),
    'event.contacts.read': defineCapability({owner: 'event', kind: 'information',
        label: 'Read contact information', help: 'Read available account/guest email and contextual names in existing Event and Invoice displays, selectors and search; no mail authority follows.',
        operations: defineOperations(['event'], ['ordinary', 'sourceInspection'], ordinaryRead, 'eventContacts')}),
    'event.dietary.read': defineCapability({owner: 'event', kind: 'information',
        label: 'Read dietary information', help: 'Read saved choices, allergy/comments and existing dietary totals and summaries within a permitted context.',
        operations: defineOperations(['event'], ['ordinary', 'sourceInspection'], ordinaryRead, 'eventDietary')}),
    'event.location.edit': defineCapability({owner: 'event', kind: 'action',
        label: 'Edit Event location', help: 'Edit the existing Event location while retaining current Event validation.',
        operations: defineOperations(['event'], ordinary, ordinaryRead)}),
    'event.dates.edit': defineCapability({owner: 'event', kind: 'action',
        label: 'Edit Event dates', help: 'Edit the paired Event date range under its existing cross-field and registration rules.',
        operations: defineOperations(['event'], ordinary, ordinaryRead)}),
    'event.capacity.edit': defineCapability({owner: 'event', kind: 'action',
        label: 'Edit Event capacity', help: 'Edit maximum participants through the existing Event capacity workflow.',
        operations: defineOperations(['event'], ordinary, ordinaryRead)}),
    'event.registration.use': defineCapability({owner: 'event', kind: 'action',
        label: 'Use Event registration', help: 'Use the existing self-registration workflow with real Profile, dates, capacity and deadline checks.',
        operations: defineOperations(['event'], ordinary, ordinaryRead)}),
    'event.registration.manage': defineCapability({owner: 'event', kind: 'action',
        label: 'Manage registrations', help: 'Use existing registration administration and Event registration-link operations; generic permission links remain separate.',
        operations: defineOperations(['event'], ordinary, ordinaryRead)}),
    'event.admin.access': defineCapability({owner: 'event', kind: 'admission',
        label: 'Open Event administration', help: 'Open the existing Event administration context; this is neither all management powers nor protected ownership.',
        operations: defineOperations(['event'], ordinary, ordinaryRead)}),
    'event.attachments.read': defineCapability({owner: 'event', kind: 'action',
        label: 'Show Event attachment cards', help: 'Show an ordinary child card only with Event Read and that child\'s own Read; coordinator connection inspection is separate.',
        operations: defineOperations(['event'], ordinary, ordinaryRead)}),
});

/** Return policy-valid finite keys, independently of whether this host has an adopted business operation. */
export function getPermissionCapabilities(resourceType: PermissionResourceType): readonly PermissionCapabilityId[] {
    if (!isPermissionResourceType(resourceType)) throw new RangeError('Unknown permission resource type');
    // Common semantics remain valid on every adopted root; specialized definitions stay with their owner.
    return Object.keys(PERMISSION_CAPABILITIES).filter(key => {
        const definition = PERMISSION_CAPABILITIES[key as PermissionCapabilityId];
        return definition.owner === 'common' || definition.owner === resourceType;
    }) as PermissionCapabilityId[];
}

/** Return one immutable definition; unknown runtime input is rejected rather than treated as applicable. */
export function getPermissionCapability(capability: PermissionCapabilityId): PermissionCapabilityDefinition {
    // Object.hasOwn excludes prototype names supplied through untyped callers.
    if (!Object.hasOwn(PERMISSION_CAPABILITIES, capability)) throw new RangeError('Unknown permission capability');
    return PERMISSION_CAPABILITIES[capability];
}

/** Check policy validity; no current operation binding is required for a reusable shared identity. */
export function isPermissionCapabilityApplicable(resourceType: PermissionResourceType, capability: PermissionCapabilityId): boolean {
    if (!isPermissionResourceType(resourceType)) throw new RangeError('Unknown permission resource type');
    const definition = getPermissionCapability(capability);
    return definition.owner === 'common' || definition.owner === resourceType;
}

/** Return the host's adopted operation metadata, or null without changing the capability's policy validity.
 * This is static description, not operation admission, policy evaluation or a source-only Event proxy. */
export function getPermissionOperation(
    resourceType: PermissionResourceType,
    capability: PermissionCapabilityId,
): PermissionOperationDefinition | null {
    if (!isPermissionResourceType(resourceType)) throw new RangeError('Unknown permission resource type');
    return getPermissionCapability(capability).operations.find(operation => operation.resourceType === resourceType) ?? null;
}

/** Recognize only supported target roots; an unsupported resource must not become an empty valid policy. */
export function isPermissionResourceType(value: unknown): value is PermissionResourceType {
    return typeof value === 'string' && PERMISSION_RESOURCE_TYPES.includes(value as PermissionResourceType);
}

/** Select the independent management responsibility needed for a policy-value change. */
export function getPermissionManagementResponsibility(responsibility: PermissionResponsibility): Exclude<PermissionResponsibility, 'use'> {
    // Passing Pass is deliberate but uses the same finite Pass authority; no fifth level is synthesized.
    if (responsibility === 'use') return 'share';
    if (responsibility === 'share') return 'appoint';
    if (responsibility === 'appoint' || responsibility === 'pass') return 'pass';
    throw new RangeError('Unknown permission responsibility');
}
