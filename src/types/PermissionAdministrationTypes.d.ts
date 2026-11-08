import type {EntityManager} from 'typeorm';
import type {SessionLike} from './PermissionTypes';
import type {PermissionCell} from './PermissionDraftTypes';
import type {PermissionPairResult, PermissionPolicyTarget, PermissionRecipient, PermissionResourceReference} from './PermissionPolicyTypes';
import type {PermissionAccessStorage, PermissionStoredGroup, PermissionWriteContext} from './PermissionStorageTypes';
import type {PermissionAssociationChange} from './PermissionAssociationTypes';

/** Callback-local current evidence; never attached to a request or retained as later authority. */
export interface PermissionAdministrationContext {
    readonly resource: PermissionResourceReference;
    readonly session: SessionLike;
    readonly recipient: PermissionRecipient;
    readonly write: PermissionWriteContext;
    readonly authority: readonly PermissionPairResult[];
    readonly access: PermissionAccessStorage;
}

export type PermissionAdministrationAction<Result> = (manager: EntityManager, context: PermissionAdministrationContext) => Promise<Result>;

export interface PermissionPolicyMutation {
    readonly target: PermissionPolicyTarget;
    readonly changes: readonly PermissionCell[];
    readonly editToken: string | undefined;
    /** Only personal entries support explicit Add/Remove; omission edits an existing entry. */
    readonly entry?: 'add' | 'remove';
}

export type PermissionGroupMutation = {
    readonly operation: 'create';
    readonly name: string;
    readonly members: readonly string[];
    readonly changes: readonly PermissionCell[];
} | {
    readonly operation: 'update' | 'delete';
    readonly groupId: string;
    readonly editToken: string | undefined;
    readonly name?: string;
    readonly members?: readonly string[];
    readonly changes?: readonly PermissionCell[];
};

/** One ordinary Save is validated against its pre-change authority and committed atomically. */
export interface PermissionAdministrationSave {
    readonly resource: PermissionResourceReference;
    readonly session: SessionLike;
    readonly policies: readonly PermissionPolicyMutation[];
    readonly groups: readonly PermissionGroupMutation[];
    /** A submitted association shares the ordinary Save's transaction, authority and rollback. */
    readonly association?: PermissionAssociationChange;
}

export interface PermissionPolicyEditBaseline {
    readonly target: PermissionPolicyTarget;
    readonly exists: boolean;
    readonly cells: readonly PermissionCell[];
    readonly editToken: string;
}

export interface PermissionAdministrationSaveResult {
    readonly createdGroupIds: readonly string[];
}

/** Full local roster/baseline is available only under current G03 qualification. */
export interface PermissionGroupEditBaseline extends PermissionStoredGroup {
    readonly editToken: string;
}
