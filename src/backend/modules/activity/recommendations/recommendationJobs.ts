/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 */

/**
 * Owns the process-local Activity recommendation queue, calculation cache and polling job lifetime.
 * The allocation feature injects its actual context reader and guarded generated-result writer after
 * HTTP admission. Coalesce active work per supplied plan key, drain waiting jobs sequentially, calculate
 * or reuse captured inputs and recheck freshness before the existing lock-time persistence guard. Keep
 * terminal observation state and bounded result retention without a second database writer. Private job
 * diagnostics stay internal until the controller selects its public wire fields; this module grants no
 * plan access, creates no durable job and cannot recover pending work after process replacement.
 */

import {fingerprintRecommendationContext} from './recommendationFingerprint';
import {RecommendationQueueFullError} from './errors';
import {RecommendationWorkerExecutor} from './recommendationWorkerExecutor';
import type {ApiCommandPreparation} from '../../../../types/shared/ApiTypes';
import type {RecommendationJobExecutionScope} from '../../../../types/server/ActivityTypes';

import type {RecommendationJobEntry, AutoAssignmentContext, RecommendationInput, RecommendationJobStatus, RecommendationJobView, RecommendationJobCoordinatorOptions, ActivityRecommendationPersistenceContext, RecommendationJobRecord, CachedRecommendationResult, RecommendationWorkerPending, RecommendationWorkerReply, RecommendationJobReceipt, RecommendationCancellation} from '../../../../types/server/ActivityTypes';

import crypto from 'node:crypto';

import {APIError} from '../../lib/errors';

const MAX_QUEUE_SIZE = 500;
const MAX_CACHED_JOBS = 256;
const CACHE_TTL_MS = 10 * 60 * 1_000;

