/** Apply the temporary Finance gates to the current Event and original request identity. */
import type {EntityManager} from 'typeorm';
import type {ApiSessionAdmissionEvidence} from '../../../types/server/ApiServerTypes';
import type {FinanceOrganizerRead, FinanceParticipantRead} from '../../../types/server/InvoicePoolTypes';
import type {PermissionReadContext, PermissionRecipient} from '../../../types/server/PermissionTypes';
import {ApiProblem} from '../api/errors';
import {getEventById, getRegistrationFor} from '../database/services/event/EventService';
import {requireApiProfileId} from '../api/session';
import {permissionOperationAllowed, permissionReadAllows, readPermissionSourceContext, withPermissionOperationActorRead} from '../permissions/reading/reading';

/** Share the same temporary gate between the organizer panel and the existing command owners. */
export function permissionEventFinanceOrganizerAllowed(context: PermissionReadContext): boolean {

    // TODO(Event rework): Move Finance admission to its own entity and permissions.
    return context.resource.resourceType === 'event' && permissionOperationAllowed(context, 'event.configure');
}

/** Recheck organizer authority on the caller's held Event read or command transaction. */
export async function requirePermissionEventFinanceOrganizer(manager: EntityManager, eventId: string,
    recipient: PermissionRecipient): Promise<PermissionReadContext> {
    const context = await readPermissionSourceContext(manager, {resourceType: 'event', resourceId: eventId}, recipient);
    if (!permissionEventFinanceOrganizerAllowed(context)) throw new ApiProblem('FORBIDDEN');
    return context;
}

/** Hold the original Session, Event authority and its selected Finance data on one snapshot. */
export function withPermissionFinanceOrganizerRead<Result>(eventId: string, admission: ApiSessionAdmissionEvidence,
    action: FinanceOrganizerRead<Result>): Promise<Result> {
    return withPermissionOperationActorRead(admission, async (manager, recipient) => {
        const context = await requirePermissionEventFinanceOrganizer(manager, eventId, recipient);
        const event = await getEventById(context.resource.resourceId, manager);
        if (!event) throw new ApiProblem('NOT_FOUND');
        return action(manager, event);
    });
}

/** Admit early command and upload entry before their existing locked recheck. */
export function readPermissionFinanceOrganizerEvent(eventId: string, admission: ApiSessionAdmissionEvidence) {
    return withPermissionFinanceOrganizerRead(eventId, admission, async (_manager, event) => event);
}

/** Find the current registration for an admitted Event reader. Reuse this gate for projections and writes. */
export async function permissionEventFinanceParticipantRegistration(manager: EntityManager, context: PermissionReadContext) {
    const {resource, recipient} = context;
    if (resource.resourceType !== 'event' || recipient.profileId === null
        || !permissionReadAllows(context, {capability: 'resource.read', responsibility: 'use'})) return null;

    // Use the actual Event ID and the latest registration selected by the existing attendance owner.
    return getRegistrationFor(recipient.profileId, resource.resourceId, manager);
}

/** Require ordinary Event Read and an active registration for the Profile already verified by the caller. */
export async function requirePermissionEventFinanceParticipant(manager: EntityManager, eventId: string, recipient: PermissionRecipient) {
    if (recipient.profileId === null) throw new ApiProblem('AUTH_REQUIRED');
    const context = await readPermissionSourceContext(manager, {resourceType: 'event', resourceId: eventId}, recipient);
    const registration = await permissionEventFinanceParticipantRegistration(manager, context);
    if (!registration) throw new ApiProblem('FORBIDDEN');
    return registration;
}

/** Load the participant's Finance scope on the snapshot that verified the original Session. */
export function withPermissionFinanceParticipantRead<Result>(eventId: string, admission: ApiSessionAdmissionEvidence,
    action: FinanceParticipantRead<Result>): Promise<Result> {
    requireApiProfileId(admission.identity);
    return withPermissionOperationActorRead(admission, async (manager, recipient) => {
        const registration = await requirePermissionEventFinanceParticipant(manager, eventId, recipient);
        const event = await getEventById(registration.eventId, manager);
        if (!event) throw new ApiProblem('NOT_FOUND');
        return action(manager, event, registration);
    });
}
