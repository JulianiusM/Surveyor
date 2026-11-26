/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0.
 */

/**
 * Aligns Activity role-owned records with the existing plan/Event deletion cascade.
 * Four role-dependent tables receive CASCADE on upgrade or RESTRICT on reversal. The completed keys
 * use the names produced by TypeORM synchronization. Each replacement remains enforced throughout,
 * including when a server independently commits a prefix of the migration's table alterations.
 */

import type {ActivityRoleDeletionRule} from '../../types/server/MigrationTypes';
import type {MigrationInterface, QueryRunner} from 'typeorm';
import {migrationIdentifier} from '../modules/database/utils/migrations/columns';
import {assertMigrationForeignKeyNameAvailable, migrationReferenceHasOrphans} from '../modules/database/utils/migrations/references';

// Freeze the names derived by TypeORM for these four existing role_id relations.
// Historical migrations do not import live entity metadata or a naming strategy.
const ROLE_DEPENDENT_CONSTRAINTS = {
    activity_assignment_roles: 'FK_0c516280b2238a94628e1ae3076',
    activity_slot_role: 'FK_58f6f2ef62b056799257cfffb03',
    activity_plan_requirements: 'FK_28d06b8d13cb9f2805f98a04789',
    activity_plan_requirement_overrides: 'FK_28f8f0205ae0179cbf822e3bf90',
} as const;

/**
 * Read the one physical role FK for a known dependent table. Require the expected parent,
 * update action and an existing full-width supporting index. Reject incompatible metadata
 * without altering the table.
 */
async function readRoleConstraint(queryRunner: QueryRunner, tableName: string, database: string) {
    const table = await queryRunner.getTable(tableName);
    const roleKeys = table?.foreignKeys.filter(key => key.columnNames.includes('role_id')) ?? [];
    const [key] = roleKeys;

    // An exact role reference carries the same update cascade in both supported schema generations.
    if (roleKeys.length !== 1 || !key?.name || key.columnNames.join() !== 'role_id'
        || key.referencedTableName !== 'activity_roles' || key.referencedColumnNames.join() !== 'id'
        || key.referencedDatabase && key.referencedDatabase !== database || key.onUpdate !== 'CASCADE'
        || (key.onDelete !== 'RESTRICT' && key.onDelete !== 'CASCADE')) {
        throw new Error(`Incompatible Activity role relationship on ${tableName}`);
    }

    // The engines require this index to replace the FK without also introducing a new index.
    const supportingIndex = await queryRunner.query(`SELECT 1 FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'role_id'
            AND SEQ_IN_INDEX = 1 AND SUB_PART IS NULL AND INDEX_TYPE = 'BTREE' LIMIT 1`, [tableName]);
    if (!supportingIndex.length) throw new Error(`Missing supporting Activity role index on ${tableName}`);
    return {table, name: key.name, onDelete: key.onDelete};
}

/**
 * Replace the existing role FK with a differently named key in one native ALTER.
 * Retain its parent and update action. The caller validates names, stored references and the fixed operation scope.
 */
async function replaceRoleConstraint(queryRunner: QueryRunner, table: string, oldName: string,
    newName: string, onDelete: ActivityRoleDeletionRule): Promise<void> {

    // Distinct names let MariaDB enforce the reference across a committed table alteration.
    await queryRunner.query(`ALTER TABLE ${migrationIdentifier(table)}
        DROP FOREIGN KEY ${migrationIdentifier(oldName)},
        ADD CONSTRAINT ${migrationIdentifier(newName)} FOREIGN KEY (\`role_id\`)
        REFERENCES \`activity_roles\` (\`id\`) ON DELETE ${onDelete} ON UPDATE CASCADE`);
}

/**
 * Owns the deletion-rule transition for the four Activity role dependents under its original migration identity.
 * Up and down share the same preflight and canonical naming. The foreign keys enforce their staged action
 * until each replacement completes, and no Activity row is written by the migration.
 */
