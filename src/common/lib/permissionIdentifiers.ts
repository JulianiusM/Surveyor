import type {PermissionIdentifierKind} from '../../types/PermissionPolicyTypes';

/** Shared symbolic key mechanics; counts of declared capabilities and responsibilities remain unbounded. */
export const PERMISSION_IDENTIFIER_LIMITS = Object.freeze({capability: 96, responsibility: 24});

/** Preserve logical Unicode code-point limits without normalizing, trimming or imposing a symbolic grammar. */
export function isPermissionIdentifier(value: unknown, kind: PermissionIdentifierKind): value is string {
    return typeof value === 'string' && value.length > 0 && value.isWellFormed()
        && Array.from(value).length <= PERMISSION_IDENTIFIER_LIMITS[kind];
}

/** Preserve exact tuple identity even when either independently declared string contains punctuation. */
export function permissionPairKey(capability: string, responsibility: string): string {
    return JSON.stringify([capability, responsibility]);
}
