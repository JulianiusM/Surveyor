/**
 * Owns display-only Activity names, civil-calendar labels, slot descriptions and assignment-warning text.
 * Schedule, participant, creation and review components use these same labels from already admitted wire data.
 * The module formats existing facts and explicit generated-name markers; it performs no profile lookup, sibling
 * plan discovery, requirement calculation write or permission decision.
 */



import type {ActivitySlotViewContract, ActivityWarningContract} from '../../../types/shared/ApiSchemas';
import type {Translator} from '../../../types/shared/LocalizationTypes';
import {civilDateWeeks, formatCivilDate} from '../../../common/lib/civilDate';
import {countInclusiveDays} from '../../../common/activity/requirements';

/**
 * Choose a participant label from the supplied raw name and explicit fallback marker.
 * When nameIsFallback is false, preserve user text, including an empty name. When it is true, translate the
 * profile-specific fallback only if profileId was supplied, otherwise the generic participant label. The caller
 * owns the marker; this display helper never discovers a Profile or interprets a literal name as a catalog key.
 */
export function activityParticipantName(name: string | null | undefined, t: Translator, nameIsFallback = false,
    profileId?: string | null): string {

    // The explicit origin marker separates generated display names from literal user-owned text.
    if (!nameIsFallback) return name ?? '';
    return profileId ? t('activity.profileFallback', {id: profileId}) : t('activity.participant');
}

/**
 * Group the start/end civil-day draft into the same Monday-based weeks used by saved schedules.
 * Return the creation form's array-of-day-arrays projection, rejecting a complete draft whose inclusive duration
 * exceeds maxDurationDays before allocating its calendar. The effective limit comes from the caller; this preview
 * guard does not validate or authorize persistence, and malformed endpoints retain the shared calendar fallback.
 */
export function activityCreationWeeks(start: string, end: string, maxDurationDays = 366): string[][] {

    // Reject oversized drafts before week/day allocation. The server supplies
    // the effective maximum; this display guard never authorizes persistence.
    if (start && end && countInclusiveDays(start, end) > maxDurationDays) return [];
    return civilDateWeeks(start, end).map(week => week.days);
}

/**
 * Format the supplied ISO civil day as a short weekday in the selected locale.
 * Prefer the shared civil-date formatter; retain the existing UTC-midnight native Date fallback when that helper
 * cannot format the value. The returned label changes no stored date, and native locale errors remain visible
 * to the caller rather than selecting another locale silently.
 */
export function activityDayLabel(day: string, locale: string): string {
    return formatCivilDate(day, locale, {weekday: 'short'})
        ?? new Date(day + 'T00:00:00Z').toLocaleDateString(locale, {weekday: 'short'});
}

/**
 * Format the supplied civil day for participant attendance display in the selected locale.
 * Use the shared calendar formatter first and retain the existing UTC-midnight Date fallback for other values.
 * This returns presentation text only; it does not reinterpret attendance boundaries or update a draft.
 */
export function activityDateLabel(day: string, locale: string): string {
    return formatCivilDate(day, locale) ?? new Date(day + 'T00:00:00Z').toLocaleDateString(locale);
}

/**
 * Describe one already visible slot using its title, civil day and optional start/end time.
 * The translator supplies the surrounding wording; times are displayed at minute precision and a missing side
 * uses the existing dash marker. No slot lookup, time-zone conversion or authorization is performed.
 */
export function activitySlotLabel(slot: Pick<ActivitySlotViewContract, 'title' | 'day' | 'startTime' | 'endTime'>, t: Translator): string {
    const time = slot.startTime || slot.endTime ? ` (${slot.startTime?.slice(0, 5) || '–'}-${slot.endTime?.slice(0, 5) || '–'})` : '';
    return t('activity.describeSlot', {title: slot.title, date: slot.day, time});
}

/**
 * Translate one admitted assignment warning using the supplied visible schedule for local labels.
 * Ordinary warning kinds use their catalog message. Overlap warnings combine only server-supplied redacted
 * details or visible local slots, preserving unknown foreign IDs as opaque labels. Required-priority and
 * confirmable flags select existing wording; this helper neither grants an overlap exception nor reads another plan.
 */
export function activityWarningLabel(warning: ActivityWarningContract, slots: ActivitySlotViewContract[], t: Translator): string {

    // Simple warning kinds have no foreign details to assemble; overlaps follow the redacted-detail path below.
    const keys = {ineligible_participant: 'activity.warningIneligible', outside_attendance: 'activity.warningAttendance',
        arrival_day: 'activity.warningArrival', arrival_time_restricted: 'activity.warningArrivalTime',
        departure_day: 'activity.warningDeparture', departure_time_restricted: 'activity.warningDepartureTime',
        over_capacity: 'activity.fullHint'} as const;
    if (warning.type !== 'overlap') return t(keys[warning.type] ?? 'activity.warningUnknown');

    // The dialog keeps all conflicts in one escaped sentence. Retain its
    // commas and parenthesized timeboxes so wrapping and emphasis stay equivalent.
    const conflicts: string[] = [];
    for (const detail of warning.overlapDetails ?? []) {
        const title = detail.title || localSlotLabel(detail.id);
        const time = detail.startTime && detail.endTime ? ` (${detail.startTime.slice(0, 5)}–${detail.endTime.slice(0, 5)})` : '';
        conflicts.push(`${detail.planTitle ? detail.planTitle + ': ' : ''}${t('activity.warningSlot', {title, date: detail.day})}${time}`);
    }
    if (!conflicts.length) {
        for (const id of warning.conflicts ?? []) conflicts.push(localSlotLabel(id));
    }
    const details = conflicts.length ? ': ' + conflicts.join(', ') : '';
    return t(warning.requiredPriority ? 'activity.warningOverlapPriority' : warning.confirmable ? 'activity.warningOverlapConfirm' : 'activity.warningOverlapDetail', {details});

    /**
     * Resolve one warning slot ID only against the visible slots captured by activityWarningLabel.
     * A local match uses the same title/date/time description as other Activity controls; an unmatched ID receives
     * the opaque slot-ID message. This fallback performs no discovery and cannot reveal a hidden sibling slot.
     */
    function localSlotLabel(id: string): string {
        const slot = slots.find(candidate => candidate.id === id);
        return slot ? activitySlotLabel(slot, t) : t('activity.slotIdLabel', {id});
    }
}
