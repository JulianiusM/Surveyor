/** Missing or unrepresentable derived data is unavailable, distinct from a malformed identity/canonical scope. */
export class PermissionCompiledStorageError extends Error {

    /** Mark absent or unrepresentable compiled evidence separately from malformed canonical identity. */
    constructor() {
        super('Stored permission compilation is unavailable');
        this.name = 'PermissionCompiledStorageError';
    }
}
