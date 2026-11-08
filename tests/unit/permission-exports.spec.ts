import {resolve} from 'node:path';
import {renderFile} from 'pug';
import {describe, expect, it} from 'vitest';
import type {ContentTable} from 'pdfmake/interfaces';
import type {EventDietaryExportData} from '../../src/types/EventTypes';
import type {PermissionActivityContent, PermissionEventInformation} from '../../src/types/PermissionInformationTypes';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {buildParticipantsPdfDefinition, buildPermissionParticipantsPdfDefinition} from '../../src/backend/controller/eventController';
import {presentPermissionActivitySchedule} from '../../src/backend/controller/activityController';
import {civilDateWindow} from '../../src/common/lib/civilDate';

describe('permission-filtered actual export presentation', () => {
    it('omits denied Event PDF columns and summaries while preserving the legacy full renderer', () => {
        const profileId = '22222222-2222-4222-8222-222222222222';
        const participant = {profileId, registrationId: 17, name: 'Permitted participant', privateToken: 'never-export-this-token'};
        const information: PermissionEventInformation = {
            resource: {resourceType: 'event', resourceId: '11111111-1111-4111-8111-111111111111'},
            title: 'Permitted Event', participants: {rows: [participant], hiddenCount: 2},
        };
        const definition = buildPermissionParticipantsPdfDefinition(information);
        const table = (definition.content as unknown[]).find(content => content !== null && typeof content === 'object'
            && 'table' in content) as ContentTable;
        expect(table.table.body[0]).toEqual([expect.objectContaining({text: 'Name'})]);
        expect(table.table.body[1]).toEqual([expect.objectContaining({text: participant.name})]);
        const serialized = JSON.stringify(definition);
        expect(serialized).toContain("+2 participants you don't have the permission to view");
        for (const withheld of ['Email', 'Dates', 'Dietary', 'Information', 'Dietary totals', 'Event info',
            'No registrations yet.', '—', profileId, 'registrationId', participant.privateToken]) {
            expect(serialized).not.toContain(withheld);
        }

        // Ordinary metadata and retained own fields are supplied explicitly; another visible person
        // receives no inferred dates or dietary-empty markers when those fields were omitted.
        const mixed = buildPermissionParticipantsPdfDefinition({...information, startDate: '2027-06-01',
            endDate: '2027-06-03', location: 'Permitted location', timezone: 'UTC',
            participants: {rows: [{...participant, attendance: {arrivalDate: '2027-06-01', departureDate: '2027-06-02'},
                dietaryChoices: []}, {profileId: '33333333-3333-4333-8333-333333333333', registrationId: 18,
                name: 'Other visible participant'}], hiddenCount: 0}});
        const mixedTable = (mixed.content as unknown[]).find(content => content !== null && typeof content === 'object'
            && 'table' in content) as ContentTable;
        expect(mixedTable.table.body[0]).toEqual(['Name', 'Dates', 'Dietary', 'Information'].map(text => expect.objectContaining({text})));
        expect(mixedTable.table.body[2]).toEqual([expect.objectContaining({text: 'Other visible participant'}),
            {text: ''}, {text: ''}, {text: ''}]);
        expect(JSON.stringify(mixed)).toContain('Permitted location');
        expect(JSON.stringify(mixed)).not.toContain('Dietary totals');

        // The normal full-output wrapper retains its five-column empty table and existing Total update.
        const legacy: EventDietaryExportData = {event: Object.assign(new Event(), {title: 'Legacy Event',
            startDate: '2027-06-01', endDate: '2027-06-03', timezone: 'UTC'}), participants: [],
            totals: {}, dateTotals: {}, allergies: [], comments: [], generatedAt: '2026-11-08T10:00:00Z'};
        const full = buildParticipantsPdfDefinition(legacy);
        const fullTable = (full.content as unknown[]).find(content => content !== null && typeof content === 'object'
            && 'table' in content) as ContentTable;
        expect(fullTable.table.widths).toEqual([70, 115, 45, 55, 200]);
        expect(fullTable.table.body[0]).toHaveLength(5);
        expect(fullTable.table.body[1]).toHaveLength(5);
        expect(JSON.stringify(full)).toContain('No registrations yet.');
        expect(legacy.dateTotals).toEqual({Total: 0});
    });

    it('renders restricted Activity exports through the actual Pug template with complete occupancy and exact omissions', () => {
        const content: PermissionActivityContent = {
            resource: {resourceType: 'activity', resourceId: '11111111-1111-4111-8111-111111111111'},
            title: '<Permitted duties>', startDate: '2027-06-01', endDate: '2027-06-02',
            participants: {rows: [], hiddenCount: 2},
            slots: [{id: '22222222-2222-4222-8222-222222222222', title: 'Occupied private roster',
                description: 'Visible duty description', day: '2027-06-01', startTime: '09:00:00', endTime: '10:00:00',
                maxAssignees: 1, assignedCount: 3, participants: {rows: [], hiddenCount: 2}},
                {id: '33333333-3333-4333-8333-333333333333', title: 'Own visible duty', description: null,
                    day: '2027-06-02', startTime: null, endTime: null, maxAssignees: 1, assignedCount: 1,
                    participants: {rows: [{profileId: '44444444-4444-4444-8444-444444444444', name: '<Visible person>',
                        roles: ['Kitchen lead']}], hiddenCount: 0}}],
        };
        const window = civilDateWindow(content.startDate, content.endDate, 366);
        const printed = presentPermissionActivitySchedule(content, window);
        expect(printed.counters).toEqual({slots: 2, open: 0, empty: 0});
        expect(printed.plan).not.toHaveProperty('description');
        expect(printed).not.toHaveProperty('event');
        expect(printed).not.toHaveProperty('textFields');
        expect(JSON.stringify(printed)).not.toContain('profileId');
        const path = resolve('src/backend/views/activity/export/schedule.pug');
        const html = renderFile(path, {data: printed});
        expect(html).toContain('&lt;Permitted duties&gt;');
        expect(html).toContain('&lt;Visible person&gt;');
        expect(html).toContain('Kitchen lead');
        expect(html).toContain("+2 participants you don't have the permission to view");
        expect(html).not.toContain('No assignees yet.');
        expect(html).not.toContain('Shared notes');
        expect(html).not.toContain('Participants:');
        expect(html).not.toContain(content.resource.resourceId);

        const readable = presentPermissionActivitySchedule({...content, description: 'Permitted general description',
            textFields: [{id: '55555555-5555-4555-8555-555555555555', title: 'Permitted shared title', text: 'Permitted shared notes'}]}, window);
        const readableHtml = renderFile(path, {data: readable});
        expect(readableHtml).toContain('Permitted general description');
        expect(readableHtml).toContain('Permitted shared title');
        expect(readableHtml).toContain('Permitted shared notes');
        expect(readableHtml).not.toContain('55555555-5555-4555-8555-555555555555');
    });
});
