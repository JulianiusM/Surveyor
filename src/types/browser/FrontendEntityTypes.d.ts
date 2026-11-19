/**
 * Defines browser-only composition for shared resource entry, legacy access, metadata, header and lifecycle/Settings workflows.
 * Generated API selections own saved projections, request bodies and route intent. Features inject canonical query identities, actual
 * read/write adapters, field normalization and catalog wording; common components coordinate mounted drafts, whole-dialog departure,
 * captured comparison evidence and confirmed delivery recovery. These contracts keep local form/DOM/event state separate from shared
 * wire types and private server persistence, without selecting endpoints or deriving grants from visible controls.
 * Native DOM completion/host signatures retain their separate synchronous control protocol alongside these Vue workflow contracts.
 */

import type {
    ActivitySettingsContract,
    ApiOperationMap,
    EntityAdministratorInputContract,
    EntityAdministratorProfileOptionsContract,
    EntityArchiveContract,
    EntityEventChangeInputContract,
    EntityEventChangeResultContract,
    EntityResourceEntryContract,
    EntryNoticeContract,
    ListSettingsContract,
    PageEntryOutcomeContract,
    PermissionDefaultsContract,
    PermissionDefaultsPatchContract,
    PermissionDefinitionContract,
    PermissionPresetContract,
} from '../shared/ApiSchemas';
import type {FrontendResponseStatus, FrontendCommonPage} from '../shared/FrontendTypes';
import type {FrontendEditorEmits} from './FrontendComponentTypes';

import type {FrontendRequestScope, FrontendMetadataSnapshot, FrontendEventPickerSource, FrontendPlainMessageKey, FrontendMetadataFieldPolicy, FrontendRead, FrontendEventPickerSelection, FrontendImageRead} from './FrontendUiTypes';
import type {useCommand} from '../../frontend/composables/commands/command';
import type {FrontendListCreationSource, FrontendListCreationCopy} from './FrontendListTypes';
import type {Component} from 'vue';
import type {PermissionAccessEditorProps, PreparedAccessResourceType} from './FrontendPermissionTypes';


/**
 * Select the root Settings comparison token and independently admitted general-access projection.
 * An absent access value is represented by the generated nullable contract, not an empty administrator directory.
 * The access editor consumes these inputs while the complete Settings dialog owns fresh authority and dismissal.
 */
export type EntityAccessProjection = Pick<ListSettingsContract, 'settingsToken' | 'access'>;

/**
 * Inject each feature's actual legacy audience/administrator operations into shared access controls.
 * Resource/profile identities, generated bodies and opaque comparison tokens stay explicit at the scoped command boundary.
 * The common editor owns local review/presentation only; feature/server owners retain field authority and persistence.
 */
export interface EntityAccessOperations {

    /**
     * Read admitted administrator candidates for resource id and query under scope and optional cancellation.
     * The feature supplies its existing bounded discovery operation and generated options; the editor owns only chooser presentation.
     * Failures retain the actual read path and no unrestricted account directory or automatic grant is introduced.
     */
    profiles(id: string, query: string, scope: FrontendRequestScope, signal?: AbortSignal): Promise<EntityAdministratorProfileOptionsContract>;

    /**
     * Submit the sparse generated audience patch with its reviewed token for exactly resource id and captured scope.
     * The feature/server owns current changed-field authority and omitted-versus-zero meaning.
     * Return the real operation result/failure so the parent's existing command owns confirmation, uncertainty and fresh Settings delivery.
     */
    setDefaults(id: string, patch: PermissionDefaultsPatchContract, token: string, scope: FrontendRequestScope): Promise<unknown>;

    /**
     * Submit the generated administrator input and reviewed token for resource id in captured scope.
     * The feature operation retains actual Profile eligibility, mask validation and persistence.
     * The common editor follows the real command result rather than adding a local grant optimistically.
     */
    addAdmin(id: string, input: EntityAdministratorInputContract, token: string, scope: FrontendRequestScope): Promise<unknown>;

    /**
     * Submit the selected profileId's reviewed numeric mask/token for resource id and scope.
     * The actual feature/server operation rechecks current admission and comparison without borrowing the proposed grant as authority.
     * Return the existing result/failure; parent fresh reads renew row authority and preserve unknown delivery review.
     */
    updateAdmin(id: string, profileId: string, mask: number, token: string, scope: FrontendRequestScope): Promise<unknown>;

