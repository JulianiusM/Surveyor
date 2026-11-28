/**
 * Owns staged normalized Event reads and the independently protected Event source used by embedded features.
 * Ordinary Event adapters require shared resource Read on a held snapshot before preparing page,
 * roster/export or attachment output. Activity and Invoice source consumers instead prove their actual
 * saved Event relationship and request independent information Uses; Event-page denial is not their
 * information gate. Validate complete source identities, preserve own registration and compute canonical
 * summaries before selecting authorized output families. Shared presenters remain adopted by current
 * legacy controllers, while these normalized adapters do not switch live routes or mutate authority.
 */



import type {
    EntityCardContract,
    EventParticipantsContract,
    EventSettingsContract,
    EventThingsToDoContract,
    EventViewContract,
} from '../../../../types/shared/ApiSchemas';
import {projectEntityHeader} from '../../lib/presentation/entityCards';
import {presentEntityCard} from '../../lib/presentation/entityCards';
import type {EntityManager} from 'typeorm';
import type {Event} from '../../database/entities/event/Event';
import type {PermissionEventAttachmentCard, PermissionEventInformation, PermissionEventInformationSource, PermissionEventContent,
    PermissionEventParticipant, PermissionEventParticipantExport, PermissionParticipantSource, PermissionPair, PermissionRecipient,
    PermissionReadContext, PermissionResourceReadSession, SessionLike} from '../../../../types/server/PermissionTypes';

import type {EventChildType} from '../../../../types/server/EventTypes';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {EntityDetailView, GuestFlowResourceEntry} from '../../../../types/server/GuestFlowTypes';
import {
    getEventById, getEventParticipantRows, getEventRegistrationCount, getPermissionAttachmentCardRows,
    getRegistrationFor,
} from '../../database/services/event/EventService';
import {hasEventPools} from '../../database/services/event/EventInvoiceService';
import {permissionEventFinanceOrganizerAllowed} from '../../invoice/authority';
import {getArchiveSnapshot, resolveRootIdentityIds} from '../../database/services/EntityLifecycleService';
import {getArchiveStates, projectArchiveActions} from '../../archive/lifecycle';
import {archiveKey} from '../../archive/policy';
import {getProfilesByIds} from '../../database/services/UserService';
import {APIError} from '../../lib/errors';
import {ApiProblem} from '../../api/errors';
import {rootHeaderToken} from '../../entity/header';
import {isUuidIdentity, sameUuid} from '../../../../common/lib/uuid';
import {projectEventParticipants} from '../../lib/presentation/eventParticipants';
import {getPreparedPermissionBatchOnManager, getPreparedPermissionsOnManager, withPermissionQueryOnManager} from '../../permissions/evaluation/evaluator';
import {preparedPermissionsAllow} from '../../permissions/evaluation/compilation';
import {projectPermissionDescription, projectPermissionParticipants} from '../../permissions/delivery/information';
import {permissionOperationAllowed, permissionOperationBlockedReason, permissionOperationGranted, permissionReadAllows, preparedAccessSettingsHint,
    readPermissionSourceContext, requirePermissionEventAttachmentCards, withPermissionOperationActorRead,
    withPermissionResourceRead} from '../../permissions/reading/reading';
import {summarizeEventParticipants} from '../participation/participants';
import {eventCapacityReached, permissionEventParticipationAuthority} from '../participation/registration';
import {admittedPermissionEventMetadataFields, projectPermissionEventMetadataFields} from '../management/metadata';
import {permissionConnectionUses} from '../linkage';
import {mayCancelEventRegistration} from '../participation/registrationDeadline';
import {eventInformationAccess, hasCompleteEventPeopleAccess, projectEventOrdinaryFacts, projectEventRegistration,
    presentEventView, presentEventParticipants} from './presentation';

const informationPairs: readonly PermissionPair[] = Object.freeze([
    {capability: 'participants.read', responsibility: 'use'},
    {capability: 'event.attendance.read', responsibility: 'use'},
    {capability: 'event.contacts.read', responsibility: 'use'},
    {capability: 'event.dietary.read', responsibility: 'use'},
    {capability: 'description.read', responsibility: 'use'},
]);

