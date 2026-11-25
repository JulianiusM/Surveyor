/**
 * Prepares lossless normalized conversion on a caller-held TypeORM migration transaction.
 * Inspect every legacy source before constructing target rows. The separate O1 write
 * operation deletes only verified orphaned permission rows on the same held transaction.
 * This module stays outside migration registration until conversion is authorized.
 */

import type {QueryRunner} from 'typeorm';
import type {
    PermissionConversionAcceptance, PermissionConversionCell, PermissionConversionHost, PermissionConversionItemReference,
    PermissionConversionPlan, PermissionConversionPolicy,
    PermissionConversionPolicyDraft, PermissionConversionRefusal, PermissionConversionRefusalEvidence, PermissionConversionRoot,
    PermissionConversionSource, PermissionConversionSourceConflict,
} from '../../types/server/MigrationTypes';
import {ENTITY_ITEMS} from '../../common/lib/entityIdentity';
import {permissionPairKey} from '../../common/lib/permissionIdentifiers';
import {isUuidIdentity} from '../../common/lib/uuid';
import {getMigrationColumnStorage} from '../modules/database/utils/migrations/columns';
import {getMigrationTableEngines, migrationIndexMatches} from '../modules/database/utils/migrations/metadata';
import {
    encodeLegacyConversionCells, existingPermissionProfileCells, isExistingPermissionAssociationCell,
    isPermissionConversionHost, mapPermissionConversionMask,
} from './permissionConversionMapping';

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
export const legacyPermissionTables = Object.freeze({audience: 'entity_permissions', personal: 'entity_admin_assignments'});
const {audience: legacyAudience, personal: legacyPersonal} = legacyPermissionTables;
const maxIdentity = 0x7fff_ffff;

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
export async function readPermissionConversionSources(runner: QueryRunner): Promise<PermissionConversionSource[]> {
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
async function admitLegacySchema(runner: QueryRunner): Promise<void> {
    const owningTables = [...Object.values(rootTables), ...Object.values(legacyItemTables).map(item => item.table)];
    const names = [...owningTables, 'profiles', legacyAudience, legacyPersonal];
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
    for (const table of [legacyAudience, legacyPersonal]) {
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

            // Both live items and approved orphan candidates stay outside normalized policy drafts.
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

/**
 * Obtain a complete inspected source plan on the migration's selected held transaction.
 * The later operator-controlled activation must stop incompatible writers. This pure read
 * stage grants no approval to write, register a migration or activate the normalized readers.
 */
export async function prepareLegacyPermissionConversion(runner: QueryRunner): Promise<PermissionConversionPlan> {
    if (!runner.isTransactionActive) refuse('a held migration transaction is required');
    await admitLegacySchema(runner);
    const profileRows: Array<Pick<PermissionConversionRoot, 'id'>> = await runner.query('SELECT id FROM profiles ORDER BY BINARY id');
    const profiles = new Set<string>();
    for (const {id} of profileRows) {
        requireCanonicalId(id);
        if (profiles.has(id)) refuse('duplicate physical Profile identity');
        profiles.add(id);
    }
    const roots = await readRoots(runner, profiles);
    const originals = await readPermissionConversionSources(runner);
    const {drafts, conflicts, orphanedSources, eventLocationAndDateOmissionSources} = await readPolicyDrafts(runner, roots, profiles, originals);
    assertSupportedSourceMappings(conflicts);
    const acceptances = readAssociationAcceptances(roots, drafts);
    return {originals, orphanedSources, eventLocationAndDateOmissionSources, acceptances, policies: preparePolicyRows(drafts)};
}

/** Identify the exact owning table allowed to participate in O1. */
export function legacyPermissionOrphanOwningTable(type: string, id: string): string {
    requireCanonicalId(id);
    const table = isPermissionConversionHost(type) ? rootTables[type] : legacyItemStorage(type)?.table;
    return table ?? refuse('unrecognized legacy orphan target');
}
