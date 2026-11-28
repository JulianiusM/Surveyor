/**
 * Checks the shared backend projections and scalar utilities used by dashboards, finance, attendance and legacy
 * permission forms.
 * Plain fixtures supply selected fields without a datasource; expected money, UUID, card and date results are asserted
 * independently of persistence.
 * The suite preserves distinctions between corrected and submitted costs, physical UUID spelling and logical identity,
 * and private image paths versus public versions.
 * Fake-clock job cases own their timers and restore them after each case; this module does not exercise database locks
 * or delivery integrations.
 */

import {afterEach, describe, expect, it, vi} from 'vitest';
import {buildDateTotals, rewriteISOToZone} from '../../src/backend/modules/lib/calendar';
import {convertToSingleList} from '../../src/backend/modules/lib/presentation/entityCards';
import {
    formatAmount,
    resolveInvoiceAmount,
    acceptedInvoiceCosts,
    invoiceCostTotals,
    toAmount
} from '../../src/common/lib/invoiceCosts';
import {
    maskEmail,
    projectEventParticipants,
    resolveActorLabel,
    countListItems,
    sanitizeForEmail
} from '../../src/backend/modules/lib/util';
import {createHourlyJob} from '../../src/backend/modules/lib/jobs';
import {canonicalUuid, uuidKey, sameUuid, indexByUuid, groupByUuid, resolveUuidReferences, resolveCompleteUuidOrder} from '../../src/common/lib/uuid';
import {
    DEFAULT_PERM, getInitialPerms, getPermMeta, getPresetMask, PERM, toMask, toMaskFromBodyValue,
} from '../../src/backend/modules/lib/permissions';
import type {DashboardEntities} from '../../src/types/server/UserTypes';
import {createEntityBase, createExpectedEntity} from '../factories/entitiesFactory';
import {createDateTotalsCase} from '../factories/dateTotalsFactory';
import {createProfileFixture, createUserFixture} from '../factories/unitEntityFactory';
import type {EventRegistration} from '../../src/backend/modules/database/entities/event/EventRegistration';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';

const survey = createEntityBase({id: 'survey-1', title: 'Camp Survey', headerImg: 'survey.png'});
const activity = createEntityBase({id: 'activity-1', title: 'Morning Activities', eventId: 'event-1'});
const event = createEntityBase({id: 'event-1', title: 'Summer Camp'});

/**
 * Inspect the actual wall-field offset solver with fixed Europe/Berlin winter, summer and transition examples.
 * The expected UTC instants and overlap suffix are literal independent witnesses; malformed shape must throw.
 * These samples preserve current bounded solver behavior without claiming complete DST gap/overlap admission.
 */
describe('native local-time rewriting', () => {

    /**
     * Pass four literal local wall-field values through the actual Europe/Berlin rewriter and parse each returned offset string as an instant.
     * Require the independent winter, summer and transition UTC literals, then the exact autumn overlap suffix.
     * Malformed datetime shape must throw; these finite examples do not assert unique admission for every local transition time.
     */
    it('retains Berlin winter, summer and transition offset contracts', () => {

        // Compare independent UTC literals for each supplied wall time before isolating overlap rendering and malformed shape.
        for (const [local, instant] of [
            ['2030-01-15T12:30', '2030-01-15T11:30:00.000Z'],
            ['2030-06-15T12:30', '2030-06-15T10:30:00.000Z'],
            ['2030-03-31T03:30', '2030-03-31T01:30:00.000Z'],
            ['2030-10-27T02:30', '2030-10-27T01:30:00.000Z'],
        ] as const) {
            expect(new Date(rewriteISOToZone(local, 'Europe/Berlin')).toISOString(), local).toBe(instant);
        }

        // Keep the exact ambiguous autumn offset suffix separate from instant equivalence.
        expect(rewriteISOToZone('2030-10-27T02:30', 'Europe/Berlin')).toBe('2030-10-27T02:30+01:00');

        // Challenge shape parsing separately from the admitted transition examples.
        expect(() => rewriteISOToZone('not-a-datetime', 'Europe/Berlin')).toThrow('Invalid ISO datetime');
    });
});

