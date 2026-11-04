import type {PermissionInputStorage} from './PermissionStorageTypes';

/** Mechanical source reads; audience activation, precedence and disclosure belong to the permission feature. */
export interface PermissionSourceStorage {
    readonly input: PermissionInputStorage;
    readonly participant: boolean;
    readonly eventSource: {
        readonly input: PermissionInputStorage;
        readonly participant: boolean;
    } | null;
}
