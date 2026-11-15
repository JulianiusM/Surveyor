/**
 * Exercises payer-specific saved-settlement message composition and its actual HTML/text rendering.
 * Explicit signed balances and frozen numeric contributions protect own/covered calculations, remaining credits,
 * exemption/zero-weight explanations and privacy from unrelated payers.
 * Legacy notes retain authored text without inventing missing attendance data; independent ordering checks keep
 * action, notes, stale context and one complete disclosure in their intended positions.
 * These fixtures invoke no calculator, database or SMTP delivery; expected saved numbers and rendered text remain
 * independent inputs/assertions.
 */

import {describe, expect, it} from 'vitest';
import {buildInvoiceSettlementEmail} from '../../src/backend/modules/invoice/settlement/settlementEmail';
import {renderEmail} from '../../src/backend/modules/email';
import type {InvoiceSettlementNotice} from '../../src/types/server/InvoicePoolTypes';

/**
 * Build one saved payer notice with explicit Event/pool/action context and a baseline remaining balance.
 * The supplied share overrides replace only selected saved monetary/status fields inside a fresh share object.
 * This creates no calculated expectation or notification delivery; cases independently inspect the real presenter
 * output.
 */
function notice(share: Partial<InvoiceSettlementNotice['share']> = {}): InvoiceSettlementNotice {
    return {
        eventTitle: 'Shared trip', poolName: 'Travel', eventUrl: 'https://example.test/event/trip',
        actor: 'Organizer', reason: 'requested', needsRecalculation: false, payerName: 'Taylor Morgan',
        share: {registrationId: 1, baseShareAmount: 75, extraAmount: 0, invoiceCreditAmount: 0,
            paymentCreditAmount: 50, shareAmount: 25, isPaid: false, ...share},
    };
}

/**
 * Build independently stated frozen numeric provenance for one payer's own contribution, covered participant and an
 * unrelated payer.
 * Explicit attendance, factor, weight numerator/denominator and base-share numbers let message cases distinguish saved
 * evidence from current inputs or invented examples.
 * Return a fresh explanation without calling the allocator; the real message owner must limit its explanation to the
 * intended payer.
 */
function calculation(): NonNullable<InvoiceSettlementNotice['explanation']> {
    return {
        version: 1, distributionMethod: 'NIGHTS', roundUpShares: true,
        invoiceAmount: 100, redistributedAmount: 0, distributableAmount: 100,
        assignedParticipants: 3, exemptParticipants: 0, attendanceUnits: 3, eligibleAttendanceUnits: 3,
        effectiveWeight: 4, weightDenominator: '40000',
        adjustmentTotals: {redistributedSurcharges: 0, redistributedRebates: 0, additionalSurcharges: 0, additionalRebates: 0},
        contributions: [
            {registrationId: 1, payerRegistrationId: 1, name: 'Taylor Morgan', attendanceWeight: 1, factor: 2,
                isExempt: false, effectiveWeight: 2, weightNumerator: '20000', baseShareAmount: 50},
            {registrationId: 2, payerRegistrationId: 1, name: 'Casey Rivera', attendanceWeight: 1, factor: 1,
                isExempt: false, effectiveWeight: 1, weightNumerator: '10000', baseShareAmount: 25},
            {registrationId: 3, payerRegistrationId: 3, name: 'Alex Jordan', attendanceWeight: 1, factor: 1,
                isExempt: false, effectiveWeight: 1, weightNumerator: '10000', baseShareAmount: 25},
        ],
    };
}

/**
 * Compose private saved-share notices and render selected results without recalculating money, persisting
 * transfers or delivering mail.
 */
