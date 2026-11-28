/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 */

/**
 * Projects admitted Activity export sources into the retained print template's calendar and row data.
 * Civil-week grouping and occupancy counters use the selected schedule. Visible rosters and optional information
 * retain their supplied boundaries. The caller owns source reads, admission and window selection.
 */

import type {CivilDateWindow} from '../../../../types/shared/CivilDateTypes';
import type {
    ActivityPrintDay, ActivityPrintWeek, ActivityPrintOccupancy, ActivityPrintDaySlots, ActivityPrintCalendar,
    PermissionActivityPrintData, PermissionActivityPrintSlot,
} from '../../../../types/server/ActivityTypes';
import type {PermissionActivityContent} from '../../../../types/server/PermissionTypes';
import {listCapacityState} from '../../../../common/lib/listCapacity';
import {civilDateWeeks} from '../../../../common/lib/civilDate';

/** Project normalized admitted content through the same calendar/occupancy and Pug format.
 * Copy only visible assignee names/roles, retain hidden counts and preserve omitted description/text families;
 * complete assignedCount supplies occupancy independently of the disclosed roster, with no source reads or writes. */
export function presentPermissionActivitySchedule(content: Pick<PermissionActivityContent,
    'title' | 'startDate' | 'endDate' | 'description' | 'textFields' | 'slots'>,
    window: CivilDateWindow): PermissionActivityPrintData {
    const slotsByDay = new Map<string, PermissionActivityPrintSlot[]>();
    for (const slot of content.slots) {
        const day = slotsByDay.get(slot.day) ?? [];
        day.push({title: slot.title,
            description: slot.description, startTime: slot.startTime, endTime: slot.endTime,
            maxAssignees: slot.maxAssignees, assignedCount: slot.assignedCount,
            assignees: slot.participants.rows.map(participant => ({name: participant.name, roles: participant.roles})),
            hiddenParticipantCount: slot.participants.hiddenCount});
        slotsByDay.set(slot.day, day);
    }
    const calendar = activityPrintCalendar(window, dayKey => slotsByDay.get(dayKey) ?? []);
    return {plan: {title: content.title, startDate: content.startDate, endDate: content.endDate,
        ...(content.description !== undefined ? {description: content.description} : {})}, window, ...calendar,
        ...(content.textFields !== undefined ? {textFields: content.textFields.map(field => ({title: field.title, text: field.text}))} : {}),
        generatedAt: new Date().toISOString()};
}

/** Group caller-selected print rows by the existing UTC civil weeks; roster projection never supplies occupancy. */
function activityPrintCalendar<Slot extends ActivityPrintOccupancy>(window: CivilDateWindow,
    slotsForDay: ActivityPrintDaySlots<Slot>): ActivityPrintCalendar<Slot> {

    // Stored plan dates already passed feature admission. Reuse the same civil
    // Monday-week enumeration as creation and versioned schedule presentation.
    const dayMap = new Map<string, ActivityPrintDay<Slot>>();
    const weeks: ActivityPrintWeek<Slot>[] = [];
    for (const week of civilDateWeeks(window.startDate, window.endDate)) {
        const days: ActivityPrintDay<Slot>[] = [];
        for (const dayKey of week.days) {
            const weekday = (new Date(dayKey + 'T00:00:00Z').getUTCDay() + 6) % 7;
            const slots = slotsForDay(dayKey);
            const day = {date: dayKey, dayIndex: weekday, slots};
            dayMap.set(dayKey, day);
            days.push(day);
        }
        weeks.push({start: week.start, days});
    }

    // Counters use complete supplied slot occupancy, independently of visible assignee names.
    const slotList = Array.from(dayMap.values()).flatMap((d) => d.slots);
    let empty = 0, open = 0;

    for (const slot of slotList) {
        if (slot.assignedCount === 0) empty++;
        if (listCapacityState(slot.assignedCount, slot.maxAssignees).open) open++;
    }

    return {
        days: Array.from(dayMap.values()),
        weeks,
        counters: {
            slots: slotList.length,
            open,
            empty,
        },
    };
}
