/**
 * Owns the Event's existing self-cancellation time boundary. Both retained records and the original
 * cancellation operation use this same rule; the attendance-date and dietary exceptions are independent.
 */

import type {Event} from '../../database/entities/event/Event';
import {APIError} from '../../lib/errors';

/** Check whether this Event's current cancellation settings still permit ordinary self-cancellation. */
export function mayCancelEventRegistration(event: Event, now = Date.now()): boolean {
    return Boolean(event.allowRegCancelationAfterDeadline || !event.bindingDeadline || !(Date.parse(event.bindingDeadline) < now));
}

/** Same detail-change window for an existing registration, its writer and a permission consequence review. */
export function eventRegistrationDetailsAvailable(event: Event, deadlinePassed = Boolean(event.bindingDeadline && Date.parse(event.bindingDeadline) < Date.now())) {
    return {dates: !deadlinePassed || event.allowRegDateUpdatesAfterDeadline,
        dietary: !deadlinePassed || event.allowRegDietUpdateAfterDeadline};
}

/** Reject closed self-cancellation using the existing source diagnostic, even without a saved row. */
export function requireEventCancellationWindow(event: Event): void {
    if (!mayCancelEventRegistration(event)) {
        throw new APIError('Cancellation is not allowed after registration deadline has passed', {}, 403, {cause: 'EVENT_CANCELLATION_CLOSED'});
    }
}
