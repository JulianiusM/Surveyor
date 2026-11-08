import type {PermissionPair, PermissionResourceReference} from './PermissionPolicyTypes';

/** Mechanical connection projection; this contains no business content, contact or token data. */
export interface PermissionConnectionRecord {
    readonly id: string;
    readonly title: string;
    readonly ownerName: string;
    readonly eventId: string | null;
    readonly eventTitle: string | null;
}

/** Connection authority permits identifiers only, independently of ordinary resource entry. */
export interface PermissionConnectionPresentation {
    readonly resource: PermissionResourceReference;
    readonly title: string;
    readonly ownerName: string;
    readonly event: {readonly id: string; readonly title: string} | null;
}

export interface PermissionAssociationBaseline {
    readonly connection: PermissionConnectionPresentation;
    /** Existing current-value comparison evidence, never permission or a writable revision. */
    readonly editToken: string;
}

/** A relationship command retains its actual old association and the separately reviewed selection. */
export interface PermissionAssociationChange {
    readonly eventId: string | null;
    readonly expectedEventId: string | null;
    /** The Event-side operation only unlinks its own currently matching relationship. */
    readonly side?: 'child' | 'event';
    readonly editToken?: string;
    readonly optionalPairs?: readonly PermissionPair[];
}

export interface PermissionInheritanceChange {
    readonly optionalPairs: readonly PermissionPair[];
    readonly editToken?: string;
}

/** Access inspection may disclose optional source choices only under its separate manager qualification. */
export interface PermissionInheritanceBaseline {
    readonly optionalPairs: readonly PermissionPair[];
    readonly editToken: string;
}

export interface PermissionAssociationOutcome {
    readonly changed: boolean;
    readonly eventId: string | null;
}

/** Optional policy editing does not disclose the independently protected Event relationship. */
export interface PermissionInheritanceOutcome {
    readonly changed: boolean;
}
