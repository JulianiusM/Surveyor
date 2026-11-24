/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Introduces the private one-use Permission Link confirmation on the receiving Session.
 * An exact existing additive state can continue; incompatible definitions or dependent
 * state must survive untouched for reviewed recovery on the selected database.
 */

import type {MigrationInterface, QueryRunner} from 'typeorm';
import {getMigrationColumnStorage} from '../modules/database/utils/migrations/columns';
import {getMigrationChecks} from '../modules/database/utils/migrations/metadata';
import {addColumn, assertMigrationRollbackPreservesData, dropColumn} from '../modules/database/utils/migrations/schemaCommands';

const sessionTable = 'session';
const confirmationColumn = 'permission_link_confirmation';

/**
 * Admit an exact nullable, default-free confirmation field with no independent key or
 * constraint on it. Return false if absent, and refuse drift before altering the table.
 */
export async function hasExactConfirmationColumn(queryRunner: QueryRunner): Promise<boolean> {
    const storage = await getMigrationColumnStorage(queryRunner, sessionTable, confirmationColumn);
    if (!storage) return false;

    // Engines report a missing nullable default as SQL NULL or its unquoted spelling.
    if (storage.columnType !== 'varchar(64)' || storage.characterSet !== 'utf8mb4' || storage.collation !== 'utf8mb4_bin'
        || !storage.isNullable || storage.extra.trim() !== '' || storage.defaultValue !== null && storage.defaultValue !== 'NULL') {
        throw new Error('Incompatible Session Permission Link confirmation column');
    }

    // An exact scalar on the Session is the only selected state. Dropping a key or
    // dependent constraint would silently discard a different schema responsibility.
    const table = await queryRunner.getTable(sessionTable);
    const column = table?.findColumnByName(confirmationColumn);
    const keys = [...table?.indices ?? [], ...table?.uniques ?? [], ...table?.foreignKeys ?? []];
    const checks = await getMigrationChecks(queryRunner, [sessionTable], 'Permission Link confirmation');
    if (!column || column.isPrimary || column.isUnique || column.comment
        || keys.some(key => key.columnNames.includes(confirmationColumn))
        || checks.some(check => /\bpermission_link_confirmation\b/iu.test(check.clause))) {
        throw new Error('Incompatible Session Permission Link confirmation dependencies');
    }
    return true;
}

/** Store one private current Permission Link confirmation value on its existing receiving Session. */
export class AddPermissionLinkConfirmation1794960000000 implements MigrationInterface {

    /** Add normally unselected storage without touching existing Session identity, expiry or serialized content. */
    async up(queryRunner: QueryRunner): Promise<void> {
        if (await hasExactConfirmationColumn(queryRunner)) return;
        await addColumn(queryRunner, sessionTable, confirmationColumn,
            'varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin', 'NULL');
    }

    /** Refuse to drop consumed-confirmation state while any of its Session rows still retain it. */
    async down(queryRunner: QueryRunner): Promise<void> {
        if (!await hasExactConfirmationColumn(queryRunner)) return;
        await assertMigrationRollbackPreservesData(queryRunner, [
            {table: sessionTable, column: confirmationColumn, predicate: '`permission_link_confirmation` IS NOT NULL',
                reason: 'stored Sessions retain consumed Permission Link confirmations'},
        ]);
        await dropColumn(queryRunner, sessionTable, confirmationColumn);
    }
}
