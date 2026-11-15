/**
 * Exercises finance's actual saved-share presenters, calculation disclosures, applied-coverage readers and localized
 * wording.
 * Independent saved numeric snapshots distinguish current pool costs from frozen contributions, payment/invoice
 * credits, pending takeovers and retained settlement history.
 * Anonymous examples must select only eligible supplied payers and conceal real names; personal disclosures retain
 * actual own/covered arithmetic while global overviews expose figures only.
 * Cases cover signed amounts, unavailable legacy evidence, cancellation of gross adjustment categories, zero/exempt
 * weights and request-local language without mutating inputs or recalculating persisted balances.
 * These pure presentation witnesses neither execute distribution nor prove database/HTTP/PDF delivery.
 */

import {describe, expect, it} from 'vitest';
import {
    formatInvoiceMoney, invoiceAdjustmentRows, invoiceCalculationLines, invoicePayerCalculation,
    invoiceBalanceCaption, invoicePoolCalculation, invoicePoolCalculationBreakdown, invoicePoolSummary,
    invoiceSettlementRows, invoiceShareColumns, invoiceShareComponents, presentInvoiceShare, sumInvoiceAdjustments,
    invoiceSettledShareNotice,
} from '../../src/backend/modules/invoice/reading/presentation';
import {getInvoiceCatalog, invoiceText} from '../../src/backend/modules/invoice/wording';
import {createTranslator} from '../../src/common/localization/translator';
import type {MessageKey, MessageParameters} from '../../src/types/shared/LocalizationTypes';
import type {InvoiceTextFormatter, InvoiceAdjustmentInput, InvoiceCalculationExplanation, InvoiceCalculationShare, InvoicePoolSummaryInput, InvoiceAppliedTakeoversInput, InvoiceCalculationOverview} from '../../src/types/server/InvoicePoolTypes';
import {
    invoiceAppliedTakeovers, invoiceHasPendingTakeovers, invoiceHasAppliedTakeoverEvidence,
} from '../../src/backend/modules/invoice/calculation/coverage';

/**
 * Require the global overview's exact figures-only shape at every nested section and metric.
 * Check title/sections, key/title/metrics and label/value fields rather than trusting a renderer to ignore added
 * explanation fields.
 * Require each section to contain metrics with string-valued labels and values; exact field checks prevent added
 * prose/formula fields without asserting that each string itself is nonempty.
 */
function expectFiguresOnly(overview: InvoiceCalculationOverview): void {
    expect(Object.keys(overview).sort()).toEqual(['sections', 'title']);

    // Reject explanatory fields even if a renderer currently ignores them; every consumer shares this boundary.
    for (const section of overview.sections) {
        expect(Object.keys(section).sort()).toEqual(['key', 'metrics', 'title']);
        expect(section.metrics.length).toBeGreaterThan(0);
        for (const metric of section.metrics) {
            expect(Object.keys(metric).sort()).toEqual(['label', 'value']);
            expect(typeof metric.label).toBe('string');
            expect(typeof metric.value).toBe('string');
        }
    }
}

/**
 * Supply a fresh saved NIGHTS calculation snapshot with two independently named contribution rows.
 * The fixed 6/8 and 2/8 weights, numeric denominators and rounded base shares are explicit inputs for presenter
 * assertions.
 * The helper neither invokes the calculator nor derives expected output from the presenter being tested.
 */
function calculationExplanation(): InvoiceCalculationExplanation {
    return {
        version: 1, distributionMethod: 'NIGHTS', roundUpShares: true,
        invoiceAmount: 100, redistributedAmount: 0, distributableAmount: 100,
        assignedParticipants: 2, exemptParticipants: 0, attendanceUnits: 5, eligibleAttendanceUnits: 5,
        effectiveWeight: 8, weightDenominator: '80000',
        contributions: [
            {registrationId: 1, payerRegistrationId: 1, name: 'Private payer name', attendanceWeight: 3,
                factor: 2, isExempt: false, effectiveWeight: 6, weightNumerator: '60000', baseShareAmount: 75},
            {registrationId: 2, payerRegistrationId: 2, name: 'Another private name', attendanceWeight: 2,
                factor: 1, isExempt: false, effectiveWeight: 2, weightNumerator: '20000', baseShareAmount: 25},
        ],
    };
}

/**
 * Create the ordinary first payer's explicit saved balance and component fields.
 * Apply shallow overrides last so each case controls credits, registration, payment status or signed balance
 * independently.
 * Do not recompute the balance from components; reconciliation and legacy presentation behavior remain observable.
 */
function calculationShare(overrides: Partial<InvoiceCalculationShare> = {}): InvoiceCalculationShare {
    return {registrationId: 1, baseShareAmount: 75, extraAmount: 0, invoiceCreditAmount: 0,
        paymentCreditAmount: 0, shareAmount: 75, ...overrides};
}

/**
 * Derive a fresh two-payer saved snapshot with default factors for example-selection cases.
 * Replace the first weighted contribution and aggregate denominator, then set the second saved base for a 3/5 and 2/5
 * split.
 * Return local input so each case can introduce one feature without inheriting a nondefault factor from the baseline
 * fixture.
 */
function ordinaryCalculationExplanation(): InvoiceCalculationExplanation {
    const explanation = calculationExplanation();

    // Replace the aggregate weighted denominator with the ordinary five-night divisor.
    explanation.effectiveWeight = 5;
    explanation.weightDenominator = '50000';

    // Keep both saved contribution bases coherent with default factors and the explicit 3/5 and 2/5 split.
    Object.assign(explanation.contributions[0], {factor: 1, effectiveWeight: 3,
        weightNumerator: '30000', baseShareAmount: 60});
    explanation.contributions[1].baseShareAmount = 40;

    return explanation;
}

/**
 * Compare saved-share captions, settlement state and locale-specific wording at finance presentation boundaries.
 * Cases supply independent role/status labels and immutable numeric inputs to expose sign or language leakage.
 * No persistence, distribution execution or actual renderer is involved in these pure projections.
 */
describe('invoice presentation', () => {

    /**
     * Pass an explicit German finance formatter to a saved personal calculation containing a markup-like name.
     * Require translated nested wording and unchanged numeric components while retaining the name as raw text.
     * Compare cloned inputs and a later default-language call to detect mutation or translator leakage.
     */
    it('localizes one saved explanation per call without changing names, amounts or default output', () => {

        // Keep a markup-like saved identity and an untouched English result as independent localization witnesses.
        const explanation = calculationExplanation();
        explanation.contributions[0]!.name = 'Participant A <saved name>';
        const share = calculationShare();
        const before = structuredClone({explanation, share});
        const english = invoicePayerCalculation(explanation, share);
        const messages = createTranslator('de');

        /**
         * Translate the supplied finance message key and parameters through this case's actual German translator.
         * Adapt the feature-local key to the shared finance namespace without changing values, names or numeric
         * amounts.
         * The formatter is passed explicitly so independent assertions can compare localized output with unchanged
         * English defaults.
         */
        const text: InvoiceTextFormatter = (key, parameters = {}) => messages.t(`finance.${key}` as MessageKey,
            parameters as MessageParameters[MessageKey]);

        // The request-local formatter reaches nested terms and shared settlement
        // labels, while user-authored data remains uninterpreted raw text. Escaping belongs to the eventual renderer.
        const german = invoicePayerCalculation(explanation, share, undefined, text);
        expect(german.title).toBe('Berechnungserklärung');
        expect(JSON.stringify(german)).toContain('Grundanteil für Participant A <saved name>');
        expect(JSON.stringify(german)).toContain('Auf Cent aufgerundet.');
        expect(german.sections.find(section => section.key === 'balance')?.formula?.result.value).toBe('75.00');
        expect(invoiceBalanceCaption(share, 'participant', text)).toBe('Zu zahlender Betrag');
        expect(presentInvoiceShare({baseShareAmount: 75, extraAmount: 0, invoiceCreditAmount: 0,
            shareAmount: 75, isPaid: true}, text).statusLabel).toBe('Bezahlt');

        // Language changes must preserve component amounts, saved inputs and later default-language output.
        expect(invoiceShareComponents(share, explanation, undefined, text).map(row => row.amount))
            .toEqual(invoiceShareComponents(share, explanation).map(row => row.amount));
        expect({explanation, share}).toEqual(before);
        expect(invoicePayerCalculation(explanation, share)).toEqual(english);
    });

    /**
     * Use scenario.shareAmount and scenario.isPaid as the complete caption input for each saved payment state.
     * Compare organizer and participant captions with the independently specified role wording in that scenario.
     * Keep the original fields unchanged; this caption check does not reconstruct gross costs or payment history.
     */
    it.each([{shareAmount: 25, isPaid: false, organizer: 'Amount to collect', participant: 'Amount to pay'},
        {shareAmount: -25, isPaid: false, organizer: 'Amount to pay out', participant: 'Refund to receive'},
        {shareAmount: '25.00', isPaid: 1, organizer: 'Already settled', participant: 'Already settled'},
        {shareAmount: 0, isPaid: false, organizer: 'No payment due', participant: 'No payment due'},
        {shareAmount: 0, isPaid: true, organizer: 'Already settled', participant: 'Already settled'}])('describes saved balance $shareAmount with settlement=$isPaid from each viewer role', (scenario) => {
        const share = {shareAmount: scenario.shareAmount, isPaid: scenario.isPaid};
        const before = structuredClone(share);

        // Only these two saved fields are required; no gross or remaining total is reconstructed for a caption.
        expect(invoiceBalanceCaption(share, 'organizer')).toBe(scenario.organizer);
        expect(invoiceBalanceCaption(share, 'participant')).toBe(scenario.participant);
        expect(share).toEqual(before);
    });

    /**
     * Build a saved share from balance and isPaid, with a fixed base and an explicit carried-credit remainder.
     * Require the expected status/action strings and distinguish original balance from settled and remaining amounts.
     * The status and action parameters are independent expectations, and the saved share must remain unchanged.
     */
    it.each([
        [25, false, 'Payment due', 'Record payment'],
        [-25, false, 'Refund due', 'Record refund'],
        [25, true, 'Paid', 'Undo payment'],
        [-25, true, 'Refunded', 'Undo refund'],
        [0, false, 'No payment', 'Record payment'],
    ] as const)('keeps calculated balance %s visible with paid=%s', (balance, isPaid, status, action) => {

        // Keep the original base fixed while expressing the supplied signed balance through an explicit carried credit.
        const share = {baseShareAmount: 75, extraAmount: 0, invoiceCreditAmount: 0,
            paymentCreditAmount: 75 - balance, shareAmount: balance, isPaid};
        const before = structuredClone(share);
        const result = presentInvoiceShare(share);

        // Check saved, settled and remaining amounts separately before comparing the independent action/status wording.
        expect(result.originalBalance).toBe(balance);
        expect(result.calculatedAmount).toBe(75);
        expect(result.settledAmount).toBe(isPaid ? balance : 0);
        expect(result.remainingAmount).toBe(isPaid ? 0 : balance);
        expect(result.statusLabel).toBe(status);
        expect(result.actionLabel).toBe(action);
        expect(share).toEqual(before);
    });

    /**
     * Format a large negative refund, numeric negative zero and a tiny negative amount rounded to cents.
     * Keep the refund sign and exact decimal precision while requiring both zero representations to display 0.00.
     * This pure formatting boundary does not infer whether any refund was recorded or remains payable.
     */
    it('preserves signed refunds and normalizes negative zero', () => {
        expect(formatInvoiceMoney(-99999999.99)).toBe('-99999999.99');
        expect(formatInvoiceMoney(-0)).toBe('0.00');
        expect(formatInvoiceMoney(-0.001)).toBe('0.00');
    });
});

/**
 * Inspect adaptive component columns and adjustment rows across ordinary, retained-credit and historical inputs.
 * Explicit signed categories distinguish used gross features from their net totals and unavailable provenance.
 * Cases call the real presentation functions while preserving saved source data and balance authority.
 */
