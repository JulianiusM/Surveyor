/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 */

import {fingerprintRecommendationContext} from './recommendationFingerprint';
import {RecommendationQueueFullError} from './recommendationQueueFullError';
import {RecommendationWorkerExecutor} from './recommendationWorkerExecutor';

import type {
    RecommendationJobEntry, AutoAssignmentContext, RecommendationInput, RecommendationJobStatus,
    RecommendationJobView, RecommendationJobCoordinatorOptions, ActivityRecommendationPersistenceContext,
    RecommendationJobRecord, CachedRecommendationResult, RecommendationWorkerPending, RecommendationWorkerReply,
    RecommendationJobReceipt, RecommendationCancellation,
} from '../../../types/ActivityTypes';

import crypto from 'node:crypto';

import {APIError} from '../lib/apiError';

const MAX_QUEUE_SIZE = 500;
const MAX_CACHED_JOBS = 256;
const CACHE_TTL_MS = 10 * 60 * 1_000;

/** Owns each plan's bounded job queue, captured-input cache and guarded persistence lifetime. */
export class RecommendationJobCoordinator {
    private readonly jobs = new Map<string, RecommendationJobRecord>();
    private readonly activeByPlan = new Map<string, string>();
    private readonly queue: string[] = [];
    private readonly resultCache = new Map<string, CachedRecommendationResult>();
    private readonly executor: RecommendationWorkerExecutor;
    private readonly loadContext: RecommendationJobCoordinatorOptions['loadContext'];
    private readonly executeContext: NonNullable<RecommendationJobCoordinatorOptions['execute']>;
    private readonly persistRecommendations: RecommendationJobCoordinatorOptions['persist'];
    private readonly maxQueueSize: number;
    private readonly maxCachedJobs: number;
    private readonly cacheTtlMs: number;
    private running = false;

    /** Bind context loading, calculation and persistence to this coordinator.
     * Optional overrides retain the existing executor and cache/queue defaults. */
    constructor(options: RecommendationJobCoordinatorOptions) {

        // Keep supplied operation boundaries and default resource limits together
        // without creating another context snapshot or persistence implementation.
        this.executor = new RecommendationWorkerExecutor();
        this.loadContext = options.loadContext;
        this.executeContext = options.execute ?? ((context) => this.executor.execute(context));
        this.persistRecommendations = options.persist;
        this.maxQueueSize = options.maxQueueSize ?? MAX_QUEUE_SIZE;
        this.maxCachedJobs = options.maxCachedJobs ?? MAX_CACHED_JOBS;
        this.cacheTtlMs = options.cacheTtlMs ?? CACHE_TTL_MS;
    }

    /** Reuse an active plan job or enqueue one new bounded in-process record.
     * Return only its public view; scheduled draining retains the single runner. */
    enqueue(planId: string): RecommendationJobReceipt {

        // Retire expired terminal state before coalescing active plan work.
        this.prune();
        const activeId = this.activeByPlan.get(planId);
        if (activeId) {
            const active = this.jobs.get(activeId);
            if (active) return {job: this.toView(active), coalesced: true};
        }
        if (this.queue.length >= this.maxQueueSize) throw new RecommendationQueueFullError();

        // Publish the job, active-plan identity and queue entry before scheduling
        // the asynchronous drain; queue-full rejection still precedes publication.
        const now = Date.now();
        const record: RecommendationJobRecord = {
            id: crypto.randomUUID(),
            planId,
            status: "QUEUED",
            createdAt: new Date(now).toISOString(),
            updatedAt: new Date(now).toISOString(),
            createdAtMs: now,
            updatedAtMs: now,
        };
        this.jobs.set(record.id, record);
        this.activeByPlan.set(planId, record.id);
        this.queue.push(record.id);
        setImmediate(() => void this.drain());
        return {job: this.toView(record), coalesced: false};
    }

    /** Read a retained job without exposing its captured inputs or changing its public timestamps. */
    get(jobId: string): RecommendationJobView | undefined {
        this.prune();
        const record = this.jobs.get(jobId);
        if (!record) return undefined;

        // Refresh LRU order without changing externally visible timestamps.
        this.jobs.delete(jobId);
        this.jobs.set(jobId, record);
        return this.toView(record);
    }

    /**
     * Called after validation while a relationship/date mutation holds the plan lock. Running
     * workers may finish calculating, but persistence checks this state under that same lock.
     * A rolled-back mutation can conservatively cancel work; it cannot change saved assignments.
     * Keep the old record so a polling browser receives an explicit stale result and can retry.
     */
    invalidate(planId: string): void {

        // Preserve the old polling record while releasing this plan's active slot.
        const activeId = this.activeByPlan.get(planId);
        const active = activeId ? this.jobs.get(activeId) : undefined;
        if (active) this.update(active, 'STALE', {error: 'Activity plan context changed; generate recommendations again'});
        this.activeByPlan.delete(planId);
    }

