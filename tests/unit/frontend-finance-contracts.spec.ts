import {beforeAll, describe, expect, it, vi} from 'vitest';
import {FinanceApi} from '../../src/frontend/features/finance/api';
import {FrontendApi} from '../../src/frontend/app/api';
import {InvalidInputError} from '../../src/frontend/app/invalidInputError';
import {UnconfirmedResponseError} from '../../src/frontend/app/unconfirmedResponseError';
import {financeDecimal} from '../../src/frontend/features/finance/numbers';
import {contractValidator, operationContract} from '../../src/backend/modules/api/contracts';
import {formatInputDiagnostic} from '../../src/common/localization/inputValidation';
import {createTranslator} from '../../src/common/localization/translator';
import {effectScope, nextTick, ref} from 'vue';
import {useFinancePagination} from '../../src/frontend/features/finance/pagination';
import {financeSettlementMessages} from '../../src/frontend/features/finance/presentation';
import type {components} from '../../src/types/api/v1';
import {prepareFrontendInputContracts} from '../support/frontendContracts';

beforeAll(() => prepareFrontendInputContracts(['previewEventFinancePool']));

describe('shared signed Finance settlement journeys', () => {
    it('selects the exact action, confirmation and receipt for all four saved sign/paid states', () => {
        for (const [amount, isPaid, action, confirmation, notice] of [
            ['10.00', false, 'finance.recordPayment', 'finance.confirmRecordPayment', 'finance.paymentRecorded'],
            ['-10.00', false, 'finance.recordRefund', 'finance.confirmRecordRefund', 'finance.refundRecorded'],
            ['10.00', true, 'finance.reversePayment', 'finance.confirmReversePayment', 'finance.paymentRecordRemoved'],
            ['-10.00', true, 'finance.reverseRefund', 'finance.confirmReverseRefund', 'finance.refundRecordRemoved'],
        ] as const) {
            expect(financeSettlementMessages({amount, isPaid} as components['schemas']['FinanceShare']), `${amount}/${isPaid}`)
                .toEqual({action, confirmation, notice});
        }
    });
});

describe('shared Finance pagination', () => {
    it('slices large projections and clamps refreshes without a component or network lifetime', async () => {
        const scope = effectScope();
        try {
            const rows = ref(Array.from({length: 180}, (_, id) => ({id})));
            const size = ref(100);
            const pagination = scope.run(() => useFinancePagination(() => rows.value, size))!;
            expect(pagination.pages.value).toBe(2);
            expect(pagination.visible.value.map(row => row.id)).toEqual(rows.value.slice(0, 100).map(row => row.id));
            pagination.page.value = 1;
            expect(pagination.visible.value.map(row => row.id)).toEqual(rows.value.slice(100).map(row => row.id));
            expect(pagination.visible.value).toHaveLength(80);

            rows.value = rows.value.slice(0, 25);
            await nextTick();
            expect(pagination.page.value).toBe(0);
            expect(pagination.pages.value).toBe(1);
            expect(pagination.visible.value).toHaveLength(25);
            rows.value = [];
            await nextTick();
            expect(pagination.page.value).toBe(0);
            expect(pagination.pages.value).toBe(1);
            expect(pagination.visible.value).toEqual([]);
        } finally {
            scope.stop();
        }
    });
});

