/**
 * Owns the saved-capacity arithmetic shared by list/Activity server counters and browser controls.
 * It reports open, full and overfilled state from the caller's canonical assignment count, using
 * the established zero threshold for absent capacity. Feature exclusions, settings validation
 * and self-assignment authorization remain with feature operations rather than this projection.
 */


/**
 * Compare assignedCount with the saved maxAssignees value and return independent capacity facts.
 * Null/undefined capacity uses zero; equality is full, a strictly greater count is overfilled,
 * and positiveCapacity describes the threshold itself. Independent comparisons preserve the
 * established NaN behavior (neither open nor full). Callers validate settings and own permissions.
 */
export function listCapacityState(assignedCount: number, maxAssignees?: number | null) {
    const capacity = maxAssignees ?? 0;
    return {full: assignedCount >= capacity, open: assignedCount < capacity,
        overfilled: assignedCount > capacity, positiveCapacity: capacity > 0};
}
