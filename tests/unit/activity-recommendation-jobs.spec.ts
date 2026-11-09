import type {TestVoidCallback} from '../../src/types/TestTypes';
import type {AutoAssignmentContext, RecommendationJobView} from '../../src/types/ActivityTypes';
import {describe, expect, it, vi} from 'vitest';

import {RecommendationJobCoordinator} from '../../src/backend/modules/activity/recommendationJobs';
import {fingerprintRecommendationContext} from '../../src/backend/modules/activity/recommendationFingerprint';
import {APIError} from '../../src/backend/modules/lib/apiError';
import {createAutoAssignmentContext} from '../factories/activityAutoAssignmentFactory';
import {
    getAutoRecommendationJob, invalidateEventContext, queueAutoGenerateRecommendations,
} from '../../src/backend/modules/activity/autoAssignment';
import * as activityService from '../../src/backend/modules/database/services/ActivityService';
import * as requirementService from '../../src/backend/modules/database/services/ActivityRequirementService';
import {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';

function createJobContext(): AutoAssignmentContext {
    return createAutoAssignmentContext() as unknown as AutoAssignmentContext;
}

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

describe('activity recommendation job coordination', () => {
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

    it('distinguishes event identity even when every scheduling input is otherwise unchanged', () => {
        const original = createJobContext();
        original.plan.eventId = 'event-a';
        const moved = {...original, plan: {...original.plan, eventId: 'event-b'}};
        expect(fingerprintRecommendationContext(original)).not.toBe(fingerprintRecommendationContext(moved));
    });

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
            loadContext: async () => createJobContext(),
            execute: async () => {
                executionCount += 1;
                activeExecutions += 1;
                maximumActiveExecutions = Math.max(maximumActiveExecutions, activeExecutions);
                markStarted();
                await execution;
                activeExecutions -= 1;
                return [{itemId: 'slot-a', profileId: '00000000-0000-4000-8000-000000000001'}];
            },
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

    it('marks changed input stale and does not overwrite pending recommendations', async () => {

        // Protects administrator edits made while a worker is calculating recommendations.
        let loadCount = 0;
        let persisted = false;
        const coordinator = new RecommendationJobCoordinator({
            loadContext: async () => {
                loadCount += 1;
                const context = createJobContext();
                if (loadCount > 1) context.plan.allowOverfillAfterFull = true;
                return context;
            },
            execute: async () => [],
            persist: async () => {
                persisted = true;
            },
        });

        const queued = coordinator.enqueue('changing-plan');
        const result = await waitForTerminalJob(coordinator, queued.job.id);

        expect(result.status).toBe('STALE');
        expect(persisted).toBe(false);
    });

    it('invalidates running work and lets its replacement complete without clearing the new job', async () => {
        let releaseCalculation!: TestVoidCallback;
        let startedCalculation!: TestVoidCallback;
        const started = new Promise<void>(function captureStarted(resolve) { startedCalculation = resolve; });
        const release = new Promise<void>(function captureRelease(resolve) { releaseCalculation = resolve; });
        let executions = 0;
        let writes = 0;
        const coordinator = new RecommendationJobCoordinator({
            loadContext: async function loadContext() { return createJobContext(); },
            execute: async function execute() {
                executions += 1;
                if (executions === 1) {
                    startedCalculation();
                    await release;
                }
                return [];
            },
            persist: async function persist() { writes += 1; },
        });
        const first = coordinator.enqueue('moved-plan');
        await started;
        coordinator.invalidate('moved-plan');
        const replacement = coordinator.enqueue('moved-plan');
        expect(replacement.coalesced).toBe(false);
        expect(coordinator.get(first.job.id)?.status).toBe('STALE');
        releaseCalculation();
        expect((await waitForTerminalJob(coordinator, replacement.job.id)).status).toBe('COMPLETE');
        expect(writes).toBe(1);
    });

    it('sends the calculation relationship to persistence and reports a locked-context conflict as stale', async () => {
        const context = createJobContext();
        context.plan.eventId = 'old-event';
        const coordinator = new RecommendationJobCoordinator({
            loadContext: async function loadContext() { return context; },
            execute: async function execute() { return []; },
            persist: async function persist(_planId, _recommendations, expected) {
                expect(expected).toMatchObject({eventId: 'old-event', startDate: context.plan.startDate, endDate: context.plan.endDate});
                expect(expected.isCurrent?.()).toBe(true);
                throw new APIError('Activity plan context changed', {reason: 'activity-context-changed'}, 409);
            },
        });
        const queued = coordinator.enqueue('concurrently-moved-plan');
        expect((await waitForTerminalJob(coordinator, queued.job.id)).status).toBe('STALE');
    });

    it('revokes the persistence guard when a job is invalidated while waiting for its plan lock', async () => {
        let reportWaiting!: TestVoidCallback;
        let releaseWrite!: TestVoidCallback;
        const waiting = new Promise<void>(function captureWaiting(resolve) { reportWaiting = resolve; });
        const release = new Promise<void>(function captureRelease(resolve) { releaseWrite = resolve; });
        let checkedGuard = false;
        const coordinator = new RecommendationJobCoordinator({
            loadContext: async function loadContext() { return createJobContext(); },
            execute: async function execute() { return []; },
            persist: async function persist(_planId, _recommendations, expected) {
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