    /**
     * Remove exactly the reviewed profileId entry under resource id, token and captured scope.
     * The feature/server retains current manager admission and absent-versus-zero row semantics.
     * The parent command owns confirmation/recovery; this callback removes no other local draft or query family.
     */
    removeAdmin(id: string, profileId: string, token: string, scope: FrontendRequestScope): Promise<unknown>;
}

/**
 * Compose one admitted access projection with the parent's existing command, profile discovery keys and complete-dialog locks.
 * The editor retains local mask/admin input while the Settings owner coordinates related fresh reads and safe dismissal.
 * No endpoint, current permission or query payload is derived from component presentation alone.
 */
export interface EntityAccessEditorProps {
    resourceId: string;
    settings: EntityAccessProjection;
    operations: EntityAccessOperations;
    command: ReturnType<typeof useCommand>;

    /**
     * Build the feature's canonical administrator-search key for the supplied query within its current actor/resource family.
     * The parent supplies profileFamily separately for explicit retirement; the editor does not parse tuple offsets or invent endpoints.
     * This key identifies cache ownership only and supplies no candidate data or permission to add a Profile.
     */
    profileKey: (query: string) => readonly unknown[];
    profileFamily: readonly unknown[];
    blocked: boolean;
    controlsPending: boolean;
}

/**
 * Name the access editor's actual admitted Settings subset for its local review consumers.
 */
export type EntityAccessSettings = EntityAccessEditorProps['settings'];

/**
 * Reuse the generated audience default-mask shape for the current legacy access editor.
 */
export type EntityAccessDefaults = PermissionDefaultsContract;

/**
 * Wrap admitted default-mask values in the common metadata field-review snapshot.
 */
export type EntityAccessDefaultsSnapshot = FrontendMetadataSnapshot<EntityAccessDefaults>;

/**
 * Identify the initiating default-mask or administrator add/save/remove control and optional selected Profile ID.
 * The shared command still owns dispatch/outcome; this local marker keeps sibling control presentation separate.
 */
export type EntityAccessEditorPendingActionKindId = {kind: 'defaults' | 'add' | 'save' | 'remove'; id?: string};

/**
 * Retain one administrator row's original/local masks, captured token and admitted display identity.
 * Optional regrant review and confirmed mask track this editor's explicit review/confirmation, independently of subsequent Settings reads.
 */
export type EntityAccessEditorAdminsOriginalValue = {original: number; value: number; token: string; name: string;
isGuest: boolean; regrantReviewed?: boolean; confirmed?: number};

/**
 * Bind current local audience masks to admitted permission/preset definitions and caller-owned control identity.
 * The optional hydration draft applies only to the local SSR form's mask inputs, while the feature owns explicit Save and actual authority.
 */
export type AudiencePermissionsProps = {
    modelValue: PermissionDefaultsContract;
    permissions: PermissionDefinitionContract[];
    presets: PermissionPresetContract[];
    prefix: string;
    disabled?: boolean;

    /** Only a local SSR draft owner may synchronize pre-hydration mask edits. */
    hydrationDraft?: boolean;
};

/**
 * Return local audience mask edits to their actual creation/access draft owner without persisting a policy.
 */
export type AudiencePermissionsEmits = {
    'update:modelValue': [
        value: PermissionDefaultsContract
    ];
};

/**
 * Reuse admitted permission/preset controls for one numeric mask rather than the complete audience object.
 * The inherited hydration opt-in applies to local mask inputs, leaving preset/select-all buttons under their existing client readiness.
 */
export interface PermissionFieldsProps extends Omit<AudiencePermissionsProps, 'modelValue'> {
    modelValue: number;
}

/**
 * Return the deliberately edited numeric mask to its owning local form; this event changes no saved grant.
 */
export type PermissionFieldsEmits = {
    'update:modelValue': [
        mask: number
    ];
};

/**
 * Group the admitted permission definitions by their existing display category for shared mask rendering.
 * Grouping changes presentation only, preserving original finite definition identities and their actual feature/server meaning.
 */
export type PermissionFieldsPermissionGroupsCategoryPermissions = {
    category: string;
    permissions: PermissionDefinitionContract[];
};


/**
 * Compose common admitted root Settings fields with feature-owned editable-field names, optional Event context and lifecycle inputs.
 * Shared generated fields remain the wire owners; this selected browser projection supports the common dialog without requiring every
 * feature to expose the same additional settings. Absence of a parent selector or action never fabricates a grant or source value.
 */
