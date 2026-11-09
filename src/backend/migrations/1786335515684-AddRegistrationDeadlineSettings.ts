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

/** Add Event post-deadline registration settings and retain the historical Activity overfill column normalization.
 * Invoked rollback intentionally drops the three Event settings; it does not reverse participant activity or restore old values. */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {addColumnIfNotExists, dropColumnIfExists} from '../modules/database/utils/migration-helper';

export class AddRegistrationDeadlineSettings1786335515684 implements MigrationInterface {
    name = 'AddRegistrationDeadlineSettings1786335515684'

    /** Add default-disabled Event update allowances, then normalize the existing Activity overfill column. */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Keep registration date, cancellation and dietary policy inputs independently default-disabled.
        await addColumnIfNotExists(queryRunner, 'events', 'allow_reg_date_update', 'tinyint', 'NOT NULL DEFAULT \'0\'');
        await addColumnIfNotExists(queryRunner, 'events', 'allow_reg_cancel', 'tinyint', 'NOT NULL DEFAULT \'0\'');
        await addColumnIfNotExists(queryRunner, 'events', 'allow_reg_diet_update', 'tinyint', 'NOT NULL DEFAULT \'0\'');
        await queryRunner.query(`ALTER TABLE \`activity_plans\`
            CHANGE \`allow_overfill_after_full\` \`allow_overfill_after_full\` tinyint NOT NULL DEFAULT 0`);
    }

    /** Retain Activity normalization and remove the three added Event policy columns in reverse order. */
    public async down(queryRunner: QueryRunner): Promise<void> {

        // Preserve the historical Activity statement before removing the Event policy inputs and their saved values.
        await queryRunner.query(`ALTER TABLE \`activity_plans\`
            CHANGE \`allow_overfill_after_full\` \`allow_overfill_after_full\` tinyint NOT NULL DEFAULT 0`);
        await dropColumnIfExists(queryRunner, 'events', 'allow_reg_diet_update');
        await dropColumnIfExists(queryRunner, 'events', 'allow_reg_cancel');
        await dropColumnIfExists(queryRunner, 'events', 'allow_reg_date_update');
    }

}
