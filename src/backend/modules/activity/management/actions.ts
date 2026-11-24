/**
 * Projects the finite normalized Activity slot editor from complete current permission pairs and saved attribution.
 * Ordinary field Uses and actual own-item authoring remain independent alternatives. The consuming baseline
 * and atomic patch share these exact six values, while collection order, plan roles and assignment coordination
 * retain their separate owners. This projection resolves no permission source and activates no route.
 */

import type {ActivitySlotPatchContract} from '../../../../types/shared/ApiSchemas';
import type {ActivityContentPresentation, ActivitySlotActionContext, ActivitySlotViewActions, ActivityViewContent} from '../../../../types/server/ActivityTypes';
import type {PermissionReadContext, SessionLike} from '../../../../types/server/PermissionTypes';
import type {ActivitySlot} from '../../database/entities/activity/ActivitySlot';
import type {ActivityPlan} from '../../database/entities/activity/ActivityPlan';
import type {EntityManager} from 'typeorm';

import {groupByUuid, isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {comparisonToken} from '../../api/transport';
import {APIError} from '../../lib/errors';
import {permissionOperationAllowed, permissionOperationBlockedReason, permissionOperationGranted} from '../../permissions/reading/reading';
import {activityPermissions, activitySelfAssignmentDeadlineClosed} from '../participation/slots';

/**
 * Use the same current own-action and native timing conditions for the prepared schedule, warning and write.
 * The normalized permission is required even when the native deadline owner allows a late action.
 */
export async function maySetPermissionActivitySelfAssignment(manager: EntityManager, plan: ActivityPlan, context: PermissionReadContext,
    session: SessionLike): Promise<boolean> {
    if (!context.recipient.profileId || !permissionOperationAllowed(context, 'activity.assignments.own.manage')) return false;
    return !activitySelfAssignmentDeadlineClosed(plan) || (await activityPermissions(plan, session, manager)).has('MANAGE_ASSIGNMENTS');
}

/**
 * Verify actual slot/root scope and compare its saved attribution with the admitted Profile.
 * Reject malformed source identity instead of treating it as ownerless. The returned relationship fact
 * grants no permission; finite field and whole-removal callers still require the catalogue's ordinary
 * or own-item Use, while collection order and coordination retain their separate actions.
 */
export function permissionActivitySlotOwned(context: PermissionReadContext, slot: ActivitySlot): boolean {
    if (context.resource.resourceType !== 'activity' || !isUuidIdentity(slot.id)
        || !sameUuid(slot.entityId, context.resource.resourceId)
        || slot.profileId != null && !isUuidIdentity(slot.profileId)) throw new APIError('Activity action source unavailable', {}, 503);
    return Boolean(context.recipient.profileId && sameUuid(slot.profileId, context.recipient.profileId));
}

/** Use the same common or saved-own-slot coordination decision for each slot's projection and writer. */
export function mayCoordinateActivitySlot(context: PermissionReadContext, slot: ActivitySlot): boolean {
    return permissionOperationAllowed(context, 'assignments.others.manage')
        || permissionOperationAllowed(context, 'activity.assignments.ownSlots.manage', permissionActivitySlotOwned(context, slot));
}

/** Advertise an unmet actor prerequisite for the current non-deadline Activity controls. */
export function permissionActivityBlockedActions(context: PermissionReadContext, plan: ActivityPlan) {
    const selfAssign = !activitySelfAssignmentDeadlineClosed(plan) && permissionOperationGranted(context, 'activity.assignments.own.manage')
        ? permissionOperationBlockedReason(context, 'activity.assignments.own.manage') : undefined;
    const addSlot = permissionOperationGranted(context, 'items.add') ? permissionOperationBlockedReason(context, 'items.add') : undefined;
    return selfAssign || addSlot ? {...(selfAssign ? {selfAssign} : {}), ...(addSlot ? {addSlot} : {})} : undefined;
}

/** Prepare blocked controls shared by the actual nonowned slots, once for this root's current grants. */
function permissionActivityNonownedSlotBlockers(context: PermissionReadContext): ActivitySlotViewActions['blockedActions'] {
    if (!permissionOperationGranted(context, 'items.own.manage')) return undefined;
    const reason = permissionOperationBlockedReason(context, 'items.own.manage');
    if (!reason) return undefined;
    const blocked = {...(!permissionOperationGranted(context, 'items.remove') ? {remove: reason} : {}),
        ...(!permissionOperationGranted(context, 'items.title.edit') ? {editTitle: reason} : {}),
        ...(!permissionOperationGranted(context, 'items.description.edit') ? {editDescription: reason} : {}),
        ...(!permissionOperationGranted(context, 'activity.slots.capacity') ? {editCapacity: reason} : {}),
        ...(!permissionOperationGranted(context, 'activity.slots.times.edit') ? {editMeta: reason} : {})};
    return Object.keys(blocked).length ? blocked : undefined;
}

/**
 * Select only currently editable saved slot values for the existing editor's field comparisons.
 * Actual saved attribution and each catalogue field Use supply independent alternatives; no selected
 * value creates collection, plan-role or other-person coordination authority. The consuming baseline
 * and atomic patch retain the same nullable scalar values and existing offered-role identities.
 */
export function permissionActivitySlotEditValues(context: PermissionReadContext, slot: ActivitySlot,
    roleIds: readonly number[]): ActivitySlotPatchContract {
    const ownItem = permissionOperationAllowed(context, 'items.own.manage', permissionActivitySlotOwned(context, slot));

    // Each independent ordinary route keeps its catalogue Reads, including ordinary resource entry.
    const title = permissionOperationAllowed(context, 'items.title.edit') || ownItem;
    const description = permissionOperationAllowed(context, 'items.description.edit') || ownItem;
    const times = permissionOperationAllowed(context, 'activity.slots.times.edit') || ownItem;
    const capacity = permissionOperationAllowed(context, 'activity.slots.capacity') || ownItem;
    const roles = permissionOperationAllowed(context, 'activity.slots.roles.configure') || ownItem;
    return {...(title ? {title: slot.title} : {}), ...(description ? {description: slot.description ?? null} : {}),
        ...(times ? {startTime: slot.startTime ?? null, endTime: slot.endTime ?? null} : {}),
        ...(capacity ? {maxAssignees: slot.maxAssignees ?? null} : {}), ...(roles ? {roles: [...roleIds].sort((left, right) => left - right).map(String)} : {})};
}

/**
 * Prepare the implemented finite slot surface from one admitted content/source/view snapshot.
 * Reconnect every displayed slot to its actual saved row before deriving ownership and editable values.
 * Offered-role IDs come from this same prepared view's scoped role structure; no permission is inferred
 * from ordinary content. Assignment handles require current coordination and already visible identities.
 * Whole-slot role replacement also requires every saved assignment to be visible to this reader.
 */
export function preparePermissionActivitySlotActions(context: PermissionReadContext, prepared: ActivityContentPresentation,
    view: ActivityViewContent, comparison?: SessionLike): ActivitySlotActionContext {
    const {plan, slots} = prepared.source;
    if (context.resource.resourceType !== 'activity' || !sameUuid(context.resource.resourceId, plan.id)
        || !sameUuid(prepared.content.resource.resourceId, plan.id) || !sameUuid(view.id, plan.id)
        || slots.some(slot => !isUuidIdentity(slot.id) || !sameUuid(slot.entityId, plan.id))) {
        throw new APIError('Activity action source unavailable', {}, 503);
    }
    const saved = new Map(slots.map(slot => [uuidKey(slot.id), slot]));
    if (saved.size !== slots.length || new Set(view.slots.map(slot => uuidKey(slot.id))).size !== view.slots.length) {
        throw new APIError('Activity action source unavailable', {}, 503);
    }
    const session = comparison ?? (context.recipient.profileId ? {profile: {id: context.recipient.profileId}} : {});
    const actions = new Map<string, ActivitySlotViewActions>();
    const nonownedBlockers = permissionActivityNonownedSlotBlockers(context);
    const savedAssignments = groupByUuid(prepared.source.assignments, assignment => assignment.itemId);
    const visibleSlots = new Map(prepared.content.slots.map(slot => [uuidKey(slot.id), slot.participants]));
    for (const slot of view.slots) {
        const source = saved.get(uuidKey(slot.id));
        const visible = visibleSlots.get(uuidKey(slot.id));
        const roles = slot.roles.map(role => Number(role.id));
        if (!source || !visible || roles.some(id => !Number.isSafeInteger(id) || id <= 0)) {
            throw new APIError('Activity action source unavailable', {}, 503);
        }
        const values = permissionActivitySlotEditValues(context, source, roles);
        const editTitle = Object.hasOwn(values, 'title');
        const editCapacity = Object.hasOwn(values, 'maxAssignees');

        // Only current finite Uses supply controls. Filter assignment handles using the already admitted actual roster.
        const owned = permissionActivitySlotOwned(context, source);
        const remove = permissionOperationAllowed(context, 'items.remove') || permissionOperationAllowed(context, 'items.own.manage', owned);
        const blockedActions = owned ? undefined : nonownedBlockers;
        const coordinate = mayCoordinateActivitySlot(context, source);
        const slotAssignments = savedAssignments.get(uuidKey(slot.id)) ?? [];
        const visibleProfiles = new Set(visible.rows.map(person => uuidKey(person.profileId)));
        const assignments = coordinate ? slotAssignments.filter(row => visibleProfiles.has(uuidKey(row.profileId))) : [];
        const manageAssignments = coordinate && assignments.length === slotAssignments.length;
        const assignees = assignments.map(row => ({assignmentId: String(row.id), name: row.profile.name,
            roles: row.activityAssignmentRoles.map(link => link.role.title)}));

        // The native role form initializes from actual role placement only when it can replace the full slot.
        const placements = manageAssignments ? slot.roles.map(role => {

            // Use the exact offered role identity, with the first available assignment as in the native selector.
            const holder = assignments.find(row => row.activityAssignmentRoles.some(link => String(link.role.id) === role.id));
            return {...role, assignmentId: holder ? String(holder.id) : null};
        }) : undefined;
        actions.set(slot.id, {capabilities: {editTitle, editCapacity,
            editDescription: Object.hasOwn(values, 'description'), editMeta: Object.hasOwn(values, 'startTime'),
            inlineMetadataAdmission: editTitle || editCapacity, editRoles: Object.hasOwn(values, 'roles'), remove,
            ...(manageAssignments ? {manageAssignments: true} : {})},
            ...(coordinate ? {assignees} : {}), ...(placements ? {roles: placements} : {}),
            ...(blockedActions ? {blockedActions} : {}),
            editToken: comparisonToken('activity-slot', uuidKey(source.id), session, values)});
    }

    // The existing order owner scopes only oversized plans to the window. Historical out-of-range rows
    // still belong to a normal plan's complete order, even when ordinary calendar rendering omits them.
    const order = slots.filter(slot => !view.window?.oversized
        || slot.day >= view.window.startDate && slot.day <= view.window.endDate)
        .map(slot => ({slotId: slot.id, position: slot.pos}));
    return {slots: actions, ...(permissionOperationAllowed(context, 'activity.slots.order')
        ? {orderToken: comparisonToken('activity-order', uuidKey(plan.id), session, {order})} : {})};
}