describe('adaptive invoice amounts', () => {

    /**
     * Supply positive and negative adjustments in both redistribution modes, mixing decimal strings and numbers.
     * Require four independently signed gross categories even though each mode has a zero net total.
     * Compare row construction from totals and original inputs, then require the adjustment inputs to remain intact.
     */
    it('keeps redistributed and on-top surcharges and rebates distinct when their net totals cancel', () => {

        // Retain both signs in each mode so a zero net cannot hide used adjustment categories.
        const adjustments: InvoiceAdjustmentInput[] = [
            {registrationId: 1, amount: '10.00', subtractFromPool: true},
            {registrationId: 2, amount: -10, subtractFromPool: true},
            {registrationId: 1, amount: 5, subtractFromPool: false},
            {registrationId: 2, amount: '-5.00', subtractFromPool: false},
        ];
        const before = structuredClone(adjustments);
        const totals = sumInvoiceAdjustments(adjustments);

        // Compare literal gross totals and both row-input adapters, then require the original adjustments unchanged.
        expect(totals).toEqual({redistributedSurcharges: 10, redistributedRebates: -10,
            additionalSurcharges: 5, additionalRebates: -5});
        expect(invoiceAdjustmentRows(totals)).toEqual(invoiceAdjustmentRows(adjustments));
        expect(invoiceAdjustmentRows(totals).map(row => [row.key, row.amount])).toEqual([
            ['redistributedSurcharges', 10], ['redistributedRebates', -10],
            ['additionalSurcharges', 5], ['additionalRebates', -5],
        ]);
        expect(adjustments).toEqual(before);
    });

    /**
     * Supply only one on-top decimal-string rebate and inspect the actual adaptive adjustment rows.
     * Require its signed -2.50 amount under the rebate key and omit all unused surcharge/redistribution categories.
     * An explicitly empty adjustment list must yield no rows rather than default zero-valued categories.
     */
    it('omits unused adjustment categories while retaining signed rebate totals', () => {
        const rows = invoiceAdjustmentRows([{registrationId: 1, amount: '-2.50', subtractFromPool: false}]);

        // Only the used on-top rebate may appear; an explicitly empty source has no adjustment rows.
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({key: 'additionalRebates', amount: -2.5});
        expect(invoiceAdjustmentRows([])).toEqual([]);
    });

    /**
     * Compare column selection for an ordinary saved share, a former payer with only a carried credit, and no shares.
     * Require only used components while always retaining the calculated-balance column in each explicit key list.
     * The refund-only fixture must not gain a base-share column from its historical credit.
     */
    it('selects financial columns from the actual shares and keeps the calculated balance for credit-only payers', () => {
        const simple = invoiceShareColumns([calculationShare()]);
        expect(simple.map(column => column.key)).toEqual(['baseShareAmount', 'shareAmount']);

        // A former payer with no base still needs its carried credit and signed calculated-balance columns.
        const refund = invoiceShareColumns([calculationShare({baseShareAmount: 0, paymentCreditAmount: 25, shareAmount: -25})]);
        expect(refund.map(column => column.key)).toEqual(['paymentCreditAmount', 'shareAmount']);

        // Even an empty payer set retains the balance-column definition.
        expect(invoiceShareColumns([]).map(column => column.key)).toEqual(['shareAmount']);
    });

    /**
     * Combine an ordinary payer with a second payer using every optional component as decimal strings.
     * Require the ordered union of their used base, adjustment, invoice-credit and payment-credit columns.
     * Column discovery must consider all supplied shares rather than just the first payer or numeric-only fields.
     */
    it('retains a component column whenever any saved payer uses it, including decimal-string amounts', () => {
        const columns = invoiceShareColumns([
            calculationShare(),
            calculationShare({registrationId: 2, baseShareAmount: '25.00', extraAmount: '-5.00',
                invoiceCreditAmount: '10.00', paymentCreditAmount: '-15.00', shareAmount: '25.00'}),
        ]);

        // The component-rich second payer must widen the ordered columns despite decimal-string storage.
        expect(columns.map(column => column.key)).toEqual([
            'baseShareAmount', 'extraAmount', 'invoiceCreditAmount', 'paymentCreditAmount', 'shareAmount',
        ]);
    });

    /**
     * Check the ordinary component list before attributing a beneficiary contribution and its adjustments to one payer.
     * Include opposing redistributed/on-top categories in the payer breakdown even though their net balance is unchanged.
     * An unrelated registration adjustment must not enter the supplied payer contribution set.
     */
    it('attributes covered adjustments to their payer and keeps cancelling categories visible in the breakdown', () => {

        // First establish the ordinary input before introducing the richer saved state.
        {

            const components = invoiceShareComponents(calculationShare());
            expect(components.map(component => component.key)).toEqual(['baseShareAmount', 'shareAmount']);
            expect(components[0].amount).toBe(75);
        }

        // Reassign the beneficiary before supplying opposing own/covered adjustments and an unrelated exclusion witness.
        const explanation = calculationExplanation();
        explanation.contributions[1].payerRegistrationId = 1;
        const adjustments: InvoiceAdjustmentInput[] = [
            {registrationId: 1, amount: 10, subtractFromPool: true},
            {registrationId: 2, amount: -10, subtractFromPool: false},
            {registrationId: 99, amount: 50, subtractFromPool: false},
        ];

        // Read the real payer components and retain both categories despite their unchanged net balance.
        const components = invoiceShareComponents(calculationShare({baseShareAmount: 100, shareAmount: 100}), explanation, adjustments);
        expect(components.map(component => [component.key, component.amount])).toEqual([
            ['baseShareAmount', 100], ['redistributedSurcharges', 10], ['additionalRebates', -10], ['shareAmount', 100],
        ]);
    });

    /**
     * Present a saved net rebate without the historical source rows needed to identify its gross categories.
     * Retain the saved extraAmount between the fixed base and balance in the exact component sequence.
     * The presenter must not fabricate a redistributed or on-top classification from unavailable provenance.
     */
    it('uses the saved net adjustment when its historical category provenance is unavailable', () => {
        const components = invoiceShareComponents(calculationShare({extraAmount: -5, shareAmount: 70}), calculationExplanation());

        // Unavailable category provenance leaves the saved net rebate authoritative between base and balance.
        expect(components.map(component => [component.key, component.amount])).toEqual([
            ['baseShareAmount', 75], ['extraAmount', -5], ['shareAmount', 70],
        ]);
    });

    /**
     * Supply a saved -5 adjustment together with a contradictory +20 categorized source adjustment.
     * Require the saved net component and resulting 70 balance rather than replacing them with unreconciled categories.
     * This protects historical presentation when source rows no longer explain the saved calculation.
     */
    it('does not replace a saved adjustment with source categories whose amounts fail to reconcile', () => {
        const components = invoiceShareComponents(calculationShare({extraAmount: -5, shareAmount: 70}),
            calculationExplanation(), [{registrationId: 1, amount: 20, subtractFromPool: true}]);

        // Contradictory source categories cannot replace a saved amount that they fail to reconcile.
        expect(components.map(component => [component.key, component.amount])).toEqual([
            ['baseShareAmount', 75], ['extraAmount', -5], ['shareAmount', 70],
        ]);
    });
});

/**
 * Inspect the pool-wide optional anonymous worked example against fixed saved contributions and payer candidates.
 * Cases distinguish eligibility, covering relationships, feature ranking and deterministic ties before checking arithmetic.
 * Global context and missing/zero-weight evidence remain separate from any invented personal example.
 */
