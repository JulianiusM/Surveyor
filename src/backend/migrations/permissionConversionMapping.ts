/**
 * Maps the four existing roots' stored legacy masks into explicitly approved target decisions.
 * This conversion owner classifies current sources without consulting creation defaults,
 * current audience members, presets or future catalogue additions. Unmapped consumed
 * Event meanings are explicit refusal evidence rather than discarded bits.
 */

import type {PermissionCapabilityId} from '../../types/server/PermissionTypes';
import type {
    PermissionConversionBitMap, PermissionConversionCell, PermissionConversionCells, PermissionConversionHost,
} from '../../types/server/MigrationTypes';
import {encodePermissionWords, storePermissionCanonical} from '../modules/database/utils/permissionPolicyEncoding';

const LEGACY_PERMISSION_BITS = Object.freeze({
    editTitle: 1,
    editDescription: 2,
    editCapacity: 4,
    editMetadata: 8,
    addItem: 16,
    editItem: 32,
    deleteItem: 64,
    manageAssignments: 128,
    manageRequirements: 256,
    manageRegistrations: 512,
    exportData: 1024,
    duplicate: 2048,
    register: 4096,
    view: 8192,
    adminAccess: 32768,
    managePermissions: 65536,
    viewParticipants: 131072,
    editItemDescription: 262144,
    viewRelatedItems: 524288,
    editItemMetadata: 1048576,
});

// Known, unused selections remain in the original unsigned mask. They do not
// gain semantics merely because a storage bit or form field exists.
const recognizedMask = 0x1fffffn;
const eventConfigureSources = [
    {bit: BigInt(LEGACY_PERMISSION_BITS.editMetadata), name: 'EDIT_META'},
    {bit: BigInt(LEGACY_PERMISSION_BITS.editCapacity), name: 'EDIT_CAPACITY'},
    {bit: BigInt(LEGACY_PERMISSION_BITS.manageRequirements), name: 'MANAGE_REQUIREMENTS'},
] as const;
const eventCoordination: PermissionCapabilityId = 'assignments.others.manage';

// Historical allocations used by this migration. Future catalogue revisions must not change its stored result.
const conversionUsePositions: Readonly<Partial<Record<PermissionCapabilityId, number>>> = {
    'resource.read': 0,
    'description.read': 4,
    'participants.read': 8,
    'self.contribute': 12,
    'items.add': 16,
    'items.title.edit': 20,
    'items.description.edit': 24,
    'items.remove': 28,
    'items.own.manage': 32,
    [eventCoordination]: 36,
    'resource.title.edit': 40,
    'resource.description.edit': 44,
    'resource.header.edit': 48,
    'resource.archive.manage': 52,
    'resource.duplicate': 56,
    'resource.export': 60,
    'connections.read': 64,
    'connections.manage': 68,
    'packing.items.order': 72,
    'packing.items.capacity': 76,
    'packing.requiredByAll.edit': 80,
    'drivers.items.order': 84,
    'drivers.items.capacity': 88,
    'drivers.assignments.ownOffers.manage': 92,
    'activity.slots.order': 96,
    'activity.slots.capacity': 100,
    'activity.slots.times.edit': 104,
    'activity.slots.roles.configure': 108,
    'activity.roles.create': 112,
    'activity.sharedText.manage': 116,
    'activity.sharedText.edit': 120,
    'activity.sharedText.read': 124,
    'activity.assignments.own.manage': 128,
    'activity.assignments.ownSlots.manage': 132,
    'activity.requirements.manage': 136,
    'activity.dates.edit': 140,
    'event.attendance.read': 144,
    'event.contacts.read': 148,
    'event.dietary.read': 152,
    'event.attachments.read': 180,
    'event.configure': 184,
};
const conversionResponsibilityOffsets = {use: 0, share: 1, appoint: 2, pass: 3} as const;

/** Resolve one selected historical pair without reading or activating the current runtime catalogue. */
function conversionPairIndex(cell: PermissionConversionCell): number {
    const position = conversionUsePositions[cell.capability];
    if (position === undefined) throw new Error('Unallocated legacy conversion pair');
    return position + conversionResponsibilityOffsets[cell.responsibility];
}

/**
 * Encode the converter's deduplicated positive cells in the original permanent order.
 * Keep the frozen layout and pair positions while sharing the format's physical codecs.
 */
export function encodeLegacyConversionCells(cells: Iterable<PermissionConversionCell>) {
    const indexed = Array.from(cells, cell => ({cell, index: conversionPairIndex(cell)})).sort((a, b) => a.index - b.index);
    const words = Array<number>(6).fill(0);

    // Legacy grants map to Allows only. A zero source never becomes an explicit Deny.
    for (const {index} of indexed) {
        const word = Math.floor(index / 32);
        words[word] = (words[word]! | 1 << (index % 32)) >>> 0;
    }
    const canonical = JSON.stringify(storePermissionCanonical({version: 1, cells: indexed.map(({cell}) => cell)}));
    return {canonical, layout: 'surveyor-policy-words/le32/1', allow: encodePermissionWords(words), deny: Buffer.alloc(0)};
}