/**
 * Inspect pure saved-cost aggregation and selected-list counters using explicit scalar rows.
 * Cases separate accepted review states, corrected values and adjustment categories from UUID-aware assignment identities and capacity.
 * No invoice, list membership, money authority or persisted aggregate is created by these projections.
 */
describe('shared monetary and list projections', () => {

    /**
     * Supply approved, closed and three excluded review-state rows with distinct submitted/corrected amounts.
     * Require accepted selection to preserve row references and literal totals to separate open cost, all accepted cost and the two adjustment categories.
     * The explicit 0.1 plus 0.2 result retains JavaScript binary-number arithmetic rather than silently adding currency rounding.
     */
    it('keeps accepted corrected costs, open costs and redistributed adjustments distinct without rounding', () => {

        // Separate accepted/corrected cost inputs from every excluded review state.
        const rows = [
            {status: 'APPROVED', amount: '10.10', correctedAmount: '9.25'},
            {status: 'CLOSED', amount: '0.20', correctedAmount: ''},
            {status: 'NEW', amount: '999.00'}, {status: 'REJECTED', amount: '888.00'},
            {status: 'RETRACTED', amount: '777.00'},
        ];

        // Check both selection order and original row identity before arithmetic totals.
        expect(acceptedInvoiceCosts(rows)).toEqual(rows.slice(0, 2));
        expect(acceptedInvoiceCosts(rows)[0]).toBe(rows[0]);

        // State all four aggregate categories literally so the expectation does not repeat production summation.
        expect(invoiceCostTotals(rows, [{amount: '-2.10', subtractFromPool: true},
            {amount: '1.01', subtractFromPool: false}])).toEqual({invoiceTotal: 9.45, openAmount: 9.25,
            extraAmount: 1.01, subtractiveAmount: -2.1});

        // Preserve the independent binary-number witness instead of introducing currency rounding.
        expect(invoiceCostTotals([{status: 'APPROVED', amount: 0.1}, {status: 'APPROVED', amount: 0.2}], [])
            .invoiceTotal).toBe(0.30000000000000004);
    });

    /**
     * Supply an uppercase UUID item, unlimited and full items, with repeated logical Profile and historical-name assignments.
     * Require exactly two participant identities while empty and open item counts remain independently stated.
     * A null capacity contributes an empty item but no finite open place; inputs are already selected and confer no participation authority.
     */
    it('counts UUID aliases once and keeps nullable capacity separate from open items', () => {

        // Prepare spelling aliases and repeated saved/legacy identities across finite, unlimited and full items.
        const id = 'a103fc16-052d-4269-8abc-432853059a6c';
        const profile = 'b204fc16-052d-4269-8abc-432853059a6d';
        const rows = [{id: id.toUpperCase(), maxAssignees: 3, assignedCount: 0},
            {id: 'unlimited', maxAssignees: null, assignedCount: 0}, {id: 'full', maxAssignees: 1, assignedCount: 1}];
        const assignments = new Map([[id, [{profileId: profile.toUpperCase()}, {name: 'Historical guest'}]],
            ['full', [{profileId: profile}, {name: 'Historical guest'}]]]);

        // Compare distinct participants, finite open items and empty items as separate literal counts.
        expect(countListItems(rows, assignments)).toEqual({participants: 2, open: 1, empty: 2});
    });
});

/**
 * Inspect two independently bound real maintenance starters under one controlled fake clock.
 * Resolved task spies expose immediate catch-up, separate interval registration and the next scheduled calls.
 * The local hook clears fake timers and restores time/spies; this group supplies no actual application maintenance task.
 */
