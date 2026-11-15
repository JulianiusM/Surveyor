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
 * Defines the historical Activity role-capacity trigger installed before later assignment-column renaming.
 * The database rejects an inserted assignment-role link when the slot's nonnull maximum is already reached;
 * existing rows and unlimited roles remain unchanged. TypeORM invokes this migration through the generated
 * registry and settings-aware wrapper. This frozen definition uses the original slot_id column; the later
 * trigger-update migration owns the item_id transition rather than importing current entity metadata.
 */

import {MigrationInterface, QueryRunner} from 'typeorm';

/**
 * Installs and removes the original named Activity assignment-role insert trigger.
 * This migration identity preserves the historical predecessor schema and capacity diagnostic; it does not
 * backfill assignments or validate role updates. The supplied TypeORM runner executes explicit trigger DDL,
 * whose transaction and partial-failure behavior remains the database's migration responsibility.
 */
export class AddCheckSlotRoleTrigger1752829591073 implements MigrationInterface {

    /**
     * Replace the historical named trigger using the supplied connected migration runner.
     * Drop any existing definition first, then install the BEFORE INSERT check over the original slot/role tables.
     * A nonnull role maximum is compared with already saved assignment-role links and raises SQLSTATE 45000
     * when full; null maxima impose no trigger limit. DDL failures propagate and no assignment rows are rewritten.
     */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Replace the single historical definition, allowing retry when the named trigger already exists.
        await queryRunner.query(`DROP TRIGGER IF EXISTS trg_check_slot_role_limit`);

        // SQL resolves the inserted assignment's slot, counts its existing links for this role and rejects a full limit.
        // Keep the frozen original column spelling; a later migration owns the renamed assignment relation.
        await queryRunner.query(`
      CREATE TRIGGER trg_check_slot_role_limit
      BEFORE INSERT ON activity_assignment_roles
      FOR EACH ROW
      BEGIN
        DECLARE v_max SMALLINT;
        DECLARE v_cnt INT;

        SELECT max_qty INTO v_max
        FROM activity_slot_role
        WHERE slot_id = (SELECT slot_id
                         FROM activity_assignments
                         WHERE id = NEW.assignment_id)
          AND role_id = NEW.role_id;

        IF v_max IS NOT NULL THEN
            SELECT COUNT(*) INTO v_cnt
            FROM activity_assignment_roles ar
            JOIN activity_assignments aa ON aa.id = ar.assignment_id
            WHERE aa.slot_id = (SELECT slot_id
                                FROM activity_assignments
                                WHERE id = NEW.assignment_id)
              AND ar.role_id = NEW.role_id;

            IF v_cnt >= v_max THEN
                SIGNAL SQLSTATE '45000'
                    SET MESSAGE_TEXT = 'Role capacity reached for this slot';
            END IF;
        END IF;
      END;
    `);
    }

    /**
     * Remove only this historical named trigger through the supplied migration runner.
     * DROP TRIGGER IF EXISTS tolerates an already absent definition, leaving all assignment and role data intact.
     * Subsequent inserts no longer receive this trigger's capacity check until a matching definition is restored;
     * the method neither rebuilds a later renamed-column trigger nor suppresses database errors.
     */
    public async down(queryRunner: QueryRunner): Promise<void> {

        // Remove only the named trigger; assignment and role rows remain untouched.
        await queryRunner.query(`DROP TRIGGER IF EXISTS trg_check_slot_role_limit`);
    }

}
