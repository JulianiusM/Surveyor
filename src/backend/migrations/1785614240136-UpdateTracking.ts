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
 * Aligns historical audit timestamps across identity, Activity, list, Event/finance, permission and Survey tables.
 * The upgrade adds missing created/updated fields and applies the recorded microsecond/default definitions.
 * The reverse path first proves every timestamp still fits its predecessor precision/nullability and that
 * newly added columns retain no saved evidence. Frozen column inventories own this migration's schema
 * generation; current entity tracking bases are deliberately not imported as a moving schema definition.
 */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {addColumnIfNotExists, assertMigrationRollbackPreservesData, dropColumnIfExists} from '../modules/database/utils/migrations/schemaCommands';
import {hasPredecessorPermissionTables} from '../modules/database/utils/migrations/permissionSchema';
import type {TrackingColumnDefinition, TrackingColumnReference} from '../../types/server/MigrationTypes';

/**
 * Owns the historical transition to timestamp(6) audit storage under one stable migration identity.
 * TypeORM supplies the connected runner; explicit ordered DDL changes established fields after conditional
 * additions. Reversal preserves the separate predecessor defaults and refuses nonrepresentable evidence
 * before any restore/drop, without changing application audit policy or manufacturing replacement times.
 */
export class UpdateTracking1785614240136 implements MigrationInterface {
    name = 'UpdateTracking1785614240136'

