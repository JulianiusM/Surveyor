import type {EntityManager} from 'typeorm';
import type {PermissionEventAttachmentCard, PermissionEventInformation, PermissionEventInformationSource,
    PermissionEventContent, PermissionEventOrdinaryFacts, PermissionEventParticipant, PermissionEventParticipantExport,
    PermissionParticipantSource} from '../../../types/PermissionInformationTypes';
import type {Event} from '../database/entities/event/Event';
import type {PermissionPair, PermissionRecipient} from '../../../types/PermissionPolicyTypes';
import type {PermissionReadContext} from '../../../types/PermissionReadTypes';
import type {SessionLike} from '../../../types/PermissionTypes';
import type {EventChildType} from '../../../types/EventTypes';
import {getEventById, getEventParticipantRows, getEventRegistrationCount, getPermissionAttachmentCardRows,
    getRegistrationFor} from '../database/services/EventService';
import {resolveRootIdentityIds} from '../database/services/EntityLifecycleService';
import {APIError} from '../lib/errors';
import {isUuidIdentity, projectEventParticipants, sameUuid} from '../lib/util';
import {evaluatePermissionsOnManager, withPermissionQueryOnManager} from '../permissions/evaluator';
import {projectPermissionDescription, projectPermissionParticipants} from '../permissions/information';
import {permissionReadAllows, withPermissionResourceRead} from '../permissions/reading';
import {summarizeEventParticipants} from './participants';
import {eventCapacityReached} from './registration';

const informationPairs: readonly PermissionPair[] = Object.freeze([
    {capability: 'participants.read', responsibility: 'use'},
    {capability: 'event.attendance.read', responsibility: 'use'},
    {capability: 'event.contacts.read', responsibility: 'use'},
    {capability: 'event.dietary.read', responsibility: 'use'},
    {capability: 'description.read', responsibility: 'use'},
]);

/** Resolve actual Event information for an independently admitted source consumer on its held snapshot.
 * Activity/Invoice callers must prove their relationship from saved rows. Event-page Read is deliberately
 * absent here: information Use never grants page entry, and page denial does not cancel embedded information. */
export async function loadPermissionEventInformationSource(manager: EntityManager, eventId: string,
    recipient: PermissionRecipient): Promise<PermissionEventInformationSource> {
    if (!manager.queryRunner?.isTransactionActive) throw new APIError('Event information snapshot unavailable', {}, 503);
    let physicalEventId: string | undefined;
    try { [physicalEventId] = await resolveRootIdentityIds(manager, 'event', [eventId]); }
    catch (error) { throw new APIError('Event information source unavailable', {}, 503, {cause: error}); }
    if (!physicalEventId) throw new APIError('Event information source unavailable', {}, 503);
    const result = await evaluatePermissionsOnManager(manager, {resource: {resourceType: 'event', resourceId: physicalEventId},
        recipient, context: 'sourceInspection', pairs: informationPairs});
    if (result.status !== 'complete') throw new APIError('Event information source unavailable', {}, 503);
    const allows = (capability: PermissionPair['capability']) => result.results.some(pair =>
        pair.capability === capability && pair.responsibility === 'use' && pair.effectiveValue === 'allow');
    const event = await getEventById(physicalEventId, manager);
    if (!event) throw new APIError('Event information source unavailable', {}, 503);
    const registrations = await getEventParticipantRows(event.id, manager);
    // Source IDs are checked before name/contact/dietary interpretation. A malformed graph cannot silently
    // become a shortened roster or a misleading zero aggregate.
    for (const registration of registrations) {
        if (!sameUuid(registration.eventId, event.id) || !isUuidIdentity(registration.profileId)
            || !sameUuid(registration.profile?.id, registration.profileId)
            || registration.dietaryChoices.some(choice => choice.registrationId !== registration.id)) {
            throw new APIError('Event participant source unavailable', {}, 503);
        }
    }
    return {event, recipient, registrations, access: {participants: allows('participants.read'),
        attendance: allows('event.attendance.read'), contacts: allows('event.contacts.read'),
        dietary: allows('event.dietary.read'), description: allows('description.read')}};
}

/** Construct an Event's independently protected human projection from complete source facts.
 * Specialized information includes contextual names, while own saved registration/dietary remain retained. */
