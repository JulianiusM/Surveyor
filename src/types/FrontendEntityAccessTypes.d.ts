import type {components} from './api/v1';
import type {FrontendRequestScope, FrontendMetadataSnapshot} from './FrontendUiTypes';
import type {useCommand} from '../frontend/composables/command';

/** Entity root settings use the same admitted ACL presentation. */
export interface EntityAccessProjection {
    settingsToken: string;
    access: components['schemas']['EntityAccess'] | null;
}

/** Inject existing feature operations; shared controls never select endpoints or grants. */
export interface EntityAccessOperations {
    profiles(id: string, query: string, scope: FrontendRequestScope, signal?: AbortSignal): Promise<components['schemas']['EntityAdministratorProfileOptions']>;
    setDefaults(id: string, patch: components['schemas']['PermissionDefaultsPatch'], token: string, scope: FrontendRequestScope): Promise<unknown>;
    addAdmin(id: string, input: components['schemas']['EntityAdministratorInput'], token: string, scope: FrontendRequestScope): Promise<unknown>;
    updateAdmin(id: string, profileId: string, mask: number, token: string, scope: FrontendRequestScope): Promise<unknown>;
    removeAdmin(id: string, profileId: string, token: string, scope: FrontendRequestScope): Promise<unknown>;
}

/** The parent owns complete-dialog locking, dismissal and causal fresh reads. */
export interface EntityAccessEditorProps {
    resourceId: string;
    settings: EntityAccessProjection;
    operations: EntityAccessOperations;
    command: ReturnType<typeof useCommand>;
    profileKey: (query: string) => readonly unknown[];
    profileFamily: readonly unknown[];
    blocked: boolean;
    controlsPending: boolean;
}

export type EntityAccessSettings = EntityAccessEditorProps['settings'];

export type EntityAccessDefaults = components['schemas']['PermissionDefaults'];

export type EntityAccessDefaultsSnapshot = FrontendMetadataSnapshot<EntityAccessDefaults>;

export type EntityAccessEditorPendingActionKindId = {kind: 'defaults' | 'add' | 'save' | 'remove'; id?: string};

export type EntityAccessEditorAdminsOriginalValue = {original: number; value: number; token: string; name: string;
isGuest: boolean; regrantReviewed?: boolean; confirmed?: number};

export type AudiencePermissionsProps = {
    modelValue: components['schemas']['PermissionDefaults'];
    permissions: components['schemas']['PermissionDefinition'][];
    presets: components['schemas']['PermissionPreset'][];
    prefix: string;
    disabled?: boolean;
    /** Only a local SSR draft owner may synchronize pre-hydration mask edits. */
    hydrationDraft?: boolean;
};

export type AudiencePermissionsEmits = {
    'update:modelValue': [
        value: components['schemas']['PermissionDefaults']
    ];
};

/** Inherited hydration opt-in applies only to local mask inputs, never preset/select-all buttons. */
export interface PermissionFieldsProps extends Omit<AudiencePermissionsProps, 'modelValue'> {
    modelValue: number;
}

export type PermissionFieldsEmits = {
    'update:modelValue': [
        mask: number
    ];
};

export type PermissionFieldsPermissionGroupsCategoryPermissions = {
    category: string;
    permissions: components['schemas']['PermissionDefinition'][];
};