describe('shared invoice calculation explanation', () => {

    /**
     * Present the fixed 6/8 contribution snapshot and require one anonymous saved-payer example.
     * Check exact attendance, factor, divisor, rounded base and section order against literal expected terms.
     * Exclude real names and unused features, and require the explanation/share inputs to remain unchanged.
     */
    it('structures an anonymous example with saved attendance, factors, divisor and rounded base', () => {
        const explanation = calculationExplanation();
        const share = calculationShare();
        const before = structuredClone({explanation, share});

        // Project one anonymous worked example from the explicit saved contribution and supplied payer.
        const display = invoicePoolCalculation(explanation, [share]);
        expect(display.title).toBe('Example calculation');
        expect(display.description).toContain('example name');
        expect(display.sections.map(section => section.key)).toEqual(['costs', 'distribution-rule', 'base-1']);

        // Literal terms protect the 6/8 saved weighting and cent-rounding explanation.
        expect(display.sections.find(section => section.key === 'base-1')).toMatchObject({title: 'Base share for Participant A', formula: {
                terms: [
                    {label: 'Base to distribute', value: '100.00'},
                    {label: 'Nights stayed', value: '3', operator: '×'},
                    {label: 'Share factor', value: '2', operator: '×'},
                    {label: 'Total weight', value: '8', operator: '÷'},
                ],
                result: {label: 'Base share', value: '75.00'}, note: 'Rounded up to cents.',
            }});

        // Serialized disclosure must omit real identities and unused features without mutating the inputs.
        const text = JSON.stringify(display);
        expect(text).not.toContain('Private payer name');
        expect(text).not.toContain('Another private name');
        expect(text).not.toMatch(/surcharges|rebates|invoice credit|previously settled|covered|exempt/iu);
        expect({explanation, share}).toEqual(before);
    });

    /**
     * Restrict the supplied payer candidate list to registration 2 while retaining both saved contributions.
     * Require the 25.00 base example for that payer and omit registration 1 and its 75.00 amount.
     * The full contribution snapshot cannot expand the authorized example candidate set.
     */
    it('chooses an example only from the supplied saved payer set', () => {
        const display = invoicePoolCalculation(calculationExplanation(), [calculationShare({registrationId: 2,
            baseShareAmount: 25, shareAmount: 25})]);

        // Only the supplied second payer qualifies; the first contribution and its amount stay undisclosed.
        expect(display.sections.find(section => section.key === 'base-2')!.formula!.result.value).toBe('25.00');
        expect(display.sections.some(section => section.key === 'base-1')).toBe(false);
        expect(JSON.stringify(display)).not.toMatch(/75\.00|Private payer name|Another private name/u);
    });

    /**
     * Supply a former payer with only a carried settlement credit and no matching saved contribution.
     * Require pool costs and the distribution rule without borrowing another contribution for a personal example.
     * Neither the former negative balance nor another payer amount or real name may appear in this cost-only display.
     */
    it('does not substitute another payer contribution for a former payer with only a settlement credit', () => {
        const display = invoicePoolCalculation(calculationExplanation(), [calculationShare({registrationId: 99,
            baseShareAmount: 0, paymentCreditAmount: 15, shareAmount: -15})]);

        // A former payer without its own contribution leaves only pool cost/rule context.
        expect(display.sections.map(section => section.key)).toEqual(['costs', 'distribution-rule']);
        expect(display.description).toBe(invoiceText('poolCalculationCostExampleCaption'));

        // Check serialized output for both the unsupported personal credit and unrelated saved payer evidence.
        const text = JSON.stringify(display);
        expect(text).not.toContain('-15.00');
        expect(text).not.toContain('75.00');
        expect(text).not.toContain('25.00');
        expect(text).not.toContain('Private payer name');
        expect(text).not.toContain('Another private name');
    });

    /**
     * Add a saved fixed adjustment to the ordinary participant who also pays their own balance.
     * Require the same Participant A identity in its base and balance sections without introducing Payer A.
     * This distinguishes a participant paying for themselves from a payer covering another participant.
     */
    it('uses one example name for a participant who also pays their own balance', () => {
        const display = invoicePoolCalculation(calculationExplanation(), [calculationShare({extraAmount: 5, shareAmount: 80})]);

        // The own base and adjusted balance share one fictional participant identity.
        expect(display.sections.find(section => section.key === 'base-1')!.title).toBe('Base share for Participant A');
        expect(display.sections.find(section => section.key === 'balance')!.title).toContain('Participant A');
        expect(JSON.stringify(display)).not.toContain('Payer A');
    });

    /**
     * Assign both contributions to one supplied positive payer with a carried settlement credit.
     * Require one fictional base example, the two literal covered-base terms and an introduction counting one beneficiary.
     * Neither saved private name may leak through the selected covering example.
     */
    it('keeps takeover names fictional in the one worked pool example', () => {
        const explanation = calculationExplanation();
        explanation.contributions[1].payerRegistrationId = 1;

        // Project the single supplied covering payer from both saved contribution bases.
        const display = invoicePoolCalculation(explanation, [calculationShare({baseShareAmount: 100,
            paymentCreditAmount: 25, shareAmount: 75})]);

        // Coverage arithmetic stays explicit while the introduction and all personal names remain fictional.
        expect(display.sections.filter(section => section.key.startsWith('base-'))).toHaveLength(1);
        expect(display.sections.find(section => section.key === 'coverage')!.formula!.terms.map(term => term.value)).toEqual(['75.00', '25.00']);
        expect(display.sections.find(section => section.key === 'balance')!.title).toContain('Payer A');
        expect(display.description).toContain('Payer A is an example payer who covers 1 other participant.');
        expect(JSON.stringify(display)).not.toMatch(/Private payer name|Another private name/u);
    });

    /**
     * Convert the fixture to an equal split with default factors and two explicit 50.00 bases.
     * Require division by eligible participants without attendance/factor terms, and figures-only participant context.
     * Reject unused financial features and names rather than manufacturing complexity from the richer baseline.
     */
    it('omits attendance and factor steps unused by a plain equal-share pool', () => {
        const explanation = calculationExplanation();

        // Replace weighted attendance with coherent equal-participant counts, numerators and saved bases.
        explanation.distributionMethod = 'EQUAL';
        explanation.attendanceUnits = 2;
        explanation.eligibleAttendanceUnits = 2;
        explanation.effectiveWeight = 2;
        explanation.weightDenominator = '20000';
        for (const contribution of explanation.contributions) {
            contribution.attendanceWeight = 1;
            contribution.factor = 1;
            contribution.effectiveWeight = 1;
            contribution.weightNumerator = '10000';
            contribution.baseShareAmount = 50;
        }

        // The worked formula divides by participants, while global context reports only its applicable count.
        const display = invoicePoolCalculation(explanation, [calculationShare({baseShareAmount: 50, shareAmount: 50})]);
        expect(display.sections.find(section => section.key === 'base-1')!.formula!.terms).toEqual([
            {label: 'Base to distribute', value: '100.00'}, {label: 'Eligible participants', value: '2', operator: '÷'},
        ]);
        const context = invoicePoolCalculationBreakdown(explanation, []);
        expectFiguresOnly(context);
        expect(context.sections.find(section => section.key === 'attendance')!.metrics)
            .toEqual([{label: 'Participants', value: '2'}]);
        expect(JSON.stringify(display)).not.toMatch(/nights|days|share factor|surcharges|rebates|invoice credit|previously settled|exempt/iu);
    });

    /**
     * Mark the first contribution exempt and give the second all remaining eligible weight and base.
     * Require global attendance to retain total/exempt facts while the example divides only by eligible nights.
     * No default factor step or real participant name may be introduced into the anonymous explanation.
     */
    it('explains an actual exemption while keeping exempt attendance outside the base divisor', () => {
        const explanation = calculationExplanation();

        // Move all eligible weight and base to the nonexempt contribution without removing total attendance.
        explanation.exemptParticipants = 1;
        explanation.eligibleAttendanceUnits = 2;
        explanation.effectiveWeight = 2;
        explanation.weightDenominator = '20000';
        explanation.contributions[0].isExempt = true;
        explanation.contributions[0].effectiveWeight = 0;
        explanation.contributions[0].weightNumerator = '0';
        explanation.contributions[0].baseShareAmount = 0;
        explanation.contributions[1].baseShareAmount = 100;

        // Compare the actual global count family with the example eligible-only divisor.
        const display = invoicePoolCalculation(explanation, [calculationShare({baseShareAmount: 0, shareAmount: 0}),
        calculationShare({registrationId: 2, baseShareAmount: 100, shareAmount: 100})]);
        const context = invoicePoolCalculationBreakdown(explanation, []);
        expectFiguresOnly(context);
        expect(context.sections.find(section => section.key === 'attendance')!.metrics).toEqual([
            {label: 'Participants', value: '2'}, {label: 'Total nights', value: '5'},
            {label: 'Eligible nights', value: '2'}, {label: 'Exempt participants', value: '1'},
        ]);
        expect(display.sections.find(section => section.key === 'base-2')!.formula!.terms.at(-1))
            .toEqual({label: 'Eligible nights', value: '2', operator: '÷'});

        // Default factor wording and saved real names must remain absent.
        expect(JSON.stringify(display)).not.toMatch(/Share factor|Private payer name/u);
    });

    /**
     * Set the saved amount, divisor and every contribution weight/base to zero.
     * Require an explicit zero-weight explanation and figures-only totals without a personal base formula.
     * Reject NaN, Infinity and division-by-zero text rather than inferring a nonzero distribution.
     */
    it('does not divide by zero or invent a personal base example when no distribution weight remains', () => {
        const explanation = calculationExplanation();

        // Zero the aggregate divisor and all saved contribution weights/bases before projection.
        explanation.invoiceAmount = 0;
        explanation.distributableAmount = 0;
        explanation.effectiveWeight = 0;
        explanation.weightDenominator = '0';
        for (const contribution of explanation.contributions) {
            contribution.factor = 0;
            contribution.effectiveWeight = 0;
            contribution.weightNumerator = '0';
            contribution.baseShareAmount = 0;
        }

        // A zero-weight explanation replaces personal base arithmetic while preserving applicable global counts.
        const display = invoicePoolCalculation(explanation, [calculationShare({baseShareAmount: 0, shareAmount: 0})], []);
        expect(display.sections.map(section => section.key)).toEqual(['costs', 'distribution-rule', 'zero-weight']);
        const context = invoicePoolCalculationBreakdown(explanation, []);
        expectFiguresOnly(context);
        expect(context.sections.find(section => section.key === 'attendance')!.metrics).toEqual([
            {label: 'Participants', value: '2'}, {label: 'Total nights', value: '5'}, {label: 'Total weight', value: '0'},
        ]);
        expect(display.sections.find(section => section.key === 'zero-weight')!.description)
            .toBe('The total weight is zero, so no automatic base share is allocated.');

        // Inspect both outputs for invalid arithmetic and identity leakage.
        const text = JSON.stringify({context, display});
        expect(text).not.toMatch(/NaN|Infinity|\/\s*0|÷\s*0/u);
        expect(text).toContain('The total weight is zero, so no automatic base share is allocated.');
        expect(text).not.toContain('Private payer name');
    });

    /**
     * Pass the saved weighted snapshot through the compatibility adapter that returns ordered text lines.
     * Require global counts before the optional worked example and the literal 100 × 3 × 2 ÷ 8 equation.
     * Retain the rounding notice and omit both private names without recomputing the distribution.
     */
    it('retains global facts before the optional anonymous example in the compatibility text adapter', () => {
        const lines = invoiceCalculationLines(calculationExplanation(), [calculationShare()]);

        // Global saved facts precede the worked example in the compatibility line ordering.
        expect(lines[0]).toBe('Calculation breakdown');
        expect(lines).toContain('Participants: 2');
        expect(lines).toContain('Total nights: 5');
        expect(lines).toContain('Total weight: 8');
        expect(lines.indexOf('Total weight: 8')).toBeLessThan(lines.indexOf('Example calculation'));

        // Check the literal weighted equation and rounding note separately from name privacy.
        expect(lines).toContain('100.00 (Base to distribute) × 3 (Nights stayed) × 2 (Share factor) ÷ 8 (Total weight) = 75.00 (Base share)');
        expect(lines).toContain('Rounded up to cents.');
        expect(lines).not.toContain('Private payer name');
        expect(lines).not.toContain('Another private name');
    });

    /**
     * Offer a feature-rich covering payer and an ordinary standalone positive payer in the same saved candidate set.
     * Require the standalone payer example with no coverage section or covering-payer introduction.
     * This establishes eligibility priority before feature richness, independently of the richer payer amount.
     */
    it('prefers an ordinary payer over a covering payer with more calculation features', () => {
        const explanation = calculationExplanation();

        // Make the first payer cover an additional contribution and carry several optional financial features.
        explanation.contributions.push({...explanation.contributions[1], registrationId: 3, payerRegistrationId: 1,
            name: 'Private covered name', attendanceWeight: 1, effectiveWeight: 1, weightNumerator: '10000', baseShareAmount: 12.5});
        const display = invoicePoolCalculation(explanation, [
            calculationShare({baseShareAmount: 87.5, extraAmount: 5, invoiceCreditAmount: 10, paymentCreditAmount: 20, shareAmount: 62.5}),
            calculationShare({registrationId: 2, baseShareAmount: 25, shareAmount: 25}),
        ]);

        // Standalone eligibility takes priority over that richer covering example.
        expect(display.sections.find(section => section.key.startsWith('base-'))!.key).toBe('base-2');
        expect(display.sections.some(section => section.key === 'coverage')).toBe(false);
        expect(display.description).toBe(invoiceText('poolCalculationExampleCaption'));
        expect(JSON.stringify(display)).not.toMatch(/Private covered name|Private payer name|Payer A/u);
    });

    /**
     * Use scenario fields to add one factor, adjustment, invoice credit or prior-settlement feature to payer 2.
     * Keep saved weights/bases coherent for the factor variant and calculate fixture balances from explicit components.
     * Require payer 2 to supply the anonymous base example while excluding both saved private names.
     */
    it.each([
        {feature: 'nondefault factor', factor: 2, extraAmount: 0, invoiceCreditAmount: 0, paymentCreditAmount: 0},
        {feature: 'fixed adjustment', factor: 1, extraAmount: 5, invoiceCreditAmount: 0, paymentCreditAmount: 0},
        {feature: 'invoice credit', factor: 1, extraAmount: 0, invoiceCreditAmount: 5, paymentCreditAmount: 0},
        {feature: 'previous settlement credit', factor: 1, extraAmount: 0, invoiceCreditAmount: 0, paymentCreditAmount: 5},
    ])('selects the richer actual $feature among standalone positive payers', (scenario) => {
        const explanation = ordinaryCalculationExplanation();

        // For the factor scenario, update the saved aggregate denominator and both contribution bases coherently.
        if (scenario.factor !== 1) {
            explanation.effectiveWeight = 7;
            explanation.weightDenominator = '70000';
            explanation.contributions[0].baseShareAmount = 42.86;
            Object.assign(explanation.contributions[1], {factor: 2, effectiveWeight: 4,
                weightNumerator: '40000', baseShareAmount: 57.15});
        }

        // Build explicit saved payer components for the selected feature before asking the production selector.
        const base = explanation.contributions[1].baseShareAmount;
        const shares = [calculationShare({baseShareAmount: explanation.contributions[0].baseShareAmount,
            shareAmount: explanation.contributions[0].baseShareAmount}), calculationShare({registrationId: 2,
            baseShareAmount: base, extraAmount: scenario.extraAmount, invoiceCreditAmount: scenario.invoiceCreditAmount,
            paymentCreditAmount: scenario.paymentCreditAmount,
            shareAmount: base + scenario.extraAmount - scenario.invoiceCreditAmount - scenario.paymentCreditAmount})];
        const display = invoicePoolCalculation(explanation, shares);

        // The richer standalone payer wins without exposing either saved name.
        expect(display.sections.find(section => section.key.startsWith('base-'))!.key).toBe('base-2');
        expect(JSON.stringify(display)).not.toMatch(/Private payer name|Another private name/u);
    });

    /**
     * Give payer 2 opposing signed categories in both modes while leaving its net adjustment at zero.
     * Require that payer to win feature selection and expose every used gross category in the balance terms.
     * Compare cloned explanation, shares and adjustments to detect mutation during selection or projection.
     */
    it('counts cancelling signed adjustment categories as actual features instead of just their zero net', () => {
        const explanation = ordinaryCalculationExplanation();

        // Opposing gross adjustments give payer 2 actual features despite a zero net change.
        const adjustments: InvoiceAdjustmentInput[] = [
            {registrationId: 2, amount: 10, subtractFromPool: true},
            {registrationId: 2, amount: -10, subtractFromPool: true},
            {registrationId: 2, amount: 5, subtractFromPool: false},
            {registrationId: 2, amount: -5, subtractFromPool: false},
        ];
        const shares = [calculationShare({baseShareAmount: 60, shareAmount: 60}),
        calculationShare({registrationId: 2, baseShareAmount: 40, shareAmount: 40})];
        const before = structuredClone({explanation, shares, adjustments});

        // Require that candidate and all four balance categories, then compare the original input snapshot.
        const display = invoicePoolCalculation(explanation, shares, adjustments);
        expect(display.sections.find(section => section.key.startsWith('base-'))!.key).toBe('base-2');
        expect(display.sections.find(section => section.key === 'balance')!.formula!.terms.map(term => term.label)).toEqual([
            'Base share', 'Redistributed surcharges', 'Redistributed rebates', 'On-top surcharges', 'On-top rebates',
        ]);
        expect({explanation, shares, adjustments}).toEqual(before);
    });

    /**
     * Offer an own redistributed surcharge beside another payer with more on-top and credit features.
     * Require the surcharge payer to explain the shared 90.00 base and its later +10.00 personal addition.
     * Check the independent full total and require identical output after reversing both input arrays.
     */
    it('prefers an own redistributed surcharge over a richer on-top example with the same eligibility', () => {
        const explanation = ordinaryCalculationExplanation();

        // Reflect the own redistributed surcharge in the shared base and both saved weighted contributions.
        explanation.redistributedAmount = 10;
        explanation.distributableAmount = 90;
        explanation.contributions[0].baseShareAmount = 54;
        explanation.contributions[1].baseShareAmount = 36;

        // Contrast that payer with a richer on-top/credit candidate under the same eligibility.
        const adjustments: InvoiceAdjustmentInput[] = [
            {registrationId: 1, amount: 10, subtractFromPool: true},
            {registrationId: 2, amount: 5, subtractFromPool: false},
        ];
        const shares = [calculationShare({baseShareAmount: 54, extraAmount: 10, shareAmount: 64}),
        calculationShare({registrationId: 2, baseShareAmount: 36, extraAmount: 5,
            invoiceCreditAmount: 5, paymentCreditAmount: 5, shareAmount: 31})];
        const display = invoicePoolCalculation(explanation, shares, adjustments);

        // The own surcharge explains the shared-base deduction and its later addition to this participant.
        expect(display.sections.find(section => section.key.startsWith('base-'))!.key).toBe('base-1');
        expect(display.sections.find(section => section.key === 'base-1')!.formula!.terms[0])
            .toEqual({label: 'Base to distribute', value: '90.00'});
        expect(display.sections.find(section => section.key === 'balance')!.formula!.terms).toEqual([
            {label: 'Base share', value: '54.00'}, {label: 'Redistributed surcharges', value: '10.00', operator: '+'},
        ]);

        // The independent full total and reversed-array result protect cost scope and deterministic selection.
        expect(display.sections.find(section => section.key === 'on-top')!.formula!.result).toEqual({
            label: 'Full pool total', value: '105.00',
        });
        expect(JSON.stringify(display)).not.toMatch(/Private payer name|Another private name|rebates/iu);
        expect(invoicePoolCalculation(explanation, [...shares].reverse(), [...adjustments].reverse())).toEqual(display);
    });

    /**
     * Give the own-surcharge payer zero saved weight while leaving the other payer eligible with positive weight.
     * Require the second payer base example despite the first payer having the preferred adjustment category.
     * Positive distribution weight takes priority before the own-surcharge preference; a zero-weight fallback can still qualify.
     */
    it('keeps positive distribution weight ahead of the own redistributed-surcharge preference', () => {
        const explanation = ordinaryCalculationExplanation();

        // Keep the own surcharge but remove its payer positive weight, leaving the other contribution eligible.
        explanation.redistributedAmount = 10;
        explanation.distributableAmount = 90;
        explanation.effectiveWeight = 2;
        explanation.weightDenominator = '20000';
        Object.assign(explanation.contributions[0], {factor: 0, effectiveWeight: 0, weightNumerator: '0', baseShareAmount: 0});
        explanation.contributions[1].baseShareAmount = 90;
        const adjustments: InvoiceAdjustmentInput[] = [
            {registrationId: 1, amount: 10, subtractFromPool: true},
            {registrationId: 2, amount: 5, subtractFromPool: false},
        ];

        // The selector must prefer positive weight before considering the own-surcharge advantage.
        const display = invoicePoolCalculation(explanation, [
            calculationShare({baseShareAmount: 0, extraAmount: 10, shareAmount: 10}),
            calculationShare({registrationId: 2, baseShareAmount: 90, extraAmount: 5, shareAmount: 95}),
        ], adjustments);
        expect(display.sections.find(section => section.key.startsWith('base-'))!.key).toBe('base-2');
    });

    /**
     * Create equally featured standalone payers, then reverse saved arrays and replace their private names.
     * Require identical anonymous output and the lower saved registration as the selected base example.
     * Array order and current profile wording must not become hidden feature tie breakers.
     */
    it('breaks feature ties by saved registration independently of array order and profile names', () => {
        const explanation = ordinaryCalculationExplanation();
        const shares = [calculationShare({baseShareAmount: 60, shareAmount: 60}),
        calculationShare({registrationId: 2, baseShareAmount: 40, shareAmount: 40})];

        // Capture the expected selection before reversing contribution order and replacing private display names.
        const expected = invoicePoolCalculation(explanation, shares);
        const reordered = structuredClone(explanation);
        reordered.contributions.reverse();
        reordered.contributions[0].name = 'Changed current profile';
        reordered.contributions[1].name = 'Another current profile';

        // Neither array order nor current names may change the lower-registration tie result.
        expect(invoicePoolCalculation(reordered, [...shares].reverse())).toEqual(expected);
        expect(expected.sections.find(section => section.key.startsWith('base-'))!.key).toBe('base-1');
    });

    /**
     * Supply richer exempt, covered and nonpositive payers alongside one eligible standalone payer.
     * Require registration 2 to supply the example and omit the coverage section and all disallowed identities.
     * Feature richness must not revive exempt, covered or nonpositive-balance candidates excluded by the saved evidence.
     */
    it('excludes exempt, covered and nonpositive payers even when they have richer features', () => {
        const explanation = calculationExplanation();

        // Offer richer exempt, covered and nonpositive candidates beside the admissible second payer.
        explanation.contributions.push({...explanation.contributions[0], registrationId: 3, payerRegistrationId: 3,
            name: 'Exempt name', isExempt: true, effectiveWeight: 0, weightNumerator: '0', baseShareAmount: 0},
            {...explanation.contributions[0], registrationId: 4, payerRegistrationId: 1, name: 'Covered name'});
        const display = invoicePoolCalculation(explanation, [
            calculationShare({extraAmount: 50, invoiceCreditAmount: 75, paymentCreditAmount: 55, shareAmount: -5}),
            calculationShare({registrationId: 3, baseShareAmount: 0, extraAmount: 5, shareAmount: 5}),
            calculationShare({registrationId: 4, extraAmount: 10, shareAmount: 85}),
            calculationShare({registrationId: 2, baseShareAmount: 25, shareAmount: 25}),
        ]);

        // Actual exclusion reasons outweigh financial features and suppress unrelated identities/coverage.
        expect(display.sections.find(section => section.key.startsWith('base-'))!.key).toBe('base-2');
        expect(display.sections.some(section => section.key === 'coverage')).toBe(false);
        expect(JSON.stringify(display)).not.toMatch(/Exempt name|Covered name|Private payer name/u);
    });

    /**
     * Give a nonexempt zero-weight payer a positive fixed balance with no distributable base.
     * Require factual zero-weight text, no base formula and an explicit 5.00 balance result.
     * Exclude division operators and other participant identities rather than inventing attendance arithmetic.
     */
    it('uses a nonexempt zero-weight positive fixed balance as a factual fallback without dividing', () => {
        const explanation = calculationExplanation();

        // Remove the own contribution weight while retaining a positive fixed saved balance.
        Object.assign(explanation.contributions[0], {factor: 0, effectiveWeight: 0, weightNumerator: '0', baseShareAmount: 0});
        const display = invoicePoolCalculation(explanation, [calculationShare({baseShareAmount: 0, extraAmount: 5, shareAmount: 5})]);

        // Require factual zero-weight base information and a balance result without a divisor.
        const base = display.sections.find(section => section.key === 'base-1')!;
        expect(base.formula).toBeUndefined();
        expect(base.description).toContain('no positive distribution weight');
        expect(display.sections.find(section => section.key === 'balance')!.formula!.result.value).toBe('5.00');
        expect(JSON.stringify(display)).not.toMatch(/Private payer name|Another private name|"operator":"÷"/u);
    });

    /**
     * Make one payer cover two other contributions, including an exempt beneficiary with a zero base.
     * Require the introduction to count both other beneficiaries and remain stable after reversing contributions.
     * The payer itself is excluded from that count, and all saved names remain anonymous.
     */
    it('counts only other beneficiaries in the covering example introduction and keeps their order stable', () => {
        const explanation = calculationExplanation();

        // Include both ordinary and exempt beneficiaries under one payer so zero bases still affect the count.
        explanation.contributions[1].payerRegistrationId = 1;
        explanation.contributions.push({...explanation.contributions[1], registrationId: 3, name: 'Private third name',
            isExempt: true, effectiveWeight: 0, weightNumerator: '0', baseShareAmount: 0});
        const shares = [calculationShare({baseShareAmount: 100, paymentCreditAmount: 25, shareAmount: 75})];
        const expected = invoicePoolCalculation(explanation, shares);
        expect(expected.description).toContain('covers 2 other participants.');

        // Reversing saved contributions must preserve the other-beneficiary introduction and fictional identities.
        const reordered = structuredClone(explanation);
        reordered.contributions.reverse();
        expect(invoicePoolCalculation(reordered, shares)).toEqual(expected);
        expect(JSON.stringify(expected)).not.toMatch(/Private payer name|Another private name|Private third name/u);
    });

    /**
     * Present zero and negative saved payer balances separately through the same pool-explanation boundary.
     * Require only cost and distribution-rule sections with the cost-only caption for both explicit balances.
     * Do not generate a participant identity, positive base example or personal balance section.
     */
    it("does not manufacture payment examples from zero or negative saved balances", () => {

        // Exercise each nonpositive saved balance against the same available contribution evidence.
        for (const balance of [0, -10]) {

            const display = invoicePoolCalculation(calculationExplanation(), [calculationShare({shareAmount: balance})]);
            expect(display.sections.map(section => section.key)).toEqual(['costs', 'distribution-rule']);
            expect(display.description).toBe(invoiceText('poolCalculationCostExampleCaption'));
            expect(JSON.stringify(display)).not.toMatch(/Participant A|Payer A|75\.00|"key":"balance"/u);
        }
    });
});

