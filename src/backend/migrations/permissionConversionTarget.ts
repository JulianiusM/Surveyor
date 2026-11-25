/**
 * Compares the prepared legacy conversion plan against the real normalized predecessor schema.
 * Exact existing target contents can be recognized without replacing them. Incompatible storage,
 * unmapped target writes and unsafe side effects refuse. Complete writes reconcile their plan on
 * the supplied transaction. The TypeORM candidate separately admits the native tracking table.
 */

import type {DataSource, QueryResult, QueryRunner} from 'typeorm';
import type {PermissionConversionAcceptance, PermissionConversionPolicy, PermissionConversionPreflight,
    PermissionConversionRoot, PermissionConversionSource, PermissionConversionStoredAcceptance, PermissionConversionStoredPolicy
} from '../../types/server/MigrationTypes';
import type {DeferredDatabaseAction} from '../../types/server/UtilTypes';
import {migrationIdentifier} from '../modules/database/utils/migrations/columns';
import {getMigrationChecks, getMigrationTableEngines, migrationIndexMatches} from '../modules/database/utils/migrations/metadata';
import {
    decodePermissionIdentifier, encodePermissionIdentifier, readStoredPermissionCanonical, storePermissionCanonical,
} from '../modules/database/utils/permissionPolicyEncoding';
import {
    frozenPermissionStorageSchema, inspectFrozenPermissionStorageTable, PERMISSION_STORAGE_TABLES,
} from './1794787200000-CanonicalUuidPermissionStorage';
import {hasExactConfirmationColumn} from './1794960000000-AddPermissionLinkConfirmation';
import {legacyPermissionOrphanOwningTable, legacyPermissionTables, prepareLegacyPermissionConversion} from './permissionConversion';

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

/** Serialize this operator step on the caller's connection, from history admission through completion. */
export async function withPermissionConversionLock<Result>(runner: QueryRunner, convert: DeferredDatabaseAction<Result>): Promise<Result> {
    const key = `SHA2(CONCAT('surveyor:permission-conversion:', DATABASE()), 256)`;
    const [lock] = await runner.query(`SELECT GET_LOCK(${key}, 0) AS acquired`);
    if (Number(lock?.acquired) !== 1) {
        throw new Error('Permission conversion could not acquire the operator lock for the configured database');
    }

    // Keep a conversion refusal even when a broken connection can no longer release its lock explicitly.
    let failed = false;
    try {
        return await convert();
    } catch (error) {
        failed = true;
        throw error;
    } finally {
        try {
            const [lock] = await runner.query(`SELECT RELEASE_LOCK(${key}) AS released`);
            if (Number(lock?.released) !== 1) throw new Error('Permission conversion could not release the operator lock');
        } catch (error) {
            if (!failed) throw error;
        }
    }
}

/** Require transactional TypeORM history with no unreviewed write side effects on the selected database. */
export async function assertPermissionConversionHistory(runner: QueryRunner): Promise<void> {
    const table = runner.connection.options.migrationsTableName ?? 'migrations';
    const [history, extra] = await getMigrationTableEngines(runner, [table]);
    if (extra || history?.tableName !== table || history.engine?.toLowerCase() !== 'innodb') {
        throw new Error('Legacy permission conversion requires an existing InnoDB TypeORM migration history table');
    }

    // TypeORM will insert the completion row after conversion writes. Unknown triggers could escape that rollback boundary.
    const triggers: unknown[] = await runner.query(`SELECT 1 FROM information_schema.TRIGGERS
        WHERE TRIGGER_SCHEMA = DATABASE() AND BINARY EVENT_OBJECT_TABLE = BINARY ? LIMIT 1`, [table]);
    if (triggers.length) throw new Error('Legacy permission conversion refused a trigger on the TypeORM migration history table');
}

