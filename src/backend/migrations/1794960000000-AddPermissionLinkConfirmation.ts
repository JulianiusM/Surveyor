/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Introduces the private one-use Permission Link confirmation on the receiving Session.
 * The exact additive definition and its structural dependencies are checked before applying or reverting it.
 */

import type {MigrationInterface, QueryRunner} from 'typeorm';
import {confirmationColumn, hasExactConfirmationColumn, sessionTable} from '../modules/database/utils/migrations/permissionSchema';
import {addColumn, dropColumn} from '../modules/database/utils/migrations/schemaCommands';

/** Store one private current Permission Link confirmation value on its existing receiving Session. */
export class AddPermissionLinkConfirmation1794960000000 implements MigrationInterface {

    /** Add normally unselected storage without touching existing Session identity, expiry or serialized content. */
    async up(queryRunner: QueryRunner): Promise<void> {
        if (await hasExactConfirmationColumn(queryRunner)) return;
        await addColumn(queryRunner, sessionTable, confirmationColumn,
            'varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin', 'NULL AFTER `json`');
    }

    /** Drop confirmation state while preserving Session identity, expiry and serialized content. */
    async down(queryRunner: QueryRunner): Promise<void> {
        if (!await hasExactConfirmationColumn(queryRunner)) return;
        await dropColumn(queryRunner, sessionTable, confirmationColumn);
    }
}
