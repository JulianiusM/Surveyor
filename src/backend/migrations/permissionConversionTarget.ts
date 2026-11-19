/**
 * Compares the prepared legacy conversion plan against the real normalized predecessor schema.
 * This is read-only TypeORM migration preparation. Exact existing target contents can be
 * recognized without replacing them; unmapped target writes, keys and side effects refuse.
 * O1 has a separate write preparation entry. No target writer or registration occurs here.
 */

import type {QueryResult, QueryRunner} from 'typeorm';
import type {PermissionConversionAcceptance, PermissionConversionPolicy, PermissionConversionPreflight,
    PermissionConversionRoot, PermissionConversionSource, PermissionConversionStoredAcceptance, PermissionConversionStoredPolicy
} from '../../types/server/MigrationTypes';
import {migrationIdentifier} from '../modules/database/utils/migrations/columns';
import {getMigrationChecks, getMigrationTableEngines, migrationIndexMatches} from '../modules/database/utils/migrations/metadata';
import {decodePermissionIdentifier, readStoredPermissionCanonical, storePermissionCanonical} from '../modules/database/utils/permissionPolicyEncoding';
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

/** Check actual predecessor storage at the named target tables without synchronizing or changing schema. */
async function admitTargetSchema(runner: QueryRunner): Promise<void> {
    const names = [...Object.values(tables), ...unconvertedTargets];
    const engines = await getMigrationTableEngines(runner, names);
    if (engines.length !== names.length || engines.some(row => row.engine?.toLowerCase() !== 'innodb')) {
        refuseTarget('missing or incompatible table engine');
    }
    const checks = await getMigrationChecks(runner, Object.values(tables), 'legacy permission conversion');

    // Unknown triggers could write unrelated business state during a future conversion.
    const triggers: unknown[] = await runner.query(`SELECT 1 FROM information_schema.TRIGGERS
        WHERE TRIGGER_SCHEMA = DATABASE() AND EVENT_OBJECT_TABLE IN (?, ?, ?) LIMIT 1`, Object.values(tables));
    if (triggers.length) refuseTarget('unreviewed trigger on a permission table');

    // Check the frozen key order and required payload storage at each target this plan could populate.
    for (const [family, table] of Object.entries(tables)) {
        const metadata = await runner.getTable(table);
        if (!metadata) refuseTarget('missing permission table');
        const created = metadata.findColumnByName('created_at');
        const updated = metadata.findColumnByName('updated_at');
        if (created?.type !== 'timestamp' || updated?.type !== 'timestamp'
            || created.precision !== 6 || updated.precision !== 6 || created.isNullable || updated.isNullable) {
            refuseTarget('incompatible permission tracking columns');
        }

        // MariaDB JSON uses a single built-in validity check; other checks need separate evidence.
        const tableChecks = checks.filter(check => check.tableName === table);
        const jsonChecks = tableChecks.filter(check => check.clause.replace(/[\s`]/gu, '').toLowerCase() === 'json_valid(policy_json)');
        if (tableChecks.length !== jsonChecks.length) refuseTarget('unreviewed permission constraint');
        if (family === 'acceptance') {
            const capability = metadata.findColumnByName('capability');
            const responsibility = metadata.findColumnByName('responsibility');
            if (capability?.type !== 'varbinary' || capability.length !== '384' || capability.isNullable
                || responsibility?.type !== 'varbinary' || responsibility.length !== '96' || responsibility.isNullable
                || !await migrationIndexMatches(runner, table, 'PRIMARY', ['resource_type', 'resource_id', 'capability', 'responsibility'], true)) {
                refuseTarget('incompatible relationship pair identity or encoding');
            }
            continue;
        }

        const id = metadata.findColumnByName('id');
        const json = metadata.findColumnByName('policy_json');
        const allow = metadata.findColumnByName('policy_allow');
        const deny = metadata.findColumnByName('policy_deny');
        const layout = metadata.findColumnByName('policy_layout');
        const validJsonStorage = json?.type === 'json' || json?.type === 'longtext' && jsonChecks.length === 1;
        const subject = family === 'personal' ? 'profile_id' : 'audience';
        if (!id?.isPrimary || !id.isGenerated || id.type !== 'int' || id.unsigned || !validJsonStorage || json?.isNullable
            || allow?.type !== 'longblob' || allow.isNullable || deny?.type !== 'longblob' || deny.isNullable
            || layout?.type !== 'varchar' || layout.length !== '64' || layout.isNullable
            || !await migrationIndexMatches(runner, table, 'PRIMARY', ['id'], true)
            || !await migrationIndexMatches(runner, table, 'uk_permission_' + family + '_subject', ['resource_type', 'resource_id', subject], true)) {
            refuseTarget('incompatible normalized policy columns or identity');
        }
        if (family === 'personal' && !metadata.foreignKeys.some(key => key.columnNames.join() === 'profile_id'
            && key.referencedTableName === 'profiles' && key.referencedColumnNames.join() === 'id'
            && key.onDelete === 'CASCADE' && key.onUpdate === 'CASCADE')) {
            refuseTarget('incompatible normalized named Profile lifetime');
        }
    }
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

/** Retain only the stored binary pairs that exactly match the approved relationship plan. */
async function matchedAcceptances(runner: QueryRunner,
    expected: readonly PermissionConversionAcceptance[]): Promise<PermissionConversionAcceptance[]> {
    const actual: PermissionConversionStoredAcceptance[] = await runner.query(`SELECT resource_type AS resourceType,
        resource_id AS resourceId, capability, responsibility FROM permission_acceptances
        ORDER BY resource_type, resource_id, capability, responsibility`);
    const pending = new Map(expected.map(entry => [pairKey(entry.root.type, entry.root.id,
        entry.pair.capability, entry.pair.responsibility), entry]));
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
 * Missing and already exact rows are distinguished; target Groups or Links, extra
 * rows and any nonmatching values must survive unchanged for separate reconciliation.
 * Existing admitted data supplies the entire optional set, including an empty set.
 */
export async function preflightLegacyPermissionConversion(runner: QueryRunner): Promise<PermissionConversionPreflight> {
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
    return {plan: {...plan, acceptances: matched}, missingPolicies: missing, missingAcceptances: []};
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
