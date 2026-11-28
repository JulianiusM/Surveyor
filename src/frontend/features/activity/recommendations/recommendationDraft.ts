/**
 * Owns local Activity recommendation serialization, operation identity and intentional swap relationships.
 * The review workspace supplies admitted slots, participants, assignments and warning projections; these
 * helpers build/compare draft rows without calling a server or implementing assignment eligibility.
 * Swap provenance is three-state: a string names a known pair, null records an explicit independent move,
 * and undefined means restored intent still needs the user's choice. Reciprocal endpoints alone never
 * reconstruct historical intent. Preview and apply use the same complete serializer, while callers own
 * dirty-draft replacement, explicit pairing/staging and current server warning/application admission.
 */


import type {ActivityRecommendationReviewContract} from '../../../../types/shared/ApiSchemas';
import {RecommendationDraftError} from './errors';
import type {ActivityRecommendationDraftInput as Input, ActivityManualRecommendation, ActivityRecommendationDraftRow, ActivityRecommendationRelationship, ActivityRecommendationRow, ActivityRecommendationKeyFactory} from '../../../../types/browser/FrontendActivityTypes';
import type {ActivityRecommendationsContract as Workspace} from '../../../../types/shared/ApiSchemas';

import type {FrontendPlainMessageKey} from '../../../../types/browser/FrontendUiTypes';


/**
 * Serialize the supplied complete review rows into the shared preview/apply input without losing operation provenance.
 * Omit rejected manual intentions, retain generated rejection memory and include actual persisted IDs,
 * move source, manual flag and the locally reviewed group override when defined. Return a new request
 * projection without mutating rows; reducing it to participant/slot pairs would incorrectly turn
 * reassignment/unassignment intentions into ordinary assignments.
 */
export function recommendationReview(rows: ActivityRecommendationDraftRow[]): ActivityRecommendationReviewContract {
    const recommendations: Input[] = [];

    // Keep provenance and move sources alongside status; reducing this to a
    // participant/slot pair would turn a move or unassignment into an assignment.
    for (const {value, swapGroup} of rows) {
        if (value.manual && value.status === 'REJECTED') continue;
        const group = swapGroup === undefined ? value.swapGroup : swapGroup;
        recommendations.push({...(value.id ? {id: value.id} : {}), itemId: value.item.id, profileId: value.profile.id,
            status: value.status, operation: value.operation, sourceItemId: value.sourceItem?.id ?? null, manual: value.manual,
            ...(group === undefined ? {} : {swapGroup: group})});
    }

    // The one complete projection is consumed by both warning preview and the later reviewed application.
    return {recommendations};
}

/**
 * Build stable machine identity for one operation across harmless name/locale refreshes.
 * Serialize persisted ID, target/Profile, operation/source, manual provenance and saved group, leaving
 * status out because it is the editable review choice. Return a local comparison key only, without
 * creating a server identifier, inferring a swap partner or changing any row.
 */
export function recommendationIdentity(row: ActivityRecommendationRow): string {
    return JSON.stringify([row.id ?? null, row.item.id, row.profile.id, row.operation, row.sourceItem?.id ?? null, row.manual, row.swapGroup]);
}

/**
 * Match two saved/newly persisted operation projections independently of labels, status and DOM row keys.
 * Require equal IDs when both exist, plus target/Profile, operation/source and manual provenance;
 * one missing ID permits a newly saved counterpart to match. Swap relationship is reconciled
 * separately rather than this predicate treating reciprocal endpoints or a changed status as identity.
 */
function sameRecommendationOperation(left: ActivityRecommendationRow, right: ActivityRecommendationRow): boolean {
    return (!left.id || !right.id || left.id === right.id) && left.item.id === right.item.id
        && left.profile.id === right.profile.id && left.operation === right.operation
        && (left.sourceItem?.id ?? null) === (right.sourceItem?.id ?? null) && left.manual === right.manual;
}

/**
 * Check whether two distinct draft rows are reassignment legs with exactly reversed source/target slots.
 * Require both source items and REASSIGN operations; return endpoint eligibility only without
 * mutating either row. This does not establish that the user authored a swap, and callers must
 * retain explicit group/candidate/current-source review before pairing eligible reciprocal legs.
 */
