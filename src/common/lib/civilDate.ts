/**
 * Owns calendar-day arithmetic and display projections shared by Event and Activity features.
 * Saved ISO days are represented in UTC so browser/server time zones and daylight-saving changes
 * cannot move attendance or calendar cells to another day. Parsing, localized formatting, Monday
 * week grouping and bounded Activity navigation share these primitives; feature admission and
 * deadline instants remain with their respective callers.
 */

import type {CivilDateWeek, CivilDateWindow} from '../../types/shared/CivilDateTypes';

/**
 * Step the supplied ISO calendar-day string by a signed day count using UTC calendar parts.
 * Returns the complete ISO date key, including extended years reached by arithmetic. This preserves
 * the historical Date parsing/RangeError behavior rather than applying stored-date validation;
 * the operation neither reads a viewer time zone nor interprets the offset as elapsed local hours.
 */
export function addCivilDays(value: string, days: number): string {

    // Calendar stepping preserves the saved day across month, leap-year and DST
    // boundaries without converting through a local clock or elapsed hours.
    const date = new Date(value + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() + days);
    return civilDateKey(date);
}

/**
 * Extract the complete calendar portion of the supplied Date's ISO representation.
 * The separator search preserves signed extended years when stepping or Monday grouping crosses
 * four-digit bounds. Invalid Date values retain toISOString's RangeError instead of yielding a key.
 */
function civilDateKey(date: Date): string {
    const iso = date.toISOString();
    return iso.slice(0, iso.indexOf('T'));
}

/**
 * Parse a stored YYYY-MM-DD value into its UTC-midnight representation without local-zone conversion.
 * Returns null for malformed text and impossible calendar days, including values JavaScript would
 * otherwise normalize. ISO string parsing preserves years below 100; this helper does not admit
 * arbitrary extended years or validate a feature's allowed date interval.
 */
export function parseCivilDate(value: string): Date | null {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const date = new Date(value + 'T00:00:00.000Z');

    // JavaScript normalizes impossible month days. A round trip rejects those
    // values instead of displaying or grouping a different stored day.
    return Number.isFinite(date.getTime()) && civilDateKey(date) === value ? date : null;
}

/**
 * Format a stored civil-day string with the requested locale and Intl date options.
 * Returns null when the day is absent from the accepted calendar grammar, leaving the caller's
 * fallback intact. The forced UTC representation overrides a supplied timeZone so both server
 * and browser show the same saved date and weekday; other Intl failures retain their normal errors.
 */
export function formatCivilDate(value: string, locale: string, options: Intl.DateTimeFormatOptions = {}): string | null {
    const date = parseCivilDate(value);
    if (!date) return null;

    // UTC is a representation coordinate, not the Event's deadline timezone:
    // the calendar day and weekday must never shift with the viewer's offset.
    return date.toLocaleDateString(locale, {...options, timeZone: 'UTC'});
}

/**
 * Project inclusive start/end day keys into Monday-anchored calendar weeks for Activity presentation.
 * Returns an empty array for invalid or reversed bounds. Each week retains its Monday key, even
 * when that Monday precedes the interval, while its days contain only saved dates inside the
 * requested bounds. The projection changes neither stored plan dates nor assignments.
 */
export function civilDateWeeks(start: string, end: string): CivilDateWeek[] {
    const first = parseCivilDate(start);
    const finish = parseCivilDate(end);
    const weeks: CivilDateWeek[] = [];
    if (!first || !finish || first > finish) return weeks;

    // All arithmetic uses UTC calendar parts. Local offsets and DST therefore
    // cannot split a Monday week, repeat a day or omit a boundary day.
    const monday = new Date(first);
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    while (monday <= finish) {
        const days: string[] = [];
        for (let offset = 0; offset < 7; offset++) {
            const current = new Date(monday);
            current.setUTCDate(current.getUTCDate() + offset);
            if (current >= first && current <= finish) days.push(civilDateKey(current));
        }
        weeks.push({start: civilDateKey(monday), days});
        monday.setUTCDate(monday.getUTCDate() + 7);
    }
    return weeks;
}

/**
 * Select a bounded presentation window from valid inclusive saved start/end day keys.
 * The caller's maxDurationDays decides whether the interval is oversized; oversized windows show
 * at most 42 days, starting at an admitted requestedStart or the first saved day. Returned previous
 * and next keys navigate by bounded windows. Invalid/reversed saved intervals throw RangeError;
 * the helper does not load settings, validate their policy or enumerate a large saved interval.
 */
export function civilDateWindow(startDate: string, endDate: string, maxDurationDays: number,
    requestedStart?: unknown): CivilDateWindow {

    // UTC timestamps count civil days without allocating or walking the saved interval.
    const start = parseCivilDate(startDate);
    const finish = parseCivilDate(endDate);
    if (!start || !finish || start > finish) throw new RangeError('Invalid calendar interval');
    const oversized = (finish.getTime() - start.getTime()) / 86_400_000 + 1 > maxDurationDays;
    if (!oversized) return {startDate, endDate, previous: null, next: null, oversized, maxDurationDays};

    // Every oversized projection has at most 42 inclusive days. Clamp before
    // enumeration so even a malicious century-wide saved range stays bounded.
    const requested = typeof requestedStart === 'string' ? parseCivilDate(requestedStart) : null;
    const selected = requested && requested >= start && requested <= finish ? requested : start;
    const selectedEnd = new Date(Math.min(selected.getTime() + 41 * 86_400_000, finish.getTime()));
    const previous = selected > start
        ? civilDateKey(new Date(Math.max(start.getTime(), selected.getTime() - 42 * 86_400_000))) : null;
    const next = selectedEnd < finish ? civilDateKey(new Date(selectedEnd.getTime() + 86_400_000)) : null;
    return {startDate: civilDateKey(selected), endDate: civilDateKey(selectedEnd), previous, next, oversized, maxDurationDays};
}
