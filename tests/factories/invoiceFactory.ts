import type {InvoiceSubmissionCase} from '../../src/types/TestInvoiceTypes';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import settings from '../../src/backend/modules/settings';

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
