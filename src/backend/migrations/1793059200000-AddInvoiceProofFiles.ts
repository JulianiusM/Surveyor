/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Introduces durable invoice-proof file ownership and recovery bookkeeping independently of filesystem work.
 * A missing ledger is created without an invoice FK so cascade deletion cannot erase cleanup evidence.
 * The upgrade backfills each exact nonempty saved proof-path spelling as attached, including case-distinct
 * legacy paths, without opening or deleting those files. Reversal removes the ledger, leaving files
 * and the predecessor's invoice proof paths intact.
 */

import type {MigrationInterface, QueryRunner} from 'typeorm';
import {dropMigrationTable} from '../modules/database/utils/migrations/schemaCommands';

/**
 * Owns the historical invoice-proof ownership ledger and exact-path backfill under a stable migration identity.
 * The supplied runner creates missing storage and uses deterministic SHA2 path keys with INSERT IGNORE
 * for existing ownership. No invoice wire contract or financial row is rewritten.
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
            ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
        }

        // Backfill each stored spelling, including shared legacy paths. Runtime compares
        // resolved references as well, so aliases can never justify deleting a live file.
        if (await queryRunner.hasTable('event_invoices')) {
            await queryRunner.query(`INSERT IGNORE INTO invoice_proof_files (id, path, state)
                SELECT SHA2(MIN(BINARY proof_path), 256), MIN(BINARY proof_path), 'ATTACHED' FROM event_invoices
                WHERE proof_path IS NOT NULL AND proof_path <> '' GROUP BY BINARY proof_path`);

            // An existing hash or state may have prevented the backfill from attaching a saved proof.
            const untracked: unknown[] = await queryRunner.query(`SELECT 1 FROM event_invoices AS invoice
                WHERE invoice.proof_path IS NOT NULL AND invoice.proof_path <> ''
                    AND NOT EXISTS (SELECT 1 FROM invoice_proof_files AS proof
                        WHERE proof.id = SHA2(BINARY invoice.proof_path, 256)
                            AND BINARY proof.path = BINARY invoice.proof_path AND proof.state = 'ATTACHED')
                LIMIT 1`);
            if (untracked.length) throw new Error('Invoice proof backfill could not attach every saved proof path');
        }
    }

    /**
     * Remove the proof ownership ledger and its generated metadata. The predecessor stores the proof path
     * on each invoice and has no storage for staging, retry or quarantine records.
     */
    async down(queryRunner: QueryRunner): Promise<void> {

        if (!await queryRunner.hasTable('invoice_proof_files')) return;
        await dropMigrationTable(queryRunner, 'invoice_proof_files');
    }
}
