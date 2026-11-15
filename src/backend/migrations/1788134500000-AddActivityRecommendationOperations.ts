/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 */

/**
 * Extends Activity assignment recommendations with assign/reassign/unassign intent and an optional source slot.
 * Existing recommendations begin as ASSIGN without a source; actual review/application stays in Activity
 * operations. The upgrade matches source UUID storage to the real slot parent and respects an existing
 * source-column FK. Reversal first proves every retained row fits the original assignment-only meaning,
 * then removes source constraints before fields without deleting recommendation or assignment records.
 */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {
    addColumnIfNotExists, assertMigrationRollbackPreservesData, createConstraintIfNotExists,
    dropColumnIfExists, dropFkConstraint, dropFkConstraintIfExists
} from '../modules/database/utils/migrations/schemaCommands';
import {getMigrationColumnEncoding, migrationUuidStorageDefinition, sameMigrationColumnStorage} from '../modules/database/utils/migrations/columns';
import {tableExists} from '../modules/database/utils/migrations/metadata';

const TABLE = "activity_assignment_recommendations";
const SOURCE_FK = "fk_activity_recommendation_source_item";
const SLOT_TABLE = "activity_slots";

/**
 * Align optional source_item_id storage with the actual Activity slot ID metadata read through queryRunner.
 * Require a supported parent UUID/text/binary definition and retain its text encoding where applicable.
 * Return without DDL when the existing child encoding matches; that metadata comparison does not prove
 * nullability. Otherwise the historical ALTER explicitly makes the child nullable. No source relationship
 * or recommendation is created, and metadata/DDL errors propagate.
 */
async function alignSourceItemIdWithActivitySlot(queryRunner: QueryRunner): Promise<void> {

    // Use actual parent storage rather than assuming that every installed UUID is a textual varchar.
    const slotId = await getMigrationColumnEncoding(queryRunner, SLOT_TABLE, 'id');
    if (!slotId) throw new Error('Activity slot ID metadata is missing');
    const definition = migrationUuidStorageDefinition(slotId, 'Activity slot');

    // Preserve the existing no-DDL path for already matching physical metadata.
    const sourceItemId = await getMigrationColumnEncoding(queryRunner, TABLE, 'source_item_id');
    if (sourceItemId && sameMigrationColumnStorage(sourceItemId, slotId, true)) return;

    // Apply only the nullable relation encoding; the parent identity's key/default attributes are not copied.
    await queryRunner.query(`ALTER TABLE \`${TABLE}\`
        MODIFY \`source_item_id\` ${definition} NULL`);
}

/**
 * Owns the historical operation/source schema for Activity recommendations under a stable migration identity.
 * The supplied runner adds intent fields and a cascading source-slot relation, using shared physical
 * metadata helpers rather than live entity definitions. Downgrade refuses newer operation or attribution
 * evidence before removing schema, including constraints installed under a different actual name.
 */
export class AddActivityRecommendationOperations1788134500000 implements MigrationInterface {
    name = "AddActivityRecommendationOperations1788134500000";

    /**
     * Add operation/source columns and their optional slot reference through the supplied migration runner.
     * Return for an absent recommendation table, retain ASSIGN as the default, align nullable source storage
     * and install the declared cascade only when no source-column FK already exists. No saved recommendation
     * is applied or reassigned; native metadata/DDL failures propagate without fabricating a successful transition.
     */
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

    /**
     * Remove source attribution and operation vocabulary only after all rows fit assignment-only predecessor meaning.
     * The supplied runner preflights exact ASSIGN values and null source IDs before any drop, then discovers
     * and removes actual source-column FK names plus the historical recorded name. Remove source before
     * operation; newer intent rejects rather than being converted, and assignment rows are never rewritten.
     */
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
