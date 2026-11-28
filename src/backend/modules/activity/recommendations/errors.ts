/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns Activity recommendation queue admission failures for calculation and polling workflows.
 * The coordinator raises this family before publishing a job when its waiting queue is full;
 * response adapters retain their existing retry feedback. The error performs no job creation,
 * worker execution or persistence and cannot cancel already admitted work.
 */



/**
 * Marks refused admission to the bounded recommendation queue.
 * The fixed message retains existing retry feedback, while its identity distinguishes
 * capacity rejection from worker calculation failures and stale input.
 */
export class RecommendationQueueFullError extends Error {

    /**
     * Construct the existing queue-full diagnostic before the coordinator publishes a new job.
     * No plan or job identity is retained; response adapters decide retry feedback from this distinct outcome.
     */
    constructor() {
        super("The recommendation queue is full; retry later");
        this.name = "RecommendationQueueFullError";
    }
}
