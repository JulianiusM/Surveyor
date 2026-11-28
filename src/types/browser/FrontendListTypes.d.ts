/**
 * Defines browser-only composition contracts for Packing and Drivers list screens and the shared list creation/reorder controls.
 * Features inject their real generated reads and writes, scoped query identities, mounted-lifetime predicates and draft collectors;
 * the common owners coordinate read retirement, command recovery and initiating-control presentation without owning grants or rows.
 * Wire projections remain aliases or selected properties of the shared generated API contracts. Lexical Quick Add input, drag
 * snapshots, personal packed-storage availability and Vue props/events remain local presentation concerns rather than another API model.
 */

import type {
    DriversAssignmentResultContract,
    DriversItemViewContract,
    DriversListViewContract,
    DriversMetadataContract,
    EntityCreationResultContract,
    EventPickerOptionContract,
    ListAssigneeContract,
    ListAssignmentResultContract,
    NormalizedDriversCreateInputContract,
    NormalizedDriversDuplicateContract,
    NormalizedPermissionCreationContextContract,
    NormalizedPermissionCreationEntryContract,
    PackingItemViewContract,
    PackingListViewContract,
    PackingMetadataContract,
} from '../shared/ApiSchemas';
import type {FrontendResponseStatus} from '../shared/FrontendTypes';
import type {FrontendEditorEmits} from './FrontendComponentTypes';

import type {ComputedRef, Ref} from 'vue';
import type {FrontendRequestScope, FrontendRead, FrontendPlainMessageKey, FrontendEventPickerSource, FrontendActionState} from './FrontendUiTypes';
import type {useCommand} from '../../frontend/composables/commands/command';


/**
 * Inject one feature's current resource identity, query family and scoped detail read into the shared list-detail lifecycle.
 * The generic T is the generated feature projection inside the standard read envelope. Read denial delegates dependent cleanup
 * back to the feature, while the common owner handles obsolete completion, query retention and fresh recovery.
 */
export interface FrontendListSource<T> {
    resourceId: ComputedRef<string>;
    queryKey: ComputedRef<readonly unknown[]>;

    /**
     * Return the live query family whose prior detail projection may be retained for this resource.
     * The shared detail owner checks actual registered queries against this family and releases retention on denial or replacement.
     * This getter starts no read and must not include another actor/resource's data merely to preserve a placeholder.
     */
    resourceFamily(): readonly unknown[];

    /**
     * Read the selected resource id through the feature's generated API using captured scope and AbortSignal.
     * The optional previous envelope supports the existing read contract; return the actual generated projection and response status.
     * Failures propagate to shared query handling, which rejects obsolete completions and delegates validated denial cleanup.
     */
    read(id: string, scope: FrontendRequestScope, signal: AbortSignal, previous?: FrontendRead<T>): Promise<FrontendRead<T>>;

    /**
     * Retire feature-selected dependent data after the shared detail owner has closed a validated read denial.
     * failure is the observed Error carrying the existing transport denial evidence. The feature owns dependent editor/personal state
     * cleanup; this callback does not turn ordinary read failure into denial or select a replacement resource.
     */
    denied(failure: Error): void;
}

/**
 * Provide live drag eligibility, one displayed membership/order and its opaque comparison token to shared reordering.
 * The gesture captures IDs/token once and submits only that reviewed ordering. Feature commands retain server scope, rejection,
 * uncertain-delivery recovery and confirmed refresh; this interface supplies no optimistic row mutation.
 */
export interface FrontendListReorderSource {

    /**
     * Return whether the current feature/action state permits beginning or continuing a drag gesture.
     * Revocation or command locks make the shared reorder owner release its captured gesture and marker.
     * A true result is local presentation eligibility; the later feature command and server still validate the write.
     */
    available(): boolean;

    /**
     * Return the displayed reorder scope's current row IDs in their exact current order.
     * Drag start snapshots this membership once so a background read cannot silently change the reviewed gesture.
     * Activity supplies its selected day's scope; Packing and Drivers supply their own admitted list scope.
     */
    ids(): string[];

