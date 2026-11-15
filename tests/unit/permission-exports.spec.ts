/**
 * Exercises permission-filtered Event PDF definitions and Activity print data through the production presenters and
 * actual Pug template.
 * Explicitly admitted fixtures verify omitted private columns/identities, hidden-person counts, complete occupancy and
 * escaped user text.
 * A legacy full-output control protects its separate renderer shape and existing total update while restricted output
 * withholds unavailable families.
 * These assertions inspect document definitions/rendered HTML, not physical PDF pagination, installed data or live
 * authorization decisions.
 */

import {resolve} from 'node:path';
import {renderFile} from 'pug';
import {describe, expect, it} from 'vitest';
import type {ContentTable} from 'pdfmake/interfaces';
import type {EventDietaryExportData} from '../../src/types/server/EventTypes';
import type {PermissionActivityContent, PermissionEventInformation} from '../../src/types/server/PermissionTypes';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {
    buildParticipantsPdfDefinition, buildPermissionParticipantsPdfDefinition,
} from '../../src/backend/modules/event/reading/exports';
import {presentPermissionActivitySchedule} from '../../src/backend/modules/activity/reading/exports';
import {civilDateWindow} from '../../src/common/lib/civilDate';

/**
 * Inspect the actual restricted Event PDF definition and Activity Pug projection with explicitly admitted input facts.
 * Literal table/omission/privacy/occupancy witnesses retain the independent legacy full-output control.
 * These presenters consume already selected information; the cases do not perform request authorization or physical PDF layout.
 */
describe('permission-filtered actual export presentation', () => {

    /**
     * Supply an admitted name-only Event roster with hidden-person count and independent private identity/token sentinels.
     * Require the exact name-only table, hidden count and absence of denied families, then a mixed roster must leave unavailable cells blank rather than invent values.
     * The separate legacy control retains its five-column empty table and established caller-owned Total update; no PDF bytes or permission decision are produced.
     */
    it('omits denied Event PDF columns and summaries while preserving the legacy full renderer', () => {

        // Prepare an admitted name-only roster with private sentinels which the actual document projection must discard.
        const profileId = '22222222-2222-4222-8222-222222222222';
        const participant = {profileId, registrationId: 17, name: 'Permitted participant', privateToken: 'never-export-this-token'};
        const information: PermissionEventInformation = {
            resource: {resourceType: 'event', resourceId: '11111111-1111-4111-8111-111111111111'},
            title: 'Permitted Event', participants: {rows: [participant], hiddenCount: 2},
        };

        // Inspect the actual restricted table before separately scanning its full definition for withheld data.
        const definition = buildPermissionParticipantsPdfDefinition(information);
        const table = (definition.content as unknown[]).find(content => content !== null && typeof content === 'object'
            && 'table' in content) as ContentTable;
        expect(table.table.body[0]).toEqual([expect.objectContaining({text: 'Name'})]);
        expect(table.table.body[1]).toEqual([expect.objectContaining({text: participant.name})]);

        // Compare the explicit hidden-person notice and absence of private fields, denied families and invented empty markers.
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

        // The mixed projection must expose only available column families and preserve blank cells for the other visible person.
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

        // Inspect the separate legacy table dimensions, empty message and original Total side effect.
        expect(fullTable.table.widths).toEqual([70, 115, 45, 55, 200]);
        expect(fullTable.table.body[0]).toHaveLength(5);
        expect(fullTable.table.body[1]).toHaveLength(5);
        expect(JSON.stringify(full)).toContain('No registrations yet.');
        expect(legacy.dateTotals).toEqual({Total: 0});
    });

    /**
     * Supply two actual-shaped admitted slots whose complete occupancy differs from their disclosed participant rows.
     * Require no open/empty places, omitted private families/identities and escaped title/person text through the real schedule template.
     * A second admitted description/shared-note input must render its text while still dropping the internal text-field ID; no live resource read or print pagination runs.
     */
    it('renders restricted Activity exports through the actual Pug template with complete occupancy and exact omissions', () => {

        // Keep complete slot occupancy independent from hidden or disclosed assignee names.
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

        // Project the admitted two-day source and inspect its independent counter/privacy expectations.
        const window = civilDateWindow(content.startDate, content.endDate, 366);
        const printed = presentPermissionActivitySchedule(content, window);
        expect(printed.counters).toEqual({slots: 2, open: 0, empty: 0});
        expect(printed.plan).not.toHaveProperty('description');
        expect(printed).not.toHaveProperty('event');
        expect(printed).not.toHaveProperty('textFields');
        expect(JSON.stringify(printed)).not.toContain('profileId');

        // Render the actual shared Pug file to inspect escaping and hidden-roster presentation.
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

        // Admit description/shared-note text explicitly in a second projection without exposing its internal field identity.
        const readable = presentPermissionActivitySchedule({...content, description: 'Permitted general description',
            textFields: [{id: '55555555-5555-4555-8555-555555555555', title: 'Permitted shared title', text: 'Permitted shared notes'}]}, window);
        const readableHtml = renderFile(path, {data: readable});
        expect(readableHtml).toContain('Permitted general description');
        expect(readableHtml).toContain('Permitted shared title');
        expect(readableHtml).toContain('Permitted shared notes');
        expect(readableHtml).not.toContain('55555555-5555-4555-8555-555555555555');
    });
});
