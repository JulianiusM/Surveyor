import type {Profile} from '../backend/modules/database/entities/user/Profile';
import type {
    PermissionExplanation, PermissionPair, PermissionPolicyTarget, PermissionRecipient, PermissionResourceReference,
} from './PermissionPolicyTypes';
import type {PermissionStoredDecision} from './PermissionStorageTypes';

/** The caller supplies current admitted viewer/control, as for P3; these structural scalars do not authenticate.
 * The viewer remains separate from the locally selected policy subject. */
export interface PermissionInspectionRequest {
    readonly resource: PermissionResourceReference;
    readonly recipient: PermissionRecipient;
}

/** Only exact admitted Profile identities and display names belong in Access projections. */
export type PermissionInspectionIdentity = Pick<Profile, 'id' | 'name'>;

export interface PermissionInspectedPolicy {
    readonly target: PermissionPolicyTarget;
    readonly decisions: readonly PermissionStoredDecision[];
}

/** Empty, Deny-only and guest headers retain their stable Profile selection identity. */
export interface PermissionInspectedPersonalPolicy extends PermissionInspectedPolicy {
    readonly target: Extract<PermissionPolicyTarget, {readonly kind: 'personal'}>;
    readonly name: string;
}

/** AD permits the exact member total, while the roster needs independent full G03 qualification. */
export interface PermissionInspectedGroup {
    readonly id: string;
    readonly name: string;
    readonly decisions: readonly PermissionStoredDecision[];
    readonly memberCount: number;
}

/** This projection deliberately contains no link tokens, raw source references or direct member identities. */
export interface PermissionAccessInspection {
    readonly resource: PermissionResourceReference;
    readonly audiences: readonly PermissionInspectedPolicy[];
    readonly personal: readonly PermissionInspectedPersonalPolicy[];
    readonly groups: readonly PermissionInspectedGroup[];
    readonly acceptedPairs: readonly PermissionPair[];
    readonly effective: readonly PermissionExplanation[];
}

/** The selected personal header's actual current account branch determines its effective results. */
export interface PermissionRecipientInspection extends PermissionInspectionIdentity {
    readonly effective: readonly PermissionExplanation[];
}

export interface PermissionGroupMembersInspection {
    readonly groupId: string;
    readonly members: readonly PermissionInspectionIdentity[];
}
