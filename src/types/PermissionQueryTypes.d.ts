import type {PermissionQuerySelection, PermissionResourceType} from './PermissionPolicyTypes';
import type {ObjectLiteral} from 'typeorm';
import type {PermissionDecisionAlgebra, PermissionDecisionInput, PermissionSourceSelector} from './PermissionResolutionTypes';

/** Internal distinct source vocabulary, never recipient-facing policy or roster data. */
export interface PermissionQueryIntegrityRow {
    readonly resourceType: PermissionResourceType;
    readonly storedResourceType: string;
    readonly capability: string | null;
    readonly responsibility: string | null;
    readonly value: string | null;
    readonly audience: string | null;
    readonly kind: 'decision' | 'accepted';
}

export interface PermissionQueryIntegrity {
    readonly missingEvent: boolean;
    readonly invalidIdentity: boolean;
    readonly rows: readonly PermissionQueryIntegrityRow[];
}

/** Candidate construction precedes authorization; execution, projection and pagination are unavailable here. */
export interface PermissionQueryScopeBuilder {
    readonly alias: string;
    where(condition: string | ObjectLiteral | ObjectLiteral[], parameters?: ObjectLiteral): this;
    andWhere(condition: string | ObjectLiteral | ObjectLiteral[], parameters?: ObjectLiteral): this;
    orWhere(condition: string | ObjectLiteral | ObjectLiteral[], parameters?: ObjectLiteral): this;
    innerJoin(relation: string, alias: string, condition?: string, parameters?: ObjectLiteral): this;
    leftJoin(relation: string, alias: string, condition?: string, parameters?: ObjectLiteral): this;
    setParameter(key: string, value: unknown): this;
    setParameters(parameters: ObjectLiteral): this;
}

/** An explicit empty constraint selects the whole root kind; later result filters cannot widen this scope. */
export type PermissionQueryScope = (query: PermissionQueryScopeBuilder) => void;

export interface PermissionQueryEventFacts<T> {
    readonly decisions: readonly PermissionDecisionInput<T>[];
    readonly owner: T;
    readonly participant: T;
}

export interface PermissionQueryLocalFacts<T> {
    readonly decisions: readonly PermissionDecisionInput<T>[];
    readonly participant: T;
    readonly accepted: T;
    readonly eventAllowed: T;
    readonly eventParticipant: T;
    eventWinner(position: number): T;
}

export interface PermissionQueryInputs<T> {
    readonly decisions: readonly PermissionDecisionInput<T>[];
    readonly mandatory: T;
}

export interface PermissionQueryEffectiveFacts<T> extends PermissionQueryInputs<T> {
    readonly complete: T;
    readonly owner: T;
}

/** Logical permission facts have no SQL aliases, column names or presence encoding. */
export interface PermissionQuerySemantics {
    readonly sources: readonly PermissionSourceSelector[];
    readonly eventApplicable: readonly boolean[];
    event<T, Winner>(index: number, facts: PermissionQueryEventFacts<T>, algebra: PermissionDecisionAlgebra<T>,
        chooseWinner: (condition: T, position: number, otherwise: Winner) => Winner, empty: Winner): {allow: T; winner: Winner};
    inputs<T>(index: number, facts: PermissionQueryLocalFacts<T>, algebra: PermissionDecisionAlgebra<T>): PermissionQueryInputs<T>;
    effective<T>(facts: PermissionQueryEffectiveFacts<T>, algebra: PermissionDecisionAlgebra<T>): T;
}

/** DBAL may partition physical projections while the feature retains each chunk's complete logical semantics. */
export type PermissionQuerySemanticsFactory = (selection: PermissionQuerySelection) => PermissionQuerySemantics;

/** A failed source read cannot be presented as an empty authorized selection. */
export type PermissionQueryResult<T> = {readonly status: 'complete'; readonly value: T}
    | {readonly status: 'failed'; readonly reason: 'unavailable' | 'incomplete'};