export type EntitySettingsProjection = Pick<ListSettingsContract,
    'id' | 'title' | 'headerUrl' | 'headerVersion' | 'settingsToken' | 'access'> & {

    /** Each feature supplies its own admitted field vocabulary to this generic metadata editor. */
    editableFields: string[];
    currentEvent?: ListSettingsContract['currentEvent'];
    archive: EntityArchiveContract & Partial<Pick<ActivitySettingsContract['archive'], 'hasAutomaticSchedule'>>;
    capabilities: EntitySettingsCapabilities;
};

/**
 * Select only the existing generated root actions consumed by the common Settings dialog.
 * Activity-specific linkage/automation/export actions stay optional, so a pure read projection or a feature without those workflows
 * does not acquire them merely by satisfying the shared presentation interface.
 */
export type EntitySettingsCapabilities = Pick<ListSettingsContract['capabilities'],
    'editHeader' | 'managePermissions' | 'duplicate' | 'duplicateRequiresAccount' | 'remove' | 'archive' | 'restore' | 'manageArchive'>
    & Partial<Pick<ActivitySettingsContract['capabilities'], 'linkEvent' | 'manageAutomation' | 'export'>>;

/**
 * Bind the common Settings dialog to a feature's existing settings, file, deletion, lifecycle and optional access/link operations.
 * Generated results and captured scope/token values retain their original owners. The dialog coordinates one complete draft/command
 * lifetime while feature adapters select real endpoints, permission checks and actual server transaction behavior.
 */
export interface EntitySettingsOperations extends Partial<EntityAccessOperations>, EntityLifecycleOperations {

    /**
     * Read the feature's admitted Settings projection for id under captured scope and optional cancellation.
     * The generated adapter supplies current fields/actions and comparison evidence, not a general detail-page authority grant.
     * Read failures remain distinct from confirmed command outcome and pass to the complete-dialog recovery owner.
     */
    settings(id: string, scope: FrontendRequestScope, signal?: AbortSignal): Promise<EntitySettingsProjection>;

    /**
     * Upload the explicitly selected image File for resource id using the captured header token and scope.
     * The feature operation owns byte validation, actual file swap and server field authority.
     * Return the real result/failure; the Settings owner retains selected bytes through rejection or uncertain delivery.
     */
    uploadHeader(id: string, image: File, token: string, scope: FrontendRequestScope): Promise<unknown>;

    /**
     * Remove the selected saved header for resource id using its reviewed token and scope.
     * The feature/server retains confinement, comparison and file lifecycle; the view does not submit a stored path.
     * Return the real result/failure so the existing command distinguishes confirmation from following-read failure.
     */
    removeHeader(id: string, token: string, scope: FrontendRequestScope): Promise<unknown>;

    /**
     * Permanently delete exactly the selected resource id under the command's captured scope.
     * The feature retains owner admission, cascades and file effects; the common dialog has obtained its existing departure/confirmation.
     * The returned result/failure enters shared removal delivery without optimistic deletion or automatic replay.
     */
    deleteResource(id: string, scope: FrontendRequestScope): Promise<unknown>;
    eventPicker?: FrontendEventPickerSource;

    /**
     * Optionally submit the generated Event change input for resource id with its reviewed token and scope.
     * The feature operation rechecks actual source/destination relationship authority and returns its generated saved navigation result.
     * The Settings dialog owns local review and related reads, preserving unknown writes rather than deriving permission from a picker label.
     */
    linkEvent?: (id: string, input: EntityEventChangeInputContract, token: string,
        scope: FrontendRequestScope) => Promise<EntityEventChangeResultContract>;
}

/**
 * Extend the existing automatic-archival confirmation/success wording with rendered pause/resume/hint text.
 * The feature supplies localized strings; shared controls own layout and emit intent without implementing scheduling policy.
 */
export interface EntityAutomationLabels extends EntityAutomationMessages {
    pause: string;
    resume: string;
    pausedHint: string;
}

/**
 * Provide the current resource, metadata component, generated-operation adapter and canonical Settings/discovery query identities.
 * Feature wording/destinations describe its existing deletion, duplication, lifecycle, Event and export journeys. The dialog owns complete
 * local departure/command coordination; query keys and visible actions do not become substitutes for server authorization.
 */
export interface EntitySettingsDialogProps {
    /** An explicitly prepared normalized caller supplies real source adapters; default legacy callers retain their existing panel. */
    normalizedAccess?: Omit<PermissionAccessEditorProps, 'command' | 'blocked'>;
    /** An ordinary prepared host opens only the guarded Access projection under this resource kind. */
    preparedAccess?: PreparedAccessResourceType;
    /** A prepared Event may open its independently admitted existing metadata editor without legacy Settings. */
    preparedSettings?: boolean;
    resourceId: string;
    resourceTitle?: string;
    metadataAvailable?: boolean;
    metadataComponent: Component;
    metadataProps: Record<string, unknown>;
    operations: EntitySettingsOperations;
    settingsKey: readonly unknown[];

