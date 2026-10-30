import type {
    PermissionAudience, PermissionCapabilityId, PermissionLocalValue, PermissionPair, PermissionPolicyTarget,
    PermissionResourceType,
} from './PermissionPolicyTypes';

/** One explicit local editor value; Inherit becomes decision absence only at persistence. */
export interface PermissionCell extends PermissionPair {
    readonly value: PermissionLocalValue;
}

/** One selected local policy, including sparse untouched values and unusual valid combinations. */
export interface PermissionPolicyDraft {
    readonly resourceType: PermissionResourceType;
    /** Absent for a new creation draft; existing-root transformations retain this exact draft identity. */
    readonly resourceId?: string;
    readonly target: PermissionPolicyTarget;
    readonly cells: readonly PermissionCell[];
}

/**
 * Known creation inputs, not effective rights. Every settled operation starter can be covered
 * while other valid shared-policy cells remain unselected; partial is never all-Inherit.
 */
export interface PermissionCreationDefaults {
    readonly resourceType: PermissionResourceType;
    readonly completeness: 'complete' | 'partial';
    readonly policies: readonly PermissionPolicyDraft[];
    /** Pairs whose audience inputs were not selected; they are omitted from every returned policy. */
    readonly unresolved: readonly PermissionPair[];
}

/** Currently adopted list/plan hosts; neither Event parenting nor Survey adoption is inferred. */
export type PermissionListPlanResourceType = 'packing' | 'drivers' | 'activity';

/**
 * Pure D1 starter for a new association, separate from local audience defaults and D2 conversion.
 * These pairs accept matching Event sources; selecting them grants no authority by itself.
 */
export interface PermissionInheritanceDefaults {
    readonly resourceType: PermissionListPlanResourceType;
    readonly sourceResourceType: 'event';
    /** Finite optional selections owned by the new association; no future key is automatically added. */
    readonly optionalPairs: readonly PermissionPair[];
    /** Positive-only connection Use floor, not persisted or deselectable as optional acceptance. */
    readonly mandatoryPairs: readonly PermissionPair[];
}

/** The approved four manual tasks are input transformations rather than stored roles. */
export type PermissionTaskPresetId = 'basic-reading' | 'self-contribution' | 'own-item-authoring'
    | 'assignment-coordination';

export type PermissionPresetResourceType = PermissionListPlanResourceType;

export interface PermissionTaskPreset {
    readonly id: PermissionTaskPresetId;
    readonly capabilities: readonly PermissionCapabilityId[];
}

/** A deliberately selected policy receives only the listed local changes. */
export interface PermissionPolicyPatch {
    readonly resourceType: PermissionResourceType;
    readonly resourceId?: string;
    readonly target: PermissionPolicyTarget;
    readonly changes: readonly PermissionCell[];
}

/** A fixed preset is refused as a whole when a declared cell cannot be edited. */
export type PermissionPresetResult = {readonly status: 'ready'; readonly patch: PermissionPolicyPatch}
    | {readonly status: 'blocked'; readonly blocked: readonly PermissionPair[]};

/** Bulk scope is the selected responsibility's currently editable cells, independent of collapsed UI sections. */
export interface PermissionBulkResult {
    readonly patch: PermissionPolicyPatch;
    readonly excluded: readonly PermissionPair[];
}

/** An audience's known initializer is independent from accepted Event source pairs. */
export interface PermissionAudienceInitializer {
    readonly audience: PermissionAudience;
    readonly allowedCapabilities: readonly PermissionCapabilityId[];
}