/**
 * Inspect complete personal calculation disclosures for actual saved payers and their covered beneficiaries.
 * Literal saved bases, credits, signed balances and identities define the expected scope of each explanation.
 * Exempt, zero-weight and legacy variants must retain supported facts without borrowing another payer evidence.
 */
describe('concrete payer calculation explanation', () => {

    /**
     * Give only the second participant an on-top surcharge and compare both actual personal explanations.
     * Keep the first personal balance free of unrelated totals while showing the second own +5.00 term and 45.00 result.
     * Neither personal projection may introduce the pool-wide on-top section or another payer identity.
     */
    it('omits unrelated global on-top totals while keeping actual personal base and payer components', () => {
        const explanation = ordinaryCalculationExplanation();

        // Only payer 2 has an on-top cost; first inspect payer 1 for unrelated totals or identities.
        const adjustments: InvoiceAdjustmentInput[] = [{registrationId: 2, amount: 5, subtractFromPool: false}];
        const first = calculationShare({baseShareAmount: 60, shareAmount: 60});
        const personal = invoicePayerCalculation(explanation, first, adjustments);
        expect(personal.sections.map(section => section.key)).toEqual(['costs', 'attendance', 'base-1', 'balance']);
        expect(JSON.stringify(personal)).not.toMatch(/Full pool total|On-top|5\.00|Another private name/u);
        expect(personal.sections.find(section => section.key === 'costs')).toMatchObject({
            metrics: [{label: 'Base to distribute', value: '100.00'}],
        });
        expect(personal.sections.find(section => section.key === 'costs')!.formula).toBeUndefined();
        expect(personal.sections.find(section => section.key === 'balance')!.formula!.result.value).toBe('60.00');


        // Inspect the actual surcharge payer separately and require its own +5.00 term and 45.00 result.
        const second = invoicePayerCalculation(explanation, calculationShare({registrationId: 2,
            baseShareAmount: 40, extraAmount: 5, shareAmount: 45}), adjustments);
        const balance = second.sections.find(section => section.key === 'balance')!;
        expect(second.sections.some(section => section.key === 'on-top')).toBe(false);
        expect(balance.description).toBe(invoiceText('payerOnTopSurchargeExplanation'));
        expect(balance.formula!.terms).toEqual([
            {label: 'Base share', value: '40.00'}, {label: 'On-top surcharges', value: '5.00', operator: '+'},
        ]);
        expect(balance.formula!.result.value).toBe('45.00');
    });

    /**
     * Assign two saved contributions to one payer and retain a third unrelated contribution as an exclusion witness.
     * Require named own/covered bases, their rounded sum and literal rebate/invoice/payment-credit terms ending at 45.00.
     * Keep unrelated and fictional identities absent and require all saved input structures unchanged.
     */
    it('shows every actual own and covered contribution, then combines rounded bases before credits', () => {
        const explanation = calculationExplanation();

        // Save two contributions under this payer and retain a third unrelated payer as a privacy witness.
        explanation.contributions[1].payerRegistrationId = 1;
        explanation.contributions.push({registrationId: 3, payerRegistrationId: 3, name: 'Unrelated payer',
            attendanceWeight: 0, factor: 1, isExempt: false, effectiveWeight: 0, weightNumerator: '0', baseShareAmount: 0});
        const share = calculationShare({name: 'Private payer name', baseShareAmount: 100, extraAmount: -5,
            invoiceCreditAmount: 20, paymentCreditAmount: 30, shareAmount: 45});
        const adjustments: InvoiceAdjustmentInput[] = [{registrationId: 2, amount: -5, subtractFromPool: false}];
        const before = structuredClone({explanation, share, adjustments});

        // Project the actual personal explanation once from the frozen contribution and component inputs.
        const display = invoicePayerCalculation(explanation, share, adjustments);
        expect(display.title).toBe('Calculation explanation');
        expect(display.sections.map(section => section.key)).toEqual(['costs', 'attendance', 'coverage-summary', 'base-1', 'base-2', 'coverage', 'balance']);

        // Coverage introduces the real beneficiary before its separate saved base is explained.
        expect(display.sections.find(section => section.key === 'coverage-summary')).toEqual({
            key: 'coverage-summary', title: 'Participants covered by Private payer name',
            description: 'Covers 1 other participant', items: ['Another private name'],
        });

        // Own and covered bases retain their independently saved rounded amounts.
        expect(display.sections.find(section => section.key === 'base-1')!).toMatchObject({
            title: 'Base share for Private payer name', formula: {result: {value: '75.00'}},
        });
        expect(display.sections.find(section => section.key === 'base-2')!).toMatchObject({
            title: 'Base share for Another private name', formula: {result: {value: '25.00'}},
        });

        // Combine those rounded bases before applying the fixed rebate and carried credits.
        expect(display.sections.find(section => section.key === 'coverage')!.formula).toEqual({
            terms: [{label: 'Base share for Private payer name', value: '75.00'},
            {label: 'Base share for Another private name', value: '25.00', operator: '+'}],
            result: {label: 'Base share', value: '100.00'},
        });
        expect(display.sections.find(section => section.key === 'balance')!).toMatchObject({
            title: 'Calculated balance for Private payer name', formula: {
                terms: [{label: 'Base share', value: '100.00'},
                {label: 'On-top rebates', value: '-5.00', operator: '+'},
                {label: 'Invoice credit', value: '20.00', operator: '−'},
                {label: 'Previously settled', value: '30.00', operator: '−'}],
                result: {label: 'Calculated balance', value: '45.00'},
            },
        });

        // The personal disclosure excludes unrelated/fictional identities and leaves all saved evidence untouched.
        expect(JSON.stringify(display)).not.toMatch(/Unrelated payer|Participant A|Payer A|example/iu);
        expect({explanation, share, adjustments}).toEqual(before);
    });

    /**
     * Add an exempt zero-base beneficiary to an existing covering payer.
     * Require both beneficiary names/counts before the individual base sections, excluding the payer from its own list.
     * The exempt contribution remains visible as a factual zero base instead of disappearing from coverage.
     */
    it('introduces every beneficiary by name and count, including zero bases, before their individual calculations', () => {
        const explanation = calculationExplanation();

        // Add an exempt zero-base beneficiary while preserving the existing paid-for contribution.
        explanation.contributions[1].payerRegistrationId = 1;
        explanation.contributions.push({registrationId: 3, payerRegistrationId: 1, name: 'Covered exempt person',
            attendanceWeight: 0, factor: 1, isExempt: true, effectiveWeight: 0, weightNumerator: '0', baseShareAmount: 0});
        const display = invoicePayerCalculation(explanation, calculationShare({name: 'Private payer name', baseShareAmount: 100, shareAmount: 100}));

        // The introduction counts and names only other beneficiaries before any individual base section.
        const summary = display.sections.find(section => section.key === 'coverage-summary')!;
        expect(summary).toMatchObject({title: 'Participants covered by Private payer name',
            description: 'Covers 2 other participants', items: ['Another private name', 'Covered exempt person']});
        expect(summary.items).not.toContain('Private payer name');
        expect(display.sections.indexOf(summary)).toBeLessThan(display.sections.findIndex(section => section.key.startsWith('base-')));

        // A zero-base exemption remains an explicit covered contribution.
        expect(display.sections.find(section => section.key === 'base-3')).toMatchObject({
            title: 'Base share for Covered exempt person', metrics: [{label: 'Base share', value: '0.00'}],
        });
    });

    /**
     * Reassign a beneficiary to a payer who has no contribution row of their own.
     * Require the named coverage introduction, that beneficiary base and the payer balance in exact section order.
     * The other participant contribution cannot supply an invented own base or unrelated identity.
     */
    it('introduces coverage even when the payer has only a beneficiary contribution', () => {
        const explanation = calculationExplanation();

        // Assign a beneficiary to a payer who has no own contribution row.
        explanation.contributions[1].payerRegistrationId = 99;
        const display = invoicePayerCalculation(explanation, calculationShare({registrationId: 99, name: 'Covering payer',
            baseShareAmount: 25, shareAmount: 25}));

        // Coverage precedes that beneficiary base and cannot borrow another participant own contribution.
        expect(display.sections.map(section => section.key)).toEqual(['costs', 'attendance', 'coverage-summary', 'base-2', 'balance']);
        expect(display.sections[2]).toMatchObject({title: 'Participants covered by Covering payer',
            description: 'Covers 1 other participant', items: ['Another private name']});
        expect(JSON.stringify(display)).not.toContain('Private payer name');
    });

    /**
     * Make the personal contribution exempt but retain a fixed surcharge, invoice credit and prior payment.
     * Require only the exemption/base marker and signed -25.00 balance with the three literal component terms.
     * Omit shared divisor/attendance context and unrelated names while preserving all input data.
     */
    it('abbreviates an exempt personal explanation while retaining fixed categories, credits and the signed balance', () => {
        const explanation = calculationExplanation();

        // Remove the exempt own base but retain explicit fixed, invoice-credit and previous-payment amounts.
        Object.assign(explanation.contributions[0], {isExempt: true, effectiveWeight: 0,
            weightNumerator: '0', baseShareAmount: 0});
        const share = calculationShare({name: 'Exempt payer', baseShareAmount: 0, extraAmount: 5,
            invoiceCreditAmount: 10, paymentCreditAmount: 20, shareAmount: -25});
        const adjustments: InvoiceAdjustmentInput[] = [{registrationId: 1, amount: 5, subtractFromPool: false}];
        const before = structuredClone({explanation, share, adjustments});

        // The abbreviated personal projection keeps the exemption marker and signed component equation.
        const display = invoicePayerCalculation(explanation, share, adjustments);
        expect(display.sections.map(section => section.key)).toEqual(['base-1', 'balance']);
        expect(display.sections[0].description).toContain('exempt');
        expect(display.sections[1].formula).toEqual({terms: [
                {label: 'On-top surcharges', value: '5.00'},
                {label: 'Invoice credit', value: '10.00', operator: '−'},
                {label: 'Previously settled', value: '20.00', operator: '−'},
            ], result: {label: 'Calculated balance', value: '-25.00'}});

        // Unsupported shared context and unrelated identity must remain absent without changing saved inputs.
        expect(JSON.stringify(display)).not.toMatch(/Base to distribute|Nights stayed|Total nights|Total weight|Another private name/u);
        expect({explanation, share, adjustments}).toEqual(before);
    });

    /**
     * Let an exempt payer cover one eligible participant and update aggregate eligibility and saved bases coherently.
     * Require full shared context, both own/covered bases and their combined 100.00 balance.
     * Exemption of the payer alone must not suppress the eligible beneficiary calculation.
     */
    it('retains the actual shared calculation when an exempt payer covers an eligible participant', () => {
        const explanation = calculationExplanation();

        // Keep the payer exempt while moving all eligible weight/base to its covered participant.
        explanation.contributions[1].payerRegistrationId = 1;
        Object.assign(explanation.contributions[0], {isExempt: true, effectiveWeight: 0,
            weightNumerator: '0', baseShareAmount: 0});
        explanation.exemptParticipants = 1;
        explanation.effectiveWeight = 2;
        explanation.weightDenominator = '20000';
        explanation.eligibleAttendanceUnits = 2;
        explanation.contributions[1].baseShareAmount = 100;

        // Project full shared context because the beneficiary still has a genuine eligible calculation.
        const display = invoicePayerCalculation(explanation, calculationShare({baseShareAmount: 100, shareAmount: 100}));
        expect(display.sections.map(section => section.key)).toEqual([
            'costs', 'attendance', 'coverage-summary', 'base-1', 'base-2', 'coverage', 'balance',
        ]);
        expect(display.sections.find(section => section.key === 'coverage-summary')!.items).toEqual(['Another private name']);

        // Distinguish the exempt own base from the beneficiary formula and final combined balance.
        expect(display.sections.find(section => section.key === 'base-1')!.description).toContain('exempt');
        expect(display.sections.find(section => section.key === 'base-2')!.formula!.terms).toEqual([
            {label: 'Base to distribute', value: '100.00'}, {label: 'Nights stayed', value: '2', operator: '×'},
            {label: 'Eligible nights', value: '2', operator: '÷'},
        ]);
        expect(display.sections.find(section => section.key === 'balance')!.formula!.result.value).toBe('100.00');
    });

    /**
     * Use scenario attendance, factor, totalAttendance and expected metrics for each zero-weight reason.
     * Require factual saved inputs and the positive fixed balance without introducing a base formula.
     * The supplied metric list is the independent oracle; reject unrelated names and invalid arithmetic.
     */
    it.each([
        {reason: 'zero share factor', attendance: 3, factor: 0, totalAttendance: 5, metrics: [
                {label: 'Nights stayed', value: '3'}, {label: 'Share factor', value: '0'},
                {label: 'Distribution weight', value: '0'}, {label: 'Base share', value: '0.00'},
            ]},
        {reason: 'zero attendance', attendance: 0, factor: 1, totalAttendance: 2, metrics: [
                {label: 'Nights stayed', value: '0'}, {label: 'Distribution weight', value: '0'},
                {label: 'Base share', value: '0.00'},
            ]},
    ])('names the actual saved inputs behind $reason without inventing a base formula', (scenario) => {
        const explanation = calculationExplanation();

        // Apply the supplied zero-attendance or zero-factor inputs without changing the other eligible payer.
        explanation.attendanceUnits = scenario.totalAttendance;
        explanation.eligibleAttendanceUnits = scenario.totalAttendance;
        explanation.effectiveWeight = 2;
        explanation.weightDenominator = '20000';
        Object.assign(explanation.contributions[0], {attendanceWeight: scenario.attendance, factor: scenario.factor,
            effectiveWeight: 0, weightNumerator: '0', baseShareAmount: 0});
        explanation.contributions[1].baseShareAmount = 100;

        // Read factual own metrics and a fixed balance instead of inventing a zero-weight division formula.
        const display = invoicePayerCalculation(explanation, calculationShare({baseShareAmount: 0, extraAmount: 5, shareAmount: 5}));
        const base = display.sections.find(section => section.key === 'base-1')!;
        expect(base.title).toBe('Base share for Private payer name');
        expect(base.metrics).toEqual(scenario.metrics);
        expect(base.description).toContain('no positive distribution weight');
        expect(base.formula).toBeUndefined();

        // Only the actual personal base/balance sections may remain, with no unrelated or fictional identity.
        expect(display.sections.map(section => section.key)).toEqual(['base-1', 'balance']);
        expect(display.sections.find(section => section.key === 'balance')!.formula!.result.value).toBe('5.00');
        expect(JSON.stringify(display)).not.toMatch(/Another private name|NaN|Infinity|Participant A/u);
    });

    /**
     * Set all global and contribution weights and saved balances to zero for the personal projection.
     * Require the saved own attendance/factor/zero-base facts and a factual 0.00 balance without division.
     * Neither the other participant nor NaN/Infinity may substitute for the absent denominator.
     */
    it('keeps zero-weight personal inputs traceable when the saved global divisor is zero', () => {
        const explanation = calculationExplanation();

        // Clear global costs/divisor and every saved contribution weight/base while retaining own attendance inputs.
        explanation.invoiceAmount = 0;
        explanation.distributableAmount = 0;
        explanation.effectiveWeight = 0;
        explanation.weightDenominator = '0';
        for (const contribution of explanation.contributions) {
            contribution.factor = 0;
            contribution.effectiveWeight = 0;
            contribution.weightNumerator = '0';
            contribution.baseShareAmount = 0;
        }

        // The personal disclosure must report those saved zero-weight facts and its actual zero balance.
        const display = invoicePayerCalculation(explanation, calculationShare({baseShareAmount: 0, shareAmount: 0}));
        const base = display.sections.find(section => section.key === 'base-1')!;
        expect(base.metrics).toEqual([{label: 'Nights stayed', value: '3'}, {label: 'Share factor', value: '0'},
        {label: 'Distribution weight', value: '0'}, {label: 'Base share', value: '0.00'}]);
        expect(base.formula).toBeUndefined();
        expect(display.sections.find(section => section.key === 'balance')!.metrics)
            .toEqual([{label: 'Calculated balance', value: '0.00'}]);

        // No unrelated name, invalid numeric result or division operator may enter the zero-divisor output.
        expect(JSON.stringify(display)).not.toMatch(/Another private name|NaN|Infinity|"operator":"÷"/u);
    });

    /**
     * Present a named former payer whose only retained amount is a 15.00 previous-settlement credit.
     * Require a single balance formula subtracting that credit to reach -15.00.
     * Do not borrow another payer identity, attendance or saved base amounts from the available explanation.
     */
    it('explains a former payer credit without borrowing another payer’s attendance or identity', () => {
        const display = invoicePayerCalculation(calculationExplanation(), calculationShare({registrationId: 99,
            name: 'Former payer', baseShareAmount: 0, paymentCreditAmount: 15, shareAmount: -15}));

        // A former payer without contribution evidence receives only its signed carried-credit balance.
        expect(display.sections.map(section => section.key)).toEqual(['balance']);
        expect(display.sections.at(-1)).toEqual({key: 'balance', title: 'Calculated balance for Former payer',
            formula: {terms: [{label: 'Previously settled', value: '15.00', operator: '−'}],
                result: {label: 'Calculated balance', value: '-15.00'}}});

        // Available other contributions cannot supply an identity, attendance or base for this retained payer.
        expect(JSON.stringify(display)).not.toMatch(/Private payer name|Another private name|Nights stayed|75\.00|25\.00/u);
    });

    /**
     * Assign the retained payer contribution to someone else while keeping its own carried credit and refund balance.
     * Require only the actual -25.00 balance explained by the previous-settlement credit.
     * Shared costs, divisor and attendance facts cannot manufacture a new base for that retained payer.
     */
    it('keeps a retained covered payer explanation to their actual credit and balance without a shared divisor', () => {
        const explanation = calculationExplanation();

        // Move the own contribution to another payer while retaining the former payer actual credit.
        explanation.contributions[0].payerRegistrationId = 2;
        const share = calculationShare({baseShareAmount: 0, paymentCreditAmount: 25, shareAmount: -25});
        const display = invoicePayerCalculation(explanation, share);

        // Only the carried-credit balance survives; shared divisor/cost facts would imply unsupported ownership.
        expect(display.sections.map(section => section.key)).toEqual(['balance']);
        expect(display.sections[0].formula).toEqual({terms: [
                {label: 'Previously settled', value: '25.00', operator: '−'},
            ], result: {label: 'Calculated balance', value: '-25.00'}});
        expect(JSON.stringify(display)).not.toMatch(/Base to distribute|Total weight|Nights stayed|Distribution weight|Invoice costs/u);
    });

    /**
     * Omit the saved calculation explanation while supplying a legacy payer name and a negative carried credit.
     * Require an explicit missing-input marker and the signed credit/balance formula using that saved identity.
     * Do not reconstruct attendance, factors or a divisor from the remaining share fields.
     */
    it('uses saved payer identity for legacy shares and discloses missing numeric evidence', () => {
        const display = invoicePayerCalculation(undefined, calculationShare({payerName: 'Legacy payer',
            baseShareAmount: 0, paymentCreditAmount: -10, shareAmount: 10}));

        // Legacy input absence stays explicit while the saved payer identity and signed credit remain usable.
        expect(display.sections[0].description).toContain('inputs were not saved');
        expect(display.sections.at(-1)).toMatchObject({title: 'Calculated balance for Legacy payer',
            formula: {terms: [{label: 'Previously settled', value: '-10.00', operator: '−'}],
                result: {label: 'Calculated balance', value: '10.00'}}});

        // Do not reconstruct attendance or weight evidence from the remaining share.
        expect(JSON.stringify(display)).not.toMatch(/Nights stayed|Days attended|Share factor|Total weight/u);
    });
});