function reciprocal(left: ActivityRecommendationDraftRow, right: ActivityRecommendationDraftRow): boolean {
    return left !== right && left.value.operation === 'REASSIGN'
        && right.value.operation === 'REASSIGN' && !!left.value.sourceItem && !!right.value.sourceItem
        && left.value.item.id === right.value.sourceItem.id && left.value.sourceItem.id === right.value.item.id;
}

/**
 * Read this row's explicit local swapGroup override when defined, otherwise its saved projection's group.
 * Preserve null as an intentional independent move and undefined as unknown restored intent; a
 * string remains opaque known-pair identity. The accessor changes no status or partner and never
 * converts missing provenance into an inferred reciprocal relationship.
 */
function reviewedSwapGroup(row: ActivityRecommendationDraftRow): string | null | undefined {
    return row.swapGroup === undefined ? row.value.swapGroup : row.swapGroup;
}

/**
 * Select reciprocal candidate rows whose effective group is still undefined for an unresolved restored move.
 * Exclude explicit singles and legs already in a known local/saved group, even if their endpoints
 * would reverse the selected row. Return candidates in input order without selecting one or changing
 * rows; a unique result still requires explicit user intent rather than automatic historical pairing.
 */
function counterpartCandidates(rows: ActivityRecommendationDraftRow[], row: ActivityRecommendationDraftRow): ActivityRecommendationDraftRow[] {
    return rows.filter(candidate => reviewedSwapGroup(candidate) === undefined && reciprocal(row, candidate));
}

/**
 * Resolve one row's current single, known paired or ambiguous relationship for labels/status/removal callers.
 * Nonmoves, missing sources and explicit null groups are single; a string group is paired only
 * when exactly two reciprocal legs remain in that exact group. Undefined restored provenance
 * stays ambiguous with eligible candidates even when there are zero or one, so a caller must
 * deliberately choose a counterpart or independent move instead of borrowing a reverse operation.
 */
export function recommendationRelationship(rows: ActivityRecommendationDraftRow[], row: ActivityRecommendationDraftRow): ActivityRecommendationRelationship {
    const single: ActivityRecommendationRelationship = {kind: 'single', partners: [row], candidates: []};
    const group = reviewedSwapGroup(row);
    if (row.value.operation !== 'REASSIGN' || !row.value.sourceItem || group === null) return single;

    // A local group is exact identity, not a search for the first reverse move.
    if (group !== undefined) {
        const grouped = rows.filter(candidate => reviewedSwapGroup(candidate) === group);
        return grouped.length === 2 && grouped.every(candidate => candidate === row || reciprocal(row, candidate))
            ? {kind: 'paired', partners: grouped, candidates: []} : single;
    }

    // Reciprocal endpoints never establish historical intent. The chooser also
    // permits an explicit independent move when no candidate remains.
    const candidates = counterpartCandidates(rows, row);
    return {kind: 'ambiguous', partners: [row], candidates};
}

/**
 * Return the selected row's partners from the sole shared relationship resolver.
 * Known complete pairs yield both legs; singles/ambiguous cases yield the selected row until
 * the caller obtains explicit pairing intent. This accessor mutates nothing and adds no separate
 * reciprocal search, status policy or server assignment authority.
 */
export function recommendationPartners(rows: ActivityRecommendationDraftRow[], row: ActivityRecommendationDraftRow): ActivityRecommendationDraftRow[] {
    return recommendationRelationship(rows, row).partners;
}

/**
 * Record one caller-selected reciprocal pair on both local rows, returning false without changes if endpoints fail.
 * Reuse the selected row's effective string group or derive a local opaque group from its DOM key,
 * then assign it to both legs. The caller owns candidate/current-source admission before invoking
 * this helper; the group is plan-scoped intent provenance, never authority over either assignment.
 */
