/**
 * Owns one small attendance-window fixture and its independently stated per-day expected totals.
 * The default includes a partial stay, an open arrival and an out-of-window registration to expose clipping and
 * missing-date behavior.
 * Callers can replace inputs or expectations through explicit overrides; this factory does not invoke the calculation
 * under test.
 * Its records are scalar test data and have no ORM lifecycle or saved registration identity.
 */

import type {DateTotalsCase} from '../../src/types/tests/TestDomainTypes';

/**
 * Build a fresh scalar attendance window with independently stated daily totals.
 * The optional overrides shallowly replace selected case fields; supplied registrations and expectedTotals are
 * retained as supplied.
 * Changing inputs does not recalculate expectations, so callers must state the intended oracle explicitly. No entity
 * is loaded or saved.
 */
export function createDateTotalsCase(overrides: Partial<DateTotalsCase> = {}): DateTotalsCase {
    const baseCase: DateTotalsCase = {
        description: 'counts registrations on each date in the event window',
        eventStart: '2026-08-05',
        eventEnd: '2026-08-07',
        registrations: [
            {arrivalDate: '2026-08-05', departureDate: '2026-08-06'},
            {arrivalDate: null, departureDate: '2026-08-07'},
            {arrivalDate: '2026-08-08', departureDate: '2026-08-09'},
        ],
        expectedTotals: {
            '2026-08-05': 2,
            '2026-08-06': 2,
            '2026-08-07': 1,
        },
    };

    return {
        ...baseCase,
        ...overrides,
        registrations: overrides.registrations ?? baseCase.registrations,
        expectedTotals: overrides.expectedTotals ?? baseCase.expectedTotals,
    };
}