function projectEventInformation(source: PermissionEventInformationSource): PermissionEventInformation {
    const participants = projectEventParticipants(source.registrations);
    const rows: PermissionParticipantSource<PermissionEventParticipant>[] = participants.map((participant, index) => {
        const registration = source.registrations[index]!;
        const own = sameUuid(registration.profileId, source.recipient.profileId);
        // Keep absence distinct from denial. No ORM relation, dietary tracking identity or hidden field enters the DTO.
        return {profileId: registration.profileId, value: {registrationId: registration.id,
            profileId: registration.profileId, name: participant.name,
            ...(source.access.attendance || own ? {attendance: {
                arrivalDate: registration.arrivalDate ?? null, departureDate: registration.departureDate ?? null}} : {}),
            ...(source.access.contacts ? {email: registration.profile.user?.email || registration.profile.guest?.email || null} : {}),
            ...(source.access.dietary || own ? {dietaryChoices: registration.dietaryChoices.map(choice =>
                ({choice: choice.choice, additionalInfo: choice.additionalInfo ?? null}))} : {})}};
    });
    // Aggregate calculations always receive the complete canonical roster. Permission checks select complete
    // output families afterwards; a visible subset never substitutes for the Event's actual attendance or food.
    const summary = summarizeEventParticipants(source.event, participants);
    return {resource: {resourceType: 'event', resourceId: source.event.id}, title: source.event.title,
        ...(source.access.description ? {description: source.event.description ?? null} : {}),
        participants: projectPermissionParticipants(rows, source.recipient.profileId,
            source.access.participants || source.access.attendance || source.access.contacts || source.access.dietary),
        ...(source.access.attendance ? {dateTotals: summary.dateTotals} : {}),
        ...(source.access.dietary ? {dietary: {totals: summary.totals, allergies: summary.allergies, comments: summary.comments}} : {})};
}

/** Read an ordinary Event projection; independent information permissions never substitute for entry. */
export function readPermissionEventInformation(id: string, session: SessionLike): Promise<PermissionEventInformation> {
    return withPermissionResourceRead({resource: {resourceType: 'event', resourceId: id}, session},
        async (manager, context) => projectEventInformation(await loadPermissionEventInformationSource(
            manager, context.resource.resourceId, context.recipient)));
}

/** Prepare the existing participant-export input boundary without exporting denied specialized fields.
 * The document adapter must consume this optional-field projection when cutover is authorized. */
export function readPermissionEventParticipantExport(id: string, session: SessionLike): Promise<PermissionEventParticipantExport> {
    return withPermissionResourceRead({resource: {resourceType: 'event', resourceId: id}, session}, async (manager, context) => {
        // Existing Event export independently requires its operation and general participant Read.
        if (!permissionReadAllows(context, {capability: 'resource.export', responsibility: 'use'})
            || !permissionReadAllows(context, {capability: 'participants.read', responsibility: 'use'})) {
            throw new APIError('Event participant export not allowed', {}, 403);
        }
        const source = await loadPermissionEventInformationSource(manager, context.resource.resourceId, context.recipient);
        return {...projectEventInformation(source), ...projectEventFacts(source.event)};
    });
}

/** Query one actual Event attachment family under child Read before any collection output or count. */
async function attachmentCards(manager: EntityManager, eventContext: PermissionReadContext,
    resourceType: EventChildType): Promise<PermissionEventAttachmentCard[]> {
    const result = await withPermissionQueryOnManager(manager, {resourceType, recipient: eventContext.recipient,
        context: 'ordinary', requiredPairs: [{capability: 'resource.read', responsibility: 'use'}]},
    query => { query.where({event: {id: eventContext.resource.resourceId}}); },
    async query => {
        // Only SQL-admitted children reach this information check; one child's description grant cannot cover its siblings.
        const cards: PermissionEventAttachmentCard[] = [];
        for (const row of await getPermissionAttachmentCardRows(query)) {
            const resource = {resourceType, resourceId: row.id};
            const description = await evaluatePermissionsOnManager(manager, {resource, recipient: eventContext.recipient,
                context: 'ordinary', pairs: [{capability: 'description.read', responsibility: 'use'}]});
            if (description.status !== 'complete') throw new APIError('Attachment information unavailable', {}, 503);
            cards.push({resource, title: row.title,
                ...(description.results[0]?.effectiveValue === 'allow' ? {description: row.description ?? null} : {})});
        }
        return cards;
    });
    if (result.status !== 'complete') throw new APIError('Event attachment source unavailable', {}, 503);
    return result.value;
}

