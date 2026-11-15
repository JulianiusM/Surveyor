/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/** Render already admitted Event participant data through the shared PDF layout and font owner.
 * Controllers retain data loading/admission; this owner formats tables, optional information families and
 * pagination without database reads. Legacy definition building adds Total to the supplied dateTotals;
 * permission-filtered input instead retains omitted fields/columns and creates its projection time per call.
 * Importing lib/files/pdf retains the application's existing font registration and shared constants. */

import pdfmake, {type TCreatedPdf} from 'pdfmake';
import type {Content, Table, TableCell, TDocumentDefinitions} from 'pdfmake/interfaces';
import type {
    ParticipantRow, EventParticipantPdfColumn, EventParticipantPdfRow, EventParticipantsPdfProjection,
    PermissionEventPdfSource, EventDietaryExportData, PdfTableNode,
} from '../../../../types/server/EventTypes';
import {eventDietaryChoices} from '../../../../common/generated/domainChoices';
import {
    PAGE_MARGINS, FONT_SIZE_BASE, FONT_SIZE_SMALL, FONT_SIZE_TITLE, FONT_SIZE_SECTION, formatDateTime,
    keyValueLine,
} from '../../lib/files/pdf';

const FONT_SIZE_SUBSECTION = 9;

const CHIP_MAX_PER_ROW = 7;

/** Render a supplied scalar as trimmed display text, using the existing em dash for null or blank values. */
function asText(value: string | number | null | undefined): string {
    if (value === null || value === undefined) return '—';
    const text = String(value).trim();
    return text.length ? text : '—';
}

/** Divide admitted chip values into ordered rows without changing the source. */
function chunk<T>(values: T[], size: number): T[][] {

    // Each slice owns only this display row; caller order remains unchanged.
    const chunks: T[][] = [];
    for (let i = 0; i < values.length; i += size) chunks.push(values.slice(i, i + size));
    return chunks;
}

/** Describe one text-only badge with the export's shared typography and padding. */
function chip(text: string): Content {

    // A borderless one-cell table keeps the badge together across PDF layout.
    return {
        table: {
            widths: ['auto'],
            body: [[{
                text,
                bold: true,
                fontSize: FONT_SIZE_SMALL,
                color: '#111827',
                fillColor: '#e5e7eb',
                margin: [0, 0, 0, 0]
            }]],
        },
        layout: {
            hLineWidth: () => 0,
            vLineWidth: () => 0,
            hLineColor: () => '#e5e7eb',
            vLineColor: () => '#e5e7eb',
            paddingLeft: () => 6,
            paddingRight: () => 6,
            paddingTop: () => 2,
            paddingBottom: () => 2,
        },
        margin: [0, 0, 4, 4],
    } as Content;
}

/** Render nonempty values as bounded badge rows, retaining the empty marker. */
function chipGrid(values: Array<string | number | null | undefined>, maxPerRow = CHIP_MAX_PER_ROW): Content {

    // Normalize before grouping so absent values consume no visual column.
    const items = values.map(asText).filter((value) => value !== '—');
    if (!items.length) return {text: '—', color: '#6b7280'};

    return {
        stack: chunk(items, maxPerRow).map((row) => ({
            columns: row.map((value) => ({width: 'auto', ...(chip(String(value)) as object)})),
            columnGap: 4,
            margin: [0, 0, 0, 4],
        })),
    } as Content;
}

/** Join this already selected participant's supplied attendance bounds; column admission remains with the caller. */
function participantDates(participant: EventParticipantPdfRow): string {
    return `${participant.arrivalDate} -> ${participant.departureDate}`;
}

/** Select only supported saved dietary choices for this participant's export. */
function participantDietaryChoices(participant: EventParticipantPdfRow): Array<string> {

    // Unknown persisted labels never become a new dietary badge.
    return (participant.dietaryChoices || [])
        .map((choice) => choice.choice)
        .filter((choice): choice is (typeof eventDietaryChoices)[number] => eventDietaryChoices.includes(choice as (typeof eventDietaryChoices)[number]));
}