describe('finance decimal transport preserves existing business inputs', () => {
    it.each(['calculation', 'settlement', 'retraction'] as const)('explains an invalid generated %s field before any request', async kind => {
        const request = vi.fn(async () => new Response('{}'));
        const api = new FinanceApi(new FrontendApi(() => true, vi.fn(), request));
        const scope = {context: null, csrfToken: null, epoch: 0, locale: 'en'};

        // These malformed internal drafts exercise the actual generated gates;
        // no request, validator or feature transport is replaced by the test.
        const result = kind === 'calculation'
            ? api.calculate('event', 'pool', {expectedRevision: -1, sendEmails: false}, false, scope)
            : kind === 'settlement'
                ? api.settlement('event', 'pool', 'share', {isPaid: 'yes' as unknown as boolean}, scope)
                : api.retract('event', 'pool', 'invoice', -1, scope);
        const error = await result.catch(failure => failure);
        expect(error).toBeInstanceOf(InvalidInputError);
        expect(request).not.toHaveBeenCalled();
        expect(error.diagnostic).toMatchObject({field: {label: kind === 'settlement'
                    ? 'validation.fields.settlementStatus' : 'validation.fields.revision'}, rule: kind === 'settlement' ? 'type' : 'minimum'});
        for (const locale of ['en', 'de']) {
            const messages = createTranslator(locale);
            const explanation = formatInputDiagnostic(messages, error.diagnostic!);
            expect(explanation).toContain(messages.t(error.diagnostic!.field.label));
            expect(explanation).not.toContain('submitted values');
            expect(explanation).not.toContain('expectedRevision');
            expect(explanation).not.toContain('isPaid');
        }
    });

    it('retains amount precision while normalizing only transport spelling', () => {
        const validate = contractValidator('FinanceInvoiceInput');
        for (const [draft, expected] of [
            ['0013.5000', '13.5'], ['0.00123', '0.00123'], ['1.234567890123456789', '1.234567890123456789'],
            ['1.2345e-3', '0.0012345'], ['1e3', '1000'],
        ]) {
            const amount = financeDecimal(draft!);
            expect(amount).toBe(expected);
            expect(validate({amount})).toBe(true);
        }

        // JSON numbers are the superseded wire representation, not a second
        // accepted API shape. Semantic invoice validation still belongs server-side.
        expect(validate({amount: 13.5})).toBe(false);
        expect(financeDecimal('0e999', 4)).toBe('0.0000');
        expect(financeDecimal('1' + '0'.repeat(400) + 'e-400', 4)).toBe('1.0000');
        expect(financeDecimal('1e-999', 4)).toBe('0.0000');
    });

    it('uses four-place factor strings without rounding an invalid factor into acceptance', () => {
        const validate = contractValidator('FinanceAssignmentsInput');
        const input = {isDefault: false, assignAll: false, subtractPersonalInvoices: true,
            registrations: ['7'], exemptions: [], participantFactors: {'7': financeDecimal('002.5000', 4)}};
        expect(input.participantFactors['7']).toBe('2.5000');
        expect(financeDecimal('0', 4)).toBe('0.0000');
        expect(validate(input)).toBe(true);
        expect(validate({...input, participantFactors: {'7': financeDecimal('0', 4)}})).toBe(true);
        expect(validate({...input, participantFactors: {'7': financeDecimal('1.00001', 4)}})).toBe(false);
        expect(validate({...input, registrations: [7]})).toBe(false);
        expect(validate({...input, participantFactors: {'7': 2.5}})).toBe(false);
    });

    it('preserves significant digits after long interior zero runs without rounding factors', () => {

        // A finite amount may have far more precision than JavaScript numbers.
        // Transport keeps that exact spelling, including the final nonzero digit.
        const draft = '1.' + '0'.repeat(30_000) + '1';
        expect(financeDecimal(draft + '000')).toBe(draft);
        expect(financeDecimal(draft + '000', 4)).toBe(draft);

        // Normalization must not turn excessive factor precision into acceptance.
        const validate = contractValidator('FinanceAssignmentsInput');
        expect(validate({isDefault: false, assignAll: false, subtractPersonalInvoices: true,
            registrations: ['7'], exemptions: [], participantFactors: {'7': financeDecimal(draft, 4)}})).toBe(false);
    });

    it('requires reviewed calculation evidence while retaining the existing settlement and optional-output contracts', () => {
        const calculation = contractValidator('FinanceCalculationInput');
        expect(calculation({expectedRevision: 7, sendEmails: false})).toBe(true);
        expect(calculation({sendEmails: false})).toBe(false);
        expect(calculation({expectedRevision: 7})).toBe(false);
        expect(calculation({expectedRevision: '7', sendEmails: true})).toBe(false);

        // Payment confirmation is a browser interaction, not a replacement financial revision protocol.
        const settlement = contractValidator('FinanceSettlementInput');
        expect(settlement({isPaid: true})).toBe(true);
        expect(settlement({isPaid: false})).toBe(true);
        expect(settlement({isPaid: 'true'})).toBe(false);
        expect(settlement({isPaid: true, expectedRevision: 7})).toBe(false);
        expect(operationContract('rollbackEventFinancePool').requestSchema).toBeNull();
        expect(operationContract('notifyEventFinancePool').requestSchema).toBeNull();
        for (const operation of ['closeEventFinancePool', 'recalculateEventFinancePool', 'settleEventFinanceShare',
            'rollbackEventFinancePool', 'notifyEventFinancePool'] as const) {
            expect(operationContract(operation).policy.retryPolicy).toBe('reconcile-only');
        }
    });
});

const preview: components['schemas']['FinancePreview'] = {revision: 7, roundUpShares: true,
    calculation: {title: 'Factual saved basis', sections: [{key: 'basis', title: 'Saved cost', metrics: [{label: 'Invoice total', value: '10.00'}]}]},
    exampleCalculation: {title: 'Anonymous example', sections: []},
    columns: [{key: 'baseShareAmount', label: 'Base'}, {key: 'shareAmount', label: 'Balance'}],
    shares: [{registrationId: '7', payerName: '<Reviewed payer>', baseShareAmount: '10.00', extraAmount: '0.00',
        invoiceCreditAmount: '0.00', paymentCreditAmount: '0.00', shareAmount: '10.00', calculatedAmount: '10.00',
        isPaid: false, notes: ['<Original audit note>'], statusLabel: 'Payment due'}],
    totals: {invoiceAmount: '10.00', redistributedAmount: '0.00', distributableAmount: '10.00', allocatedBaseAmount: '10.00',
        roundingDifference: '0.00', adjustmentAmount: '0.00', grossAmount: '10.00', invoiceCreditAmount: '0.00',
        expectedNetAmount: '10.00', calculatedAmount: '10.00', paymentCreditAmount: '0.00', outstandingAmount: '10.00', creditAmount: '0.00'}};

describe('Finance preview response admission', () => {
    it('rejects malformed decimal evidence through the actual adapter without delivering a calculation', async () => {
        let response = preview;
        const request = vi.fn(async (_input: RequestInfo | URL) => new Response(JSON.stringify(response),
            {status: 200, headers: {'Content-Type': 'application/json'}}));
        const api = new FinanceApi(new FrontendApi(() => true, () => {}, request));
        const scope = {context: null, csrfToken: null, epoch: 0, locale: 'en'};
        await expect(api.preview('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', scope))
            .resolves.toMatchObject({shares: [{shareAmount: '10.00'}]});
        response = {...preview, shares: [{...preview.shares[0], shareAmount: 'not-money'}]};
        await expect(api.preview('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', scope))
            .rejects.toBeInstanceOf(UnconfirmedResponseError);
        expect(request).toHaveBeenCalledTimes(2);
        expect(request.mock.calls.every(([input]) => (input as Request).method !== 'POST')).toBe(true);
    });
});
