/**
 * Builds invoice-submission input and proof metadata for integration cases.
 * Each default proof path is unique and lies under the configured invoice root, matching the boundary used by
 * production retention and proof cleanup.
 * The factory does not create the file, persist an invoice or decide the actor's authority; callers own file bytes and
 * their cleanup.
 * Explicit overrides remain caller responsibility, including cases that deliberately test invalid inputs.
 */

import type {InvoiceSubmissionCase} from '../../src/types/tests/TestInvoiceTypes';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import settings from '../../src/backend/modules/settings';

/**
 * Build invoice-submission input with a unique default proof path under the configured invoice directory.
 * Overrides replace selected amount, description or proof metadata fields without validating them, so negative cases
 * can supply deliberate invalid input.
 * The helper creates no file or invoice; callers own proof bytes, persistence and cleanup.
 */
export function createInvoiceSubmissionCase(overrides: Partial<InvoiceSubmissionCase> = {}): InvoiceSubmissionCase {
    return {
        amount: 48.75,
        description: 'Shared groceries',

        // Retention validates this same configured boundary before removing a proof.
        proofPath: path.resolve(process.cwd(), settings.value.invoiceDir, `integration-${randomUUID()}.pdf`),
        proofOriginalName: 'groceries.pdf',
        proofMimeType: 'application/pdf',
        ...overrides,
    };
}