    /**
     * Build the feature's canonical administrator-search key for the supplied query within its current actor/resource family.
     * The parent supplies profileFamily separately for explicit retirement; the editor does not parse tuple offsets or invent endpoints.
     * This key identifies cache ownership only and supplies no candidate data or permission to add a Profile.
     */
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

/** Pin the transport family selected when an ordinary page opens its Settings drawer. */
export type EntitySettingsOpening = 'legacy' | 'prepared-access' | false;

/**
 * Return local Event selection, explicit saved-data review and Save intent with its initiating Event to the Settings owner.
 * This view retains no independent relationship draft or reassociation command.
 */
export type EntityEventEditorEmits = {'update:modelValue': [value: string | null]; review: []; save: [source: Event]};

/**
 * Return selected/released File, explicit review and upload/remove intent to the Settings header owner.
 * The parent retains bytes, comparison token and command outcome; emitting intent does not dispose or persist the image.
 */
export type EntityHeaderEditorEmits = {choose: [file: File | null]; review: []; upload: [source: Event]; remove: [source: Event]};

/**
 * Return deliberate archive/restore, permanent-delete or automatic-pause intent with the actual initiating control Event.
 * The parent lifecycle/command owner retains current scope, permission checks, confirmation and delivery recovery.
 */
export type EntityLifecycleActionsEmits = {archive: [restore: boolean, source: Event]; remove: [source: Event]; automate: [paused: boolean, source: Event]};

/**
 * Supply feature-specific labels, route parameter and generated-read/collector adapter to the shared list creation form.
 * The generic copy projection extends the neutral shared root-copy fields; feature slots/draft hooks retain collection input.
 * The common form owns root fields, standalone admission and confirmed navigation without constructing feature endpoints.
 */
export type EntityListCreationProps<TCopy extends FrontendListCreationCopy> = {icon: string; heading: FrontendPlainMessageKey; documentTitle?: FrontendPlainMessageKey; headerLabel: FrontendPlainMessageKey; notFound: FrontendPlainMessageKey;
created: FrontendPlainMessageKey; leaveUnknown: FrontendPlainMessageKey; creationUnknown: FrontendPlainMessageKey;
submitLabel?: FrontendPlainMessageKey; fullWidthSubmit?: boolean; resourceParam?: string;
descriptionName?: string; headerName?: string;
source: FrontendListCreationSource<TCopy>};

/**
 * Identify the one initiating Settings header/link/lifecycle/removal gesture for its pending control presentation.
 */

export type EntitySettingsPendingAction = 'upload' | 'removeImage' | 'event' | 'archive' | 'automation' | 'remove';


/**
 * Select the authored resource-entry view intent used by the router, independent of equivalent URL spelling.
 */
export type EntityRouteIntent = ApiOperationMap['getEventResourceEntry']['parameters']['query']['view'];

/**
 * Name feature-selected query families to cancel/remove after validated resource-entry denial.
 * Optional inactive families can retire unused copies without discarding an already mounted creation draft or cancelling the query
 * that produced the denial. The common admission owner executes cleanup rather than interpreting feature key tuple positions.
 */
export interface EntityEntryRetirement {
    families: readonly (readonly unknown[])[];
    inactiveFamilies?: readonly (readonly unknown[])[];
}

/**
 * Supply a validated denial status, captured actor/resource/intent and explicit canonical query-family constructors.
 * The common retirement decision distinguishes detail/editor/source/guest/entry lifetimes while features add their own dependencies.
 * These inputs describe cleanup scope only and contain no protected detail payload or new permission decision.
 */
export interface EntityEntryRetirementSource {
    status: number;
    actor: string | null | undefined;
    resource: string;
    intent: ApiOperationMap['getPackingResourceEntry']['parameters']['query']['view'];
    keys: {

        /**
         * Build the canonical query identity for detail projections using the captured actor and resource values.
         * The entry constructor also receives the explicit view intent where applicable; feature key factories retain their exact family shape.
         * This cleanup-only callback starts no read and supplies neither protected content nor authorization from a cache identity.
         */
        detailFamily(actor: string | null | undefined, resource: string): readonly unknown[];

        /**
         * Build the canonical query identity for metadata/Settings editor projections using the captured actor and resource values.
         * The entry constructor also receives the explicit view intent where applicable; feature key factories retain their exact family shape.
         * This cleanup-only callback starts no read and supplies neither protected content nor authorization from a cache identity.
         */
        editors(actor: string | null | undefined, resource: string): readonly unknown[];

        /**
         * Build the canonical query identity for the selected resource-entry intent using the captured actor and resource values.
         * The entry constructor also receives the explicit view intent where applicable; feature key factories retain their exact family shape.
         * This cleanup-only callback starts no read and supplies neither protected content nor authorization from a cache identity.
         */
        entry(actor: string | null | undefined, resource: string, intent: EntityEntryRetirementSource['intent']): readonly unknown[];

        /**
         * Build the canonical query identity for guest-entry presentation using the captured actor and resource values.
         * The entry constructor also receives the explicit view intent where applicable; feature key factories retain their exact family shape.
         * This cleanup-only callback starts no read and supplies neither protected content nor authorization from a cache identity.
         */
        guest(actor: string | null | undefined, resource: string): readonly unknown[];

        /**
         * Build the canonical query identity for the independent Duplicate source projection using the captured actor and resource values.
         * The entry constructor also receives the explicit view intent where applicable; feature key factories retain their exact family shape.
         * This cleanup-only callback starts no read and supplies neither protected content nor authorization from a cache identity.
         */
        duplicate(actor: string | null | undefined, resource: string): readonly unknown[];
    };
    additionalFamilies: readonly (readonly unknown[])[];
}

/**
 * Supply a resource's generated admission read, optional matching initial envelope and feature-selected denial cleanup.
 * The common page-entry owner fences actor/route/locale and navigation while preserving the feature's actual query identity.
 * It consumes no guest credential, manufactures no detail projection and treats ordinary failed reads separately from denial.
 */
export interface EntityEntryPageProps {
    queryKey: readonly unknown[];
    initial?: EntityResourceEntryContract;

