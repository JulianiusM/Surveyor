/** Capacity failure is unavailable authority evidence, never a recipient's permission Deny. */
export class PermissionReadAdmissionError extends Error {

    /** Identify bounded read admission failure without turning unavailable evidence into a permission denial. */
    constructor() {
        super('Permission read admission is unavailable');
        this.name = 'PermissionReadAdmissionError';
    }
}
