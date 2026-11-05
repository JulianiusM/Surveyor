import type {PermissionHeaderTarget, PermissionInputStorage, PermissionStoredDecision} from './PermissionStorageTypes';
import type {EntityManager} from 'typeorm';
import type {PermissionResourceReference} from './PermissionPolicyTypes';

/** Shared coherent source assembly does not depend on canonical versus compiled policy representation. */
export interface PermissionSourceInput {
    readonly resource: PermissionResourceReference;
    readonly eventId: string | null;
}

export interface PermissionSourcePackage<Input extends PermissionSourceInput> {
    readonly input: Input;
    readonly participant: boolean;
    readonly eventSource: {readonly input: Input; readonly participant: boolean} | null;
}

export type PermissionSourceInputReader<Input extends PermissionSourceInput> = (manager: EntityManager,
    references: readonly PermissionResourceReference[], profileId: string | null) => Promise<readonly Input[]>;

/** Logical evaluation does not invent or expose numeric SQL header IDs. */
export interface PermissionFactsInput extends Omit<PermissionInputStorage, 'personal' | 'audiences'> {
    readonly personal: {readonly target: PermissionHeaderTarget; readonly decisions: readonly PermissionStoredDecision[]} | null;
    readonly audiences: readonly {readonly target: PermissionHeaderTarget; readonly decisions: readonly PermissionStoredDecision[]}[];
}

/** Mechanical source reads; audience activation, precedence and disclosure belong to the permission feature. */
export interface PermissionSourceStorage extends PermissionSourcePackage<PermissionInputStorage> {}
