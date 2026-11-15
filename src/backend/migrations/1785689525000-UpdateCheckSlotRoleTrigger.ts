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
 * Updates the historical Activity assignment-role insert trigger from slot_id to item_id relationships.
 * Both directions keep the same named capacity check and SQLSTATE diagnostic, using the physical column
 * spelling appropriate to that schema generation. The migration changes trigger definitions only and
 * performs no assignment backfill or current entity inspection. TypeORM invokes it through its registry;
 * callers must run the definition against its matching predecessor/successor schema.
 */

import {MigrationInterface, QueryRunner} from 'typeorm';

/**
 * Owns the historical renamed-column variant of the Activity role-capacity insert trigger.
 * The supplied runner removes the previous named definition and installs its replacement in either
 * direction. Saved role links and maxima remain untouched; later runtime metadata cannot silently change
 * this migration's lookup/count query or the older definition restored by reversal.
 */
export class UpdateCheckSlotRoleTrigger1785689525000 implements MigrationInterface {

    /**
     * Replace the named trigger with the item_id-based capacity definition using the supplied runner.
     * Remove the predecessor first, then install a BEFORE INSERT check that resolves the assignment item,
     * counts existing links for that role and signals when a nonnull maximum is full. Null maxima remain
     * unlimited; statements do not rewrite saved links and DDL failure is visible to the migration caller.
     */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Replace the one named predecessor without retaining two competing capacity definitions.
        await queryRunner.query(`DROP TRIGGER IF EXISTS trg_check_slot_role_limit`);

        // The lookup and count now follow item_id; the insert rejection and null-as-unlimited meaning stay historical.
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

    /**
     * Restore the preceding slot_id-based trigger through the supplied connected migration runner.
     * Drop the current named definition before creating the original slot lookup/count check with its same
     * capacity diagnostic. The surrounding schema must support those historical columns; this method changes
     * no columns or assignment rows, and it does not reconstruct a definition from current entity metadata.
     */
    public async down(queryRunner: QueryRunner): Promise<void> {

        // Remove the renamed-column definition before restoring the preceding physical-column contract.
        await queryRunner.query(`DROP TRIGGER IF EXISTS trg_check_slot_role_limit`);

        // Read slot_id in both the limit lookup and existing-link count, matching this reversal's predecessor schema.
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
