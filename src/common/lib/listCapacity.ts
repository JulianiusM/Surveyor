/** Share saved list/Activity capacity arithmetic between server counters and browser assignment controls.
 * Callers retain feature exclusions, self-assignment authority and the canonical assignment count. */

/** Preserve the established zero threshold for absent capacity and independent numeric comparisons.
 * Noncomparable values are neither open nor full; validation remains the admitting caller's responsibility. */
export function listCapacityState(assignedCount: number, maxAssignees?: number | null) {
    const capacity = maxAssignees ?? 0;
    return {full: assignedCount >= capacity, open: assignedCount < capacity,
        overfilled: assignedCount > capacity, positiveCapacity: capacity > 0};
}
