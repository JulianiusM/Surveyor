import type {FrontendResponseStatus, FrontendCommonPage} from './FrontendTypes';
import type {FrontendEditorEmits} from './FrontendComponentTypes';
import type {components, operations} from './api/v1';
import type {
    FrontendRequestScope, FrontendMetadataSnapshot, FrontendEventPickerSource, FrontendPlainMessageKey,
    FrontendMetadataFieldPolicy, FrontendRead, FrontendEventPickerSelection, FrontendImageRead,
} from './FrontendUiTypes';
import type {useCommand} from '../frontend/composables/command';
import type {FrontendListCreationSource, FrontendListCreationCopy} from './FrontendListTypes';
import type {Component} from 'vue';

/** Frontend Entity Access contracts. */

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

/** Frontend Entity Dialog contracts. */

/** Shared root settings presentation; standalone roots have no parent selector. */
export interface EntitySettingsProjection {
    id: string;
    title: string;
    headerUrl: string | null;
    headerVersion: string | null;
    settingsToken: string;
    editableFields: string[];
    currentEvent?: components['schemas']['NullableEntityCurrentEvent'];
    access: components['schemas']['NullableEntityAccess'];
    archive: components['schemas']['EntityArchive'] & {hasAutomaticSchedule?: boolean};
    capabilities: EntitySettingsCapabilities;
}

/** Matching root controls receive explicit admitted actions, independent of any
 * feature's complete settings response or additional feature-specific actions. */
export interface EntitySettingsCapabilities {
    editHeader: boolean;
    managePermissions: boolean;
    duplicate: boolean;
    remove: boolean;
    archive: boolean;
    restore: boolean;
    manageArchive: boolean;
    linkEvent?: boolean;
    manageAutomation?: boolean;
    export?: boolean;
}

/** Existing feature adapters retain generated operation and endpoint selection. */
export interface EntitySettingsOperations extends Partial<EntityAccessOperations>, EntityLifecycleOperations {
    settings(id: string, scope: FrontendRequestScope, signal?: AbortSignal): Promise<EntitySettingsProjection>;
    uploadHeader(id: string, image: File, token: string, scope: FrontendRequestScope): Promise<unknown>;
    removeHeader(id: string, token: string, scope: FrontendRequestScope): Promise<unknown>;
    deleteResource(id: string, scope: FrontendRequestScope): Promise<unknown>;
    eventPicker?: FrontendEventPickerSource;
    linkEvent?: (id: string, input: components['schemas']['EntityEventChangeInput'], token: string,
        scope: FrontendRequestScope) => Promise<components['schemas']['EntityEventChangeResult']>;
}

/** Feature-owned catalog wording for an admitted automatic archival schedule. */
export interface EntityAutomationLabels extends EntityAutomationMessages {
    pause: string;
    resume: string;
    pausedHint: string;
}

/** Feature composition supplies definitions, metadata fields, scoped keys and destinations. */
export interface EntitySettingsDialogProps {
    resourceId: string;
    resourceTitle?: string;
    metadataAvailable?: boolean;
    metadataComponent: Component;
    metadataProps: Record<string, unknown>;
    operations: EntitySettingsOperations;
    settingsKey: readonly unknown[];

    /** Only features with an admitted general access model supply profile discovery. */
    profileKey?: (query: string) => readonly unknown[];
    profileFamily?: readonly unknown[];
    duplicateTo: string;
    deletedKey: FrontendPlainMessageKey;
    restoreConfirmation?: FrontendPlainMessageKey;
    archiveConfirmation?: FrontendPlainMessageKey;
    automationLabels?: EntityAutomationLabels;
    eventExtraHint?: string;
    linkedEventArchiveHint?: string;
    exportLink?: {url: string; label: string};
}

export type EntityEventEditorEmits = {'update:modelValue': [value: string | null]; review: []; save: [source: Event]};

export type EntityHeaderEditorEmits = {choose: [file: File | null]; review: []; upload: [source: Event]; remove: [source: Event]};

export type EntityLifecycleActionsEmits = {archive: [restore: boolean, source: Event]; remove: [source: Event]; automate: [paused: boolean, source: Event]};

export type EntityListCreationProps<TCopy extends FrontendListCreationCopy> = {icon: string; heading: FrontendPlainMessageKey; documentTitle?: FrontendPlainMessageKey; headerLabel: FrontendPlainMessageKey; notFound: FrontendPlainMessageKey;
created: FrontendPlainMessageKey; leaveUnknown: FrontendPlainMessageKey; creationUnknown: FrontendPlainMessageKey;
submitLabel?: FrontendPlainMessageKey; fullWidthSubmit?: boolean; resourceParam?: string;
descriptionName?: string; headerName?: string;
source: FrontendListCreationSource<TCopy>};

/** Only the initiating Settings gesture owns this local pending marker. */

export type EntitySettingsPendingAction = 'upload' | 'removeImage' | 'event' | 'archive' | 'automation' | 'remove';