const sharedRoot: PermissionConversionBitMap = {
    [LEGACY_PERMISSION_BITS.editTitle]: ['resource.title.edit'],
    [LEGACY_PERMISSION_BITS.editDescription]: ['resource.description.edit'],
    [LEGACY_PERMISSION_BITS.duplicate]: ['resource.duplicate'],
};
const collectionRoot: PermissionConversionBitMap = {
    ...sharedRoot,
    [LEGACY_PERMISSION_BITS.editMetadata]: ['resource.header.edit', 'resource.archive.manage', 'connections.read', 'connections.manage'],
    [LEGACY_PERMISSION_BITS.addItem]: ['items.add'],
    [LEGACY_PERMISSION_BITS.deleteItem]: ['items.remove'],
    [LEGACY_PERMISSION_BITS.editItemDescription]: ['items.description.edit'],
};
const listRoot: PermissionConversionBitMap = {
    ...collectionRoot,
    [LEGACY_PERMISSION_BITS.view]: ['resource.read', 'self.contribute', 'participants.read'],
    [LEGACY_PERMISSION_BITS.manageAssignments]: ['assignments.others.manage'],
};
const legacyUse: Readonly<Record<PermissionConversionHost, PermissionConversionBitMap>> = {
    packing: {
        ...listRoot,
        [LEGACY_PERMISSION_BITS.editItem]: ['items.title.edit', 'items.description.edit', 'packing.items.capacity',
            'packing.items.order', 'packing.requiredByAll.edit'],
    },
    drivers: {
        ...listRoot,
        [LEGACY_PERMISSION_BITS.editItem]: ['items.title.edit', 'items.description.edit', 'drivers.items.capacity', 'drivers.items.order'],
    },
    activity: {
        ...collectionRoot,
        [LEGACY_PERMISSION_BITS.editMetadata]: [...collectionRoot[LEGACY_PERMISSION_BITS.editMetadata]!, 'activity.dates.edit'],
        [LEGACY_PERMISSION_BITS.editItem]: ['items.title.edit', 'items.description.edit', 'activity.slots.capacity',
            'activity.slots.order', 'activity.slots.times.edit', 'activity.slots.roles.configure'],
        [LEGACY_PERMISSION_BITS.editItemMetadata]: ['activity.slots.times.edit'],
        [LEGACY_PERMISSION_BITS.manageAssignments]: ['assignments.others.manage', 'activity.roles.create', 'activity.slots.roles.configure'],
        [LEGACY_PERMISSION_BITS.manageRequirements]: ['activity.requirements.manage', 'activity.sharedText.manage'],
        [LEGACY_PERMISSION_BITS.view]: ['resource.read', 'activity.assignments.own.manage', 'activity.sharedText.edit'],
        [LEGACY_PERMISSION_BITS.viewParticipants]: ['participants.read'],
        [LEGACY_PERMISSION_BITS.exportData]: ['resource.export'],
    },
    event: {
        ...sharedRoot,
        [LEGACY_PERMISSION_BITS.editMetadata]: ['resource.header.edit', 'resource.archive.manage'],
        [LEGACY_PERMISSION_BITS.manageAssignments]: ['connections.read', 'connections.manage'],
        [LEGACY_PERMISSION_BITS.exportData]: ['resource.export'],
        [LEGACY_PERMISSION_BITS.view]: ['resource.read'],
        [LEGACY_PERMISSION_BITS.viewParticipants]: ['participants.read', 'event.attendance.read', 'event.contacts.read', 'event.dietary.read'],
        [LEGACY_PERMISSION_BITS.viewRelatedItems]: ['event.attachments.read'],
    },
};

// These targeted existing-root initializers are independent of admission,
// positive mask bits, current ownership and new-resource defaults.
const existingProfileUse: Readonly<Record<PermissionConversionHost, readonly PermissionCapabilityId[]>> = {
    packing: ['description.read', 'items.own.manage'],
    drivers: ['description.read', 'items.own.manage', 'drivers.assignments.ownOffers.manage'],
    activity: ['description.read', 'items.own.manage', 'activity.sharedText.read', 'activity.assignments.ownSlots.manage'],
    event: ['description.read'],
};

/** Identify a legacy host by its own frozen map entry, without widening current Survey or item scope. */
export function isPermissionConversionHost(value: string): value is PermissionConversionHost {
    return Object.hasOwn(legacyUse, value);
}

/** Build the explicitly selected Profile/Use cells for an existing root. No ordinary Read is implied. */
export function existingPermissionProfileCells(host: PermissionConversionHost): PermissionConversionCell[] {
    return existingProfileUse[host].map(capability => ({capability, responsibility: 'use', value: 'allow'}));
}

