/**
 * Builds the Packing and Drivers API views from admitted list content and optional action context.
 * Live controllers and staged read adapters share item, roster, counter and appearance projection.
 * Description/roster omissions retain their information boundary; driver labels come from visible driver
 * relationships. Only an explicitly supplied complete command context adds capabilities, removal IDs
 * and comparison tokens. This pure owner performs no source lookup, permission evaluation or mutation.
 */

import type {ListType, ListViewActions, ListViewAppearance, ListViewFor, ListViewWithActions} from '../../../types/server/ListTypes';
import type {PermissionListContent} from '../../../types/server/PermissionTypes';
import type {PackingDuplicateContract} from '../../../types/shared/ApiSchemas';
import type {PackingItem} from '../database/entities/packing/PackingItem';

/** Copy the actual supported Packing form surface while retaining historical blank/nullable values for later creation validation. */
export function presentPackingDuplicateItems(items: readonly PackingItem[]): PackingDuplicateContract['items'] {
    return items.map(item => ({title: item.title, description: item.description ?? null,
        maxAssignees: item.maxAssignees ?? null, requiredByAll: Boolean(item.requiredByAll)}));
}

/**
 * Type the admitted list presentation when a complete action context is explicitly supplied.
 * The returned feature view retains required root/item capabilities and comparison controls from that
 * context. Runtime content validation and disclosure are shared with the implementation below; this
 * signature does not infer authority from the presence of action fields.
 */
export function presentListView<Type extends ListType>(content: PermissionListContent,
    appearance: ListViewAppearance, actions: ListViewActions<Type>): ListViewWithActions<Type>;

/**
 * Type ordinary Packing or Drivers presentation when action context may be absent.
 * The feature kind selects the corresponding shared wire contract, while optional controls remain
 * optional. Source admission and protected content are supplied by the caller; the implementation
 * below preserves those omissions and validates any action context that is actually present.
 */
export function presentListView<Type extends ListType>(content: PermissionListContent,
    appearance: ListViewAppearance, actions?: ListViewActions<Type>): ListViewFor<Type>;

/**
 * Project admitted list content, supplied appearance and optional same-snapshot action evidence.
 * Packing rows retain titles/Everyone flags; Drivers rows expose a driver name only when that visible
 * relationship exists. Preserve absent descriptions, rosters and hidden counts rather than synthesizing
 * protected data. When actions are supplied, every item needs its command entry and the positional
 * assignment-ID list must match the visible assignee count, otherwise throw TypeError. Copy canonical
 * counters and return the feature wire view; callers own admission and the contents of appearance/actions.
 */
export function presentListView<Type extends ListType>(content: PermissionListContent,
    appearance: ListViewAppearance, actions?: ListViewActions<Type>): ListViewFor<Type> | ListViewWithActions<Type> {

    // Select visible saved relationships only; a missing driver or protected roster never becomes a fabricated name.
    const items = content.items.map(item => {
        const command = actions?.items.get(item.id);
        const people = item.participants?.rows ?? [];
        const assignees = people.filter(person => person.role !== 'driver');
        const driver = people.find(person => person.role === 'driver');

        // A supplied command context is complete for this exact saved view. Missing row evidence must not
        // silently become a partial editable page or borrow another row's removal handles.
        if (actions && !command) throw new TypeError('List item action context is incomplete');
        if (command && command.assignmentIds.length !== assignees.length) throw new TypeError('List assignment action context is inconsistent');

        // Project only the supplied visible roster and this item's matching command evidence.
        return {id: item.id, ...(Object.hasOwn(item, 'description') ? {description: item.description} : {}), position: item.position,
            maxAssignees: item.maxAssignees, assignedCount: item.assignedCount, selfAssigned: item.selfAssigned,
            ...(content.resource.resourceType === 'packing' ? {title: item.title, requiredByAll: Boolean(item.requiredByAll)}
                : driver ? {driverName: driver.name} : {}),
            ...(item.participants ? {assignees: assignees.map((person, index) => ({name: person.name,
                ...(command ? {assignmentId: command.assignmentIds[index] ?? null} : {})}))} : {}),
            ...(item.participants && item.participants.hiddenCount > 0 ? {hiddenParticipantCount: item.participants.hiddenCount} : {}),
            ...(command ? {capabilities: command.capabilities, editToken: command.editToken,
                ...(command.blockedActions ? {blockedActions: command.blockedActions} : {})} : {})};
    });

    // The ordinary source owns content/canonical counters; explicit context alone adds action flags and comparison evidence.
    return {entityType: content.resource.resourceType, id: content.resource.resourceId, title: content.title,
        ...(Object.hasOwn(content, 'description') ? {description: content.description} : {}),
        ...appearance, counters: {...content.counters}, items,
        ...(actions ? {capabilities: actions.capabilities, orderToken: actions.orderToken,
            ...(actions.blockedActions ? {blockedActions: actions.blockedActions} : {})} : {})} as ListViewFor<Type>;
}
