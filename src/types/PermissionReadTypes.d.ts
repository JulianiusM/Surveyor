import type {EntityManager} from 'typeorm';
import type {PermissionPair, PermissionRecipient, PermissionResourceReference} from './PermissionPolicyTypes';
import type {SessionLike} from './PermissionTypes';

/** Source-read requests receive admitted application identity, never a caller-selected permission branch. */
export interface PermissionResourceReadRequest {
    readonly resource: PermissionResourceReference;
    readonly session: SessionLike;
}

/** Callback-local boolean authority; no upstream settings, membership or winning-source identity is disclosed. */
export interface PermissionReadContext {
    readonly resource: PermissionResourceReference;
    readonly recipient: PermissionRecipient;
    readonly allowedPairs: readonly PermissionPair[];
}

/** The actual source owner reads and projects on this one snapshot only after ordinary Read admission. */
export type PermissionResourceReadAction<Result> = (manager: EntityManager, context: PermissionReadContext) => Promise<Result>;

/** Synchronously captured scalar identity; it supplies no authority until current source control is checked. */
export interface CapturedPermissionReader {
    readonly session: SessionLike;
    readonly recipient: PermissionRecipient;
}

export interface CapturedPermissionResourceRead extends CapturedPermissionReader {
    readonly resource: PermissionResourceReference;
}

/** Discovery admits actual identity without requiring any one resource to be readable in advance. */
export type PermissionActorReadAction<Result> = (manager: EntityManager, recipient: PermissionRecipient) => Promise<Result>;