    /** Drain queued records sequentially under the existing in-process runner flag.
     * Skip missing/invalidated entries and release the runner even after failure. */
    private async drain(): Promise<void> {

        // Multiple scheduled drains coalesce at this guard; only this runner
        // removes queue entries and awaits their existing run operation.
        if (this.running) return;
        this.running = true;
        try {
            while (this.queue.length > 0) {
                const jobId = this.queue.shift()!;
                const job = this.jobs.get(jobId);
                if (!job || job.status === 'STALE') continue;
                await this.run(job);
            }
        } finally {
            this.running = false;
        }
    }

    /** Calculate or reuse one captured context, then recheck before persistence.
     * Existing lock-time checks arbitrate late invalidation; completion caches
     * results only after persistence, and failures retain polling-visible state. */
    private async run(job: RecommendationJobRecord): Promise<void> {

        // Capture inputs before consulting the bounded result cache or executor.
        this.update(job, "RUNNING");
        try {
            const context = await this.loadContext(job.planId);
            const fingerprint = fingerprintRecommendationContext(context);
            const cached = this.resultCache.get(fingerprint);
            const recommendations = cached && cached.expiresAt > Date.now()
                ? cached.recommendations
                : await this.executeContext(context);

            // A changed fingerprint or invalidated job cannot persist old work.
            const freshContext = await this.loadContext(job.planId);
            if (this.isInvalidated(job) || fingerprintRecommendationContext(freshContext) !== fingerprint) {
                this.update(job, "STALE", {error: "Plan inputs changed while recommendations were being calculated"});
                return;
            }

            // The controller rechecks these values under the same root lock used by relinking.
            // Retain the full fingerprint above: that lock does not stabilize every input.
            await this.persistRecommendations(job.planId, recommendations, {
                eventId: context.plan.eventId ?? null,
                startDate: context.plan.startDate,
                endDate: context.plan.endDate,
                inputFingerprint: fingerprint,

                // Recheck after acquiring the database lock, including an A→B→A relink
                // while this job was already waiting to persist its original context.
                isCurrent: this.isCurrentJob.bind(this, job),
            });
            if (this.isInvalidated(job)) return;

            // Successful persistence renews result-cache order and completion data.
            this.resultCache.delete(fingerprint);
            this.resultCache.set(fingerprint, {
                recommendations,
                expiresAt: Date.now() + this.cacheTtlMs,
            });
            this.update(job, "COMPLETE", {recommendationCount: recommendations.length});
        } catch (error) {
            const contextChanged = error instanceof APIError && error.status === 409
                && (error.data as RecommendationCancellation).reason === 'activity-context-changed';
            this.update(job, this.isInvalidated(job) || contextChanged ? 'STALE' : 'FAILED', {
                error: error instanceof Error ? error.message : String(error),
            });
        } finally {

            // Invalidating an executing job can already have queued its replacement.
            if (this.activeByPlan.get(job.planId) === job.id) this.activeByPlan.delete(job.planId);
            this.prune();
        }
    }

    private isInvalidated(job: RecommendationJobRecord): boolean {
        return job.status === 'STALE';
    }

    private isCurrentJob(job: RecommendationJobRecord): boolean {
        return !this.isInvalidated(job);
    }

    private update(
        job: RecommendationJobRecord,
        status: RecommendationJobStatus,
        patch: Partial<Pick<RecommendationJobRecord, "recommendationCount" | "error">> = {},
    ): void {
        const now = Date.now();
        Object.assign(job, patch, {
            status,
            updatedAtMs: now,
            updatedAt: new Date(now).toISOString(),
        });
    }

    /** Retire expired results and terminal jobs within the existing size limits.
     * Active jobs remain retained; encountering one at the oldest job position
     * stops size eviction rather than discarding work still owned by a caller. */
    private prune(): void {

        // Result-cache expiration and oldest-entry trimming are independent from
        // the job records that polling callers continue to observe.
        const now = Date.now();
        for (const [fingerprint, cached] of this.resultCache) {
            if (cached.expiresAt <= now) this.resultCache.delete(fingerprint);
        }
        while (this.resultCache.size > this.maxCachedJobs) {
            this.resultCache.delete(this.resultCache.keys().next().value!);
        }

        // Only terminal jobs expire, and oldest active jobs block size eviction.
        for (const [jobId, job] of this.jobs) {
            const terminal = ["COMPLETE", "FAILED", "STALE"].includes(job.status);
            if (terminal && now - job.updatedAtMs > this.cacheTtlMs) this.jobs.delete(jobId);
        }
        while (this.jobs.size > this.maxCachedJobs) {
            const oldest = this.jobs.entries().next().value as RecommendationJobEntry | undefined;
            if (!oldest || !["COMPLETE", "FAILED", "STALE"].includes(oldest[1].status)) break;
            this.jobs.delete(oldest[0]);
        }
    }

    /** Select the public polling fields; private cache inputs never enter the job response. */
    private toView(job: RecommendationJobRecord): RecommendationJobView {
        return {
            id: job.id,
            planId: job.planId,
            status: job.status,
            createdAt: job.createdAt,
            updatedAt: job.updatedAt,
            recommendationCount: job.recommendationCount,
            error: job.error,
        };
    }
}
