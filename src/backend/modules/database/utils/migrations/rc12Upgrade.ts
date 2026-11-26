/**
 * Identifies the frozen rc.12 checkpoint and its reachable physical prefixes.
 * Pending migrations still own data validation and each transition. This
 * admission rejects unrelated schema before the native executor can write.
 */

import {createHash} from 'node:crypto';
import type {QueryRunner} from 'typeorm';
import {admitLegacySchema} from '../../../../migrations/1795564800000-ConvertPermissions';
import type {MigrationCatalogTable, MigrationSqlEngine} from '../../../../../types/server/MigrationTypes';
import {migrationIdentifier} from './columns';
import {frozenCurrentSchemaTables, matchesFrozenActivityCapacityTrigger, normalizeFrozenTableDefinition, readMigrationCapacityTriggers} from './currentSchema';
import {PERMISSION_STORAGE_TABLES, PREDECESSOR_PERMISSION_TABLES} from './permissionSchema';
import checkpoint from './rc12Checkpoint.json';

const receivingTrackingColumns = /^\s*`(?:created_at|updated_at|created_by)` /u;
const confirmationColumn = /^\s*`permission_link_confirmation` /u;

/** Digest a frozen definition after the shared physical comparison normalization. */
function tableDigest(definition: string): string {
    return createHash('sha256').update(normalizeFrozenTableDefinition(definition)).digest('hex');
}

/**
 * Account for the single staged FK change that can precede its native record.
 * Require the same owning table, local reference and update action and an admitted name.
 */
