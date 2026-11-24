/**
 * Prepares normalized Activity recommendation dispatch and observation through the actual queue and writer.
 * Original Session evidence and current common coordination are rechecked at both asynchronous source
 * reads and final persistence. Computation/cache output carries no authority. The first enqueue owns its
 * immutable callbacks; a later coalesced caller cannot replace them. Canonical counts and diagnostics
 * remain private, and this preparation neither mounts routes nor activates legacy-job migration.
 */

import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {ApiCommandPreparation} from '../../../../types/shared/ApiTypes';
import type {ActivityRecommendationJobResultContract, ActivityRecommendationQueuedContract,
    ActivityRecommendationReviewContract, ActivityRecommendationApplicationContract, MutationResultContract,
    NormalizedActivityRecommendationsContract, NormalizedActivityRecommendationApplyResultContract,
    ActivityRecommendationPreviewContract} from '../../../../types/shared/ApiSchemas';
import type {RecommendationJobExecutionScope, ActivityRecommendationEntryCompletion, PermissionActivityContext, ActivityContentPresentation,
    PermissionActivityRecommendationVisibility, AssignmentWarning, RecommendationGenerationOutcome} from '../../../../types/server/ActivityTypes';
import type {EntityManager} from 'typeorm';

import {ApiProblem} from '../../api/errors';
import {contractValidator} from '../../api/contracts';
import {APIError} from '../../lib/errors';
import {captureFrontendSessionIdentity} from '../../lib/identity/frontendSession';
import {assertProfileReferenceScope} from '../../database/services/UserService';
import {canonicalUuid, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {permissionOperationAllowed, permissionReadAllows, readPermissionSourceContext} from '../../permissions/reading/reading';
import {loadPermissionEventInformationSource} from '../../event/reading/reading';
import {preparePermissionActivityContent} from '../reading/reading';
import {presentActivityRecommendationJob, presentActivityRecommendationSlot, presentActivityRecommendationWarnings} from '../reading/presentation';
import {getRecommendationProfileIds} from '../../database/services/ActivityRecommendationService';
import {
    buildPlanRecommendationContext, getAutoRecommendationJob, queueAutoGenerateRecommendations,
    saveGeneratedRecommendations, saveReviewedRecommendations, recommendationContext, generateAndSaveRecommendations,
} from '../allocation/autoAssignment';
import {getRecommendations, loadRecommendationReview, preserveRecommendationHistory,
    applyRecommendationReview, previewRecommendationReview} from '../recommendations/recommendations';
import {withPermissionActivityAction} from './authority';

/**
 * Reuse the actual Activity/embedded Event protected-information projection before selecting canonical recommendation output.
 * Local roster Read, saved-slot counterparts and own identity retain their exact source scopes. Event-only
 * candidates require their actual independent Event information basis. Attendance never creates another
 * visible person. Sibling warning details use the same current normalized reader and exact person/slot basis;
 * malformed source evidence rejects the whole output rather than becoming a hidden or empty roster.
 */
export async function recommendationVisibility(manager: EntityManager, context: PermissionActivityContext,
    source?: ActivityContentPresentation): Promise<PermissionActivityRecommendationVisibility> {
    const prepared = source ?? await preparePermissionActivityContent(manager, context.read);
    const global = new Set(prepared.content.participants.rows.map(row => uuidKey(row.profileId)));
    const bySlot = new Map(prepared.content.slots.map(slot => [uuidKey(slot.id),
        new Set(slot.participants.rows.map(row => uuidKey(row.profileId)))]));
    const event = context.plan.eventId ? await loadPermissionEventInformationSource(manager, context.plan.eventId, context.read.recipient) : null;
    let limited = !permissionReadAllows(context.read, {capability: 'participants.read', responsibility: 'use'})
        || Boolean(event && (!event.access.participants || !event.access.attendance));

    /** Own identity is source-independent; other candidates must already occur in an actually admitted local/Event source projection. */
    function mayDisplay(profileId: string | null | undefined, slotId?: string | null): boolean {
        if (!profileId) return false;
        const id = uuidKey(profileId);
        if (sameUuid(profileId, context.read.recipient.profileId) || global.has(id)) return true;
        if (slotId) return bySlot.get(uuidKey(slotId))?.has(id) === true;
        return [...bySlot.values()].some(people => people.has(id));
    }

    /** Standalone attendance has no protected Event source; linked attendance uses its actual independent flag or own-row exception. */
    function mayDisplayAttendance(profileId: string | null | undefined): boolean {
        return !event || event.access.attendance || sameUuid(profileId, context.read.recipient.profileId);
    }
    const siblings = new Map<string, Promise<PermissionActivityRecommendationVisibility | null>>();

    /** Resolve an actual referenced sibling once on this snapshot, retaining unavailable-source failures and only concealing deliberate entry denial/absence. */
    async function sibling(planId: string): Promise<PermissionActivityRecommendationVisibility | null> {
        const id = uuidKey(planId);
        if (!siblings.has(id)) siblings.set(id, (async () => {

            // Resolve ordinary sibling entry and its own person projection on this same snapshot before any warning detail can escape.
            try {
                const read = await readPermissionSourceContext(manager, {resourceType: 'activity', resourceId: planId}, context.read.recipient);
                const source = await preparePermissionActivityContent(manager, read);
                return recommendationVisibility(manager, {...context, read, plan: source.source.plan}, source);
            } catch (error) {
                if (error instanceof APIError && [403, 404].includes(error.status)) return null;
                throw error;
            }
        })());
        return siblings.get(id)!;
    }
    return {mayDisplay, mayDisplayAttendance, informationLimited: () => limited,

        /** Keep one already-computed generic overlap conclusion while selecting only actual visible subject/detail evidence; no per-hidden-conflict placeholders/counts exist. */
        async projectWarnings(results) {
            const projected = [];
            for (const result of results) {
                const row = result.recommendation;
                if (!mayDisplay(row.profileId, row.itemId) || row.sourceItemId && !mayDisplay(row.profileId, row.sourceItemId)) {
                    limited = true;
                    continue;
                }
                const warnings: AssignmentWarning[] = [];
                for (const warning of result.warnings) {
                    if (['outside_attendance', 'arrival_day', 'departure_day', 'arrival_time_restricted', 'departure_time_restricted'].includes(warning.type)
                        && !mayDisplayAttendance(row.profileId)) { limited = true; continue; }
                    if (warning.type === 'ineligible_participant' && event && !event.access.participants
                        && !sameUuid(row.profileId, context.read.recipient.profileId)) { limited = true; continue; }
                    if (warning.type !== 'overlap') { warnings.push({...warning}); continue; }
                    const details = [];
                    for (const detail of warning.overlapDetails ?? []) {
                        if (!detail.planId || sameUuid(detail.planId, context.plan.id)) {
                            if (mayDisplay(row.profileId, detail.id)) details.push({...detail});
                            else limited = true;
                        } else if ((await sibling(detail.planId))?.mayDisplay(row.profileId, detail.id)) details.push({...detail});
                        else limited = true;
                    }
                    warnings.push({type: 'overlap', ...(warning.confirmable !== undefined ? {confirmable: warning.confirmable} : {}),
                        ...(warning.requiredPriority !== undefined ? {requiredPriority: warning.requiredPriority} : {}),
                        conflicts: details.map(detail => detail.id), overlapDetails: details,
                        ...(warning.overlapTarget && mayDisplay(row.profileId, warning.overlapTarget.id)
                            ? {overlapTarget: {...warning.overlapTarget}} : {})});
                }
                projected.push({recommendation: {...row}, warnings});
            }
            return projected;
        },
    };
}

/** Prepare complete canonical workspace inputs and optional maintenance on the existing held manager before any process publication. */
async function prepareRecommendationWorkspace(manager: EntityManager, context: PermissionActivityContext, maintain: boolean) {
    if (!permissionOperationAllowed(context.read, 'assignments.others.manage')) throw new ApiProblem('FORBIDDEN');
    const visible = await recommendationVisibility(manager, context);
    const source = await getRecommendations(context.plan.id, undefined, maintain, true, {manager, presentWarnings: visible.projectWarnings});
    const recommendations = source.recommendations.filter(row => visible.mayDisplay(row.profile.id, row.item.id)
        && (!row.sourceItem || visible.mayDisplay(row.profile.id, row.sourceItem.id)));
    const view = {recommendations: recommendations.map(row => ({id: row.id,
        item: presentActivityRecommendationSlot(row.item),
        profile: {id: row.profile.id, name: row.profile.name}, sourceItem: row.sourceItem ? presentActivityRecommendationSlot(row.sourceItem) : null,
        status: row.status, operation: row.operation, manual: row.manual,
        ...(row.pairingKnown ? {swapGroup: row.swapGroup ?? null} : {})})),
        participantOptions: source.participantOptions.filter(row => visible.mayDisplay(row.profileId)).map(row => {
            const {arrivalDate, departureDate, ...person} = row;
            return {...person, ...(visible.mayDisplayAttendance(row.profileId) ? {arrivalDate, departureDate} : {})};
        }), slots: source.slots.map(presentActivityRecommendationSlot),
        existingAssignments: source.existingAssignments.filter(row => visible.mayDisplay(row.profile.id, row.item.id))
            .map(row => ({...row, item: presentActivityRecommendationSlot(row.item)})),
        warnings: presentActivityRecommendationWarnings(source.warnings),
        autoGenerationJob: source.autoGenerationJob ? presentActivityRecommendationJob(source.autoGenerationJob, false) : null};
    const response: NormalizedActivityRecommendationsContract = {view,
        completeReview: recommendations.length === source.recommendations.length,
        disclosure: visible.informationLimited() ? 'limited' : 'complete'};
    return {response, generationRequested: source.generationRequested === true};
}

/** Read canonical recovery sources once under the actual guard, then publish only the independently admitted information subset without maintenance or dispatch. */
export function readPermissionActivityRecommendations(planId: string, input: ApiSessionAdmissionEvidence): Promise<NormalizedActivityRecommendationsContract> {
    return withPermissionActivityAction(planId, input, async (manager, context) => {
        return (await prepareRecommendationWorkspace(manager, context, false)).response;
    });
}

/** Compute the full submitted collision model/digest before information projection, with no review, assignment, queue or target Profile write. */
export function previewPermissionActivityRecommendations(planId: string, input: ActivityRecommendationReviewContract,
    session: ApiSessionAdmissionEvidence): Promise<ActivityRecommendationPreviewContract> {
    const body = {...input, recommendations: Array.isArray(input?.recommendations)
        ? input.recommendations.map(row => ({...row})) : input?.recommendations};
    if (!contractValidator('ActivityRecommendationReview')(body)) throw new ApiProblem('VALIDATION_FAILED');
    return withPermissionActivityAction(planId, session, async (manager, context) => {
        if (!permissionOperationAllowed(context.read, 'assignments.others.manage')) throw new ApiProblem('FORBIDDEN');
        const visible = await recommendationVisibility(manager, context);
        const result = await previewRecommendationReview(context.plan.id, body, manager, undefined, {presentWarnings: visible.projectWarnings});
        return {warnings: presentActivityRecommendationWarnings(result.warnings),
            ...(result.overlapConfirmation ? {overlapConfirmation: result.overlapConfirmation} : {})};
    });
}

/**
 * Bind original immutable Session evidence to actual asynchronous calculation reads and persistence.
 * The invocation supplies only its real outer transaction's completion evidence; successful commit grants
 * nothing. Both reads and the writer reenter the same current Session/actor/Event graph owner, and every
 * generated Profile FK is declared before root locks then checked against that actual held reference scope.
 */
function recommendationExecutionScope(evidence: ApiSessionAdmissionEvidence,
    completion: ActivityRecommendationEntryCompletion): RecommendationJobExecutionScope {

    /** Wait outside the entry transaction; failed response preparation/commit refuses before source reads or writes. */
    async function requireEntryCommit(): Promise<void> {
        if (!(await completion())) throw new APIError('Activity dispatch did not commit', {reason: 'activity-context-changed'}, 409);
    }
    return Object.freeze({

        /** Read complete registration-plus-committed inputs after fresh original Session/common coordination admission. */
        async loadContext(resourceId) {
            await requireEntryCommit();
            return withPermissionActivityAction(resourceId, evidence, async (manager, context) => {
                if (!permissionOperationAllowed(context.read, 'assignments.others.manage')) throw new ApiProblem('FORBIDDEN');
                const value = await buildPlanRecommendationContext(context.plan.id, undefined, manager, 'registered-and-committed');
                if (value.plan.assignmentMode === 'FREE') throw new APIError('Automatic recommendations are disabled in free assignment mode', {}, 409);
                return value;
            });
        },

        /** Recheck current actor/grants and exact generated FK scope before the existing same-manager freshness writer. */
        async persist(resourceId, recommendations, expected) {
            await requireEntryCommit();
            const rows = recommendations.map(row => ({...row}));
            const references = rows.map(row => canonicalUuid(row.profileId));
            await withPermissionActivityAction(resourceId, evidence, async (manager, context) => {
                if (!permissionOperationAllowed(context.read, 'assignments.others.manage')) throw new ApiProblem('FORBIDDEN');
                assertProfileReferenceScope(manager, references);
                await saveGeneratedRecommendations(context.plan.id, rows, expected, manager, 'registered-and-committed');
            }, references);
        },
    });
}

/**
 * Dispatch useful generation under current Session/Read/common coordination before any process publication.
 * A job waits for the actual entry transaction outcome, then independently rechecks its first enqueue's
 * immutable scope at both source reads and final persistence. A coalesced caller cannot replace that scope.
 * Synchronous reply preparation runs in the coordinator before any new process record becomes observable.
 */
export function queuePermissionActivityRecommendations(planId: string, input: ApiSessionAdmissionEvidence,
    prepare?: ApiCommandPreparation<ActivityRecommendationQueuedContract>): Promise<ActivityRecommendationQueuedContract> {
    const id = canonicalUuid(planId);
    const evidence = Object.freeze({...input, identity: captureFrontendSessionIdentity(input.identity)});
    let committed!: Promise<boolean>;
    const scope = recommendationExecutionScope(evidence, () => committed);
    const transaction = withPermissionActivityAction(id, evidence, async (manager, context) => {

        // This held current grant admits dispatch only; the first callback scope still rechecks authority after actual entry commit.
        if (!permissionOperationAllowed(context.read, 'assignments.others.manage')) throw new ApiProblem('FORBIDDEN');
        let result!: ActivityRecommendationQueuedContract;
        await queueAutoGenerateRecommendations(context.plan.id, manager, scope, receipt => {
            result = {job: presentActivityRecommendationJob(receipt.job, false), coalesced: receipt.coalesced};
            prepare?.(result);
        });
        return result;
    });

    // Resolve from the actual outer transaction on both paths. The transaction itself never awaits its job.
    committed = transaction.then(() => true, () => false);
    return transaction;
}

/**
 * Deliberately enter the workspace through the existing maintenance rules on the held current graph.
 * Complete canonical warnings and independently qualified human projection precede optional automatic
 * dispatch. The coordinator prepares the full response before publishing a job; its original Session
 * callback scope then waits for actual transaction success and rechecks every asynchronous read/write.
 */
export function enterPermissionActivityRecommendations(planId: string, input: ApiSessionAdmissionEvidence,
    prepare?: ApiCommandPreparation<NormalizedActivityRecommendationsContract>): Promise<NormalizedActivityRecommendationsContract> {
    const evidence = Object.freeze({...input, identity: captureFrontendSessionIdentity(input.identity)});
    let committed!: Promise<boolean>;
    const scope = recommendationExecutionScope(evidence, () => committed);
    const transaction = withPermissionActivityAction(planId, evidence, async (manager, context) => {

        // Prepare canonical maintenance and protected output before deciding whether this entry publishes a new calculation.
        const prepared = await prepareRecommendationWorkspace(manager, context, true);
        let result = prepared.response;
        if (prepared.generationRequested) {
            await queueAutoGenerateRecommendations(context.plan.id, manager, scope, receipt => {
                result = {...prepared.response, view: {...prepared.response.view,
                    autoGenerationJob: presentActivityRecommendationJob(receipt.job, false)}};
                prepare?.(result);
            });
        } else prepare?.(result);
        return result;
    });
    committed = transaction.then(() => true, () => false);
    return transaction;
}

/**
 * Apply current complete review through the existing batch owner under original Session/common coordination.
 * Declare only actual potential Profile-FK writes before Event/root locks; all current final references are
 * checked before replacement/additions. Complete collision acknowledgement remains authoritative even when
 * human detail is withheld. Prepare every finite minimal receipt before commit, then independently refresh
 * suggestions using fresh captured admission. Refresh failure preserves known committed application and never
 * replays assignments, performs mutable response reconstruction or rejects the committed operation.
 */
export async function applyPermissionActivityRecommendations(planId: string, input: ActivityRecommendationApplicationContract | undefined,
    session: ApiSessionAdmissionEvidence, prepare?: ApiCommandPreparation<NormalizedActivityRecommendationApplyResultContract>): Promise<NormalizedActivityRecommendationApplyResultContract> {
    const id = canonicalUuid(planId);
    const evidence = Object.freeze({...session, identity: captureFrontendSessionIdentity(session.identity)});
    const body = input === undefined ? undefined : {...input, recommendations: Array.isArray(input?.recommendations)
        ? input.recommendations.map(row => ({...row})) : input?.recommendations};
    if (body !== undefined && !contractValidator('ActivityRecommendationApplication')(body)) throw new ApiProblem('VALIDATION_FAILED');
    const references = [...(body?.recommendations.map(row => canonicalUuid(row.profileId)) ?? []),
        ...await getRecommendationProfileIds(id, body ? 'retained-history' : 'assignment-additions')];
    let committed!: Promise<boolean>;
    const scope = recommendationExecutionScope(evidence, () => committed);
    const transaction = withPermissionActivityAction(id, evidence, async (manager, context) => {

        // Complete current coordination and canonical warning acknowledgement precede the existing manager-bound batch writer.
        if (!permissionOperationAllowed(context.read, 'assignments.others.manage')) throw new ApiProblem('FORBIDDEN');
        const visibility = await recommendationVisibility(manager, context);
        const result = await applyRecommendationReview(context.plan.id, body, manager, undefined, {
            presentWarnings: visibility.projectWarnings,
            requireProfileReferences: ids => { assertProfileReferenceScope(manager, ids); },
        });
        const {applied, skipped, warnings: permittedWarnings} = result.summary;
        const changed = applied > 0 || body !== undefined;
        const warnings = presentActivityRecommendationWarnings(permittedWarnings);
        const feedback = {...(!visibility.informationLimited() ? {applied, skipped} : {}),
            ...(warnings.length ? {warnings} : {})};
        const outcomes: Record<RecommendationGenerationOutcome, NormalizedActivityRecommendationApplyResultContract> = {
            'not-required': {changed, generationOutcome: 'not-required', ...feedback},
            complete: {changed, generationOutcome: 'complete', ...feedback},
            failed: {changed, generationOutcome: 'failed', ...feedback},
        };
        for (const outcome of Object.values(outcomes)) prepare?.(outcome);
        return {...result, outcomes};
    }, references);
    committed = transaction.then(() => true, () => false);
    const result = await transaction;
    let outcome: RecommendationGenerationOutcome = 'not-required';
    if (result.regenerate) {
        try {
            await generateAndSaveRecommendations(result.physicalPlanId, [], scope);
            outcome = 'complete';
        } catch (error) {
            outcome = 'failed';
            console.error('[activity] Suggestion refresh failed after committed application:', error);
        }
    }
    return result.outcomes[outcome];
}

/** Observe only a plan-scoped job under fresh Session/Read/common coordination, without dispatch or canonical result disclosure. */
export function readPermissionActivityRecommendationJob(planId: string, jobId: string,
    input: ApiSessionAdmissionEvidence): Promise<ActivityRecommendationJobResultContract> {
    const job = canonicalUuid(jobId);
    return withPermissionActivityAction(planId, input, async (_manager, context) => {
        if (!permissionOperationAllowed(context.read, 'assignments.others.manage')) throw new ApiProblem('FORBIDDEN');
        return {job: presentActivityRecommendationJob((await getAutoRecommendationJob(context.plan.id, job)).job, false)};
    });
}

/**
 * Save one complete submitted review using existing provenance reconciliation and retained-history rules.
 * Detach the generated request before waiting. Discover only existing exact-plan Profile FK references,
 * declare submitted and potentially retained references before Event/graph locks, then resolve the actual
 * final write set under current Session/common coordination and refuse movement rather than taking late locks.
 * Validation uses current Event registrations plus committed local assignees without a recipient self-action gate.
 */
export async function savePermissionActivityRecommendationReview(planId: string, input: ActivityRecommendationReviewContract,
    session: ApiSessionAdmissionEvidence, prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    const id = canonicalUuid(planId);
    const evidence = Object.freeze({...session, identity: captureFrontendSessionIdentity(session.identity)});
    const body = {...input, recommendations: Array.isArray(input?.recommendations)
        ? input.recommendations.map(row => ({...row})) : input?.recommendations};
    if (!contractValidator('ActivityRecommendationReview')(body)) throw new ApiProblem('VALIDATION_FAILED');
    const references = [...body.recommendations.map(row => canonicalUuid(row.profileId)), ...await getRecommendationProfileIds(id, 'retained-history')];
    return withPermissionActivityAction(id, evidence, async (manager, context) => {

        // Reconcile the whole current review before verifying every actual saved FK against the predeclared identity scope.
        if (!permissionOperationAllowed(context.read, 'assignments.others.manage')) throw new ApiProblem('FORBIDDEN');
        const {existing, reviewed} = await loadRecommendationReview(context.plan.id, body, manager, context.plan, 'registered-and-committed');
        const final = preserveRecommendationHistory(existing, reviewed);
        assertProfileReferenceScope(manager, final.map(row => canonicalUuid(row.profileId)));
        await saveReviewedRecommendations(context.plan.id, final, recommendationContext(context.plan), manager);
        const result = {changed: true};
        prepare?.(result);
        return result;
    }, references);
}
