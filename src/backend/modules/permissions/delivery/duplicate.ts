/**
 * Projects only actual readable finite Event/Packing/Drivers/Activity source content into prepared destination drafts.
 * Ordinary resource Read and independent Duplicate Use precede source queries on the same admitted snapshot.
 * Hidden general descriptions stay omitted. A fresh destination initializer replaces source authority; source
 * parent, images, people, assignments, Groups and links never enter the response or a later creation command.
 */

import type {PermissionResourceReadSession} from '../../../../types/server/PermissionTypes';
import type {PermissionCreationResourceType, PermissionDuplicateFor, PermissionDuplicateResults} from '../../../../types/server/PermissionCreationTypes';
import {isUuidIdentity} from '../../../../common/lib/uuid';
import {APIError} from '../../lib/errors';
import {presentPackingDuplicateItems} from '../../lists/presentation';
import {prepareActivityDuplicateSlots} from '../../activity/reading/presentation';
import {projectEventDuplicateFields} from '../../event/reading/presentation';
import {readPermissionEventConnectionSelection} from '../../event/reading/discovery';
import * as packing from '../../database/services/PackingService';
import * as drivers from '../../database/services/DriverService';
import * as activity from '../../database/services/ActivityService';
import {getEventById} from '../../database/services/EventService';
import {permissionReadAllows, withPermissionResourceRead} from '../reading/reading';
import {projectPermissionDescription} from './information';
import {permissionCreationContext} from '../management/creation';

/** Read the source's finite copied surface on one ordinary permission snapshot, independent from later account-only creation. */
export function readPermissionDuplicate<Type extends PermissionCreationResourceType>(type: Type, id: string,
    session: PermissionResourceReadSession, destinationEventId?: unknown): Promise<PermissionDuplicateFor<Type>> {
    if (type !== 'packing' && type !== 'drivers' && type !== 'activity' && type !== 'event') throw new TypeError('Unsupported Duplicate source');
    return withPermissionResourceRead({resource: {resourceType: type, resourceId: id}, session}, async (manager, context) => {
        if (!permissionReadAllows(context, {capability: 'resource.duplicate', responsibility: 'use'})) {
            throw new APIError('Duplicate not allowed', {}, 403);
        }

        // Event uses its own finite form projection. A denied description is absent and no source policy is selected.
        if (type === 'event') {
            const event = await getEventById(context.resource.resourceId, manager);
            if (!event) throw new APIError('Resource not found', {}, 404);
            const {description} = projectPermissionDescription(context, event.description);
            const result: PermissionDuplicateResults['event'] = {
                values: {...projectEventDuplicateFields(event), ...(description === undefined ? {} : {description: description ?? ''})},
                formContext: permissionCreationContext('event'),
            };
            return result as PermissionDuplicateFor<Type>;
        }

        const root = type === 'packing' ? await packing.getPackingSnapshotRoot(manager, context.resource.resourceId)
            : type === 'drivers' ? await drivers.getDriversSnapshotRoot(manager, context.resource.resourceId)
                : await activity.getActivityPlanById(context.resource.resourceId, manager);
        if (!root) throw new APIError('Resource not found', {}, 404);
        const common = {title: root.title, ...projectPermissionDescription(context, root.description), eventId: null,
            formContext: permissionCreationContext(type),
            ...(destinationEventId === undefined ? {} : {
                selectedEvent: isUuidIdentity(destinationEventId)
                    ? await readPermissionEventConnectionSelection(manager, context.recipient, destinationEventId) : null,
            })};

        // Packing copies its ordered supported items; Drivers starts without
        // offers. Neither path queries assignments or source permission rows.
        if (type === 'packing') {
            const items = await packing.getPackingSnapshotItems(manager, root.id);
            return {...common, items: presentPackingDuplicateItems(items)} as PermissionDuplicateFor<Type>;
        }
        if (type === 'drivers') return common as PermissionDuplicateFor<Type>;

        // The actual Activity duplicate projection retains only dates and slot
        // form values. Fresh IDs cannot carry source assignments or role links.
        const plan = root as NonNullable<Awaited<ReturnType<typeof activity.getActivityPlanById>>>;
        const slots = await activity.getActivitySlotsFlat(plan.id, manager);
        const result: PermissionDuplicateResults['activity'] = {...common, startDate: plan.startDate, endDate: plan.endDate,
            slots: prepareActivityDuplicateSlots(slots)};
        return result as PermissionDuplicateFor<Type>;
    });
}