    /**
     * Read this resource's generated entry envelope under captured scope and actual query cancellation.
     * The shared owner fences route/actor/locale and follows the admitted outcome without consuming a guest token or reading protected detail.
     * Failures retain the original read evidence for safe retry/denial retirement.
     */
    read: (scope: FrontendRequestScope, signal: AbortSignal) => Promise<EntityResourceEntryContract>;

    /**
     * Select query-family retirement for the validated denial status and captured actor scope.
     * The feature returns explicit active/inactive families according to its real entry policy; the common owner executes cancellation/removal.
     * The callback receives no protected DTO and cannot convert ordinary network failure into a denial.
     */
    deniedQueries: (entry: {readonly status: number}, scope: FrontendRequestScope) => EntityEntryRetirement;
}

/**
 * Retain one confirmed command's destination, origin, actor scope, notice and selected read dependencies through delivery recovery.
 * The private owner identity distinguishes this receipt from a replacement navigation. Recovery repeats admitted reads/navigation,
 * never the confirmed write, and an optional session refresh remains a distinct dependency.
 */
export type PageEntryCreateConfirmedNavigationDestinationScope = {
    destination: string;
    scope: FrontendRequestScope;
    origin: string;
    notice: EntryNoticeContract | null;
    owner: unknown;
    refreshSession: boolean;
    readFamilies: readonly (readonly unknown[])[];
};

/**
 * Select the generated entry outcome envelope required by the generic page-entry read owner.
 * Concrete feature results may include their admitted context separately; this constraint invents no second outcome vocabulary.
 */
export type PageEntryUsePageEntryEntry = {
    entry: PageEntryOutcomeContract;
};

/**
 * Capture actor context/epoch, exact document route and optional successful-read time for one entry visit.
 * The shared owner rejects obsolete continuations rather than attributing an older actor or visit's result to current navigation.
 */
export type PageEntryUsePageEntryContextEpoch = {
    context: string | null | undefined;
    epoch: number;
    route: string;
    updatedAt?: number;
};

/**
 * Pass the actual query AbortSignal and complete canonical key into the page-entry query read callback.
 * The callback captures actor/document separately and uses the key to find its existing registered read evidence.
 */
export type PageEntryReadCurrentEntrySignalQueryKey = {
    signal: AbortSignal;
    queryKey: readonly unknown[];
};

/**
 * Provide optional admitted initial common-page presentation to the matching browser route.
 * Warm or renewed route reads retain their actual page-entry/context ownership rather than reusing unrelated SSR seed data.
 */
export type CommonPageProps = {
    page?: FrontendCommonPage;
};

/**
 * Pair current common-page presentation with its renewal identity for feedback lifetime selection.
 * Renewal describes the actual read/presentation owner, without making equal message text a new successful-read receipt.
 */
export type CommonPageResolvePresentationPageRenewal = {
    page: FrontendCommonPage;
    renewal: unknown;
};


/**
 * Represent only scalar local metadata form values indexed by feature-owned field names.
 * Generated feature contracts still define accepted wire fields; shared reconciliation uses this neutral draft surface.
 */
export type EntityMetadataValues = Record<string, string | number | boolean | null | undefined>;

/**
 * Name the common allowed-field/value projection used by the mounted metadata draft and its actual query owner.
 */
export type EntityMetadataSnapshot = FrontendMetadataSnapshot<EntityMetadataValues>;

/**
 * Expose one mounted metadata editor's actual unwrapped draft/command state to the enclosing Settings dialog.
 * The dialog asks for explicit departure consent and coordinates fresh related reads without keeping another copy of values or outcome.
 * Refresh methods preserve local recovery versus parent-confirmed-write failure semantics, and every state flag stays editor owned.
 */
export interface EntityMetadataEditorHandle {

