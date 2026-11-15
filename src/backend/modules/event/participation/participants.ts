/**
 * Aggregates the Event's complete canonical participant roster for displays, exports and staged information.
 * Saved dietary choices contribute per-registration category totals and unique semicolon-separated
 * allergy/comment summaries. Attendance uses the shared inclusive Event-clamped civil-date calculator.
 * The returned source roster and generation instant support existing exports; permission-limited
 * human projections are selected afterwards and never replace the complete calculation population.
 */

import type {DIETARY, EventDietaryExportData, ParticipantRow} from '../../../../types/server/EventTypes';
import type {Event} from '../../database/entities/event/Event';
import {buildDateTotals} from '../../lib/calendar';

/**
 * Summarize the supplied Event and complete canonical participant rows for existing consumers.
 * Count each distinct dietary choice once per registration, applying the established exclusive meat/
 * fish categories, and collect trimmed unique allergy/comment fragments in source order. Return the
 * same Event/roster, dietary totals, shared inclusive attendance totals and current ISO generation time.
 * No database or authority check occurs here; callers supply the complete source and protect output families.
 */
export function summarizeEventParticipants(event: Event, participants: ParticipantRow[]): EventDietaryExportData {
    const totals: Record<string, number> = {};
    const allergies = new Set<string>();
    const comments = new Set<string>();

    // Preserve the existing per-registration dietary categories and unique authored summary notes.
    for (const participant of participants) {
        const choices = participant.dietaryChoices ?? [];
        const allergy = choices.find(choice => choice.choice === 'ALLERGIES')?.additionalInfo;
        const comment = choices.find(choice => choice.choice === 'COMMENT')?.additionalInfo;
        if (allergy) aggregateInfos(allergies, allergy);
        if (comment) aggregateInfos(comments, comment);
        countChoices(new Set(choices.map(choice => choice.choice)), totals);
    }

    // Attendance retains the shared inclusive, Event-clamped date calculation and complete input roster.
    return {event, participants, totals, dateTotals: buildDateTotals(event.startDate, event.endDate, participants),
        allergies: [...allergies], comments: [...comments], generatedAt: new Date().toISOString()};
}

/**
 * Add one authored semicolon-delimited note to the caller's summary Set.
 * Trim each fragment, discard empty fragments and reuse Set insertion semantics to deduplicate exact
 * text while retaining first source order. Mutate only the supplied Set; this does not sanitize markup,
 * normalize spelling or decide whether a note may be disclosed.
 */
function aggregateInfos(infoSet: Set<string>, infoString: string): void {

    // Empty fragments do not contribute a summary item; insertion order remains source order.
    for (const info of infoString.split(';').map(value => value.trim()).filter(Boolean)) infoSet.add(info);
}

/**
 * Accumulate one participant's distinct dietary choices into the supplied totals record.
 * Selecting both meat and fish increments only MEAT_OR_FISH; selecting either alone increments its
 * specific category. All other choices increment their own key, preserving existing counters and
 * mutating totals in place. The caller supplies per-registration uniqueness and the eligible population.
 */
function countChoices(choices: Set<DIETARY>, totals: Record<string, number>): void {

    // Derive the exclusive meat/fish category from this participant's distinct choices.
    const hasMeat = choices.has('MEAT');
    const hasFish = choices.has('FISH');

    // A participant selecting both contributes to the combined category only.
    if (hasMeat && hasFish) totals['MEAT_OR_FISH'] = (totals['MEAT_OR_FISH'] || 0) + 1;
    else {
        if (hasMeat) totals['JUST_MEAT'] = (totals['JUST_MEAT'] || 0) + 1;
        if (hasFish) totals['JUST_FISH'] = (totals['JUST_FISH'] || 0) + 1;
    }

    // Remaining categories each count once without duplicating the meat/fish family.
    for (const choice of choices) {
        if (choice === 'MEAT' || choice === 'FISH') continue;
        totals[choice] = (totals[choice] || 0) + 1;
    }
}