/**
 * Inspect the global figures-only breakdown independently of optional anonymous and named personal explanations.
 * Cases distinguish captured gross categories, legacy net evidence and completely unavailable inputs.
 * Signed literal cost/attendance expectations protect the boundary without recalculating persisted distribution.
 */
describe('saved global calculation breakdown', () => {

    /**
     * Request a global breakdown and a pool explanation with no supplied saved payer candidates.
     * Require literal weighted counts in figures-only context and a cost-only example containing the weighting rule.
     * Keep all real/fictional personal identities absent and the original explanation unchanged.
     */
    it('keeps weighted pool counts in the global breakdown when no anonymous payment example applies', () => {
        const explanation = calculationExplanation();
        const before = structuredClone(explanation);

        // Global figures remain available without any supplied candidate for personal example arithmetic.
        const context = invoicePoolCalculationBreakdown(explanation, []);
        expectFiguresOnly(context);
        expect(context.sections.map(section => section.key)).toEqual(['costs', 'attendance']);
        expect(context.sections.find(section => section.key === 'costs')).toMatchObject({
            metrics: [{label: 'Invoice costs', value: '100.00'}],
        });
        expect(context.sections.find(section => section.key === 'attendance')).toMatchObject({
            metrics: [{label: 'Participants', value: '2'}, {label: 'Total nights', value: '5'},
            {label: 'Total weight', value: '8'}],
        });

        // The cost-only explanation keeps its rule but cannot disclose a payer identity or saved base.
        const example = invoicePoolCalculation(explanation, [], []);
        expect(example.sections.map(section => section.key)).toEqual(['costs', 'distribution-rule']);
        expect(example.sections.find(section => section.key === 'distribution-rule')!.description)
            .toBe(invoiceText('nightsWeightExplanation'));
        expect(example.description).toBe(invoiceText('poolCalculationCostExampleCaption'));
        expect(JSON.stringify(example)).not.toMatch(/Participant A|Payer A|Private payer name|Another private name|Base share for|Calculated balance/u);
        expect(JSON.stringify(context)).not.toMatch(/Participant A|Payer A|Private payer name|Another private name|Base share for/u);

        // Neither projection may mutate the original saved explanation.
        expect(explanation).toEqual(before);
    });

    /**
     * Use scenario method and independently named total/attendance/divisor labels for the saved distribution fixture.
     * Compare figures-only global counts, anonymous worked arithmetic and self-contained named personal context.
     * Require original inputs intact and keep another participant identity outside the self-contained personal explanation.
     */
    it.each([
        {method: 'NIGHTS' as const, totalLabel: 'Total nights', attendanceLabel: 'Nights stayed', divisorLabel: 'Eligible nights'},
        {method: 'TIME_BASED' as const, totalLabel: 'Total days', attendanceLabel: 'Days attended', divisorLabel: 'Eligible days'},
    ])('separates $method pool context from the example while retaining a complete personal explanation', (scenario) => {
        const explanation = ordinaryCalculationExplanation();
        explanation.distributionMethod = scenario.method;
        const share = calculationShare({baseShareAmount: 60, shareAmount: 60});
        const before = structuredClone({explanation, share});

        // Build global, anonymous and personal projections from the same explicitly saved method and share.
        const context = invoicePoolCalculationBreakdown(explanation, []);
        const example = invoicePoolCalculation(explanation, [share], []);
        const personal = invoicePayerCalculation(explanation, share, []);
        expectFiguresOnly(context);

        // The global display supplies the overall participant and attendance counts without personal identities.
        expect(context.sections.find(section => section.key === 'attendance')!.metrics).toEqual([
            {label: 'Participants', value: '2'}, {label: scenario.totalLabel, value: '5'},
        ]);
        expect(context.sections.find(section => section.key === 'costs')!.metrics)
            .toEqual([{label: 'Invoice costs', value: '100.00'}]);
        expect(JSON.stringify(context)).not.toMatch(/Share factor|Total weight|Exempt participants|Private payer name|Another private name/u);

        // The optional example explains the cost relationship and payer arithmetic, without another count overview.
        expect(example.sections.map(section => section.key)).toEqual(['costs', 'base-1']);
        expect(example.sections.find(section => section.key === 'costs')!.description)
            .toContain('both the full pool total and the base to distribute');
        expect(example.sections.find(section => section.key === 'base-1')).toMatchObject({title: 'Base share for Participant A', formula: {
                terms: [{label: 'Base to distribute', value: '100.00'},
                {label: scenario.attendanceLabel, value: '3', operator: '×'},
                {label: scenario.divisorLabel, value: '5', operator: '÷'}],
                result: {label: 'Base share', value: '60.00'},
            }});

        // A participant's own disclosure remains self-contained and uses only their actual saved identity.
        expect(personal.sections.map(section => section.key)).toEqual(['costs', 'attendance', 'base-1', 'balance']);
        expect(personal.sections.find(section => section.key === 'costs')!.metrics)
            .toEqual([{label: 'Base to distribute', value: '100.00'}]);
        expect(personal.sections.find(section => section.key === 'attendance')!.metrics).toEqual([
            {label: 'Participants', value: '2'}, {label: scenario.totalLabel, value: '5'},
        ]);
        expect(personal.sections.find(section => section.key === 'base-1')!.title).toBe('Base share for Private payer name');
        expect(personal.sections.find(section => section.key === 'balance')!.formula!.result)
            .toEqual({label: 'Calculated balance', value: '60.00'});
        expect(JSON.stringify(personal)).not.toMatch(/Another private name|Participant A|Payer A|Full pool total/u);
        expect({explanation, share}).toEqual(before);
    });

    /**
     * Use scenario signed categories and explicit base/full totals to construct coherent saved payer inputs.
     * Require gross signed figures globally and the corresponding subtraction/addition equations only in the example.
     * Reject unused categories and private names, preserve input clones and keep attendance overview out of the example.
     */
    it.each([{mode: 'plain', adjustments: [], base: '100.00', full: '100.00',
            redistributed: [], onTop: [], unused: /surcharge|rebate/iu},
        {mode: 'redistributed surcharge', adjustments: [{registrationId: 1, amount: 10, subtractFromPool: true}],
            base: '90.00', full: '100.00', redistributed: [{label: 'Redistributed surcharges', value: '10.00'}],
            onTop: [], unused: /rebate|on-top/iu},
        {mode: 'redistributed rebate', adjustments: [{registrationId: 1, amount: -10, subtractFromPool: true}],
            base: '110.00', full: '100.00', redistributed: [{label: 'Redistributed rebates', value: '-10.00'}],
            onTop: [], unused: /surcharge|on-top/iu},
        {mode: 'on-top surcharge', adjustments: [{registrationId: 1, amount: 5, subtractFromPool: false}],
            base: '100.00', full: '105.00', redistributed: [],
            onTop: [{label: 'On-top surcharges', value: '5.00'}], unused: /rebate|redistribut/iu},
        {mode: 'on-top rebate', adjustments: [{registrationId: 1, amount: -5, subtractFromPool: false}],
            base: '100.00', full: '95.00', redistributed: [],
            onTop: [{label: 'On-top rebates', value: '-5.00'}], unused: /surcharge|redistribut/iu},
        {mode: 'both adjustment modes with asymmetric legacy provenance', adjustments: [
                {registrationId: 1, amount: 20, subtractFromPool: true}, {registrationId: 2, amount: -10, subtractFromPool: true},
                {registrationId: 1, amount: 5, subtractFromPool: false},
            ], base: '90.00', full: '105.00', redistributed: [{label: 'Redistributed surcharges', value: '20.00'},
                {label: 'Redistributed rebates', value: '-10.00'}],
            onTop: [{label: 'On-top surcharges', value: '5.00'}], unused: /on-top rebates/iu},
        {mode: 'both modes with cancelling gross categories', adjustments: [
                {registrationId: 1, amount: 10, subtractFromPool: true}, {registrationId: 2, amount: -10, subtractFromPool: true},
                {registrationId: 1, amount: 5, subtractFromPool: false}, {registrationId: 2, amount: -5, subtractFromPool: false},
            ], base: '100.00', full: '100.00', redistributed: [{label: 'Redistributed surcharges', value: '10.00'},
            {label: 'Redistributed rebates', value: '-10.00'}], onTop: [{label: 'On-top surcharges', value: '5.00'},
            {label: 'On-top rebates', value: '-5.00'}], unused: /Unavailable/iu}])('lists signed figures globally and explains the cost equations in the example for $mode', (scenario) => {
        const explanation = calculationExplanation();
        explanation.redistributedAmount = 100 - Number(scenario.base);
        explanation.distributableAmount = Number(scenario.base);

        // Keep the saved payer fixture coherent with its known 6/8 weight and actual fixed adjustments.
        explanation.contributions[0].baseShareAmount = Number(scenario.base) * 0.75;
        explanation.contributions[1].baseShareAmount = Number(scenario.base) * 0.25;
        let ownAdjustment = 0;
        for (const adjustment of scenario.adjustments) {
            if (adjustment.registrationId === 1) ownAdjustment += adjustment.amount;
        }
        const share = calculationShare({baseShareAmount: explanation.contributions[0].baseShareAmount,
            extraAmount: ownAdjustment, shareAmount: explanation.contributions[0].baseShareAmount + ownAdjustment});
        const before = structuredClone({explanation, share, adjustments: scenario.adjustments});

        // Read global figures and optional example arithmetic from the same coherent saved scenario.
        const context = invoicePoolCalculationBreakdown(explanation, scenario.adjustments);
        const example = invoicePoolCalculation(explanation, [share], scenario.adjustments);
        const costs = example.sections.find(section => section.key === 'costs')!;
        const onTop = example.sections.find(section => section.key === 'on-top');
        expect(context.title).toBe('Calculation breakdown');
        expectFiguresOnly(context);
        expect(context.sections.map(section => section.key)).toEqual(['costs', 'attendance']);

        // Used categories retain their gross signed values, even when the base and full total equal invoice costs.
        const expectedCosts = [{label: 'Invoice costs', value: '100.00'}, ...scenario.redistributed, ...scenario.onTop];
        if (scenario.redistributed.length || scenario.onTop.length) expectedCosts.push({label: 'Base to distribute', value: scenario.base});
        if (scenario.onTop.length) expectedCosts.push({label: 'Full pool total', value: scenario.full});
        expect(context.sections.find(section => section.key === 'costs')!.metrics).toEqual(expectedCosts);

        // The example owns signed arithmetic and prose. Redistribution changes the base, while direct costs change the total.
        if (scenario.redistributed.length) {
            expect(costs.formula).toEqual({terms: [{label: 'Invoice costs', value: '100.00'},
                ...scenario.redistributed.map(row => ({...row, operator: '−'}))],
                result: {label: 'Base to distribute', value: scenario.base}});
            expect(costs.metrics).toBeUndefined();
        } else {
            expect(costs.metrics).toEqual([{label: scenario.onTop.length ? 'Base to distribute' : 'Invoice costs', value: scenario.base}]);
            expect(costs.formula).toBeUndefined();
        }
        if (scenario.onTop.length) {
            expect(onTop!.formula).toEqual({terms: [{label: 'Invoice costs', value: '100.00'},
                ...scenario.onTop.map(row => ({...row, operator: '+'}))],
                result: {label: 'Full pool total', value: scenario.full}});
            expect(onTop!.description).toContain('do not enter the base to distribute');
            expect(example.sections.map(section => section.key).indexOf('on-top'))
                .toBeLessThan(example.sections.map(section => section.key).indexOf('costs'));
        } else {
            expect(onTop).toBeUndefined();
            expect(costs.description).toContain('full pool total');
            expect(costs.description).toContain(!scenario.redistributed.length ? 'both the full pool total and the base to distribute'
                : 'The base to distribute is the part split between participants.');
        }

        // Keep count overviews out of the example and reject unused categories and private names in both outputs.
        expect(example.sections.some(section => section.key === 'attendance')).toBe(false);
        expect(example.sections.find(section => section.key === 'distribution-rule')!.description)
            .toBe(invoiceText('nightsWeightExplanation'));
        expect(JSON.stringify(context)).not.toMatch(scenario.unused);
        expect(JSON.stringify(example)).not.toMatch(scenario.unused);
        expect(JSON.stringify(context)).not.toMatch(/Private payer name|Another private name|Participant A/u);
        expect(JSON.stringify(example)).not.toMatch(/Private payer name|Another private name/u);
        expect({explanation, share, adjustments: scenario.adjustments}).toEqual(before);
    });

    /**
     * Distinguish missing adjustment provenance from a completely missing saved calculation explanation.
     * Require explicit unavailable full-total or not-saved markers and suppress unsupported pool/payer formulas.
     * Neither unknown legacy costs nor absent attendance inputs may be replaced with inferred values.
     */
    it('keeps unavailable saved inputs explicit without inferring a legacy full pool total or an example', () => {

        // First distinguish available saved base inputs from unavailable adjustment/full-total provenance.
        const context = invoicePoolCalculationBreakdown(calculationExplanation());
        expectFiguresOnly(context);
        expect(context.sections.find(section => section.key === 'costs')!.metrics).toEqual([
            {label: 'Invoice costs', value: '100.00'}, {label: 'Base to distribute', value: '100.00'},
            {label: 'Full pool total', value: 'Unavailable'},
        ]);
        const example = invoicePoolCalculation(calculationExplanation(), [calculationShare()]);
        expect(example.sections.find(section => section.key === 'costs')!.description)
            .toContain('full pool total cannot be reconstructed');
        expect(example.sections.some(section => section.formula?.result.label === 'Full pool total')).toBe(false);

        // Then omit the entire saved explanation and require only an explicit legacy availability marker.
        const missing = invoicePoolCalculationBreakdown();
        expectFiguresOnly(missing);
        expect(missing.sections.map(section => section.key)).toEqual(['legacy']);
        expect(missing.sections.find(section => section.key === 'legacy')!.metrics)
            .toEqual([{label: 'Saved calculation inputs', value: 'Not saved'}]);
        expect(JSON.stringify(missing)).not.toMatch(/Nights stayed|Share factor|Total weight/iu);

        // No anonymous example can be reconstructed from share amounts alone.
        const missingExample = invoicePoolCalculation(undefined, [calculationShare()]);
        expect(missingExample.sections).toEqual([]);
        expect(missingExample.description).toBe(invoiceText('poolCalculationCostExampleCaption'));
    });

    /**
     * Provide only scenario.net redistribution and scenario.base, with no saved gross adjustment categories.
     * Require the factual signed net deduction and explicit unknown full total in the respective projections.
     * Do not invent surcharge/rebate categories, on-top totals or anonymous payer identities; preserve the snapshot.
     */
    it.each([{net: 10, base: '90.00'}])('keeps a legacy signed redistribution of $net factual without inventing gross adjustment categories', (scenario) => {
        const explanation = calculationExplanation();

        // Supply a saved net redistribution without any gross category provenance.
        explanation.redistributedAmount = scenario.net;
        explanation.distributableAmount = Number(scenario.base);
        const before = structuredClone(explanation);

        // Compare factual net figures and the literal base-deduction equation while retaining unknown full totals.
        const context = invoicePoolCalculationBreakdown(explanation);
        const example = invoicePoolCalculation(explanation, []);
        expectFiguresOnly(context);
        expect(context.sections.find(section => section.key === 'costs')!.metrics).toEqual([
            {label: 'Invoice costs', value: '100.00'},
            {label: 'Redistributed adjustments', value: `${scenario.net}.00`},
            {label: 'Base to distribute', value: scenario.base},
            {label: 'Full pool total', value: 'Unavailable'},
        ]);
        expect(example.sections.find(section => section.key === 'costs')!.formula).toEqual({
            terms: [{label: 'Invoice costs', value: '100.00'},
            {label: 'Redistributed adjustments', value: `${scenario.net}.00`, operator: '−'}],
            result: {label: 'Base to distribute', value: scenario.base},
        });

        // No gross, on-top or personal evidence may be invented, and the saved input remains unchanged.
        expect(example.sections.some(section => section.key === 'on-top')).toBe(false);
        expect(JSON.stringify({context, example})).not.toMatch(/Redistributed surcharges|Redistributed rebates|On-top|Participant A|Payer A/u);
        expect(explanation).toEqual(before);
    });

    /**
     * Supply captured numeric adjustment totals together with a contradictory legacy fallback list.
     * Require both projections to use the captured +10 redistributed surcharge and -5 on-top rebate.
     * Reject fallback +20 on-top data and require the explanation/fallback inputs to remain unchanged.
     */
    it('uses captured numeric adjustment provenance ahead of a contradictory legacy source fallback in both projections', () => {
        const explanation = calculationExplanation();

        // Retain captured gross totals beside deliberately contradictory legacy adjustment rows.
        explanation.redistributedAmount = 10;
        explanation.distributableAmount = 90;
        explanation.adjustmentTotals = {redistributedSurcharges: 10, redistributedRebates: 0,
            additionalSurcharges: 0, additionalRebates: -5};
        const fallback = [{registrationId: 1, amount: 5, subtractFromPool: true},
        {registrationId: 2, amount: 20, subtractFromPool: false}];
        const before = structuredClone({explanation, fallback});

        // Both projections must use the captured numeric evidence and its independent 90.00/95.00 totals.
        const context = invoicePoolCalculationBreakdown(explanation, fallback);
        const example = invoicePoolCalculation(explanation, [], fallback);
        expectFiguresOnly(context);
        expect(context.sections.find(section => section.key === 'costs')!.metrics).toEqual([
            {label: 'Invoice costs', value: '100.00'}, {label: 'Redistributed surcharges', value: '10.00'},
            {label: 'On-top rebates', value: '-5.00'}, {label: 'Base to distribute', value: '90.00'},
            {label: 'Full pool total', value: '95.00'},
        ]);
        expect(example.sections.find(section => section.key === 'costs')!.formula).toEqual({
            terms: [{label: 'Invoice costs', value: '100.00'},
            {label: 'Redistributed surcharges', value: '10.00', operator: '−'}],
            result: {label: 'Base to distribute', value: '90.00'},
        });
        expect(example.sections.find(section => section.key === 'on-top')!.formula).toEqual({
            terms: [{label: 'Invoice costs', value: '100.00'},
            {label: 'On-top rebates', value: '-5.00', operator: '+'}],
            result: {label: 'Full pool total', value: '95.00'},
        });

        // Reject the contradictory on-top value and require both original inputs untouched.
        expect(JSON.stringify({context, example})).not.toMatch(/On-top surcharges|20\.00/u);
        expect({explanation, fallback}).toEqual(before);
    });

    /**
     * Use scenario method, units, weight, rule and literal counts to describe day-based or equal weighting.
     * For equal mode update saved contribution numerators/bases before comparing the global counts and rule text.
     * Keep the example free of duplicate count sections and both real and fictional participant names.
     */
    it.each([
        {method: 'TIME_BASED' as const, units: 5, weight: 8, rule: 'daysWeightExplanation' as const,
            counts: [{label: 'Participants', value: '2'}, {label: 'Total days', value: '5'}, {label: 'Total weight', value: '8'}]},
        {method: 'EQUAL' as const, units: 2, weight: 3, rule: 'equalWeightExplanation' as const,
            counts: [{label: 'Participants', value: '2'}, {label: 'Total weight', value: '3'}]},
    ])('keeps the $method weighting rule in the example while its overview contains only saved figures', (scenario) => {
        const explanation = calculationExplanation();

        // Apply the scenario aggregate method/counts before its optional equal-mode contribution rewrite.
        explanation.distributionMethod = scenario.method;
        explanation.attendanceUnits = scenario.units;
        explanation.eligibleAttendanceUnits = scenario.units;
        explanation.effectiveWeight = scenario.weight;
        if (scenario.method === 'EQUAL') {

            // Equal mode counts participants before applying each saved factor, not their attendance days.
            explanation.weightDenominator = '30000';
            Object.assign(explanation.contributions[0], {attendanceWeight: 1, effectiveWeight: 2,
                weightNumerator: '20000', baseShareAmount: 66.67});
            Object.assign(explanation.contributions[1], {attendanceWeight: 1, effectiveWeight: 1,
                weightNumerator: '10000', baseShareAmount: 33.34});
        }

        // Compare figures-only overview counts with rule wording kept solely in the cost-only example.
        const context = invoicePoolCalculationBreakdown(explanation, []);
        const example = invoicePoolCalculation(explanation, [], []);
        expectFiguresOnly(context);
        expect(context.sections.find(section => section.key === 'attendance')!.metrics).toEqual(scenario.counts);
        expect(example.sections.find(section => section.key === 'distribution-rule')!.description).toBe(invoiceText(scenario.rule));
        expect(example.sections.some(section => section.key === 'attendance')).toBe(false);
        expect(JSON.stringify(example)).not.toMatch(/Participant A|Payer A|Private payer name|Another private name/u);
    });
});

