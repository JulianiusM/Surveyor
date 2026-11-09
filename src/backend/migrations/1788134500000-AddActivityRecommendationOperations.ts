/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {
    addColumnIfNotExists, assertMigrationRollbackPreservesData, createConstraintIfNotExists, dropColumnIfExists, dropFkConstraint,
    dropFkConstraintIfExists, getMigrationColumnEncoding, migrationUuidStorageDefinition,
    sameMigrationColumnStorage, tableExists,
} from '../modules/database/utils/migration-helper';

const TABLE = "activity_assignment_recommendations";
const SOURCE_FK = "fk_activity_recommendation_source_item";
const SLOT_TABLE = "activity_slots";

/** Match the optional source-slot column to the referenced slot's exact UUID storage. */
async function alignSourceItemIdWithActivitySlot(queryRunner: QueryRunner): Promise<void> {
    const slotId = await getMigrationColumnEncoding(queryRunner, SLOT_TABLE, 'id');
    if (!slotId) throw new Error('Activity slot ID metadata is missing');
    const definition = migrationUuidStorageDefinition(slotId, 'Activity slot');

    // Preserve the existing no-DDL path for already matching physical metadata.
    const sourceItemId = await getMigrationColumnEncoding(queryRunner, TABLE, 'source_item_id');
    if (sourceItemId && sameMigrationColumnStorage(sourceItemId, slotId, true)) return;
    await queryRunner.query(`ALTER TABLE \`${TABLE}\`
        MODIFY \`source_item_id\` ${definition} NULL`);
}

export class AddActivityRecommendationOperations1788134500000 implements MigrationInterface {
    name = "AddActivityRecommendationOperations1788134500000";

    /** Add operation/source fields and their slot reference to existing recommendations. */
    public async up(queryRunner: QueryRunner): Promise<void> {
        if (!await tableExists(queryRunner, TABLE)) return;

        // Align source storage before adding a foreign key; an existing source
        // constraint, even under another name, already supplies that relationship.
        await addColumnIfNotExists(
            queryRunner,
            TABLE,
            "operation",
            "enum('ASSIGN','REASSIGN','UNASSIGN')",
            "NOT NULL DEFAULT 'ASSIGN'",
        );
        await addColumnIfNotExists(queryRunner, TABLE, "source_item_id", "varchar(36)", "NULL");
        await alignSourceItemIdWithActivitySlot(queryRunner);
        const table = await queryRunner.getTable(TABLE);
        const hasSourceForeignKey = table?.foreignKeys.some(
            (foreignKey) => foreignKey.columnNames.includes("source_item_id"),
        ) ?? false;
        if (!hasSourceForeignKey) {
            await createConstraintIfNotExists(
                queryRunner,
                TABLE,
                SOURCE_FK,
                "FOREIGN KEY (`source_item_id`) REFERENCES `activity_slots` (`id`) ON DELETE CASCADE ON UPDATE CASCADE",
            );
        }
    }

    /** Remove source-slot constraints before removing the operation/source columns. */
    public async down(queryRunner: QueryRunner): Promise<void> {
        if (!await tableExists(queryRunner, TABLE)) return;

        // Only the original assignment operation with no source can be reconstructed by the predecessor.
        await assertMigrationRollbackPreservesData(queryRunner, [
            {table: TABLE, column: 'operation', predicate: "`operation` IS NULL OR BINARY `operation` <> 'ASSIGN'",
                reason: 'saved recommendation operations require this schema'},
            {table: TABLE, column: 'source_item_id', predicate: '`source_item_id` IS NOT NULL',
                reason: 'saved recommendation source attribution requires this schema'},
        ]);

        // Discover actual source-column constraints as well as the recorded name,
        // so column removal follows the original dependency order on each schema.
        const table = await queryRunner.getTable(TABLE);
        for (const foreignKey of table?.foreignKeys.filter(
            (candidate) => candidate.columnNames.includes("source_item_id"),
        ) ?? []) {
            await dropFkConstraint(queryRunner, TABLE, foreignKey.name!);
        }
        await dropFkConstraintIfExists(queryRunner, TABLE, SOURCE_FK);
        await dropColumnIfExists(queryRunner, TABLE, "source_item_id");
        await dropColumnIfExists(queryRunner, TABLE, "operation");
    }
}
