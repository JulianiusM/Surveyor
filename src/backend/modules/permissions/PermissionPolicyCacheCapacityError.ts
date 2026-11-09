/** A new distinct miss cannot bypass the configured pending-key bound or duplicate untracked work. */
export class PermissionPolicyCacheCapacityError extends Error {

    /** Identify a refused distinct cache miss without permitting untracked fallback work. */
    constructor() {
        super('The policy cache pending capacity is unavailable');
        this.name = 'PermissionPolicyCacheCapacityError';
    }
}