/** Check actual predecessor storage at the named target tables without synchronizing or changing schema. */
async function admitTargetSchema(runner: QueryRunner): Promise<void> {
    const engines = await getMigrationTableEngines(runner, PERMISSION_STORAGE_TABLES);
    if (engines.length !== PERMISSION_STORAGE_TABLES.length
        || PERMISSION_STORAGE_TABLES.some(name => !engines.some(row => row.tableName === name && row.engine?.toLowerCase() === 'innodb'))) {
        refuseTarget('missing or incompatible table engine');
    }
    const checks = await getMigrationChecks(runner, PERMISSION_STORAGE_TABLES, 'legacy permission conversion');
    const definitions = await frozenPermissionStorageSchema(runner, await runner.getTable('profiles'));
    const writtenTables = new Set<string>(Object.values(tables));

    // Unknown triggers could write unrelated business state during a future conversion.
    const triggers: unknown[] = await runner.query(`SELECT 1 FROM information_schema.TRIGGERS
        WHERE TRIGGER_SCHEMA = DATABASE() AND EVENT_OBJECT_TABLE IN (?, ?, ?) LIMIT 1`, Object.values(tables));
    if (triggers.length) refuseTarget('unreviewed trigger on a permission table');

    // Apply the predecessor's exact owned-column and reference rules to the current schema even if its migration was recorded.
    for (const definition of definitions) {
        const metadata = await runner.getTable(definition.name);
        if (!metadata) refuseTarget('missing permission table');
        await inspectFrozenPermissionStorageTable(runner, definition, checks, metadata);
        if (!writtenTables.has(definition.name)) continue;

        // Only the expected MariaDB policy JSON check is understood on a table this migration will populate.
        if (checks.some(check => check.tableName === definition.name
            && (definition.name === tables.acceptance || check.clause.replace(/[\s`]/gu, '').toLowerCase() !== 'json_valid(policy_json)'))) {
            refuseTarget('unreviewed permission constraint');
        }
        const unplannedColumn = metadata.columns.some(column => !definition.findColumnByName(column.name)
            && !column.isNullable && column.default == null && !column.asExpression);
        if (unplannedColumn || metadata.foreignKeys.length !== definition.foreignKeys.length) {
            refuseTarget('unreviewed permission write dependency');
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
}

/** Require the exact receiving Session field without inspecting Session values. */
async function assertPermissionConversionSession(runner: QueryRunner): Promise<void> {
    if (!await hasExactConfirmationColumn(runner)) refuseTarget('missing Session Permission Link confirmation column');
}

/** Recheck the receiving schema on a recorded conversion without reinterpreting later normalized policy. */
export async function assertPermissionConversionSchema(runner: QueryRunner): Promise<void> {
    await assertPermissionConversionSession(runner);
    await admitTargetSchema(runner);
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

    // Legacy conversion has no source for independently authored groups, members, or links.
    for (const table of unconvertedTargets) {
        const rows: unknown[] = await runner.query(`SELECT 1 FROM ${migrationIdentifier(table)} LIMIT 1`);
        if (rows.length) refuseTarget('pre-existing target Group or Permission Link state');
    }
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
        LIMIT 1`, [legacyPermissionTables.audience, legacyPermissionTables.personal, legacyPermissionTables.audience, legacyPermissionTables.personal]);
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
        const table = personal ? legacyPermissionTables.personal : legacyPermissionTables.audience;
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
export async function writeLegacyPermissionConversion(runner: QueryRunner): Promise<void> {
    const initial = await prepareLegacyPermissionConversionForWrite(runner);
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

/**
 * Run the data conversion against an admitted, initialized datasource with writers stopped.
 * The caller must establish release eligibility and apply any required schema work first. TypeORM's
 * ordinary transaction owner commits only the reconciled data and rolls it back on refusal or failure.
 * This entry uses the existing conversion plan and writes no migration records or completion markers.
 */
export async function runLegacyPermissionConversion(dataSource: DataSource): Promise<void> {
    await dataSource.transaction(async manager => {
        const runner = manager.queryRunner;
        if (!runner?.isTransactionActive) refuseTarget('a fresh conversion transaction is required');
        await writeLegacyPermissionConversion(runner);
    });
}
