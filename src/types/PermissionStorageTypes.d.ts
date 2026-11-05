import type {PermissionAudience, PermissionExplicitValue, PermissionPair, PermissionPolicyTarget, PermissionResourceReference} from './PermissionPolicyTypes';
import type {EntityManager} from 'typeorm';
import type {ArchiveTarget, LockedArchiveContext} from './ArchiveTypes';
import type {ProfileReferenceFact} from './UserTypes';
import type {Session} from '../backend/modules/database/entities/session/Session';

/** Actual locked facts for one command, never authority or a caller-constructible lock marker. */
export interface PermissionWriteContext extends LockedArchiveContext {
    readonly profileReferences: readonly ProfileReferenceFact[];
}

export interface PermissionWriteOptions {
    readonly additionalEventIds?: readonly string[];
    /** Only operations already owning Session admission select this existing first lock stage. */
    readonly session?: {
        readonly id: string;
        readonly validate: (stored: Session | null) => void | Promise<void>;
    };
}

export type PermissionWriteAction<T> = (manager: EntityManager, context: PermissionWriteContext) => Promise<T>;

export type PermissionHeaderTarget = Exclude<PermissionPolicyTarget, {readonly kind: 'group'}>;

/** Numeric headers have separate namespaces; a bare policy ID is never sufficient. */
export interface PermissionPolicyHandle {
    readonly kind: 'personal' | 'audience';
    readonly id: number;
}

export interface PermissionStoredDecision extends PermissionPair {
    readonly value: PermissionExplicitValue;
}

/** Exact inline SQL projection; compiled-only readers deliberately omit the canonical JSON column. */
export interface PermissionPolicyDataSourceRow {
    readonly canonical?: unknown;
    readonly layout: string | null;
    readonly allow0: number | null;
    readonly allow1: number | null;
    readonly allow2: number | null;
    readonly allow3: number | null;
    readonly allow4: number | null;
    readonly allow5: number | null;
    readonly deny0: number | null;
    readonly deny1: number | null;
    readonly deny2: number | null;
    readonly deny3: number | null;
    readonly deny4: number | null;
    readonly deny5: number | null;
}

/** Separate numeric policy namespaces retain each actual parent even when its canonical cell list is empty. */
export interface PermissionPolicySourceRow extends PermissionResourceReference, PermissionPolicyDataSourceRow {
    readonly id: number;
    readonly profileId: string | null;
    readonly audience: PermissionAudience | null;
}

/** Recipient-scoped Group/member headers, excluding repeated cells, rosters, names and tracking. */
export interface PermissionGroupSourceRow extends PermissionResourceReference, PermissionPolicyDataSourceRow {
    readonly groupId: string;
    readonly memberProfileId: string;
    readonly memberGroupId: string;
}

/** Raw persistence facts; the permission feature owns applicability, precedence and disclosure. */
export interface PermissionStoredPolicy extends PermissionPolicyHandle {
    readonly target: PermissionHeaderTarget;
    readonly decisions: readonly PermissionStoredDecision[];
}

export interface PermissionStoredGroup {
    readonly id: string;
    readonly name: string;
    readonly memberProfileIds: readonly string[];
    readonly decisions: readonly PermissionStoredDecision[];
}

/** Complete local editor facts, excluding links and their separate token-delivery boundary. */
export interface PermissionAccessStorage {
    readonly resource: PermissionResourceReference;
    readonly personal: readonly PermissionStoredPolicy[];
    readonly audiences: readonly PermissionStoredPolicy[];
    readonly groups: readonly PermissionStoredGroup[];
    readonly acceptedPairs: readonly PermissionPair[];
}

/** Minimal recipient facts without other personal policies, member rosters, group names or link secrets. */
export interface PermissionInputStorage {
    readonly resource: PermissionResourceReference;
    readonly exists: boolean;
    readonly ownerProfileId: string | null;
    readonly eventId: string | null;
    readonly personal: PermissionStoredPolicy | null;
    readonly audiences: readonly PermissionStoredPolicy[];
    readonly groups: readonly {readonly id: string; readonly decisions: readonly PermissionStoredDecision[]}[];
    readonly acceptedPairs: readonly PermissionPair[];
}

export interface PermissionLinkInsert {
    readonly resource: PermissionResourceReference;
    /** Omission uses the existing generator; an explicit value is for internal imports/fixtures. */
    readonly token?: string;
    readonly issuerProfileId: string;
    readonly pairs: readonly PermissionPair[];
    readonly remainingUses?: number | null;
    readonly expiresAt?: Date | null;
}

/** A fixed definition survives creator deletion. This projection never contains its token. */
export interface PermissionStoredLink {
    readonly id: string;
    readonly issuerProfileId: string;
    readonly remainingUses: number | null;
    readonly expiresAt: Date | null;
    readonly revoked: boolean;
    readonly pairs: readonly PermissionPair[];
}

export interface PermissionLinkMetadataPatch {
    readonly remainingUses?: number | null;
    readonly expiresAt?: Date | null;
}

/** The namespace selects the actual FK owner; scalar write mechanics remain shared. */
export type PermissionCellParent = {readonly kind: 'personal' | 'audience'; readonly id: number}
    | {readonly kind: 'group'; readonly id: string};
/** Full-pass worker facts; unknown references remain untouched and are reported without disclosing identities. */
export interface PermissionCleanupResult {
    readonly removedResources: number;
    readonly preservedReferences: number;
}

/** Raw maintenance references may name unsupported resources; the feature decides their disposition. */
export interface PermissionCleanupReference {
    readonly resourceType: string;
    readonly resourceId: string;
}

export type PermissionResourceVisitor = (reference: PermissionCleanupReference) => Promise<void>;

/** The admitted domain operation retains its existing deletion DBAL on the cleanup transaction. */
export type PermissionCleanupDeletion<Result = void> = (manager: EntityManager, root: ArchiveTarget) => Promise<Result>;

/** Existing feature admission consumes the held Root before any cleanup or domain mutation. */
export type PermissionCleanupAdmission = (manager: EntityManager, root: ArchiveTarget) => void | Promise<void>;