/**
 * Resolve complete Event information evidence for the supplied recipient on an active transaction manager.
 * Require a held transaction, resolve eventId to one physical root and resolve independent roster,
 * attendance, contacts, dietary and description Uses through its fresh complete mask. Load the actual Event
 * and complete registration/contact/dietary graph, validating Event/Profile/choice relationships before
 * returning rows plus separate access flags. Missing, inconsistent or incomplete source evidence yields
 * 503. Embedded callers must already prove their saved relationship; this helper neither requires nor
 * grants ordinary Event page Read and does not itself publish protected information.
 */
export async function loadPermissionEventInformationSource(manager: EntityManager, eventId: string,
    recipient: PermissionRecipient): Promise<PermissionEventInformationSource> {

    // Embedded information depends on one held transaction and a uniquely resolved physical Event source.
    if (!manager.queryRunner?.isTransactionActive) throw new APIError('Event information snapshot unavailable', {}, 503);
    let physicalEventId: string | undefined;
    try { [physicalEventId] = await resolveRootIdentityIds(manager, 'event', [eventId]); }
    catch (error) { throw new APIError('Event information source unavailable', {}, 503, {cause: error}); }
    if (!physicalEventId) throw new APIError('Event information source unavailable', {}, 503);

    // This manager-bound mask is fresh source evidence, never the ordinary process cache or an Event-page
    // Read prerequisite. Information flags need no detailed winning-source objects or policy explanation.
    const result = await getPreparedPermissionsOnManager(manager, {resource: {resourceType: 'event', resourceId: physicalEventId}, recipient});
    if (result.status !== 'complete') throw new APIError('Event information source unavailable', {}, 503);

    /**
     * Read one capability's effective Use result from the already complete information evaluation.
     * Match both capability and responsibility, returning false when no actual Allow exists.
     * The predicate adds no fallback grant, source read or mutation and does not interpret another result pair.
     */
    const allows = (capability: PermissionPair['capability']) => preparedPermissionsAllow(result.policy, [{capability, responsibility: 'use'}]);

    return readEventInformationSource(manager, physicalEventId, recipient, eventInformationAccess(allows));
}

/** Read and verify exactly the information scope selected by the admitted feature. */
async function readEventInformationSource(manager: EntityManager, eventId: string, recipient: PermissionRecipient,
    access: PermissionEventInformationSource['access']): Promise<PermissionEventInformationSource> {

    // Load complete evidence before selecting any public identities, contacts or dietary aggregate family.
    const event = await getEventById(eventId, manager);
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
    return {event, recipient, registrations, access};
}

/**
 * Project the supplied complete Event source into independently admitted human information families.
 * Reuse canonical participant naming, retain actual registration/Profile IDs and preserve own attendance
 * and dietary even without a broad information Use. Contacts require their own source flag; any admitted
 * specialized family supplies its necessary contextual names. Compute summaries over the entire roster,
 * then select full authorized aggregate families and actual visible identities/hidden count separately.
 * Return source title/identity and optional description without ORM/private tracking or a saved-state write.
 */
