/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 */

/**
 * Makes Event invoices capable of representing organizer-only costs with optional recorder attribution.
 * The upgrade permits a null participant registration and adds Profile/name recorder fields, matching
 * actual Profile storage and retaining its SET NULL lifetime. Existing participant invoices and saved
 * settlements are not replaced. Reversal refuses organizer-only costs or recorder evidence before removing
 * attribution fields, and deliberately leaves the registration column's existing storage definition intact.
 */

import {MigrationInterface, QueryRunner} from 'typeorm';
import {
    addColumnIfNotExists, assertMigrationRollbackPreservesData, createConstraint, dropColumnIfExists,
    dropFkConstraint, recordMigrationGeneratedColumn
} from '../modules/database/utils/migrations/schemaCommands';
import {columnExists, tableExists} from '../modules/database/utils/migrations/metadata';
import {migrationColumnDefinition, migrationReferenceColumn} from '../modules/database/utils/migrations/columns';

const TABLE = "event_invoices";
const RECORDER_COLUMN = "recorded_by_profile_id";

/**
 * Owns the historical organizer-invoice schema transition under its fixed TypeORM migration name.
 * The supplied runner preserves actual registration/Profile column attributes through shared definition
 * helpers rather than imposing one UUID encoding. Recorder FK creation follows conditional field setup;
 * rollback retires only unused attribution, with no financial-row deletion or reconstructed recorder data.
 */
export class AddOrganizerInvoices1789603200000 implements MigrationInterface {
    name = "AddOrganizerInvoices1789603200000";

    /**
     * Allow organizer-only invoice rows and install optional Profile/name recorder storage using the supplied runner.
     * Clone a present nonnullable registration column to nullable; add a missing recorder reference from actual
     * profiles.id storage, retaining generated-expression bookkeeping, then ensure name and SET NULL/CASCADE FK.
     * Return for an absent invoice table; missing Profile metadata or native DDL failure rejects without rewriting invoices.
     */
    public async up(queryRunner: QueryRunner): Promise<void> {

        // Relax only the existing registration relation's nullability, retaining its other physical attributes.
        if (!await tableExists(queryRunner, TABLE)) return;
        const table = await queryRunner.getTable(TABLE);
        const registrationColumn = table?.findColumnByName("registration_id");
        if (registrationColumn && !registrationColumn.isNullable) {
            const nullableRegistration = registrationColumn.clone();
            nullableRegistration.isNullable = true;
            await queryRunner.query(`ALTER TABLE \`${TABLE}\` CHANGE \`registration_id\` ${await migrationColumnDefinition(queryRunner, TABLE, 'registration_id', nullableRegistration)}`);
        }

        if (!await columnExists(queryRunner, TABLE, RECORDER_COLUMN)) {

            // Match the referenced UUID column's exact storage and collation on existing installations.
            const profileId = (await queryRunner.getTable("profiles"))?.findColumnByName("id");
            if (!profileId) throw new Error("Cannot add organizer invoice attribution without profiles.id");
            const recorder = migrationReferenceColumn(profileId, RECORDER_COLUMN, true);
            await queryRunner.query(`ALTER TABLE \`${TABLE}\` ADD ${await migrationColumnDefinition(queryRunner, 'profiles', 'id', recorder)}`);

            // A historical generated expression retains the native ADD's
            // bookkeeping before a later constraint may refuse the migration.
            if (recorder.generatedType && recorder.asExpression) {
                await recordMigrationGeneratedColumn(queryRunner, table ?? TABLE, recorder);
            }
        }
        await addColumnIfNotExists(queryRunner, TABLE, "recorded_by_name", "varchar(50)", "NULL");
        const updated = await queryRunner.getTable(TABLE);
        if (!updated?.foreignKeys.some((foreignKey) => foreignKey.columnNames.includes(RECORDER_COLUMN))) {
            await createConstraint(queryRunner, TABLE, "FK_event_invoices_recorded_by_profile",
                "FOREIGN KEY (`recorded_by_profile_id`) REFERENCES `profiles` (`id`) ON DELETE SET NULL ON UPDATE CASCADE");
        }

        // Existing participant invoices keep their registration attribution and all saved settlement data.
    }

    /**
     * Retire recorder metadata only when no invoice lacks registration and no recorder evidence remains.
     * The supplied runner completes both count and attribution guards before removing actual recorder-column
     * FK names and fields. Existing registration storage is deliberately left unchanged; no organizer cost
     * is assigned to a participant or deleted to force reversal, and database/guard errors propagate.
     */
    public async down(queryRunner: QueryRunner): Promise<void> {

        // A cost without participant registration has no predecessor representation and must remain intact.
        if (!await tableExists(queryRunner, TABLE)) return;
        const [remaining] = await queryRunner.query(`SELECT COUNT(*) AS count FROM \`${TABLE}\` WHERE \`registration_id\` IS NULL`);
        if (Number(remaining.count) > 0) {
            throw new Error("Cannot revert organizer invoices while pool costs without participant registrations exist. Preserve these costs and use a compatible application version.");
        }

        // Participant attribution alone does not preserve who recorded an invoice; retain either form of recorder evidence.
        await assertMigrationRollbackPreservesData(queryRunner, ['recorded_by_profile_id', 'recorded_by_name'].map(column => ({
            table: TABLE, column, predicate: `\`${column}\` IS NOT NULL`,
            reason: 'saved invoice recorder attribution requires this schema',
        })));
        const table = await queryRunner.getTable(TABLE);
        for (const foreignKey of table?.foreignKeys.filter((key) => key.columnNames.includes(RECORDER_COLUMN)) ?? []) {
            await dropFkConstraint(queryRunner, TABLE, foreignKey.name!);
        }
        await dropColumnIfExists(queryRunner, TABLE, RECORDER_COLUMN);
        await dropColumnIfExists(queryRunner, TABLE, "recorded_by_name");

        // The earlier relation was nullable by default; leave its original storage contract intact.
    }
}
