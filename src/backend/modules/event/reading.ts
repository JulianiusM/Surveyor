/** Prepare ordinary Event content and independently protected information, exports and attachment cards.
 * Embedded consumers prove their saved source relationship; staged readers do not switch active routes before cutover. */

import type {components} from '../../../types/api/v1';
import {projectEntityHeader} from '../lib/util';
import {presentEntityCard} from '../lib/entityCards';
import type {EntityManager} from 'typeorm';
import type {Event} from '../database/entities/event/Event';
import type {
    PermissionEventAttachmentCard, PermissionEventInformation, PermissionEventInformationSource,
    PermissionEventContent, PermissionEventParticipant, PermissionEventParticipantExport,
    PermissionParticipantSource, PermissionPair, PermissionRecipient, PermissionReadContext, SessionLike,
} from '../../../types/PermissionTypes';

import type {EventChildType} from '../../../types/EventTypes';
import {
    getEventById, getEventParticipantRows, getEventRegistrationCount, getPermissionAttachmentCardRows,
    getRegistrationFor,
} from '../database/services/EventService';
import {hasEventPools} from '../database/services/EventInvoiceService';
import {resolveRootIdentityIds} from '../database/services/EntityLifecycleService';
import {APIError} from '../lib/apiError';
import {isUuidIdentity, projectEventParticipants, sameUuid} from '../lib/util';
import {evaluatePermissionsOnManager, withPermissionQueryOnManager} from '../permissions/evaluator';
import {projectPermissionDescription, projectPermissionParticipants} from '../permissions/information';
import {permissionReadAllows, withPermissionResourceRead} from '../permissions/reading';
import {summarizeEventParticipants} from './participants';
import {eventCapacityReached} from './registration';
import {projectEventOrdinaryFacts, projectEventRegistration, presentEventView, presentEventParticipants} from './presentation';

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

/** Prepare the actual roster contract on its admitted Event snapshot without activating the live roster route. */
export function readPermissionEventParticipantsView(id: string, session: SessionLike): Promise<components['schemas']['EventParticipants']> {
    return withPermissionResourceRead({resource: {resourceType: 'event', resourceId: id}, session}, async (manager, context) => {
        const information = projectEventInformation(await loadPermissionEventInformationSource(
            manager, context.resource.resourceId, context.recipient));

        // Own and context-qualified rows keep exactly their source-approved fields; no other roster is loaded for wire preparation.
        const participants = information.participants.rows.map(participant => ({id: participant.registrationId,
            profileId: participant.profileId, name: participant.name,
            ...(Object.hasOwn(participant, 'email') ? {email: participant.email} : {}),
            ...(participant.attendance ? {arrivalDate: participant.attendance.arrivalDate,
                departureDate: participant.attendance.departureDate} : {}),
            ...(participant.dietaryChoices !== undefined ? {dietaryChoices: participant.dietaryChoices} : {})}));

        // Independently authorized summaries retain complete source totals, including zero categories where the canonical owner supplies them.
        return presentEventParticipants({participants, hiddenParticipantCount: information.participants.hiddenCount,
            ...(information.dateTotals !== undefined ? {dateTotals: information.dateTotals} : {}),
            ...(information.dietary ? {totals: information.dietary.totals,
                allergies: information.dietary.allergies, comments: information.dietary.comments} : {}),
            generatedAt: new Date().toISOString()});
    });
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
        return {...projectEventInformation(source), ...projectStagedEventFacts(source.event)};
    });
}