/**
 * Coordinate queued Activity recommendation calculation and terminal observation within one process.
 * Injected feature callbacks own context reads and actual guarded persistence; this class owns only
 * coalescing, one queue runner, result reuse and job status/retention. Waiting capacity and cache
 * limits remain configurable, while active records survive terminal eviction. Instances start no
 * work until enqueue and retain no durable job or permission state across process replacement.
 */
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

    /**
     * Bind the supplied context reader and guarded writer, with optional calculation and retention overrides.
     * Without an execute override, calculations use this instance's worker executor. Adopt supplied limits
     * verbatim or the existing defaults; this constructor performs no limit validation, context read,
     * worker startup or persistence. The owning feature remains responsible for admitted plan identities.
     */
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

    /**
     * Reuse retained active work for the supplied plan key, or publish one new queued in-process job.
     * Prune old terminal/cache state first and reject a full waiting queue before creating any record.
     * Publish the UUID record, active-plan entry and queue item before scheduling asynchronous draining;
     * return its internal view plus whether work was coalesced. The feature supplies admitted plan identity,
     * and the controller separately removes private diagnostics before HTTP delivery.
     */
    enqueue(planId: string, scope?: RecommendationJobExecutionScope,
        prepare?: ApiCommandPreparation<RecommendationJobReceipt>): RecommendationJobReceipt {

        // Retire expired terminal state before coalescing active plan work.
        this.prune();
        const activeId = this.activeByPlan.get(planId);
        if (activeId) {
            const active = this.jobs.get(activeId);
            if (active) {
                const receipt = {job: this.toView(active), coalesced: true};
                prepare?.(receipt);
                return receipt;
            }
        }

        // Bound waiting work before allocating or publishing another observable job.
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
            ...(scope ? {executionScope: Object.freeze({loadContext: scope.loadContext, persist: scope.persist})} : {}),
        };

        // Reply preparation must finish before publishing process state that a database rollback cannot undo.
        const receipt = {job: this.toView(record), coalesced: false};
        prepare?.(receipt);
        this.jobs.set(record.id, record);
        this.activeByPlan.set(planId, record.id);
        this.queue.push(record.id);
        setImmediate(() => void this.drain());
        return receipt;
    }

    /**
     * Read one retained job by its supplied process-local job key after pruning expired state.
     * Return undefined when no record survives; otherwise move that record to the end of the observation
     * Map and return its internal view. This refreshes eviction order without renewing timestamps or TTL,
     * restarting calculation, validating plan membership or exposing a public API projection by itself.
     */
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
     * Mark the supplied plan key's current active job STALE and release its coalescing slot.
     * Relationship/date mutation callers invoke this after validation while holding the plan lock; a running
     * calculation may finish, but its persistence callback checks this retained state under that same lock.
     * Keep the old polling record and diagnostic so later observation can explain stale work. A rolled-back
     * mutation may conservatively invalidate a calculation without changing saved assignments or stopping
     * the worker; a replacement job can be admitted independently.
     */
    invalidate(planId: string): void {

        // Preserve the old polling record while releasing this plan's active slot.
        const activeId = this.activeByPlan.get(planId);
        const active = activeId ? this.jobs.get(activeId) : undefined;
        if (active) {
            this.update(active, 'STALE', {error: 'Activity plan context changed; generate recommendations again'});
            delete active.executionScope;
        }
        this.activeByPlan.delete(planId);
    }

    /**
     * Consume waiting job IDs sequentially while this coordinator owns its single runner flag.
     * Coalesce extra scheduled drain callbacks at that flag, skip absent or already stale records and await
     * the existing run operation for each remaining record. Release the runner in finally, including after
     * failure. This queue owner adds no worker cancellation, database transaction or automatic command replay.
     */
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

    /**
     * Calculate and conditionally persist one queued record using the injected context and write owners.
     * Mark it RUNNING, capture context/fingerprint and reuse a nonexpired result or await the executor.
     * Read current context again before writing; invalidation or changed inputs makes the job STALE.
     * Pass the original relationship/dates, fingerprint and live invalidation predicate into persistence,
     * whose feature owner repeats admission under its existing locks. Cache results and mark COMPLETE only
     * after persistence succeeds. Retain stale versus failed state and private failure text on rejection;
     * finally release only this job's still-matching active entry, preserving a queued replacement.
     */
    private async run(job: RecommendationJobRecord): Promise<void> {

        // Capture inputs before consulting the bounded result cache or executor.
        const scope = job.executionScope;
        this.update(job, "RUNNING");
        try {
            const context = await (scope?.loadContext ?? this.loadContext)(job.planId);
            const fingerprint = fingerprintRecommendationContext(context);
            const cached = this.resultCache.get(fingerprint);
            const recommendations = cached && cached.expiresAt > Date.now()
                ? cached.recommendations
                : await this.executeContext(context);

            // A changed fingerprint or invalidated job cannot persist old work.
            const freshContext = await (scope?.loadContext ?? this.loadContext)(job.planId);
            if (this.isInvalidated(job) || fingerprintRecommendationContext(freshContext) !== fingerprint) {
                this.update(job, "STALE", {error: "Plan inputs changed while recommendations were being calculated"});
                return;
            }

            // The feature writer rechecks these values under the same root lock used by relinking.
            // Retain the full fingerprint above: that lock does not stabilize every input.
            await (scope?.persist ?? this.persistRecommendations)(job.planId, recommendations, {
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

            // Only retained invalidation or the feature's specific context-change rejection means stale work.
            // Other calculation/read/write failures remain failed, with their diagnostic kept off the wire.
            const contextChanged = error instanceof APIError && error.status === 409
                && (error.data as RecommendationCancellation).reason === 'activity-context-changed';
            this.update(job, this.isInvalidated(job) || contextChanged ? 'STALE' : 'FAILED', {
                error: error instanceof Error ? error.message : String(error),
            });
        } finally {

            // Terminal observations retain no Session-bearing invocation closures; an executing call uses only its local capture.
            delete job.executionScope;

            // Invalidating an executing job can already have queued its replacement.
            if (this.activeByPlan.get(job.planId) === job.id) this.activeByPlan.delete(job.planId);
            this.prune();
        }
    }

    /**
     * Read whether this exact retained job record has been marked STALE.
     * The state survives release/replacement of its active-plan Map entry and lets a running calculation
     * observe earlier invalidation. This predicate changes no timestamp, worker or persisted recommendation
     * and does not infer staleness from current plan values by itself.
     */
    private isInvalidated(job: RecommendationJobRecord): boolean {
        return job.status === 'STALE';
    }

    /**
     * Expose the inverse of this job record's retained STALE state to the injected persistence guard.
     * The bound callback is evaluated after the feature acquires its existing root/context locks, detecting
     * an intervening invalidation even when relationship values later return to their original spelling.
     * True means only that this record was not invalidated; relationship, dates, fingerprint and write
     * admission remain separate checks in the actual feature writer.
     */
    private isCurrentJob(job: RecommendationJobRecord): boolean {
        return !this.isInvalidated(job);
    }

    /**
     * Apply the supplied internal result/error patch and target status to one retained job record.
     * Stamp both numeric and ISO updated times from the same current instant; preserve creation time and
     * all unpatched fields. Callers own valid transition ordering and whether an older diagnostic remains.
     * This mutation updates observation/cache-lifetime evidence only, without persisting a job or emitting
     * an HTTP response, and it does not independently validate the injected status or patch.
     */
    private update(
        job: RecommendationJobRecord,
        status: RecommendationJobStatus,
        patch: Partial<Pick<RecommendationJobRecord, "recommendationCount" | "error">> = {},
    ): void {

        // One instant keeps internal expiry evidence and the displayed update time aligned.
        const now = Date.now();
        Object.assign(job, patch, {
            status,
            updatedAtMs: now,
            updatedAt: new Date(now).toISOString(),
        });
    }

    /**
     * Retire expired cached calculations and old terminal job observations under configured retention limits.
     * First remove result entries at their expiry and trim oldest cached entries by size. Separately expire
     * only COMPLETE/FAILED/STALE jobs using their last update time, then trim terminal jobs from the Map's
     * oldest end. An active oldest job stops size eviction, so maxCachedJobs is not a hard cap on all job
     * records. Preserve live work, queue identity and saved recommendations; reads refresh order, not TTL.
     */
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

    /**
     * Select the supplied record's internal job observation fields for queue and polling feature callers.
     * Return identity, plan, status, ISO times, optional recommendation count and the private error string;
     * exclude numeric retention timestamps and cached allocation inputs. This is deliberately not the wire
     * whitelist: activityController selects the generated public fields and omits error before delivery.
     */
    private toView(job: RecommendationJobRecord): RecommendationJobView {

        // Preserve internal diagnostics for feature coordination; the HTTP projection is a separate whitelist.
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
