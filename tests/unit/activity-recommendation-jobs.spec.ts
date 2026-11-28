/**
 * Checks Activity recommendation coordination using controlled source, execution and persistence callbacks.
 * Cases isolate exact generic keys versus UUID-normalized feature entry, same-plan coalescing, serialized work, result
 * reuse, stale input and explicit invalidation.
 * Manually settled promises expose replacement-job and lock-wait continuations without saving recommendations or
 * claiming real database locking.
 * The business-boundary case holds scheduled draining and restores its timers/spies; pure coordinator cases await
 * their terminal or held persistence lifetime.
 */

import type {TestVoidCallback} from '../../src/types/tests/TestTypes';
import type {AutoAssignmentContext, RecommendationJobView} from '../../src/types/server/ActivityTypes';
import {describe, expect, it, vi} from 'vitest';

import {RecommendationJobCoordinator} from '../../src/backend/modules/activity/recommendations/recommendationJobs';
import {fingerprintRecommendationContext} from '../../src/backend/modules/activity/recommendations/recommendationFingerprint';
import {APIError} from '../../src/backend/modules/lib/errors';
import {createAutoAssignmentContext} from '../factories/activityAutoAssignmentFactory';
import {
    getAutoRecommendationJob, invalidateEventContext, queueAutoGenerateRecommendations,
} from '../../src/backend/modules/activity/allocation/autoAssignment';
import * as activityService from '../../src/backend/modules/database/services/activity/ActivityService';
import * as requirementService from '../../src/backend/modules/database/services/activity/ActivityRequirementService';
import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';

/**
 * Build the existing small scalar allocation scene as coordinator input without loading plan relations or saving data.
 * The consuming cases control callbacks and change selected fields to isolate fingerprints, stale state and job
 * ownership.
 * The type adaptation adds no admission, scheduler execution or persisted recommendation evidence.
 */
function createJobContext(): AutoAssignmentContext {
    return createAutoAssignmentContext() as unknown as AutoAssignmentContext;
}

/**
 * Poll one coordinator-owned job until its actual status is COMPLETE, FAILED or STALE.
 * The coordinator and exact job ID select the observed record; short yielded turns allow its existing scheduled
 * continuation to run.
 * A bounded missing-terminal result throws without changing status, cancelling work or replacing the framework's test
 * timeout.
 */
async function waitForTerminalJob(
    coordinator: RecommendationJobCoordinator,
    jobId: string,
): Promise<RecommendationJobView> {
    for (let attempt = 0; attempt < 100; attempt += 1) {
        const job = coordinator.get(jobId);
        if (job && ['COMPLETE', 'FAILED', 'STALE'].includes(job.status)) return job;
        await new Promise<void>((resolve) => setTimeout(resolve, 1));
    }
    throw new Error('Recommendation job did not finish');
}

/**
 * Exercise real coordinator scheduling/current-job guards with controlled source, execution and persistence
 * callbacks; no SQL locking is claimed.
 */
