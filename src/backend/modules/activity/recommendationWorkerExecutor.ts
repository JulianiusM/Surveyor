/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/** Owns allocation worker startup, request correlation and failure settlement; the coordinator invokes persistence. */
import fs from 'node:fs';
import path from 'node:path';
import {Worker} from 'node:worker_threads';
import {generateFairRecommendations} from './fairAssignment';
import type {
    AutoAssignmentContext, RecommendationInput, RecommendationWorkerPending, RecommendationWorkerReply,
} from '../../../types/ActivityTypes';

/** Allocation executor used by the single job coordinator. */
export class RecommendationWorkerExecutor {
    private worker?: Worker;
    private requestId = 0;
    private pending = new Map<number, RecommendationWorkerPending>();

    /** Reuse or lazily start the adjacent compiled allocation worker.
     * Source mode returns undefined; worker replies/failures settle only the
     * registered request promises and release the worker reference on failure. */
    private getWorker(): Worker | undefined {

        // A source checkout can lack the compiled sibling; execute owns its
        // established yielded fallback rather than starting another file path.
        if (this.worker) return this.worker;
        const workerPath = path.join(__dirname, "recommendationWorker.js");
        if (!fs.existsSync(workerPath)) return undefined;

        // Correlate replies with their pending caller and consume each entry once.
        const worker = new Worker(workerPath);
        this.worker = worker;
        worker.on("message", (message: RecommendationWorkerReply) => {
            if (this.worker !== worker) return;
            const request = this.pending.get(message.requestId);
            if (!request) return;
            this.pending.delete(message.requestId);
            if (message.error) request.reject(new Error(message.error));
            else request.resolve(message.recommendations ?? []);
        });

        /** Reject every outstanding caller before allowing a later worker start. */
        const rejectPending = (error: Error) => {

            // A retired worker must never settle requests registered with its replacement.
            if (this.worker !== worker) return;
            for (const request of this.pending.values()) request.reject(error);
            this.pending.clear();
            this.worker = undefined;
        };
        worker.on("error", rejectPending);

        /** Preserve failed-exit rejection and ordinary idle-worker retirement. */
        worker.on("exit", (code) => {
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

    /** Calculate the supplied snapshot through the compiled worker when present.
     * Source fallback yields once; worker mode correlates one serialized request
     * with its existing pending promise, without persistence or replay. */
    async execute(context: AutoAssignmentContext): Promise<RecommendationInput[]> {

        // Select the existing worker or the established source-mode fallback.
        const worker = this.getWorker();
        if (!worker) {

            // Source-mode development and unit tests have no adjacent compiled worker.
            // Yield first; production builds always use the worker thread above.
            await new Promise<void>((resolve) => setImmediate(resolve));
            return generateFairRecommendations(context);
        }

        // Register before posting so an immediate reply has its receiving owner.
        const requestId = ++this.requestId;
        return await new Promise<RecommendationInput[]>((resolve, reject) => {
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
