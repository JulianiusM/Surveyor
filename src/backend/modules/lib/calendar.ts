/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Owns shared server civil-date validation, wall-field projection and inclusive attendance arithmetic.
 * Joi calendar admission reuses the common civil parser; historical local-named formatters explicitly
 * use UTC fields. Zone rewriting retains wall fields through its bounded offset solver, while attendance
 * totals clamp selected registration ranges using civil stepping. Callers own business period admission,
 * source selection and whether fields represent an instant; these helpers perform no SQL or date writes.
 */

import type {AttendanceDateRange} from '../../../types/shared/UtilityTypes';
import {addCivilDays, parseCivilDate} from '../../../common/lib/civilDate';
import type {CustomHelpers, ErrorReport} from 'joi';

/**
 * Format a possibly stored deadline instant as the seconds-bearing datetime-local value expected by the edit
 * parser. Falsy or invalid value yields null. For a valid Date/string conversion, use the supplied timezone when
 * Intl accepts it, otherwise format in UTC, including the existing fallback for absent zones. Assemble named
 * year/month/day/time parts without locale punctuation; this is a display conversion only and neither validates an
 * edit nor changes saved deadlines.
 */
export function deadlineInputValue(value: unknown, timezone: unknown): string | null {

    // Missing/invalid instants have no edit value. Formatting never turns them
    // into a default date or rewrites the persisted deadline.
    if (!value) return null;
    const date = new Date(value as string | Date);
    if (!Number.isFinite(date.getTime())) return null;

    // Use the selected zone when Intl accepts it; the existing UTC fallback
    // keeps a valid instant editable even if its stored zone is unsupported.
    let formatter: Intl.DateTimeFormat;
    try {
        formatter = new Intl.DateTimeFormat('en-CA', {timeZone: String(timezone || 'UTC'), hourCycle: 'h23',
            year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'});
    } catch {
        formatter = new Intl.DateTimeFormat('en-CA', {timeZone: 'UTC', hourCycle: 'h23',
            year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'});
    }

    // Build the datetime-local wall value from named parts, independent of
    // locale punctuation or the server's own display zone.
    const parts = new Map(formatter.formatToParts(date).map(

        /**
         * Index one Intl date/time part by its semantic type for punctuation-independent wall-time assembly. Retain
         * the formatter's value exactly; timezone selection and invalid-instant handling occur before this
         * conversion.
         */
        part => [part.type, part.value]));
    return `${parts.get('year')}-${parts.get('month')}-${parts.get('day')}T${parts.get('hour')}:${parts.get('minute')}:${parts.get('second')}`;
}

/**
 * Validate a stored calendar-date string for Joi without applying the server's local timezone.
 * Use the common civil-date parser and reject impossible or pre-1000 years through helpers.error.
 * Return the original exact string on success rather than a Date or normalized replacement; containing
 * feature schemas still own optionality, period ordering and business admission.
 */
export function validateCalendarDate(value: string, helpers: CustomHelpers): string | ErrorReport {
    const date = parseCivilDate(value);
    if (!date || date.getUTCFullYear() < 1000) return helpers.error('any.invalid');
    return value;
}

/**
 * Project dateObj's UTC calendar fields as the existing YYYY-MM-DD text representation.
 * Despite the historical local name, getters explicitly use UTC and do not apply server/IANA timezone
 * conversion. The supplied Date is not validated or changed; callers own instant/calendar interpretation
 * and must not treat this formatter as admission of an arbitrary stored civil date.
 */
export function toLocalISODate(dateObj: Date) {
    const y = dateObj.getUTCFullYear();
    const m = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

/**
 * Project dateObj's UTC fields into the existing second-precision offset-free datetime string.
 * Pad month/day/hour/minute/second and omit milliseconds and an offset suffix. The historical local name
 * does not imply server timezone conversion or instant parsing; callers supply an admitted Date and
 * own the later interpretation of this wall-field representation.
 */
export function toLocalISOTime(dateObj: Date) {
    const y = dateObj.getUTCFullYear();
    const m = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getUTCDate()).padStart(2, '0');
    const h = String(dateObj.getUTCHours()).padStart(2, '0');
    const min = String(dateObj.getUTCMinutes()).padStart(2, '0');
    const sec = String(dateObj.getUTCSeconds()).padStart(2, '0');
    return `${y}-${m}-${d}T${h}:${min}:${sec}`;
}

/**
 * Retain submitted wall-clock fields while attaching an offset resolved for the requested IANA zone.
 * Parse the existing four-digit-year datetime shape, discard any original suffix and iteratively solve
 * an offset from a UTC-field guess, preserving whether seconds/milliseconds were supplied. Invalid shape
 * or Intl-zone failure throws. The bounded iteration retains existing DST gap/overlap behavior rather
 * than promising a unique valid local instant or full calendar admission.
 */
export function rewriteISOToZone(isoString: string, timeZone: string): string {

    // 1) Parse *fields only* (ignore original offset when rebuilding)
    const m = new RegExp(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(?:Z|[+-]\d{2}:?\d{2})?$/).exec(isoString.trim());
    if (!m) throw new Error("Invalid ISO datetime");

    const [, y, mo, d, h, mi, s = "00", ms = "0"] = m;
    const Y = +y, M = +mo, D = +d, H = +h, Min = +mi, S = +s, Ms = +ms.padEnd(3, "0");

    // 2) Helper: get offset in minutes for a given UTC epoch in the target zone

    /**
     * Resolve this target zone's short GMT offset at the supplied UTC epoch using Intl metadata.
     * Parse the supported GMT/sign/hour/minute spellings and return signed minutes, with zero for an
     * unmatched representation. Intl/date errors propagate. This samples an instant's zone offset for the
     * bounded wall-field solver, not an independent decision about ambiguous/nonexistent local times.
     */
    function getOffsetMinutes(epochMs: number) {
        const p = new Intl.DateTimeFormat('en-US', {
            timeZone,
            timeZoneName: 'shortOffset'
        }).formatToParts(new Date(epochMs)).find(x => x.type === 'timeZoneName');

        // p.value examples: "GMT", "GMT+2", "GMT-05:30"
        const m = p?.value.match(/^GMT(?:(?<sign>[+-])(?<hh>\d{1,2})(?::?(?<mm>\d{2}))?)?$/);
        if (!m) return 0;
        const sign = (m.groups?.sign === '-') ? -1 : 1;
        const hh = m.groups?.hh ? Number.parseInt(m.groups.hh, 10) : 0;
        const mm = m.groups?.mm ? Number.parseInt(m.groups.mm, 10) : 0;
        return sign * (hh * 60 + mm);
    }

    // 3) Solve for the UTC instant whose *local time in the zone* equals the parsed fields
    //    L = U + offset(U). Start with a guess and iterate (offset only changes at DST edges).
    let guess = Date.UTC(Y, M - 1, D, H, Min, S, Ms);
    let lastOffset = getOffsetMinutes(guess);
    let utc = guess - lastOffset * 60_000;
    for (let i = 0; i < 3; i++) {
        const off = getOffsetMinutes(utc);
        if (off === lastOffset) break;
        lastOffset = off;
        utc = guess - off * 60_000;
    }

    // 4) Build the offset label ±HH:MM
    const offMin = getOffsetMinutes(utc);
    const sign = offMin < 0 ? '-' : '+';
    const abs = Math.abs(offMin);
    const offHH = String(Math.floor(abs / 60)).padStart(2, '0');
    const offMM = String(abs % 60).padStart(2, '0');
    const offsetStr = `${sign}${offHH}:${offMM}`;

    // 5) Return the original wall-clock fields with the computed offset.

    /**
     * Pad a parsed wall-field number to the supplied minimum width, defaulting to two digits.
     * Preserve the existing String/padStart representation without truncating wider values.
     * This local rendering helper validates neither a calendar value nor timezone applicability.
     */
    const pad = (n: any, len = 2) => String(n).padStart(len, '0');
    const hasSeconds = m[6] !== undefined;
    const hasMillis = m[7] !== undefined;

    const timeCore =
        `${pad(H)}:${pad(Min)}` +
        (hasSeconds ? `:${pad(S)}` : '') +
        (hasMillis ? `.${pad(Ms, 3)}` : '');

    return `${pad(Y, 4)}-${pad(M, 2)}-${pad(D, 2)}T${timeCore}${offsetStr}`;
}

/**
 * Rebuild the supplied legacy datetime's first nineteen wall-field characters as a UTC Date.
 * Ignore an offset/millisecond suffix rather than parsing its instant, use zero time for a date-only
 * shape and preserve JavaScript Date.UTC normalization behavior. Callers own structural/civil validation;
 * malformed inputs may throw or produce an invalid Date, and the historical local name adds no zone conversion.
 */
export function fromISOtoLocal(isoDateStr: string) {

    // This legacy conversion intentionally preserves fields rather than parsing an instant.
    const isoDate = isoDateStr.slice(0, 19);
    const [y, m, d] = isoDate.split('-');
    const [day, time] = d.split('T');
    let h = 0, min = 0, sec = 0;
    if (time) {
        [h, min, sec] = time.split(':').map(Number);
    }
    return new Date(Date.UTC(Number(y), Number(m) - 1, Number(day), h, min, sec || 0));
}

/**
 * Return a fresh Date sampled from the process wall clock at invocation.
 * No arguments, persistence or timezone conversion are involved. This is a current-time convenience,
 * not a monotonic elapsed-time clock or a database transaction timestamp; callers choose the relevant
 * comparison/admission semantics and retain ordinary clock-change behavior.
 */
export function now() {
    return new Date();
}

/**
 * Compare a proposed inclusive arrival/departure pair against the supplied inclusive window.
 * Return whether a is no later than d, no earlier than start and d no later than end using existing
 * JavaScript comparisons. Callers must supply consistently comparable admitted values; no parsing,
 * calendar validation, timezone conversion or mixed Date/string normalization occurs here.
 */
export function isWithinWindow(start: string | Date, end: string | Date, a: string | Date, d: string | Date) {
    return a <= d && a >= start && d <= end;
}

/**
 * Return the lexicographically earlier of two caller-admitted canonical civil-date strings.
 * The fixed-width YYYY-MM-DD ordering makes this useful for inclusive attendance clamping. No date is
 * parsed or normalized here; malformed/differently shaped text retains ordinary string ordering, so
 * the enclosing feature must establish the common calendar representation before calling.
 */
function minDate(a: string, b: string) {
    return a < b ? a : b;
}

/**
 * Return the lexicographically later of two caller-admitted canonical civil-date strings.
 * The comparison supports inclusive attendance-window clamping without converting a civil day into
 * an instant. No parsing, validity or timezone guarantee is added; callers retain the canonical date
 * representation contract needed for ordinary string ordering to correspond to calendar order.
 */
function maxDate(a: string, b: string) {
    return a > b ? a : b;
}

/**
 * Count inclusive per-day attendance from eventStart/eventEnd and supplied registration date ranges.
 * Initialize the event window, fall back absent arrival/departure to its endpoints, clamp each range
 * and add one for every covered day. Common civil stepping retains its validation/final-step errors
 * without comparing a later extended year after an included endpoint. This is raw selected-row counting,
 * not distinct-person admission, registration capacity, SQL aggregation or a persistent attendance rewrite.
 */
export function buildDateTotals(
    eventStart: string,
    eventEnd: string,
    regs: Array<AttendanceDateRange>
): Record<string, number> {

    // Initialize all days in the event window to 0
    const totals: Record<string, number> = {};
    let cur = eventStart;
    while (cur <= eventEnd) {
        totals[cur] = 0;

        // Validate the same final step as before, but do not compare its extended
        // year with a four-digit endpoint after the last event day is included.
        const nextDay = addCivilDays(cur, 1);
        if (cur === eventEnd) break;
        cur = nextDay;
    }

    // Tally each registration
    for (const r of regs) {
        const arr = r.arrivalDate ?? eventStart;
        const dep = r.departureDate ?? eventEnd;

        // Clamp to event window
        let start = maxDate(arr, eventStart);
        let end = minDate(dep, eventEnd);
        if (start > end) continue; // outside window or invalid

        // Increment each covered day
        let d = start;
        while (d <= end) {
            totals[d] = (totals[d] ?? 0) + 1;

            // Attendance has its own clamped endpoint. Keep its final step's error
            // behavior while preventing a second traversal beyond that endpoint.
            const nextDay = addCivilDays(d, 1);
            if (d === end) break;
            d = nextDay;
        }
    }

    return totals;
}