describe('activity recommendation job coordination', () => {

    /** A failed reply cannot publish a job, and another coalesced actor cannot replace the first entry's callback scope. */
    it('prepares before queue publication and retains the first immutable execution callbacks when work coalesces', async () => {
        const context = createJobContext();
        const legacyRead = vi.fn(async () => context);
        const legacyWrite = vi.fn(async () => {});
        const firstRead = vi.fn(async () => context);
        const firstWrite = vi.fn(async () => {});
        const laterRead = vi.fn(async () => context);
        const laterWrite = vi.fn(async () => {});
        const coordinator = new RecommendationJobCoordinator({loadContext: legacyRead, persist: legacyWrite, execute: async () => []});
        vi.useFakeTimers({toFake: ['setImmediate']});
        try {
            expect(() => coordinator.enqueue('plan', {loadContext: firstRead, persist: firstWrite},
                () => { throw new Error('Reply rejected'); })).toThrow('Reply rejected');
            const first = coordinator.enqueue('plan', {loadContext: firstRead, persist: firstWrite});
            expect(first.coalesced).toBe(false);
            expect(() => coordinator.enqueue('plan', {loadContext: laterRead, persist: laterWrite},
                () => { throw new Error('Coalesced reply rejected'); })).toThrow('Coalesced reply rejected');
            const later = coordinator.enqueue('plan', {loadContext: laterRead, persist: laterWrite});
            expect(later).toMatchObject({coalesced: true, job: {id: first.job.id}});
            expect(firstRead).not.toHaveBeenCalled();
            await vi.runAllTimersAsync();
            expect(coordinator.get(first.job.id)).toMatchObject({status: 'COMPLETE', recommendationCount: 0});
            expect(firstRead).toHaveBeenCalledTimes(2);
            expect(firstWrite).toHaveBeenCalledTimes(1);
            expect(laterRead).not.toHaveBeenCalled();
            expect(laterWrite).not.toHaveBeenCalled();
            expect(legacyRead).not.toHaveBeenCalled();
            expect(legacyWrite).not.toHaveBeenCalled();
            expect(coordinator.get(first.job.id)).not.toHaveProperty('executionScope');
        } finally { vi.useRealTimers(); }
    });

    /** A current callback refusal after calculation is still decisive even when a later caller supplied a permissive scope. */
    it('refuses asynchronous persistence when the first execution scope no longer admits its current read', async () => {
        const context = createJobContext();
        let reads = 0;
        const persist = vi.fn(async () => {});
        const coordinator = new RecommendationJobCoordinator({loadContext: async () => context, persist, execute: async () => []});
        vi.useFakeTimers({toFake: ['setImmediate']});
        try {
            const queued = coordinator.enqueue('plan', {loadContext: async () => {
                if (++reads === 2) throw new APIError('Current authority refused', {}, 403);
                return context;
            }, persist});
            coordinator.enqueue('plan', {loadContext: async () => context, persist});
            await vi.runAllTimersAsync();
            expect(coordinator.get(queued.job.id)).toMatchObject({status: 'FAILED'});
            expect(reads).toBe(2);
            expect(persist).not.toHaveBeenCalled();
        } finally { vi.useRealTimers(); }
    });

    /**
     * Hold scheduled draining while real business entry coalesces UUID aliases, confines job lookup to its plan
     * and marks invalidated work stale.
     */
    it('canonicalizes plan and job references at the business boundary while the generic coordinator remains exact-keyed', async () => {
        const id = 'ABCD1234-ABCD-4ABC-8ABC-ABCDEF123456';
        const context = createJobContext();
        const plan = Object.assign(new ActivityPlan(), context.plan, {id, assignmentMode: 'REQUIRED'});
        const readPlan = vi.spyOn(activityService, 'getActivityPlanById').mockResolvedValue(plan);
        const readConfiguration = vi.spyOn(requirementService, 'getRequirementConfiguration').mockResolvedValue({
            plan, overrides: [], roleRequirements: [], stayRequirements: context.stayRequirements,
        });

        // Hold the scheduled drain so this case tests business admission, keying
        // and invalidation without entering a persistence operation or opening a DB.
        vi.useFakeTimers({toFake: ['setImmediate']});
        try {
            const first = await queueAutoGenerateRecommendations(id);
            const alias = await queueAutoGenerateRecommendations(id.toLowerCase());
            expect(alias).toMatchObject({coalesced: true, job: {id: first.job.id}});
            expect((await getAutoRecommendationJob(id, first.job.id.toUpperCase())).job.id).toBe(first.job.id);
            await expect(getAutoRecommendationJob('BCDE1234-ABCD-4ABC-8ABC-ABCDEF123456', first.job.id)).rejects.toMatchObject({status: 404});
            invalidateEventContext(id.toLowerCase());
            expect(await getAutoRecommendationJob(id, first.job.id)).toMatchObject({job: {status: 'STALE'}});
        } finally {
            invalidateEventContext(id);
            await vi.runAllTimersAsync();
            vi.useRealTimers();
            readPlan.mockRestore();
            readConfiguration.mockRestore();
        }
    });

    /**
     * Change only the supplied Event relationship and require a different fingerprint despite identical
     * scheduling inputs.
     */
    it('distinguishes event identity even when every scheduling input is otherwise unchanged', () => {
        const original = createJobContext();
        original.plan.eventId = 'event-a';
        const moved = {...original, plan: {...original.plan, eventId: 'event-b'}};
        expect(fingerprintRecommendationContext(original)).not.toBe(fingerprintRecommendationContext(moved));
    });

    /**
     * Observe one shared execution across coalesced/queued plans and cached reuse, while requiring actual
     * ordered persistence callbacks for all three jobs.
     */
    it('coalesces a plan, serializes different plans, and reuses a matching cached result', async () => {

        // Protects limited webspaces from duplicate CPU work during bursts of concurrent requests.
        let activeExecutions = 0;
        let maximumActiveExecutions = 0;
        let executionCount = 0;
        const persistedPlans: string[] = [];
        let markStarted!: TestVoidCallback;
        const started = new Promise<void>(resolve => { markStarted = resolve; });
        let releaseExecution!: TestVoidCallback;
        const execution = new Promise<void>(resolve => { releaseExecution = resolve; });
        let markFirstBatch!: TestVoidCallback;
        const firstBatch = new Promise<void>(resolve => { markFirstBatch = resolve; });
        let markCached!: TestVoidCallback;
        const cachedWrite = new Promise<void>(resolve => { markCached = resolve; });
        const coordinator = new RecommendationJobCoordinator({

            /**
             * Supply identical fresh scalar scheduling input for separately keyed plan jobs.
             * The real coordinator owns key coalescing, fingerprint-based result reuse and serialization across those
             * inputs.
             * No ORM context load, assignment calculation or saved recommendation is performed here.
             */
            loadContext: async () => createJobContext(),

            /**
             * Count the actual coordinator's execution handoff and record concurrent execution depth.
             * Signal that calculation started, await the manually released execution gate, then return one explicit
             * recommendation fixture.
             * The real coordinator must prevent overlapping calculations and decide whether later jobs reuse the
             * result.
             */
            execute: async () => {
                executionCount += 1;
                activeExecutions += 1;
                maximumActiveExecutions = Math.max(maximumActiveExecutions, activeExecutions);
                markStarted();
                await execution;
                activeExecutions -= 1;
                return [{itemId: 'slot-a', profileId: '00000000-0000-4000-8000-000000000001'}];
            },

            /**
             * Record each plan ID delivered to the controlled persistence boundary in actual call order.
             * Release the first-batch and cached-write gates at their declared counts so the case can await those real
             * continuations.
             * This observer stores no recommendation and computes no coordinator completion or cache decision.
             */
            persist: async (planId) => {
                persistedPlans.push(planId);
                if (persistedPlans.length === 2) markFirstBatch();
                if (persistedPlans.length === 3) markCached();
            },
        });

        const first = coordinator.enqueue('plan-a');
        const duplicate = coordinator.enqueue('plan-a');
        const other = coordinator.enqueue('plan-b');
        expect(duplicate).toMatchObject({coalesced: true, job: {id: first.job.id}});

        await started;
        try {
            expect(activeExecutions).toBe(1);
            expect(coordinator.get(other.job.id)?.status).toBe('QUEUED');
        } finally {
            releaseExecution();
            await firstBatch;

            // Actual scheduled draining finishes its continuation after the
            // supplied persist callback resolves, before the next immediate.
            await new Promise<void>(resolve => setImmediate(resolve));
        }
        expect(coordinator.get(first.job.id)?.status).toBe('COMPLETE');
        expect(coordinator.get(other.job.id)?.status).toBe('COMPLETE');
        const cached = coordinator.enqueue('plan-a');
        await cachedWrite;
        await new Promise<void>(resolve => setImmediate(resolve));
        expect(coordinator.get(cached.job.id)?.status).toBe('COMPLETE');

        expect(maximumActiveExecutions).toBe(1);
        expect(executionCount).toBe(1);
        expect(persistedPlans).toEqual(['plan-a', 'plan-b', 'plan-a']);
    });

    /**
     * Change the loaded overfill flag after initial capture, require STALE and prove the controlled persistence
     * callback was never invoked.
     */
    it('marks changed input stale and does not overwrite pending recommendations', async () => {

        // Protects administrator edits made while a worker is calculating recommendations.
        let loadCount = 0;
        let persisted = false;
        const coordinator = new RecommendationJobCoordinator({

            /**
             * Return fresh scalar input while changing the overfill flag on every load after the first.
             * The actual coordinator must compare its captured calculation fingerprint with this later source state.
             * This fixture introduces no SQL lock or persistence operation and does not set a job status directly.
             */
            loadContext: async () => {
                loadCount += 1;
                const context = createJobContext();
                if (loadCount > 1) context.plan.allowOverfillAfterFull = true;
                return context;
            },

            /**
             * Return an empty controlled calculation result for the changing-input case.
             * The actual coordinator must still revalidate source state before attempting persistence.
             * No allocation algorithm or job-status transition is implemented by this boundary.
             */
            execute: async () => [],

            /**
             * Mark whether the changing-input job improperly reaches persistence.
             * The surrounding case requires this callback never to run after its fingerprint becomes stale.
             * Even if invoked, it writes only the local observation flag and saves no recommendations.
             */
            persist: async () => {
                persisted = true;
            },
        });

        const queued = coordinator.enqueue('changing-plan');
        const result = await waitForTerminalJob(coordinator, queued.job.id);

        expect(result.status).toBe('STALE');
        expect(persisted).toBe(false);
    });

    /**
     * Hold a running calculation, invalidate it and enqueue a fresh job, then require one replacement
     * persistence handoff after release.
     */
    it('invalidates running work and lets its replacement complete without clearing the new job', async () => {
        let releaseCalculation!: TestVoidCallback;
        let startedCalculation!: TestVoidCallback;
        const started = new Promise<void>(

            /**
             * Capture the completion signal for this case's first controlled calculation starting.
             * The execution callback invokes it before waiting so invalidation occurs at an observed running-job boundary.
             * Promise construction itself schedules no job or allocation work.
             */
            function captureStarted(resolve) { startedCalculation = resolve; });
        const release = new Promise<void>(

            /**
             * Capture the manual release callback for the first calculation's held promise.
             * The case releases it only after invalidating that job and queuing its replacement.
             * This gate changes neither coordinator ownership nor saved recommendation state on its own.
             */
            function captureRelease(resolve) { releaseCalculation = resolve; });
        let executions = 0;
        let writes = 0;
        const coordinator = new RecommendationJobCoordinator({
            loadContext:

                /**
                 * Supply the same fresh scalar input to the invalidated job and its replacement.
                 * Keep source loading deterministic so the case isolates job-generation ownership rather than a
                 * fingerprint change.
                 * No database context or permission evidence is loaded by this callback.
                 */
                async function loadContext() { return createJobContext(); },
            execute:

                /**
                 * Count actual calculation handoffs and hold only the first execution behind the explicit release gate.
                 * Signal that first start before awaiting, then return an empty controlled result for either execution.
                 * The real coordinator owns invalidation, replacement and whether the retired continuation may persist.
                 */
                async function execute() {
                    executions += 1;
                    if (executions === 1) {
                        startedCalculation();
                        await release;
                    }
                    return [];
                },
            persist:

                /**
                 * Count the replacement scenario's actual persistence handoffs.
                 * The case requires exactly one handoff after invalidating the first running job.
                 * This observer performs no write or status update and cannot make the replacement complete by itself.
                 */
                async function persist() { writes += 1; },
        });
        const first = coordinator.enqueue('moved-plan');

        // Retire the first generation only after its controlled execution starts, then release its continuation into a queued replacement.
        await started;
        coordinator.invalidate('moved-plan');
        const replacement = coordinator.enqueue('moved-plan');
        expect(replacement.coalesced).toBe(false);
        expect(coordinator.get(first.job.id)?.status).toBe('STALE');
        releaseCalculation();
        expect((await waitForTerminalJob(coordinator, replacement.job.id)).status).toBe('COMPLETE');
        expect(writes).toBe(1);
    });

    /**
     * Inspect captured Event/date/current-job evidence at controlled persistence and require the actual
     * classified context-conflict error to produce STALE.
     */
    it('sends the calculation relationship to persistence and reports a locked-context conflict as stale', async () => {
        const context = createJobContext();
        context.plan.eventId = 'old-event';
        const coordinator = new RecommendationJobCoordinator({
            loadContext:

                /**
                 * Return the controlled calculation context with its original Event relationship.
                 * The real coordinator captures that relationship and date basis before invoking its persistence boundary.
                 * This callback supplies no lock, transfer operation or alternative source state.
                 */
                async function loadContext() { return context; },
            execute:

                /**
                 * Return an empty calculation result while preserving the original relationship-context scenario.
                 * The coordinator must still forward its captured Event/date/current-job basis to persistence.
                 * No relationship admission or job status is calculated in this stub.
                 */
                async function execute() { return []; },
            persist:

                /**
                 * Inspect the actual Event/date/current-job basis passed to controlled persistence.
                 * Require the captured relationship and a still-current guard, then throw the real classified Activity
                 * context-conflict error.
                 * The coordinator must map that refusal to stale; this fixture acquires no lock and writes no
                 * recommendation.
                 */
                async function persist(_planId, _recommendations, expected) {
                    expect(expected).toMatchObject({eventId: 'old-event', startDate: context.plan.startDate, endDate: context.plan.endDate});
                    expect(expected.isCurrent?.()).toBe(true);
                    throw new APIError('Activity plan context changed', {reason: 'activity-context-changed'}, 409);
                },
        });
        const queued = coordinator.enqueue('concurrently-moved-plan');
        expect((await waitForTerminalJob(coordinator, queued.job.id)).status).toBe('STALE');
    });

    /**
     * Invalidate after observed persistence entry, then release its simulated wait and require the captured
     * current-job guard to be false.
     */
    it('revokes the persistence guard when a job is invalidated while waiting for its plan lock', async () => {
        let reportWaiting!: TestVoidCallback;
        let releaseWrite!: TestVoidCallback;
        const waiting = new Promise<void>(

            /**
             * Capture the signal for reaching this case's controlled persistence wait.
             * The persistence callback invokes it before blocking so the case can invalidate an observed pending write.
             * The promise supplies coordination only and proves no physical database lock.
             */
            function captureWaiting(resolve) { reportWaiting = resolve; });
        const release = new Promise<void>(

            /**
             * Capture the manual release for the held persistence continuation.
             * The case releases it after invalidation, allowing the actual captured current-job guard to be inspected
             * afterward.
             * The gate performs no write, status transition or automatic replay.
             */
            function captureRelease(resolve) { releaseWrite = resolve; });
        let checkedGuard = false;
        const coordinator = new RecommendationJobCoordinator({
            loadContext:

                /**
                 * Provide fresh scalar scheduling input for the persistence-wait invalidation case.
                 * Keep source data stable so only the job's current-generation guard changes during the controlled wait.
                 * This callback opens no database connection or transaction.
                 */
                async function loadContext() { return createJobContext(); },
            execute:

                /**
                 * Return an empty controlled allocation result before the persistence wait.
                 * The actual coordinator still owns handoff, invalidation and terminal status classification.
                 * No source locking or saved state is implemented here.
                 */
                async function execute() { return []; },
            persist:

                /**
                 * Signal actual persistence entry, await the explicit release and then require its captured current-job
                 * guard to be false.
                 * Record that the post-wait guard was checked and throw the real classified Activity context-conflict
                 * error.
                 * The case separately awaits this continuation because stored stale status alone would not prove lock-wait
                 * guard revocation.
                 */
                async function persist(_planId, _recommendations, expected) {
                    reportWaiting();
                    await release;
                    expect(expected.isCurrent?.()).toBe(false);
                    checkedGuard = true;
                    throw new APIError('Activity plan context changed', {reason: 'activity-context-changed'}, 409);
                },
        });
        const queued = coordinator.enqueue('waiting-plan');
        await waiting;
        coordinator.invalidate('waiting-plan');
        releaseWrite();

        // The stored status is already STALE; await the persistence continuation separately.
        await release;
        await Promise.resolve();
        expect(checkedGuard).toBe(true);
        expect(coordinator.get(queued.job.id)?.status).toBe('STALE');
    });
});