/** Frontend Entity Entry contracts. */

/** Resource intent comes from the admitted router record, independently of the
 * equivalent case/trailing-slash spelling used for the current URL. */
export type EntityRouteIntent = operations['getEventResourceEntry']['parameters']['query']['view'];

/** Features select affected query families; the shared admission presentation owns
 * their cancellation/removal. Inactive copies can retire without discarding an
 * already mounted creation draft or canceling the denial-producing admission. */
export interface EntityEntryRetirement {
    families: readonly (readonly unknown[])[];
    inactiveFamilies?: readonly (readonly unknown[])[];
}

/** Matching entry policies use explicit family operations, never tuple offsets.
 * Feature additions and Event's distinct intent policy retain their own owners. */
export interface EntityEntryRetirementSource {
    status: number;
    actor: string | null | undefined;
    resource: string;
    intent: operations['getPackingResourceEntry']['parameters']['query']['view'];
    keys: {
        detailFamily(actor: string | null | undefined, resource: string): readonly unknown[];
        editors(actor: string | null | undefined, resource: string): readonly unknown[];
        entry(actor: string | null | undefined, resource: string, intent: EntityEntryRetirementSource['intent']): readonly unknown[];
        guest(actor: string | null | undefined, resource: string): readonly unknown[];
        duplicate(actor: string | null | undefined, resource: string): readonly unknown[];
    };
    additionalFamilies: readonly (readonly unknown[])[];
}

/** Resource families share an admission envelope while retaining their own reads
 * and denial invalidation. No guest capability is consumed by this presentation. */
export interface EntityEntryPageProps {
    queryKey: readonly unknown[];
    initial?: components['schemas']['EntityResourceEntry'];
    read: (scope: FrontendRequestScope, signal: AbortSignal) => Promise<components['schemas']['EntityResourceEntry']>;
    deniedQueries: (entry: {readonly status: number}, scope: FrontendRequestScope) => EntityEntryRetirement;
}

export type PageEntryCreateConfirmedNavigationDestinationScope = {
    destination: string;
    scope: FrontendRequestScope;
    origin: string;
    notice: components['schemas']['EntryNotice'] | null;
    owner: unknown;
    refreshSession: boolean;
    readFamilies: readonly (readonly unknown[])[];
};

export type PageEntryUsePageEntryEntry = {
    entry: components['schemas']['PageEntryOutcome'];
};

export type PageEntryUsePageEntryContextEpoch = {
    context: string | null | undefined;
    epoch: number;
    route: string;
    updatedAt?: number;
};

export type PageEntryReadCurrentEntrySignalQueryKey = {
    signal: AbortSignal;
    queryKey: readonly unknown[];
};

export type CommonPageProps = {
    page?: FrontendCommonPage;
};

export type CommonPageResolvePresentationPageRenewal = {
    page: FrontendCommonPage;
    renewal: unknown;
};

/** Frontend Entity Metadata contracts. */

/** Scalar presentation drafts; feature-generated declarations retain wire authority. */
export type EntityMetadataValues = Record<string, string | number | boolean | null | undefined>;

export type EntityMetadataSnapshot = FrontendMetadataSnapshot<EntityMetadataValues>;

/** Mounted metadata workflow shared by feature adapters and their settings host.
 * Values are Vue's unwrapped public flags; the editor remains their only owner. */
export interface EntityMetadataEditorHandle {
    mayLeave(): boolean;
    pending: boolean;
    refreshing: boolean;
    unknown: boolean;
    dirty: boolean;
    awaitingAuthority: boolean;
    retryAvailable: boolean;
    refresh(discard?: boolean): Promise<void> | undefined;
    refreshAfterSettings(discard?: boolean): Promise<void> | undefined;
}

/** Inject the feature's generated API selection and normalization into one draft owner. */
export interface EntityMetadataEditorProps {
    resourceId: string;
    resourceTitle?: string;
    formId: string;
    disabled?: boolean;
    busy?: boolean;
    active?: boolean;
    queryKey: readonly unknown[];
    fieldPolicy?: FrontendMetadataFieldPolicy<EntityMetadataValues>;
    preparePatch?: (patch: EntityMetadataValues, values: EntityMetadataValues) => EntityMetadataValues;
    fieldLabel: (field: string) => string;
    read: (id: string, scope: FrontendRequestScope, signal?: AbortSignal,
        previous?: FrontendRead<EntityMetadataSnapshot>) => Promise<FrontendRead<EntityMetadataSnapshot>>;
    save: (id: string, patch: EntityMetadataValues, token: string,
        scope: FrontendRequestScope) => Promise<FrontendRead<EntityMetadataSnapshot>>;
}

/** A metadata conflict choice names which existing value the user deliberately retains. */

export type FrontendMetadataChoice = 'mine' | 'current';

