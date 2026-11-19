/** Qualify temporary organizer Finance against the ordinary Event's single Configure permission. */
import type {EntityManager} from 'typeorm';
import type {ApiSessionAdmissionEvidence} from '../../../types/server/ApiServerTypes';
import type {FinanceOrganizerRead} from '../../../types/server/InvoicePoolTypes';
import type {PermissionReadContext, PermissionRecipient} from '../../../types/server/PermissionTypes';
import {ApiProblem} from '../api/errors';
import {getEventById} from '../database/services/EventService';
import {permissionOperationAllowed, readPermissionSourceContext, withPermissionOperationActorRead} from '../permissions/reading/reading';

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
