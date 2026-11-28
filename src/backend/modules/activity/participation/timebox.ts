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
 * Owns Activity slot ordering and same-day overlap comparison using the existing rounded-minute coordinate.
 * Availability warnings and fair allocation reuse one fixed-digit time decoder, nullable slot timeboxes
 * and day/start/position ordering. Missing or nonmatching time strings stay unknown rather than become
 * midnight. This helper rounds seconds but validates neither clock-field ranges nor chronology; feature
 * owners retain admission, range and incomplete/overnight decisions independently of these helpers.
 * No saved slot, assignment, permission or timezone state is loaded or changed here.
 */

import type {SlotTimeboxCandidate, SlotTimebox} from '../../../../types/server/ActivityTypes';

import {ActivitySlot} from '../../database/entities/activity/ActivitySlot';

/**
 * Decode an optional fixed-digit HH:MM or HH:MM:SS string into rounded whole minutes.
 * Return null for missing/nonmatching input or failed numeric conversion. Seconds contribute a minute
 * fraction before Math.round; this is not an exact second coordinate. The helper does not reject
 * out-of-range clock fields or validate a business interval, so callers retain those input constraints.
 */
export function parseTimeToMinutes(time?: string | null): number | null {

    // Check the existing fixed-digit syntax without treating a missing value as midnight or bounding clock fields.
    if (!time) return null;
    const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(time);
    if (!match) return null;

    // Keep seconds in the intermediate coordinate; callers compare the final rounded minute value.
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    const seconds = Number(match[3] ?? 0);

    if (Number.isNaN(hours) || Number.isNaN(minutes) || Number.isNaN(seconds)) {
        return null;
    }

    // This quantization is shared by ordering and overlap decisions, not a saved time normalization.
    return Math.round(hours * 60 + minutes + seconds / 60);
}

/**
 * Project the supplied slot candidate's start/end strings through the shared minute decoder.
 * Return independent nullable minute values, preserving a missing endpoint rather than filling it.
 * No day, duration, chronological ordering or overnight interpretation is inferred; overlap callers
 * decide how incomplete timeboxes affect their existing feature rule.
 */
export function toSlotTimebox(slot: SlotTimeboxCandidate): SlotTimebox {
    return {
        startMinutes: parseTimeToMinutes(slot.startTime),
        endMinutes: parseTimeToMinutes(slot.endTime),
    };
}

/**
 * Order two supplied Activity slot candidates by day, known rounded start time, then position.
 * Compare day strings first; on the same day a known start precedes an unknown one, and unequal known
 * starts sort numerically. Ties or two unknown starts use pos with the existing zero default. Return
 * a comparator result without mutating slots, validating dates or introducing a separate allocation order.
 */
export function compareSlotsByDayAndTime(a: SlotTimeboxCandidate, b: SlotTimeboxCandidate): number {

    // Day identity precedes every within-day time or positional preference.
    const dayCompare = a.day.localeCompare(b.day);
    if (dayCompare !== 0) return dayCompare;

    // Known start times sort before unknown ones, using the shared rounded-minute coordinate.
    const aStart = parseTimeToMinutes(a.startTime);
    const bStart = parseTimeToMinutes(b.startTime);

    if (aStart !== null && bStart !== null && aStart !== bStart) {
        return aStart - bStart;
    }

    if (aStart !== null && bStart === null) return -1;
    if (aStart === null && bStart !== null) return 1;

    // Preserve the existing position fallback for equal or absent start coordinates.
    const aPos = a.pos ?? 0;
    const bPos = b.pos ?? 0;
    return aPos - bPos;
}

/**
 * Test two supplied slot candidates for strict interval overlap on the same day.
 * Different days or any missing decoded endpoint return false. Otherwise compare their rounded-minute
 * start/end coordinates with strict inequalities, so touching endpoints are separate. Callers supply
 * chronologically valid intervals; this predicate neither validates ranges nor handles overnight spans.
 */
export function slotsOverlap(a: SlotTimeboxCandidate, b: SlotTimeboxCandidate): boolean {

    // Partial timeboxes and different days provide no positive overlap evidence to this predicate.
    if (a.day !== b.day) return false;

    const {startMinutes: aStart, endMinutes: aEnd} = toSlotTimebox(a);
    const {startMinutes: bStart, endMinutes: bEnd} = toSlotTimebox(b);

    if (aStart === null || aEnd === null || bStart === null || bEnd === null) {
        return false;
    }

    // Strict inequalities keep touching rounded-minute boundaries separate; valid chronology remains caller-owned.
    return aStart < bEnd && bStart < aEnd;
}

/**
 * Apply the sole Activity day/time/position ordering to two loaded ActivitySlot entities.
 * Select each entity's day, start/end and position into the shared candidate comparator, preserving
 * nullable time/position behavior without duplicating its ordering decisions. The entities remain
 * unchanged, and source loading, saved order writes and input validity stay with feature/DBAL owners.
 */
export function compareActivitySlots(a: ActivitySlot, b: ActivitySlot): number {
    return compareSlotsByDayAndTime(
        {day: a.day, startTime: a.startTime, endTime: a.endTime, pos: a.pos},
        {day: b.day, startTime: b.startTime, endTime: b.endTime, pos: b.pos},
    );
}
