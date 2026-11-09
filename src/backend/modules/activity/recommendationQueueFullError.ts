/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/** Signals bounded recommendation queue admission without publishing an unfinished job. */

export class RecommendationQueueFullError extends Error {

    /** Identify rejected queue admission before any job is published. */
    constructor() {
        super("The recommendation queue is full; retry later");
        this.name = "RecommendationQueueFullError";
    }
}
