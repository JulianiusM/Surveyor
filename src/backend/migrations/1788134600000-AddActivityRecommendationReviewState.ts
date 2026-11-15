/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 */

/**
 * Adds manual-provenance and visibility flags to Activity recommendation review history.
 * The upgrade defaults both flags to false and hides existing APPLIED/REJECTED rows according to retained
 * status. Reversal admits only automatic provenance and visibility exactly reproducible from that status,
 * preserving manual/custom choices. This frozen schema transition does not apply a recommendation or
 * decide current organizer visibility; those use cases remain with Activity review operations.
 */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {addColumnIfNotExists, assertMigrationRollbackPreservesData, dropColumnIfExists} from '../modules/database/utils/migrations/schemaCommands';
import {tableExists} from '../modules/database/utils/migrations/metadata';

const TABLE = "activity_assignment_recommendations";

/**
 * Owns the historical recommendation is_manual/is_hidden fields and status-derived visibility backfill.
 * TypeORM supplies the runner and optional-table helpers retain bootstrap behavior. The down guard
 * distinguishes reconstructible derived flags from saved manual/custom intent before dropping either
 * column, without deleting recommendation history or rewriting its status.
 */
export class AddActivityRecommendationReviewState1788134600000 implements MigrationInterface {
    name = "AddActivityRecommendationReviewState1788134600000";

    /**
     * Add review flags and mark retained APPLIED/REJECTED recommendations hidden using the supplied runner.
     * Return for an absent table, conditionally add nonnull zero defaults, then execute the historical
     * status-derived visibility update. Other statuses retain their existing flag values; no assignment or
     * review status is changed, and SQL/helper failures propagate with actual partial-DDL behavior.
     */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Keep absent-table bootstrap behavior, then add flags before interpreting old review states.
        if (!await tableExists(queryRunner, TABLE)) return;

        await addColumnIfNotExists(queryRunner, TABLE, "is_manual", "tinyint", "NOT NULL DEFAULT 0");
        await addColumnIfNotExists(queryRunner, TABLE, "is_hidden", "tinyint", "NOT NULL DEFAULT 0");
        await queryRunner.query(
            `UPDATE \`${TABLE}\` SET \`is_hidden\` = 1 WHERE \`status\` IN ('APPLIED', 'REJECTED')`,
        );
    }

    /**
     * Retire both review flags only after the supplied runner proves their values can be reconstructed.
     * Require is_manual to remain zero and is_hidden to equal the APPLIED/REJECTED status expression, rejecting
     * nulls and custom choices before either drop. Then remove hidden before manual while retaining statuses
     * and recommendation rows; optional-table absence returns without work and other failures remain visible.
     */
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