    /**
     * Return the opaque current order-comparison token associated with the displayed membership.
     * An absent token prevents a reviewed drag from starting. The gesture captures the value once and never substitutes a newer
     * projection's token at drop; actual token validity remains with the feature/server comparison owner.
     */
    token(): string | undefined;

    /**
     * Submit the calculated captured ids ordering with its original token through the feature command.
     * The shared gesture resets its marker before awaiting this promise and performs no optimistic saved-row reorder.
     * The feature owns scoped API dispatch, confirmed refresh, rejection and uncertain delivery; failures retain that path.
     */
    submit(ids: string[], token: string): Promise<unknown>;
}

/**
 * Retain the common Quick Add description and native number input value before feature submission.
 * Capacity can remain lexical text, including empty or invalid input, until the existing feature collector applies its own
 * conversion/default. This local draft is intentionally distinct from nullable numeric saved-item fields.
 */
export interface FrontendListQuickAddValues {
    description: string;
    maxAssignees: number | string;
}

/**
 * Identify the one initiating add, membership, deletion, organizer-assignment or required-item control.
 * The list action owner holds this presentation selection through command settlement and confirmed reset. It contains no saved
 * row, grant or delivery verdict and can be released without changing actual list data.
 */
export type FrontendListPendingControl = {kind: 'add'} | {kind: 'assign' | 'delete' | 'assignment' | 'required'; id: string};

/**
 * Select the shared generated item identity and current self-membership needed by list assignment gestures.
 * Packing and Drivers supply their admitted wire rows directly; their shared property selection stays tied to both API shapes.
 * The action owner computes the desired inverse membership without copying counters, participants or feature-specific fields.
 */
export type FrontendListActionItem = Pick<PackingItemViewContract | DriversItemViewContract, 'id' | 'selfAssigned'>;

/**
 * Inject the feature's existing command and scoped operations into shared assignment, deletion and Quick Add handling.
 * Features retain endpoint selection, current input collection, authority and draft reset. The common owner holds the initiating
 * control and resets Quick Add only after the existing command returns a confirmed result.
 */
export interface FrontendListActionSource {
    command: Pick<ReturnType<typeof useCommand>, 'action' | 'run'>;

    /** Read this visit's currently admitted list and exact action evidence without issuing a request. */
    current(): Pick<PackingListViewContract | DriversListViewContract, 'capabilities' | 'blockedActions' | 'items'> | null | undefined;
    pendingControl: Ref<FrontendListPendingControl | null>;

    /**
     * Dispatch the selected itemId's requested self-membership assigned value in the captured scope.
     * The feature supplies its actual assignment API; shared actions retain the initiating row without changing membership locally.
     * Return the existing operation result or rejection for the command owner to classify and refresh.
     */
    assign(itemId: string, assigned: boolean, scope: FrontendRequestScope): Promise<unknown>;

    /**
     * Dispatch deletion of exactly itemId through the feature's existing scoped operation.
     * The common action owner has already checked availability and obtained its localized native confirmation.
     * Return the real result/failure; saved row removal, capacity and related cleanup remain server owned.
     */
    removeItem(itemId: string, scope: FrontendRequestScope): Promise<unknown>;

    /**
     * Dispatch organizer removal of exactly assignmentId under the captured actor scope.
     * The feature chooses its real operation and permission boundary; the shared action owner retains only the initiating control.
     * Return the existing operation result/failure without creating another assignment snapshot or confirmation protocol.
     */
    removeAssignment(assignmentId: string, scope: FrontendRequestScope): Promise<unknown>;

    /**
     * Collect the feature's current Quick Add values and issue its existing item creation in scope.
     * The common action owner uses creation-like unknown-result review and waits for the command's actual verdict.
     * Return the real result/failure; do not clear entered input merely because request dispatch has begun.
     */
    addItem(scope: FrontendRequestScope): Promise<unknown>;