/**
 * Inspect pure retained-settlement notices using explicit frozen transfer and exemption evidence.
 * Cases compare saved/current identities and participant/organizer language without executing settlement retirement.
 * Unsupported history must return no notice rather than turning current planning or zero balances into evidence.
 */
describe('retained settlement responsibility notices', () => {

    /**
     * Use shareAmount for a retained negative balance with explicit frozen settlement/exemption evidence.
     * Require the saved exemption notice despite a contradictory currently planned takeover.
     * Cloned inputs must remain intact; this pure presenter case performs no database settlement retirement.
     */
    it.each([-25])('preserves the saved exemption notice for a balance of %s', (shareAmount) => {
        const pool: InvoiceAppliedTakeoversInput = {status: 'CLOSED',
            takeovers: [{payerRegistrationId: 2, beneficiaryRegistrationId: 1}],
            calculationSnapshot: {settledRegistrationIds: [1], takeovers: [],
                assignments: [{registrationId: 1, isExempt: true}]}};
        const share = calculationShare({baseShareAmount: 0, shareAmount});
        const before = structuredClone({pool, share});

        // The current balance sign cannot rewrite frozen transfer evidence or replace the saved exemption with pending coverage.
        expect(invoiceSettledShareNotice(pool, share)).toEqual({
            label: invoiceText('settledShareExemptLabel'), description: invoiceText('settledShareExemptDescription'),
        });
        expect({pool, share}).toEqual(before);
    });

    /**
     * Save payer 2 as the applied covering identity while planning payer 3 and supplying a renamed current payer.
     * Require the frozen explanation name and retained-settlement wording rather than either current alternative.
     * The notice must not invent gross transfer amounts, chronological history or base-share details.
     */
    it('names the applied covering payer from frozen evidence instead of pending or renamed participants', () => {
        const explanation = calculationExplanation();

        // Freeze payer 2 in applied evidence while keeping payer 3 planned and payer 2 renamed in current data.
        explanation.contributions[0].payerRegistrationId = 2;
        const pool: InvoiceAppliedTakeoversInput = {status: 'CLOSED',
            takeovers: [{payerRegistrationId: 3, beneficiaryRegistrationId: 1}],
            calculationSnapshot: {settledRegistrationIds: [1],
                takeovers: [{payerRegistrationId: 2, beneficiaryRegistrationId: 1}], explanation}};

        // Read the notice through the real saved-history presenter and require the frozen identity.
        const notice = invoiceSettledShareNotice(pool, calculationShare({baseShareAmount: 0, shareAmount: 0}), [
            {id: 2, name: 'Changed current name'}, {id: 3, name: 'Pending payer'},
        ]);
        expect(notice!.label).toBe('Covered by Another private name · settlement retained');
        expect(notice!.description).toContain("Another private name now covers this participant's share");
        expect(notice!.description).toContain('Previously recorded payments or refunds');

        // The notice explains retention without inventing an original gross transfer or a chronological ledger.
        expect(JSON.stringify(notice)).not.toMatch(/Changed current name|Pending payer|\d+\.\d{2}|base share/u);
    });

    /**
     * Supply saved covering-pair evidence without a saved payer name.
     * Require explicit participant data to provide the label when available and localized Participant #2 otherwise.
     * Both calls use the same retained share; identity fallback does not reconstruct absent financial history.
     */
    it('uses explicit participant data or a localized identity when a saved covering payer has no name', () => {
        const pool: InvoiceAppliedTakeoversInput = {status: 'CLOSED', calculationSnapshot: {
                settledRegistrationIds: [1], takeovers: [{payerRegistrationId: 2, beneficiaryRegistrationId: 1}],
            }};

        // Use explicit participant data first, then independently require the localized missing-name fallback.
        expect(invoiceSettledShareNotice(pool, calculationShare(), [{id: 2, name: 'Known payer'}])!.label)
            .toBe('Covered by Known payer · settlement retained');
        expect(invoiceSettledShareNotice(pool, calculationShare())!.label)
            .toBe('Covered by Participant #2 · settlement retained');
    });

    /**
     * Offer current takeover planning and exemption data without the required frozen settlement evidence.
     * Require null notices for unsupported history, an open pool, a missing snapshot and a missing registration.
     * A zero paid balance or current planning cannot independently establish a retained historical transfer.
     */
    it('requires saved transfer evidence and never treats current planning or automatic zero balances as history', () => {
        const pool: InvoiceAppliedTakeoversInput = {status: 'CLOSED',
            takeovers: [{payerRegistrationId: 2, beneficiaryRegistrationId: 1}],
            calculationSnapshot: {takeovers: [], assignments: [{registrationId: 1, isExempt: true}]}};

        // Challenge each missing-history prerequisite without allowing current planning or a zero paid balance to supply it.
        expect(invoiceSettledShareNotice(pool, calculationShare({shareAmount: 0, isPaid: true}))).toBeNull();
        expect(invoiceSettledShareNotice({...pool, status: 'OPEN'}, calculationShare())).toBeNull();
        expect(invoiceSettledShareNotice({...pool, calculationSnapshot: null}, calculationShare())).toBeNull();
        expect(invoiceSettledShareNotice(pool, calculationShare({registrationId: undefined}))).toBeNull();
    });

    /**
     * Use reason to select a frozen exemption or covering transfer for the same retained participant.
     * Require participant wording to address the reader and retain prior payments/refunds, then compare organizer wording.
     * The two audience projections share evidence while keeping their distinct pronouns and explanation text.
     */
    it.each(['exempt', 'covered'] as const)('addresses the %s participant directly while leaving organizer wording unchanged', (reason) => {
        const pool: InvoiceAppliedTakeoversInput = {status: 'CLOSED', calculationSnapshot: {
                settledRegistrationIds: [1], assignments: [{registrationId: 1, isExempt: true}],
                takeovers: reason === 'covered' ? [{payerRegistrationId: 2, beneficiaryRegistrationId: 1}] : [],
            }};

        // Read participant-directed wording from the same frozen exemption or covering evidence.
        const participant = invoiceSettledShareNotice(pool, calculationShare(), [{id: 2, name: 'Known payer'}], 'participant')!;
        expect(participant.description).toContain(reason === 'covered' ? 'Known payer now covers your share' : 'You are now exempt');
        expect(participant.description).toContain('Your previously recorded payments or refunds stay with you');
        expect(participant.description).not.toContain('this participant');

        // A separate organizer read retains third-person wording rather than leaking the participant presentation choice.
        const organizer = invoiceSettledShareNotice(pool, calculationShare(), [{id: 2, name: 'Known payer'}])!;
        expect(organizer.description).toContain('this participant');
    });
});