    /**
     * Return explicit consent to release this metadata draft for the enclosing dialog's next operation.
     * Pending/recovering work refuses; uncertainty or dirty input uses the existing localized confirmation.
     * The method asks only for consent and does not itself clear values, run a save or acknowledge a possibly completed write.
     */
    mayLeave(): boolean;
    pending: boolean;
    refreshing: boolean;
    unknown: boolean;
    dirty: boolean;
    awaitingAuthority: boolean;
    retryAvailable: boolean;

    /**
     * Explicitly recover this editor's current metadata, optionally retaining discard intent until fresh authority consumes it.
     * An unavailable action starts nothing; local read failure remains on the actual metadata query/draft surface.
     * Recovery repeats no PATCH and preserves unknown/baseline state when a current read cannot complete.
     */
    refresh(discard?: boolean): Promise<void> | undefined;

    /**
     * Catch this editor up while a parent Settings command retains its related-read pending lifetime.
     * Optional discard intent is applied only after actual fresh authority is adopted; an unmounted or retired editor starts no read.
     * This parent-owned related read checks the mounted lifetime flag, independently of props.active controlling ordinary polling.
     * Unlike the local refresh click, read failure propagates so a confirmed Settings write is reported with incomplete following delivery.
     */
    refreshAfterSettings(discard?: boolean): Promise<void> | undefined;
}

/**
 * Inject generated feature metadata reads/writes, field labels and optional comparison/patch normalization into one editor.
 * The feature retains actual API field/value authority, while the common draft owner handles sparse changes, remote conflict review
 * and current admitted fields. Current query/active/busy state coordinates the enclosing dialog without duplicating its command.
 */
export interface EntityMetadataEditorProps {
    resourceId: string;
    resourceTitle?: string;
    formId: string;
    disabled?: boolean;
    busy?: boolean;
    active?: boolean;
    queryKey: readonly unknown[];
    fieldPolicy?: FrontendMetadataFieldPolicy<EntityMetadataValues>;

    /**
     * Optionally adapt the captured sparse patch using the complete current local values before its one Save dispatch.
     * The feature coordinates related submitted fields such as deadline and zone without replacing shared draft comparison.
     * Return only intended outgoing fields; the server still validates current allowed fields and the captured token.
     */
    preparePatch?: (patch: EntityMetadataValues, values: EntityMetadataValues) => EntityMetadataValues;

    /**
     * Resolve the supplied feature field name to its current localized plain label for metadata comparison and diagnostics.
     * The feature owns catalog vocabulary; the common editor does not infer a field's business meaning from its value.
     * This presentation getter starts no request, changes no draft and grants no edit permission.
     */
    fieldLabel: (field: string) => string;

    /**
     * Read id's admitted metadata snapshot with scope, optional cancellation and the existing previous read envelope.
     * The feature maps its generated values and allowed fields into the common snapshot; the shared query/draft owner fences adoption.
     * Failures retain actual read/denial evidence rather than returning a copied old snapshot as a new successful read.
     */
    read: (id: string, scope: FrontendRequestScope, signal?: AbortSignal,
        previous?: FrontendRead<EntityMetadataSnapshot>) => Promise<FrontendRead<EntityMetadataSnapshot>>;

