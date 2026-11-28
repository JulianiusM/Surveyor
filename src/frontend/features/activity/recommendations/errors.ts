/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns expected local recommendation-draft failures for the Activity review workflow.
 * Draft selection and pairing operations raise this identity when a user choice cannot be applied;
 * the review UI translates the retained catalog key. It performs no server admission, persistence
 * or automatic mutation replay and shares no backend-only exception dependency.
 */

import type {FrontendPlainMessageKey} from '../../../../types/browser/FrontendUiTypes';

/**
 * Carries the catalog-owned explanation of a rejected local recommendation choice or pairing operation.
 * The review UI can translate the retained safe key while preserving its unfinished rows, independently
 * of transport/server errors and warning-application outcomes. Constructing this error changes no
 * workspace source, assignment, identity or pending-command state.
 */
export class RecommendationDraftError extends Error {

    /**
     * Retain the supplied plain catalog messageKey as this local selection failure's public explanation.
     * Use the same key for Error.message so typed UI handling and diagnostics identify one reason,
     * without copying draft rows, wrapping a network failure or exposing backend exception metadata.
     * The caller remains responsible for preserving the draft and choosing its existing recovery presentation.
     */
    constructor(readonly messageKey: FrontendPlainMessageKey) { super(messageKey); }
}
