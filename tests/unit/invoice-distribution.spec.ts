/**
 * Exercises pure invoice weighted-cent allocation and its composition into preview and saved-share payload
 * preparation.
 * Independent monetary expectations protect factors, zero/exempt weights, signed rounding modes, invoice credit,
 * adjustments and payer coverage across a mixed 28-person attendance roster.
 * The roster fixture supplies actual calculation inputs without calling the allocator to manufacture expected results,
 * and case assertions reconcile individual shares and total integer cents.
 * No roster or financial state is persisted; transactions, current revision comparison, notification delivery and
 * saved settlement behavior remain separate responsibilities.
 */

import {describe, expect, it} from 'vitest';
import {distributeInvoiceAmount, validateInvoiceFactor} from '../../src/backend/modules/invoice/calculation/distribution';
import {buildPoolCalculationPreview, preparePoolCalculation} from '../../src/backend/modules/invoice/calculation/calculation';
import type {EventInvoicePool} from '../../src/backend/modules/database/entities/event/EventInvoicePool';
import type {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import type {ParticipantRow} from '../../src/types/server/EventTypes';

/**
 * Build the fixed 28-person calculation input scene for the supplied per-share rounding mode.
 * Explicit attendance lengths, factors, one exemption, an approved personal invoice, signed adjustments and payer
 * coverage exercise their actual composition.
 * Return scalar pool/registration/participant inputs and identifying arrays; expected cents remain independently
 * stated by the case rather than computed here by the allocator.
 */
function createRosterCalculation(roundUpShares: boolean) {

    // A..Z, AA, AB: short stays, a fractional factor and one exempt member
    // retain the independent weighted-cent golden across the full composition.
    const nights = [4,4,4,4,4,4,1,4,4,4,2,4,4,4,4,4,2,4,4,4,4,4,3,4,2,3,4,1];
    const registrations = nights.map((stay, index) => ({id: index + 1,
        arrivalDate: '2027-06-01', departureDate: `2027-06-0${1 + stay}`})) as EventRegistration[];
    const participants = registrations.map(registration => ({id: registration.id,
        name: `Roster participant ${registration.id}`})) as ParticipantRow[];
    const ids = registrations.map(registration => registration.id);
    const adjustments = [[0, -5, true], [25, -5, true], [1, -5, true], [1, 10, true], [16, 20, false]] as const;
    const coverage = [[0, 25], [3, 5], [3, 11]];
    const pool = {status: 'OPEN', distributionMethod: 'NIGHTS', assignAll: true,
        subtractPersonalInvoices: true, roundUpShares, shares: [],
        assignments: registrations.map((registration, index) => ({registration, registrationId: registration.id,
            factor: index === 0 ? 2 : index === 5 ? 0.75 : 1,
            isExempt: index === 12})),
        invoices: [{id: 1, status: 'APPROVED', amount: 1000, registrationId: ids[0]}],
        surcharges: adjustments.map(([index, amount, subtractFromPool]) => ({registrationId: ids[index], amount,
            subtractFromPool, note: 'Roster adjustment'})),
        takeovers: coverage.map(([payer, beneficiary]) => ({payerRegistrationId: ids[payer], beneficiaryRegistrationId: ids[beneficiary]})),
    } as unknown as EventInvoicePool;
    return {pool, registrations, participants, ids, nights};
}

/**
 * Compare the real weighted-cent allocator and complete calculation composition with literal rounding, factor
 * and mixed-roster expectations.
 */
describe('invoice distribution', () => {

    /**
     * Multiply supplied attendance weights by unequal factors and require the independently stated sixty/forty
     * allocation.
     */
    it('multiplies the distribution weight by each participant factor before normalizing', () => {
        expect(distributeInvoiceAmount(100, [
            {registrationId: 1, weight: 2, factor: 1.5},
            {registrationId: 2, weight: 4, factor: 0.5},
        ])).toEqual(new Map([[1, 60], [2, 40]]));
    });

    /**
     * Check each signed amount/rounding-mode combination against one literal per-person amount and preserve
     * results when input order reverses.
     */
    it.each([
        [100, true, 33.34],
        [100, false, 33.33],
        [-100, true, -33.33],
        [-100, false, -33.34],
    ] as const)('rounds every share of %s consistently with roundUpShares=%s', (total, roundUpShares, expected) => {
        const participants = [3, 1, 2].map((registrationId) => ({registrationId, weight: 1, factor: 1}));
        const allocation = distributeInvoiceAmount(total, participants, roundUpShares);
        expect([...allocation.values()]).toEqual([expected, expected, expected]);
        expect(distributeInvoiceAmount(total, participants.reverse(), roundUpShares)).toEqual(allocation);
    });

    /**
     * Split one cent across two equal participants and retain the existing upward-per-person default even
     * though allocated cents exceed the total.
     */
    it('defaults to rounding every participant upward without assigning spare cents by registration ID', () => {
        expect(distributeInvoiceAmount(0.01, [
            {registrationId: 10, weight: 1, factor: 1},
            {registrationId: 20, weight: 1, factor: 1},
        ])).toEqual(new Map([[10, 0.01], [20, 0.01]]));
    });

    /** Allocate seven cents with fractional factors to literal one/six-cent shares under both rounding modes. */
    it('preserves exact cents despite decimal factors under both rounding modes', () => {
        const participants = [
            {registrationId: 1, weight: 1, factor: 0.1},
            {registrationId: 2, weight: 2, factor: 0.3},
        ];
        for (const roundUpShares of [true, false]) {
            expect(distributeInvoiceAmount(0.07, participants, roundUpShares)).toEqual(new Map([[1, 0.01], [2, 0.06]]));
        }
    });

    /**
     * Retain positive fractional-cent weights at the smallest positive four-place factor, distinguishing upward
     * one-cent shares from downward zeros.
     */
    it.each([true, false])('keeps real fractions of a cent at the smallest allowed factor when roundUpShares=%s', (roundUpShares) => {
        expect(distributeInvoiceAmount(0.01, [
            {registrationId: 1, weight: 1, factor: 0.0001},
            {registrationId: 2, weight: 1, factor: 1000},
        ], roundUpShares)).toEqual(new Map([[1, roundUpShares ? 0.01 : 0], [2, roundUpShares ? 0.01 : 0]]));
    });

    /**
     * Give the only billable participant the full cent and preserve an explicit zero for the excluded
     * factor-zero participant.
     */
    it('allows zero factors without losing a cent to an excluded participant', () => {
        expect(distributeInvoiceAmount(0.01, [
            {registrationId: 1, weight: 1, factor: 0},
            {registrationId: 2, weight: 1, factor: 1},
        ])).toEqual(new Map([[2, 0.01], [1, 0]]));
    });

    /**
     * Reject positive/negative nonzero totals without positive weight while retaining an empty allocation for
     * an exactly zero total.
     */
    it('rejects a nonzero total with no billable weight instead of silently dropping it', () => {
        expect(() => distributeInvoiceAmount(10, [])).toThrow('positive factor');
        expect(() => distributeInvoiceAmount(-10, [{registrationId: 1, weight: 0, factor: 1}])).toThrow('positive factor');
        expect(distributeInvoiceAmount(0, [])).toEqual(new Map());
    });

    /**
     * Reject the explicit negative, nonfinite, over-maximum and over-precision factors through the actual
     * factor guard.
     */
    it.each([-1, NaN, 1000000, 1.00001])('rejects invalid factor %s', (factor) => {
        expect(() => validateInvoiceFactor(factor)).toThrow('Factors must');
    });

    /**
     * Compare the mixed roster with separate literal goldens for each rounding mode, then remove invoice credit
     * without changing allocation or adjustments.
     */
    it.each([true, false])('reconciles the complete mixed-stay roster with an exemption and roundUpShares=%s', (roundUpShares) => {
        const {pool, registrations, participants, ids, nights} = createRosterCalculation(roundUpShares);
        const expected = roundUpShares
            ? {base: 1005.19, net: 20.19, gross: 1020.19, difference: 0.19, aBase: 113.98, a: -896.02, b: 113.99, j: 46.45, additional: 40.73, ordinary: 41.45}
            : {base: 1004.92, net: 19.92, gross: 1019.92, difference: -0.08, aBase: 113.96, a: -896.04, b: 113.96, j: 46.44, additional: 40.72, ordinary: 41.44};

        // 97 weighted nights; A's 8+3 and B's 4+3+4 round per beneficiary before combining.
        const preview = buildPoolCalculationPreview(pool, participants, registrations);
        expect(preview.totals).toMatchObject({distributableAmount: 1005, allocatedBaseAmount: expected.base,
            adjustmentAmount: 15, invoiceCreditAmount: 1000, expectedNetAmount: 20,
            roundingDifference: expected.difference, calculatedAmount: expected.net});
        expect(preview.explanation).toMatchObject({assignedParticipants: 28, exemptParticipants: 1,
            attendanceUnits: 98, eligibleAttendanceUnits: 94, effectiveWeight: 97});
        expect(preview.explanation.contributions.find(row => row.registrationId === ids[12]))
            .toMatchObject({isExempt: true, attendanceWeight: 4, effectiveWeight: 0, baseShareAmount: 0});

        // Check representative payer, exemption and ordinary rows before reconciling the full saved-payload total in integer cents.
        const shares = preparePoolCalculation(pool, participants, registrations).sharePayloads;
        expect(shares.find(share => share.registrationId === ids[0])).toMatchObject({baseShareAmount: expected.aBase,
            extraAmount: -10, invoiceCreditAmount: 1000, shareAmount: expected.a});
        expect(shares.find(share => share.registrationId === ids[3])!.shareAmount).toBe(expected.b);
        expect(shares.find(share => share.registrationId === ids[1])!.shareAmount).toBe(expected.j);
        expect(shares.find(share => share.registrationId === ids[16])!.shareAmount).toBe(expected.additional);
        expect(shares.find(share => share.registrationId === ids[12])).toMatchObject({baseShareAmount: 0, shareAmount: 0});
        const ordinaryIds = ids.filter((_, index) => nights[index] === 4 && ![0, 1, 3, 5, 11, 12].includes(index));
        expect(shares.filter(share => ordinaryIds.includes(share.registrationId)).every(share => share.baseShareAmount === expected.ordinary)).toBe(true);
        expect(shares.reduce((sum, share) => sum + Math.round(share.shareAmount * 100), 0)).toBe(Math.round(expected.net * 100));

        // Reuse the same saved input scene without invoice credit; allocation and adjustments stay unchanged.
        pool.subtractPersonalInvoices = false;
        const withoutCredit = preparePoolCalculation(pool, participants, registrations).sharePayloads;
        expect(withoutCredit.find(share => share.registrationId === ids[0])).toMatchObject({baseShareAmount: expected.aBase,
            extraAmount: -10, invoiceCreditAmount: 0});
        expect(withoutCredit.reduce((sum, share) => sum + Math.round(share.shareAmount * 100), 0)).toBe(Math.round(expected.gross * 100));
    });
});