export function pairRecommendationRows(row: ActivityRecommendationDraftRow, partner: ActivityRecommendationDraftRow): boolean {
    if (!reciprocal(row, partner)) return false;

    // A group is opaque plan-scoped provenance, never authority over either row.
    const group = reviewedSwapGroup(row);
    row.swapGroup = partner.swapGroup = typeof group === 'string' ? group : 'swap:' + row.key;
    return true;
}

/**
 * Build fresh value rows from the supplied server projections while retaining matching DOM keys and local group choices.
 * Use nextKey only for unmatched operations and clone each incoming value; callers decide when a
 * dirty draft may be replaced rather than this helper retaining local status edits. Recheck every
 * known string group afterward and mark incomplete/nonreciprocal survivors as explicit singles,
 * preserving evidence of a retired partner instead of silently attaching another reverse move.
 */
export function reconcileRecommendationRows(values: ActivityRecommendationRow[], previous: ActivityRecommendationDraftRow[], nextKey: ActivityRecommendationKeyFactory): ActivityRecommendationDraftRow[] {
    const rows: ActivityRecommendationDraftRow[] = [];
    for (const value of values) {
        const known = previous.find(row => sameRecommendationOperation(row.value, value));
        const group = known?.swapGroup === undefined ? value.swapGroup : known.swapGroup;
        rows.push({key: known?.key ?? nextKey(), value: {...value},
            ...(group === undefined ? {} : {swapGroup: group})});
    }

    // Every group remains a complete, reciprocal pair in the new projection.
    // An orphan was known to belong to a different swap. Preserve that evidence
    // as an explicit single instead of adopting an unrelated reverse operation.
    for (const row of rows) {
        if (typeof row.swapGroup !== 'string') continue;
        const relationship = recommendationRelationship(rows, row);
        if (relationship.kind !== 'paired') row.swapGroup = null;
    }
    return rows;
}

/**
 * Break known local groups whose persisted operation no longer exists in fresh values while keeping dirty rows/statuses.
 * Match the full saved operation rather than ID alone, collect retired group identities and set
 * both former legs to explicit null independence. This updates only local relationship evidence;
 * it does not replace the review draft, remove a saved recommendation or select an unrelated counterpart.
 */
export function revalidateRecommendationGroups(rows: ActivityRecommendationDraftRow[], values: ActivityRecommendationRow[]): void {
    const retired = new Set<string>();

    // Match the actual saved operation, not merely an ID whose endpoints changed.
    for (const row of rows) {
        if (typeof row.swapGroup === 'string' && row.value.id
            && !values.some(value => sameRecommendationOperation(row.value, value))) retired.add(row.swapGroup);
    }

    // Both former legs remain independent; neither may borrow a different move.
    for (const row of rows) {
        if (typeof row.swapGroup === 'string' && retired.has(row.swapGroup)) row.swapGroup = null;
    }
}

/**
 * Select actual workspace assignments with no named roles, optionally restricted to one Profile ID.
 * Empty role arrays and default-only assignments qualify, while any other role excludes the source
 * from this recommendation workflow. Return the admitted source projections without moving them,
 * changing role membership or inferring server permission from their availability in the modal.
 */
export function rolelessRecommendationAssignments(workspace: Workspace, profileId?: string) {
    return workspace.existingAssignments.filter(assignment => (!profileId || assignment.profile.id === profileId)
        && assignment.roles.every(role => role === 'default'));
}

/**
 * Construct one manual assignment/reassignment or both intentional swap legs from the admitted workspace.
 * Require actual target/participant, reject duplicate proposed/committed placements and validate
 * a distinct roleless source for a move. A swap additionally requires the chosen outgoing occupant
 * and constructs both legs before returning, sharing a new opaque UUID group so failed second-leg
 * selection cannot publish a half-swap. Throw RecommendationDraftError for these local choices;
 * the server separately rechecks current eligibility/warnings and no persistence occurs here.
 */
