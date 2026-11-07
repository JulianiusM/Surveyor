import type {PermissionHistoricalDecision, PermissionCellParent, PermissionStoredPair, PermissionPolicyDataSourceRow} from './PermissionStorageTypes';
import type {PermissionPolicyTarget, PermissionResourceReference, PermissionRecipient, PermissionEvaluationRequest, PermissionExplicitValue} from './PermissionPolicyTypes';

/** Canonical finite data on one existing SQL policy row; there is no cell tracking or rule language. */
export interface CanonicalPolicyDocument {
    readonly version: 1;
    readonly cells: readonly PermissionHistoricalDecision[];
}

/** Writer-derived vectors. The layout identifies byte encoding; permanent pair identities own bit meaning. */
export interface CompiledPermissionFrame {
    readonly layout: string;
    readonly allow: readonly number[];
    readonly deny: readonly number[];
}

export interface PreparedPolicyRecord {
    readonly canonical: CanonicalPolicyDocument;
    readonly compiled: CompiledPermissionFrame;
}

/** Current canonical data returned on the existing command's held manager. */
export interface ExistingPolicyRecord extends PreparedPolicyRecord {
    readonly parent: PermissionCellParent;
}

/** Direct Group membership and personal selection were proved by the source DBAL, not this structural DTO. */
export interface PermissionCompiledPolicySource {
    readonly target: PermissionPolicyTarget;
    readonly compiled: CompiledPermissionFrame;
}

/** Minimal ordinary projection: no canonical JSON, rosters, names, link secrets or per-cell objects. */
export interface PermissionCompiledInputStorage {
    readonly resource: PermissionResourceReference;
    readonly exists: boolean;
    readonly ownerProfileId: string | null;
    readonly eventId: string | null;
    readonly policies: readonly PermissionCompiledPolicySource[];
    readonly acceptedPairs: readonly PermissionStoredPair[];
}

/** One coherent local/Event package produced before the normal read transaction completes. */
export interface PermissionCompiledSourceStorage {
    readonly input: PermissionCompiledInputStorage;
    readonly participant: boolean;
    readonly eventSource: {
        readonly input: PermissionCompiledInputStorage;
        readonly participant: boolean;
    } | null;
}

/** One committed compiled graph read; the source owner validates registration scope and assembles requested packages. */
export interface PermissionCompiledSourceRead {
    readonly inputs: readonly PermissionCompiledInputStorage[];
    readonly registrationReferences: readonly {readonly profileId: string; readonly eventId: string}[];
    readonly participantEventIds: readonly string[];
}

/** Private positional UNION transport. UUIDs use common text; exact symbolic pair identifiers remain binary until decoded. */
export interface PermissionCompiledSourceRow extends PermissionPolicyDataSourceRow {
    readonly kind: 'root' | 'personal' | 'audience' | 'group' | 'accepted' | 'profile' | 'registration' | 'participant';
    readonly scopeType: string | null;
    readonly scopeId: string | null;
    readonly resourceType: string | null;
    readonly resourceId: string | null;
    readonly policyId: number | null;
    readonly groupId: string | null;
    readonly profileId: string | null;
    readonly memberGroupId: string | null;
    readonly audience: string | null;
    readonly capability: Buffer | null;
    readonly responsibility: Buffer | null;
    readonly ownerProfileId: string | null;
    readonly eventId: string | null;
    readonly physicalCandidateId: string | null;
}

/** ORM raw UNION metadata may expose a physical INT header as canonical decimal text. */
export interface PermissionCompiledSourceTransportRow extends Omit<PermissionCompiledSourceRow, 'policyId'> {
    readonly policyId: number | string | null;
}

/** Data-free ORM statement shape. Every authority-bearing request value is supplied through a fresh input slot. */
export interface PermissionCompiledReadTemplate {
    readonly sql: string;
    readonly constants: Readonly<Record<string, string | number | boolean | null>>;
    readonly bindings: readonly {
        readonly parameter: string;
        readonly input: 'resourceId' | 'profileId' | 'canonicalProfileId' | 'maxCompiledBytes';
    }[];
}

/** Complete ordinary result only. Detailed/protected winners have their separate fresh contract. */
export interface PreparedPermissionMask {
    readonly resource: PermissionResourceReference;
    readonly recipient: PermissionRecipient;
    readonly layout: string;
    readonly allowed: readonly number[];
    readonly explicitDeny: readonly number[];
    readonly protectedOwner: boolean;
}

/** Captured requested bits only; it contains no source data or permission result. */
export interface PermissionSelectionMask {
    readonly resourceType: PermissionResourceReference['resourceType'];
    readonly words: readonly number[];
}

export type PermissionPreparedResult = {readonly status: 'complete'; readonly policy: PreparedPermissionMask}
    | {readonly status: 'failed'; readonly reason: 'unavailable' | 'incomplete'};

export type PermissionCheckResult = {readonly status: 'complete'; readonly allowed: boolean}
    | {readonly status: 'failed'; readonly reason: 'unavailable' | 'incomplete'};

/** The full mask is independent of the requested subset; privileged local-policy inspection is a fresh API. */
export type PermissionPreparedRequest = Omit<PermissionEvaluationRequest, 'pairs' | 'localPolicy'>;

/** An operation's immutable required mask is captured once; each invocation supplies only current actor/resource scope. */
export type PermissionPreparedCheck = (request: PermissionPreparedRequest) => Promise<PermissionCheckResult>;

/** Persisted JSON tuples carry their own symbolic identities; the bit ledger is not canonical authority. */
export type StoredCanonicalPermissionCell = readonly [
    capability: string,
    responsibility: string,
    value: PermissionExplicitValue
];

export interface StoredCanonicalPolicyDocument {
    readonly version: 1;
    readonly cells: readonly StoredCanonicalPermissionCell[];
}

/** Minimal physical compiled projection shared by raw SQL reads and hydrated embedded policy columns. */
export interface StoredCompiledPermissionFrame {
    readonly layout: string | null;
    readonly allow: Buffer | null;
    readonly deny: Buffer | null;
}
