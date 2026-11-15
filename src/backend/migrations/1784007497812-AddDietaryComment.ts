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
 * Introduces Event dietary-comment admission and its saved COMMENT dietary-choice vocabulary.
 * The upgrade adds a disabled-by-default Event setting before expanding registration dietary storage.
 * Reversal first proves all stored choices fit the earlier enum and every retained setting is disabled,
 * then preserves the historical statement order. TypeORM owns execution through the migration runner;
 * this file changes schema vocabulary rather than validating registrations or translating dietary labels.
 */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {addColumnIfNotExists, assertMigrationRollbackPreservesData, dropColumnIfExists} from '../modules/database/utils/migrations/schemaCommands';

/**
 * Owns the historical Event dietary-comment schema transition under its stable migration identity.
 * The supplied runner performs explicit enum DDL alongside shared conditional column helpers. Existing
 * choices remain represented on upgrade; downgrade refuses newer choice/setting evidence before mutation.
 * Business admission and the actual dietary-comment text remain outside this migration's responsibility.
 */
export class AddDietaryComment1784007497812 implements MigrationInterface {
    name = 'AddDietaryComment1784007497812'

    /**
     * Add disabled allow_diet_comment storage and append COMMENT to the dietary-choice enum.
     * Use the supplied connected runner, adding the Event setting first so the persisted option has its
     * corresponding policy input. Existing choice values are retained and the setting defaults to zero;
     * DDL/helper errors propagate without any registration backfill or comment-text transformation.
     */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Add the policy input before allowing the corresponding stored dietary-choice kind.
        await addColumnIfNotExists(queryRunner, "events", "allow_diet_comment", "tinyint(1)", "NOT NULL DEFAULT '0'");
        await queryRunner.query(`ALTER TABLE \`event_registration_dietary\`
            CHANGE \`choice\` \`choice\` enum ('MEAT', 'FISH', 'VEGETARIAN', 'VEGAN', 'HALAL', 'KOSHER', 'ALLERGIES', 'COMMENT') NOT NULL`);
    }

    /**
     * Restore the earlier dietary enum and remove its setting only after complete no-loss preflight.
     * The supplied runner checks unsupported/null choice values and nonzero/null comment-admission settings
     * before any deletion or DDL. The historical COMMENT deletion is then known to affect no rows, followed
     * by enum narrowing and conditional column removal; saved newer evidence rejects instead of being converted.
     */
    public async down(queryRunner: QueryRunner): Promise<void> {

        // Refuse before any deletion or DDL; the older schema cannot represent comments or enabled admission.
        await assertMigrationRollbackPreservesData(queryRunner, [
            {table: 'event_registration_dietary', column: 'choice',
                predicate: "`choice` IS NULL OR BINARY `choice` NOT IN ('MEAT', 'FISH', 'VEGETARIAN', 'VEGAN', 'HALAL', 'KOSHER', 'ALLERGIES')",
                reason: 'saved dietary choices require the expanded enum'},
            {table: 'events', column: 'allow_diet_comment', predicate: '`allow_diet_comment` IS NULL OR `allow_diet_comment` <> 0',
                reason: 'enabled dietary comments require their policy setting'},
        ]);

        // Preserve the historical transition order after proving that its COMMENT deletion affects no rows.
        await queryRunner.query(`DELETE
                                 FROM \`event_registration_dietary\`
                                 WHERE \`choice\` = 'COMMENT'`);
        await queryRunner.query(`ALTER TABLE \`event_registration_dietary\`
            CHANGE \`choice\` \`choice\` enum ('MEAT', 'FISH', 'VEGETARIAN', 'VEGAN', 'HALAL', 'KOSHER', 'ALLERGIES') NOT NULL`);
        await dropColumnIfExists(queryRunner, "events", "allow_diet_comment");
    }

}