export function manualRecommendationRows(workspace: Workspace, rows: ActivityRecommendationDraftRow[], input: ActivityManualRecommendation): ActivityRecommendationRow[] {
    const target = workspace.slots.find(slot => slot.id === input.targetSlotId);
    const participant = workspace.participantOptions.find(person => person.profileId === input.profileId);
    if (!target || !participant) throw new RecommendationDraftError('activity.recommendations.selectParticipant');

    // Match the duplicate guard before constructing any new draft row.
    if (hasPlacement(target.id, input.profileId)) throw new RecommendationDraftError('activity.recommendations.duplicate');
    const result: ActivityRecommendationRow[] = [makeRow(target, input.profileId, participant.label, participant.nameIsFallback)];
    if (input.operation === 'ASSIGN') return result;

    const source = rolelessRecommendationAssignments(workspace, input.profileId).find(assignment => assignment.item.id === input.sourceItemId
        && assignment.item.id !== target.id);
    if (!source) throw new RecommendationDraftError('activity.recommendations.selectSource');
    result[0]!.operation = 'REASSIGN';
    result[0]!.sourceItem = source.item;
    if (input.operation === 'REASSIGN') return result;

    // A swap's second leg is constructed before either leg is published. This
    // prevents a rejected second choice from leaving a half-swap in the draft.
    const outgoing = rolelessRecommendationAssignments(workspace).find(assignment => assignment.item.id === target.id
        && assignment.profile.id === input.swapProfileId);
    if (!outgoing || outgoing.profile.id === input.profileId || hasPlacement(source.item.id, outgoing.profile.id))
        throw new RecommendationDraftError('activity.recommendations.selectSwap');
    const second = makeRow(source.item, outgoing.profile.id, outgoing.profile.name);
    second.operation = 'REASSIGN';
    second.sourceItem = target;
    result.push(second);

    // Construction knows this exact pair. Persist its provenance through the
    // complete review serializer rather than recovering it from slot endpoints.
    result[0]!.swapGroup = second.swapGroup = crypto.randomUUID();
    return result;

    /**
     * Check whether the supplied target/Profile pair already appears in the current proposed rows or committed assignments.
     * Read both enclosing input collections regardless of label or operation kind; return a local
     * duplicate guard without editing either source. This does not independently validate permissions,
     * capacity or the server's latest state, which the eventual application command must still recheck.
     */
    function hasPlacement(itemId: string, profileId: string): boolean {

        // Labels and operation kinds cannot make a duplicate placement eligible.
        return rows.some(row => row.value.item.id === itemId && row.value.profile?.id === profileId)
            || workspace.existingAssignments.some(assignment => assignment.item.id === itemId && assignment.profile.id === profileId);
    }

    /**
     * Create one new local APPROVED manual ASSIGN row for the supplied admitted item and participant identity/name.
     * Preserve optional nameIsFallback exactly, start with null move source and explicit single group,
     * and leave persisted ID/DOM key absent for their actual owners. Callers can then deliberately
     * adapt this newly allocated row to a reassignment/swap without changing the workspace source objects.
     */
    function makeRow(item: ActivityRecommendationRow['item'], id: string, name: string, nameIsFallback?: boolean): ActivityRecommendationRow {
        return {item, profile: {id, name, ...(nameIsFallback === undefined ? {} : {nameIsFallback})},
            sourceItem: null, status: 'APPROVED', operation: 'ASSIGN', manual: true, swapGroup: null};
    }
}

/**
 * Select preview warnings matching this row's target/Profile, operation and move source, or empty for rejected rows.
 * Treat an omitted warning operation as its existing ASSIGN compatibility value and absent sources
 * as null, returning the first matching entry's warnings without another source lookup. Persisted
 * row IDs, group provenance and labels are not this warning key, and returned text grants no assignment authority.
 */
export function recommendationWarnings(row: ActivityRecommendationRow, warnings: Workspace['warnings']) {
    if (row.status === 'REJECTED') return [];

    // Warning ownership follows the exact operation endpoints, not the row's display label or array position.
    return warnings.find(entry => entry.recommendation.itemId === row.item.id && entry.recommendation.profileId === row.profile?.id
        && (entry.recommendation.operation ?? 'ASSIGN') === row.operation
        && (entry.recommendation.sourceItemId ?? null) === (row.sourceItem?.id ?? null))?.warnings ?? [];
}
