/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns the offline command-line entry for invoice-proof inventory, quarantine, restore and purge workflows.
 * Operators explicitly assert offline operation and name the effective database before the datasource opens.
 * The existing proof feature validates manifests and performs selected file/data work; this entry owns flags,
 * immutable inventory output, connection cleanup and truthful partial-completion failure reporting.
 */

import 'reflect-metadata';
import fs from 'node:fs/promises';
import path from 'node:path';
import settings from '../src/backend/modules/settings';
import {AppDataSource, initDataSource} from '../src/backend/modules/database/dataSource';
import {
    createInvoiceProofManifest, invoiceProofDatabaseTarget, reconcileInvoiceProofs,
} from '../src/backend/modules/invoice/proofs/proofs';
import type {InvoiceProofReconciliationAction} from '../src/types/server/InvoicePoolTypes';
import {invoiceProofReconciliationActions} from '../src/backend/modules/invoice/operations/requests';

const usage = 'Use --offline --expected-database NAME --mode inventory --recovery-days DAYS --output FILE, '
    + 'or --offline --expected-database NAME --mode quarantine|restore|purge --manifest FILE. Stop the application first.';

/**
 * Parse the supplied argument list into the proof-maintenance command's explicit flag/value map.
 * Offline is a standalone assertion; the declared target/mode/manifest/output options require following values.
 * Duplicate, unknown and incomplete options throw before settings or database initialization can begin.
 */
function options(arguments_: string[]): Map<string, string> {
    const result = new Map<string, string>();
    const values = new Set(['--expected-database', '--mode', '--recovery-days', '--output', '--manifest']);

    // Preserve each explicit selection once; a missing value must not consume another option as data.
    for (let index = 0; index < arguments_.length; index++) {
        const name = arguments_[index];
        if (result.has(name)) throw new Error(`Repeated option: ${name}`);
        if (name === '--offline') result.set(name, 'true');
        else if (values.has(name) && arguments_[index + 1] && !arguments_[index + 1].startsWith('--')) result.set(name, arguments_[++index]);
        else throw new Error(usage);
    }
    return result;
}

/**
 * Dispatch the requested offline proof workflow after checking its exact effective database and option set.
 * Help returns before initialization. Inventory creates a new restricted-permission manifest without replacing
 * an existing file; mutation modes read the selected manifest and reuse the source-owned reconciliation operation.
 * The process closes its datasource on every operation exit; completed entries are not claimed to roll back.
 */
async function main(): Promise<void> {

    // Help needs neither configuration nor a connection; other invocations first prove a complete command shape.
    const arguments_ = process.argv.slice(2);
    if (arguments_.length === 1 && arguments_[0] === '--help') { process.stdout.write(usage + '\n'); return; }
    const selected = options(arguments_);
    const mode = selected.get('--mode');
    const modes: readonly string[] = ['inventory', ...invoiceProofReconciliationActions];
    if (!selected.has('--offline') || !selected.get('--expected-database') || !modes.includes(mode ?? '')) throw new Error(usage);

    // Load the same effective configuration used by the application. Neither a
    // schema name containing "test" nor a filename alone proves the intended target.
    await settings.read();
    if (settings.value.dbName !== selected.get('--expected-database')) throw new Error('Effective database does not match the explicit maintenance target');
    if (mode === 'inventory') {
        if (!selected.has('--output') || !selected.has('--recovery-days') || selected.has('--manifest')) throw new Error(usage);
    } else if (!selected.has('--manifest') || selected.has('--output') || selected.has('--recovery-days')) throw new Error(usage);
    process.stdout.write(`Offline proof maintenance target: ${invoiceProofDatabaseTarget()}\n`);
    await initDataSource();
    try {
        if (mode === 'inventory') {

            // Refuse overwrite: an earlier reviewed manifest remains immutable evidence.
            const manifest = await createInvoiceProofManifest(Number(selected.get('--recovery-days')));
            await fs.writeFile(path.resolve(selected.get('--output')!), JSON.stringify(manifest, null, 2) + '\n', {flag: 'wx', mode: 0o600});
            process.stdout.write(`Inventory ${manifest.id}: ${manifest.files.length} candidates, ${manifest.ignored.length} entries requiring inspection.\n`);
        } else {

            // Reuse the reviewed manifest identity; the feature resumes durable per-entry progress.
            const manifest: unknown = JSON.parse(await fs.readFile(path.resolve(selected.get('--manifest')!), 'utf8'));
            const result = await reconcileInvoiceProofs(manifest, mode as InvoiceProofReconciliationAction);
            process.stdout.write(`${mode}: ${result.processed} processed, ${result.skipped} already completed.\n`);
        }
    } finally {

        // Close only the connection created by this maintenance process; never
        // leave a pool running after failure or interpret partial work as rollback.
        if (AppDataSource?.isInitialized) await AppDataSource.destroy();
    }
}

void main().catch(

    /**
     * Report a failed offline invocation using Error wording and an unsuccessful process result.
     * Completed manifest entries remain durable; this handler performs no automatic retry or compensating file action.
     */
    function reportFailure(error: unknown) {
        console.error(error instanceof Error ? error.message : 'Proof reconciliation failed');
        console.error('Completed entries remain durable. Resume only the same selected manifest after resolving this failure.');
        process.exitCode = 1;
    });
