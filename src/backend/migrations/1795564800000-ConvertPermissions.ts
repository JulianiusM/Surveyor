/**
 * Converts the supported predecessor permission rows in one native TypeORM migration.
 * Native per-migration execution supplies a connection without an outer transaction for this migration.
 * The permission writes and source drain commit together. Empty tables can then be retired individually
 * without losing a source row if the server interrupts or only performs part of the schema change.
 * Native reversal recreates the predecessor schema and projects saved policies to supported positive masks.
 */

import type {MigrationInterface, QueryResult, QueryRunner, Table, TableColumn} from 'typeorm';
import type {PermissionCapabilityId, PermissionHistoricalDecision} from '../../types/server/PermissionTypes';
import type {
    MigrationColumnStorage, PermissionConversionAcceptance, PermissionConversionBitMap, PermissionConversionCell, PermissionConversionCells,
    PermissionConversionHost, PermissionConversionItemReference, PermissionConversionPlan, PermissionConversionPolicy,
    PermissionConversionPolicyDraft, PermissionConversionPreflight, PermissionConversionRefusal, PermissionConversionRefusalEvidence,
    PermissionConversionRoot, PermissionConversionSource, PermissionConversionSourceConflict, PermissionConversionStoredAcceptance,
    PermissionConversionStoredPolicy,
} from '../../types/server/MigrationTypes';
import {ENTITY_ITEMS} from '../../common/lib/entityIdentity';
import {permissionPairKey} from '../../common/lib/permissionIdentifiers';
import {indexByUuid, isUuidIdentity, uuidKey} from '../../common/lib/uuid';
import {getMigrationColumnStorage, migrationIdentifier} from '../modules/database/utils/migrations/columns';
import {getMigrationChecks, getMigrationTableEngines, migrationIndexMatches} from '../modules/database/utils/migrations/metadata';
import {assertMigrationForeignKeyNameAvailable, migrationTablesHaveExternalReferences} from '../modules/database/utils/migrations/references';
import {
    decodePermissionIdentifier, encodePermissionIdentifier, encodePermissionWords, readStoredPermissionCanonical, storePermissionCanonical,
} from '../modules/database/utils/permissionPolicyEncoding';
import {
    confirmationColumn, frozenPermissionStorageSchema, hasExactConfirmationColumn, inspectFrozenPermissionStorageTable,
    PERMISSION_STORAGE_TABLES, sessionTable,
} from '../modules/database/utils/migrations/permissionSchema';
import predecessorDefinitions from './1795564800000-ConvertPermissions/predecessor.json';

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

