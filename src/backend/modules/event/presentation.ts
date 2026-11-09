/** Project ordinary Event facts for current page views and staged normalized outputs.
 * Callers admit their own source first; participant information, actions, tokens and finance stay with their owners. */

import type {EventOrdinaryFacts, EventViewContent, EventViewAppearance, EventViewActions, EventParticipantsViewSource} from '../../../types/EventTypes';
import type {components} from '../../../types/api/v1';
import type {EventRegistration} from '../database/entities/event/EventRegistration';
import type {Event} from '../database/entities/event/Event';

/** Select only the actual admitted selector metadata; limited connection context contributes just identity/title. */
export function presentEventPickerOption(option: components['schemas']['EventPickerOption']): components['schemas']['EventPickerOption'] {
    return {id: option.id, title: option.title,
        ...(option.startDate !== undefined ? {startDate: option.startDate} : {}),
        ...(option.endDate !== undefined ? {endDate: option.endDate} : {}),
        ...(option.archived !== undefined ? {archived: option.archived} : {}),
        ...(option.description !== undefined ? {description: option.description} : {}),
        ...(option.deadlinePassed !== undefined ? {deadlinePassed: option.deadlinePassed} : {})};
}

/** Share the actual selector envelope between established calendar search and bounded title-only connection search. */
export function presentEventPickerOptions(items: readonly components['schemas']['EventPickerOption'][],
    selected: components['schemas']['EventPickerOption'] | null, nextCursor: string | null,
    supportsDetailFilters?: boolean): components['schemas']['EventPickerOptions'] {
    return {items: [...items], selected, nextCursor,
        ...(supportsDetailFilters !== undefined ? {supportsDetailFilters} : {})};
}

/** Select the shared ordinary fields without loading another source or granting an information capability. */
export function projectEventOrdinaryFacts(event: Event): EventOrdinaryFacts {

    // Keep the current optional-value and boolean normalization identical for live and normalized readers.
    return {startDate: event.startDate, endDate: event.endDate, location: event.location ?? null,
        bindingDeadline: event.bindingDeadline ? new Date(event.bindingDeadline).toISOString() : null,
        timezone: event.timezone || 'UTC', maxParticipants: event.maxParticipants ?? null,
        requireDietaryInfo: Boolean(event.requireDietaryInfo), allowDietComment: Boolean(event.allowDietComment),
        allowRegDateUpdatesAfterDeadline: Boolean(event.allowRegDateUpdatesAfterDeadline),
        allowRegCancelationAfterDeadline: Boolean(event.allowRegCancelationAfterDeadline),
        allowRegDietUpdateAfterDeadline: Boolean(event.allowRegDietUpdateAfterDeadline)};
}


/** Project only the current profile's attendance and its normalized dietary values. */
export function projectEventRegistration(registration: EventRegistration | null): components['schemas']['EventRegistration'] | null {
    if (!registration) return null;
    const dietary = registration.dietaryChoices ?? [];
    return {id: String(registration.id), arrivalDate: registration.arrivalDate, departureDate: registration.departureDate,
        dietary: dietary.map(choice => choice.choice),
        allergyNotes: dietary.find(choice => choice.choice === 'ALLERGIES')?.additionalInfo ?? '',
        dietComment: dietary.find(choice => choice.choice === 'COMMENT')?.additionalInfo ?? ''};
}

/** Assemble the actual page DTO from admitted ordinary facts and a separately supplied action context.
 * Missing protected information and action evidence stay omitted, never inferred from registration or visible controls. */
export function presentEventView(content: EventViewContent, appearance: EventViewAppearance,
    actions?: EventViewActions): components['schemas']['EventView'] {

    // The source supplies canonical capacity and only its authorized count; no visible roster is recounted here.
    return {id: content.id, title: content.title,
        ...(Object.hasOwn(content, 'description') ? {description: content.description} : {}),
        startDate: content.startDate, endDate: content.endDate, location: content.location,
        bindingDeadline: content.bindingDeadline, timezone: content.timezone, maxParticipants: content.maxParticipants,
        requireDietaryInfo: content.requireDietaryInfo, allowDietComment: content.allowDietComment,
        allowRegDateUpdatesAfterDeadline: content.allowRegDateUpdatesAfterDeadline,
        allowRegCancelationAfterDeadline: content.allowRegCancelationAfterDeadline,
        allowRegDietUpdateAfterDeadline: content.allowRegDietUpdateAfterDeadline,
        ...(content.registrationCount !== undefined ? {registrationCount: content.registrationCount} : {}),
        isFull: content.isFull, registration: content.registration, ...appearance,
        ...(content.information !== undefined ? {information: {...content.information}} : {}),
        ...(content.hasInvoicePools !== undefined ? {hasInvoicePools: content.hasInvoicePools} : {}),
        ...(actions?.capabilities ? {capabilities: actions.capabilities} : {})};
}

/** Prepare the actual roster wire shape from admitted rows and complete authorized summaries.
 * This shared mapper grants no information authority and never counts a filtered roster as canonical input. */
export function presentEventParticipants(source: EventParticipantsViewSource): components['schemas']['EventParticipants'] {

    // Flatten only supplied information families. Admitted nulls retain their meaning; denied fields have no key.
    const participants = source.participants.map(participant => ({id: String(participant.id), profileId: participant.profileId,
        name: participant.name, ...(Object.hasOwn(participant, 'email') ? {email: participant.email} : {}),
        ...(Object.hasOwn(participant, 'arrivalDate') ? {arrivalDate: participant.arrivalDate} : {}),
        ...(Object.hasOwn(participant, 'departureDate') ? {departureDate: participant.departureDate} : {}),
        ...(participant.dietaryChoices !== undefined ? {dietary: (participant.dietaryChoices ?? [])
            .map(choice => ({choice: choice.choice, additionalInfo: choice.additionalInfo ?? null}))} : {})}));

    // Totals come from the complete source calculation, independently of which identities this response contains.
    return {participants, generatedAt: source.generatedAt,
        ...(source.hiddenParticipantCount !== undefined && source.hiddenParticipantCount > 0
            ? {hiddenParticipantCount: source.hiddenParticipantCount} : {}),
        ...(source.totals !== undefined ? {totals: Object.entries(source.totals).map(([key, count]) => ({key, count}))} : {}),
        ...(source.dateTotals !== undefined ? {dateTotals: Object.entries(source.dateTotals).map(([date, count]) => ({date, count}))} : {}),
        ...(source.allergies !== undefined ? {allergies: [...source.allergies]} : {}),
        ...(source.comments !== undefined ? {comments: [...source.comments]} : {})};
}