    /**
     * Reset the feature's Quick Add draft after the shared command returns a confirmed truthy result.
     * The common action owner invokes this before releasing the initiating control, including saved writes whose follow-up read failed.
     * Rejected, unknown and obsolete results do not call this hook, so recovery cannot silently discard or replay the draft.
     */
    resetItem(): void;
    messages: {
        assigned: FrontendPlainMessageKey;
        unassigned: FrontendPlainMessageKey;
        confirmDelete: FrontendPlainMessageKey;
        deleted: FrontendPlainMessageKey;
    };
}

/**
 * Provide current detail lifetime, denial, read status and explicit refresh to shared command recovery.
 * These getters read feature-owned state instead of mirroring rows or permission. Refresh performs the real current read needed
 * for recovery; a retained projection or an active component alone cannot acknowledge uncertain command delivery.
 */
export interface FrontendListCommandSource {

    /**
     * Return whether this mounted feature detail owner has not retired.
     * Shared command recovery checks this live predicate before starting fresh work and after relevant asynchronous boundaries.
     * It describes lifetime only and does not establish current actor, read or write authority.
     */
    active(): boolean;

    /**
     * Return whether the actual current detail read owner has closed its read authority.
     * Shared recovery uses this state rather than assuming a retained projection remains readable.
     * The feature query/transport supplies denial evidence; this getter starts no request and changes no command verdict.
     */
    denied(): boolean;

    /**
     * Return whether the feature's actual detail read is currently outstanding.
     * Shared read-action presentation combines this with command reconciliation so the initiating read remains pending through recovery.
     * No separate timer, network request or duplicate loading state is owned by this getter.
     */
    reading(): boolean;

    /**
     * Return the current detail read Error, or null when that read owner has none.
     * Shared retry policy reads its actual backoff/denial evidence instead of treating cached data as a successful fresh read.
     * The getter preserves error identity and does not display arbitrary exception text itself.
     */
    error(): Error | null;

    /**
     * Perform the feature's explicit fresh detail read and await its existing delivery/reconciliation boundary.
     * Shared command recovery requires current read evidence rather than merely returning a retained DTO.
     * Failures propagate for the actual recovery surface; this callback repeats no mutation and resets no draft by itself.
     */
    refresh(): Promise<void>;
}

/**
 * Capture the exact Settings editor families and resource identity selected for denial retirement.
 * After cancellation/removal, the shared owner compares this captured ID with currentResource before independent detail recovery.
 * Families are supplied by the feature so this declaration does not infer editor keys or broaden eviction to unrelated data.
 */
export interface FrontendListSettingsRetirement {
    resourceId: string;

    /**
     * Return the feature's live resource identity after selected Settings families finish eviction.
     * The retirement owner compares it with the captured resourceId before refreshing related detail.
     * This prevents a continuation from refreshing a replacement resource and does not select any query key or permission.
     */
    currentResource(): string;
    families: readonly (readonly unknown[])[];
}

/**
 * Provide the mounted feature lifetime and its existing detail-refresh operation for Settings-denial cleanup.
 * The shared retirement owner evicts the selected editor families first, then rechecks lifetime/resource/actor before refresh.
 * The returned refresh value is deliberately uninterpreted and cannot establish Settings authority or repeat a Settings write.
 */
export interface FrontendListSettingsRetirementSource {

    /**
     * Return whether the owning feature remains mounted for Settings-denial recovery.
     * The retirement owner checks this after awaiting editor-family cancellation/removal and alongside actor/resource admission.
     * A retired result ends that continuation without starting another read or changing the independent detail draft.
     */
    active(): boolean;

    /**
     * Refresh the owning feature's actual detail after selected Settings projections have retired.
     * The caller retains existing recovery semantics and any result receipt; the shared retirement owner only awaits completion.
     * Current failures propagate and no return value is interpreted as renewed Settings authority or permission to replay a write.
     */
    refresh(): Promise<unknown>;
}

