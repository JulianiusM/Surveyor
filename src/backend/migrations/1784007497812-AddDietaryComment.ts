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

/** Add the Event dietary-comment setting and COMMENT dietary-choice value.
 * Rollback refuses saved comment choices or enabled comment admission before restoring the earlier schema. */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {addColumnIfNotExists, assertMigrationRollbackPreservesData, dropColumnIfExists} from '../modules/database/utils/migration-helper';

export class AddDietaryComment1784007497812 implements MigrationInterface {
    name = 'AddDietaryComment1784007497812'

    /** Add default-disabled comment admission and expand the saved dietary-choice enum. */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Add the policy input before allowing the corresponding stored dietary-choice kind.
        await addColumnIfNotExists(queryRunner, "events", "allow_diet_comment", "tinyint(1)", "NOT NULL DEFAULT '0'");
        await queryRunner.query(`ALTER TABLE \`event_registration_dietary\`
            CHANGE \`choice\` \`choice\` enum ('MEAT', 'FISH', 'VEGETARIAN', 'VEGAN', 'HALAL', 'KOSHER', 'ALLERGIES', 'COMMENT') NOT NULL`);
    }

    /** Restore the old enum and disabled default only when no newer dietary evidence is retained. */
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
