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
 * Introduces historical User/Guest ownership references on Packing items and Activity slots.
 * Shared migration preparation validates all four reference plans against actual target storage, saved
 * values and dependencies before additive DDL begins. Reversal similarly preflights every existing
 * column and refuses populated ownership before dropping constraints or columns. The fixed reference
 * specification preserves historical FK actions; this file neither creates Profiles nor executes feature cleanup.
 */

import type {MigrationInterface, QueryRunner} from 'typeorm';
import type {MigrationReference} from '../../types/server/MigrationTypes';
import {applyMigrationReferences, assertMigrationColumnCanBeRetired, prepareMigrationReferences} from '../modules/database/utils/migrations/references';
import {dropColumnIfExists, dropFkConstraint} from '../modules/database/utils/migrations/schemaCommands';

const ownerReferences: readonly MigrationReference[] = [
    {table: 'packing_items', column: 'user_id', referencedTable: 'users', referencedColumn: 'id',
        foreignKey: {name: 'FK_a0bad64d810ac4e76c23b86785d', onDelete: 'CASCADE', onUpdate: 'RESTRICT'}},
    {table: 'packing_items', column: 'guest_id', referencedTable: 'guests', referencedColumn: 'id',
        foreignKey: {name: 'FK_9cbf247de70a55b58841e7b0941', onDelete: 'CASCADE', onUpdate: 'RESTRICT'}},
    {table: 'activity_slots', column: 'user_id', referencedTable: 'users', referencedColumn: 'id',
        foreignKey: {name: 'FK_01ebc30d7c6c9f3c764be121cda', onDelete: 'CASCADE', onUpdate: 'RESTRICT'}},
    {table: 'activity_slots', column: 'guest_id', referencedTable: 'guests', referencedColumn: 'id',
        foreignKey: {name: 'FK_c4e8f0a94193ce0883305a90e88', onDelete: 'CASCADE', onUpdate: 'RESTRICT'}},
];

/**
 * Owns the four historical item/slot User and Guest reference additions and their guarded reversal.
 * Its stable migration identity delegates physical compatibility and conditional changes to the shared
 * reference helper rather than copying schema-admission logic. Both directions use the supplied runner;
 * no saved ownership is reassigned, cleared or inferred from current runtime entity definitions.
 */
export class AddItemOwners1785163809347 implements MigrationInterface {
    name = 'AddItemOwners1785163809347'

    /**
     * Prepare all four historical ownership references before applying any additive schema change.
     * The supplied runner lets the shared owner inspect actual User/Guest storage, existing columns, values
     * and constraints; incompatible evidence rejects before mutation. Apply only the resulting admitted plans,
     * retaining populated compatible values and preserving the declared CASCADE/RESTRICT foreign-key actions.
     */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Capture complete physical compatibility and saved-value evidence before beginning any reference alteration.
        const references = await prepareMigrationReferences(queryRunner, ownerReferences);

        // Never use transactional rollback as evidence that earlier MariaDB DDL
        // disappeared. Only completely admitted, additive changes may begin.
        await applyMigrationReferences(queryRunner, references);
    }

    /**
     * Remove ownership columns only after every existing reference has passed dependency and null-value checks.
     * Use the supplied runner to prepare the same physical plans, skipping absent columns and refusing any
     * populated one before the first drop. Then visit references in reverse order, remove actual matching FK
     * names and conditionally drop columns; failures propagate without deleting rows to bypass the guard.
     */
    public async down(queryRunner: QueryRunner): Promise<void> {

        // Prove all existing ownership columns disposable before a constraint or column can be removed.
        const plans = await prepareMigrationReferences(queryRunner, ownerReferences);
        for (const plan of plans) {
            if (plan.action === 'add') continue;
            const {table, column} = plan.reference;
            await assertMigrationColumnCanBeRetired(queryRunner, table, column);
            const populated = await queryRunner.query(`SELECT 1 FROM \`${table}\` WHERE \`${column}\` IS NOT NULL LIMIT 1`);
            if (populated.length) throw new Error(`Cannot reverse item ownership while ${table}.${column} is populated; use the paired restore`);
        }

        // All columns are proven unassigned before the first constraint is dropped.
        // Retain retryability even when a compatible FK has a different name.
        for (const reference of [...ownerReferences].reverse()) {
            const table = await queryRunner.getTable(reference.table);
            for (const key of table?.foreignKeys.filter(key => key.columnNames.includes(reference.column)) ?? []) {
                await dropFkConstraint(queryRunner, reference.table, key.name!);
            }
            await dropColumnIfExists(queryRunner, reference.table, reference.column);
        }
    }

}
