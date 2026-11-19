/**
 * Owns normalized permission capability meanings, permanent pair allocations and explicit host-operation metadata.
 * The immutable catalogue separates policy-valid common/host identities from the finite operations
 * actually traced at each host. Permanent IDs retain retired allocations for decoding, while a
 * generic builder can validate append-only amendments against supplied historical evidence.
 * Compilers, prepared readers, editors and generated labels consume these facts; the active legacy
 * permission engine remains responsible for runtime grants until a separately authorized cutover.
 */

import type {
    PermissionCapabilityDefinition,
    PermissionAuthoredCapabilityDefinition,
    PermissionAuthoredOperationDefinition,
    PermissionCapabilityId,
    PermissionContext,
    PermissionManagementResponsibility,
    PermissionOperationDefinition,
    PermissionPair,
    PermissionAuthoredReadRequirement,
    PermissionResourceType,
    PermissionResponsibility,
    PermissionCatalogue,
    PermissionCatalogueCapability,
    PermissionCatalogueDefinition,
    PermissionCatalogueAllocation,
    PermissionCataloguePair,
    PermissionCatalogueResponsibility,
    PermissionPairLedger,
    PermissionPairLedgerValue,
    PermissionStoredPair
} from '../../../../types/server/PermissionTypes';

import {ENTITIES, isEntityType} from '../../../../common/lib/entityIdentity';
import {PERMISSION_RESPONSIBILITIES, PERMISSION_RESPONSIBILITY_DEFINITIONS} from './values';
import {isPermissionIdentifier, permissionPairKey} from '../../../../common/lib/permissionIdentifiers';