describe('independent maintenance timer lifecycle', () => {

    /**
     * Clear the fake-clock timer registry retained by the preceding two-starter case before restoring real time and spies.
     * Preserve that existing cleanup order exactly; this hook does not call either starter close method or execute a task.
     * These fixture restorations provide no database, external delivery or real maintenance cleanup guarantee.
     */
    afterEach(() => {

        // Retire this fixture's pending fake timer callbacks before restoring the ordinary clock.
        vi.clearAllTimers();
        vi.useRealTimers();

        // Restore spied methods after the existing timer/time cleanup, retaining the original order.
        vi.restoreAllMocks();
    });

    /**
     * Bind two actual starters to distinct resolved task spies and the same one-hour cadence under fake time.
     * Require one immediate call each and two registered timers, then one further call each after advancing exactly one cadence.
     * The local cleanup clears these fake timers; neither spy performs a real maintenance operation.
     */
    it('wires two independent hourly jobs and forwards their scheduled callbacks', async () => {

        // Bind separate resolved task spies under fake time before either immediate start.
        vi.useFakeTimers();
        const first = vi.fn().mockResolvedValue(undefined);
        const second = vi.fn().mockResolvedValue(undefined);
        const startFirst = createHourlyJob(first, vi.fn(), () => 3600000);
        const startSecond = createHourlyJob(second, vi.fn(), () => 3600000);

        // Await both immediate catch-ups and observe two independent registered intervals.
        await startFirst();
        await startSecond();
        expect(first).toHaveBeenCalledTimes(1);
        expect(second).toHaveBeenCalledTimes(1);
        expect(vi.getTimerCount()).toBe(2);

        // Advance exactly one shared cadence and inspect one additional call for each bound task.
        await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
        expect(first).toHaveBeenCalledTimes(2);
        expect(second).toHaveBeenCalledTimes(2);
    });
});

/**
 * Inspect existing shared server transformations across identity references, Event participants, money, attendance, cards and legacy settings.
 * Nested groups retain literal or separately authored fixture expectations rather than deriving expected outcomes from their production owner.
 * These pure selected-input checks establish no database ownership, controller authorization or normalized permission activation.
 */
