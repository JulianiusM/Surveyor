/** Prepared normalized creation contracts retain the actual creation transaction and original server Session generation. */
import type {EntityManager} from 'typeorm';
import type {Event} from '../../backend/modules/database/entities/event/Event';
import type {ApiSessionAdmissionEvidence} from './ApiServerTypes';
import type {PermissionCell, PermissionHeaderTarget, PermissionListPlanResourceType, PermissionPair, PreparedPolicyRecord} from './PermissionTypes';
import type {EntityCreationResultContract, NormalizedPermissionCreationSettingsContract,
    NormalizedPermissionInitialGroupContract, NormalizedPermissionInitialPolicyContract,
    NormalizedPackingDuplicateContract, NormalizedDriversDuplicateContract, NormalizedActivityDuplicateContract,
    NormalizedEventDuplicateContract} from '../shared/ApiSchemas';

/** Exact generated copied-content result selected by the actual finite source host. */
export interface PermissionDuplicateResults {
    packing: NormalizedPackingDuplicateContract;
    drivers: NormalizedDriversDuplicateContract;
    activity: NormalizedActivityDuplicateContract;
    event: NormalizedEventDuplicateContract;
}

/** No source policy or source association enters this generated destination creation draft. */
export type PermissionDuplicateFor<Type extends PermissionCreationResourceType> = PermissionDuplicateResults[Type];

/** A new personal/audience header has no existing-root comparison token or source Group identity. */
export type PermissionInitialPolicy = Omit<NormalizedPermissionInitialPolicyContract, 'target' | 'cells'> & {
    readonly target: PermissionHeaderTarget;
    readonly cells: readonly PermissionCell[];
};

/** One final new header's compiler-produced record, with explicit Inherit already removed by the shared merger. */
export interface PermissionInitialPolicyRecord {
    readonly target: PermissionHeaderTarget;
    readonly prepared: PreparedPolicyRecord;
}

/** New Group members are complete pre-Event Profile references; no stored Group is copied. */
export type PermissionInitialGroup = Omit<NormalizedPermissionInitialGroupContract, 'cells' | 'members'> & {
    readonly cells: readonly PermissionCell[];
    readonly members: readonly string[];
};

/** Omitted optional pairs select the finite new-association starter; explicit empty remains empty. */
export type PermissionCreationSettings = Omit<NormalizedPermissionCreationSettingsContract, 'policies' | 'groups' | 'optionalPairs'> & {
    readonly policies: readonly PermissionInitialPolicy[];
    readonly groups: readonly PermissionInitialGroup[];
    readonly optionalPairs?: readonly PermissionPair[];
};

/** Insert actual feature rows using this held manager and backend-allocated creation-only root ID. */
export type PermissionRootCreation = (manager: EntityManager, rootId: string, ownerId: string, event: Event | null) => Promise<string>;

/** Validate/serialize the actual receipt while root, children and all submitted settings can still roll back. */
export type PermissionCreationPreparation = (result: EntityCreationResultContract) => void | Promise<void>;

/** Prepare one native root writer from its admitted request upload before normalized creation starts. */
export type PermissionCreationFileRequest = (headerPath: string | undefined) => Omit<PermissionCreationRequest, 'prepare'>;

/** A captured source entry creates one root and final normalized settings without entering administration after FK locks. */
export interface PermissionCreationRequest {
    readonly resourceType: PermissionCreationResourceType;
    readonly eventId: string | null;
    readonly admission: ApiSessionAdmissionEvidence;
    readonly settings: NormalizedPermissionCreationSettingsContract;
    readonly insert: PermissionRootCreation;
    readonly prepare: PermissionCreationPreparation;
}

/** Prepared creation includes the independent Event root and the three currently supported list/plan hosts. */
export type PermissionCreationResourceType = PermissionListPlanResourceType | 'event';