describe('invoice settlement emails', () => {

    /**
     * For paid positive and refunded negative balances, retain the original signed heading and omit duplicate
     * derived balance/transfer rows.
     */
    it("preserves the original paid and refunded balances without duplicate derived rows", () => {
        for (const shareAmount of [25, -25]) {

            const result = buildInvoiceSettlementEmail(notice({paymentCreditAmount: 75 - shareAmount, shareAmount, isPaid: true}));
            expect(result.heading).toBe(`Your calculated balance: ${shareAmount.toFixed(2)} · ${shareAmount < 0 ? 'Refunded' : 'Paid'}`);
            expect(result.details).toContainEqual({label: 'Your payment status', value: shareAmount < 0 ? 'Refunded' : 'Paid'});
            expect(result.details).toContainEqual({label: 'Your previous payments or refunds', value: (75 - shareAmount).toFixed(2)});

            // The signed heading preserves the original transfer without duplicate or zeroed derived amount rows.
            expect(result.details?.some(detail => ['Your calculated balance', 'Calculated share', 'Your recorded payment or refund',
                'Your unsettled balance', 'Amount due', 'Amount owed to you'].includes(detail.label))).toBe(false);
        }
    });

    /**
     * Compare explicit earlier-credit and remaining-balance pairs with literal due/refund headings while
     * retaining the saved base cost.
     */
    it("reports signed balances after earlier payments or refunds", () => {
        for (const [paymentCreditAmount, shareAmount, heading] of [
            [50, 25, 'Your calculated balance: 25.00 · Payment due'],
            [100, -25, 'Your calculated balance: -25.00 · Refund due'],
        ] as const) {

            const result = buildInvoiceSettlementEmail(notice({paymentCreditAmount, shareAmount}));
            expect(result.heading).toBe(heading);
            expect(result.details).toContainEqual({label: 'Your base share', value: '75.00'});
            expect(result.details).toContainEqual({label: 'Your previous payments or refunds', value: paymentCreditAmount.toFixed(2)});
        }
    });

    /**
     * Present a zero balance as no payment and retain stale-calculation context in the visible prose without
     * adding a separate notice field.
     */
    it('describes zero calculated balance as requiring no payment and identifies a saved calculation awaiting an update', () => {
        const result = buildInvoiceSettlementEmail({...notice({paymentCreditAmount: 75, shareAmount: 0}), needsRecalculation: true});
        expect(result.heading).toBe('Your calculated balance: 0.00 · No payment');
        expect(result.details).toContainEqual({label: 'Your payment status', value: 'No payment'});
        expect(result.paragraphs!.join(' ')).toContain('saved settlement');
        expect(result.paragraphs!.join(' ')).toContain('a new calculation may change your balance');
        expect(result.notice).toBeUndefined();
    });

    /**
     * Format independently supplied own/covered numeric provenance into ordered formulas, omit unrelated payer
     * data and preserve the complete input scene.
     */
    it('formats the complete actual payer calculation with every own and covered contribution', () => {
        const input = {...notice(), explanation: calculation()};
        const before = structuredClone(input);
        const result = buildInvoiceSettlementEmail(input);
        const group = result.sectionGroups![0];
        const sections = group.sections;

        // Literal formulas distinguish the payer's own factor from the covered participant and their combined saved base share.
        expect(group).toMatchObject({title: 'Calculation explanation', disclosure: true});
        expect(sections.find(section => section.title === 'Base share for Taylor Morgan')!.formula).toEqual({
            terms: [{label: 'Base to distribute', value: '100.00'},
            {label: 'Nights stayed', value: '1', operator: '×'},
            {label: 'Share factor', value: '2', operator: '×'},
            {label: 'Total weight', value: '4', operator: '÷'}],
            result: {label: 'Base share', value: '50.00'}, note: 'Rounded up to cents.',
        });
        expect(sections.find(section => section.title === 'Base share for Casey Rivera')!.formula).toMatchObject({
            terms: [{value: '100.00'}, {label: 'Nights stayed', value: '1'}, {label: 'Share factor', value: '1'}, {value: '4'}],
            result: {label: 'Base share', value: '25.00'},
        });
        const coverage = sections.find(section => section.title === 'Participants covered by Taylor Morgan')!;
        expect(coverage.paragraphs).toEqual(['Covers 1 other participant']);
        expect(coverage.items).toEqual(['Casey Rivera']);
        expect(sections.indexOf(coverage)).toBeLessThan(sections.findIndex(section => section.title === 'Base share for Casey Rivera'));
        expect(sections.find(section => section.title === 'Combined base shares')!.formula).toEqual({
            terms: [{label: 'Base share for Taylor Morgan', value: '50.00'},
            {label: 'Base share for Casey Rivera', value: '25.00', operator: '+'}],
            result: {label: 'Base share', value: '75.00'},
        });
        expect(sections.find(section => section.title === 'Calculated balance for Taylor Morgan')!.formula).toEqual({
            terms: [{label: 'Base share', value: '75.00'}, {label: 'Previously settled', value: '50.00', operator: '−'}],
            result: {label: 'Calculated balance', value: '25.00'},
        });
        expect(JSON.stringify(sections)).not.toMatch(/Alex Jordan|Participant A|Payer A|example|surcharge|rebate|invoice credit/iu);

        // Contribution metadata is not an immutable saved note; retain the full
        // calculated formula without inventing a second notes presentation.
        expect(result.sections).toEqual([]);
        expect(JSON.stringify(result.sectionGroups)).not.toMatch(/Saved source notes|Your saved calculation notes|You stayed/u);
        expect(result.heading).toBe('Your calculated balance: 25.00 · Payment due');
        expect(input).toEqual(before);
    });

    /**
     * Retain the saved base share but omit unused adjustment, invoice-credit and previous-transfer rows from an
     * unadjusted initial notice.
     */
    it('keeps the unused component rows out of an unadjusted first-calculation notice', () => {
        const result = buildInvoiceSettlementEmail(notice({paymentCreditAmount: 0, shareAmount: 75}));
        expect(result.details).toContainEqual({label: 'Your base share', value: '75.00'});
        expect(result.details?.some(detail => ['Your adjustments', 'Your invoice credit', 'Your previous payments or refunds'].includes(detail.label))).toBe(false);
    });

    /**
     * Recover the four distinct signed adjustment categories from supplied frozen rows when older numeric
     * provenance lacks aggregate totals.
     */
    it('uses frozen adjustment provenance to explain cancelling categories in older numeric snapshots', () => {
        const input = {...notice(), explanation: calculation(), savedAdjustments: [
                {registrationId: 1, amount: 20, subtractFromPool: true},
                {registrationId: 1, amount: -20, subtractFromPool: true},
                {registrationId: 2, amount: 5, subtractFromPool: false},
                {registrationId: 2, amount: -5, subtractFromPool: false},
            ]};
        delete input.explanation.adjustmentTotals;
        const result = buildInvoiceSettlementEmail(input);

        // Net zero cannot erase the distinction between redistribution and changes added after the split.
        const sections = result.sectionGroups![0].sections;
        expect(sections[0].formula!.terms).toEqual([{label: 'Invoice costs', value: '100.00'},
        {label: 'Redistributed surcharges', value: '20.00', operator: '−'},
        {label: 'Redistributed rebates', value: '-20.00', operator: '−'}]);
        expect(sections.some(section => section.title === 'Full pool total')).toBe(false);
        expect(sections.some(section => section.formula?.result.label === 'Full pool total')).toBe(false);
        const balance = sections.find(section => section.title === 'Calculated balance for Taylor Morgan')!.formula!;
        expect(balance.terms.map(term => [term.label, term.value])).toEqual([
            ['Base share', '75.00'], ['Redistributed surcharges', '20.00'], ['Redistributed rebates', '-20.00'],
            ['On-top surcharges', '5.00'], ['On-top rebates', '-5.00'], ['Previously settled', '50.00'],
        ]);
        expect(balance.result.value).toBe('25.00');
        expect(result.details?.filter(detail => /surcharge|rebate/i.test(detail.label))).toHaveLength(4);
    });

    /**
     * Retain the literal invoice credit, negative previous transfer and resulting refund balance in the payer's
     * saved presentation.
     */
    it('preserves negative refunds carried from an earlier calculation', () => {
        const result = buildInvoiceSettlementEmail(notice({baseShareAmount: 50, invoiceCreditAmount: 100,
            paymentCreditAmount: -10, shareAmount: -40}));
        expect(result.heading).toBe('Your calculated balance: -40.00 · Refund due');
        expect(result.details).toContainEqual({label: 'Your invoice credit', value: '100.00'});
        expect(result.details).toContainEqual({label: 'Your previous payments or refunds', value: '-10.00'});
    });

    /**
     * Keep legacy notes visible and escaped while explaining absent numeric provenance without inventing
     * participant, attendance or factor inputs.
     */
    it('retains legacy saved notes without inventing missing attendance numbers and escapes them in the email', () => {
        const note = 'Saved receipt <img src=x onerror=alert(1)> & travel rebate';
        const result = buildInvoiceSettlementEmail(notice({note}));
        const sections = result.sectionGroups![0].sections;
        expect(sections.find(section => section.title === 'Base calculation')!.paragraphs!.join(' ')).toContain('inputs were not saved');
        expect(sections[0].formula).toBeUndefined();
        expect(JSON.stringify(sections)).not.toMatch(/Participant A|Nights stayed|Days attended|Share factor/u);
        expect(result.sections).toEqual([{title: 'Saved calculation notes', items: [note]}]);
        expect(sections.some(section => section.items?.includes(note))).toBe(false);
        const rendered = renderEmail('Saved invoice share', result, {name: 'Taylor', address: 'taylor@example.test'});

        // Structured notes remain readable text in both representations, never executable email markup.
        expect(rendered.text).toContain(note);
        expect(rendered.html).toContain('&lt;img src=x onerror=alert(1)&gt; &amp; travel rebate');
        expect(rendered.html).not.toContain('<img src=x onerror=alert(1)>');
    });

    /**
     * With zero own weight, retain named attendance/factor metrics and the covered participant's saved formula,
     * excluding unrelated payer data.
     */
    it.each([{reason: 'zero factor', attendance: 3, factor: 0, totalAttendance: 5, metrics: [
                {label: 'Nights stayed', value: '3'}, {label: 'Share factor', value: '0'},
                {label: 'Distribution weight', value: '0'}, {label: 'Base share', value: '0.00'},
            ]}])('includes named saved inputs for $reason while preserving covered calculations', (scenario) => {
        const explanation = calculation();
        explanation.attendanceUnits = scenario.totalAttendance;
        explanation.eligibleAttendanceUnits = scenario.totalAttendance;
        explanation.effectiveWeight = 2;
        explanation.weightDenominator = '20000';
        Object.assign(explanation.contributions[0], {attendanceWeight: scenario.attendance, factor: scenario.factor,
            effectiveWeight: 0, weightNumerator: '0', baseShareAmount: 0});
        explanation.contributions[1].baseShareAmount = 50;
        explanation.contributions[2].baseShareAmount = 50;
        const result = buildInvoiceSettlementEmail({...notice({baseShareAmount: 50, shareAmount: 0}), explanation});
        const sections = result.sectionGroups![0].sections;
        const own = sections.find(section => section.title === 'Base share for Taylor Morgan')!;

        // Zero own weight needs factual metrics instead of a division formula; the separately covered contribution remains explainable.
        expect(own.details).toEqual(scenario.metrics);
        expect(own.paragraphs!.join(' ')).toContain('no positive distribution weight');
        expect(own.formula).toBeUndefined();
        expect(sections.find(section => section.title === 'Base share for Casey Rivera')!.formula!.result.value).toBe('50.00');
        expect(JSON.stringify(sections)).not.toMatch(/Alex Jordan|Participant A|Payer A|NaN|Infinity/u);
        const rendered = renderEmail('Saved invoice share', result, {name: 'Taylor Morgan', address: 'taylor@example.test'});
        expect(rendered.text).toContain(`Nights stayed: ${scenario.attendance}`);
        expect(rendered.text).toContain('Distribution weight: 0');
        expect(rendered.text).toContain('Base share: 0.00');
    });

    /**
     * Give an unmatched former payer only their own retained credit/refund formula and preserve its leading
     * subtraction through real text rendering.
     */
    it('explains a former payer refund using only their own credit and preserves leading subtraction in text', () => {
        const input = {...notice({registrationId: 99, baseShareAmount: 0, paymentCreditAmount: 15, shareAmount: -15}),
            payerName: 'Former payer', explanation: calculation()};
        const result = buildInvoiceSettlementEmail(input);
        const sections = result.sectionGroups![0].sections;
        const balance = sections.find(section => section.title === 'Calculated balance for Former payer')!.formula!;
        expect(balance).toEqual({terms: [{label: 'Previously settled', value: '15.00', operator: '−'}],
            result: {label: 'Calculated balance', value: '-15.00'}});
        expect(JSON.stringify(sections)).not.toMatch(/Taylor Morgan|Casey Rivera|Alex Jordan|Nights stayed|Base share for/u);
        const rendered = renderEmail('Saved invoice share', result, {name: 'Former payer', address: 'former@example.test'});
        expect(rendered.text).toContain('− Previously settled: 15.00 = Calculated balance: -15.00');
        expect(result.heading).toBe('Your calculated balance: -15.00 · Refund due');
    });

    /**
     * Check action/notes/disclosure order and one complete own/covered explanation in actual HTML/text,
     * retaining the supplied note fragments.
     */
    it('places the main action before saved notes and one complete calculation disclosure in both representations', () => {
        const items = ['Taylor Morgan: 1 night × factor 2', 'Casey Rivera covered by Taylor Morgan'];
        const note = items.join(' • ');
        const result = buildInvoiceSettlementEmail({...notice({note}), explanation: calculation()});
        expect(result.actionPosition).toBe('beforeSections');
        expect(result.sections).toEqual([{title: 'Saved calculation notes', items}]);
        expect(result.sections![0].formula).toBeUndefined();
        expect(JSON.stringify(result.sectionGroups)).not.toContain(items[1]);
        expect(result.sectionGroups![0].sections.find(section => section.title === 'Base share for Casey Rivera')!.formula!.result.value).toBe('25.00');
        expect(result.sectionGroups).toHaveLength(1);
        const rendered = renderEmail('Saved invoice share', result, {name: 'Taylor Morgan', address: 'taylor@example.test'});

        // Balance/status/context and the action remain visible without opening the optional full explanation.
        const actionHtml = rendered.html.indexOf('>View your invoice pool</a>');
        const notesHtml = rendered.html.indexOf('>Saved calculation notes</h2>');
        const explanationHtml = rendered.html.indexOf('<details');
        expect(actionHtml).toBeGreaterThan(rendered.html.indexOf('Your calculated balance: 25.00'));
        expect(actionHtml).toBeLessThan(notesHtml);
        expect(notesHtml).toBeLessThan(explanationHtml);
        expect(rendered.html).toMatch(/<summary[^>]*>Calculation explanation<\/summary>/u);
        expect(rendered.text.indexOf('View your invoice pool:')).toBeLessThan(rendered.text.indexOf('Saved calculation notes'));
        expect(rendered.text.indexOf('Saved calculation notes')).toBeLessThan(rendered.text.indexOf('Calculation explanation'));
        for (const item of items) {
            expect(rendered.text.indexOf(item)).toBeGreaterThan(-1);
            expect(rendered.text.indexOf(item)).toBeLessThan(rendered.text.indexOf('Calculation explanation'));
            expect(rendered.text.indexOf(item)).toBeLessThan(rendered.text.indexOf('Base share for Taylor Morgan'));
        }

        // The text alternative includes every real own/covered formula and the signed final result.
        expect(rendered.text).toContain('Base share for Taylor Morgan');
        expect(rendered.text).toContain('Base share for Casey Rivera');
        expect(rendered.text).toContain('Base to distribute: 100.00 × Nights stayed: 1 × Share factor: 2 ÷ Total weight: 4 = Base share: 50.00');
        expect(rendered.text).toContain('Base share: 75.00 − Previously settled: 50.00 = Calculated balance: 25.00');
        expect(rendered.text).toContain('Rounded up to cents.');
        expect(rendered.text.indexOf('Covers 1 other participant')).toBeLessThan(rendered.text.indexOf('Base share for Casey Rivera'));
        expect(rendered.text.indexOf('- Casey Rivera')).toBeLessThan(rendered.text.indexOf('Base share for Casey Rivera'));
        expect(rendered.html).toContain('Covers 1 other participant');
        const beneficiaryHtml = rendered.html.indexOf('>Casey Rivera</li>');
        expect(beneficiaryHtml).toBeGreaterThan(-1);
        expect(beneficiaryHtml).toBeLessThan(rendered.html.indexOf('>Base share for Casey Rivera</h2>'));
    });

    /**
     * Retain the supplied applied-responsibility notice and signed refund/zero status without replacing its
     * saved monetary balance.
     */
    it.each([-50,
        0])('explains an applied responsibility change with its saved signed balance of %s', (balance) => {
        const input = {...notice({baseShareAmount: 0, paymentCreditAmount: -balance, shareAmount: balance,
                isPaid: balance === 0}), reason: 'responsibility-changed' as const,
            settledShareNotice: {label: 'You are exempt · settlement retained',
                description: 'You are now exempt. Your previously recorded payments or refunds stay with you.'}};
        const result = buildInvoiceSettlementEmail(input);
        expect(result.heading).toContain(balance.toFixed(2));
        expect(result.paragraphs).toContain(input.settledShareNotice.description);
        expect(result.paragraphs![0]).toContain('Your payment responsibility changed');
        expect(result.details).toContainEqual({label: 'Your payment status', value: balance < 0 ? 'Refund due' : balance > 0 ? 'Payment due' : 'No payment'});
    });

    /**
     * Keep the stale-calculation warning before the real action in both representations and require one
     * occurrence in text.
     */
    it('shows material stale context before the action without repeating it after the calculation', () => {
        const result = buildInvoiceSettlementEmail({...notice(), explanation: calculation(), needsRecalculation: true});
        const rendered = renderEmail('Saved invoice share', result, {name: 'Taylor Morgan', address: 'taylor@example.test'});
        const warning = 'a new calculation may change your balance';
        expect(rendered.html.indexOf(warning)).toBeLessThan(rendered.html.indexOf('>View your invoice pool</a>'));
        expect(rendered.text.indexOf(warning)).toBeLessThan(rendered.text.indexOf('View your invoice pool:'));
        expect(rendered.text.match(/a new calculation may change your balance/gu)).toHaveLength(1);
    });
});
