/**
 * Preserves legacy scalar-or-array normalization for decoded Event and Finance form values.
 * Transport and feature schemas validate the values. This helper shapes the container and
 * preserves the existing absence and reference behavior without filtering its contents.
 */

/**
 * Preserve an array input, wrap one truthy scalar or return the caller's supplied fallback array.
 * Keep original array/fallback references and the legacy false/zero/empty/null absence behavior.
 * This does not clone members, filter element shapes or validate request multiplicity; callers own
 * whether a truthy singleton or the existing fallback is appropriate for their decoded input contract.
 */
export function normalizeToArray<A>(thing: A | A[], fallback: A[] = []) {

    // Preserve the original reference and false/zero absence semantics for legacy callers.
    let arr: A[] = fallback;
    if (Array.isArray(thing)) {
        arr = thing;
    } else if (thing) {
        arr = [thing];
    }

    return arr;
}
