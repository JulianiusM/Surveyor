/** Missing or incompatible writer-produced evidence is unavailable, never an empty policy. */
export class PermissionCompiledFrameError extends TypeError {

    /** Preserve a source-decoding failure as unavailable evidence rather than ordinary permission denial. */
    constructor(message: string) {
        super(message);
        this.name = 'PermissionCompiledFrameError';
    }
}
