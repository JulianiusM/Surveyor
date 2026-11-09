/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 */

/** Add manual/hidden recommendation review flags while retaining existing reviewed rows as hidden history.
 * This frozen migration owns SQL transition order; Activity review operations interpret the resulting fields. */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {
    addColumnIfNotExists, assertMigrationRollbackPreservesData, dropColumnIfExists, tableExists,
} from '../modules/database/utils/migration-helper';

const TABLE = "activity_assignment_recommendations";

export class AddActivityRecommendationReviewState1788134600000 implements MigrationInterface {
    name = "AddActivityRecommendationReviewState1788134600000";

    /** Add the two flags on an existing recommendation table and mark completed decisions hidden. */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Keep absent-table bootstrap behavior, then add flags before interpreting old review states.
        if (!await tableExists(queryRunner, TABLE)) return;

        await addColumnIfNotExists(queryRunner, TABLE, "is_manual", "tinyint", "NOT NULL DEFAULT 0");
        await addColumnIfNotExists(queryRunner, TABLE, "is_hidden", "tinyint", "NOT NULL DEFAULT 0");
        await queryRunner.query(
            `UPDATE \`${TABLE}\` SET \`is_hidden\` = 1 WHERE \`status\` IN ('APPLIED', 'REJECTED')`,
        );
    }

    /** Remove only the review flags when reversing this historical schema step. */
    public async down(queryRunner: QueryRunner): Promise<void> {

        // Keep the existing absent-table guard and remove columns in reverse transition order.
        if (!await tableExists(queryRunner, TABLE)) return;

        // The upgrade can recreate automatic flags from retained status, but cannot recreate manual or custom visibility choices.
        await assertMigrationRollbackPreservesData(queryRunner, [
            {table: TABLE, column: 'is_manual', predicate: '`is_manual` IS NULL OR `is_manual` <> 0',
                reason: 'manual recommendation provenance requires its saved flag'},
            {table: TABLE, column: 'is_hidden', dependencies: ['status'],
                predicate: "`is_hidden` IS NULL OR `is_hidden` <> CASE WHEN `status` IN ('APPLIED', 'REJECTED') THEN 1 ELSE 0 END",
                reason: 'custom recommendation visibility cannot be reconstructed from status'},
        ]);

        await dropColumnIfExists(queryRunner, TABLE, "is_hidden");
        await dropColumnIfExists(queryRunner, TABLE, "is_manual");
    }
}
