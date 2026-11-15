/**
 * Exercises pure carried-payment projection and frozen applied responsibility after finance inputs change.
 * Independent signed credit/transfer examples protect consumed versus remaining balances, integer cents, deterministic
 * payer grouping, exemption zeros and removed-registration filtering.
 * Additional actual calculation/presentation cases retain factual attendance notes and applied snapshot
 * payer/exemption attribution instead of borrowing pending inputs.
 * These scalar fixtures establish projection and saved-evidence interpretation without writing settlements, opening
 * transactions or delivering notifications.
 */

import {describe, expect, it} from 'vitest';
import {collectSettledRegistrationIds, projectInvoiceShares} from '../../src/backend/modules/invoice/settlement/settlements';
import {preparePoolCalculation} from '../../src/backend/modules/invoice/calculation/calculation';
import {invoiceSettledShareImpact} from '../../src/backend/modules/invoice/calculation/coverage';
import type {PreviousInvoiceShare} from '../../src/types/server/InvoicePoolTypes';
import type {EventInvoicePool} from '../../src/backend/modules/database/entities/event/EventInvoicePool';
import type {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import type {ParticipantRow} from '../../src/types/server/EventTypes';

/**
 * Project recorded transfer evidence into active carried balances using supplied rows, independently of
 * settlement writes or live registration queries.
 */
describe('active carried invoice settlements', () => {

    /**
     * Consume either signed credit after its matching recorded correcting transfer, preserving original input
     * rows and an empty repeat projection.
     */
    it.each([50, -25])('removes signed credit %s after its completed correcting transfer', credit => {
        const previous = [{registrationId: 1, paymentCreditAmount: credit, shareAmount: -credit, isPaid: true,
            paidAt: new Date('2026-10-03T12:00:00Z')}];
        const before = structuredClone(previous);
        const projected = projectInvoiceShares(previous, [], [1]);
        expect(projected).toEqual([]);
        expect(collectSettledRegistrationIds(previous, [1])).toEqual([]);
        expect(projectInvoiceShares(projected, [], [1])).toEqual([]);
        expect(previous).toEqual(before);
    });

    /**
     * Retain both signs of unrecorded correcting balances as active credit without changing the supplied unpaid
     * state.
     */
    it.each([50, -25])('keeps the signed %s credit and correcting balance until its transfer is recorded', (credit) => {
        const previous = [{registrationId: 1, paymentCreditAmount: credit, shareAmount: -credit, isPaid: false}];
        expect(collectSettledRegistrationIds(previous)).toEqual([1]);
        expect(projectInvoiceShares(previous, [], [1])).toMatchObject([
            {registrationId: 1, paymentCreditAmount: credit, shareAmount: -credit, isPaid: false},
        ]);
        expect(previous[0].isPaid).toBe(false);
    });

    /**
     * Apply the literal twenty-unit correcting transfer to fifty units of credit and carry the remaining thirty
     * as unpaid refund balance.
     */
    it('preserves only the remaining credit after a correcting transfer consumes part of it', () => {
        const previous = [{registrationId: 1, paymentCreditAmount: 50, shareAmount: -20, isPaid: true}];
        expect(collectSettledRegistrationIds(previous)).toEqual([1]);
        expect(projectInvoiceShares(previous, [], [1])).toMatchObject([
            {registrationId: 1, paymentCreditAmount: 30, shareAmount: -30, isPaid: false},
        ]);
    });

    /**
     * Omit a fully consumed zero row despite its historical paid timestamp, without treating that timestamp as
     * active monetary evidence.
     */
    it('does not keep a consumed legacy zero row alive from its recorded date', () => {
        const previous = [{registrationId: 1, paymentCreditAmount: 0, shareAmount: 0, isPaid: true,
            paidAt: new Date('2026-10-03T12:00:00Z')}];
        expect(collectSettledRegistrationIds(previous)).toEqual([]);
        expect(projectInvoiceShares(previous, [], [1])).toEqual([]);
    });

    /**
     * Cancel literal opposing thirty-cent evidence exactly at the cent boundary rather than retain a binary
     * floating-point remainder.
     */
    it('uses integer cents before deciding whether opposing transfers have consumed the carried credit', () => {
        const previous = [{registrationId: 1, paymentCreditAmount: 0.3, shareAmount: -0.3, isPaid: true}];
        expect(collectSettledRegistrationIds(previous)).toEqual([]);
        expect(projectInvoiceShares(previous, [], [1])).toEqual([]);
    });

    /**
     * Combine repeated payer evidence to zero and require the remaining active IDs in the same numeric order
     * after input reversal.
     */
    it('orders active IDs deterministically and groups each payer’s cumulative signed evidence', () => {
        const previous = [{registrationId: 9, paymentCreditAmount: 7, shareAmount: 0, isPaid: false},
        {registrationId: 2, paymentCreditAmount: -5, shareAmount: 0, isPaid: false},
        {registrationId: 1, paymentCreditAmount: 30, shareAmount: -10, isPaid: true},
        {registrationId: 1, paymentCreditAmount: -20, shareAmount: 0, isPaid: false}];
        expect(collectSettledRegistrationIds(previous)).toEqual([2, 9]);
        expect(collectSettledRegistrationIds([...previous].reverse())).toEqual([2, 9]);
    });

    /**
     * Preserve the current exempt zero allocation and note after refund completion, clear its historical
     * payment timestamp and retain repeat-projection stability.
     */
    it('keeps a currently allocated exempt zero share normally after its correcting refund is complete', () => {
        const previous = [{registrationId: 1, paymentCreditAmount: 50, shareAmount: -50, isPaid: true,
            paidAt: new Date('2026-10-03T12:00:00Z')}];
        const allocation = [{registrationId: 1, baseShareAmount: 0, extraAmount: 0,
            invoiceCreditAmount: 0, shareAmount: 0, note: 'Saved exempt allocation'}];
        const projected = projectInvoiceShares(previous, allocation, [1]);
        expect(collectSettledRegistrationIds(previous)).toEqual([]);
        expect(projected).toMatchObject([{registrationId: 1, paymentCreditAmount: 0, shareAmount: 0,
            isPaid: true, paidAt: null, note: allocation[0].note}]);
        expect(projectInvoiceShares(projected, allocation, [1])).toEqual(projected);
    });

    /**
     * Assign new costs to the supplied second payer while carrying the first payer's recorded payment as their
     * own refund credit.
     */
    it('preserves signed credit ownership when another payer assumes the current costs', () => {
        const previous: PreviousInvoiceShare[] = [{registrationId: 1, paymentCreditAmount: 0, shareAmount: 50, isPaid: true}];
        const projected = projectInvoiceShares(previous, [{registrationId: 2, baseShareAmount: 100,
            extraAmount: 0, invoiceCreditAmount: 0, shareAmount: 100}], [1, 2]);
        expect(projected).toMatchObject([
            {registrationId: 2, paymentCreditAmount: 0, shareAmount: 100, isPaid: false},
            {registrationId: 1, paymentCreditAmount: 50, shareAmount: -50, isPaid: false},
        ]);
    });

    /**
     * Exclude supplied historical credit when its registration is absent from the explicit current-registration
     * set.
     */
    it('keeps the existing hard-deleted registration boundary for both history and projected rows', () => {
        const previous = [{registrationId: 1, paymentCreditAmount: 50, shareAmount: -50, isPaid: false}];
        expect(collectSettledRegistrationIds(previous, [2])).toEqual([]);
        expect(projectInvoiceShares(previous, [], [2])).toEqual([]);
    });
});

/**
 * Keep factual attendance separate from billable weight when preparing saved calculation payloads and
 * explanatory notes.
 */
describe('factual invoice calculation notes', () => {

    /**
     * Give the exempt participant zero base cost while retaining the literal three-night stay in its note and
     * explanation.
     */
    it('keeps an exempt participant’s actual nights instead of borrowing missing billable cost metadata', () => {
        const registrations = [{id: 1, arrivalDate: '2027-06-01', departureDate: '2027-06-04'},
        {id: 2, arrivalDate: '2027-06-01', departureDate: '2027-06-04'}] as EventRegistration[];
        const pool = {status: 'CLOSED', distributionMethod: 'NIGHTS', assignAll: true, subtractPersonalInvoices: false,
            assignments: [{registrationId: 1, registration: registrations[0], isExempt: true, factor: 1},
            {registrationId: 2, registration: registrations[1], isExempt: false, factor: 1}],
            invoices: [{status: 'APPROVED', amount: 60, registrationId: 2}], surcharges: [], takeovers: [],
        } as unknown as EventInvoicePool;
        const participants = [{id: 1, name: 'Exempt participant'}, {id: 2, name: 'Ordinary participant'}] as ParticipantRow[];
        const result = preparePoolCalculation(pool, participants, registrations);
        const exempt = result.sharePayloads.find(share => share.registrationId === 1)!;
        expect(exempt.baseShareAmount).toBe(0);
        expect(exempt.note).toContain('(for 3 nights)');
        expect(exempt.note).not.toContain('(no nights stayed)');
        expect(result.explanation.contributions.find(row => row.registrationId === 1)).toMatchObject({attendanceWeight: 3, isExempt: true});
    });
});

/**
 * Read carried-share responsibility from financially closed applied snapshot facts rather than pending
 * assignment or takeover edits.
 */
describe('frozen active carried-share responsibility', () => {

    /**
     * Prefer the applied payer over a different pending payer and omit an indicator for the payer's own
     * unaffected registration.
     */
    it('uses applied covered attribution instead of the current pending payer', () => {
        const pool = {status: 'CLOSED', takeovers: [{payerRegistrationId: 3, beneficiaryRegistrationId: 1}],
            calculationSnapshot: {settledRegistrationIds: [1],
                takeovers: [{payerRegistrationId: 2, beneficiaryRegistrationId: 1}],
                assignments: [{registrationId: 1, isExempt: false}]}};
        expect(invoiceSettledShareImpact(pool, 1)).toEqual({registrationId: 1, reason: 'covered', payerRegistrationId: 2});
        expect(invoiceSettledShareImpact(pool, 2)).toBeNull();
    });

    /**
     * Show exemption only from the supplied applied assignment facts; the separate saved false-exemption
     * control must produce no indicator.
     */
    it('uses a saved exemption and ignores a pending exemption that has not been applied', () => {
        expect(invoiceSettledShareImpact({status: 'CLOSED', calculationSnapshot: {settledRegistrationIds: [1],
                takeovers: [], assignments: [{registrationId: 1, isExempt: true}]}}, 1)).toEqual({registrationId: 1, reason: 'exempt'});
        expect(invoiceSettledShareImpact({status: 'CLOSED', calculationSnapshot: {settledRegistrationIds: [1],
                takeovers: [], assignments: [{registrationId: 1, isExempt: false}]}}, 1)).toBeNull();
    });

    /**
     * Omit the indicator for absent/empty carried identities or an OPEN pool even when an exemption appears in
     * snapshot-shaped input.
     */
    it('requires active carried-settlement identity and a financially closed snapshot before showing an indicator', () => {
        expect(invoiceSettledShareImpact({status: 'CLOSED', calculationSnapshot: {
                takeovers: [], assignments: [{registrationId: 1, isExempt: true}]}}, 1)).toBeNull();
        expect(invoiceSettledShareImpact({status: 'OPEN', calculationSnapshot: {settledRegistrationIds: [1],
                takeovers: [], assignments: [{registrationId: 1, isExempt: true}]}}, 1)).toBeNull();
        expect(invoiceSettledShareImpact({status: 'CLOSED', calculationSnapshot: {settledRegistrationIds: [],
                takeovers: [], assignments: [{registrationId: 1, isExempt: true}]}}, 1)).toBeNull();
    });
});