export function projectEventInformation(source: PermissionEventInformationSource): PermissionEventInformation {
    const participants = projectEventParticipants(source.registrations);
    const rows: PermissionParticipantSource<PermissionEventParticipant>[] = participants.map(

        /**
         * Join the supplied canonical participant projection with its same-index validated registration.
         * Determine actual own-row identity, then select attendance, contacts and dietary fields from their separate
         * source flags/own exception. Return only minimal human fields; the enclosing projector owns complete-summary
         * calculation and final visibility, so this callback neither filters input nor creates an alternate roster.
         */
        (participant, index) => {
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
        participants: projectPermissionParticipants(rows, source.recipient.profileId, hasCompleteEventPeopleAccess(source.access)),
        ...(source.access.attendance ? {dateTotals: summary.dateTotals} : {}),
        ...(source.access.dietary ? {dietary: {totals: summary.totals, allergies: summary.allergies, comments: summary.comments}} : {})};
}

/**
 * Read one Event's projected human information for the supplied ID/session after ordinary Event Read.
 * The shared resource owner supplies the admitted physical root and recipient on one snapshot; this
 * adapter loads complete source facts and applies independent information projection on that manager.
 * Embedded feature consumers use the lower source owner after proving their own relationship instead.
 * This staged ordinary adapter neither grants entry from an information Use nor activates a live route.
 */
export function readPermissionEventInformation(id: string, session: SessionLike): Promise<PermissionEventInformation> {
    return withPermissionResourceRead({resource: {resourceType: 'event', resourceId: id}, session},
        async (manager, context) => projectEventInformation(await loadPermissionEventInformationSource(
            manager, context.resource.resourceId, context.recipient)));
}

/**
 * Prepare the generated participant roster for the supplied Event/session on its ordinary admitted snapshot.
 * Project complete Event source information, flatten only the actual own/context-qualified rows and
 * delegate wire assembly to the shared presenter. Retain separately authorized complete attendance/food
 * summaries, hidden-person count and a current generation time without loading another roster. This
 * staged adapter does not activate the live roster route or infer authority from displayed people.
 */
export function readPermissionEventParticipantsView(id: string, session: PermissionResourceReadSession): Promise<EventParticipantsContract> {
    return withPermissionResourceRead({resource: {resourceType: 'event', resourceId: id}, session},

        /**
         * Load independently protected information for this admitted physical Event and recipient on manager.
         * Flatten only that projection's qualified rows, then supply its complete authorized summaries to the
         * existing roster presenter. This callback loads no second snapshot and changes no source or permission.
         */
        async (manager, context) => {

            // Independently qualify a complete information family or current accepted registration before reading the roster.
            const access = eventInformationAccess(capability => permissionReadAllows(context, {capability, responsibility: 'use'}));
            if (!hasCompleteEventPeopleAccess(access)) {
                const profileId = context.recipient.profileId;
                if (!profileId || !await getRegistrationFor(profileId, context.resource.resourceId, manager)) {
                    throw new APIError('Event participant information not allowed', {}, 403);
                }
            }
            const information = projectEventInformation(await readEventInformationSource(
                manager, context.resource.resourceId, context.recipient, access));

            // Only context-qualified and own rows receive their approved source fields.
            const participants = information.participants.rows.map(

                /**
                 * Flatten one already admitted participant's registration identity and authorized optional information families.
                 * Preserve own/context-qualified attendance, explicit contact presence and dietary omission semantics.
                 * The caller supplies complete summary evidence separately; this mapping grants no access and recounts nothing.
                 */
                participant => ({id: participant.registrationId,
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

/**
 * Prepare the optional-field participant export source for the supplied Event/session after ordinary Read.
 * Require the export operation on the held ordinary Event context before loading and projecting
 * information. Add only staged ordinary Event facts, retaining each specialized field's
 * own source flag and own-registration exception. The future document adapter must consume this shape;
 * this function exports no file, activates no route and discloses no denied specialized family.
 */
export function readPermissionEventParticipantExport(id: string, session: PermissionResourceReadSession): Promise<PermissionEventParticipantExport> {
    return withPermissionResourceRead({resource: {resourceType: 'event', resourceId: id}, session},

        /**
         * Enforce export Use on this admitted Event context before loading source facts.
         * Return the independently projected information plus ordinary validated Event fields on manager's snapshot.
         * No document is rendered and no denied specialized family is substituted from full source rows.
         */
        async (manager, context) => {

            // Each output retains its own information grant, including contextual names admitted by attendance.
            if (!allowsParticipantExport(context)) {
                throw new APIError('Event participant export not allowed', {}, 403);
            }
            const source = await loadPermissionEventInformationSource(manager, context.resource.resourceId, context.recipient);
            const {participants, ...information} = projectEventInformation(source);
            return {...information, participants: {rows: participants.rows},
                participantCoverageComplete: hasCompleteEventPeopleAccess(source.access), ...projectStagedEventFacts(source.event)};
        });
}

/** Use the same admitted ordinary export permission for the document and its Event navigation. */
function allowsParticipantExport(context: PermissionReadContext): boolean {
    return permissionReadAllows(context, {capability: 'resource.export', responsibility: 'use'});
}

/**
 * Read one actual child family attached to the admitted Event on the same manager and recipient.
 * Capture the actual Event-FK candidate scope; the shared query owner then conjoins independent ordinary
 * child Read before executing row output. Evaluate description Use separately for each admitted child.
 * Project shared card appearance and optional description without private parent or hidden-child counts.
 * The Event page selects hosted action controls on the same snapshot. Reject incomplete evidence as 503;
 * this bounded adapter invents no Survey attachment family
 * or permission inherited merely from the containing Event's card visibility.
 */
async function attachmentCards(manager: EntityManager, eventContext: PermissionReadContext,
    resourceType: EventChildType, view?: EntityDetailView): Promise<EntityCardContract[]> {
    const result = await withPermissionQueryOnManager(manager, {resourceType, recipient: eventContext.recipient,
        context: 'ordinary', requiredPairs: [{capability: 'resource.read', responsibility: 'use'}]},


        /**
         * Capture this actual admitted Event FK as the candidate scope for the shared query owner.
         * That owner conjoins ordinary child Read before executing the collection; no row is loaded here.
         * This predicate neither treats a URL context as a relationship nor grants a child's description.
         */
        query => { query.where({event: {id: eventContext.resource.resourceId}}); },


        /**
         * Read the enclosing authorized child relation and resolve its complete masks together on the held manager.
         * Check each child's independent description Use before including it, reuse source header/card owners
         * and qualify state and commands through the shared lifecycle owner when rendering the Event page.
         * Incomplete information fails the collection instead of becoming partial output.
         */
        async query => {

            // Only SQL-admitted children reach this one source load. Validate the complete collection before
            // building any output; one missing/corrupt source cannot silently remove a sibling's description.
            const rows = await getPermissionAttachmentCardRows(query);
            const descriptions = await getPreparedPermissionBatchOnManager(manager, eventContext.recipient,
                rows.map(row => ({resourceType, resourceId: row.id})));
            if (descriptions.status !== 'complete') throw new APIError('Attachment information unavailable', {}, 503);

            // The internal attachment projection needs no lifecycle facts. Hosted cards use the same state rules as other resources.
            const references = rows.map(row => ({type: resourceType, id: row.id}));
            const archives = view ? await getArchiveStates(references, await getArchiveSnapshot(references, manager)) : undefined;
            const cards: EntityCardContract[] = [];
            for (const [index, row] of rows.entries()) {

                // Batch result ordering reconnects each child's own mask; no common Event or sibling grant
                // can substitute for this actual resource's independently allowed description Use.
                const description = descriptions.policies[index]!;
                const header = projectEntityHeader(resourceType, row);
                const card = {id: row.id, type: resourceType, title: row.title,
                    url: `/${resourceType}/${encodeURIComponent(row.id)}`, imageUrl: header.headerUrl, imageVersion: header.headerVersion,
                    ...(preparedPermissionsAllow(description, [{capability: 'description.read', responsibility: 'use'}])
                        ? {description: row.description ?? null} : {})};
                if (!archives) {
                    cards.push(presentEntityCard(card, row.archivedAt ? {archived: true} : {}));
                    continue;
                }

                const archive = archives.get(archiveKey(card));
                if (!archive || !sameUuid(archive.eventId, eventContext.resource.resourceId)) {
                    throw new APIError('Attachment lifecycle source unavailable', {}, 503);
                }
                const actions = projectArchiveActions(archive, preparedPermissionsAllow(description,
                    [{capability: 'resource.archive.manage', responsibility: 'use'}]));

                // The organizer's linked list exposes separately qualified child Duplicate and Delete.
                const duplicate = view === 'admin' && eventContext.recipient.accountKind === 'fullAccount'
                    && permissionOperationGranted(description, 'resource.duplicate');
                const remove = view === 'admin' && permissionOperationAllowed(description, 'resource.delete');
                const capabilities = {archive: actions.canArchive, restore: actions.canRestore, duplicate, remove};
                cards.push(presentEntityCard(card, {archived: archive.archived,
                    ...(archive.inheritedFromEventId ? {inheritedArchived: true} : {})},
                    Object.values(capabilities).some(Boolean) ? {capabilities} : undefined));
            }
            return cards;
        });
    if (result.status !== 'complete') throw new APIError('Event attachment source unavailable', {}, 503);
    return result.value;
}

/**
 * Read internal minimal attachment content for the supplied Event/session under the ordinary shared snapshot.
 * Reuse the one Event/card/child admission owner, then select each resulting card's resource identity,
 * title and independently present description. Return no appearance/action or hidden-child count and
 * require no separate registration gate. This staged read writes no relationship and activates no route.
 */
export function readPermissionEventAttachmentCards(id: string, session: SessionLike): Promise<readonly PermissionEventAttachmentCard[]> {
    return withPermissionResourceRead({resource: {resourceType: 'event', resourceId: id}, session},

        /**
         * Read this admitted Event's existing attachment-card collection through its shared child-admission owner.
         * Narrow the resulting actual cards to internal identity/title/optional-description content only.
         * The outer snapshot owns authority and this callback writes no link, reveals no hidden count and adds no action.
         */
        async (manager, context) => {

            // Reuse the admitted actual-card source, then retain only the internal content contract.
            const cards = await readAttachmentCards(manager, context);
            return cards.map(card => ({resource: {resourceType: card.type, resourceId: card.id}, title: card.title,
                ...(Object.hasOwn(card, 'description') ? {description: card.description} : {})}));
        });
}

/**
 * Collect the current finite Activity, Packing and Drivers attachment families for an admitted Event context.
 * Require the independent Event attachment-card Use, then query each actual child family through its
 * own ordinary Read and information owner on manager. Preserve their source order and fail rather than
 * return partial evidence. Registration is not an added prerequisite and the containing Event grants
 * neither child content nor management merely by exposing an attachment entry.
 */
async function readAttachmentCards(manager: EntityManager, context: PermissionReadContext, view?: EntityDetailView): Promise<EntityCardContract[]> {
    requirePermissionEventChildHost(context, view === 'admin');

    // Each finite current source family authorizes its actual EventFK scope before loading any cards.
    // The Event page opts into authorized lifecycle controls without publishing hidden rows or stored ownership facts.
    const cards: EntityCardContract[] = [];
    for (const type of ['activity', 'packing', 'drivers'] as const) cards.push(...await attachmentCards(manager, context, type, view));
    return cards;
}

/**
 * Prepare the generated Things-to-do items for the supplied Event/session on one ordinary admitted snapshot.
 * Reuse the same Event/card/child source as internal attachment content and the shared actual card
 * presenter used by current Event/Overview projection. Return the admitted cards and their own existing
 * lifecycle controls in this Event view, without relationship writes or activation of current routes.
 */
export function readPermissionEventThingsToDo(id: string, session: PermissionResourceReadSession,
    organizer = false): Promise<EventThingsToDoContract> {
    return withPermissionResourceRead({resource: {resourceType: 'event', resourceId: id}, session}, async (manager, context) => {
        const items = await readAttachmentCards(manager, context, organizer ? 'admin' : 'detail');

        // Event-side unlink uses only this controlled actor's Event rights. It reveals no hidden child.
        const mayUnlink = !!context.recipient.profileId && permissionConnectionUses.every(pair => permissionReadAllows(context, pair));
        return {items, ...(mayUnlink ? {mayUnlink} : {})};
    });
}

/** Qualify the exact Event host view before reading cards or acting on an attached child. */
export function requirePermissionEventChildHost(context: PermissionReadContext, organizer: boolean): void {
    if (organizer) requireEventOrganizer(context);
    requirePermissionEventAttachmentCards(context);
}

/**
 * Load canonical ordinary Event page facts and the recipient's own saved registration on manager's admitted snapshot.
 * An absent admitted Event is unavailable source evidence. Read the complete registration count and
 * optional latest own row, validating its actual Event/Profile/dietary relationships before projection.
 * Capacity always uses the complete count, while registrationCount and description require independent
 * Uses. Retain own attendance/dietary in content and return the actual Event/registration for subsequent
 * shared projection; no visible roster count or registration presence becomes broader action authority.
 */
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

/**
 * Read staged ordinary Event content for the supplied root/session through shared current Read admission.
 * Use the held manager/recipient to load canonical page evidence and return its protected content only.
 * This preserves complete capacity and retained own registration while omitting separately denied
 * information, without appearance/action invention, persistence or activation of a live controller.
 */
export function readPermissionEventContent(id: string, session: SessionLike): Promise<PermissionEventContent> {
    return withPermissionResourceRead({resource: {resourceType: 'event', resourceId: id}, session}, async (manager, context) => {

        // Return the protected content from the admitted physical source without adding appearance or command context.
        const source = await loadEventPageSource(manager, context);
        return source.content;
    });
}

/**
 * Prepare the generated Event page for the supplied root/session after normalized ordinary Read.
 * Load page source, select participant/attachment information-entry flags from their own Uses and check
 * finance-pool availability only for an actual own registration on that snapshot. Reuse presentEventView
 * with same-root header/archive appearance and projected own registration; no command capabilities or
 * private roster totals are fabricated. This staged adapter leaves live reader activation and feature
 * finance/action authority to their existing owners.
 */
export function readPermissionEventView(id: string, session: PermissionResourceReadSession): Promise<EventViewContract> {
    return readPermissionEventPage(id, session, false);
}

/** Prepare the existing organizer entry using ordinary Read plus the current coordination operation. */
export async function readPermissionEventOrganizerEntry(id: string, session: PermissionResourceReadSession): Promise<GuestFlowResourceEntry> {
    try {
        return await withPermissionResourceRead<GuestFlowResourceEntry>({resource: {resourceType: 'event', resourceId: id}, session},
            async (_manager, context) => {
                requireEventOrganizer(context);
                return {entry: {kind: 'render'}, guest: null};
            });
    } catch (error) {
        if (!(error instanceof APIError) || error.status !== 403 && error.status !== 404) throw error;
        return {entry: {kind: 'denied', status: error.status,
            messageKey: error.status === 404 ? 'event.notFound' : 'api:errors.FORBIDDEN'}, guest: null};
    }
}

/** Read the existing organizer page after the same independent entry and action checks. */
export function readPermissionEventOrganizerView(id: string, session: PermissionResourceReadSession): Promise<EventViewContract> {
    return readPermissionEventPage(id, session, true);
}

/** Refuse organizer presentation unless the current ordinary context also qualifies coordination. */
function requireEventOrganizer(context: PermissionReadContext): void {
    if (!permissionEventParticipationAuthority(context).organizer) throw new APIError('Event coordination not allowed', {}, 403);
}

/** Select Settings commands from the Event's actual ordinary authority and lifecycle state. */
function eventSettingsCapabilities(event: Event, context: PermissionReadContext): EventSettingsContract['capabilities'] {
    const manageArchive = permissionOperationAllowed(context, 'resource.archive.manage');
    const duplicate = permissionOperationAllowed(context, 'resource.duplicate');
    const duplicateRequiresAccount = permissionOperationGranted(context, 'resource.duplicate')
        && permissionOperationBlockedReason(context, 'resource.duplicate') === 'fullAccount';
    return {editHeader: permissionOperationAllowed(context, 'resource.header.edit'),
        managePermissions: preparedAccessSettingsHint(context).preparedAccess === true,
        duplicate, ...(duplicateRequiresAccount ? {duplicateRequiresAccount: true as const} : {}),
        remove: permissionOperationAllowed(context, 'resource.delete'),
        manageArchive, archive: manageArchive && !event.archivedAt, restore: manageArchive && !!event.archivedAt,
        manageAutomation: manageArchive, export: allowsParticipantExport(context)};
}

/** Keep independent Access available through its own drawer even when no general Settings action qualifies. */
function allowsEventSettings(context: PermissionReadContext, capabilities: EventSettingsContract['capabilities']): boolean {
    return !!admittedPermissionEventMetadataFields(context) || capabilities.editHeader || capabilities.manageArchive
        || capabilities.duplicate || capabilities.duplicateRequiresAccount === true
        || capabilities.remove || Boolean(capabilities.export);
}

/** Read normalized Settings for the native drawer on the original Session and same Event snapshot. */
export function readPermissionEventSettings(eventId: string, admission: ApiSessionAdmissionEvidence): Promise<EventSettingsContract> {
    return withPermissionOperationActorRead(admission, async (manager, recipient, session) => {
        const context = await readPermissionSourceContext(manager, {resourceType: 'event', resourceId: eventId}, recipient);
        const event = await getEventById(context.resource.resourceId, manager);
        if (!event) throw new ApiProblem('NOT_FOUND');
        const capabilities = eventSettingsCapabilities(event, context);
        if (!allowsEventSettings(context, capabilities)) throw new ApiProblem('FORBIDDEN');

        // The header writer compares exactly its own field. Access reads its own independent projection.
        const editableFields = Object.keys(projectPermissionEventMetadataFields(event, context) ?? {}) as EventSettingsContract['editableFields'];
        return {id: event.id, title: event.title, ...projectEntityHeader('event', event),
            settingsToken: rootHeaderToken('event', event.id, event.headerImg, session), editableFields, capabilities,
            archive: {direct: Boolean(event.archivedAt), inherited: false, archivedAt: event.archivedAt?.toISOString() ?? null,
                autoArchivePaused: event.autoArchivePaused, eventUrl: null}, access: null};
    });
}

/** Compose the shared admitted Event page and expose only its independently available controls. */
function readPermissionEventPage(id: string, session: PermissionResourceReadSession, organizer: boolean): Promise<EventViewContract> {
    return withPermissionResourceRead({resource: {resourceType: 'event', resourceId: id}, session},

        /**
         * Prepare this admitted Event's current ordinary source, own registration and information-entry flags.
         * Use manager for the own-registration finance availability lookup and the shared presenter for wire output.
         * Participation controls reuse their guarded owner and do not imply Settings, Access or Finance authority.
         */
        async (manager, context) => {

            // Organizer admission precedes any page source work. The same snapshot supplies own facts and controls.
            if (organizer) requireEventOrganizer(context);
            const {event, registration, content} = await loadEventPageSource(manager, context);
            const authority = permissionEventParticipationAuthority(context);

            // At capacity, only an existing registration can reach the reviewed Save.
            const mayAllocate = !!registration || !content.isFull;
            const saveOwnRegistration = authority.saveOwnRegistration && mayAllocate;
            const cancelOwnRegistration = !!registration && mayCancelEventRegistration(event);
            const registrationOpen = !event.bindingDeadline || Date.parse(event.bindingDeadline) >= Date.now();
            const blocked = mayAllocate && registrationOpen && permissionOperationGranted(context, 'self.contribute')
                ? permissionOperationBlockedReason(context, 'self.contribute') : undefined;
            const blockedActions = blocked ? {saveOwnRegistration: blocked} : undefined;

            // Only a blocked ordinary own registration gets this referral. No account or contact source is needed.
            const cancellationClosed = !organizer && !!registration && !cancelOwnRegistration;
            const [owner] = cancellationClosed ? await getProfilesByIds([event.ownerId], manager) : [];
            const ownCancellationClosed = cancellationClosed ? {ownerName: owner?.name.trim() || null} : undefined;

            // Information sections use their own actual Uses, without registration or an invented command capability.
            const information = {participants: informationPairs.some(pair => pair.capability !== 'description.read' && permissionReadAllows(context, pair)),
                attachments: permissionReadAllows(context, {capability: 'event.attachments.read', responsibility: 'use'}),
                exportParticipants: allowsParticipantExport(context),
                organizerFinance: permissionEventFinanceOrganizerAllowed(context)};

            // Event Read and Profile control have already been checked. Only the current attendee sees the pool hint.
            const hasInvoicePools = Boolean(registration && await hasEventPools(event.id, manager));

            // Ordinary page state uses the held root; private roster totals and descriptions remain independently omitted.
            const view = presentEventView({...content, id: content.resource.resourceId, registration: projectEventRegistration(registration),
                information, hasInvoicePools, ownCancellationClosed},
                {...projectEntityHeader('event', event), archive: {direct: Boolean(event.archivedAt), inherited: false,
                    archivedAt: event.archivedAt?.toISOString() ?? null, autoArchivePaused: event.autoArchivePaused, eventUrl: null}},
                {participationActions: {...authority, saveOwnRegistration, cancelOwnRegistration, ...(blockedActions ? {blockedActions} : {})}});
            return {...view, ...preparedAccessSettingsHint(context),
                ...(allowsEventSettings(context, eventSettingsCapabilities(event, context)) ? {preparedSettings: true as const} : {}),
                ...(admittedPermissionEventMetadataFields(context) ? {preparedMetadata: true as const} : {})};
        });
}

/**
 * Select ordinary facts from the supplied Event while preserving staged source-failure classification.
 * A present unparseable saved deadline raises the existing 503 before shared Date/ISO projection;
 * other ordinary normalization reuses projectEventOrdinaryFacts exactly. Live controllers keep their
 * existing serialization boundary, and this helper validates no additional field, queries no source
 * and changes neither deadline storage nor page/information admission.
 */
function projectStagedEventFacts(event: Event) {

    // A malformed saved deadline remains unavailable source evidence for staged permission outputs.
    if (event.bindingDeadline && !Number.isFinite(Date.parse(event.bindingDeadline))) {
        throw new APIError('Event deadline source unavailable', {}, 503);
    }

    // The actual ordinary field selection is shared with the current admitted Event page.
    return projectEventOrdinaryFacts(event);
}