/** Current list detail hints and the feature's ordinary Settings and metadata key owners. */
export interface FrontendListSettingsAdmissionSource {
    resourceId: ComputedRef<string>;
    detail: ComputedRef<FrontendListSettingsDetail | null | undefined>;
    keys: {
        settings(context: FrontendRequestScope['context'] | undefined, id: string): readonly unknown[];
        metadata(context: FrontendRequestScope['context'] | undefined, id: string): readonly unknown[];
    };
}

/** Use only generated identity and independent Settings/Access hints from an admitted list projection. */
export interface FrontendListSettingsDetail extends Pick<PackingListViewContract, 'id' | 'preparedAccess'> {
    capabilities?: Pick<NonNullable<PackingListViewContract['capabilities']>, 'manageSettings'>;
}

/**
 * Use the generated common root creation fields at the explicit list-form collector boundary.
 * The form owns these entered root values while Packing/Activity collections stay in feature drafts. API field changes therefore
 * reach creation consumers through the shared contract rather than a second browser-owned request shape.
 */
export type FrontendListCreationValues = NormalizedDriversCreateInputContract;

/**
 * Select only the generated root fields that the common Duplicate form can initialize.
 * Assignments, rides and authors are excluded by this existing copy protocol; features may extend it with their own copyable rows.
 * Copy visibility supplies source values and form definitions, while submission still rechecks standalone creation admission.
 */
export type FrontendListCreationCopy = Pick<NormalizedDriversDuplicateContract,
    'title' | 'description' | 'formContext' | 'selectedEvent'>;

/**
 * Adapt a list feature to the shared ordinary Create and Duplicate form without constructing endpoints there.
 * Generated operations and query keys remain feature supplied; optional hooks own collection initialization/reset and dirty input.
 * Preparation captures current root/file/feature values only at deliberate submit and returns either a local issue or one scoped write.
 */
export interface FrontendListCreationSource<TCopy extends FrontendListCreationCopy> {

    /**
     * Build this feature's ordinary creation-entry query key for the actor context and optional contextual Event.
     * The shared form supplies current identities while the feature chooses its canonical query family.
     * This getter identifies a read only; URL context and a cache key do not establish creation or Event-link permission.
     */
    creationKey(context: string | null | undefined, eventId?: string): readonly unknown[];

    /**
     * Build this feature's duplicate-source query key for actor context, nullable source id and optional Event context.
     * The form enables the query only for a selected source; the feature retains canonical resource/family ownership.
     * A warm key cannot replace the actual admitted copy read or standalone creation preflight.
     */
    duplicateKey(context: string | null | undefined, id: string | null, eventId?: string): readonly unknown[];
    eventPicker: FrontendEventPickerSource;
    initialContext?: NormalizedPermissionCreationContextContract;
    initialSelectedEvent?: EventPickerOptionContract | null;
    initialDuplicate?: TCopy;
    initialError?: FrontendPlainMessageKey;

    /**
     * Read the feature's ordinary creation entry for scope, optional cancellation, exact returnTo and contextual eventId.
     * Return the generated page-entry/context envelope so shared admission can handle render, login or denial consistently.
     * This operation creates nothing and does not infer Event linkage from the caller-supplied URL context.
     */
    createEntry(scope: FrontendRequestScope, signal?: AbortSignal, returnTo?: string, eventId?: string): Promise<NormalizedPermissionCreationEntryContract>;

    /**
     * Read the admitted copy projection for source id using scope, optional cancellation and contextual eventId.
     * Return the feature's generated/selected TCopy fields; initialization later copies them once into an independent local draft.
     * Read failure follows source recovery and cannot silently authorize submission or discard an already initialized draft.
     */
    duplicate(id: string, scope: FrontendRequestScope, signal?: AbortSignal, eventId?: string): Promise<TCopy>;

    /**
     * Optionally initialize the feature collection draft from an admitted copy, or empty creation when copy is absent.
     * The shared form calls this once before recording its combined root/collection dirty baseline.
     * Later background reads must not use this hook to overwrite entered collection values or duplicate source file bytes.
     */
    initialize?(copy?: TCopy): void;