/**
 * Inspect applied coverage and pending differences using current planning versus frozen calculation evidence.
 * Cases distinguish missing evidence, explicit empty arrays, older contribution attribution and malformed legacy JSON.
 * Pair identity and defensive copying preserve the saved baseline without exposing mutable persistence objects.
 */
describe('applied invoice coverage', () => {

    /**
     * Provide different current and frozen takeover pairs for a closed pool.
     * Require applied pairs from the snapshot and detect pending differences against current planning.
     * Mutate the returned pair to verify it is a copy and the original persistence-shaped input remains unchanged.
     */
    it('uses closed-pool saved coverage instead of pending changes and never exposes persistence objects', () => {
        const pool: InvoiceAppliedTakeoversInput = {status: 'CLOSED',
            takeovers: [{payerRegistrationId: 2, beneficiaryRegistrationId: 3}],
            calculationSnapshot: {takeovers: [{payerRegistrationId: 1, beneficiaryRegistrationId: 3}]}};
        const before = structuredClone(pool);

        // Closed-pool projection selects the frozen pair and compares it with current planning.
        const applied = invoiceAppliedTakeovers(pool);
        expect(applied).toEqual([{payerRegistrationId: 1, beneficiaryRegistrationId: 3}]);
        expect(invoiceHasAppliedTakeoverEvidence(pool)).toBe(true);
        expect(invoiceHasPendingTakeovers(pool)).toBe(true);

        // Mutating a returned pair must not mutate the source snapshot.
        applied[0].payerRegistrationId = 99;
        expect(pool).toEqual(before);
    });

    /**
     * Save an explicit empty takeover array beside both current planning and older contribution attribution.
     * Require the empty array to win while still proving an applied baseline and pending current coverage.
     * An empty saved result is authoritative evidence, not missing data to be replaced by a fallback.
     */
    it('treats an explicitly saved empty list as authoritative even when other evidence contains coverage', () => {
        const explanation = calculationExplanation();

        // Keep older attributed coverage and current planning beside an explicitly saved empty takeover list.
        explanation.contributions[1].payerRegistrationId = 1;
        const pool: InvoiceAppliedTakeoversInput = {status: 'CLOSED',
            takeovers: [{payerRegistrationId: 1, beneficiaryRegistrationId: 2}],
            calculationSnapshot: {takeovers: [], explanation}};

        // The empty list is authoritative baseline evidence and still detects current pending coverage.
        expect(invoiceAppliedTakeovers(pool)).toEqual([]);
        expect(invoiceHasAppliedTakeoverEvidence(pool)).toBe(true);
        expect(invoiceHasPendingTakeovers(pool)).toBe(true);
    });

    /**
     * Omit the saved takeover array but retain historical contribution-to-payer attribution.
     * Require the applied pair reconstructed from that saved attribution rather than the contradictory current pair.
     * The recovered baseline must permit pending-difference detection without consulting present participant names.
     */
    it('recovers older applied pairs only from saved contribution attribution', () => {
        const explanation = calculationExplanation();

        // Preserve saved contribution attribution but omit the newer explicit takeover array.
        explanation.contributions[1].payerRegistrationId = 1;
        const pool: InvoiceAppliedTakeoversInput = {status: 'CLOSED',
            takeovers: [{payerRegistrationId: 3, beneficiaryRegistrationId: 2}],
            calculationSnapshot: {explanation}};

        // Only that older saved attribution recovers the applied baseline against current planning.
        expect(invoiceAppliedTakeovers(pool)).toEqual([{payerRegistrationId: 1, beneficiaryRegistrationId: 2}]);
        expect(invoiceHasAppliedTakeoverEvidence(pool)).toBe(true);
        expect(invoiceHasPendingTakeovers(pool)).toBe(true);
    });

    /**
     * Provide closed-pool current planning with either a null snapshot or a snapshot lacking numeric evidence.
     * Require no applied pairs, no established historical baseline and no pending-change claim.
     * Missing evidence cannot be replaced by present planning or an otherwise non-null legacy JSON object.
     */
    it('does not invent baseline legacy applied coverage from current pending maps or notes', () => {
        const pool: InvoiceAppliedTakeoversInput = {status: 'CLOSED',
            takeovers: [{payerRegistrationId: 1, beneficiaryRegistrationId: 2}], calculationSnapshot: null};

        // A missing snapshot supplies no applied baseline or meaningful pending comparison.
        expect(invoiceAppliedTakeovers(pool)).toEqual([]);
        expect(invoiceHasAppliedTakeoverEvidence(pool)).toBe(false);
        expect(invoiceHasPendingTakeovers(pool)).toBe(false);
        expect(invoiceAppliedTakeovers({status: 'CLOSED'})).toEqual([]);

        // A non-null legacy snapshot still cannot establish a baseline without either numeric source.
        pool.calculationSnapshot = {};
        expect(invoiceHasAppliedTakeoverEvidence(pool)).toBe(false);
        expect(invoiceHasPendingTakeovers(pool)).toBe(false);
        expect(invoiceAppliedTakeovers(pool)).toEqual([]);
    });

    /**
     * Start with an explicitly saved empty contribution list, then introduce malformed null takeover JSON.
     * Require the empty list to establish a baseline and the later valid saved contribution attribution to recover pairs.
     * The malformed list must not override usable saved evidence or create a spurious pending difference.
     */
    it('uses a saved empty contribution list as evidence and safely ignores malformed takeover lists', () => {
        const explanation = calculationExplanation();

        // An explicitly saved empty contribution list is evidence even when it contains no coverage.
        explanation.contributions = [];
        const pool: InvoiceAppliedTakeoversInput = {status: 'CLOSED',
            takeovers: [{payerRegistrationId: 1, beneficiaryRegistrationId: 2}],
            calculationSnapshot: {explanation}};
        expect(invoiceHasAppliedTakeoverEvidence(pool)).toBe(true);
        expect(invoiceAppliedTakeovers(pool)).toEqual([]);
        expect(invoiceHasPendingTakeovers(pool)).toBe(true);

        // Persisted legacy JSON can predate today's type contract. Its saved contribution attribution,
        // rather than a null takeover list or current pending pairs, remains the usable evidence.
        explanation.contributions = calculationExplanation().contributions;
        explanation.contributions[1].payerRegistrationId = 1;
        const malformed: InvoiceAppliedTakeoversInput = JSON.parse(JSON.stringify(pool));
        Object.assign(malformed.calculationSnapshot!, {takeovers: null});

        // Malformed takeover JSON must fall back to valid saved attribution before comparing pending pairs.
        expect(invoiceHasAppliedTakeoverEvidence(malformed)).toBe(true);
        expect(invoiceAppliedTakeovers(malformed)).toEqual([{payerRegistrationId: 1, beneficiaryRegistrationId: 2}]);
        expect(invoiceHasPendingTakeovers(malformed)).toBe(false);
    });

    /**
     * Use status for an open, uncalculated pool containing different current and frozen takeover arrays.
     * Require the current pairs to be the applied view and treat them as the available baseline.
     * The unused old snapshot must not create a pending-change warning before a closed calculation applies it.
     */
    it.each(['OPEN'])('uses current uncalculated coverage for %s without claiming pending saved changes', (status) => {
        const pool: InvoiceAppliedTakeoversInput = {status,
            takeovers: [{payerRegistrationId: 2, beneficiaryRegistrationId: 3}],
            calculationSnapshot: {takeovers: [{payerRegistrationId: 1, beneficiaryRegistrationId: 3}]}};

        // An uncalculated pool uses its current pair set rather than treating an old snapshot as pending history.
        expect(invoiceAppliedTakeovers(pool)).toEqual([{payerRegistrationId: 2, beneficiaryRegistrationId: 3}]);
        expect(invoiceHasAppliedTakeoverEvidence(pool)).toBe(true);
        expect(invoiceHasPendingTakeovers(pool)).toBe(false);
    });

    /**
     * Compare current and saved takeover sets with reversed order and duplicate current entries.
     * Require pair-identity equality, the saved pair sequence and unchanged source data.
     * Ordering and duplicate entries cannot create a pending coverage change.
     */
    it('compares pair identity instead of order, duplicate entries or unrelated current participant names', () => {
        const pool: InvoiceAppliedTakeoversInput = {status: 'CLOSED', takeovers: [
                {payerRegistrationId: 5, beneficiaryRegistrationId: 3},
                {payerRegistrationId: 1, beneficiaryRegistrationId: 4},
                {payerRegistrationId: 1, beneficiaryRegistrationId: 4},
            ], calculationSnapshot: {takeovers: [
                    {payerRegistrationId: 1, beneficiaryRegistrationId: 4},
                    {payerRegistrationId: 5, beneficiaryRegistrationId: 3},
                ]}};
        const before = structuredClone(pool);

        // Compare pair sets by identity while preserving the saved projection order and all input objects.
        expect(invoiceHasPendingTakeovers(pool)).toBe(false);
        expect(invoiceAppliedTakeovers(pool)).toEqual(before.calculationSnapshot!.takeovers);
        expect(pool).toEqual(before);
    });
});