// These declarations describe the dormant target model. The active evaluator under legacy/
// still owns mask-based runtime authorization until a separately authorized cutover.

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
        label: 'Read resource', help: 'Open this resource as the actual viewer; protected information and actions have separate checks.',
        operations: defineOperations(adoptedRootOperations, ordinary, [])}),
    'description.read': defineCapability({owner: 'common', kind: 'information',
        label: 'Read general description', help: 'Read the full general description inside an independently permitted context; this does not open the resource.',
        operations: defineOperations(adoptedRootOperations, information, ordinaryRead, {informationProjection: 'description'})}),
    'participants.read': defineCapability({owner: 'common', kind: 'information',
        label: 'Read participants', help: 'Read local participant relationships; Event attendance, contacts and dietary information remain separate.',
        operations: defineOperations(adoptedRootOperations, ['ordinary', 'sourceInspection'], ordinaryRead, {informationProjection: 'participants'})}),
    'self.contribute': defineCapability({owner: 'common', kind: 'action',
        label: 'Contribute for oneself', help: 'Use the supported self-contribution action at this host with current permission, eligibility and business validation.',
        operations: defineOperations(['packing', 'drivers', 'event'], ordinary, ordinaryRead, {requiredActor: 'profile'})}),
    'items.add': defineCapability({owner: 'common', kind: 'action',
        label: 'Add items', help: 'Create a complete valid entry; later-field edit rights are separate and Packing needed-by-everyone has its own check.',
        operations: defineOperations(adoptedItemOperations, ordinary, ordinaryRead, {requiredActor: 'profile'})}),
    'items.title.edit': defineCapability({owner: 'common', kind: 'action',
        label: 'Edit item titles', help: 'Edit stored item titles without changing participant Profile names or other fields.',
        operations: defineOperations(adoptedItemOperations, ordinary, ordinaryRead)}),
    'items.description.edit': defineCapability({owner: 'common', kind: 'action',
        label: 'Edit item descriptions', help: 'Edit existing entry descriptions independently of the resource general description.',
        operations: defineOperations(adoptedItemOperations, ordinary, ordinaryRead)}),
    'items.remove': defineCapability({owner: 'common', kind: 'action',
        label: 'Remove items', help: 'Remove a whole entry with its existing dependent-record effects; this does not authorize deleting the resource.',
        operations: defineOperations(adoptedItemOperations, ordinary, ordinaryRead)}),
    'items.own.manage': defineCapability({owner: 'common', kind: 'action',
        label: 'Manage own items', help: 'Author and remove actually owned entries through finite host alternatives; collection-wide actions and assignment coordination remain separate.',
        operations: defineOperations(adoptedItemOperations, ordinary, ordinaryRead, {requiredActor: 'profile', requiredRelationship: 'itemOwner'})}),
    'assignments.others.manage': defineCapability({owner: 'common', kind: 'action',
        label: 'Manage other people\'s assignments', help: 'Coordinate existing assignments or Event participation through the supported operation. Protected information and transfer authority remain separate.',
        operations: defineOperations(adoptedRootOperations, ordinary, ordinaryRead)}),
    'resource.title.edit': defineCapability({owner: 'common', kind: 'action',
        label: 'Edit resource title', help: 'Edit the containing resource title, independently of item titles.',
        operations: defineOperations(adoptedRootOperations, ordinary, ordinaryRead)}),
    'resource.description.edit': defineCapability({owner: 'common', kind: 'action',
        label: 'Edit general description', help: 'Edit the full readable general description; this does not authorize other metadata.',
        operations: defineOperations(adoptedRootOperations, ordinary, descriptionRead)}),
    'resource.header.edit': defineCapability({owner: 'common', kind: 'action',
        label: 'Maintain header image', help: 'Upload, replace or remove the header through the existing guarded file operation.',
        operations: defineOperations(adoptedRootOperations, ordinary, ordinaryRead)}),
    'resource.archive.manage': defineCapability({owner: 'common', kind: 'action',
        label: 'Manage archival', help: 'Archive, restore and manage supported independent scheduling; this does not delete records or override parent archival.',
        operations: defineOperations(adoptedRootOperations, ordinary, ordinaryRead)}),
    'resource.duplicate': defineCapability({owner: 'common', kind: 'action',
        label: 'Duplicate resource', help: 'Duplicate only readable supported source content through normal full-account destination creation and destination defaults.',
        operations: defineOperations(adoptedRootOperations, ordinary, ordinaryRead, {requiredActor: 'fullAccount'})}),
    'resource.export': defineCapability({owner: 'common', kind: 'action',
        label: 'Export data', help: 'Export supported current data; each protected output still needs its own Read and the host defines the available format.',
        operations: defineOperations(['activity', 'event'], ordinary, ordinaryRead)}),
    'connections.read': defineCapability({owner: 'common', kind: 'information',
        label: 'Read Event connections', help: 'Inspect the approved actual title, type, relationship and owner display only; this grants no ordinary content access.',
        operations: defineOperations(adoptedRootOperations, ['connection'], [], {informationProjection: 'connections'})}),
    'connections.manage': defineCapability({owner: 'common', kind: 'action',
        label: 'Manage Event connections', help: 'Use independently authorized attach, replace or unlink operations; required consent and the real association remain source-owned.',
        operations: defineOperations(adoptedRootOperations, ['connection'], [{context: 'connection', capabilities: ['connections.read']}] as const)}),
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
        operations: defineOperations(['drivers'], ordinary, ordinaryRead, {requiredActor: 'profile', requiredRelationship: 'offerOwner'})}),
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
        operations: defineOperations(['activity'], information, ordinaryRead, {informationProjection: 'activitySharedText'})}),
    'activity.assignments.own.manage': defineCapability({owner: 'activity', kind: 'action',
        label: 'Manage own assignments', help: 'Take or leave a slot through the existing guarded operation; permission is independent of Event registration and the old external-assignee switch.',
        operations: defineOperations(['activity'], ordinary, ordinaryRead, {requiredActor: 'profile'})}),
    'activity.assignments.ownSlots.manage': defineCapability({owner: 'activity', kind: 'action',
        label: 'Manage assignments on own slots', help: 'Remove current assignees or change roles among existing same-slot assignees within configured quotas; do not add people or create roles.',
        operations: defineOperations(['activity'], ordinary, ordinaryRead, {requiredActor: 'profile', requiredRelationship: 'slotOwner'})}),
    'activity.requirements.manage': defineCapability({owner: 'activity', kind: 'action',
        label: 'Manage participation requirements', help: 'Use existing requirement and workload operations; this alone grants no recommendation workspace or raw private inputs.',
        operations: defineOperations(['activity'], ordinary, ordinaryRead)}),
    'activity.dates.edit': defineCapability({owner: 'activity', kind: 'action',
        label: 'Change plan dates', help: 'Change the valid whole-plan date range without excluding, moving or deleting saved slots.',
        operations: defineOperations(['activity'], ordinary, ordinaryRead)}),
    'event.attendance.read': defineCapability({owner: 'event', kind: 'information',
        label: 'Read attendance information', help: 'Read saved arrival/departure and existing date totals in an independently permitted Event or Activity context.',
        operations: defineOperations(['event'], ['ordinary', 'sourceInspection'], ordinaryRead, {informationProjection: 'eventAttendance'})}),
    'event.contacts.read': defineCapability({owner: 'event', kind: 'information',
        label: 'Read contact information', help: 'Read existing account or guest email and contextual names in the current permitted Event context.',
        operations: defineOperations(['event'], ['ordinary', 'sourceInspection'], ordinaryRead, {informationProjection: 'eventContacts'})}),
    'event.dietary.read': defineCapability({owner: 'event', kind: 'information',
        label: 'Read dietary information', help: 'Read saved choices, allergy/comments and existing dietary totals and summaries within a permitted context.',
        operations: defineOperations(['event'], ['ordinary', 'sourceInspection'], ordinaryRead, {informationProjection: 'eventDietary'})}),
    'event.attachments.read': defineCapability({owner: 'event', kind: 'information',
        label: 'Show Event attachment cards', help: 'Show an ordinary child card only with Event Read and that child\'s own Read; coordinator connection inspection is separate.',
        operations: defineOperations(['event'], ordinary, ordinaryRead)}),
    'event.configure': defineCapability({owner: 'event', kind: 'action',
        label: 'Configure Event', help: 'Change Event timing, location, attendance and capacity rules, admission, and dietary collection through normal settings.',
        operations: defineOperations(['event'], ordinary, ordinaryRead)}),
    'event.overbooking.allow': defineCapability({owner: 'event', kind: 'action',
        label: 'Allow Event overbooking', help: 'Confirm an otherwise authorized allocation or protection change beyond the applicable capacity rules.',
        operations: defineOperations(['event'], ordinary, ordinaryRead)}),
    'event.messages.send': defineCapability({owner: 'event', kind: 'action',
        label: 'Send Event messages', help: 'Send one deliberate common message to eligible current Event participants and explicitly included valid holders.',
        operations: defineOperations(['event'], ordinary, ordinaryRead, {requiredActor: 'profile'})}),
    'event.participation.endCollectively': defineCapability({owner: 'event', kind: 'action',
        label: 'End participation collectively', help: 'Confirm a whole dated Event call-off, a complete return to ordinary responses, or replacement of ordinary replies with formal participation.',
        operations: defineOperations(['event'], ordinary, ordinaryRead)}),
});

