import type {PermissionReadFailureReason} from './PermissionPolicyTypes';
import type {SelectQueryBuilder, EntityManager} from 'typeorm';
import type {PermissionPair, PermissionQuerySelection} from './PermissionPolicyTypes';
import type {ObjectLiteral} from 'typeorm';
import type {PermissionStoredPair} from './PermissionStorageTypes';
import type {PermissionDecisionAlgebra, PermissionEffectiveResolutionFacts, PermissionEventResolutionFacts,
    PermissionLocalResolutionFacts, PermissionResolutionInputs, PermissionSourceSelector, PermissionWinnerChoice} from './PermissionResolutionTypes';

export interface PermissionQueryIntegrity {
    readonly missingEvent: boolean;
    readonly invalidIdentity: boolean;
    readonly invalidCompiled: boolean;
}

/** Encoding facts supplied by the permission feature; SQL only inspects stored numeric fields. */
export interface PermissionQueryFrame {
    readonly layout: string;
    readonly supported: readonly number[];
    readonly recognized: readonly number[];
    readonly acceptedPairs: readonly PermissionStoredPair[];
}

/** Exact finite relational labels supplied by the feature; malformed stored spellings remain failures. */
export interface PermissionQueryVocabulary {
    readonly audiences: readonly string[];
}

/** One nonempty requested word, with finite acceptance cells and feature-owned qualification masks. */
export interface PermissionQueryWord {
    readonly index: number;
    readonly required: number;
    readonly eventApplicable: number;
    readonly mandatory: number;
    readonly pairs: readonly (PermissionPair & {readonly mask: number})[];
}

/** Private mutable construction state, published as PermissionQueryWord after collecting its requested pairs. */
export interface PermissionQueryWordDraft {
    index: number;
    required: number;
    eventApplicable: number;
    mandatory: number;
    pairs: (PermissionPair & {readonly mask: number})[];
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

export type PermissionQueryEventFacts<T> = PermissionEventResolutionFacts<T>;
export type PermissionQueryLocalFacts<T> = PermissionLocalResolutionFacts<T>;
export type PermissionQueryInputs<T> = PermissionResolutionInputs<T>;
export type PermissionQueryEffectiveFacts<T> = PermissionEffectiveResolutionFacts<T>;

/** Logical permission facts have no SQL aliases, column names or presence encoding. */
export interface PermissionQuerySemantics {
    readonly sources: readonly PermissionSourceSelector[];
    readonly words: readonly PermissionQueryWord[];
    event<T, Winner>(facts: PermissionQueryEventFacts<T>, algebra: PermissionDecisionAlgebra<T>,
        chooseWinner: PermissionWinnerChoice<T, Winner>, empty: Winner): {allow: T; winner: Winner};
    inputs<T>(facts: PermissionQueryLocalFacts<T>, algebra: PermissionDecisionAlgebra<T>): PermissionQueryInputs<T>;
    effective<T>(facts: PermissionQueryEffectiveFacts<T>, algebra: PermissionDecisionAlgebra<T>): T;
}

/** The feature supplies each selected pair's semantics; DBAL owns word-based relational projection and composition. */
export type PermissionQuerySemanticsFactory = (selection: PermissionQuerySelection) => PermissionQuerySemantics;

/** A failed source read cannot be presented as an empty authorized selection. */
export type PermissionQueryResult<T> = {readonly status: 'complete'; readonly value: T}
    | {readonly status: 'failed'; readonly reason: PermissionReadFailureReason};

export type PermissionQueryIntegrityRow = {invalidIdentity: string | number; invalidCompiled: string | number};

export type PermissionQueryAction<T> = (query: SelectQueryBuilder<ObjectLiteral>, manager: EntityManager) => Promise<T>;

export type PermissionQuerySourceOrigin = 'l' | 'e';

export type PermissionQuerySourceState = 'complete' | PermissionReadFailureReason;
