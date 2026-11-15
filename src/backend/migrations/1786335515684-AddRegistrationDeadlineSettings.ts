/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Adds Event policy settings for registration-date edits, cancellation and dietary edits after deadline.
 * Each setting begins disabled; the same historical step normalizes Activity's existing overfill flag.
 * Reversal deliberately retains that Activity normalization and drops the three Event settings, including
 * their saved values, under this migration's existing destructive exception. This schema owner does not
 * change registrations, choose deadline eligibility or reconstruct a previous organizer preference.
 */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {addColumnIfNotExists, dropColumnIfExists} from '../modules/database/utils/migrations/schemaCommands';

/**
 * Owns the historical Event post-deadline setting additions and accompanying Activity flag definition.
 * Its stable TypeORM identity preserves both directions' recorded statement order. The connected runner
 * performs conditional Event additions/removals and explicit Activity DDL; the down path intentionally
 * removes setting data rather than promising a no-loss reversal or replaying registration operations.
 */
export class AddRegistrationDeadlineSettings1786335515684 implements MigrationInterface {
    name = 'AddRegistrationDeadlineSettings1786335515684'

    /**
     * Add the three default-disabled Event allowance columns, then normalize Activity overfill storage.
     * Use the supplied runner and conditional column helper so existing Event columns are retained; execute
     * the historical tinyint NOT NULL DEFAULT 0 Activity definition afterward. No participant record changes
     * or deadline decisions occur here, and native schema errors propagate without an automatic repair loop.
     */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Keep registration date, cancellation and dietary policy inputs independently default-disabled.
        await addColumnIfNotExists(queryRunner, 'events', 'allow_reg_date_update', 'tinyint', 'NOT NULL DEFAULT \'0\'');
        await addColumnIfNotExists(queryRunner, 'events', 'allow_reg_cancel', 'tinyint', 'NOT NULL DEFAULT \'0\'');
        await addColumnIfNotExists(queryRunner, 'events', 'allow_reg_diet_update', 'tinyint', 'NOT NULL DEFAULT \'0\'');

        // Activity overfill normalization is a separate retained part of the historical statement sequence.
        await queryRunner.query(`ALTER TABLE \`activity_plans\`
            CHANGE \`allow_overfill_after_full\` \`allow_overfill_after_full\` tinyint NOT NULL DEFAULT 0`);
    }

    /**
     * Retain Activity's normalized overfill definition and remove the three Event settings in reverse order.
     * The supplied runner executes the same Activity ALTER first, then conditionally drops dietary, cancellation
     * and date-update flags. This historical reversal intentionally discards their saved values without a
     * no-loss preflight; it neither restores old choices nor undoes any participant action taken under them.
     */
    public async down(queryRunner: QueryRunner): Promise<void> {

        // Preserve the historical Activity statement before removing the Event policy inputs and their saved values.
        await queryRunner.query(`ALTER TABLE \`activity_plans\`
            CHANGE \`allow_overfill_after_full\` \`allow_overfill_after_full\` tinyint NOT NULL DEFAULT 0`);

        // This recorded exception removes the Event policy values; it does not attempt to reverse participant actions.
        await dropColumnIfExists(queryRunner, 'events', 'allow_reg_diet_update');
        await dropColumnIfExists(queryRunner, 'events', 'allow_reg_cancel');
        await dropColumnIfExists(queryRunner, 'events', 'allow_reg_date_update');
    }

}