/** Query one actual Event attachment family under child Read before any collection output or count. */
async function attachmentCards(manager: EntityManager, eventContext: PermissionReadContext,
    resourceType: EventChildType): Promise<components['schemas']['EntityCard'][]> {
    const result = await withPermissionQueryOnManager(manager, {resourceType, recipient: eventContext.recipient,
        context: 'ordinary', requiredPairs: [{capability: 'resource.read', responsibility: 'use'}]},
    query => { query.where({event: {id: eventContext.resource.resourceId}}); },
    async query => {

        // Only SQL-admitted children reach this information check; one child's description grant cannot cover its siblings.
        const cards: components['schemas']['EntityCard'][] = [];
        for (const row of await getPermissionAttachmentCardRows(query)) {
            const resource = {resourceType, resourceId: row.id};
            const description = await evaluatePermissionsOnManager(manager, {resource, recipient: eventContext.recipient,
                context: 'ordinary', pairs: [{capability: 'description.read', responsibility: 'use'}]});
            if (description.status !== 'complete') throw new APIError('Attachment information unavailable', {}, 503);
            const header = projectEntityHeader(resourceType, row);
            cards.push(presentEntityCard({id: row.id, type: resourceType, title: row.title,
                url: `/${resourceType}/${encodeURIComponent(row.id)}`, imageUrl: header.headerUrl, imageVersion: header.headerVersion,
                ...(description.results[0]?.effectiveValue === 'allow' ? {description: row.description ?? null} : {})},
            row.archivedAt ? {archived: true} : {}));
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

        // Reuse the admitted actual-card source, then retain only the internal content contract.
        const cards = await readAttachmentCards(manager, context);
        return cards.map(card => ({resource: {resourceType: card.type, resourceId: card.id}, title: card.title,
            ...(Object.hasOwn(card, 'description') ? {description: card.description} : {})}));
    });
}

/** Share Event/card/child admission for internal content and actual Things-to-do wire delivery. */
async function readAttachmentCards(manager: EntityManager, context: PermissionReadContext): Promise<components['schemas']['EntityCard'][]> {
    if (!permissionReadAllows(context, {capability: 'event.attachments.read', responsibility: 'use'})) {
        throw new APIError('Event attachment cards not allowed', {}, 403);
    }

    // Each finite current source family authorizes its actual EventFK scope before loading any cards.
    // No hidden-child count, private parent data or action flag is manufactured for ordinary output.
    const cards: components['schemas']['EntityCard'][] = [];
    for (const type of ['activity', 'packing', 'drivers'] as const) cards.push(...await attachmentCards(manager, context, type));
    return cards;
}

/** Prepare the real Things-to-do DTO through the card builder also used by current Event and Overview readers. */
export function readPermissionEventThingsToDo(id: string, session: SessionLike): Promise<components['schemas']['EventThingsToDo']> {
    return withPermissionResourceRead({resource: {resourceType: 'event', resourceId: id}, session}, async (manager, context) =>
        ({items: await readAttachmentCards(manager, context)}));
}

/** Load canonical capacity and guaranteed own registration on the same admitted Event snapshot. */
async function loadEventPageSource(manager: EntityManager, context: PermissionReadContext) {

    // Reuse the admitted physical Event and the existing count/latest-own-registration owners on this snapshot.
    const event = await getEventById(context.resource.resourceId, manager);
    if (!event) throw new APIError('Event source unavailable', {}, 503);
    const count = await getEventRegistrationCount(event.id, manager);
    const registration = context.recipient.profileId ? await getRegistrationFor(context.recipient.profileId, event.id, manager) : null;

    // Retained own information must belong to this Event and viewer before any dietary or attendance fields leave storage.
    if (registration && (!sameUuid(registration.eventId, event.id) || !sameUuid(registration.profileId, context.recipient.profileId)
        || registration.dietaryChoices.some(choice => choice.registrationId !== registration.id))) {
        throw new APIError('Own Event registration source unavailable', {}, 503);
    }

    // Capacity uses the complete count; only separately admitted descriptions and roster totals enter the page content.
    const content: PermissionEventContent = {resource: context.resource, title: event.title, ...projectPermissionDescription(context, event.description),
        ...projectStagedEventFacts(event),
        isFull: eventCapacityReached(event.maxParticipants, count),
        ...(permissionReadAllows(context, {capability: 'participants.read', responsibility: 'use'}) ? {registrationCount: count} : {}),
        registration: registration ? {registrationId: registration.id, arrivalDate: registration.arrivalDate,
            departureDate: registration.departureDate, dietaryChoices: registration.dietaryChoices.map(choice =>
                ({choice: choice.choice, additionalInfo: choice.additionalInfo ?? null}))} : null};
    return {event, registration, content};
}

/** Read ordinary Event content without inventing action flags or information authority. */
export function readPermissionEventContent(id: string, session: SessionLike): Promise<PermissionEventContent> {
    return withPermissionResourceRead({resource: {resourceType: 'event', resourceId: id}, session}, async (manager, context) => {
        const source = await loadEventPageSource(manager, context);
        return source.content;
    });
}

/** Assemble the actual Event page contract from normalized admission without activating any live reader.
 * Source appearance, information entry and own-registration finance availability share this snapshot; command flags remain absent. */
export function readPermissionEventView(id: string, session: SessionLike): Promise<components['schemas']['EventView']> {
    return withPermissionResourceRead({resource: {resourceType: 'event', resourceId: id}, session}, async (manager, context) => {
        const {event, registration, content} = await loadEventPageSource(manager, context);

        // Information sections use their own actual Uses, without registration or an invented command capability.
        const information = {participants: informationPairs.some(pair => pair.capability !== 'description.read' && permissionReadAllows(context, pair)),
            attachments: permissionReadAllows(context, {capability: 'event.attachments.read', responsibility: 'use'})};
        const hasInvoicePools = Boolean(registration && await hasEventPools(event.id, manager));

        // Ordinary page state uses the held root; private roster totals and descriptions remain independently omitted.
        return presentEventView({...content, id: content.resource.resourceId, registration: projectEventRegistration(registration),
            information, hasInvoicePools},
            {...projectEntityHeader('event', event), archive: {direct: Boolean(event.archivedAt), inherited: false,
                archivedAt: event.archivedAt?.toISOString() ?? null, autoArchivePaused: event.autoArchivePaused, eventUrl: null}});
    });
}

/** Keep normalized source failure classification separate from the live page's existing serialization boundary. */
function projectStagedEventFacts(event: Event) {

    // A malformed saved deadline remains unavailable source evidence for staged permission outputs.
    if (event.bindingDeadline && !Number.isFinite(Date.parse(event.bindingDeadline))) {
        throw new APIError('Event deadline source unavailable', {}, 503);
    }

    // The actual ordinary field selection is shared with the current admitted Event page.
    return projectEventOrdinaryFacts(event);
}
