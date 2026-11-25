/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Introduces the private one-use Permission Link confirmation on the receiving Session.
 * An exact existing additive state can continue; incompatible definitions or dependent
 * state must survive untouched for reviewed recovery on the selected database.
 */

import type {MigrationInterface, QueryRunner} from 'typeorm';
import {confirmationColumn, hasExactConfirmationColumn, sessionTable} from '../modules/database/utils/migrations/permissionSchema';
import {addColumn, assertMigrationRollbackPreservesData, dropColumn} from '../modules/database/utils/migrations/schemaCommands';

/** Store one private current Permission Link confirmation value on its existing receiving Session. */
export class AddPermissionLinkConfirmation1794960000000 implements MigrationInterface {

    /** Add normally unselected storage without touching existing Session identity, expiry or serialized content. */
    async up(queryRunner: QueryRunner): Promise<void> {
        if (await hasExactConfirmationColumn(queryRunner)) return;
        await addColumn(queryRunner, sessionTable, confirmationColumn,
            'varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin', 'NULL AFTER `json`');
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
