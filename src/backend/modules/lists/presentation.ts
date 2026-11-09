/** Assemble the actual Packing and Drivers wire views from admitted content and separately admitted command context. */

import type {ListType, ListViewActions, ListViewAppearance, ListViewFor, ListViewWithActions} from '../../../types/ListTypes';
import type {PermissionListContent} from '../../../types/PermissionTypes';

/** Preserve information omissions while keeping optional action values entirely with the existing action owner. */
export function presentListView<Type extends ListType>(content: PermissionListContent,
    appearance: ListViewAppearance, actions: ListViewActions<Type>): ListViewWithActions<Type>;
export function presentListView<Type extends ListType>(content: PermissionListContent,
    appearance: ListViewAppearance, actions?: ListViewActions<Type>): ListViewFor<Type>;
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
        return {id: item.id, ...(Object.hasOwn(item, 'description') ? {description: item.description} : {}), position: item.position,
            maxAssignees: item.maxAssignees, assignedCount: item.assignedCount, selfAssigned: item.selfAssigned,
            ...(content.resource.resourceType === 'packing' ? {title: item.title, requiredByAll: Boolean(item.requiredByAll)}
                : driver ? {driverName: driver.name} : {}),
            ...(item.participants ? {assignees: assignees.map((person, index) => ({name: person.name,
                ...(command ? {assignmentId: command.assignmentIds[index] ?? null} : {})}))} : {}),
            ...(item.participants && item.participants.hiddenCount > 0 ? {hiddenParticipantCount: item.participants.hiddenCount} : {}),
            ...(command ? {capabilities: command.capabilities, editToken: command.editToken} : {})};
    });

    // The ordinary source owns content/canonical counters; explicit context alone adds action flags and comparison evidence.
    return {entityType: content.resource.resourceType, id: content.resource.resourceId, title: content.title,
        ...(Object.hasOwn(content, 'description') ? {description: content.description} : {}),
        ...appearance, counters: {...content.counters}, items,
        ...(actions ? {capabilities: actions.capabilities, orderToken: actions.orderToken} : {})} as ListViewFor<Type>;
}