    /**
     * Optionally release feature-owned collection input after the shared form commits a new route/actor draft identity.
     * The common form resets its own root fields and submission presentation separately.
     * This hook does not run for cancelled navigation or ordinary definition refresh and must not replay an old creation.
     */
    reset?(): void;

    /**
     * Optionally return the current feature collection input for the common form's local dirty serialization.
     * The shared form combines it with root values; selected File presence is tracked separately.
     * This snapshot is a draft comparison only, with no persistence, current read evidence or business permission meaning.
     */
    draft?(): unknown;

    /**
     * Resolve the confirmed generated creation result to this feature's destination URL.
     * The existing creation command marks submission complete before handing that destination to shared navigation delivery.
     * The resolver performs no write; navigation failure cannot make the already confirmed creation repeatable.
     */
    destination(result: EntityCreationResultContract): string;

    /**
     * Collect the current root values, selected image and feature collection at deliberate submit.
     * Return a plain localized error identity for invalid local input, or one operation holding the intended request values.
     * The shared creation owner invokes that operation only after current standalone admission and retains unknown-delivery review.
     */
    prepare(values: FrontendListCreationValues, image: File | null):
        {error: FrontendPlainMessageKey} | {

        /**
         * Execute the single prepared creation request under the captured actor scope.
         * The feature collector has already fixed intended root, image and collection values for this deliberate submission.
         * Return the generated creation result or actual failure so the shared command owns confirmation, uncertainty and navigation delivery.
         */
        operation(scope: FrontendRequestScope): Promise<EntityCreationResultContract>
    };
}

/**
 * Name Drivers' generated admitted detail projection for browser list consumers.
 */
export type DriversApiList = DriversListViewContract;

/**
 * Name Drivers' generated Settings/metadata projection without copying its wire fields.
 */
export type DriversApiMetadata = DriversMetadataContract;

/**
 * Name the generated Drivers membership result used by its existing assignment adapter.
 */
export type DriversApiAssignment = DriversAssignmentResultContract;

/**
 * Name the generated Drivers row, retaining its admitted capacity, membership and comparison fields.
 */
export type DriversApiItem = DriversItemViewContract;

/**
 * Name Packing's generated admitted detail projection for browser list consumers.
 */
export type PackingApiList = PackingListViewContract;

/**
 * Name Packing's generated Settings/metadata projection without copying its wire fields.
 */
export type PackingApiMetadata = PackingMetadataContract;

/**
 * Name the shared generated list membership result returned by Packing assignment operations.
 */
export type PackingApiAssignment = ListAssignmentResultContract;

/**
 * Name the generated Packing row, retaining its title, membership and comparison fields.
 */
export type PackingApiItem = PackingItemViewContract;

/**
 * Identify the shared Packing and Drivers dialog's current list and optional admitted display title.
 * metadataAvailable describes the parent's independently admitted metadata projection; it is not a replacement permission decision.
 */
export type ListSettingsProps = {listId: string; listTitle?: string; metadataAvailable?: boolean; preparedAccess?: boolean; preparedSettings?: boolean};

/**
 * Select Packing's generated title value for its local Quick Add draft.
 * The surrounding draft keeps lexical capacity and description separately; the title's required string shape follows the wire owner.
 */
export type PackingPageFreshItemTitle = Pick<PackingItemViewContract, 'title'>;

/**
 * Restrict Packing InlineCell patches to the admitted row's existing title, description and capacity fields.
 */

export type PackingInlineField = keyof Pick<PackingApiItem, 'title' | 'description' | 'maxAssignees'>;

/**
 * Restrict Drivers InlineCell patches to its admitted row's existing description and capacity fields.
 */
export type DriversInlineField = keyof Pick<DriversApiItem, 'description' | 'maxAssignees'>;

