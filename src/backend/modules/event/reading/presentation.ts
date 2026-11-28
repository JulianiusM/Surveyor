/**
 * Owns shared Event wire projection for current admitted controllers/linkage and staged normalized readers.
 * Select ordinary calendar/registration facts, bounded selector metadata, page appearance/action inputs
 * and independently admitted participant families. Source owners retain authorization, snapshot and
 * complete counts; these pure mappers preserve omission versus authorized null rather than rebuilding
 * grants or recounting a visible roster. Live and staged callers share actual output shapes while
 * keeping their distinct admission contracts, and this module performs no lookup, command or activation.
 */


import type {
    EventParticipantsContract,
    EventPickerOptionContract,
    EventPickerOptionsContract,
    EventRegistrationContract,
    EventViewContract,
    NormalizedEventDuplicateContract,
} from '../../../../types/shared/ApiSchemas';
import type {EventInformationCapabilityCheck, EventOrdinaryFacts, EventViewContent, EventViewAppearance, EventViewActions, EventParticipantsViewSource} from '../../../../types/server/EventTypes';
import type {PermissionEventInformationSource} from '../../../../types/server/PermissionTypes';

import type {EventRegistration} from '../../database/entities/event/EventRegistration';
import type {Event} from '../../database/entities/event/Event';

/** Select the independent information families for this already admitted Event read. */
export function eventInformationAccess(allows: EventInformationCapabilityCheck): PermissionEventInformationSource['access'] {
    return {participants: allows('participants.read'), attendance: allows('event.attendance.read'),
        contacts: allows('event.contacts.read'), dietary: allows('event.dietary.read'), description: allows('description.read')};
}

/** An admitted roster or any complete contextual information family supplies its names. */
export function hasCompleteEventPeopleAccess(access: PermissionEventInformationSource['access']): boolean {
    return access.participants || access.attendance || access.contacts || access.dietary;
}

/**
 * Select only the supplied admitted Event picker option's declared wire fields.
 * Always retain identity/title and include calendar, archive, description and deadline metadata only
 * when defined by the source. Authorized null values remain distinct from omitted fields, so limited
 * connection callers can supply title/ID alone. This mapper discovers no source and grants no filter
 * or Event information authority merely because an option is rendered.
 */
export function presentEventPickerOption(option: EventPickerOptionContract): EventPickerOptionContract {

    // Source omission means unavailable information; retain an authorized null without fabricating peer fields.
    return {id: option.id, title: option.title,
        ...(option.startDate !== undefined ? {startDate: option.startDate} : {}),
        ...(option.endDate !== undefined ? {endDate: option.endDate} : {}),
        ...(option.archived !== undefined ? {archived: option.archived} : {}),
        ...(option.description !== undefined ? {description: option.description} : {}),
        ...(option.deadlinePassed !== undefined ? {deadlinePassed: option.deadlinePassed} : {})};
}

/**
 * Wrap the supplied admitted option page, independently resolved selection and opaque continuation cursor.
 * Copy the item array without changing its values/order and include supportsDetailFilters only when
 * the caller supplied it. Existing calendar callers retain their omission behavior; limited connection
 * callers explicitly advertise false. This envelope creates no selected placeholder, lookup or paging policy.
 */
export function presentEventPickerOptions(items: readonly EventPickerOptionContract[],
    selected: EventPickerOptionContract | null, nextCursor: string | null,
    supportsDetailFilters?: boolean): EventPickerOptionsContract {

    // The source owns page/selection and filter support; this envelope changes only the outer array container.
    return {items: [...items], selected, nextCursor,
        ...(supportsDetailFilters !== undefined ? {supportsDetailFilters} : {})};
}

/**
 * Select the supplied Event's ordinary calendar, location, deadline, capacity and registration-policy values.
 * Normalize absent location/capacity to null, missing timezone to UTC and policy flags to booleans;
 * format a present deadline as ISO using its existing Date conversion. The live caller retains that
 * conversion's failure behavior, while staged source validation is separate. Return no description,
 * roster, action grant or finance information and perform no read or permission calculation here.
 */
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

/** Copy the bounded Event creation values from an admitted source; the caller owns description disclosure. */
export function projectEventDuplicateFields(event: Event): NormalizedEventDuplicateContract['values'] {

    // Keep the existing empty copied deadline instead of reusing the source's live registration restriction.
    return {title: event.title, startDate: event.startDate, endDate: event.endDate, location: event.location ?? '',
        bindingDeadline: '', deadlineTz: event.timezone || 'UTC', maxParticipants: event.maxParticipants || null,
        requireDietaryInfo: Boolean(event.requireDietaryInfo), allowDietComment: Boolean(event.allowDietComment),
        allowRegDateUpdatesAfterDeadline: Boolean(event.allowRegDateUpdatesAfterDeadline),
        allowRegCancelationAfterDeadline: Boolean(event.allowRegCancelationAfterDeadline),
        allowRegDietUpdateAfterDeadline: Boolean(event.allowRegDietUpdateAfterDeadline)};
}

/**
 * Project the supplied already selected own registration, or return null when absent.
 * Stringify its saved numeric ID, preserve attendance dates and select dietary choice identities with
 * the existing first ALLERGIES/COMMENT additional text or empty fallback. The caller establishes whose
 * registration may be disclosed; this mapper loads no roster, checks no ownership and creates no
 * attendance, dietary or financial permission from the registration's presence.
 */
export function projectEventRegistration(registration: EventRegistration | null): EventRegistrationContract | null {
    if (!registration) return null;

    // Read only the already selected own row; absent special dietary text keeps its established empty representation.
    const dietary = registration.dietaryChoices ?? [];
    return {id: String(registration.id), arrivalDate: registration.arrivalDate, departureDate: registration.departureDate,
        dietary: dietary.map(choice => choice.choice),
        allergyNotes: dietary.find(choice => choice.choice === 'ALLERGIES')?.additionalInfo ?? '',
        dietComment: dietary.find(choice => choice.choice === 'COMMENT')?.additionalInfo ?? ''};
}

/**
 * Assemble the generated Event page from admitted content, same-root appearance and optional explicit actions.
 * Preserve independently supplied description/count/information/finance availability only when present,
 * including authorized null or zero values. Copy information and attach capabilities only from actions;
 * canonical isFull/counts remain source-owned rather than derived from visible participants. This pure
 * projection admits no page, synthesizes no missing grant and neither reads nor writes Event state.
 */
export function presentEventView(content: EventViewContent, appearance: EventViewAppearance,
    actions?: EventViewActions): EventViewContract {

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
        ...(content.ownCancellationClosed ? {ownCancellationClosed: content.ownCancellationClosed} : {}),
        ...(actions?.participationActions ? {participationActions: actions.participationActions} : {}),
        ...(actions?.capabilities ? {capabilities: actions.capabilities} : {})};
}

/**
 * Assemble the actual roster DTO from supplied admitted people and complete authorized source summaries.
 * Stringify registration IDs and flatten only present contact/attendance/dietary families, preserving
 * their authorized nulls while omitting denied keys. Include hidden count only when positive and map
 * supplied totals/date totals plus allergy/comment copies without recalculation. generatedAt is caller
 * evidence, not a new read here; a partial visible roster never substitutes for canonical source totals.
 */
export function presentEventParticipants(source: EventParticipantsViewSource): EventParticipantsContract {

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