/** Return the first saved allergy note or the shared absent-value marker. */
function participantAllergyText(participant: EventParticipantPdfRow): string {

    // Keep the note paired with its dietary choice rather than another free text.
    const allergyChoice = participant.dietaryChoices?.find((choice) => choice.choice === 'ALLERGIES');
    return asText(allergyChoice?.additionalInfo);
}

/** Return the first saved participant comment or the shared absence marker. */
function participantCommentText(participant: EventParticipantPdfRow): string {

    // Comments remain separate from medical/dietary notes in the export.
    const commentChoice = participant.dietaryChoices?.find((choice) => choice.choice === 'COMMENT');
    return asText(commentChoice?.additionalInfo);
}

/** Compose this participant's accepted dietary badges in their saved order. */
function participantDietaryContent(participant: EventParticipantPdfRow): Content {

    // Empty dietary evidence uses one marker rather than an empty nested stack.
    const choices = participantDietaryChoices(participant);
    if (!choices.length) return {text: '—', color: '#6b7280'};

    return {
        stack: choices.map((choice) => chip(choice)),
        margin: [0, 0, 0, 0],
    };
}

/** Project one already-authorized participant into only the supplied information columns. */
function buildParticipantRow(participant: EventParticipantPdfRow, columns: readonly EventParticipantPdfColumn[],
    legacy: boolean): TableCell[] {

    // Normalize contact/notes independently; neither note substitutes for the other.
    const email = participant.email ?? '—';
    const allergy = participantAllergyText(participant);
    const comment = participantCommentText(participant);
    const infoStack: Content[] = [];
    if (allergy !== '—') {
        infoStack.push({text: 'Allergies:', color: '#aa0000', fontSize: FONT_SIZE_SUBSECTION},
            {text: allergy, fontSize: FONT_SIZE_BASE, marginBottom: 4});
    }
    if (comment !== '—') {
        infoStack.push({text: 'Comment:', color: '#cc9911', fontSize: FONT_SIZE_SUBSECTION},
            {text: comment, fontSize: FONT_SIZE_BASE});
    }
    if (infoStack.length === 0) {
        infoStack.push({text: '—', fontSize: FONT_SIZE_BASE});
    }

    // Missing fields in a mixed own/contextual roster have no empty-value marker or inferred dates.
    const cells: Record<EventParticipantPdfColumn, TableCell> = {
        name: {text: participant.name, fontSize: FONT_SIZE_BASE},
        email: !legacy && participant.email === undefined ? {text: ''} : email === '—'
            ? {text: '—', color: '#6b7280', fontSize: FONT_SIZE_BASE}
            : {text: email, link: `mailto:${email}`, fontSize: FONT_SIZE_BASE},
        dates: !legacy && participant.arrivalDate === undefined && participant.departureDate === undefined
            ? {text: ''} : {text: participantDates(participant), fontSize: FONT_SIZE_SMALL},
        dietary: !legacy && participant.dietaryChoices === undefined ? {text: ''} : participantDietaryContent(participant),
        information: !legacy && participant.dietaryChoices === undefined ? {text: ''} : {stack: infoStack},
    };
    return columns.map(column => cells[column]);
}

const participantPdfColumns: readonly EventParticipantPdfColumn[] = ['name', 'email', 'dates', 'dietary', 'information'];

/** Build a repeatable-header participant table, including its five-column empty row. */
export function buildParticipantsTable(participants: ParticipantRow[]): Table {
    return participantsTable(participants, participantPdfColumns, true, true);
}

/** Share actual PDF table layout while omitting denied whole columns and hidden-only empty claims. */
function participantsTable(participants: readonly EventParticipantPdfRow[], columns: readonly EventParticipantPdfColumn[],
    mayShowEmpty: boolean, legacy: boolean): Table {
    const labels = {name: 'Name', email: 'Email', dates: 'Dates', dietary: 'Dietary', information: 'Information'};
    const widths = {name: 70, email: 115, dates: 45, dietary: 55, information: 200};
    const body: TableCell[][] = [columns.map(column => ({text: labels[column], bold: true, fillColor: '#e5e7eb'}))];

    // A restricted hidden-only roster must not claim there are no registrations.
    // Otherwise the admitted columns determine both headers and each row's cells.
    if (!participants.length && mayShowEmpty) {
        body.push([{text: 'No registrations yet.', colSpan: columns.length, italics: true, color: '#6b7280', margin: [0, 6, 0, 6]},
            ...columns.slice(1).map(() => ({}))]);
    } else {
        for (const participant of participants) body.push(buildParticipantRow(participant, columns, legacy));
    }

    return {
        headerRows: 1,
        widths: columns.map(column => widths[column]),
        body,
        dontBreakRows: true,
    };
}

