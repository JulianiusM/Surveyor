import type {PermissionAudience, PermissionSourcePosition, PermissionSourceReference} from './PermissionPolicyTypes';

/** The same finite precedence calculation runs over booleans and bound SQL predicates. */
export interface PermissionDecisionInput<T> {
    readonly allow: T;
    readonly deny: T;
}

export interface PermissionDecisionAlgebra<T> {
    readonly falseValue: T;
    and(left: T, right: T): T;
    or(left: T, right: T): T;
    not(value: T): T;
    choose(condition: T, whenTrue: T, whenFalse: T): T;
}

export interface PermissionResolutionSlot {
    readonly position: PermissionSourcePosition;
    readonly origin: 'local' | 'event';
}

/** Feature-selected source scope; DBAL binds this exact subject without inventing audience eligibility. */
export interface PermissionSourceSelector {
    readonly position: PermissionSourcePosition;
    readonly target: {readonly kind: 'audience'; readonly audience: PermissionAudience}
        | {readonly kind: 'personal' | 'group'};
    readonly qualification: 'always' | 'participant' | 'never';
}

/** Disclosure is separately admitted by the caller; local AD inspection grants no upstream roster access. */
export type PermissionSourceDisclosure = (source: PermissionSourceReference) => boolean;