/**
 * Render admitted assignees, any hidden-count notice and the parent-owned organizer-removal state.
 * Labels and pending identity belong to the caller; this component presents rows and emits intent without selecting a profile or API.
 */
export type EntityAssigneesProps = {
    hiddenCount?: number;
    assignees: ListAssigneeContract[];
    removable: boolean;
    disabled: boolean;
    unavailableReason?: string;
    pendingAssignmentId?: string | null;
    removeLabel: string;
};

/**
 * Report the explicitly selected saved assignment ID to its owning list removal command.
 */
export type EntityAssigneesEmits = {
    remove: [
        id: string
    ];
};

/**
 * Present the current row's admitted self-membership, capacity and command availability with feature labels.
 * Disabled/pending distinguish current command presentation from assignment state; optional Everyone wording remains caller selected.
 */
export type EntityAssignmentActionsProps = {
    available: boolean;
    assigned: boolean;
    full: boolean;
    disabled: boolean;
    unavailableReason?: string;
    pending?: boolean;
    everyone?: string;
    assignLabel: string;
    removeLabel: string;
    fullLabel: string;
};

/**
 * Report a deliberate self-membership toggle for the parent to dispatch through its existing command.
 */
export type EntityAssignmentActionsEmits = {
    toggle: [
    ];
};

/**
 * Present feature-supplied admitted list totals with explicit localized counter labels.
 * Optional participant count distinguishes features that expose that aggregate; this view calculates no membership or permission.
 */
export type EntityListCountersProps = {
    participants?: number;
    items: number;
    open: number;
    empty: number;
    participantsLabel: string;
    itemsLabel: string;
    openLabel: string;
    emptyLabel: string;
};

/**
 * Present the parent's description and lexical capacity draft alongside current submission availability.
 * Pending and hintClass affect only the shared control; input conversion, actual item title and command dispatch stay with the feature.
 */
export type EntityQuickAddProps = {
    description: string;
    capacity: FrontendListQuickAddValues['maxAssignees'];
    disabled: boolean;
    unavailableReason?: string;
    pending?: boolean;
    hintClass?: string;
};

/**
 * Return description/capacity edits and an explicit submit intent to the feature's live Quick Add draft.
 * The capacity payload preserves native number-or-string input so invalid or empty text is not silently replaced with a saved value.
 */
export type EntityQuickAddEmits = {
    'update:description': [
        value: string
    ];
    'update:capacity': [
        value: FrontendListQuickAddValues['maxAssignees']
    ];
    submit: [
    ];
};

/**
 * Retain one drag-start row ID, exact displayed membership and opaque order comparison token.
 * Later reads do not replace this reviewed snapshot; drop consumes it once and feature submission owns comparison validation.
 */
export type ListReorderUseListReorderIdToken = {
    id: string;
    token: string;
    ids: string[];
};

/**
 * Retain a current drag target and whether insertion is before or after that row.
 * This transient geometry selection supplies the marker and drop position without changing the displayed or saved row order.
 */
export type ListReorderUseListReorderIdAfter = {
    id: string;
    after: boolean;
};


/**
 * Describe one personal packed-key read without confusing a missing key with unavailable browser storage.
 * An available missing key is unchecked; unavailable storage supplies no durable baseline. The Packing page owns any mounted
 * fallback and failed-write retry, independently of server list rows and their Everyone/membership commands.
 */
export interface PackingPackedRead {
    packed: boolean;
    available: boolean;
}

/**
 * Retain one finite inventory of existing Packed aliases for the admitted list scope.
 * The index contains only recognized UUID list/item keys; unknown local storage remains outside
 * this feature. An incomplete inventory cannot establish a safe read or explicit alias cleanup.
 */
export interface PackingPackedKeySnapshot {
    listId: string;
    aliases: ReadonlyMap<string, readonly string[]>;
    available: boolean;
}

/** Supply browser storage enumeration without requiring writers in the read-only snapshot operation. */
export type PackingPackedStorageReader = Pick<Storage, 'getItem' | 'key' | 'length'>;
