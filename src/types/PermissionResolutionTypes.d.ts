import type {PermissionAudience, PermissionEvaluationRequest, PermissionSourceLoad, PermissionSourcePosition,
    PermissionSourceReference} from './PermissionPolicyTypes';

/** One synchronous batch entry; compiled source indexes live only for this invocation. */
export interface PermissionFactsEvaluationInput {
    readonly request: PermissionEvaluationRequest;
    readonly load: PermissionSourceLoad;
}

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

/** Logical source facts shared by boolean/word evaluation and bound SQL, without database aliases. */
export interface PermissionEventResolutionFacts<T> {
    readonly decisions: readonly PermissionDecisionInput<T>[];
    readonly owner: T;
    readonly participant: T;
    readonly applicable: T;
}

export interface PermissionLocalResolutionFacts<T> {
    readonly decisions: readonly PermissionDecisionInput<T>[];
    readonly participant: T;
    readonly accepted: T;
    readonly eventAllowed: T;
    readonly eventParticipant: T;
    readonly mandatoryPairs: T;
    eventWinner(position: number): T;
}

export interface PermissionResolutionInputs<T> {
    readonly decisions: readonly PermissionDecisionInput<T>[];
    readonly mandatory: T;
}

export interface PermissionEffectiveResolutionFacts<T> extends PermissionResolutionInputs<T> {
    readonly complete: T;
    readonly owner: T;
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