    /**
     * Submit exactly the captured sparse patch and opaque token for resource id under the existing command scope.
     * Return the feature's validated metadata read envelope; the common owner preserves confirmation separately from later fresh authority.
     * Server field/comparison checks remain mandatory and rejected/unknown results do not silently discard local values.
     */
    save: (id: string, patch: EntityMetadataValues, token: string,
        scope: FrontendRequestScope) => Promise<FrontendRead<EntityMetadataSnapshot>>;
}

/**
 * Name the user's explicit choice to retain their local value or the currently read saved value during field review.
 */

export type FrontendMetadataChoice = 'mine' | 'current';

/**
 * Select the common metadata editor's exact resource/read/save/lifetime inputs with a feature catalog prefix.
 * This adapter renders ordinary root fields and delegates draft/command reconciliation to the existing editor rather than owning another form engine.
 */
export type BasicEntityMetadataFieldsProps = Pick<EntityMetadataEditorProps,
    'resourceId' | 'resourceTitle' | 'queryKey' | 'disabled' | 'busy' | 'active'> & {
    prefix: string;

    /**
     * Read id's admitted metadata snapshot with scope, optional cancellation and the existing previous read envelope.
     * The feature maps its generated values and allowed fields into the common snapshot; the shared query/draft owner fences adoption.
     * Failures retain actual read/denial evidence rather than returning a copied old snapshot as a new successful read.
     */
    read(...parameters: Parameters<EntityMetadataEditorProps['read']>): ReturnType<EntityMetadataEditorProps['read']>;

    /**
     * Submit exactly the captured sparse patch and opaque token for resource id under the existing command scope.
     * Return the feature's validated metadata read envelope; the common owner preserves confirmation separately from later fresh authority.
     * Server field/comparison checks remain mandatory and rejected/unknown results do not silently discard local values.
     */
    save(...parameters: Parameters<EntityMetadataEditorProps['save']>): ReturnType<EntityMetadataEditorProps['save']>;
};

/**
 * Reuse the common editor close, confirmed-save and observed-access-loss event contract.
 */
export type BasicEntityMetadataFieldsEmits = FrontendEditorEmits;

/**
 * Pair the actual admitted metadata snapshot with its opaque comparison token inside local draft review.
 * The generic values/snapshot types stay aligned; the token is captured evidence, never a mutable permission or revision mirror.
 */
export type MetadataDraftDataEtag<TValues extends object, TMetadata extends FrontendMetadataSnapshot<TValues>, TToken extends string | undefined = string> = {
    data: TMetadata;
    etag: TToken;
};


/**
 * Present the selected resource title/icon, independently admitted image and optional permitted parent/settings links.
 * The exact image query key relates successful ordinary reads to authorized binary recovery; feature readImage selects the real endpoint.
 * These view inputs contain no file path, independent settings grant or copied saved image body.
 */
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

/**
 * Inject the feature's existing scoped archive/restore and optional automatic-pause operations into shared lifecycle composition.
 * Features retain supported scheduling behavior and actual persistence/permission decisions. The common owner coordinates confirmation
 * and feedback without constructing endpoints or treating archive as permanent deletion.
 */
export interface EntityLifecycleOperations {

    /**
     * Submit the selected resource id's direct archive or restore intent according to restore under captured scope.
     * The feature/server rechecks current lifecycle authority and parent restrictions while preserving records and files.
     * Return the actual result/failure to the common command; visible archival state is never proof the write is admitted.
     */
    archive(id: string, restore: boolean, scope: FrontendRequestScope): Promise<unknown>;

    /**
     * Optionally submit the existing independent automatic-archival pause state for resource id and captured scope.
     * Only features with that actual schedule supply the callback; the server retains current parent/scheduling eligibility.
     * Return the actual result/failure without introducing a child scheduler or interpreting pause as archive/removal.
     */
    automate?: (id: string, paused: boolean, scope: FrontendRequestScope) => Promise<unknown>;
}

/**
 * Capture one feature's exact permanent-removal operation together with its existing confirmation/success catalog identities.
 * The shared removal owner obtains whole-page departure consent and uses the existing confirmed-navigation receipt.
 * Unknown delivery remains reviewable; failed destination delivery cannot make a confirmed deletion repeatable.
 */
export interface EntityRemovalRequest {