/** Compose available event metadata with separators only between real values. */
function buildEventInfoInline(event: EventParticipantsPdfProjection['event']): Content {

    // The local accumulator omits absent fields without leaving stray bullets.
    const fragments: Content[] = [];

    /** Append one present metadata value and insert a separator only after an earlier visible value. */
    const push = (label: string, value?: string | null) => {
        if (!value) return;
        if (fragments.length) fragments.push({text: ' • ', color: '#9ca3af'});
        fragments.push({text: [{text: `${label}: `, bold: true}, {text: value}]});
    };

    if (event.location) push('Location', asText(event.location) === '—' ? null : asText(event.location));
    if (event.startDate !== undefined || event.endDate !== undefined) push('Dates', `${asText(event.startDate)} -> ${asText(event.endDate)}`);
    if (event.bindingDeadline) {
        push('Binding deadline', formatDateTime(event.bindingDeadline, event.timezone));
        push('Timezone', asText(event.timezone));
    }

    return {
        text: fragments,
        fontSize: FONT_SIZE_BASE,
        lineHeight: 1.12,
        margin: [0, 0, 0, 4],
    };
}

/** Display only positive totals through the existing common badge layout. */
function buildTotalsStack(values: Readonly<Record<string, number>>): Content {

    // Zero categories remain omitted; grouping never changes the supplied totals.
    const items = Object.entries(values)
        .filter(([, count]) => count > 0)
        .map(([key, count]) => `${key}: ${count}`);

    return chipGrid(items, 8);
}

/** Assemble the authorized participant document with existing sections, table
 * and pagination. The caller-owned date totals receive the established Total row. */
export function buildParticipantsPdfDefinition(
    data: EventDietaryExportData,
): TDocumentDefinitions {

    // Retain the existing full-output input update and layout for legacy callers.
    data.dateTotals['Total'] = data.participants.length;
    return composeParticipantsPdf(data, participantPdfColumns, true);
}

/** Feed normalized, already-admitted information into the actual participant PDF renderer.
 * This pure adapter does not authorize a request, load raw Event facts or activate a route. */
export function buildPermissionParticipantsPdfDefinition(data: PermissionEventPdfSource): TDocumentDefinitions {

    // Copy only supplied information families; missing contact/date/dietary facts
    // remain absent rather than becoming an empty-value disclosure.
    const projection: EventParticipantsPdfProjection = {
        event: {title: data.title, ...(data.description !== undefined ? {description: data.description} : {}),
            ...(data.startDate !== undefined ? {startDate: data.startDate} : {}),
            ...(data.endDate !== undefined ? {endDate: data.endDate} : {}),
            ...(data.location !== undefined ? {location: data.location} : {}),
            ...(data.bindingDeadline !== undefined ? {bindingDeadline: data.bindingDeadline} : {}),
            ...(data.timezone !== undefined ? {timezone: data.timezone} : {})},
        participants: data.participants.rows.map(participant => ({name: participant.name,
            ...(participant.email !== undefined ? {email: participant.email} : {}),
            ...(participant.attendance !== undefined ? {arrivalDate: participant.attendance.arrivalDate ?? '—',
                departureDate: participant.attendance.departureDate ?? '—'} : {}),
            ...(participant.dietaryChoices !== undefined ? {dietaryChoices: participant.dietaryChoices} : {})})),
        ...(data.dateTotals !== undefined ? {dateTotals: {...data.dateTotals,
            ...(data.participants.hiddenCount === 0 ? {Total: data.participants.rows.length} : {})}} : {}),
        ...(data.dietary !== undefined ? {totals: data.dietary.totals} : {}),
        hiddenParticipantCount: data.participants.hiddenCount, generatedAt: new Date().toISOString(),
    };

    // Whole denied columns disappear, while admitted mixed rows keep their own
    // field omissions and the hidden count remains separate from visible totals.
    const columns = participantPdfColumns.filter(column => column === 'name'
        || column === 'email' && projection.participants.some(row => row.email !== undefined)
        || column === 'dates' && projection.participants.some(row => row.arrivalDate !== undefined || row.departureDate !== undefined)
        || (column === 'dietary' || column === 'information') && projection.participants.some(row => row.dietaryChoices !== undefined));
    return composeParticipantsPdf(projection, columns, false);
}

