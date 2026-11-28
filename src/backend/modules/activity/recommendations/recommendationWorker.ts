/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 */

/**
 * Runs the existing pure Activity fair-allocation calculation inside the executor's worker thread.
 * The parent supplies a captured plain context and local request ID; each message returns computed
 * recommendations or a correlated error envelope. Require an actual parent port before registering
 * the handler. This entry point loads no database, admits no actor and persists no rows: the parent
 * coordinator and shared feature writer own input freshness, job status and guarded persistence.
 */

import {parentPort} from 'node:worker_threads';
import {generateFairRecommendations} from '../allocation/fairAssignment';
import type {RecommendationWorkerRequest} from '../../../../types/server/ActivityTypes';

// Reject direct execution before publishing a handler without a parent reply channel.
if (!parentPort) {
    throw new Error("Recommendation worker must run in a worker thread");
}

parentPort.on("message",

    /**
     * Calculate the supplied posted context and return its result under the same parent request ID.
     * Use the common fair calculator without database or actor admission. A calculation or result-post
     * failure enters the existing catch and attempts a correlated error-message reply; failure of that
     * error reply propagates to the native worker lifecycle. The parent retains job and persistence state.
     */
    (request: RecommendationWorkerRequest) => {

        // Keep CPU work isolated from the main thread and return only its plain result.
        try {
            const recommendations = generateFairRecommendations(request.context);
            parentPort!.postMessage({requestId: request.requestId, recommendations});
        } catch (error) {

            // Report the existing error envelope to this same pending caller.
            parentPort!.postMessage({
                requestId: request.requestId,
                error: error instanceof Error ? error.message : String(error),
            });
        }
    });