describe('backend application behavior suite', () => {

    /**
     * Inspect logical UUID spelling identity while retaining actual loaded object references and physical key text.
     * Partial selection preserves submitted order and multiplicity; complete ordering separately requires every row once.
     * Opaque, padded and missing references retain their distinct rules without source queries or request-schema admission.
     */
    describe('shared UUID reference identity', () => {
        const first = 'a103fc16-052d-4269-8abc-432853059a6c';
        const second = 'b204fc16-052d-4269-8abc-432853059a6d';

        /**
         * Compare two literal UUID identities and an uppercase spelling through the actual shared identity helpers.
         * Require case folding only for UUID-shaped text while opaque, numeric-looking, padded and URN-prefixed strings remain unchanged.
         * Two null, undefined or empty references must not count as an identity, independently of any database source.
         */
        it('accepts UUID spelling aliases without reinterpreting opaque, numeric or padded values', () => {

            // Establish UUID case alias equality while keeping the other actual UUID distinct.
            expect(uuidKey(first.toUpperCase())).toBe(first);
            expect(sameUuid(first, first.toUpperCase())).toBe(true);
            expect(sameUuid(first, second)).toBe(false);

            // Keep non-UUID spellings opaque rather than trimming or parsing them into identities.
            for (const value of ['OpaqueTokenABC', '001', ` ${first}`, `urn:uuid:${first.toUpperCase()}`]) {
                expect(uuidKey(value)).toBe(value);
            }

            // Two absent or empty references never establish a logical identity.
            expect(sameUuid(null, null)).toBe(false);
            expect(sameUuid(undefined, undefined)).toBe(false);
            expect(sameUuid('', '')).toBe(false);
        });

        /**
         * Distinguish strict persistence admission from permissive comparison keys with independent
         * malformed, nil and unrestricted-version inputs. Existing request-specific rules remain separate.
         */
        it('admits only complete UUID strings before returning a canonical persistence key', () => {
            for (const value of [first, 'a1234567-b89c-9def-a123-456789abcdef',
                '00000000-0000-0000-0000-000000000000', 'ffffffff-ffff-ffff-ffff-ffffffffffff']) {
                expect(canonicalUuid(value.toUpperCase())).toBe(value);
            }

            // Strict admission never repairs padding, separators, opaque values or nonstring evidence.
            for (const value of [null, undefined, 1, '', 'OpaqueTokenABC', first + '\n', ' ' + first, first.replaceAll('-', '')]) {
                expect(() => canonicalUuid(value)).toThrow(TypeError);
            }
            expect(uuidKey('OpaqueTokenABC')).toBe('OpaqueTokenABC');
        });

        /**
         * Index two supplied loaded rows and resolve a repeated partial sequence using the actual UUID-aware helpers.
         * Require original object identity, submitted order/multiplicity and unchanged uppercase physical spelling; a missing reference refuses the selection.
         * Adding an alias row must group both actual references in encounter order without cloning them or fabricating a source lookup.
         */
        it('resolves aliases to the actual loaded rows and preserves partial ordering and multiplicity', () => {

            // Use actual loaded references with an uppercase physical key and a distinct second identity.
            const rows = [{id: first.toUpperCase(), label: 'Stored uppercase'}, {id: second, label: 'Second'}];
            expect(indexByUuid(rows, row => row.id).get(first)).toBe(rows[0]);

            // Resolve a partial repeated sequence and check object identity without rewriting stored spelling.
            const partial = resolveUuidReferences([second.toUpperCase(), first, second], rows, row => row.id)!;
            expect(partial).toEqual([rows[1], rows[0], rows[1]]);
            expect(partial[1]).toBe(rows[0]);
            expect(rows[0]!.id).toBe(first.toUpperCase());

            // A missing requested reference refuses the complete selection.
            expect(resolveUuidReferences(['c304fc16-052d-4269-8abc-432853059a6e'], rows, row => row.id)).toBeUndefined();

            // Group a second physical row for the same logical UUID without dropping either original reference.
            const aliasRow = {id: first, label: 'Another row for the same resource'};
            const groups = groupByUuid([...rows, aliasRow], row => row.id);
            expect(groups.size).toBe(2);
            expect(groups.get(first)).toEqual([rows[0], aliasRow]);
            expect(groups.get(first)![0]).toBe(rows[0]);
        });

        /**
         * Supply two actual identity rows and request a complete order using an uppercase spelling alias.
         * Require the original rows in submitted order, with duplicate aliases and incomplete selection rejected.
         * The empty source and empty request remain a valid complete order; partial-selection behavior belongs to its separate case.
         */
        it('requires one occurrence of every actual row only for complete-order workflows', () => {

            // Prepare two actual identities before comparing complete alias-aware order and refusal cases.
            const rows = [{id: first.toUpperCase()}, {id: second}];
            expect(resolveCompleteUuidOrder([second.toUpperCase(), first], rows)).toEqual([rows[1], rows[0]]);
            expect(resolveCompleteUuidOrder([first, first.toUpperCase()], rows)).toBeUndefined();
            expect(resolveCompleteUuidOrder([first], rows)).toBeUndefined();

            // Empty source and request retain their valid complete-order identity.
            expect(resolveCompleteUuidOrder([], [])).toEqual([]);
        });
    });

    /**
     * Build account-backed, Guest-backed and relationship-absent plain Profile rows with deliberately blank names.
     * Project real-shaped registration inputs and require literal descending registration order plus independent name/contact/dietary fallbacks.
     * Outer name trimming must not rewrite either the original Profile name or the account name, and no ORM persistence occurs.
     */
    it('retains Event name/contact fallbacks, row order and dietary absence after raw-row projection', () => {

        // Prepare distinct plain relationship fallbacks with intentionally blank stored Profile names.
        const user = createUserFixture({name: '  Account   Name  ', username: 'account-login', email: 'account@example.test'});
        const profile = createProfileFixture(user, {name: '   '});
        const guest = Object.assign({} as Profile, {id: 'guest-profile', name: '', guest: {username: 'guest-login', email: 'guest@example.test'}});
        const absent = Object.assign({} as Profile, {id: 'absent-profile', name: ''});

        // Project registration-shaped inputs in explicit descending ID order.
        const rows = [profile, guest, absent].map((row, index) => Object.assign({} as EventRegistration, {
            id: 10 - index, profile: row, arrivalDate: '2027-06-01', departureDate: '2027-06-03',
        }));
        const projected = projectEventParticipants(rows);

        // Check the independent output order and complete name/contact/dietary tuples.
        expect(projected.map(row => row.id)).toEqual([10, 9, 8]);
        expect(projected.map(row => [row.name, row.email, row.dietaryChoices])).toEqual([
            ['Account   Name', 'account@example.test', null], ['guest-login', 'guest@example.test', null], ['—', '—', null],
        ]);

        // Ensure display trimming did not mutate either supplied original name.
        expect(profile.name).toBe('   ');
        expect(user.name).toBe('  Account   Name  ');
    });

    /**
     * Inspect tolerant decimal conversion, fixed formatting and optional organizer-correction selection.
     * Literal numeric and signed-text expectations distinguish arithmetic fallback from display formatting and retained submitted evidence.
     * These helpers admit no persisted money value and provide no exact decimal allocation or finance authorization.
     */
    describe('money and invoice amount transformations', () => {

        /**
         * Pass a decimal string, null and nonnumeric text through the actual tolerant amount converter.
         * Require the literal decimal number and two zero fallbacks from an explicit input/expected matrix.
         * The case does not broaden this conversion into finite-money admission or exact currency arithmetic.
         */
        it('normalizes persisted numeric strings before invoice math', () => {

            // Keep every expected numeric result literal alongside its selected saved-value input.
            for (const [input, expected] of [['12.50', 12.5], [null, 0], ['not-a-number', 0]] as const) {
                expect(toAmount(input), String(input)).toBe(expected);
            }
        });

        /**
         * Convert and format a literal negative decimal, then format an ordinary positive number.
         * Require the exact signed two-place text and independently stated trailing zero.
         * This checks fixed numeric formatting without creating a refund, changing a saved amount or selecting locale wording.
         */
        it('keeps negative adjustments intact for refund-style invoice rows', () => {
            expect(formatAmount(toAmount('-4.5'))).toBe('-4.50');
            expect(formatAmount(19.9)).toBe('19.90');
        });

        /**
         * Supply distinct submitted and corrected decimal strings to the actual amount selector.
         * Require the corrected numeric amount when present and the original numeric amount when correction is null.
         * These observations retain submitted evidence and select no review status or persistent correction themselves.
         */
        it('uses an organizer-corrected amount when one was recorded', () => {
            expect(resolveInvoiceAmount('25.00', '21.50')).toBe(21.5);
            expect(resolveInvoiceAmount('25.00', null)).toBe(25);
        });
    });

    /**
     * Inspect the established readable actor label chosen from supplied Session presentation relationships.
     * The case states Profile, account username, Guest username and absent-actor fallbacks independently.
     * No stored actor is captured, authenticated or authorized by this text-only projection.
     */
    describe('actor labels for audit and email messages', () => {

        /**
         * Supply four explicit Session presentation inputs selecting Profile name, account username, Guest username or the absent-actor fallback.
         * Require each literal label through the actual shared owner without rebuilding its selection logic in the fixture.
         * These text relationships provide no current actor-control, authentication or disclosure proof.
         */
        it('retains Profile, account, guest and anonymous actor-label fallbacks', () => {

            // Compare the actual text owner with independently stated relationship/fallback labels.
            for (const [session, expected] of [
                [{profile: {name: 'Camp Organizer'}}, 'Camp Organizer'],
                [{profile: {user: {username: 'organizer'}}}, 'organizer'],
                [{profile: {guest: {username: 'guest-camper'}}}, 'guest-camper'],
                [undefined, 'an organizer'],
            ] as const) expect(resolveActorLabel(session as never)).toBe(expected);
        });
    });

    /**
     * Inspect inclusive attendance totals from a supplied Event window and scalar registration ranges.
     * Independent daily counts cover reversed windows, invalid civil stepping, missing endpoints, uncovered days and clipping.
     * This selected-row calculation performs no distinct-person lookup, capacity admission or persistent attendance update.
     */
    describe('event registration date totals', () => {

        /**
         * Compare a reversed window, invalid equal endpoints and an inclusive leap-day window with both registration dates absent.
         * Require an empty object, RangeError and the independently stated three one-person daily counts respectively.
         * This isolates existing civil traversal and endpoint fallback rather than validating a submitted Event period.
         */
        it('retains reversed-window and invalid-step behavior before returning totals', () => {

            // Distinguish reversed traversal from invalid civil stepping before counting a valid leap-day window.
            expect(buildDateTotals('2032-03-01', '2032-02-28', [])).toEqual({});
            expect(() => buildDateTotals('invalid', 'invalid', [])).toThrow(RangeError);

            // Absent stay endpoints default to the inclusive valid Event window.
            expect(buildDateTotals('2032-02-28', '2032-03-01', [{arrivalDate: null, departureDate: null}]))
                .toEqual({'2032-02-28': 1, '2032-02-29': 1, '2032-03-01': 1});
        });

        /**
         * Read the existing attendance scene whose registration inputs and expected per-day counts are separately authored.
         * Invoke the actual inclusive date-total helper with that scene and compare the complete expected object.
         * The fixture does not call the production calculator to manufacture its expectation or save any registration.
         */
        it('counts registrations on each date in the event window', () => {

            // Read the separately authored attendance inputs before comparing their full independent daily totals.
            const testCase = createDateTotalsCase();

            expect(buildDateTotals(testCase.eventStart, testCase.eventEnd, testCase.registrations)).toEqual(testCase.expectedTotals);
        });

        /**
         * Pass an explicit three-day Event window with no registrations to the real totals helper.
         * Require every inclusive date to remain present with literal zero rather than disappearing from the calendar.
         * This is empty selected-row arithmetic, independent of Event visibility, registration admission or persistence.
         */
        it('keeps uncovered event days visible with zero totals', () => {
            expect(buildDateTotals('2026-09-01', '2026-09-03', [])).toEqual({
                '2026-09-01': 0,
                '2026-09-02': 0,
                '2026-09-03': 0,
            });
        });

        /**
         * Supply one registration arriving before the explicit Event start and leaving on its second day.
         * Require only the two covered in-window dates to count one, retaining the final Event date as zero.
         * The oracle is a literal daily object and does not reuse production clamping or imply write-time date admission.
         */
        it('clamps registrations to the event window before counting attendance', () => {
            expect(buildDateTotals('2026-09-10', '2026-09-12', [{arrivalDate: '2026-09-09', departureDate: '2026-09-11'}])).toEqual({
                '2026-09-10': 1,
                '2026-09-11': 1,
                '2026-09-12': 0,
            });
        });
    });

    /**
     * Inspect the shared internal dashboard converter across optional feature collections and header-reference changes.
     * Cases retain feature order, empty input and independent opaque-version/path-privacy witnesses using plain root fixtures.
     * No public card admission, header byte lookup, database read or resource capability evaluation runs here.
     */
    describe('dashboard entity cards', () => {

        /**
         * Provide all five plain feature collections, adding controlled Packing and Drivers roots to the shared Survey, Activity and Event inputs.
         * Require the established Survey, Activity, Packing, Drivers, Event order with separately authored metadata expectations.
         * Image-bearing Survey receives an opaque string version and absent headers receive null; no database or image bytes are read.
         */
        it('combines dashboard modules into the production card order', () => {

            // Complete the supplied five-feature scene with separate Packing and Drivers inputs.
            const packing = createEntityBase({id: 'packing-1', title: 'Camp Packing', eventId: 'event-1'});
            const drivers = createEntityBase({id: 'drivers-1', title: 'Airport Drivers', eventId: 'event-1'});

            // Compare the actual flattening order and metadata with independent expected-card fixtures and version witnesses.
            expect(convertToSingleList({surveys: [survey], activityPlans: [activity], events: [event],
                packingLists: [packing], driversLists: [drivers]} as Partial<DashboardEntities>)).toEqual([
                {...createExpectedEntity('survey', survey), imageVersion: expect.any(String)},
                {...createExpectedEntity('activity', activity), imageVersion: null},
                {...createExpectedEntity('packing', packing), imageVersion: null},
                {...createExpectedEntity('drivers', drivers), imageVersion: null},
                {...createExpectedEntity('event', event), imageVersion: null},
            ]);
        });

        /**
         * Pass an object with every optional feature collection absent through the actual internal dashboard converter.
         * Require an empty array instead of an invented placeholder card.
         * The case checks supplied-input behavior only and performs no user visibility or membership query.
         */
        it('returns an empty card list for users without visible entities', () => {
            expect(convertToSingleList({})).toEqual([]);
        });

        /**
         * Project one controlled Packing identity with two different stored image references and then no image.
         * Require a stable repeated version, a different replacement version and an unchanged public header URL.
         * Serialized cards must omit both private paths, and absent image must have absent URL/null version; file bytes and existence are not examined.
         */
        it('changes an opaque header version on replacement without exposing the storage path', () => {

            // Use distinct private references for the same controlled root without writing image bytes.
            const firstPath = 'private-storage/first-image.png';
            const secondPath = 'private-storage/replacement-image.png';

            /**
             * Project one controlled Packing root with the supplied image path through the actual mixed-list card
             * converter.
             * Return its first real card so cases can compare repeated and replacement image versions with independent
             * path-privacy expectations.
             * The helper writes no image or database row and does not construct an expected hash itself.
             */
            const card = (headerImg: string | null) => convertToSingleList({packingLists: [
                    createEntityBase({id: 'packing-1', headerImg}),
                ]} as Partial<DashboardEntities>)[0];

            // Project both references and distinguish stable repetition from replacement identity.
            const first = card(firstPath);
            const replacement = card(secondPath);
            expect(first.imageVersion).toEqual(expect.any(String));
            expect(card(firstPath).imageVersion).toBe(first.imageVersion);
            expect(replacement.imageUrl).toBe(first.imageUrl);
            expect(replacement.imageVersion).not.toBe(first.imageVersion);

            // Inspect serialized path privacy independently from the public URL/version comparisons.
            expect(JSON.stringify(first)).not.toContain(firstPath);
            expect(JSON.stringify(replacement)).not.toContain(secondPath);

            // Absence retains its explicit URL/version representation.
            expect(card(null)).toMatchObject({imageUrl: undefined, imageVersion: null});
        });
    });

    /**
     * Inspect the existing legacy bit catalogue, form parsers and metadata together with narrow mail/diagnostic text helpers.
     * Frozen preset numbers and explicit key/label/string expectations remain independent from the production result.
     * These checks activate no normalized permission consumer and establish no general mail-header or privacy security guarantee.
     */
    describe('permissions and privacy-safe text', () => {

        /**
         * Ask the actual legacy initializer for Event creation permissions.
         * Require its participant group to be exactly the existing ACCESS_PARTICIPANTS bit.
         * This retains the established legacy default without granting a current actor or activating normalized policy.
         */
        it('gives events participant visibility in their initial permissions', () => {
            expect(getInitialPerms('event').participant).toBe(PERM.ACCESS_PARTICIPANTS);
        });

        /**
         * Pass explicit ACCESS_VIEW and ITEM_ADD names with the actual production permission map to the form-value parser.
         * Require the bitwise combination of those existing two catalogue bits.
         * The case evaluates scalar form shaping without admitting an editor or writing a permission row.
         */
        it('combines posted permission keys into the mask saved by controllers', () => {
            expect(toMaskFromBodyValue(['ACCESS_VIEW', 'ITEM_ADD'], PERM)).toBe(PERM.ACCESS_VIEW | PERM.ITEM_ADD);
        });

        /**
         * Compare three fixed numeric legacy masks with both the exported preset catalogue and its lookup helper.
         * Require the literal ADMIN, FULL_ITEM and DEFAULT_ENTITY values independently from production composition.
         * An unknown runtime lookup must yield zero; these settings values create no actor authority.
         */
        it('retains exact legacy Admin, full-item and default preset compositions', () => {

            // Frozen legacy compositions, independent from the preset lookup.
            for (const [name, mask] of [['ADMIN', 0x1fffff], ['FULL_ITEM', 0x140070], ['DEFAULT_ENTITY', 0x87000]] as const) {
                expect(DEFAULT_PERM[name], name).toBe(mask);
                expect(getPresetMask(name), name).toBe(mask);
            }

            // Unknown runtime preset names retain zero without expanding the frozen catalogue.
            expect(getPresetMask('missing' as keyof typeof DEFAULT_PERM)).toBe(0);
        });

        /**
         * Pass the single scalar ACCESS_ADMIN selection and real bit map to the posted-value parser.
         * Require exactly its catalogue bit rather than requiring an array or interpreting characters as separate keys.
         * This observes form normalization without granting administration or performing persistence.
         */
        it('converts a single posted permission key into a saved mask', () => {
            expect(toMaskFromBodyValue('ACCESS_ADMIN', PERM)).toBe(PERM.ACCESS_ADMIN);
        });

        /**
         * Combine one real ACCESS_VIEW key with a literal removed-key name through the production collector.
         * Require only the known catalogue bit, with no contribution from the stale name.
         * The case preserves unknown-key shaping without authorizing an actor or claiming every decoded input is valid.
         */
        it('ignores unknown permission keys when building masks', () => {
            expect(toMask(['ACCESS_VIEW', 'REMOVED_PERMISSION'])).toBe(PERM.ACCESS_VIEW);
        });

        /**
         * Project the real legacy permission catalogue into metadata using its existing owner.
         * Require the exact ACCESS_ADMIN key, catalogue bit and mechanically generated English label among the entries.
         * This checks one presentation contract without treating its label as authority or a normalized capability identity.
         */
        it('exposes permission metadata for the access-admin capability', () => {
            expect(getPermMeta()).toContainEqual({key: 'ACCESS_ADMIN', bit: PERM.ACCESS_ADMIN, label: 'Access Admin'});
        });

        /**
         * Pass a literal ordinary email address through the actual diagnostic masking helper.
         * Require the explicitly retained local/domain fragments and masking characters.
         * The observation covers this supplied spelling and does not establish irreversible anonymization or disclosure authority.
         */
        it('masks email addresses before exposing them in logs or summaries', () => {
            expect(maskEmail('camper@example.com')).toBe('ca***@e***.com');
        });

        /**
         * Pass literal text containing a newline and a BCC-shaped suffix through the narrow email-text cleaner.
         * Require the exact concatenated text after control removal, retaining the ordinary suffix characters.
         * This demonstrates that supplied control cleanup without invoking a mailer or claiming general header-injection prevention.
         */
        it('removes control characters from email text before sending messages', () => {
            expect(sanitizeForEmail('Hello\nBCC: attacker@example.com')).toBe('HelloBCC: attacker@example.com');
        });
    });
});
