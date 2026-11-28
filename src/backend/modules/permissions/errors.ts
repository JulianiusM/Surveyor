/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns feature-level permission compilation and cache-capacity failures.
 * The compiler validates stored vectors, while the cache bounds distinct pending misses; callers
 * retain these as separate unavailable-evidence paths. The family performs no database access,
 * response selection or fallback evaluation and does not collapse unavailable input into a Deny.
 */



/**
 * Signals incompatible or malformed compiled permission vectors/layout.
 * The supplied diagnostic explains the decoding failure; callers preserve TypeError identity
 * and classify failed evidence separately from an ordinary permission result.
 */
export class PermissionCompiledFrameError extends TypeError {

    /**
     * Retain the caller's decoding diagnostic while preserving the compiled-frame TypeError identity.
     * The message describes invalid stored evidence internally; it does not provide a public permission result.
     */
    constructor(message: string) {
        super(message);
        this.name = 'PermissionCompiledFrameError';
    }
}

/**
 * Signals rejection of a new distinct miss at the configured pending-key limit.
 * Callers cannot bypass that limit through untracked fallback work; the failure grants no authority.
 */
export class PermissionPolicyCacheCapacityError extends Error {

    /**
     * Construct the fixed pending-capacity rejection for a newly requested distinct cache key.
     * No key or caller payload is retained, and consumers must not start untracked fallback work.
     */
    constructor() {
        super('The policy cache pending capacity is unavailable');
        this.name = 'PermissionPolicyCacheCapacityError';
    }
}
