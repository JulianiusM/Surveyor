/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Introduces durable invoice-proof file ownership and recovery bookkeeping independently of filesystem work.
 * A missing ledger is created without an invoice FK so cascade deletion cannot erase cleanup evidence.
 * The upgrade backfills each exact nonempty saved proof-path spelling as attached, including case-distinct
 * legacy paths, without opening or deleting those files. Reversal requires the complete ledger to be
 * empty before removal; runtime upload, quarantine, retry and retention owners interpret its state afterward.
 */

import type {MigrationInterface, QueryRunner} from 'typeorm';
import {dropMigrationTable} from '../modules/database/utils/migrations/schemaCommands';

/**
 * Owns the historical invoice-proof ownership ledger and exact-path backfill under a stable migration identity.
 * The supplied runner creates missing storage and uses deterministic SHA2 path keys with INSERT IGNORE
 * for existing ownership. No invoice wire contract or financial row is rewritten, and no filesystem
 * observation can justify deleting a retained ledger row during this migration's guarded reversal.
 */
export class AddInvoiceProofFiles1793059200000 implements MigrationInterface {

    /**
     * Create missing proof ownership storage and backfill exact nonempty invoice proof paths through queryRunner.
     * Keep ownership independent of invoice cascades; group saved paths bytewise and insert attached records
     * with deterministic hashes, tolerating already recorded keys through INSERT IGNORE. An absent invoice
     * table skips backfill; no filesystem or financial mutation occurs and native SQL failures propagate.
     */
    async up(queryRunner: QueryRunner): Promise<void> {

        // No invoice foreign key is intentional: cascade deletion must preserve cleanup evidence.
        if (!await queryRunner.hasTable('invoice_proof_files')) {
            await queryRunner.query(`CREATE TABLE \`invoice_proof_files\` (
                \`id\` char(64) NOT NULL,
                \`path\` varchar(255) NOT NULL,
                \`state\` varchar(16) NOT NULL DEFAULT 'STAGED',
                \`owner_token\` char(36) NULL,
                \`attempts\` int UNSIGNED NOT NULL DEFAULT 0,
                \`retry_at\` datetime NULL,
                \`quarantine_path\` varchar(255) NULL,
                \`manifest_id\` char(64) NULL,
                \`quarantined_at\` datetime NULL,
                \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                \`updated_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
                INDEX \`idx_invoice_proof_files_scan\` (\`state\`, \`retry_at\`),
                PRIMARY KEY (\`id\`)
            ) ENGINE=InnoDB`);
        }

        // Backfill each stored spelling, including shared legacy paths. Runtime compares
        // resolved references as well, so aliases can never justify deleting a live file.
        if (await queryRunner.hasTable('event_invoices')) {
            await queryRunner.query(`INSERT IGNORE INTO invoice_proof_files (id, path, state)
                SELECT SHA2(MIN(BINARY proof_path), 256), MIN(BINARY proof_path), 'ATTACHED' FROM event_invoices
                WHERE proof_path IS NOT NULL AND proof_path <> '' GROUP BY BINARY proof_path`);
        }
    }

    /**
     * Remove proof ownership storage only after the supplied runner proves the entire ledger empty.
     * Return for an absent table, otherwise count every ownership/recovery row before delegating table removal
     * with its generated metadata cleanup. Retained records reject rather than being purged to fit older
     * code; this method opens, unlinks and reconciles no proof file and preserves database failures.
     */
    async down(queryRunner: QueryRunner): Promise<void> {

        // DDL commits independently in MariaDB; complete the preflight before any drop.
        if (!await queryRunner.hasTable('invoice_proof_files')) return;
        const [row] = await queryRunner.query('SELECT COUNT(*) AS count FROM invoice_proof_files');
        if (Number(row.count)) throw new Error('Cannot remove proof ownership while tracked files or recovery records remain.');

        // An empty ledger has no retained ownership to discard; shared removal also handles generated metadata.
        await dropMigrationTable(queryRunner, 'invoice_proof_files');
    }
}