export type BasicEntityMetadataFieldsProps = {
    prefix: string;
    resourceId: string;
    resourceTitle?: string;
    queryKey: readonly unknown[];
    disabled?: boolean;
    busy?: boolean;
    active?: boolean;
    read(id: string, scope: FrontendRequestScope, signal?: AbortSignal, previous?: FrontendRead<EntityMetadataSnapshot>): Promise<FrontendRead<EntityMetadataSnapshot>>;
    save(id: string, patch: EntityMetadataValues, token: string, scope: FrontendRequestScope): Promise<FrontendRead<EntityMetadataSnapshot>>;
};

export type BasicEntityMetadataFieldsEmits = {
    close: [
    ];
    saved: [
    ];
    accessLost: [
    ];
};

export type MetadataDraftDataEtag<TValues extends object, TMetadata extends FrontendMetadataSnapshot<TValues>> = {
    data: TMetadata;
    etag: string;
};

/** Frontend Entity Settings contracts. */

/** One displayed entity header receives only its feature's admitted presentation.
 * The exact query key supplies successful read receipts; it grants no image or
 * settings authority. Parent URLs retain their existing feature-owned destination. */
export interface EntityHeaderProps {
    resourceId: string;
    title: string;
    icon: string;
    imageVersion?: string | null;
    imageQueryKey: readonly unknown[];
    readImage: FrontendImageRead;
    imageEnabled?: boolean;
    parentUrl?: string | null;
    settingsAvailable?: boolean;
    settingsDisabled?: boolean;
}

/** The feature selects the existing lifecycle operations; this shared contract
 * has no endpoint, permission, draft, persistence or command-state ownership. */
export interface EntityLifecycleOperations {
    archive(id: string, restore: boolean, scope: FrontendRequestScope): Promise<unknown>;
    automate?: (id: string, paused: boolean, scope: FrontendRequestScope) => Promise<unknown>;
}

/** Permanent deletion shares whole-page departure consent and delivery recovery.
 * The feature supplies its captured operation and established catalog wording. */
export interface EntityRemovalRequest {
    operation(scope: FrontendRequestScope): Promise<unknown>;
    confirmation: FrontendPlainMessageKey;
    success: FrontendPlainMessageKey;
}

/** Callers may preserve feature-specific wording without copying action policy. */
export interface EntityAutomationMessages {
    confirmResume: FrontendPlainMessageKey;
    pausedSuccess: FrontendPlainMessageKey;
    resumedSuccess: FrontendPlainMessageKey;
}

/** Feature-owned wording for the shared header editor; all values come from the catalog. */
export interface EntityHeaderLabels {
    title: string;
    choose: string;
    hint: string;
    upload: string;
    remove: string;
}

/** Presentation only: the feature retains its file draft, token and admitted commands. */
export interface EntityHeaderEditorProps {
    inputId: string;
    labels: EntityHeaderLabels;

    /** The feature owns selected bytes. Null explicitly releases the chooser;
     * background reads and uncertain commands keep the same File reference. */
    selectedFile: File | null;
    hasImage: boolean;
    expanded: boolean;
    conflict: boolean;
    disabled: boolean;
    reading: boolean;

    /** Only the initiating header command owns its button's temporary focus. */
    uploadPending?: boolean;
    removePending?: boolean;
}

/** A shared event editor displays the feature's original/local/current relationship. */
export interface EntityEventEditorProps {
    modelValue: string | null;
    original: string | null;
    current: FrontendEventPickerSelection | null;
    source: FrontendEventPickerSource;
    prefix: string;
    title: string;
    hint: string;
    extraHint?: string;
    submitLabel: string;
    active: boolean;
    conflict: boolean;
    disabled: boolean;
    pending?: boolean;
}

/** Feature-specific lifecycle explanations supplement the shared action labels. */
export interface EntityLifecycleLabels {
    activeHint: string;
    archivedHint: string;
    inheritedHint: string;
    openEvent: string;
    otherActions: string;
    deletePermanently: string;
}

/** Already admitted display/actions; these booleans never supply server authorization. */
export interface EntityLifecycleActionsProps {
    labels: EntityLifecycleLabels;
    direct: boolean;
    inherited: boolean;
    eventUrl: string | null;
    manageArchive: boolean;
    canArchive: boolean;
    canRestore: boolean;
    canDuplicate: boolean;
    canRemove: boolean;
    duplicateTo: string;
    disabled: boolean;

    /** Permanent deletion additionally needs the shared delivery slot. */
    removeDisabled?: boolean;

    /** Broader dialog blocking stays separate from this initiating operation. */
    pendingAction?: 'archive' | 'automation' | 'remove' | null;
    contextHint?: string;
    exportLink?: {url: string; label: string};

    /** Only entities with an admitted automatic schedule expose this distinct action. */
    automation?: {paused: boolean; pauseLabel: string; resumeLabel: string; pausedHint: string};
}

export type EntitySettingsDialogEventOriginalValue = {original: string | null; value: string | null; token: string;
confirmed?: string | null};