/** Preserve an obsolete provisional allocation without admitting it as an active capability. */
function retiredPair(id: number): PermissionPairLedgerValue {
    return Object.freeze({id, retired: true});
}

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
    'event.location.edit': Object.freeze({use: retiredPair(156), share: retiredPair(157), appoint: retiredPair(158), pass: retiredPair(159)}),
    'event.dates.edit': Object.freeze({use: retiredPair(160), share: retiredPair(161), appoint: retiredPair(162), pass: retiredPair(163)}),
    'event.capacity.edit': Object.freeze({use: retiredPair(164), share: retiredPair(165), appoint: retiredPair(166), pass: retiredPair(167)}),
    'event.registration.use': Object.freeze({use: retiredPair(168), share: retiredPair(169), appoint: retiredPair(170), pass: retiredPair(171)}),
    'event.registration.manage': Object.freeze({use: retiredPair(172), share: retiredPair(173), appoint: retiredPair(174), pass: retiredPair(175)}),
    'event.admin.access': Object.freeze({use: retiredPair(176), share: retiredPair(177), appoint: retiredPair(178), pass: retiredPair(179)}),
    'event.attachments.read': Object.freeze({use: 180, share: 181, appoint: 182, pass: 183}),
    'event.configure': Object.freeze({use: 184, share: 185, appoint: 186, pass: 187}),
    'event.overbooking.allow': Object.freeze({use: 188, share: 189, appoint: 190, pass: 191}),
    'event.messages.send': Object.freeze({use: 192, share: 193, appoint: 194, pass: 195}),
    'event.participation.endCollectively': Object.freeze({use: 196, share: 197, appoint: 198, pass: 199}),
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
const eventOperationPairs = Object.freeze(getPermissionPairs('event').filter(pair => getPermissionOperation('event', pair.capability) !== null));

/** Event owns its finite business declarations without narrowing shared policy validity. */
export function getEventPermissionOperationPairs(): readonly PermissionPair[] {
    return eventOperationPairs;
}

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
