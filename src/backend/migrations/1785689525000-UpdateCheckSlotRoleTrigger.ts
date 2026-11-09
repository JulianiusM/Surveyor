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

/** Replace the Activity role-capacity insert trigger for the historical slot-to-item column rename.
 * Up and down deliberately reference their respective schema generation; SQL text and trigger identity remain frozen. */

import {MigrationInterface, QueryRunner} from 'typeorm';

export class UpdateCheckSlotRoleTrigger1785689525000 implements MigrationInterface {

    /** Replace the trigger with item-column lookups while preserving its capacity rejection. */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Install the renamed-column trigger only after removing the previous definition.

        // Drop trigger if exists to make migration idempotent
        await queryRunner.query(`DROP TRIGGER IF EXISTS trg_check_slot_role_limit`);

        await queryRunner.query(`
      CREATE TRIGGER trg_check_slot_role_limit
      BEFORE INSERT ON activity_assignment_roles
      FOR EACH ROW
      BEGIN
        DECLARE v_max SMALLINT;
        DECLARE v_cnt INT;

        SELECT max_qty INTO v_max
        FROM activity_slot_role
        WHERE item_id = (SELECT item_id
                         FROM activity_assignments
                         WHERE id = NEW.assignment_id)
          AND role_id = NEW.role_id;

        IF v_max IS NOT NULL THEN
            SELECT COUNT(*) INTO v_cnt
            FROM activity_assignment_roles ar
            JOIN activity_assignments aa ON aa.id = ar.assignment_id
            WHERE aa.item_id = (SELECT item_id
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

    /** Restore the preceding slot-column trigger for the older Activity schema. */
    public async down(queryRunner: QueryRunner): Promise<void> {

        // Restore the preceding physical-column contract without interpreting current live entity metadata.

        // Drop trigger if exists to make migration idempotent
        await queryRunner.query(`DROP TRIGGER IF EXISTS trg_check_slot_role_limit`);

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

}