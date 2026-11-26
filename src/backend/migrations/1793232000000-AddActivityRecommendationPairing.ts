/**
 * Adds explicit reviewed pairing intent for Activity reassignment recommendations without guessing legacy swaps.
 * Existing rows begin pairing-unknown with no swap group; later organizer review distinguishes independent
 * moves from deliberately paired swap legs. The migration preserves all assignments and operations.
 * Reversal inspects each present pairing field independently, including a partial schema, and refuses
 * known/grouped intent before dropping either column rather than clearing reviewed provenance.
 */

import type {MigrationInterface, QueryRunner} from 'typeorm';
import {addColumnIfNotExists, dropColumnIfExists} from '../modules/database/utils/migrations/schemaCommands';
import {tableExists} from '../modules/database/utils/migrations/metadata';

/**
 * Owns the historical pairing_known/swap_group additions under a stable TypeORM migration identity.
 * The supplied runner preserves optional-table and conditional-column behavior while fixing group text
 * to its declared binary collation. Down requires no retained reviewed intent, keeping actual pairing
 * decisions with Activity operations and full-backup recovery rather than this schema removal path.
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

    /**
     * Remove pairing metadata only after every present field shows no retained reviewed intent.
     * The supplied runner checks each column's existence, then rejects nonzero pairing_known or nonnull
     * swap_group before dropping either field. Partial upgrades retain the same independent checks; no
     * recommendation or provenance value is cleared to force reversal, and native database failures remain visible.
     */
    public async down(queryRunner: QueryRunner): Promise<void> {
        if (!await tableExists(queryRunner, 'activity_assignment_recommendations')) return;

        // A code rollback must not discard reviewed intent. Check either column
        // independently because a failed/partial upgrade may have only one of them.
        const knownColumns: string[] = [];
        if (await queryRunner.hasColumn('activity_assignment_recommendations', 'pairing_known')) knownColumns.push('`pairing_known` <> 0');
        if (await queryRunner.hasColumn('activity_assignment_recommendations', 'swap_group')) knownColumns.push('`swap_group` IS NOT NULL');

        if (knownColumns.length) {
            const known = await queryRunner.query(`SELECT 1 FROM \`activity_assignment_recommendations\` WHERE ${knownColumns.join(' OR ')} LIMIT 1`);
            if (known.length) throw new Error('Reviewed Activity pairing exists; restore the paired database backup instead of dropping provenance');
        }

        // Unknown legacy rows have no reviewed metadata to lose. Both preflight
        // checks finish before the first column can be removed.
        await dropColumnIfExists(queryRunner, 'activity_assignment_recommendations', 'swap_group');
        await dropColumnIfExists(queryRunner, 'activity_assignment_recommendations', 'pairing_known');
    }
}
