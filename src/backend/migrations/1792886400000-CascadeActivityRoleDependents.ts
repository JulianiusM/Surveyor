/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0.
 */

/**
 * Aligns Activity role-owned records with the existing plan/Event deletion cascade.
 * Four role-dependent tables receive CASCADE in the upgrade or the preceding RESTRICT rule on reversal,
 * without changing columns or deleting rows during migration. Every relationship is preflighted before
 * DDL; each replacement uses one ALTER and a free schema-wide constraint name to avoid a drop/create gap.
 * Physical parent identity and ON UPDATE behavior remain installed metadata rather than current entity guesses.
 */

import type {ActivityRoleDeletionRule, ActivityRoleConstraintName} from '../../types/server/MigrationTypes';
import type {MigrationInterface, QueryRunner} from 'typeorm';

// Every row here belongs to its referenced role. RESTRICT can reject an entire
// plan/event cascade before MariaDB reaches the row's other cascading parent.
const ROLE_DEPENDENT_TABLES = [
    'activity_assignment_roles',
    'activity_slot_role',
    'activity_plan_requirements',
    'activity_plan_requirement_overrides',
];

/**
 * Reserve a deterministic unused constraint name from base within the supplied mutable case-folded name set.
 * Probe suffixed spellings beginning at two, reject a final name above the database's 64-character limit,
 * then record its lowercase identity in the set and return the single original-case spelling.
 * This changes only planning state; no constraint is dropped or created and callers own the base identifier.
 */
function reserveConstraintName(base: string, existingNames: Set<string>): string {
    let name = base;
    let suffix = 2;

    // Constraint names are case-insensitive and limited to 64 characters. A
    // conflicting custom/install name receives a free deterministic suffix.
    while (existingNames.has(name.toLowerCase())) name = `${base}_${suffix++}`;
    if (name.length > 64) throw new Error('Activity role constraint name exceeds the database limit.');
    existingNames.add(name.toLowerCase());
    return name;
}

/**
 * Owns the historical deletion-rule transition for Activity role dependents under its fixed migration name.
 * The supplied runner inspects actual FKs and reserves deterministic nonconflicting names before any
 * replacement. Up/down share one implementation parameterized by the intended rule, retaining root deletion
 * as the feature's existing repository operation and subsequent database cascades.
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
     * Reuse the identical preflight and atomic-per-constraint ALTER path, retaining all current rows and
     * physical parent/update metadata. This changes later deletion behavior without undoing past cascades
     * or reconstructing deleted dependents; missing metadata or native DDL failures reject visibly.
     */
    public async down(queryRunner: QueryRunner): Promise<void> {
        await this.setDeletionRule(queryRunner, 'RESTRICT');
    }

    /**
     * Preflight all four exact role_id-to-activity_roles.id references, then apply the supplied deletion rule.
     * Use queryRunner to gather schema-wide names, reserve replacements for differing rules and fail before
     * DDL when any declared relationship is missing. Execute one escaped DROP/ADD ALTER per replacement,
     * retaining referenced database and ON UPDATE action; prior tables may remain changed after a later DDL failure.
     */
    private async setDeletionRule(queryRunner: QueryRunner, onDelete: ActivityRoleDeletionRule): Promise<void> {

        // Reserve names against the complete selected schema before constructing any foreign-key replacement.
        const constraints: ActivityRoleConstraintName[] = await queryRunner.query(
            'SELECT CONSTRAINT_NAME AS name FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE()',
        );
        const existingNames = new Set(constraints.map(constraint => constraint.name.toLowerCase()));
        const replacements = [];

        // Validate every declared role relationship before the first ALTER; matching rules need no replacement.
        for (const tableName of ROLE_DEPENDENT_TABLES) {
            const table = await queryRunner.getTable(tableName);
            const foreignKey = table?.foreignKeys.find(key => key.columnNames.length === 1
                && key.columnNames[0] === 'role_id' && key.referencedTableName === 'activity_roles'
                && key.referencedColumnNames.length === 1 && key.referencedColumnNames[0] === 'id');
            if (!foreignKey) throw new Error(`Missing activity role relationship on ${tableName}.`);
            if (foreignKey.onDelete !== onDelete) {
                const name = reserveConstraintName(`FK_${tableName}_role_${onDelete.toLowerCase()}`, existingNames);
                replacements.push({tableName, foreignKey, name});
            }
        }

        // Preserve the referenced database and update action. Distinct names
        // avoid MariaDB's same-name replacement error without dropping integrity
        // between statements. Every metadata identifier is escaped explicitly.
        const escape = queryRunner.dataSource.driver.escape.bind(queryRunner.dataSource.driver);
        for (const {tableName, foreignKey, name} of replacements) {
            const parent = [foreignKey.referencedDatabase, foreignKey.referencedTableName]
                .filter(Boolean).map(name => escape(name!)).join('.');
            await queryRunner.query(`ALTER TABLE ${escape(tableName)}
                DROP FOREIGN KEY ${escape(foreignKey.name!)},
                ADD CONSTRAINT ${escape(name)} FOREIGN KEY (${escape('role_id')})
                REFERENCES ${parent} (${escape('id')})
                ON DELETE ${onDelete} ON UPDATE ${foreignKey.onUpdate ?? 'NO ACTION'}`);
        }
    }
}