/** Compose only supplied output families through the existing document sections, styles and pagination. */
function composeParticipantsPdf(data: EventParticipantsPdfProjection,
    columns: readonly EventParticipantPdfColumn[], legacy: boolean): TDocumentDefinitions {

    // Compose only available Event/aggregate families before the participant
    // table; this layout never recovers omitted facts from another data source.
    const hasEventInfo = data.event.startDate !== undefined || data.event.endDate !== undefined || data.event.location
        || data.event.bindingDeadline || data.event.description;
    const content: Content[] = [
        {text: data.event.title, style: 'title', margin: [0, 0, 0, 8]},
        ...(hasEventInfo ? [{text: 'Event info', style: 'sectionTitle', margin: [0, 0, 0, 4]} as Content,
            buildEventInfoInline(data.event), data.event.description ? keyValueLine('Description', data.event.description) : ''] : []),
        {text: 'Participants', style: 'sectionTitle', margin: [0, 8, 0, 4]},
        ...(data.dateTotals !== undefined ? [buildTotalsStack(data.dateTotals)] : []),
        ...(data.totals !== undefined ? [{text: 'Dietary totals', style: 'subsectionTitle', margin: [0, 4, 0, 4]} as Content,
            buildTotalsStack(data.totals)] : []),
        ...(data.hiddenParticipantCount ? [{text: `+${data.hiddenParticipantCount} participants you don't have the permission to view`,
            fontSize: FONT_SIZE_SMALL, color: '#6b7280'} as Content] : []),
        {
            table: participantsTable(data.participants, columns, !data.hiddenParticipantCount, legacy),
            layout: {
                hLineWidth: (i: number, node: PdfTableNode) => (i === 0 || i === 1 || i === (node.table?.body?.length || 0) ? 1 : 0.5),
                vLineWidth: () => 0.5,
                hLineColor: () => '#d1d5db',
                vLineColor: () => '#d1d5db',
                paddingLeft: () => 6,
                paddingRight: () => 6,
                paddingTop: () => 4,
                paddingBottom: () => 4,
            },
            margin: [0, 0, 0, 8],
        },
    ];

    // Document-wide styles and footer apply after feature content is prepared.
    return {
        pageSize: 'A4',
        pageOrientation: 'portrait',
        pageMargins: PAGE_MARGINS,
        content,
        defaultStyle: {fontSize: FONT_SIZE_BASE},
        styles: {
            title: {fontSize: FONT_SIZE_TITLE, bold: true},
            sectionTitle: {fontSize: FONT_SIZE_SECTION, bold: true},
            subsectionTitle: {fontSize: FONT_SIZE_SUBSECTION, bold: true},
        },
        footer: (currentPage, pageCount) => ({
            columns: [
                {
                    text: `Generated: ${formatDateTime(data.generatedAt)} UTC`,
                    fontSize: FONT_SIZE_SMALL,
                    color: '#6b7280'
                },
                {
                    text: `Page ${currentPage} / ${pageCount}`,
                    alignment: 'right',
                    fontSize: FONT_SIZE_SMALL,
                    color: '#6b7280'
                },
            ],
            margin: [28, 0, 28, 16],
        }),
    };
}

/** Create the legacy full participant document through configured pdfmake, retaining the definition's Total update.
 * The caller supplies already admitted complete-roster data and owns delivery of the returned document handle. */
export function createParticipantsPdf(
    data: EventDietaryExportData,
): TCreatedPdf {
    return pdfmake.createPdf(buildParticipantsPdfDefinition(data));
}

/** Use the existing PDF/file owner after the caller obtains the normalized export projection. */
export function createPermissionParticipantsPdf(data: PermissionEventPdfSource): TCreatedPdf {
    return pdfmake.createPdf(buildPermissionParticipantsPdfDefinition(data));
}
