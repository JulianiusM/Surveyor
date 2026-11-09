import type {DIETARY, EventDietaryExportData, ParticipantRow} from '../../../types/EventTypes';
import type {Event} from '../database/entities/event/Event';
import {buildDateTotals} from '../lib/util';

/** Aggregate the complete source roster for existing Event displays and exports.
 * Permission-limited human projections are constructed afterwards; they never feed these calculations. */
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

/** Split semicolon-delimited authored notes into trimmed unique export entries. */
function aggregateInfos(infoSet: Set<string>, infoString: string): void {

    // Empty fragments do not contribute a summary item; insertion order remains source order.
    for (const info of infoString.split(';').map(value => value.trim()).filter(Boolean)) infoSet.add(info);
}

/** Preserve the existing exclusive meat/fish categories and all other dietary-choice totals. */
function countChoices(choices: Set<DIETARY>, totals: Record<string, number>): void {
    const hasMeat = choices.has('MEAT');
    const hasFish = choices.has('FISH');

    // A participant selecting both contributes to the combined category only.
    if (hasMeat && hasFish) totals['MEAT_OR_FISH'] = (totals['MEAT_OR_FISH'] || 0) + 1;
    else {
        if (hasMeat) totals['JUST_MEAT'] = (totals['JUST_MEAT'] || 0) + 1;
        if (hasFish) totals['JUST_FISH'] = (totals['JUST_FISH'] || 0) + 1;
    }
    for (const choice of choices) {
        if (choice === 'MEAT' || choice === 'FISH') continue;
        totals[choice] = (totals[choice] || 0) + 1;
    }
}