export function normalizePendingRoleConstraint(definition: string, table: string, canonicalName: string): string {
    const lines = definition.split('\n');
    const related = /^\s*CONSTRAINT `([^`]+)` FOREIGN KEY \(`role_id`\) REFERENCES `activity_roles` \(`id`\)(?: ON DELETE (RESTRICT|CASCADE))? ON UPDATE CASCADE,?$/u;
    const constraints = lines.filter(line => /^\s*CONSTRAINT /u.test(line));
    const projected = constraints.map(line => {
        const match = related.exec(line);
        const action = match?.[2]?.toLowerCase() ?? 'restrict';
        return match && [canonicalName, `FK_${table}_role_${action}`].includes(match[1]!)
            ? '  ROLE REFERENCE `role_id` TO `activity_roles`'
            : line.replace(/,$/u, '');
    });
    return [...lines.filter(line => !constraints.includes(line)), ...projected.sort()].join('\n');
}

/** Compare known receiving columns independently of their pending track-field positioning. */
function receivingDefinition(definition: string, movable: RegExp): string {
    const lines = normalizeFrozenTableDefinition(definition).split('\n');
    const fixed = lines.filter(line => !movable.test(line));
    const moved = lines.filter(line => movable.test(line)).map(line => line.trim().replace(/,$/u, '')).sort();
    return [...fixed, ...moved].join('\n');
}

/** Read every observed table under the held admission connection. */
async function readUpgradeDefinitions(runner: QueryRunner): Promise<Map<string, string> | undefined> {
    const triggers = await readMigrationCapacityTriggers(runner);
    if (triggers.length > 1 || triggers.some(trigger => !matchesFrozenActivityCapacityTrigger(trigger))) return;
    const [{extraObjects}] = await runner.query(`SELECT (
        EXISTS (SELECT 1 FROM information_schema.ROUTINES WHERE BINARY ROUTINE_SCHEMA = BINARY DATABASE()) OR
        EXISTS (SELECT 1 FROM information_schema.EVENTS WHERE BINARY EVENT_SCHEMA = BINARY DATABASE())
    ) AS extraObjects`);
    if (Number(extraObjects) !== 0) return;
    const tables: MigrationCatalogTable[] = await runner.query(`SELECT TABLE_NAME AS name, TABLE_TYPE AS kind
        FROM information_schema.TABLES WHERE BINARY TABLE_SCHEMA = BINARY DATABASE()`);
    if (tables.some(table => table.kind !== 'BASE TABLE')) return;
    const definitions = new Map<string, string>();
    for (const {name} of tables) {
        if (name === 'migrations') continue;
        const [definition] = await runner.query(`SHOW CREATE TABLE ${migrationIdentifier(name)}`);
        definitions.set(name, definition['Create Table']);
    }
    return definitions;
}

/**
 * Check the released state and the initial Activity/invoice transitions against
 * frozen definitions observed before UUID conversion. A partially applied UUID
 * conversion requires its original backup and manifest recovery workflow.
 */
function matchesPreUuidStage(definitions: Map<string, string>, engine: MigrationSqlEngine, completed: number): boolean {
    const {tables, roles, invoice, recommendation} = checkpoint[engine];
    const expected = new Map(Object.entries(tables));
    const observedInvoice = definitions.has('invoice_proof_files');
    if (completed >= 2 || completed === 1 && observedInvoice) expected.set('invoice_proof_files', invoice);
    if (expected.size !== definitions.size) return false;

    for (const [table, original] of expected) {
        const definition = definitions.get(table);
        if (!definition) return false;
        const digest = tableDigest(definition);
        const role = Object.entries(roles).find(([name]) => name === table)?.[1];
        if (role) {
            const [name, pending, cascade] = role;
            if (completed === 0) {
                if (tableDigest(normalizePendingRoleConstraint(definition, table, name!)) !== pending) return false;
            } else if (digest !== cascade) return false;
        } else if (table === 'activity_assignment_recommendations') {
            const valid = completed === 3 ? [recommendation.complete]
                : completed === 2 ? [original, recommendation.flag, recommendation.complete] : [original];
            if (!valid.includes(digest)) return false;
        } else if (digest !== original) return false;
    }
    return true;
}

/** Require the canonical UUID destination, allowing only the two pending permission transitions. */
function matchesReceivingStage(runner: QueryRunner, definitions: Map<string, string>, completed: number): boolean {
    const expected = frozenCurrentSchemaTables(runner);
    const permission = new Set<string>(PERMISSION_STORAGE_TABLES);
    const legacy = new Set<string>(Object.values(PREDECESSOR_PERMISSION_TABLES));
    if (completed === 4 && [...legacy].some(table => !definitions.has(table))) return false;
    if ([...definitions.keys()].some(table => !Object.hasOwn(expected, table) && !legacy.has(table))) return false;

    // Permission conversion owns the remaining row and legacy guards.
    return Object.entries(expected).every(([table, lines]) => {
        const actual = definitions.get(table);
        if (!actual) return false;
        const desired = lines.join('\n');

        // Only named receiving fields can still be in transition.
        if (permission.has(table)) return receivingDefinition(actual, receivingTrackingColumns)
            === receivingDefinition(desired, receivingTrackingColumns);
        if (table === 'session' && completed === 4 && !actual.split('\n').some(line => confirmationColumn.test(line))) {
            return normalizeFrozenTableDefinition(actual) === normalizeFrozenTableDefinition(lines.filter(line => !confirmationColumn.test(line)).join('\n'));
        }
        return normalizeFrozenTableDefinition(actual) === normalizeFrozenTableDefinition(desired);
    });
}

/** Qualify the exact initial schema or a recognized physical prefix of the six fixed upgrade steps. */
export async function matchesRc12Upgrade(runner: QueryRunner, completed: number): Promise<boolean> {
    const type = runner.dataSource.options.type;
    if (type !== 'mariadb' && type !== 'mysql') return false;
    const definitions = await readUpgradeDefinitions(runner);
    if (!definitions) return false;
    if (completed <= 3) return matchesPreUuidStage(definitions, type, completed);
    if (!matchesReceivingStage(runner, definitions, completed)) return false;

    // Check the actual surviving sources before admitting another schema change.
    const surviving = Object.values(PREDECESSOR_PERMISSION_TABLES).filter(table => definitions.has(table));
    await admitLegacySchema(runner, surviving);
    return true;
}