/** Read ordinary Event cards under Event Read, card-display Use and each child's actual Read.
 * Registration is not a separate card prerequisite. Coordinator inventories remain independently owned. */
export function readPermissionEventAttachmentCards(id: string, session: SessionLike): Promise<readonly PermissionEventAttachmentCard[]> {
    return withPermissionResourceRead({resource: {resourceType: 'event', resourceId: id}, session}, async (manager, context) => {
        if (!permissionReadAllows(context, {capability: 'event.attachments.read', responsibility: 'use'})) {
            throw new APIError('Event attachment cards not allowed', {}, 403);
        }
        // Each finite current source family authorizes its actual EventFK candidate scope before loading cards.
        // There are no hidden-card placeholders, unauthorised totals or pagination over denied resources.
        const cards: PermissionEventAttachmentCard[] = [];
        for (const type of ['activity', 'packing', 'drivers'] as const) cards.push(...await attachmentCards(manager, context, type));
        return cards;
    });
}

/** Read ordinary Event page facts without acquiring specialized information or finance authority.
 * The capacity policy consumes the complete saved count. Only actual own registration facts and an
 * independently authorized whole-roster total are projected; no action flags or tokens are manufactured. */
export function readPermissionEventContent(id: string, session: SessionLike): Promise<PermissionEventContent> {
    return withPermissionResourceRead({resource: {resourceType: 'event', resourceId: id}, session}, async (manager, context) => {
        // Reuse the admitted physical Event and the existing count/latest-own-registration owners on this snapshot.
        const event = await getEventById(context.resource.resourceId, manager);
        if (!event) throw new APIError('Event source unavailable', {}, 503);
        const count = await getEventRegistrationCount(event.id, manager);
        const registration = context.recipient.profileId ? await getRegistrationFor(context.recipient.profileId, event.id, manager) : null;
        if (registration && (!sameUuid(registration.eventId, event.id) || !sameUuid(registration.profileId, context.recipient.profileId)
            || registration.dietaryChoices.some(choice => choice.registrationId !== registration.id))) {
            throw new APIError('Own Event registration source unavailable', {}, 503);
        }
        return {resource: context.resource, title: event.title, ...projectPermissionDescription(context, event.description),
            ...projectEventFacts(event),
            isFull: eventCapacityReached(event.maxParticipants, count),
            ...(permissionReadAllows(context, {capability: 'participants.read', responsibility: 'use'}) ? {registrationCount: count} : {}),
            registration: registration ? {registrationId: registration.id, arrivalDate: registration.arrivalDate,
                departureDate: registration.departureDate, dietaryChoices: registration.dietaryChoices.map(choice =>
                    ({choice: choice.choice, additionalInfo: choice.additionalInfo ?? null}))} : null};
    });
}

/** Whitelist ordinary Event facts from an already admitted actual source, without a new read or information grant. */
function projectEventFacts(event: Event): PermissionEventOrdinaryFacts {
    if (event.bindingDeadline && !Number.isFinite(Date.parse(event.bindingDeadline))) {
        throw new APIError('Event deadline source unavailable', {}, 503);
    }
    return {startDate: event.startDate, endDate: event.endDate, location: event.location ?? null,
        bindingDeadline: event.bindingDeadline ? new Date(event.bindingDeadline).toISOString() : null,
        timezone: event.timezone || 'UTC', maxParticipants: event.maxParticipants ?? null,
        requireDietaryInfo: Boolean(event.requireDietaryInfo), allowDietComment: Boolean(event.allowDietComment),
        allowRegDateUpdatesAfterDeadline: Boolean(event.allowRegDateUpdatesAfterDeadline),
        allowRegCancelationAfterDeadline: Boolean(event.allowRegCancelationAfterDeadline),
        allowRegDietUpdateAfterDeadline: Boolean(event.allowRegDietUpdateAfterDeadline)};
}
