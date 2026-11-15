/**
 * Owns the Event feature's civil-day, instant and dietary display adapters.
 * Summary, registration-link and participant views format the same admitted values with locale-specific wording
 * while retaining their distinct missing/invalid-value fallbacks. These helpers perform no Event read, contact
 * discovery, deadline admission or dietary normalization.
 */

import type {LocalizationContext} from '../../../types/shared/LocalizationTypes';
import {formatCivilDate} from '../../../common/lib/civilDate';

/**
 * Format a required stored Event day in the requested locale using the shared civil-calendar owner.
 * Retain the existing native full-date fallback when the common formatter cannot classify the value. This
 * returns display text without changing the saved day or deadline; native locale failures propagate.
 */
export function formatEventCivilDate(value: string, locale: string): string {
    return formatCivilDate(value, locale, {dateStyle: 'full'})
        ?? new Date(value).toLocaleString(locale, {dateStyle: 'full'});
}

/**
 * Format an optional participant attendance day in the requested locale.
 * Absent values produce the established dash; valid civil days use the common formatter. Other parseable date
 * values retain the native date fallback, while an invalid value remains visible as its original text instead
 * of silently inventing an attendance date.
 */
export function formatEventDate(value: string | null | undefined, locale: string): string {

    // Missing attendance is distinct from an invalid stored value, which the later fallback preserves verbatim.
    if (!value) return '—';
    const civilDate = formatCivilDate(value, locale);
    if (civilDate !== null) return civilDate;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(locale);
}

/**
 * Format an optional registration-link expiry instant for the viewer's locale and local zone.
 * Absent or unparseable instants display the existing dash. A valid value uses native locale formatting; this
 * helper does not change expiry, infer link eligibility or convert a civil day into a deadline.
 */
export function formatEventTimestamp(value: string | null | undefined, locale: string): string {

    // Expiry display has no useful invalid-value text; both absence and failed parsing use the dash marker.
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(locale);
}

const dietaryMessages = {
    MEAT: 'event.dietBadge.MEAT', FISH: 'event.dietBadge.FISH', VEGETARIAN: 'event.dietBadge.VEGETARIAN',
    VEGAN: 'event.dietBadge.VEGAN', HALAL: 'event.dietBadge.HALAL', KOSHER: 'event.dietBadge.KOSHER',
    ALLERGIES: 'event.dietBadge.ALLERGIES', COMMENT: 'event.dietBadge.COMMENT',
    MEAT_OR_FISH: 'event.dietBadge.MEAT_OR_FISH', JUST_MEAT: 'event.dietBadge.JUST_MEAT', JUST_FISH: 'event.dietBadge.JUST_FISH',
} as const;

/**
 * Translate the supplied known dietary choice or aggregate badge through the Event catalog.
 * Only own keys of the fixed label map are accepted; unknown values use the generic Unknown message rather
 * than becoming catalog paths or raw interface text. The admitted dietary value itself is unchanged.
 */
export function eventDietaryLabel(messages: LocalizationContext, choice: string): string {
    if (!Object.hasOwn(dietaryMessages, choice)) return messages.t('common.unknown');

    // Only fixed catalog identities cross this lookup; dates have a separate path.
    return messages.t(dietaryMessages[choice as keyof typeof dietaryMessages]);
}
