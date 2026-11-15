/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns Activity allocation worker selection and settlement of in-process calculation requests.
 * The recommendation coordinator supplies a captured value context and retains all freshness and
 * persistence decisions. Lazily reuse the adjacent compiled worker when its file exists; otherwise
 * yield once and run the same fair-allocation implementation in the current process. Correlate posted
 * request IDs, settle each pending promise once and reject matching outstanding requests on worker
 * failure. This executor stores no plan permission or database handle and never replays failed work.
 */
import fs from 'node:fs';
import path from 'node:path';
import {Worker} from 'node:worker_threads';
import {generateFairRecommendations} from '../allocation/fairAssignment';
import type {AutoAssignmentContext, RecommendationInput, RecommendationWorkerPending, RecommendationWorkerReply} from '../../../../types/server/ActivityTypes';

/**
 * Execute captured Activity allocation contexts through one reusable compiled worker or the existing yielded fallback.
 * Local request IDs and pending promise callbacks belong to this instance, with no plan or database state.
 * A matching worker failure rejects outstanding callers and permits a later fresh worker; it never
 * restarts their calculation automatically. The coordinator separately owns caching, staleness and persistence.
 */
export class RecommendationWorkerExecutor {
    private worker?: Worker;
    private requestId = 0;
    private pending = new Map<number, RecommendationWorkerPending>();

    /**
     * Return this executor's current worker or lazily start its adjacent recommendationWorker.js.
     * An absent compiled sibling returns undefined for execute's yielded fallback; construction failures
     * propagate. Bind replies to this exact instance and request ID, rejecting matching pending requests
     * on error or an exit with outstanding work. A clean idle exit clears only the current reference so
     * a later request may start another worker. No environment-name check, alternate path or replay is added.
     */
    private getWorker(): Worker | undefined {

        // A source checkout can lack the compiled sibling; execute owns its
        // established yielded fallback rather than starting another file path.
        if (this.worker) return this.worker;
        const workerPath = path.join(__dirname, "recommendationWorker.js");
        if (!fs.existsSync(workerPath)) return undefined;

        // Correlate replies with their pending caller and consume each entry once.
        const worker = new Worker(workerPath);
        this.worker = worker;
        worker.on("message",

            /**
             * Settle this captured worker's matching pending request from its plain reply envelope.
             * Ignore retired workers and unknown request IDs; remove the entry before resolving/rejecting
             * so a duplicate reply cannot settle it again. Nonempty error text rejects, otherwise return
             * the recommendation list or the existing empty-list fallback. No result is persisted here.
             */
            (message: RecommendationWorkerReply) => {

                // Instance and request identity prevent stale or duplicate replies from reaching another caller.
                if (this.worker !== worker) return;
                const request = this.pending.get(message.requestId);
                if (!request) return;
                this.pending.delete(message.requestId);
                if (message.error) request.reject(new Error(message.error));
                else request.resolve(message.recommendations ?? []);
            });

        /**
         * Reject all requests still owned by this captured worker with the supplied failure.
         * Ignore a retired instance, then clear its pending Map and current reference after rejection.
         * A future execute may start another worker, but no failed request is replayed or persisted.
         */
        const rejectPending = (error: Error) => {

            // A retired worker must never settle requests registered with its replacement.
            if (this.worker !== worker) return;
            for (const request of this.pending.values()) request.reject(error);
            this.pending.clear();
            this.worker = undefined;
        };
        worker.on("error", rejectPending);

        worker.on("exit",

            /**
             * Retire this matching worker after its supplied native exit code is observed.
             * A nonzero code or any outstanding request rejects the captured worker's pending callers;
             * only a clean idle exit clears the reference without rejection. Replacement workers remain
             * untouched, and neither branch retries calculation or changes a coordinator job directly.
             */
            (code) => {
                if (this.worker !== worker) return;

                // Pending work makes even an otherwise clean exit a failed delivery.
                if (code !== 0 || this.pending.size > 0) {
                    rejectPending(new Error(`Recommendation worker exited with code ${code}`));
                } else {
                    this.worker = undefined;
                }
            });
        return worker;
    }

    /**
     * Calculate recommendations for the supplied feature-built context through the selected executor path.
     * Without an adjacent compiled worker, yield via setImmediate and call the existing fair calculator.
     * With a worker, allocate a local request ID, register its pending promise before posting and send a
     * JSON-cloned context snapshot. Resolve or reject through the correlated reply; serialization/posting
     * failure releases that request and rejects it without replay. This method writes no recommendation,
     * validates no permission and cancels no already submitted calculation.
     */
    async execute(context: AutoAssignmentContext): Promise<RecommendationInput[]> {

        // Select the existing worker or the established source-mode fallback.
        const worker = this.getWorker();
        if (!worker) {

            // The actual adjacent-file check selects this fallback, independently of environment names.
            // Yield before running the same calculator in this process; persistence stays with the coordinator.
            await new Promise<void>((resolve) => setImmediate(resolve));
            return generateFairRecommendations(context);
        }

        // Register before posting so an immediate reply has its receiving owner.
        const requestId = ++this.requestId;
        return await new Promise<RecommendationInput[]>(

            /**
             * Register the enclosing request before posting its JSON-cloned calculation context.
             * Retain only its native resolve/reject callbacks for the worker's correlated reply handlers.
             * If cloning or posting throws synchronously, remove this request and reject its promise;
             * other pending callers remain intact and no calculation or persistence is replayed.
             */
            (resolve, reject) => {
                this.pending.set(requestId, {resolve, reject});
                try {
                    worker.postMessage({requestId, context: JSON.parse(JSON.stringify(context))});
                } catch (error) {

                    // Failed dispatch has no future worker reply; release this request without replaying it.
                    this.pending.delete(requestId);
                    reject(error);
                }
            });
    }
}