    /**
     * Add the listed missing tracking columns, then apply historical timestamp(6) precision/default changes.
     * The supplied runner first delegates conditional additions and then executes each frozen ALTER in order,
     * including the declared automatic-update behavior. No generic live-entity discovery chooses columns and
     * no explicit row backfill is issued; native schema/conversion failures propagate through the runner.
     */
    public async up(queryRunner: QueryRunner): Promise<void> {
        const hasPredecessorPermissions = await hasPredecessorPermissionTables(queryRunner);

        // Install previously absent columns first, then apply the explicit historic
        // precision/default changes in their recorded DDL order.
        const columnsToAdd: Array<TrackingColumnDefinition> = [
            {
                table: 'event_registration_dietary',
                column: 'created_at',
                params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP(6)'
            },
            {
                table: 'event_registration_dietary',
                column: 'updated_at',
                params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)'
            },
            {
                table: 'event_registrations',
                column: 'updated_at',
                params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)'
            },
            {table: 'activity_slot_role', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP(6)'},
            {
                table: 'activity_slot_role',
                column: 'updated_at',
                params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)'
            },
            {
                table: 'activity_plan_requirements',
                column: 'created_at',
                params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP(6)'
            },
            {
                table: 'activity_plan_requirements',
                column: 'updated_at',
                params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)'
            },
            {table: 'activity_roles', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP(6)'},
            {
                table: 'activity_roles',
                column: 'updated_at',
                params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)'
            },
            {
                table: 'event_invoice_shares',
                column: 'updated_at',
                params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)'
            },
            {
                table: 'event_invoice_surcharges',
                column: 'updated_at',
                params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)'
            },
            {
                table: 'event_invoice_assignments',
                column: 'updated_at',
                params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)'
            },
            {
                table: 'event_pool_takeovers',
                column: 'updated_at',
                params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)'
            },
            {table: 'entity_permissions', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP(6)'},
            {
                table: 'entity_permissions',
                column: 'updated_at',
                params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)'
            },
        ];

        for (const {table, column, params} of columnsToAdd) {
            if (!hasPredecessorPermissions && table === 'entity_permissions') continue;
            await addColumnIfNotExists(queryRunner, table, column, 'timestamp(6)', params);
        }

        // Identity audit fields gain microsecond defaults and automatic update timestamps before feature records.
        await queryRunner.query(`ALTER TABLE \`guests\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`guests\`
            CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`users\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`users\`
            CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);

        // Preserve the frozen Drivers item, assignment and root definitions as one feature's tracking transition.
        await queryRunner.query(`ALTER TABLE \`drivers_items\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`drivers_items\`
            CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`drivers_assignments\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`drivers_assignments\`
            CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`drivers_lists\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`drivers_lists\`
            CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);

        // Packing keeps its own historical item/root order and does not borrow a live shared entity definition.
        await queryRunner.query(`ALTER TABLE \`packing_items\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`packing_items\`
            CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`packing_assignments\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`packing_assignments\`
            CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`packing_lists\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`packing_lists\`
            CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);

        // Event registration-link, registration and root fields receive their declared timestamp precision/defaults.
        await queryRunner.query(`ALTER TABLE \`event_reg_links\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`event_reg_links\`
            CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`event_registrations\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`events\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`events\`
            CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);

        // Activity audit conversion retains the historical sequence across slots, recommendation data and assignments.
        await queryRunner.query(`ALTER TABLE \`activity_slots\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`activity_slots\`
            CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`activity_assignment_recommendations\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`activity_assignment_recommendations\`
            CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`activity_plan_requirement_overrides\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`activity_plan_requirement_overrides\`
            CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`activity_plan_text_fields\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`activity_plan_text_fields\`
            CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`activity_plans\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`activity_plans\`
            CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`activity_assignment_roles\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`activity_assignment_roles\`
            CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`activity_assignments\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);

        // Financial evidence receives tracking metadata without recalculating a settlement or replacing invoice values.
        await queryRunner.query(`ALTER TABLE \`event_invoice_shares\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`event_invoice_surcharges\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`event_invoice_assignments\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`event_pool_takeovers\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`event_invoice_pools\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`event_invoice_pools\`
            CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`event_invoices\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`event_invoices\`
            CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);

        // Legacy administrator attribution retains its own tracking fields before the final Survey-table transitions.
        if (hasPredecessorPermissions) {
            await queryRunner.query(`ALTER TABLE \`entity_admin_assignments\`
                CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
            await queryRunner.query(`ALTER TABLE \`entity_admin_assignments\`
                CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);
        }

        // Survey response, combination and root audit fields complete the frozen upgrade inventory.
        await queryRunner.query(`ALTER TABLE \`survey_responses\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`survey_responses\`
            CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`survey_combinations\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`survey_combinations\`
            CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`surveys\`
            CHANGE \`created_at\` \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`);
        await queryRunner.query(`ALTER TABLE \`surveys\`
            CHANGE \`updated_at\` \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)`);
    }

    /**
     * Restore the frozen timestamp(0) definitions and retire only the columns introduced by this migration.
     * Before any DDL, the supplied runner checks every retained timestamp for fractional precision or nullability
     * loss and every retiring column for nonnull evidence. After admission, restore in recorded order and then
     * conditionally drop added columns; no timestamp is rounded, nulled or cleared to bypass refusal.
     */
    public async down(queryRunner: QueryRunner): Promise<void> {

        // One frozen definition list owns both precision admission and the original ordered DDL transition.
        const columnsToRestore: Array<TrackingColumnDefinition> = [
            {table: 'surveys', column: 'updated_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'surveys', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'survey_combinations', column: 'updated_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'survey_combinations', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'survey_responses', column: 'updated_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'survey_responses', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'entity_admin_assignments', column: 'updated_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'entity_admin_assignments', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'event_invoices', column: 'updated_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'event_invoices', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'event_invoice_pools', column: 'updated_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'event_invoice_pools', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'event_pool_takeovers', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'event_invoice_assignments', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'event_invoice_surcharges', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'event_invoice_shares', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'activity_assignments', column: 'created_at', params: 'NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'activity_assignment_roles', column: 'updated_at', params: 'NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'activity_assignment_roles', column: 'created_at', params: 'NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'activity_plans', column: 'updated_at', params: 'NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'activity_plans', column: 'created_at', params: 'NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'activity_plan_text_fields', column: 'updated_at', params: 'NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'activity_plan_text_fields', column: 'created_at', params: 'NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'activity_plan_requirement_overrides', column: 'updated_at', params: 'NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'activity_plan_requirement_overrides', column: 'created_at', params: 'NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'activity_assignment_recommendations', column: 'updated_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'activity_assignment_recommendations', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'activity_slots', column: 'updated_at', params: 'NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'activity_slots', column: 'created_at', params: 'NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'events', column: 'updated_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'events', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'event_registrations', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'event_reg_links', column: 'updated_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'event_reg_links', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'packing_lists', column: 'updated_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'packing_lists', column: 'created_at', params: 'NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'packing_assignments', column: 'updated_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'packing_assignments', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'packing_items', column: 'updated_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'packing_items', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'drivers_lists', column: 'updated_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'drivers_lists', column: 'created_at', params: 'NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'drivers_assignments', column: 'updated_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'drivers_assignments', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'drivers_items', column: 'updated_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'drivers_items', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'users', column: 'updated_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'users', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'guests', column: 'updated_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
            {table: 'guests', column: 'created_at', params: 'NOT NULL DEFAULT CURRENT_TIMESTAMP()'},
        ];
        const columnsToDrop: Array<TrackingColumnReference> = [
            {table: 'entity_permissions', column: 'updated_at'},
            {table: 'entity_permissions', column: 'created_at'},
            {table: 'event_pool_takeovers', column: 'updated_at'},
            {table: 'event_invoice_assignments', column: 'updated_at'},
            {table: 'event_invoice_surcharges', column: 'updated_at'},
            {table: 'event_invoice_shares', column: 'updated_at'},
            {table: 'activity_roles', column: 'updated_at'},
            {table: 'activity_roles', column: 'created_at'},
            {table: 'activity_plan_requirements', column: 'updated_at'},
            {table: 'activity_plan_requirements', column: 'created_at'},
            {table: 'activity_slot_role', column: 'updated_at'},
            {table: 'activity_slot_role', column: 'created_at'},
            {table: 'event_registrations', column: 'updated_at'},
            {table: 'event_registration_dietary', column: 'updated_at'},
            {table: 'event_registration_dietary', column: 'created_at'},
        ];

        // Fractional times and nonnullable predecessor columns must stay exactly representable; retiring tracking evidence stays untouched.
        await assertMigrationRollbackPreservesData(queryRunner, [
            ...columnsToRestore.map(({table, column, params}) => ({
                table, column, predicate: `MICROSECOND(\`${column}\`) <> 0${params.startsWith('NOT NULL') ? ` OR \`${column}\` IS NULL` : ''}`,
                reason: 'saved timestamp precision or nullability cannot be represented by the predecessor',
            })),
            ...columnsToDrop.map(({table, column}) => ({
                table, column, predicate: `\`${column}\` IS NOT NULL`,
                reason: 'saved tracking evidence requires its added column',
            })),
        ]);

        // Preserve the original restore-before-drop order only after all owners have passed the read-only checks.
        for (const {table, column, params} of columnsToRestore) {
            await queryRunner.query(`ALTER TABLE \`${table}\` CHANGE \`${column}\` \`${column}\` timestamp(0) ${params}`);
        }
        for (const {table, column} of columnsToDrop) {
            await dropColumnIfExists(queryRunner, table, column);
        }
    }

}