/**
 * Inspect contextual pool and settlement summary rows against current costs and frozen accounting facts.
 * Cases use literal signed due, credit, transfer and rounding expectations, including decimal-string amounts.
 * Current totals, carried credits and transfers recorded in this calculation must retain their separate meanings.
 */
describe('contextual invoice pool summaries', () => {

    /**
     * Combine changed current costs with frozen bases, opposing carried credits and one recorded payment.
     * Require distinct literal primary, source-detail and saved-history rows, including the 0.01 frozen rounding difference.
     * Current source costs must not rewrite saved accounting, and the pool input must remain unchanged.
     */
    it('separates current costs from saved credits, transfers and rounding against the frozen base', () => {
        const pool: InvoicePoolSummaryInput = {status: 'CLOSED', totalAmount: 125, invoiceAmount: 120,
            payableAmount: 110, openAmount: 12, surcharges: [
                {registrationId: 1, amount: 10, subtractFromPool: true},
                {registrationId: 1, amount: 5, subtractFromPool: false},
            ], calculationSnapshot: {explanation: calculationExplanation()}, shares: [
                calculationShare({baseShareAmount: 75.01, invoiceCreditAmount: 10, paymentCreditAmount: 20,
                    shareAmount: 45.01, isPaid: true}),
                calculationShare({registrationId: 2, baseShareAmount: 25, paymentCreditAmount: -20, shareAmount: 45}),
            ]};
        const before = structuredClone(pool);

        // Project current primary/source totals separately from the frozen credit and recorded-payment evidence.
        const summary = invoicePoolSummary(pool);
        expect(summary.primary.map(row => [row.key, row.amount])).toEqual([
            ['totalAmount', 125], ['payableAmount', 110], ['outstandingAmount', 45], ['creditAmount', 0],
        ]);
        expect(summary.details.map(row => [row.key, row.amount])).toEqual([
            ['invoiceAmount', 120], ['redistributedSurcharges', 10], ['additionalSurcharges', 5], ['openAmount', 12],
        ]);
        expect(summary.details.at(-1)!.label).toBe('Accepted invoice costs');

        // Saved rows retain opposing carried credits, the actual paid share and rounding against the frozen bases.
        expect(summary.saved.map(row => [row.key, row.amount])).toEqual([
            ['invoiceCreditAmount', 10], ['paymentCreditAmount', 0], ['paymentsReceived', 45.01], ['roundingDifference', 0.01],
        ]);

        // Current source costs cannot retroactively alter the saved calculation's rounding or recorded transfers.
        expect(pool).toEqual(before);
    });

    /**
     * Give both redistribution modes positive and negative categories whose net amounts cancel.
     * Require all four gross detail categories alongside the applicable primary totals.
     * An open pool with no saved shares must produce no saved-history rows despite these current cost details.
     */
    it('retains all gross adjustment categories and a distinct base when each mode nets to zero', () => {
        const summary = invoicePoolSummary({status: 'OPEN', totalAmount: 100, invoiceAmount: 100, payableAmount: 100,
            surcharges: [{registrationId: 1, amount: 10, subtractFromPool: true},
            {registrationId: 2, amount: -10, subtractFromPool: true},
            {registrationId: 1, amount: 5, subtractFromPool: false},
            {registrationId: 2, amount: -5, subtractFromPool: false}]});

        // The open-pool totals retain every used gross category despite cancelling mode nets.
        expect(summary.primary.map(row => [row.key, row.amount])).toEqual([['totalAmount', 100], ['payableAmount', 100]]);
        expect(summary.details.map(row => [row.key, row.amount])).toEqual([
            ['invoiceAmount', 100], ['redistributedSurcharges', 10], ['redistributedRebates', -10],
            ['additionalSurcharges', 5], ['additionalRebates', -5],
        ]);
        expect(summary.saved).toEqual([]);
    });

    /**
     * Present identical source totals with an independently accepted invoice amount.
     * Require a single primary full total and only the applicable accepted-invoice detail.
     * A zero accepted amount must be omitted rather than adding redundant or unused source rows.
     */
    it('omits redundant and unused source totals but keeps applicable accepted invoice costs', () => {
        const summary = invoicePoolSummary({status: 'OPEN', totalAmount: 100, invoiceAmount: 100, payableAmount: 100, openAmount: 15});

        // Collapse redundant source totals but keep the independently accepted nonzero invoice-cost detail.
        expect(summary.primary).toEqual([{key: 'totalAmount', label: 'Full pool total', amount: 100}]);
        expect(summary.details).toEqual([{key: 'openAmount', label: 'Accepted invoice costs', amount: 15}]);

        // An explicit zero accepted cost does not require a detail row.
        expect(invoicePoolSummary({totalAmount: 100, invoiceAmount: 100, openAmount: 0}).details).toEqual([]);
    });

    /**
     * Supply authoritative current outstanding/refund totals that differ from the available share fixture.
     * Require those live totals to win and display the refund projection as a negative amount.
     * The share array must not silently replace explicit aggregate due values.
     */
    it('uses authoritative live due totals with a signed refund projection', () => {
        const summary = invoicePoolSummary({status: 'CLOSED', totalAmount: 75, outstandingAmount: 5, creditAmount: 8,
            shares: [calculationShare()]});

        // Explicit live due totals override share-derived values and keep refund presentation negative.
        expect(summary.primary.map(row => [row.key, row.amount])).toEqual([
            ['totalAmount', 75], ['outstandingAmount', 5], ['creditAmount', -8],
        ]);
    });

    /**
     * Provide one paid positive share and one paid negative share in a closed pool.
     * Require both due totals to remain explicit zeroes and recorded payment/refund rows to retain their signs.
     * A fully settled pool must not discard the historical transfers merely because nothing remains due.
     */
    it('preserves zero due totals and recorded payments or refunds after every share is settled', () => {
        const summary = invoicePoolSummary({status: 'CLOSED', totalAmount: 10, shares: [
                calculationShare({shareAmount: 10, isPaid: true}),
                calculationShare({registrationId: 2, shareAmount: -5, isPaid: true}),
            ]});

        // Both due categories remain visible zeroes after all supplied balances are settled.
        expect(summary.primary.map(row => [row.key, row.amount])).toEqual([
            ['totalAmount', 10], ['outstandingAmount', 0], ['creditAmount', 0],
        ]);

        // Recorded positive payments and negative refunds remain separate saved-history rows.
        expect(summary.saved.map(row => [row.key, row.amount])).toEqual([['paymentsReceived', 10], ['refundsPaid', -5]]);
    });

    /**
     * Mix paid/unpaid positive and negative shares, decimal strings and opposing prior-settlement credits.
     * Require six literal current-due, invoice-credit, carried-credit and recorded-transfer rows.
     * Only current paid shares contribute recorded transfers; prior opposing credits remain a distinct zero-net row.
     */
    it('counts only transfers recorded in this calculation and retains opposing prior credits separately', () => {
        const shares = [calculationShare({shareAmount: '15.00', paymentCreditAmount: 20, invoiceCreditAmount: 2, isPaid: 1}),
        calculationShare({registrationId: 2, shareAmount: '-5.00', paymentCreditAmount: -20, isPaid: true}),
        calculationShare({registrationId: 3, shareAmount: 7, isPaid: false}),
        calculationShare({registrationId: 4, shareAmount: -3, isPaid: 0})];
        const before = structuredClone(shares);

        // Compare current dues, carried credits and this calculation recorded transfers against six literal rows.
        expect(invoiceSettlementRows(shares)).toEqual([
            {key: 'outstandingAmount', label: 'Payments due', amount: 7},
            {key: 'creditAmount', label: 'Refunds due', amount: -3},
            {key: 'invoiceCreditAmount', label: 'Invoice credit', amount: 2},
            {key: 'paymentCreditAmount', label: 'Previously settled', amount: 0},
            {key: 'paymentsReceived', label: 'Payments received', amount: 15},
            {key: 'refundsPaid', label: 'Refunds paid', amount: -5},
        ]);
        expect(shares).toEqual(before);
    });

    /**
     * Add decimal-string 0.10 and 0.20 unpaid balances through the actual settlement-row presenter.
     * Require exact 0.30 due arithmetic with an explicit zero refund row and no inapplicable detail categories.
     * An empty supplied share list must yield no settlement rows.
     */
    it('aggregates decimal strings in cents and omits inapplicable settlement detail rows', () => {

        // Decimal-string balances must sum in cents without a binary-float artifact.
        expect(invoiceSettlementRows([calculationShare({shareAmount: '0.10'}), calculationShare({shareAmount: '0.20'})]))
            .toEqual([{key: 'outstandingAmount', label: 'Payments due', amount: 0.3},
            {key: 'creditAmount', label: 'Refunds due', amount: 0}]);

        // An empty supplied payer set has no settlement summary rows.
        expect(invoiceSettlementRows([])).toEqual([]);
    });
});

/**
 * Inspect finance catalog selection, named interpolation and plural grammar at the shared wording boundary.
 * Cases use literal text and count expectations, including unsupported locale fallback and Joi-owned placeholders.
 * Supplied user text remains uninterpreted, and missing required interpolation parameters fail explicitly.
 */
describe('invoice localization contract', () => {

    /**
     * Format a complete settlement message and an identity parameter containing braces and markup-like text.
     * Require named interpolation without recursively interpreting supplied text or altering its raw characters.
     * Omitting the required participant ID must throw the precise missing-parameter error.
     */
    it('formats complete messages with named parameters and leaves supplied text uninterpreted', () => {

        // Format the complete named settlement message before checking uninterpreted supplied identity text.
        expect(invoiceText('settlementHeading', {amount: '-25.00', status: 'Refunded'}))
            .toBe('Your calculated balance: -25.00 · Refunded');
        expect(invoiceText('participant', {id: '{name} <guest>'})).toBe('Participant #{name} <guest>');

        // Missing required interpolation data remains an explicit error.
        expect(() => invoiceText('participant')).toThrow('Missing invoice translation parameter: id');
    });

    /**
     * Use count as the explicit covered-participant quantity for singular, plural and 21-participant messages.
     * Require English output from both the selected English regional catalog and unsupported Russian locale fallback.
     * The fallback catalog must also determine plural grammar rather than inheriting unsupported-language rules.
     */
    it.each([1, 2, 21])('uses the selected catalog’s plural rules for %s covered participants', (count) => {
        const expected = count === 1 ? 'Covers 1 participant' : `Covers ${count} participants`;
        expect(invoiceText('participantsCovered', {count}, 'en-GB')).toBe(expected);

        // An unsupported language must fall back in both wording and grammar, rather than apply
        // that language's plural rules to English text (Russian treats 21 as a singular category).
        expect(invoiceText('participantsCovered', {count}, 'ru-RU')).toBe(expected);
    });

    /**
     * Compare normalized English regional catalog selection with unsupported-locale fallback.
     * Require both to resolve to the English catalog and retain the validation message internal Joi placeholder.
     * Locale normalization and message interpolation must not consume a placeholder owned by the validator.
     */
    it('selects regional catalogs predictably and preserves Joi’s own field placeholders', () => {
        expect(getInvoiceCatalog('EN-gb')).toBe(getInvoiceCatalog('en'));
        expect(getInvoiceCatalog('unsupported locale')).toBe(getInvoiceCatalog('en'));

        // Catalog selection must not consume the validation placeholder owned by Joi.
        expect(invoiceText('validationRequired')).toBe('Enter a value for {{#label}}.');
    });
});