/** Identify the reviewed settings subset after the complete source mask has been admitted. */
export function hasLegacyEventCapacityOnlySource(rawMask: string): boolean {
    const mask = BigInt(rawMask);
    const settings = eventConfigureSources.filter(source => (mask & source.bit) !== 0n);
    return settings.length === 1 && settings[0]!.name === 'EDIT_CAPACITY';
}

/** Isolate the original Packing View bit consumed by the existing Participant Self conversion. */
export function hasLegacyPackingParticipantView(rawMask: string): boolean {
    return (BigInt(rawMask) & BigInt(LEGACY_PERMISSION_BITS.view)) !== 0n;
}

/** Apply the approved Event mapping to one original row, before merging any audiences. */
function mapEventSourceUses(mask: bigint, use: Set<PermissionCapabilityId>): Omit<PermissionConversionCells, 'cells'> {
    const unresolved: string[] = [];

    // Require all settings families on this one physical row. Later audience merging cannot supply a missing bit.
    const missing = eventConfigureSources.filter(source => (mask & source.bit) === 0n);
    if (missing.length === 0) use.add('event.configure');
    else if (missing.length < eventConfigureSources.length) {
        unresolved.push(`partial Event Configure source missing ${missing.map(source => source.name).join('/')}`);
    }
    if ((mask & BigInt(LEGACY_PERMISSION_BITS.manageRegistrations)) !== 0n) use.add(eventCoordination);
    if ((mask & BigInt(LEGACY_PERMISSION_BITS.register)) !== 0n) use.add('self.contribute');

    // Connections retain their independent finite map. The old Finance command scope needs comparison with the chosen gate.
    if ((mask & BigInt(LEGACY_PERMISSION_BITS.manageAssignments)) !== 0n) unresolved.push('Event Finance commands');
    if ((mask & BigInt(LEGACY_PERMISSION_BITS.adminAccess)) !== 0n) unresolved.push('Event administration sources');

    // An incomplete row containing Edit Meta loses its own location and paired-date grant.
    // Other independent sources can still supply Configure Event for the same recipient.
    const eventLocationAndDatesOmitted = missing.length !== 0 && (mask & BigInt(LEGACY_PERMISSION_BITS.editMetadata)) !== 0n;
    return {unresolved, eventLocationAndDatesOmitted};
}

/**
 * Convert a single numeric source without signing or rounding unsigned evidence. Known
 * unused selections do not add grants. The caller must refuse a result with any unresolved
 * meaning before writing any target policy or optional relationship selection.
 */
export function mapPermissionConversionMask(host: PermissionConversionHost, rawMask: string): PermissionConversionCells {
    if (!/^(0|[1-9][0-9]{0,9})$/u.test(rawMask)) {
        return {cells: [], unresolved: ['invalid unsigned legacy mask'], eventLocationAndDatesOmitted: false};
    }
    const mask = BigInt(rawMask);
    if (mask > 0xffff_ffffn || (mask & ~recognizedMask) !== 0n) {
        return {cells: [], unresolved: ['unsupported unsigned legacy mask bits'], eventLocationAndDatesOmitted: false};
    }

    // Occupied bit positions, rather than preset labels, supply positive Use for this host.
    const use = new Set<PermissionCapabilityId>();
    for (const [bit, capabilities] of Object.entries(legacyUse[host])) {
        if ((mask & BigInt(bit)) !== 0n) capabilities.forEach(capability => use.add(capability));
    }
    const eventMapping = host === 'event' ? mapEventSourceUses(mask, use) : {unresolved: [], eventLocationAndDatesOmitted: false};
    const cells: PermissionConversionCell[] = Array.from(use, capability => ({capability, responsibility: 'use', value: 'allow'}));
    if ((mask & BigInt(LEGACY_PERMISSION_BITS.managePermissions)) !== 0n) {

        // Existing delegation covers the previously approved finite map. New Event Use mappings and initializers do not extend it.
        const capabilities = new Set(Object.values(legacyUse[host]).flat());
        for (const capability of capabilities) {
            cells.push({capability, responsibility: 'share', value: 'allow'},
                {capability, responsibility: 'appoint', value: 'allow'}, {capability, responsibility: 'pass', value: 'allow'});
        }
    }

    return {cells, ...eventMapping};
}

/**
 * Identify a child Participant cell that can retain the old Event owner's common authority
 * through the same supported Event pair. Module-only child operations never get Event proxies.
 * Required positive connection Uses are derived from the relationship at runtime instead.
 */
export function isExistingPermissionAssociationCell(cell: PermissionConversionCell): boolean {
    if (cell.responsibility === 'use') {
        if (cell.capability === 'connections.read' || cell.capability === 'connections.manage') return false;

        // Event Coordination shares this Use pair. The legacy delegation map stays limited to its earlier cells.
        if (cell.capability === eventCoordination) return true;
    }
    return existingProfileUse.event.includes(cell.capability)
        || Object.values(legacyUse.event).some(capabilities => capabilities.includes(cell.capability));
}