    /**
     * Execute the one captured permanent-removal request under the shared command's actor scope.
     * The feature/server retains exact resource/owner admission, cascades and file cleanup.
     * Return its real result/failure so shared delivery can retain confirmed deletion across failed navigation without replaying it.
     */
    operation(scope: FrontendRequestScope): Promise<unknown>;
    confirmation: FrontendPlainMessageKey;
    success: FrontendPlainMessageKey;
}

/**
 * Provide feature-owned catalog identities for resume confirmation and confirmed pause/resume feedback.
 * Shared lifecycle composition reuses these labels while the feature/server retains scheduling eligibility and effects.
 */
export interface EntityAutomationMessages {
    confirmResume: FrontendPlainMessageKey;
    pausedSuccess: FrontendPlainMessageKey;
    resumedSuccess: FrontendPlainMessageKey;
}

/**
 * Supply localized header-editor labels from the feature's existing catalog.
 * These strings describe the shared file controls without selecting an upload endpoint, file draft or authority.
 */
export interface EntityHeaderLabels {
    title: string;
    choose: string;
    hint: string;
    upload: string;
    remove: string;
}

/**
 * Render the parent's existing selected File, saved-image presence, review/conflict and read/command state.
 * The parent owns bytes, comparison and actual upload/removal; only the initiating command's pending flag controls temporary focus.
 * Background reads and uncertain delivery retain the same selected File until the owning workflow explicitly releases it.
 */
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

/**
 * Render the parent's local/original/current Event relationship and explicit discovery adapter for one shared editor.
 * Active/conflict/disabled/pending are current workflow presentation; entered IDs and current labels remain distinct so a denied label
 * does not erase an independent local choice. The parent owns review, Save, query retirement and relationship authority.
 */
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

/**
 * Supply feature-specific active/direct/inherited archival explanations and existing action wording.
 * The shared lifecycle view renders admitted state and links without deriving permission, scheduling or deletion rules.
 */
export interface EntityLifecycleLabels {
    activeHint: string;
    archivedHint: string;
    inheritedHint: string;
    openEvent: string;
    otherActions: string;
    deletePermanently: string;
}

/**
 * Present already admitted direct/inherited archive state, permitted lifecycle/duplicate/removal actions and destinations.
 * Permanent removal has a separate shared delivery-slot guard, while pendingAction names the actual initiating gesture.
 * Optional automation/export context comes only from the feature; these booleans never replace server authorization.
 */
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
    duplicateUnavailableReason?: string;
    removeUnavailableReason?: string;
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

/**
 * Retain the Settings dialog's original/local Event selection and captured comparison token.
 * Optional confirmed identity records the actual saved command result while related fresh reads renew authority; later reads do not silently retarget local intent.
 */
export type EntitySettingsDialogEventOriginalValue = {original: string | null; value: string | null; token: string;
confirmed?: string | null};

/**
 * Describe the retained synchronous completion protocol of a native resource control command.
 * The implementing control owner interprets success text, optional navigation and the original failure; this contract carries no Vue refs or async recovery state.
 * Its browser-only DOM host remains separate from the application's actual useCommand outcome/draft owner rather than claiming an interchangeable implementation.
 */
export interface EntityCommand {

    /**
     * Report completion text and an optional redirect URL to the implementing native control owner.
     * That owner decides how to present the message or apply navigation; the callback contract itself does not clear input or confirm HTTP delivery.
     * The optional URL remains omitted when the completed operation supplies no navigation intent.
     */
    success(message: string, redirectUrl?: string): void;

    /**
     * Report the original unknown failure to the implementing native control owner's presentation path.
     * The owner decides safe wording and local recovery instead of this signature interpreting arbitrary exception text or inventing success.
     * The callback returns no replacement operation result and grants no retry or mutation authority.
     */
    error(error: unknown): void;
}

/**
 * Describe a native resource control host that begins one button-owned command or refuses it with null.
 * The host also accepts a general DOM element and original failure for local presentation when command creation cannot proceed.
 * These browser-only signatures retain no server Session, wire DTO or database authority and perform no action until a host implements them.
 */
export interface EntityCommandHost {

    /**
     * Ask the host to begin command ownership for the supplied native button.
     * Return its completion/error callbacks when admitted, or null when the host refuses to start this control's command.
     * The signature preserves the exact button identity and does not itself dispatch a request or represent the Vue async command state.
     */
    begin(control: HTMLButtonElement): EntityCommand | null;

    /**
     * Present an original failure associated with the supplied DOM control when no retained command callback is used.
     * Element intentionally includes controls beyond buttons; the host owns safe display and any focus behavior.
     * This synchronous reporting path supplies no successful-save, navigation or server permission evidence.
     */
    reportError(control: Element, error: unknown): void;
}
