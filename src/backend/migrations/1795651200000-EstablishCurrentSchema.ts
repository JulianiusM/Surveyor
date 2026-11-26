/**
 * Establishes the common migration-only schema for clean databases and completed permission upgrades.
 * Application tables are frozen in dependency order. An interrupted empty installation may resume from a
 * verified prefix. An equivalent current schema retains every row and acquires the required trigger if absent.
 */

import type {MigrationInterface, QueryRunner} from 'typeorm';
import type {CurrentSchemaProgress, CurrentSchemaState} from '../../types/server/MigrationTypes';
import {migrationIdentifier} from '../modules/database/utils/migrations/columns';
import {
    currentActivityCapacityDdl, frozenCurrentSchemaTables, frozenCurrentTableDdl, matchesFrozenActivityCapacityTrigger,
    normalizeFrozenTableDefinition, readMigrationCapacityTriggers,
} from '../modules/database/utils/migrations/currentSchema';

/** Inspect the checkpoint without writing a ledger row or changing the selected schema. */
export async function inspectCurrentSchema(runner: QueryRunner): Promise<CurrentSchemaState> {
    return (await inspectCurrentSchemaProgress(runner)).state;
}

/**
 * Verify exact physical table definitions, expected trigger behavior and an optional empty dependency prefix.
 * TypeORM ledger qualification belongs to the migration entry point. All other schema objects participate here.
 */
async function inspectCurrentSchemaProgress(runner: QueryRunner): Promise<CurrentSchemaProgress> {
    const expected = Object.entries(frozenCurrentSchemaTables(runner));
    const observed = await runner.query(`SELECT TABLE_NAME AS name, TABLE_TYPE AS tableType
        FROM information_schema.TABLES WHERE BINARY TABLE_SCHEMA = BINARY DATABASE()`);
    const unqualified = {state: 'other', tableCount: 0} as const;
    const tables = new Set<string>();
    for (const {name, tableType} of observed) {
        if (tableType !== 'BASE TABLE') return unqualified;
        if (name !== 'migrations') tables.add(name);
    }

    // Only the exact first tables in dependency order can represent a partially applied fresh install.
    const present = expected.slice(0, tables.size);
    if (present.length !== tables.size || !present.every(([name]) => tables.has(name))) return unqualified;
    const [{extraObjects}] = await runner.query(`SELECT (
        EXISTS (SELECT 1 FROM information_schema.ROUTINES WHERE BINARY ROUTINE_SCHEMA = BINARY DATABASE()) OR
        EXISTS (SELECT 1 FROM information_schema.EVENTS WHERE BINARY EVENT_SCHEMA = BINARY DATABASE())
    ) AS extraObjects`);
    if (Number(extraObjects) !== 0) return unqualified;

    // Observe every complete table before deciding if this is an empty restart or a current database adoption.
    const complete = present.length === expected.length;
    for (const [name, lines] of present) {
        const identifier = migrationIdentifier(name);
        const [row] = await runner.query(`SHOW CREATE TABLE ${identifier}`);
        const actual: string = row['Create Table'];
        if (normalizeFrozenTableDefinition(actual) !== normalizeFrozenTableDefinition(lines.join('\n'))) return unqualified;
        if (!complete) {
            if (/\) ENGINE=InnoDB AUTO_INCREMENT=\d+\b/u.test(actual)) return unqualified;
            const rows = await runner.query(`SELECT 1 FROM ${identifier} LIMIT 1`);
            if (rows.length) return unqualified;
        }
    }

    // A trigger is only valid at the final checkpoint and only with the exact mandatory behavior.
    const triggers = await readMigrationCapacityTriggers(runner);
    if (triggers.length > 0) {
        if (!complete || triggers.length !== 1 || !matchesFrozenActivityCapacityTrigger(triggers[0]!)) return unqualified;
        return {state: 'current', tableCount: tables.size};
    }
    if (complete) return {state: 'current-without-trigger', tableCount: tables.size};
    return {state: tables.size ? 'prefix' : 'empty', tableCount: tables.size};
}

/** Own the initial tables and Activity capacity trigger without reconstructing historical application tables. */
export class EstablishCurrentSchema1795651200000 implements MigrationInterface {
    name = 'EstablishCurrentSchema1795651200000';
    transaction = false;

    /** Continue only from an inspected checkpoint and verify every authored definition before tracking completion. */
    public async up(runner: QueryRunner): Promise<void> {
        const {state, tableCount} = await inspectCurrentSchemaProgress(runner);
        if (state === 'other') throw new Error('Current schema establishment requires an empty, matching partial or exact current database');
        if (state === 'current') return;

        // Complete any verified unpopulated table prefix, then install the single missing capacity trigger.
        for (const lines of Object.values(frozenCurrentSchemaTables(runner)).slice(tableCount)) {
            await runner.query(frozenCurrentTableDdl(lines));
        }
        await runner.query(currentActivityCapacityDdl);

        // TypeORM may record this identity only after the actual schema and trigger match the frozen destination.
        if (await inspectCurrentSchema(runner) !== 'current') throw new Error('Established schema differs from the frozen current database');
    }

    /** Refuse reversal because the same identity can admit existing populated tables or create application tables. */
    public async down(_runner: QueryRunner): Promise<void> {
        throw new Error('Cannot revert the established current database without loss; use the reviewed full rollback');
    }
}
