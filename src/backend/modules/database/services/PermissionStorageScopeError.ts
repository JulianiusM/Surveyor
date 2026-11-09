/** Inconsistent or ambiguous stored permission identities are incomplete source evidence. */
export class PermissionStorageScopeError extends Error {

    /** Preserve the identity-scope failure used by readers to reject ambiguous or unrelated stored evidence. */
    constructor() {
        super('Stored permission identity is inconsistent or ambiguous');
        this.name = 'PermissionStorageScopeError';
    }
}
