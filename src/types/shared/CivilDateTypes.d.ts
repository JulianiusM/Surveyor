/**
 * Owns civil-calendar week and bounded-window results shared by date helpers and feature presenters.
 * Activity schedule/creation and server projections use stored calendar days independently of time zones.
 * These contracts describe the selected interval and navigation only; they do not replace saved endpoints
 * or decide whether a feature may read or persist the dates.
 */

/**
 * Describe one Monday-anchored week returned by shared civil-date grouping for Activity presentation.
 * start identifies the actual Monday, which may precede the requested saved range; days includes only that range's keys.
 * These strings represent calendar dates independently of viewer timezone, without authorizing a saved date change.
 */
export interface CivilDateWeek {
    start: string;
    days: string[];
}

/**
 * Describe the shared calendar helper's selected inclusive presentation interval and optional navigation neighbors.
 * previous/next are null at the applicable saved-range boundaries; oversized records whether bounded navigation applies.
 * maxDurationDays retains the caller's configured limit, while stored feature endpoints remain independent of this projection.
 */
export interface CivilDateWindow {
    startDate: string;
    endDate: string;
    previous: string | null;
    next: string | null;
    oversized: boolean;
    maxDurationDays: number;
}
