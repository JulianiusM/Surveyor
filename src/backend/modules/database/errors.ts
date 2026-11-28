/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns mechanical database scope and permission-read failures shared by persistence consumers.
 * DBAL readers/writers raise these errors when loaded identity, relation or compiled evidence is
 * inconsistent or when bounded snapshot admission is unavailable. Distinct identities preserve
 * caller recovery/classification. This owner imports no HTTP errors and assigns no response status.
 */

import type {ProfileReferenceScopeFailure} from '../../../types/server/UserTypes';

/**
 * Signals absent or unrepresentable writer-produced permission compilation.
 * Readers must treat this as unavailable evidence, rather than infer an empty policy or a Deny.
 */
export class PermissionCompiledStorageError extends Error {

    /**
     * Construct the fixed missing-compilation outcome with its stable diagnostic identity.
     * There are no caller values to expose; consumers distinguish unavailable vectors from invalid root scope.
     */
    constructor() {
        super('Stored permission compilation is unavailable');
        this.name = 'PermissionCompiledStorageError';
    }
}

/**
 * Signals that bounded permission snapshot admission could not complete.
 * Capacity or deadline failure provides no permission answer; callers retain their unavailable/retry classification.
 */
export class PermissionReadAdmissionError extends Error {

    /**
     * Construct the fixed snapshot-admission failure after capacity or deadline rejection.
     * It carries no permission result or request payload, so a response adapter cannot infer ordinary Deny.
     */
    constructor() {
        super('Permission read admission is unavailable');
        this.name = 'PermissionReadAdmissionError';
    }
}

/**
 * Signals inconsistent or ambiguous persisted permission identity/scope evidence.
 * Readers and writers stop instead of selecting an arbitrary row or treating incomplete evidence as absence.
 */
export class PermissionStorageScopeError extends Error {

    /**
     * Construct the fixed scope failure for inconsistent permission storage evidence.
     * Preserve its named identity for source classification without exposing physical keys or database details.
     */
    constructor() {
        super('Stored permission identity is inconsistent or ambiguous');
        this.name = 'PermissionStorageScopeError';
    }
}

/**
 * Signals that persisted root keys cannot identify one application resource unambiguously.
 * Shared lookup and lock callers reject the evidence rather than write through one arbitrary physical key.
 */
export class RootIdentityScopeError extends Error {

    /**
     * Construct the fixed ambiguous-root outcome for shared resource lookup and lock callers.
     * No candidate key is retained or selected; the caller must stop the affected operation.
     */
    constructor() {
        super('Stored root identity is inconsistent or ambiguous');
        this.name = 'RootIdentityScopeError';
    }
}

/**
 * Signals a missing, ambiguous or moved Profile reference in a normalized operation.
 * The reason preserves the mechanical failed scope so the feature can choose its deliberate-review response;
 * this class itself introduces no request error, ownership change, retry or persistence side effect.
 */
export class ProfileReferenceScopeError extends Error {
    readonly reason: ProfileReferenceScopeFailure;

    /**
     * Retain which admitted Profile-reference invariant failed for feature-level recovery.
     * The reason identifies missing/unplanned/ambiguous Profile or owner evidence; it selects the
     * existing diagnostic message and remains available without performing another identity lookup.
     */
    constructor(reason: ProfileReferenceScopeFailure) {

        // Select the existing bounded diagnostic from the mechanical failure category.
        super(reason === 'missing-profile' ? 'Profile reference scope contains a missing Profile'
            : reason === 'unplanned-owner' ? 'Profile reference moved to an unplanned owner'
                : reason === 'ambiguous-profile' ? 'Profile references have ambiguous UUID identity'
                    : reason === 'ambiguous-owner' ? 'Profile references have ambiguous owner identity' : 'Profile reference is outside the admitted command scope');

        // Preserve the reason independently of prose for the existing feature response adapter.
        this.name = 'ProfileReferenceScopeError';
        this.reason = reason;
    }
}

/**
 * Signals that an already-loaded requirement role belongs to a different Activity plan.
 * The requirement reader stops before foreign-plan relation data becomes a valid calculation or editing input.
 */
export class ActivityRequirementScopeError extends Error {

    /**
     * Construct the fixed foreign-plan role failure when validating loaded requirement relations.
     * No role details leave this error; callers reject the inconsistent source rather than substitute a role.
     */
    constructor() {
        super('Stored Activity requirement role belongs to another plan');
        this.name = 'ActivityRequirementScopeError';
    }
}

/**
 * Signals that loaded recommendation endpoints do not match the recommendation row and plan.
 * Maintenance/read operations reject inconsistent evidence while preserving valid nullable relation fallbacks.
 */
export class ActivityRecommendationScopeError extends Error {

    /**
     * Construct the fixed recommendation-relation failure after endpoint scope validation.
     * The diagnostic identifies incomplete source evidence without retaining assignee or slot data.
     */
    constructor() {
        super('Stored Activity recommendation references are inconsistent');
        this.name = 'ActivityRecommendationScopeError';
    }
}