export class CascadeActivityRoleDependents1792886400000 implements MigrationInterface {
    name = 'CascadeActivityRoleDependents1792886400000';

    /**
     * Change each declared Activity role-dependent relationship to CASCADE using the supplied runner.
     * Delegate to the shared complete-preflight/replacement owner so already matching tables need no DDL.
     * No role or dependent row is deleted by this method; the rule applies when a later real role/root
     * delete occurs, and missing relationship or database failures propagate through the migration workflow.
     */
    public async up(queryRunner: QueryRunner): Promise<void> {
        await this.setDeletionRule(queryRunner, 'CASCADE');
    }

    /**
     * Restore RESTRICT on the same declared role-dependent relationships using the supplied runner.
     * Reuse the identical preflight and named ALTER path, retaining all current rows and physical
     * parent/update metadata. This changes later deletion behavior without undoing past cascades
     * or reconstructing deleted dependents; missing metadata or native DDL failures reject visibly.
     */
    public async down(queryRunner: QueryRunner): Promise<void> {
        await this.setDeletionRule(queryRunner, 'RESTRICT');
    }

    /**
     * Preflight all four role references and name collisions before changing any table.
     * Use a deterministic intermediate name for an action change on the canonical name. Resume a
     * previously committed intermediate key or skip a completed key, then verify the final physical references.
     */
    private async setDeletionRule(queryRunner: QueryRunner, onDelete: ActivityRoleDeletionRule): Promise<void> {
        const database = await queryRunner.getCurrentDatabase();
        if (!database) throw new Error('Activity role migration requires a selected database');

        const replacements = [];
        for (const [tableName, canonicalName] of Object.entries(ROLE_DEPENDENT_CONSTRAINTS)) {
            const current = await readRoleConstraint(queryRunner, tableName, database);
            const currentStageName = `FK_${tableName}_role_${current.onDelete.toLowerCase()}`;
            if (current.name !== canonicalName && current.name !== currentStageName) {
                throw new Error(`Unexpected Activity role constraint name on ${tableName}`);
            }

            // Already-synchronized constraints are exact no-ops. A stopped-writer upgrade validates retained rows
            // and both planned destination names before the first ALTER on any dependent table.
            if (current.name === canonicalName && current.onDelete === onDelete) continue;
            if (await migrationReferenceHasOrphans(queryRunner, tableName, 'role_id', 'activity_roles', 'id')) {
                throw new Error(`Unresolved Activity role reference on ${tableName}`);
            }
            const stagingName = `FK_${tableName}_role_${onDelete.toLowerCase()}`;
            const destination = current.name === canonicalName ? stagingName : canonicalName;
            await assertMigrationForeignKeyNameAvailable(queryRunner, tableName, destination);
            if (current.table?.foreignKeys.some(key => key.name?.toLowerCase() === destination.toLowerCase())) {
                throw new Error(`Conflicting Activity role constraint name on ${tableName}`);
            }
            replacements.push({tableName, canonicalName, stagingName, currentName: current.name});
        }

        for (const {tableName, canonicalName, stagingName, currentName} of replacements) {
            let previousName = currentName;

            // Same-name replacement can fail on MariaDB. The temporary key makes both physical swaps
            // use distinct names and retains an enforced role reference if the server stops between them.
            if (currentName === canonicalName) {
                await replaceRoleConstraint(queryRunner, tableName, currentName, stagingName, onDelete);
                previousName = stagingName;
            }
            await replaceRoleConstraint(queryRunner, tableName, previousName, canonicalName, onDelete);

            // The synchronized name and intended deletion action must both exist before advancing.
            const replaced = await readRoleConstraint(queryRunner, tableName, database);
            if (replaced.name !== canonicalName || replaced.onDelete !== onDelete) {
                throw new Error(`Activity role constraint did not reconcile on ${tableName}`);
            }
        }
    }
}
