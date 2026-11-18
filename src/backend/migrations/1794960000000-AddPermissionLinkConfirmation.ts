/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

import type {MigrationInterface, QueryRunner} from 'typeorm';
import {addColumnIfNotExists, assertMigrationRollbackPreservesData, dropColumnIfExists} from '../modules/database/utils/migrations/schemaCommands';

/** Store one private current Permission Link confirmation value on its existing receiving Session. */
export class AddPermissionLinkConfirmation1794960000000 implements MigrationInterface {

    /** Add normally unselected storage without touching existing Session identity, expiry or serialized content. */
    async up(queryRunner: QueryRunner): Promise<void> {
        await addColumnIfNotExists(queryRunner, 'session', 'permission_link_confirmation',
            'varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin', 'NULL');
    }

    /** Refuse to drop consumed-confirmation state while any of its Session rows still retain it. */
    async down(queryRunner: QueryRunner): Promise<void> {
        await assertMigrationRollbackPreservesData(queryRunner, [
            {table: 'session', column: 'permission_link_confirmation', predicate: '`permission_link_confirmation` IS NOT NULL',
                reason: 'stored Sessions retain consumed Permission Link confirmations'},
        ]);
        await dropColumnIfExists(queryRunner, 'session', 'permission_link_confirmation');
    }
}