/** Admit a stored decision only if this migration could have emitted its exact historical Allow pair. */
function isFrozenConversionCell(cell: PermissionHistoricalDecision): cell is PermissionConversionCell {
    return cell.value === 'allow' && Object.hasOwn(conversionUsePositions, cell.capability)
        && Object.hasOwn(conversionResponsibilityOffsets, cell.responsibility);
}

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
function encodeLegacyConversionCells(cells: Iterable<PermissionConversionCell>) {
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
function isPermissionConversionHost(value: string): value is PermissionConversionHost {
    return Object.hasOwn(legacyUse, value);
}

/** Build the explicitly selected Profile/Use cells for an existing root. No ordinary Read is implied. */
function existingPermissionProfileCells(host: PermissionConversionHost): PermissionConversionCell[] {
    return existingProfileUse[host].map(capability => ({capability, responsibility: 'use', value: 'allow'}));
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
function isExistingPermissionAssociationCell(cell: PermissionConversionCell): boolean {
    if (cell.responsibility === 'use') {
        if (cell.capability === 'connections.read' || cell.capability === 'connections.manage') return false;

        // Event Coordination shares this Use pair. The legacy delegation map stays limited to its earlier cells.
        if (cell.capability === eventCoordination) return true;
    }
    return existingProfileUse.event.includes(cell.capability)
        || Object.values(legacyUse.event).some(capabilities => capabilities.includes(cell.capability));
}

const rootTables: Readonly<Record<PermissionConversionHost, string>> = {
    event: 'events',
    packing: 'packing_lists',
    drivers: 'drivers_lists',
    activity: 'activity_plans',
};
const legacyItemTables = {
    [ENTITY_ITEMS.PACKING]: {table: 'packing_items', parent: 'packing'},
    [ENTITY_ITEMS.DRIVERS]: {table: 'drivers_items', parent: 'drivers'},
    [ENTITY_ITEMS.ACTIVITY]: {table: 'activity_slots', parent: 'activity'},
} as const;

// These two original permission stores are retired in this order by this migration.
const legacyAudience = 'entity_permissions';
const legacyPersonal = 'entity_admin_assignments';
const predecessorTables = [legacyAudience, legacyPersonal];
const maxIdentity = 0x7fff_ffff;

// The old Guest audience included both kinds of controlled Profile. Its predecessor
// vocabulary has no separate category for normalized guest-only decisions.
const reversedAudiences: ReadonlyMap<string, string> = new Map([
    ['everyone', 'public'], ['profile', 'guest'], ['fullAccount', 'authenticated'], ['participant', 'participant'],
]);
const rollbackSourcePriority: ReadonlyMap<string, number> = new Map([
    ['everyone', 0], ['profile', 1], ['guest', 2], ['fullAccount', 2], ['participant', 3], ['group', 4], ['personal', 5],
]);

// Reverse the effects of the predecessor's coarse bits, including information it delivered
// with the operation and Reads the current operation requires. These are frozen to the
// two application versions at this migration boundary.
const rollbackRead = ['resource.read'] as const;
const rollbackDescription = [...rollbackRead, 'description.read'] as const;
const rollbackActivityText = [...rollbackRead, 'activity.sharedText.read'] as const;
const rollbackEventParticipants = ['participants.read', 'event.attendance.read', 'event.contacts.read', 'event.dietary.read'] as const;
const rollbackEventConfigure = LEGACY_PERMISSION_BITS.editMetadata | LEGACY_PERMISSION_BITS.editCapacity | LEGACY_PERMISSION_BITS.manageRequirements;

const rollbackOperations: Readonly<Record<PermissionConversionHost, PermissionConversionBitMap>> = {

    // These finite operation pairs match in both directions. Reverse prerequisites are checked separately.
    packing: legacyUse.packing,
    drivers: legacyUse.drivers,
    activity: legacyUse.activity,

    // The predecessor's attachment bit could expose linked cards without checking each child's Read.
    event: {
        ...sharedRoot,
        [rollbackEventConfigure]: ['resource.header.edit', 'resource.archive.manage', 'event.configure'],
        [LEGACY_PERMISSION_BITS.manageRegistrations]: [eventCoordination],
        [LEGACY_PERMISSION_BITS.register]: ['self.contribute'],
        [LEGACY_PERMISSION_BITS.exportData]: ['resource.export'],
        [LEGACY_PERMISSION_BITS.view]: ['resource.read'],
        [LEGACY_PERMISSION_BITS.viewParticipants]: rollbackEventParticipants,
    },
};

const rollbackRootReads: PermissionConversionBitMap = {
    [LEGACY_PERMISSION_BITS.editDescription]: rollbackDescription,
    [LEGACY_PERMISSION_BITS.duplicate]: rollbackDescription,
    [LEGACY_PERMISSION_BITS.view]: rollbackDescription,
};
const rollbackOperationReads: Readonly<Record<PermissionConversionHost, PermissionConversionBitMap>> = {
    packing: rollbackRootReads,
    drivers: rollbackRootReads,
    activity: {
        ...rollbackRootReads,
        [LEGACY_PERMISSION_BITS.view]: [...rollbackDescription, 'activity.sharedText.read'],
        [LEGACY_PERMISSION_BITS.manageRequirements]: rollbackActivityText,
        [LEGACY_PERMISSION_BITS.exportData]: [...rollbackDescription, 'activity.sharedText.read', 'participants.read'],
    },
    event: {
        ...rollbackRootReads,
        [LEGACY_PERMISSION_BITS.manageRegistrations]: [...rollbackRead, 'event.attendance.read'],
        [LEGACY_PERMISSION_BITS.exportData]: [...rollbackDescription, ...rollbackEventParticipants],
    },
};

/** Keep exact reconciliation evidence out of the ordinary error message and serialization. */
function refuse(reason: string, evidence?: PermissionConversionRefusalEvidence): never {
    const error: PermissionConversionRefusal = new Error('Legacy permission conversion refused: ' + reason);
    if (evidence) Object.defineProperty(error, 'conversionEvidence', {value: Object.freeze(evidence), enumerable: false});
    throw error;
}

/** Identify a concrete supported root without conflating UUID keys across hosts. */
function rootKey(type: string, id: string): string {
    return type + ':' + id;
}

/** Validate the canonical physical UUID established by the required preceding migration. */
function requireCanonicalId(value: unknown): asserts value is string {
    if (!isUuidIdentity(value) || value !== value.toLowerCase()) refuse('unclassified or noncanonical UUID');
}

/** Read exact masks and six-digit physical tracking from both legacy stores with no client Date coercion. */
async function readPermissionConversionSources(runner: QueryRunner): Promise<PermissionConversionSource[]> {
    const audiences: PermissionConversionSource[] = await runner.query(`SELECT id, entity_type AS resourceType,
        entity_id AS resourceId, NULL AS profileId, audience, NULL AS createdBy, CAST(perms AS CHAR) AS mask,
        DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s.%f') AS createdAt,
        DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s.%f') AS updatedAt
        FROM entity_permissions ORDER BY id`);
    const personal: PermissionConversionSource[] = await runner.query(`SELECT id, entity_type AS resourceType,
        entity_id AS resourceId, profile_id AS profileId, NULL AS audience, created_by AS createdBy, CAST(perms AS CHAR) AS mask,
        DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s.%f') AS createdAt,
        DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s.%f') AS updatedAt
        FROM entity_admin_assignments ORDER BY id`);
    return [...audiences, ...personal];
}

/** Admit the physical permission sources and the seven exact owning tables consulted by O1. */
async function admitLegacySchema(runner: QueryRunner, sourceTables: readonly string[] = predecessorTables): Promise<void> {
    const owningTables = [...Object.values(rootTables), ...Object.values(legacyItemTables).map(item => item.table)];
    const names = [...owningTables, 'profiles', ...sourceTables];
    const engines = await getMigrationTableEngines(runner, names);
    if (engines.length !== names.length
        || names.some(name => !engines.some(row => row.tableName === name && row.engine?.toLowerCase() === 'innodb'))) {
        refuse('missing or incompatible legacy table engine');
    }

    // Absence depends on the real canonical UUID key and native case-insensitive indexed equality.
    for (const table of [...owningTables, 'profiles']) {
        const id = await getMigrationColumnStorage(runner, table, 'id');
        if (id?.columnType !== 'varchar(36)' || id.characterSet !== 'ascii' || id.collation !== 'ascii_general_ci' || id.isNullable
            || !await migrationIndexMatches(runner, table, 'PRIMARY', ['id'], true)) {
            refuse('incompatible legacy object identity');
        }
    }

    // Comparable unsigned width is essential: a signed or narrower SQL integer cannot establish the same domain.
    for (const table of sourceTables) {
        const storage = await getMigrationColumnStorage(runner, table, 'perms');
        if (!storage || !/^int(?:\([0-9]+\))? unsigned$/u.test(storage.columnType) || storage.isNullable) {
            refuse('incompatible unsigned legacy mask storage');
        }

        const personal = table === legacyPersonal;
        const constraint = personal ? 'uk_entity_admin_assignment_user' : 'uk_entity_perm_audience';
        const subject = personal ? 'profile_id' : 'audience';
        const metadata = await runner.getTable(table);
        const header = metadata?.findColumnByName('id');
        const kind = metadata?.findColumnByName('entity_type');
        const understoodColumns = ['id', 'entity_type', 'entity_id', 'perms', 'created_at', 'updated_at', subject];
        if (personal) understoodColumns.push('created_by');
        if (!metadata || metadata.columns.length !== understoodColumns.length
            || metadata.columns.some(column => !understoodColumns.includes(column.name))) {
            refuse('unreviewed columns on a predecessor permission table');
        }
        if (header?.type !== 'int' || header.unsigned || header.isNullable
            || header.generationStrategy !== 'increment' || kind?.type !== 'varchar' || kind.length !== '32' || kind.isNullable) {
            refuse('incompatible legacy policy header or resource kind');
        }
        for (const name of ['created_at', 'updated_at']) {
            const tracking = metadata?.findColumnByName(name);
            if (tracking?.type !== 'timestamp' || tracking.precision !== 6 || tracking.isNullable) {
                refuse('incompatible legacy policy tracking');
            }
        }
        if (!await migrationIndexMatches(runner, table, 'PRIMARY', ['id'], true)
            || !await migrationIndexMatches(runner, table, constraint, ['entity_type', 'entity_id', subject], true)) {
            refuse('incompatible legacy header identity or whole-subject uniqueness');
        }
        const reference = await getMigrationColumnStorage(runner, table, 'entity_id');
        if (reference?.columnType !== 'varchar(36)' || reference.characterSet !== 'ascii'
            || reference.collation !== 'ascii_general_ci' || reference.isNullable) {
            refuse('incompatible legacy physical resource identifier');
        }

        // Retain the actual source family and attribution instead of relying on ambiguous NULL or enum coercions.
        const subjectColumn = metadata?.findColumnByName(subject);
        if (personal) {
            const profile = await getMigrationColumnStorage(runner, table, subject);
            const creator = metadata?.findColumnByName('created_by');

            // Historical legacy metadata permitted NULL, while each retained source row still requires a real Profile.
            if (profile?.columnType !== 'varchar(36)' || profile.characterSet !== 'ascii' || profile.collation !== 'ascii_general_ci'
                || creator?.type !== 'int' || creator.unsigned || !creator.isNullable
                || !metadata?.foreignKeys.some(key => key.columnNames.join() === 'profile_id'
                    && key.referencedTableName === 'profiles' && key.referencedColumnNames.join() === 'id'
                    && key.onDelete === 'CASCADE' && key.onUpdate === 'CASCADE')) {
                refuse('incompatible legacy named Profile or attribution');
            }
        } else if (subjectColumn?.type !== 'enum' || subjectColumn.isNullable
            || !['participant', 'guest', 'authenticated', 'public'].every(value => subjectColumn.enum?.includes(value))) {
            refuse('incompatible legacy audience');
        }
    }
}

/** Read only actual current roots and control anchors; distinguish missing references from an empty policy. */
async function readRoots(runner: QueryRunner, profiles: ReadonlySet<string>): Promise<Map<string, PermissionConversionRoot>> {
    const roots = new Map<string, PermissionConversionRoot>();
    for (const [type, table] of Object.entries(rootTables)) {

        // The sole table/relationship choice comes from the frozen current-baseline table list above.
        const relationship = type === 'event' ? 'NULL' : 'event_id';
        const rows: PermissionConversionRoot[] = await runner.query(`SELECT ? AS type, id, owner_id AS ownerId,
            ${relationship} AS eventId FROM \`${table}\` ORDER BY BINARY id`, [type]);
        for (const row of rows) {
            requireCanonicalId(row.id);
            requireCanonicalId(row.ownerId);
            if (!profiles.has(row.ownerId)) refuse('missing resource owner Profile');
            if (row.eventId !== null) requireCanonicalId(row.eventId);

            const key = rootKey(row.type, row.id);
            if (roots.has(key)) refuse('duplicate current root identity');
            roots.set(key, row);
        }
    }

    // Incompatible or stale polymorphic relationships are never silently converted to independent roots.
    for (const root of roots.values()) {
        if (root.eventId && !roots.has(rootKey('event', root.eventId))) refuse('missing associated Event');
    }
    return roots;
}

/** Map only the recorded legacy audience vocabulary to its approved dynamic target identity. */
function mappedAudience(audience: string): NonNullable<PermissionConversionPolicy['audience']> {
    switch (audience) {
        case 'public':
        case 'guest':
            return 'profile';
        case 'authenticated':
            return 'fullAccount';
        case 'participant':
            return 'participant';
        default:
            return refuse('unrecognized legacy audience');
    }
}

/** Return the draft for a named Profile or one fixed audience without merging those namespaces. */
function policyDraft(drafts: Map<string, PermissionConversionPolicyDraft>, root: PermissionConversionRoot,
    profileId: string | null, audience: PermissionConversionPolicy['audience']): PermissionConversionPolicyDraft {
    const key = rootKey(root.type, root.id) + ':' + (profileId ?? audience);
    const retained = drafts.get(key);
    if (retained) return retained;

    const draft: PermissionConversionPolicyDraft = {root, profileId, audience, sourceRows: [], cells: new Map()};
    drafts.set(key, draft);
    return draft;
}

/** Merge only identical positive target meanings while retaining every original header in its input table. */
function addCells(draft: PermissionConversionPolicyDraft, cells: readonly PermissionConversionCell[]): void {
    for (const cell of cells) draft.cells.set(permissionPairKey(cell.capability, cell.responsibility), cell);
}

/** Get the owning storage for a known legacy item type. */
function legacyItemStorage(type: string) {
    return Object.hasOwn(legacyItemTables, type) ? legacyItemTables[type as keyof typeof legacyItemTables] : undefined;
}

/** Check the item itself and validate the parent only when an actual typed row exists. */
async function legacyItemExists(runner: QueryRunner, roots: ReadonlyMap<string, PermissionConversionRoot>,
    storage: NonNullable<ReturnType<typeof legacyItemStorage>>, id: string): Promise<boolean> {
    const rows: PermissionConversionItemReference[] = await runner.query(`SELECT id, entity_id AS parentId
        FROM \`${storage.table}\` WHERE id = ? LIMIT 2`, [id]);
    const [item] = rows;
    if (!item) return false;
    if (rows.length !== 1 || item.id !== id) refuse('noncanonical legacy item policy target');
    if (item.parentId === null || !roots.has(rootKey(storage.parent, item.parentId))) refuse('missing or noncanonical legacy item parent');
    return true;
}

/**
 * Check every source identity and subject before building any target rows. Public and Guest
 * are the only distinct legacy subjects subsequently merged into one target header.
 */
async function readPolicyDrafts(runner: QueryRunner, roots: ReadonlyMap<string, PermissionConversionRoot>, profiles: ReadonlySet<string>,
    sources: readonly PermissionConversionSource[]) {
    const drafts = new Map<string, PermissionConversionPolicyDraft>();
    const conflicts: PermissionConversionSourceConflict[] = [];
    const seenKeys = new Set<string>();
    const seenIds = new Set<string>();
    const itemTargets = new Map<string, boolean>();
    const orphanedSources: PermissionConversionSource[] = [];
    const eventLocationAndDateOmissionSources: PermissionConversionSource[] = [];
    for (const source of sources) {
        const item = legacyItemStorage(source.resourceType);
        if (!item && !isPermissionConversionHost(source.resourceType)) refuse('unrepresentable legacy item, Survey or unknown target');
        requireCanonicalId(source.resourceId);
        const target = rootKey(source.resourceType, source.resourceId);
        if (!Number.isSafeInteger(source.id) || source.id < 1 || source.id > maxIdentity || !source.createdAt || !source.updatedAt
            || source.createdBy !== null && !Number.isSafeInteger(source.createdBy)) {
            refuse('invalid legacy identity, tracking or attribution');
        }

        // Absence on one side must represent the actual family, never a missing named Profile.
        const audience = source.audience === null ? null : mappedAudience(source.audience);
        if (audience === null) {
            requireCanonicalId(source.profileId);
            if (!profiles.has(source.profileId)) refuse('missing named policy Profile');
        } else if (source.profileId !== null || source.createdBy !== null) {
            refuse('ambiguous legacy policy subject');
        }
        const subject = target + ':' + (source.profileId ?? source.audience);
        const sourceTable = audience === null ? legacyPersonal : legacyAudience;
        const identity = sourceTable + ':' + source.id;
        if (seenKeys.has(subject) || seenIds.has(identity)) refuse('duplicate legacy policy identity');
        seenKeys.add(subject);
        seenIds.add(identity);

        if (item) {
            let exists = itemTargets.get(target);
            if (exists === undefined) {
                exists = await legacyItemExists(runner, roots, item, source.resourceId);
                itemTargets.set(target, exists);
            }

            // Verified live item rows retire without granting a policy. Only absent items enter O1 cleanup.
            if (!exists) orphanedSources.push(source);
            continue;
        }

        // readRoots already read and validated every row of this exact owning table.
        const root = roots.get(target);
        if (!root) {
            orphanedSources.push(source);
            continue;
        }
        const {cells, unresolved, eventLocationAndDatesOmitted} = mapPermissionConversionMask(root.type, source.mask);
        if (unresolved.length) conflicts.push({root, source, unresolved});
        if (eventLocationAndDatesOmitted) eventLocationAndDateOmissionSources.push(source);
        const draft = policyDraft(drafts, root, source.profileId, audience);
        draft.sourceRows.push(source);
        addCells(draft, cells);
    }
    for (const root of roots.values()) addCells(policyDraft(drafts, root, null, 'profile'), existingPermissionProfileCells(root.type));
    return {drafts, conflicts, orphanedSources, eventLocationAndDateOmissionSources};
}

/** Accept only the classified Event differences already resolved by M2–M5. */
function assertSupportedSourceMappings(conflicts: readonly PermissionConversionSourceConflict[]): void {
    for (const {root, source, unresolved} of conflicts) {

        // Keep all unknown and malformed source issues as immediate read-only refusals.
        const remaining = unresolved.filter(reason => root.type !== 'event'
            || !(reason === 'Event Finance commands' || reason === 'Event administration sources'
                || reason.startsWith('partial Event Configure source missing ')));
        if (!remaining.length) continue;
        refuse(remaining.join(', '), {kind: 'legacy-policy', sourceTable: source.audience === null ? legacyPersonal : legacyAudience,
            sourceRowId: source.id, resource: Object.freeze({resourceType: root.type, resourceId: root.id})});
    }
}

/**
 * Keep optional pairs only where the legacy Participant grant and approved Event-side map cover the same recipients.
 * Upstream audience grants reach current registrants, who already receive the local pair, while Event ownership
 * preserves the old dynamic owner path. An independent named Event grant needs guaranteed local coverage even if
 * its subject is currently an owner, a registrant, or uncontrolled. The legacy converter creates Allow cells only.
 */
function readAssociationAcceptances(roots: ReadonlyMap<string, PermissionConversionRoot>,
    drafts: ReadonlyMap<string, PermissionConversionPolicyDraft>): PermissionConversionAcceptance[] {
    const acceptances: PermissionConversionAcceptance[] = [];
    const namedEventPolicies = new Map<string, PermissionConversionPolicyDraft[]>();
    for (const draft of drafts.values()) {
        if (draft.root.type !== 'event' || !draft.profileId) continue;
        const existing = namedEventPolicies.get(draft.root.id) ?? [];
        existing.push(draft);
        namedEventPolicies.set(draft.root.id, existing);
    }
    for (const child of roots.values()) {
        const eventId = child.eventId;
        if (!eventId) continue;
        const key = rootKey(child.type, child.id);
        const participant = drafts.get(key + ':participant');
        if (!participant) continue;
        const profile = drafts.get(key + ':profile');
        const namedCandidates = namedEventPolicies.get(eventId) ?? [];

        // Omission preserves the original local Participant policy. Mandatory connection Uses remain evaluator-owned.
        for (const [pairKey, cell] of participant.cells) {
            if (!isExistingPermissionAssociationCell(cell)) continue;
            const addsNamedRecipient = !profile?.cells.has(pairKey) && namedCandidates.some(candidate =>
                candidate.cells.has(pairKey) && !drafts.get(key + ':' + candidate.profileId)?.cells.has(pairKey));
            if (addsNamedRecipient) continue;
            acceptances.push({root: child, pair: {capability: cell.capability, responsibility: cell.responsibility}});
        }
    }
    return acceptances;
}

/**
 * Freeze the selected target rows in input order. An approved broad-audience merge keeps
 * the first ordered original row as its header and retains both source IDs and originals.
 * Derived initializer-only headers are allocated above the retained root audience IDs.
 */
function preparePolicyRows(drafts: ReadonlyMap<string, PermissionConversionPolicyDraft>): PermissionConversionPolicy[] {
    let nextAudienceId = 0;
    for (const draft of drafts.values()) {
        if (draft.audience === null) continue;
        for (const source of draft.sourceRows) nextAudienceId = Math.max(nextAudienceId, source.id);
    }
    const rows: PermissionConversionPolicy[] = [];
    for (const draft of drafts.values()) {
        const original = draft.sourceRows[0];
        const id = original?.id ?? ++nextAudienceId;
        if (id > maxIdentity) refuse('insufficient target header identity space');

        // Keep the release's selected policy meanings independent of later runtime catalogue revisions.
        rows.push({root: draft.root, id, sourceIds: draft.sourceRows.map(source => source.id),
            profileId: draft.profileId, audience: draft.audience, createdBy: original?.createdBy ?? null,
            createdAt: original?.createdAt ?? null, updatedAt: original?.updatedAt ?? null,
            ...encodeLegacyConversionCells(draft.cells.values())});
    }
    return rows;
}

/** Read the actual set of controlled or uncontrolled Profiles with checked physical identities. */
async function readConversionProfiles(runner: QueryRunner): Promise<Set<string>> {
    const profileRows: Array<Pick<PermissionConversionRoot, 'id'>> = await runner.query('SELECT id FROM profiles ORDER BY BINARY id');
    const profiles = new Set<string>();
    for (const {id} of profileRows) {
        requireCanonicalId(id);
        if (profiles.has(id)) refuse('duplicate physical Profile identity');
        profiles.add(id);
    }
    return profiles;
}

/**
 * Obtain a complete source plan from the migration's held transaction.
 * Require a stopped-writer upgrade so every subsequent check can use the same source facts.
 */
async function prepareLegacyPermissionConversion(runner: QueryRunner): Promise<PermissionConversionPlan> {
    if (!runner.isTransactionActive) refuse('a held migration transaction is required');
    await admitLegacySchema(runner);
    const profiles = await readConversionProfiles(runner);
    const roots = await readRoots(runner, profiles);
    const originals = await readPermissionConversionSources(runner);
    const {drafts, conflicts, orphanedSources, eventLocationAndDateOmissionSources} = await readPolicyDrafts(runner, roots, profiles, originals);
    assertSupportedSourceMappings(conflicts);
    const acceptances = readAssociationAcceptances(roots, drafts);
    return {originals, orphanedSources, eventLocationAndDateOmissionSources, acceptances, policies: preparePolicyRows(drafts)};
}

/** Identify the exact owning table allowed to participate in O1. */
function legacyPermissionOrphanOwningTable(type: string, id: string): string {
    requireCanonicalId(id);
    const table = isPermissionConversionHost(type) ? rootTables[type] : legacyItemStorage(type)?.table;
    return table ?? refuse('unrecognized legacy orphan target');
}

const tables = {
    personal: 'permission_personal_policies',
    audience: 'permission_audience_policies',
    acceptance: 'permission_acceptances',
};
const unconvertedTargets = ['permission_groups', 'permission_group_members', 'permission_links', 'permission_link_pairs'];

/** Refuse a target discrepancy without exposing private policy values, identifiers or credentials. */
function refuseTarget(reason: string): never {
    throw new Error('Legacy permission target preflight refused: ' + reason);
}

/** Check actual predecessor storage at the named target tables without synchronizing or changing schema. */
async function admitTargetSchema(runner: QueryRunner): Promise<Table[]> {
    const engines = await getMigrationTableEngines(runner, PERMISSION_STORAGE_TABLES);
    if (engines.length !== PERMISSION_STORAGE_TABLES.length
        || PERMISSION_STORAGE_TABLES.some(name => !engines.some(row => row.tableName === name && row.engine?.toLowerCase() === 'innodb'))) {
        refuseTarget('missing or incompatible table engine');
    }
    const checks = await getMigrationChecks(runner, PERMISSION_STORAGE_TABLES, 'legacy permission conversion');
    const definitions = await frozenPermissionStorageSchema(runner, await runner.getTable('profiles'));

    // The final storage must match the synchronized permission schema, including tables this migration does not populate.
    const placeholders = PERMISSION_STORAGE_TABLES.map(() => '?').join(', ');
    const triggers: unknown[] = await runner.query(`SELECT 1 FROM information_schema.TRIGGERS
        WHERE TRIGGER_SCHEMA = DATABASE() AND EVENT_OBJECT_TABLE IN (${placeholders}) LIMIT 1`, [...PERMISSION_STORAGE_TABLES]);
    if (triggers.length) refuseTarget('unreviewed trigger on a permission table');

    // Apply the predecessor's exact owned-column and reference rules to the current schema even if its migration was recorded.
    for (const definition of definitions) {
        const metadata = await runner.getTable(definition.name);
        if (!metadata) refuseTarget('missing permission table');
        await inspectFrozenPermissionStorageTable(runner, definition, checks, metadata);

        // MariaDB implements JSON as checked LONGTEXT. MySQL uses native JSON without this extra check.
        const tableChecks = checks.filter(check => check.tableName === definition.name);
        const jsonType = metadata.findColumnByName('policy_json')?.type;
        if (tableChecks.length > 1 || tableChecks.some(check => jsonType !== 'longtext'
            || check.clause.replace(/[\s`]/gu, '').toLowerCase() !== 'json_valid(policy_json)')) {
            refuseTarget('unreviewed permission constraint');
        }

        // The earlier additive migration tolerates extra metadata. Final conversion refuses it without deleting it.
        if (metadata.columns.length !== definition.columns.length || definition.columns.some(column => {
            const actual = metadata.findColumnByName(column.name);
            return actual?.enum?.join() !== column.enum?.join() || (actual?.comment || '') !== (column.comment || '');
        }) || metadata.foreignKeys.length !== definition.foreignKeys.length
            || definition.foreignKeys.some(key => !metadata.foreignKeys.some(actual => actual.name === key.name))) {
            refuseTarget('unexpected final permission column or reference');
        }

        // An index named for a foreign key may be created by InnoDB to support that exact reference.
        const unsupportedIndex = metadata.indices.some(index => !definition.indices.some(expected => expected.name === index.name)
            && (index.isUnique || index.isFulltext || index.isSpatial || !definition.foreignKeys.some(key =>
                key.name === index.name && key.columnNames.join() === index.columnNames.join())));
        if (unsupportedIndex || metadata.uniques.length) {
            refuseTarget('unexpected final permission index');
        }

        // Hydrated TypeORM metadata omits physical index direction and expression information.
        if (!await migrationIndexMatches(runner, definition.name, 'PRIMARY', definition.primaryColumns.map(column => column.name), true)) {
            refuseTarget('incompatible normalized permission primary key');
        }
        for (const index of definition.indices) {
            if (!await migrationIndexMatches(runner, definition.name, index.name!, index.columnNames, index.isUnique)) {
                refuseTarget('incompatible normalized permission subject key');
            }
        }
    }
    return definitions;
}

/**
 * Verify the exact named receiving columns and the physical attributes of the tracked policy fields.
 * The Session confirmation's physical attributes are checked by its own schema guard.
 */
async function assertReceivingColumns(runner: QueryRunner, table: string, expected: readonly string[],
    tracked: readonly TableColumn[] = []): Promise<void> {
    const rows: Array<Pick<TableColumn, 'name'> & Pick<MigrationColumnStorage, 'extra'>> = await runner.query(`SELECT COLUMN_NAME AS name,
        EXTRA AS extra FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND BINARY TABLE_NAME = BINARY ?`, [table]);

    // An exact field inventory establishes the receiving layout by name.
    const names = new Set(rows.map(row => row.name));
    if (rows.length !== expected.length || expected.some(name => !names.has(name))) {
        refuseTarget(`unexpected receiving columns on ${table}`);
    }

    // Check server attributes omitted from the driver's column projection, including visibility.
    const byName = new Map(tracked.map(column => [column.name, column]));
    for (const {name, extra} of rows) {
        const column = byName.get(name);
        if (!column) continue;
        const temporalDefault = typeof column.default === 'string' && column.default === 'CURRENT_TIMESTAMP(6)';
        const observed = extra.toLowerCase().trim();
        const attributes = temporalDefault ? observed.replace(/^default_generated(?: |$)/u, '') : observed;
        const required = column.onUpdate ? `on update ${column.onUpdate.toLowerCase()}` : '';
        if (attributes !== required) refuseTarget('unexpected physical attributes on a receiving permission column');
    }
}

/** Check the normalized policy table inventories and tracked attributes before changing permission rows. */
async function assertReceivingSchema(runner: QueryRunner, definitions: readonly Table[]): Promise<void> {
    for (const table of definitions) {
        const tracked = table.columns.filter(column => ['created_at', 'updated_at', 'created_by'].includes(column.name));
        await assertReceivingColumns(runner, table.name, table.columns.map(column => column.name), tracked);
    }
}

/** Require the exact receiving Session field without inspecting Session values. */
async function assertPermissionConversionSession(runner: QueryRunner): Promise<void> {
    if (!await hasExactConfirmationColumn(runner)) refuseTarget('missing Session Permission Link confirmation column');
}

/** Read complete target headers with original SQL timestamp precision, separately by physical policy family. */
async function readPolicies(runner: QueryRunner, personal: boolean): Promise<PermissionConversionStoredPolicy[]> {
    const table = personal ? tables.personal : tables.audience;
    const subject = personal ? 'profile_id' : 'audience';
    const attribution = personal ? 'created_by' : 'NULL';
    return runner.query(`SELECT id, resource_type AS resourceType, resource_id AS resourceId, ${subject} AS subject,
        ${attribution} AS createdBy, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s.%f') AS createdAt,
        DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s.%f') AS updatedAt,
        policy_json AS canonical, policy_layout AS layout, policy_allow AS allowBytes, policy_deny AS denyBytes
        FROM ${migrationIdentifier(table)} ORDER BY id`);
}

/** Require exact existing target content and retained attribution/tracking where the original header owns them. */
function policyMatches(actual: PermissionConversionStoredPolicy, expected: PermissionConversionPolicy): boolean {
    if (actual.resourceType !== expected.root.type || actual.resourceId !== expected.root.id
        || actual.subject !== (expected.profileId ?? expected.audience) || actual.createdBy !== expected.createdBy
        || expected.createdAt !== null && actual.createdAt !== expected.createdAt
        || expected.updatedAt !== null && actual.updatedAt !== expected.updatedAt
        || actual.layout !== expected.layout || !Buffer.isBuffer(actual.allowBytes) || !actual.allowBytes.equals(expected.allow)
        || !Buffer.isBuffer(actual.denyBytes) || !actual.denyBytes.equals(expected.deny)) return false;
    return JSON.stringify(storePermissionCanonical(readStoredPermissionCanonical(actual.canonical))) === expected.canonical;
}

/** Report absent target headers; an extra or different policy refuses even if some other headers already match. */
async function missingPolicies(runner: QueryRunner, expected: readonly PermissionConversionPolicy[],
    personal: boolean): Promise<PermissionConversionPolicy[]> {
    const pending = new Map(expected.map(row => [row.id, row]));
    for (const actual of await readPolicies(runner, personal)) {
        const candidate = pending.get(actual.id);
        if (!candidate || !policyMatches(actual, candidate)) refuseTarget('conflicting normalized policy continuation');
        pending.delete(actual.id);
    }
    return [...pending.values()];
}

/** Identify a concrete selected relationship pair without mixing capability and responsibility namespaces. */
function pairKey(type: string, id: string, capability: string, responsibility: string): string {
    return JSON.stringify([type, id, capability, responsibility]);
}

/** Preserve the exact typed root and the complete pair when comparing conversion plans. */
function plannedAcceptanceKey({root, pair}: PermissionConversionAcceptance): string {
    return pairKey(root.type, root.id, pair.capability, pair.responsibility);
}

/** Retain only the stored binary pairs that exactly match the approved relationship plan. */
async function matchedAcceptances(runner: QueryRunner,
    expected: readonly PermissionConversionAcceptance[]): Promise<PermissionConversionAcceptance[]> {
    const actual: PermissionConversionStoredAcceptance[] = await runner.query(`SELECT resource_type AS resourceType,
        resource_id AS resourceId, capability, responsibility FROM permission_acceptances
        ORDER BY resource_type, resource_id, capability, responsibility`);
    const pending = new Map(expected.map(entry => [plannedAcceptanceKey(entry), entry]));
    const matched: PermissionConversionAcceptance[] = [];
    for (const row of actual) {
        const key = pairKey(row.resourceType, row.resourceId, decodePermissionIdentifier(row.capability, 'capability'),
            decodePermissionIdentifier(row.responsibility, 'responsibility'));
        const candidate = pending.get(key);
        if (!candidate) refuseTarget('conflicting normalized association continuation');
        pending.delete(key);
        matched.push(candidate);
    }
    return matched;
}

/**
 * Inspect source and target on one held migration transaction without DDL or DML.
 * A pristine target receives the complete plan. A fully matching policy population
 * preserves its current optional set, including an empty set. Partial populations
 * cannot establish whether missing selections were deliberate and must survive unchanged.
 */
export async function preflightLegacyPermissionConversion(runner: QueryRunner): Promise<PermissionConversionPreflight> {
    await assertPermissionConversionSession(runner);
    const plan = await prepareLegacyPermissionConversion(runner);
    await admitTargetSchema(runner);

    await assertNoUnconvertedTargetState(runner);
    const audience = await missingPolicies(runner, plan.policies.filter(row => row.audience !== null), false);
    const personal = await missingPolicies(runner, plan.policies.filter(row => row.profileId !== null), true);
    const missing = [...audience, ...personal];
    const matched = await matchedAcceptances(runner, plan.acceptances);
    if (!matched.length && missing.length === plan.policies.length) {
        return {plan, missingPolicies: missing, missingAcceptances: plan.acceptances};
    }
    if (missing.length) refuseTarget('incomplete normalized policy continuation');
    return {plan: {...plan, acceptances: matched}, missingPolicies: [], missingAcceptances: []};
}

/** A failed write preparation leaves the held transaction to the migration caller. */
function refuseOrphanCleanup(reason: string): never {
    throw new Error('Legacy permission orphan cleanup refused: ' + reason);
}

/** Check that deleting a legacy permission row cannot run unrelated writes or cascade. */
async function admitOrphanDeletion(runner: QueryRunner): Promise<void> {
    const unsafe: unknown[] = await runner.query(`SELECT 1 FROM information_schema.TRIGGERS
        WHERE TRIGGER_SCHEMA = DATABASE() AND EVENT_OBJECT_TABLE IN (?, ?) AND EVENT_MANIPULATION = 'DELETE'
        UNION ALL
        SELECT 1 FROM information_schema.KEY_COLUMN_USAGE
        WHERE REFERENCED_TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IN (?, ?)
        LIMIT 1`, [...predecessorTables, ...predecessorTables]);
    if (unsafe.length) refuseOrphanCleanup('unreviewed side effect on legacy orphan deletion');
}

/** Recheck the owning row by native UUID equality, and refuse any byte-inconsistent identity. */
async function requireLegacyOrphanAbsence(runner: QueryRunner, table: string, id: string): Promise<void> {
    const rows: Array<Pick<PermissionConversionRoot, 'id'>> = await runner.query(
        `SELECT id FROM \`${table}\` WHERE id = ? LIMIT 2 FOR UPDATE`, [id]);
    if (rows.some(row => row.id !== id)) refuseOrphanCleanup('noncanonical legacy orphan target');
    if (rows.length) refuseOrphanCleanup('legacy orphan target appeared after preflight');
}

/**
 * Delete exact predecessor rows selected by completed conversion preflight.
 * A fresh DML transaction and stopped writers are the migration caller's responsibility.
 * Verify the owning table directly under the current transaction before every source delete.
 */
async function removeVerifiedLegacyPermissionOrphans(runner: QueryRunner,
    sources: readonly PermissionConversionSource[]): Promise<void> {
    if (!runner.isTransactionActive) refuseOrphanCleanup('a held migration transaction is required');
    if (!sources.length) return;
    await admitOrphanDeletion(runner);

    for (const source of sources) {
        const type = source.resourceType;
        const owningTable = legacyPermissionOrphanOwningTable(type, source.resourceId);
        await requireLegacyOrphanAbsence(runner, owningTable, source.resourceId);

        // Match the original row values and keep the direct absence condition on the deletion itself.
        const personal = source.audience === null;
        const table = personal ? legacyPersonal : legacyAudience;
        const subject = personal ? 'BINARY profile_id = BINARY ? AND created_by <=> ?' : 'BINARY audience = BINARY ?';
        const subjectValues = personal ? [source.profileId, source.createdBy] : [source.audience];
        const deleted: QueryResult = await runner.query(`DELETE FROM \`${table}\`
            WHERE id = ? AND BINARY entity_type = BINARY ? AND BINARY entity_id = BINARY ? AND ${subject}
                AND perms = ? AND created_at = ? AND updated_at = ?
                AND NOT EXISTS (SELECT 1 FROM \`${owningTable}\` WHERE id = ?)`,
            [source.id, type, source.resourceId, ...subjectValues, source.mask, source.createdAt, source.updatedAt, source.resourceId], true);
        if (deleted.affected !== 1) refuseOrphanCleanup('legacy orphan changed after preflight');
    }
}

/**
 * Admit source and target before O1 cleanup on the migration's fresh DML transaction.
 * The same caller owns all normalized writes and the outer commit, with competing writers stopped.
 */
export async function prepareLegacyPermissionConversionForWrite(runner: QueryRunner): Promise<PermissionConversionPreflight> {
    const result = await preflightLegacyPermissionConversion(runner);
    await removeVerifiedLegacyPermissionOrphans(runner, result.plan.orphanedSources);
    return result;
}

/**
 * Insert one conversion family in bounded plain INSERT batches and require exact affected counts.
 * The table, columns and row clause are static at each call, and all row values remain bound.
 */
async function insertConversionRows(runner: QueryRunner, table: string, columns: readonly string[],
    rowClause: string, rows: readonly (readonly unknown[])[]): Promise<void> {
    const batchSize = 100;
    for (let start = 0; start < rows.length; start += batchSize) {
        const batch = rows.slice(start, start + batchSize);

        // An existing or concurrently authored row must fail, never get overwritten by a retry.
        const inserted: QueryResult = await runner.query(`INSERT INTO ${migrationIdentifier(table)}
            (${columns.map(migrationIdentifier).join(', ')}) VALUES ${batch.map(() => rowClause).join(', ')}`, batch.flat(), true);
        if (inserted.affected !== batch.length) refuseTarget('conversion insert count differs from the plan');
    }
}

/** Prepare bound policy columns with explicit original tracking, leaving initializer clocks to the database. */
async function insertConversionPolicies(runner: QueryRunner, rows: readonly PermissionConversionPolicy[], personal: boolean): Promise<void> {
    const table = personal ? tables.personal : tables.audience;
    const subjectColumns = personal ? ['profile_id', 'created_by'] : ['audience'];
    const columns = ['id', 'resource_type', 'resource_id', ...subjectColumns,
        'created_at', 'updated_at', 'policy_json', 'policy_layout', 'policy_allow', 'policy_deny'];
    const clause = `(?, ?, ?, ${personal ? '?, ?' : '?'}, COALESCE(?, CURRENT_TIMESTAMP(6)), COALESCE(?, CURRENT_TIMESTAMP(6)), ?, ?, ?, ?)`;

    // Both policy families have their own numerical identities and scope.
    const values = rows.map(row => [row.id, row.root.type, row.root.id,
        ...(personal ? [row.profileId, row.createdBy] : [row.audience]),
        row.createdAt, row.updatedAt, row.canonical, row.layout, row.allow, row.deny]);
    await insertConversionRows(runner, table, columns, clause, values);
}

/**
 * Apply and reconcile the selected conversion on one held DML transaction.
 * The caller retains ownership of commit and rollback. The body checks the actual installed storage,
 * then reconciles all target writes and retained source rows before the caller can commit.
 */
export async function writeLegacyPermissionConversion(runner: QueryRunner, initial: PermissionConversionPreflight): Promise<void> {
    await removeVerifiedLegacyPermissionOrphans(runner, initial.plan.orphanedSources);
    await insertConversionPolicies(runner, initial.missingPolicies.filter(row => row.audience !== null), false);
    await insertConversionPolicies(runner, initial.missingPolicies.filter(row => row.profileId !== null), true);
    await insertConversionRows(runner, tables.acceptance, ['resource_type', 'resource_id', 'capability', 'responsibility'],
        '(?, ?, ?, ?)', initial.missingAcceptances.map(({root, pair}) => [root.type, root.id,
            encodePermissionIdentifier(pair.capability, 'capability'), encodePermissionIdentifier(pair.responsibility, 'responsibility')]));

    // Check every complete target row, actual optional pair and surviving original before acknowledging success.
    const final = await preflightLegacyPermissionConversion(runner);
    const removed = new Set(initial.plan.orphanedSources);
    const expectedOriginals = initial.plan.originals.filter(row => !removed.has(row));
    const expectedAcceptances = new Set(initial.plan.acceptances.map(plannedAcceptanceKey));
    if (final.missingPolicies.length || final.missingAcceptances.length || final.plan.orphanedSources.length
        || final.plan.acceptances.length !== expectedAcceptances.size
        || final.plan.acceptances.some(entry => !expectedAcceptances.has(plannedAcceptanceKey(entry)))
        || JSON.stringify(final.plan.originals) !== JSON.stringify(expectedOriginals)) {
        refuseTarget('conversion did not reconcile with the retained source and target plan');
    }
}

/** Read only the two exact predecessor table names. A case alias or nontransactional table must survive untouched. */
async function readPredecessorTables(runner: QueryRunner): Promise<string[]> {
    const engines = await getMigrationTableEngines(runner, predecessorTables);
    if (engines.some(row => !predecessorTables.some(name => row.tableName === name) || row.engine?.toLowerCase() !== 'innodb')) {
        refuse('missing or incompatible legacy table engine');
    }
    return predecessorTables.filter(name => engines.some(row => row.tableName === name));
}

/** Check for one actual row without loading its contents or initializing any permission defaults. */
async function hasRows(runner: QueryRunner, table: string): Promise<boolean> {
    const rows: unknown[] = await runner.query(`SELECT 1 FROM ${migrationIdentifier(table)} LIMIT 1`);
    return rows.length > 0;
}

/** Refuse owned triggers and visible reference definitions before retiring any predecessor permission storage. */
async function admitPredecessorRetirement(runner: QueryRunner): Promise<void> {
    const placeholders = predecessorTables.map(() => '?').join(', ');
    const programs = [
        {table: 'VIEWS', scope: 'TABLE_SCHEMA', definition: 'VIEW_DEFINITION'},
        {table: 'ROUTINES', scope: 'ROUTINE_SCHEMA', definition: 'ROUTINE_DEFINITION'},
        {table: 'EVENTS', scope: 'EVENT_SCHEMA', definition: 'EVENT_DEFINITION'},
        {table: 'TRIGGERS', scope: 'TRIGGER_SCHEMA', definition: 'ACTION_STATEMENT'},
    ];
    const direct = [
        `SELECT 1 FROM information_schema.TRIGGERS
            WHERE EVENT_OBJECT_SCHEMA = DATABASE() AND EVENT_OBJECT_TABLE IN (${placeholders})`,
        `SELECT 1 FROM information_schema.KEY_COLUMN_USAGE
            WHERE REFERENCED_TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IN (${placeholders})`,
    ];

    // Detect references by name in stored definitions without executing or deleting those objects.
    const indirect = programs.map(({table, scope, definition}) => {

        // A hidden definition cannot establish that dropping either predecessor table is safe.
        const names = predecessorTables.map(() => `LOCATE(?, LOWER(${definition})) > 0`).join(' OR ');
        return `SELECT 1 FROM information_schema.${table} WHERE ${scope} = DATABASE() AND (${definition} IS NULL OR ${names})`;
    });
    const statements = [...direct, ...indirect];
    const dependencies: unknown[] = await runner.query(`${statements.join(' UNION ALL ')} LIMIT 1`, statements.flatMap(() => predecessorTables));
    if (dependencies.length) refuse('unreviewed side effect on predecessor permission retirement');
}

/** Drain the reconciled rows and verified live item permissions in the same transaction that wrote the normalized permissions. */
async function drainPredecessorRows(runner: QueryRunner, plan: PermissionConversionPlan): Promise<void> {
    const removed = new Set(plan.orphanedSources);
    const retained = plan.originals.filter(source => !removed.has(source));
    for (const table of predecessorTables) {
        const expected = retained.filter(source => (source.audience === null) === (table === legacyPersonal)).length;
        if (!expected) continue;

        const result: QueryResult = await runner.query(`DELETE FROM ${migrationIdentifier(table)}`, [], true);
        if (result.affected !== expected) refuse('predecessor permission rows changed during conversion');
    }
}

/**
 * Copy and drain permission rows in either direction on a single held transaction.
 * The held SQL connection uses UTC for every timestamp read, bound write and comparison so a repeated
 * local clock time cannot collapse two different saved instants. Restore that connection's original zone.
 */
async function writePermissionConversionTransaction(runner: QueryRunner, reverting = false): Promise<void> {
    const [session] = await runner.query('SELECT @@session.time_zone AS timeZone');
    const timeZone: unknown = session?.timeZone;
    if (typeof timeZone !== 'string') refuse('could not identify the migration session time zone');
    const ownsTransaction = !runner.isTransactionActive;

    let conversionError: unknown;
    try {

        // A driver Date setting cannot control the SQL session that formats and reinterprets saved timestamps.
        await runner.query('SET SESSION time_zone = ?', ['+00:00']);

        // Revert DDL may implicitly commit the executor's transaction without changing the runner's depth.
        // Restart the server transaction directly so the native executor still owns its ledger write and commit.
        if (ownsTransaction) await runner.startTransaction();
        else await runner.query('START TRANSACTION');
        if (reverting) {
            await restoreLegacyPermissionRows(runner);
        } else {
            const initial = await preflightLegacyPermissionConversion(runner);
            await writeLegacyPermissionConversion(runner, initial);
            await drainPredecessorRows(runner, initial.plan);
        }
        if (ownsTransaction) await runner.commitTransaction();
    } catch (error) {
        conversionError = error;
        if (ownsTransaction && runner.isTransactionActive) await runner.rollbackTransaction().catch(() => undefined);
        throw error;
    } finally {

        // The executor may reuse this runner for another migration or return its connection to the pool.
        try {
            await runner.query('SET SESSION time_zone = ?', [timeZone]);
        } catch (error) {
            if (conversionError === undefined) throw error;
            throw new AggregateError([conversionError, error], 'Permission conversion and SQL session time zone restoration failed');
        }
    }
}

/** Conversion never creates Group, membership or Permission Link state. */
async function assertNoUnconvertedTargetState(runner: QueryRunner): Promise<void> {
    for (const table of unconvertedTargets) {
        if (await hasRows(runner, table)) refuseTarget('pre-existing target Group or Permission Link state');
    }
}

/** Check the least possible completed conversion for each actual predecessor root. */
async function assertDrainedRootPolicies(runner: QueryRunner): Promise<void> {
    const policies = await readPolicies(runner, false);
    const profilePolicies = new Map(policies.filter(policy => policy.subject === 'profile')
        .map(policy => [rootKey(policy.resourceType, policy.resourceId), policy]));
    const roots = await readRoots(runner, await readConversionProfiles(runner));
    for (const root of roots.values()) {
        const policy = profilePolicies.get(rootKey(root.type, root.id));
        if (!policy) refuseTarget('incomplete normalized Profile initialization after predecessor drain');

        // A conversion must supply these Profile Allows even when the original resource had no authored row.
        const actual = readStoredPermissionCanonical(policy.canonical);
        const initialized = existingPermissionProfileCells(root.type).every(expected => actual.cells.some(cell =>
            cell.capability === expected.capability && cell.responsibility === expected.responsibility && cell.value === expected.value));
        if (!initialized) refuseTarget('incomplete normalized Profile initialization after predecessor drain');

        // The runtime consumes derived words. Correct JSON alone cannot prove the initialized permission can be used.
        if (!actual.cells.every(isFrozenConversionCell)) refuseTarget('unexpected normalized Profile decision after predecessor drain');
        const compiled = encodeLegacyConversionCells(actual.cells);
        if (!policyMatches(policy, {root, id: policy.id, sourceIds: [], audience: 'profile', profileId: null,
            createdBy: null, createdAt: null, updatedAt: null, ...compiled})) {
            refuseTarget('inconsistent normalized Profile encoding after predecessor drain');
        }
    }
}

/** Determine whether the normal predecessor conversion still has source or default initialization to apply. */
async function needsPredecessorConversion(runner: QueryRunner, sourceTables: readonly string[]): Promise<boolean> {
    for (const table of sourceTables) {
        if (!await hasRows(runner, table)) continue;
        if (sourceTables.length !== predecessorTables.length) refuse('incomplete predecessor permission tables still contain rows');
        return true;
    }
    await assertNoUnconvertedTargetState(runner);

    // A surviving empty table can be retired only after the normalized Profile initialization is present.
    if (sourceTables.length !== predecessorTables.length) {
        await assertDrainedRootPolicies(runner);
        return false;
    }
    for (const table of Object.values(tables)) {
        if (!await hasRows(runner, table)) continue;
        await assertDrainedRootPolicies(runner);
        return false;
    }
    return true;
}

/** Collect selected symbolic pairs without interpreting unsupported decisions as positive authority. */
function readRollbackPolicyCells(row: Pick<PermissionConversionStoredPolicy, 'canonical' | 'layout' | 'allowBytes' | 'denyBytes'>) {
    const allow = new Set<string>();
    const deny = new Set<string>();
    const {allowBytes, denyBytes} = row;
    if (row.layout !== 'surveyor-policy-words/le32/1' || !Buffer.isBuffer(allowBytes) || !Buffer.isBuffer(denyBytes)) {
        return {allow, deny, unavailable: true};
    }

    // An Allow needs agreement between the stored decision and its actual compiled bit.
    // A recorded Deny takes precedence even if its compiled evidence disagrees.
    try {
        for (const cell of readStoredPermissionCanonical(row.canonical).cells) {
            const candidate = {...cell, value: 'allow'} as const;
            if (!isFrozenConversionCell(candidate)) continue;
            const index = conversionPairIndex(candidate);
            const bit = 1 << (index % 8);
            const byte = Math.floor(index / 8);
            const key = permissionPairKey(cell.capability, cell.responsibility);
            if (cell.value === 'deny' || ((denyBytes[byte] ?? 0) & bit)) deny.add(key);
            else if ((allowBytes[byte] ?? 0) & bit) allow.add(key);
        }
    } catch (error) {
        if (!(error instanceof TypeError || error instanceof SyntaxError)) throw error;
        return {allow: new Set<string>(), deny: new Set<string>(), unavailable: true};
    }
    return {allow, deny, unavailable: false};
}

/** Select representable bits while enforcing the current Reads the older operations did not check. */
function rollbackMask(host: PermissionConversionHost, allowed: ReadonlySet<string>, blocked: ReadonlySet<string>,
    prerequisiteReads: ReadonlySet<string>): number {
    if (blocked.has('*')) return 0;
    let mask = 0;

    // Old unrestricted delegation and Event administration cannot be expressed as
    // equivalent grants by selecting a finite set of current operation Allows.
    for (const [bit, operations] of Object.entries(rollbackOperations[host])) {
        const uses = operations.map(operation => permissionPairKey(operation, 'use'));
        if (!uses.every(key => allowed.has(key) && !blocked.has(key))) continue;

        // The effect still belongs to this row. Only its prerequisites can be
        // supplied by a lower audience guaranteed to apply to all recipients.
        const reads = (rollbackOperationReads[host][Number(bit)] ?? rollbackRead)
            .map(capability => permissionPairKey(capability, 'use'));
        if (reads.every(key => !blocked.has(key) && (allowed.has(key) || prerequisiteReads.has(key)))) mask |= Number(bit);
    }
    return mask;
}

/** Match saved UUID case variants without changing the physical spelling copied into a predecessor row. */
function rollbackRootKey(type: string, id: string): string {
    return rootKey(type, uuidKey(id));
}

/** Read actual legacy recipients and roots, including their literal physical identifiers. */
async function readRollbackRoots(runner: QueryRunner) {
    const roots = new Map<string, Pick<PermissionConversionRoot, 'id' | 'type' | 'eventId'>>();
    for (const [type, table] of Object.entries(rootTables)) {

        // Ownership and Event completeness are not prerequisites for representing a local legacy grant.
        const relationship = type === 'event' ? 'NULL' : 'event_id';
        const rows: Array<Pick<PermissionConversionRoot, 'id' | 'type' | 'eventId'>> = await runner.query(
            `SELECT ? AS type, id, ${relationship} AS eventId FROM ${migrationIdentifier(table)}`, [type]);
        for (const row of rows) {
            if (row.id) roots.set(rollbackRootKey(row.type, row.id), row);
        }
    }
    return roots;
}

/** Record possible exception pairs from every source that an old additive default mask could otherwise override. */
async function readRollbackDenials(runner: QueryRunner, personal: readonly PermissionConversionStoredPolicy[],
    audience: readonly PermissionConversionStoredPolicy[]) {
    const groups: Pick<PermissionConversionStoredPolicy, 'resourceType' | 'resourceId' | 'canonical' | 'layout' | 'allowBytes' | 'denyBytes'>[] =
        await runner.query(`SELECT resource_type AS resourceType, resource_id AS resourceId, policy_json AS canonical,
            policy_layout AS layout, policy_allow AS allowBytes, policy_deny AS denyBytes FROM permission_groups g
            WHERE EXISTS (SELECT 1 FROM permission_group_members m WHERE m.group_id = g.id)`);
    const byResource = new Map<string, Map<string, Set<string>>>();

    // Group and named decisions can qualify within any identified audience. Their Allows
    // do not create persistent grants for other subjects during rollback.
    function record(row: Pick<PermissionConversionStoredPolicy, 'resourceType' | 'resourceId' | 'canonical' | 'layout' | 'allowBytes' | 'denyBytes'>,
        subject: string) {
        const {deny, unavailable} = readRollbackPolicyCells(row);
        if (unavailable) deny.add('*');
        if (!deny.size) return;
        const resource = rollbackRootKey(row.resourceType, row.resourceId);
        const bySubject = byResource.get(resource) ?? new Map<string, Set<string>>();
        const keys = bySubject.get(subject) ?? new Set<string>();
        for (const key of deny) keys.add(key);
        bySubject.set(subject, keys);
        byResource.set(resource, bySubject);
    }
    for (const row of audience) record(row, row.subject);
    for (const row of groups) record(row, 'group');
    for (const row of personal) record(row, 'personal');
    return byResource;
}

/** Find accepted, potentially restricting Event decisions that a predecessor local default cannot express. */
async function readInheritedRollbackDenials(runner: QueryRunner, roots: Awaited<ReturnType<typeof readRollbackRoots>>,
    denials: Awaited<ReturnType<typeof readRollbackDenials>>) {
    const inherited = new Map<string, Set<string>>();
    const acceptances: PermissionConversionStoredAcceptance[] = await runner.query(`SELECT resource_type AS resourceType,
        resource_id AS resourceId, capability, responsibility FROM permission_acceptances`);
    for (const row of acceptances) {
        const resource = rollbackRootKey(row.resourceType, row.resourceId);
        const eventId = roots.get(resource)?.eventId;
        if (!eventId) continue;
        const event = rollbackRootKey('event', eventId);
        const eventDenials = roots.has(event) ? denials.get(event) : undefined;
        if (!eventDenials) continue;

        // A malformed optional pair has no recoverable symbolic predecessor identity.
        let key: string;
        try {
            key = permissionPairKey(decodePermissionIdentifier(row.capability, 'capability'),
                decodePermissionIdentifier(row.responsibility, 'responsibility'));
        } catch (error) {
            if (!(error instanceof TypeError)) throw error;
            continue;
        }
        if (![...eventDenials.values()].some(keys => keys.has(key) || keys.has('*'))) continue;
        const keys = inherited.get(resource) ?? new Set<string>();
        keys.add(key);
        inherited.set(resource, keys);
    }
    return inherited;
}

/** Keep the old additive audience mask from bypassing a potentially applicable normalized Deny. */
function rollbackAudienceDenials(row: PermissionConversionStoredPolicy, own: ReadonlySet<string>,
    denials: ReadonlyMap<string, ReadonlySet<string>> | undefined, inherited: ReadonlySet<string> | undefined): Set<string> {
    const blocked = new Set(own);
    const priority = rollbackSourcePriority.get(row.subject)!;
    for (const [subject, keys] of denials ?? []) {
        const rank = rollbackSourcePriority.get(subject)!;
        if (subject === row.subject || rank <= priority) continue;
        for (const key of keys) blocked.add(key);
    }
    for (const key of inherited ?? []) blocked.add(key);
    return blocked;
}

/** Find prerequisite Allows every recipient of the row can use, even if the row does not own them. */
function rollbackPrerequisiteReads(resource: string, priority: number, broad: ReadonlyMap<string, ReturnType<typeof readRollbackPolicyCells>>,
    denials: ReadonlyMap<string, ReadonlySet<string>> | undefined, inherited: ReadonlySet<string> | undefined): Set<string> {
    const reads = new Set<string>();
    for (const audience of ['everyone', 'profile']) {
        if (rollbackSourcePriority.get(audience)! >= priority) break;
        const source = broad.get(resource + ':' + audience);
        if (!source) continue;
        if (source.unavailable) reads.clear();
        for (const key of source.deny) reads.delete(key);
        for (const key of source.allow) reads.add(key);
    }

    // Account-branch, Participant and Group decisions may override those broad Allows.
    // They contribute no guaranteed positive prerequisite because their membership can change.
    for (const [subject, keys] of denials ?? []) {
        const rank = rollbackSourcePriority.get(subject)!;
        if (rank <= rollbackSourcePriority.get('profile')! || rank >= priority) continue;
        if (keys.has('*')) reads.clear();
        for (const key of keys) reads.delete(key);
    }
    for (const key of inherited ?? []) reads.delete(key);
    return reads;
}

/** Project retained policy headers and safe masks, then drain the normalized tables in the same transaction. */
async function restoreLegacyPermissionRows(runner: QueryRunner): Promise<void> {
    const profileRows: Array<Pick<PermissionConversionRoot, 'id'>> = await runner.query('SELECT id FROM profiles');
    const profiles = indexByUuid(profileRows, row => row.id);
    const roots = await readRollbackRoots(runner);
    const personal = await readPolicies(runner, true);
    const audience = await readPolicies(runner, false);
    const denials = await readRollbackDenials(runner, personal, audience);
    const inherited = await readInheritedRollbackDenials(runner, roots, denials);
    const broad = new Map(audience.filter(row => row.subject === 'everyone' || row.subject === 'profile')
        .map(row => [rollbackRootKey(row.resourceType, row.resourceId) + ':' + row.subject, readRollbackPolicyCells(row)]));
    const personalValues: unknown[][] = [];
    const audienceValues: unknown[][] = [];

    // Preserve IDs and tracking for representable subjects, including explicitly empty masks.
    for (const row of personal) {
        const key = rollbackRootKey(row.resourceType, row.resourceId);
        const root = roots.get(key);
        const profile = profiles.get(uuidKey(row.subject));
        if (!root || !profile?.id) continue;
        const {allow, deny} = readRollbackPolicyCells(row);
        const reads = rollbackPrerequisiteReads(key, rollbackSourcePriority.get('personal')!, broad, denials.get(key), inherited.get(key));
        personalValues.push([row.id, root.type, root.id, profile.id, row.createdBy,
            rollbackMask(root.type, allow, deny, reads), row.createdAt, row.updatedAt]);
    }
    for (const row of audience) {
        const key = rollbackRootKey(row.resourceType, row.resourceId);
        const root = roots.get(key);
        const subject = reversedAudiences.get(row.subject);
        if (!root || !subject) continue;
        const {allow, deny} = readRollbackPolicyCells(row);
        const blocked = rollbackAudienceDenials(row, deny, denials.get(key), inherited.get(key));
        const reads = rollbackPrerequisiteReads(key, rollbackSourcePriority.get(row.subject)!, broad, denials.get(key), inherited.get(key));

        // The predecessor also applied a child's Participant mask to its Event owner.
        // A later relink or cancelled registration can make that owner an extra recipient.
        // On an Event itself, both versions already grant its owner authority independently.
        const mask = row.subject === 'participant' && root.type !== 'event' ? 0 : rollbackMask(root.type, allow, blocked, reads);
        audienceValues.push([row.id, root.type, root.id, subject, mask, row.createdAt, row.updatedAt]);
    }

    await insertConversionRows(runner, legacyPersonal,
        ['id', 'entity_type', 'entity_id', 'profile_id', 'created_by', 'perms', 'created_at', 'updated_at'],
        '(?, ?, ?, ?, ?, ?, ?, ?)', personalValues);
    await insertConversionRows(runner, legacyAudience,
        ['id', 'entity_type', 'entity_id', 'audience', 'perms', 'created_at', 'updated_at'],
        '(?, ?, ?, ?, ?, ?, ?)', audienceValues);

    // The preceding UUID migration owns normalization DDL. Empty its tables child-first
    // here so that the native forward conversion can also run again after this one revert.
    for (const table of [...PERMISSION_STORAGE_TABLES].reverse()) await runner.query(`DELETE FROM ${migrationIdentifier(table)}`);
}

/** Restore the tracked legacy stores at their position after UUID conversion. */
async function restoreLegacyPermissionTables(runner: QueryRunner): Promise<void> {
    const existing = await readPredecessorTables(runner);
    await admitLegacySchema(runner, existing);
    if (!existing.includes(legacyPersonal)) {
        await assertMigrationForeignKeyNameAvailable(runner, legacyPersonal, 'FK_8c6662705ae5eb730b1fb9c9a61');
    }

    // Existing installations keep their baseline table default. Fresh setup uses the
    // frozen baseline default, which is also present on the retained Profile table.
    const [encoding] = await runner.query(`SELECT c.CHARACTER_SET_NAME AS characterSet, t.TABLE_COLLATION AS collation
        FROM information_schema.TABLES t JOIN information_schema.COLLATION_CHARACTER_SET_APPLICABILITY c
        ON t.TABLE_COLLATION = c.COLLATION_NAME
        WHERE BINARY t.TABLE_SCHEMA = BINARY DATABASE() AND BINARY t.TABLE_NAME = BINARY 'profiles'`);
    if (typeof encoding?.characterSet !== 'string' || typeof encoding.collation !== 'string') {
        refuse('missing baseline table encoding for reversal');
    }
    const characterSet = migrationIdentifier(encoding.characterSet);
    const collation = migrationIdentifier(encoding.collation);
    for (const [table, definition] of Object.entries(predecessorDefinitions)) {
        if (existing.includes(table)) continue;
        await runner.query(`${definition} DEFAULT CHARACTER SET ${characterSet} COLLATE ${collation}`);
    }
    await admitLegacySchema(runner);
}

/** Convert once on the normal TypeORM path and remove only empty, recognized predecessor tables. */
export class ConvertPermissions1795564800000 implements MigrationInterface {
    public readonly name = 'ConvertPermissions1795564800000';
    public readonly transaction = false;

    /** Keep the DML transaction separate from DDL that commits independently on MariaDB and MySQL. */
    public async up(runner: QueryRunner): Promise<void> {
        if (runner.isTransactionActive || runner.isReleased) refuse('conversion requires a fresh TypeORM migration runner');
        await assertPermissionConversionSession(runner);
        const definitions = await admitTargetSchema(runner);
        await assertReceivingSchema(runner, definitions);
        await assertReceivingColumns(runner, sessionTable, ['expiredAt', 'id', 'json', confirmationColumn, 'destroyedAt']);
        const sourceTables = await readPredecessorTables(runner);

        // With no predecessor left, TypeORM records completion without changing application data or schema.
        if (!sourceTables.length) return;

        // Admit all surviving metadata before mutating any data. A previous DROP may have left one empty table.
        await admitPredecessorRetirement(runner);
        await admitLegacySchema(runner, sourceTables);
        if (await needsPredecessorConversion(runner, sourceTables)) await writePermissionConversionTransaction(runner);

        // MariaDB may commit only a prefix of table drops. All source rows have already been reconciled and drained.
        for (const table of sourceTables) {
            if (await hasRows(runner, table)) refuse('predecessor permission table is not empty after conversion');
        }
        for (const table of sourceTables) await runner.query(`DROP TABLE ${migrationIdentifier(table)}`);
    }

    /** Reconstruct supported predecessor policies from current data on the ordinary TypeORM path. */
    public async down(runner: QueryRunner): Promise<void> {
        if (runner.isReleased) refuse('conversion requires an available TypeORM migration runner');
        const definitions = await admitTargetSchema(runner);
        await assertReceivingSchema(runner, definitions);
        await admitPredecessorRetirement(runner);

        // Reject a dependency outside the owned tables before a normalized delete can cascade into it.
        if (await migrationTablesHaveExternalReferences(runner, PERMISSION_STORAGE_TABLES)) {
            refuseTarget('unreviewed normalized permission reference during reversal');
        }

        // DDL can commit before the data copy. An interrupted attempt can reuse either restored table.
        await restoreLegacyPermissionTables(runner);
        await writePermissionConversionTransaction(runner, true);
    }
}
