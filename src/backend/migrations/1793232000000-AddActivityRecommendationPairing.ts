/**
 * Adds explicit reviewed pairing intent for Activity reassignment recommendations without guessing legacy swaps.
 * Existing rows begin pairing-unknown with no swap group; later organizer review distinguishes independent
 * moves from deliberately paired swap legs. The migration preserves all assignments and operations.
 * Reversal removes the two pairing fields. The predecessor retains the recommendations and operations.
 */

import type {MigrationInterface, QueryRunner} from 'typeorm';
import {addColumnIfNotExists, dropColumnIfExists} from '../modules/database/utils/migrations/schemaCommands';
import {tableExists} from '../modules/database/utils/migrations/metadata';

/**
 * Owns the historical pairing_known/swap_group additions under a stable TypeORM migration identity.
 * The supplied runner preserves optional-table and conditional-column behavior while fixing group text
 * to its declared binary collation.
 */
export class AddActivityRecommendationPairing1793232000000 implements MigrationInterface {
    name = 'AddActivityRecommendationPairing1793232000000';

    /**
     * Add unknown-by-default pairing and a nullable binary-collated swap group in synchronized column order.
     * The supplied runner returns when the table is absent and conditionally adds each field without editing
     * legacy rows into known independent moves or swaps. No assignment is moved or reciprocal IDs interpreted;
     * column inspection/addition errors propagate with the actual partial schema left by the database.
     */
    public async up(queryRunner: QueryRunner): Promise<void> {
        if (!await tableExists(queryRunner, 'activity_assignment_recommendations')) return;

        // Match the entity's column order. Default false keeps existing recommendations unresolved.
        await addColumnIfNotExists(queryRunner, 'activity_assignment_recommendations', 'pairing_known', 'tinyint',
            'NOT NULL DEFAULT 0 AFTER `is_manual`');

        // Keep the nullable group next to the pairing flag, including when a prior attempt added only the flag.
        await addColumnIfNotExists(queryRunner, 'activity_assignment_recommendations', 'swap_group',
            'varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin', 'NULL AFTER `pairing_known`');
    }

    /** Drop the pairing fields independently while preserving the predecessor's recommendation rows. */
    public async down(queryRunner: QueryRunner): Promise<void> {
        if (!await tableExists(queryRunner, 'activity_assignment_recommendations')) return;

        await dropColumnIfExists(queryRunner, 'activity_assignment_recommendations', 'swap_group');
        await dropColumnIfExists(queryRunner, 'activity_assignment_recommendations', 'pairing_known');
    }
}
