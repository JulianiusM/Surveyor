import type {EntityManager} from 'typeorm';
import type {DatabaseManagerAction} from './UtilTypes';
import type {PermissionHeaderTarget, PermissionStoredDecision} from './PermissionStorageTypes';
import type {PermissionPair, PermissionResourceReference} from './PermissionPolicyTypes';

/** Logical evaluation does not invent or expose numeric SQL header IDs. */
export interface PermissionFactsInput {
    readonly resource: PermissionResourceReference;
    readonly exists: boolean;
    readonly ownerProfileId: string | null;
    readonly eventId: string | null;
    readonly personal: {readonly target: PermissionHeaderTarget; readonly decisions: readonly PermissionStoredDecision[]} | null;
    readonly audiences: readonly {readonly target: PermissionHeaderTarget; readonly decisions: readonly PermissionStoredDecision[]}[];
    readonly groups: readonly {readonly id: string; readonly decisions: readonly PermissionStoredDecision[]}[];
    readonly acceptedPairs: readonly PermissionPair[];
}

export type PermissionReadAdmissionSuccess = () => void;

export type PermissionReadAdmissionFailure = (error: Error) => void;

export type CapturedPermissionRead<T, Input> = (manager: EntityManager, input: Input) => Promise<T>;

export type PermissionReadCapture<Input> = () => Input;

/** Formation reserves logical waiting members before the evaluator retains their batch entries. */
export interface PermissionReadBatchAdmission {
    /** Reserve one additional member against the same earliest deadline; never opens a connection. */
    include(): void;
    /** Close the batch, enter the shared FIFO admission and finish one held snapshot before returning. */
    run<T>(action: DatabaseManagerAction<T>): Promise<T>;
}
