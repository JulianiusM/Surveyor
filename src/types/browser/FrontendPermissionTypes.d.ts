/** Browser-only composition for prepared normalized Access controls; generated schemas own every wire shape. */
import type {
    NormalizedPermissionAccessEditorContract, NormalizedPermissionAudienceContract,
    NormalizedPermissionCellSaveContract, NormalizedPermissionEffectivePairContract,
    NormalizedPermissionLocalValueContract, NormalizedPermissionPolicyEntryContract,
    NormalizedPermissionResponsibilityContract,
    NormalizedPermissionCreationContextContract, NormalizedPermissionCreationSettingsContract,
    NormalizedPermissionAccessSaveContract, NormalizedPermissionGroupEditorContract,
    NormalizedPermissionPolicyBaselineContract, NormalizedPermissionCandidatePurposeContract,
    NormalizedPermissionRecipientEditorContract, EntityAdministratorProfileOptionsContract,
    NormalizedPermissionAccessSaveResultContract,
    NormalizedPermissionPersonalEntryChangeContract,
    NormalizedPermissionChangeReviewContract, NormalizedPermissionReviewAcknowledgementContract,
    NormalizedPermissionOwnContributionPageContract,
    NormalizedPermissionOwnContributionQueryContract, NormalizedPermissionOwnInvoiceProofReferenceContract, NormalizedPermissionReviewPoolContract,
    NormalizedPermissionParticipantContributionsContract,
    NormalizedPermissionPairContract, NormalizedPermissionReviewContextContract, NormalizedPermissionReviewContributionContentContract,
    NormalizedPermissionReviewItemRemedyContract, NormalizedPermissionReviewRegistrationRemedyContract, NormalizedPermissionReviewInvoiceRemedyContract,
    NormalizedPermissionReviewRemedyContract,
    ApiOperationMap, MutationResultContract, ListAssignmentResultContract, ProfileMigrationPreviewOutcomeContract,
} from '../shared/ApiSchemas';
import type {FrontendAsyncOperation, FrontendMetadataSnapshot, FrontendRequestScope, FrontendValueGetter} from './FrontendUiTypes';
import type {MetadataDraft} from '../../frontend/composables/entity/metadataDraft';
import type {useCommand} from '../../frontend/composables/commands/command';
import type {usePermissionRemedyReview} from '../../frontend/composables/entity/permissionRemedyReview';
import type {FrontendCreationCollector, FrontendCreationOptions} from './FrontendComponentTypes';
import type {PermissionCreationDrafts} from '../../frontend/composables/entity/permissionCreationDraft';
import type {Ref, UnwrapNestedRefs} from 'vue';
import type {PublicProfileReferenceContract} from '../shared/ApiSchemas';
import type {NormalizedPermissionEditorPairContract, NormalizedPermissionResourceContract} from '../shared/ApiSchemas';

/** Undefined means no selected starter, distinct from an explicit local Inherit. No existing resource/token is manufactured. */
export type PermissionCreationDraftValues = Record<string, NormalizedPermissionLocalValueContract | undefined>;
export type PermissionCreationDraftSnapshot = FrontendMetadataSnapshot<PermissionCreationDraftValues>;
export type PermissionCreationPairValues = Record<string, boolean>;
export type PermissionCreationPairSnapshot = FrontendMetadataSnapshot<PermissionCreationPairValues>;

/** One newly born audience draft has no current-root comparison token to adopt or send. */
export interface PermissionCreationAudienceDraft {
    audience: NormalizedPermissionAudienceContract;
    draft: MetadataDraft<PermissionCreationDraftValues, PermissionCreationDraftSnapshot, undefined>;
}

/** The actual root/collection collector captures its fields/File only after the existing creation admission succeeds. */
export type PermissionCreationCollector<Result> = (settings: NormalizedPermissionCreationSettingsContract) => ReturnType<FrontendCreationCollector<Result>>;

/** Compose the admitted initial context with the same root/collection eligibility, destination and single creation command. */
export interface PermissionCreationSource<Result> extends FrontendCreationOptions<Result> {
    context?: NormalizedPermissionCreationContextContract;
    eventId(): string | null;
    collect: PermissionCreationCollector<Result>;
    /** Actual admitted full-account creation lookup; the single creation command owns its read lifetime. */
    searchProfiles?(query: string, scope: FrontendRequestScope): Promise<EntityAdministratorProfileOptionsContract>;
}

/** An explicit newborn personal header has no old-root comparison or copied source policy. */
export interface PermissionCreationPersonalDraft {
    profile: PublicProfileReferenceContract;
    draft: MetadataDraft<PermissionCreationDraftValues, PermissionCreationDraftSnapshot, undefined>;
}

/** Local keys identify unfinished forms only; the backend allocates real Group UUIDs during atomic birth. */
export interface PermissionCreationGroupDraft {
    draft: MetadataDraft<PermissionAccessGroupValues, FrontendMetadataSnapshot<PermissionAccessGroupValues>, undefined>;
    policy: MetadataDraft<PermissionCreationDraftValues, PermissionCreationDraftSnapshot, undefined>;
    members: PublicProfileReferenceContract[];
}

/** Stable choices are actual admitted account results; free text supplies no identity. */
export interface PermissionCreationIdentityController {
    query: Ref<string>;
    selected: Ref<string>;
    options: Ref<EntityAdministratorProfileOptionsContract>;
    search(isCurrentPresentation: FrontendValueGetter<boolean>): Promise<void>;
    addPersonal(): string | undefined;
    addMember(groupKey: string): void;
}

/** The caller supplies current localized wording; server capability labels remain presentation from the admitted context. */
export type PermissionCreationLabels = Pick<PermissionAccessEditorLabels, 'policies' | 'local' | 'values' | 'audiences' | 'responsibilities'> & {
    unselected: string;
    incomplete: string;
    inheritance: string;
    mandatory: string;
    incompatible: string;
};

/** The prepared caller owns root/collection/File and command lifetime; this panel edits only its actual audience/association draft. */
export interface PermissionCreationEditorProps {
    state: UnwrapNestedRefs<PermissionCreationDrafts>;
    labels?: PermissionCreationLabels;
    connected: boolean;
    blocked: boolean;
    identity?: PermissionCreationIdentityController;
    identityLabels?: Pick<PermissionAccessMaintenanceLabels, 'addPerson' | 'search' | 'selectPerson' | 'group'
        | 'createGroup' | 'name' | 'addMember' | 'removeMember' | 'cancel'>;
}

/** Each exact tuple is one scalar field in the existing metadata draft, including explicit Inherit. */
export type PermissionAccessDraftValues = Record<string, NormalizedPermissionLocalValueContract>;

/** Display catalogue rules over the caller's selected draft. Creation can preserve an unset starter value. */
export interface PermissionPolicyRulesProps {
    pairs: readonly NormalizedPermissionEditorPairContract[];
    values: PermissionCreationDraftValues;
    labels: Pick<PermissionAccessEditorLabels, 'local' | 'responsibilities' | 'values'>;
    blocked: boolean;
    readOnly?: boolean;
    showUnavailable?: boolean;
    creationBaseline?: PermissionCreationDraftValues;
    unselected?: string;
    conflicts?: readonly string[];
}

/** Pick a practical task and action over the exact pairs supplied by an Access surface. */
export interface PermissionActionChooserProps {
    pairs: readonly NormalizedPermissionEditorPairContract[];
    conflicts?: readonly string[];
}

/** An already-admitted set of choices, grouped by action without merging responsibility values. */
export interface PermissionActionSummaryProps<Pair extends NormalizedPermissionPairContract> {
    pairs: readonly Pair[];
    resourceType?: NormalizedPermissionResourceContract['resourceType'];
}

export interface PermissionActionSummarySlots<Pair extends NormalizedPermissionPairContract> {
    default: (entry: {pair: Pair}) => unknown;
    title?: (entry: {capability: string; title: string}) => unknown;
}

/** The host supplies its normal audience labels and the current audience choice. */
export interface PermissionAudienceGuideProps {
    audiences: PermissionAccessEditorLabels['audiences'];
    selected: NormalizedPermissionAudienceContract;
}

/** A row sends an exact local value or an unset starter back to the draft owner. */
export interface PermissionPolicyRulesEmits {
    change: [key: string, value: NormalizedPermissionLocalValueContract | undefined];
}

/** Supplies the current, visible policy choices for a local Access transformation preview. */
export interface PermissionDraftActionsProps {
    resourceType: NormalizedPermissionResourceContract['resourceType'];
    pairs: readonly NormalizedPermissionEditorPairContract[];
    values: PermissionAccessDraftValues;
    labels: PermissionAccessEditorLabels;
    disabled: boolean;
}

/** The owned draft receives only the displayed exact changes, before its normal reviewed Save. */
export interface PermissionDraftActionsEmits {
    apply: [pairs: readonly NormalizedPermissionPairContract[], value: NormalizedPermissionLocalValueContract, draft: PermissionAccessDraftValues];
}
export type PermissionAccessDraftSnapshot = FrontendMetadataSnapshot<PermissionAccessDraftValues>;
export type PermissionAccessSubmittedValues = Record<string, PermissionAccessDraftValues>;
export type PermissionAccessEntryIntent = NormalizedPermissionPersonalEntryChangeContract['entry'];
export type PermissionAccessCandidatePurposeKind = NormalizedPermissionCandidatePurposeContract['kind'];

/** Whole-Group name and canonical UUID-set strings stay scalar fields in the existing review owner. */
export type PermissionAccessGroupValues = {name: string; members: string};
export type PermissionAccessGroupSnapshot = FrontendMetadataSnapshot<PermissionAccessGroupValues>;
export interface PermissionAccessGroupDraftState {
    qualified: boolean;
    baseline: NormalizedPermissionGroupEditorContract | null;
    draft: MetadataDraft<PermissionAccessGroupValues, PermissionAccessGroupSnapshot, string | undefined>;
    /** Only an unborn Group owns a separate policy draft; existing Group cells remain in their actual policy row. */
    policy?: MetadataDraft<PermissionAccessDraftValues, PermissionAccessDraftSnapshot, undefined>;
    members: NormalizedPermissionGroupEditorContract['members'];
    remove: boolean;
}

/** Values captured before the sole command starts; confirmation supplies presentation, never renewed authority. */
export interface PermissionAccessMaintenanceSubmitted {
    policies: PermissionAccessSubmittedValues;
    entries: Record<string, 'add' | 'remove'>;
    groups: Record<string, {values: PermissionAccessGroupValues; cells?: PermissionAccessDraftValues; remove: boolean; created: boolean}>;
}
export interface PermissionAccessMaintenanceConfirmation {
    submitted: PermissionAccessMaintenanceSubmitted;
    result: NormalizedPermissionAccessSaveResultContract;
}

/** One admitted consequence read bound to the exact submitted input and its original localized scope. */
export interface PermissionConsequenceReview {
    report: NormalizedPermissionChangeReviewContract;
    input: string;
    scope: FrontendRequestScope;
    informational?: boolean;
    mixedPersonal?: boolean;
}

/** Resolve the ordinary route of an admitted resource projected by a review or contribution reader. */
export type PermissionContributionOpenUrl = (resource: NonNullable<NormalizedPermissionReviewContextContract['resource']>) => string;

/** Resolve the host's normal Open destination for independently admitted review contexts. */
export interface PermissionConsequencePresentation {
    openUrl: PermissionContributionOpenUrl;
}

/** A localized capability caption and help, optionally scoped to an independently disclosed resource. */
export interface PermissionCapabilityTextProps {
    capability: NormalizedPermissionPairContract['capability'];
    title?: string;
    responsibilityLabel?: string;
    resourceType?: NormalizedPermissionResourceContract['resourceType'];
}

/** Render the server's admitted facts without repeating its authorization or exposing comparison material. */
export interface PermissionChangeReviewProps {
    report: Omit<NormalizedPermissionChangeReviewContract, 'reviewToken' | 'prospectiveGroupIds'>;
    presentation: PermissionConsequencePresentation;
    effectiveLabels: PermissionAccessEditorLabels['effective'];
    responsibilityLabels: PermissionAccessEditorLabels['responsibilities'];
    currentResource?: NormalizedPermissionResourceContract;
    audienceLabels?: Pick<PermissionAccessEditorLabels, 'audiences' | 'values'>;
    audienceResourceType?: NormalizedPermissionResourceContract['resourceType'];
    informational?: boolean;
    mixedPersonal?: boolean;
}

/** The changed settings for one qualified audience, person or retained record. */
export interface PermissionReviewActionsProps {
    changes: readonly (NormalizedPermissionChangeReviewContract['accessChanges'][number]['pairs'][number]
        | NonNullable<NormalizedPermissionChangeReviewContract['audienceChanges']>[number])[];
    effectiveLabels: PermissionChangeReviewProps['effectiveLabels'];
    audienceValues?: PermissionAccessEditorLabels['values'];
    resourceType?: NormalizedPermissionResourceContract['resourceType'];
}

/** Keep the admitted identity and review private to the exact current Profile workflow visit and submitted token. */
export interface ProfileTransferPreviewVisit {
    input: string;
    scope: FrontendRequestScope;
    outcome: ProfileMigrationPreviewOutcomeContract;
}

/** Bind one qualified review to the captured identity and exact removal confirmation text. */
export interface ProfileControlRemovalReviewVisit {
    input: string;
    scope: FrontendRequestScope;
    report: NormalizedPermissionChangeReviewContract;
}

/** Render admitted source evidence, with optional own proof and shared pool context in the card header. */
export interface PermissionContributionDetailsProps {
    content: NormalizedPermissionReviewContributionContentContract;
    proofUrl?: (reference: NormalizedPermissionOwnInvoiceProofReferenceContract) => string;
    commitment?: boolean;
    poolInCardHeader?: boolean;
}

/** Display admitted self-view or coordinator records with separately guarded opening and proof navigation. */
export interface PermissionOwnContributionsProps {
    contributions: Pick<NormalizedPermissionOwnContributionPageContract, 'scope' | 'records' | 'groups' | 'sections' | 'unscheduledGroups'>
        | Pick<NormalizedPermissionParticipantContributionsContract, 'scope' | 'records'>;
    openUrl: PermissionContributionOpenUrl;
    proofUrl?: PermissionContributionDetailsProps['proofUrl'];
    scheduledFrom?: string;
}

/** One rendered entity or civil day, carrying only the supplied page's admitted details and displays. */
export interface PermissionContributionCardGroup {
    key: string | number;
    day?: string;
    title?: string;
    eventTitle?: string;
    pool?: Pick<NormalizedPermissionReviewPoolContract, 'status' | 'description' | 'needsRecalculation'>;
    openResource?: NonNullable<NormalizedPermissionReviewContextContract['resource']>;
    records: NormalizedPermissionOwnContributionPageContract['records'];
    recordKeys?: (string | number)[];
}

/** A server-admitted Event heading over already selected entity cards. */
export interface PermissionContributionSection {
    key: string | number;
    title?: string;
    startDate?: string;
    groups: PermissionContributionCardGroup[];
}

/** Derive a presentation key from a current contribution or collection descriptor. */
export type PermissionContributionPresentationKey<T> = (item: T, index: number) => string;

/** A visible result node and its position before the same page updates. */
export interface PermissionContributionViewportAnchor {
    node: HTMLElement;
    top: number;
}

/** Read the captured current Profile's selected own-commitment view and bounded filters. */
export interface PreparedOwnContributionOperations extends Pick<PermissionOwnContributionsProps, 'openUrl'> {
    proofUrl: NonNullable<PermissionContributionDetailsProps['proofUrl']>;
    read(query: NormalizedPermissionOwnContributionQueryContract, scope: FrontendRequestScope,
        signal: AbortSignal): Promise<NormalizedPermissionOwnContributionPageContract>;
}

/** The staged Event organizer host can inspect only its admitted current registration row. */
export interface PreparedParticipantContributionOperations extends Pick<PermissionOwnContributionsProps, 'openUrl'> {
    read(eventId: string, registrationId: string, scope: FrontendRequestScope,
        signal: AbortSignal): Promise<NormalizedPermissionParticipantContributionsContract>;
}

/** Share source rendering and stale-scope retirement without mixing the two read qualifications. */
export type PreparedContributionPanelProps =
    {own: PreparedOwnContributionOperations; participant?: undefined}
    | {own?: undefined; participant: {operations: PreparedParticipantContributionOperations; eventId: string; registrationId: string}};

/** Commit search and the applicable private filter choices together before resetting an opaque page. */
export interface PreparedOwnContributionFilters extends Pick<NormalizedPermissionOwnContributionQueryContract, 'type' | 'time'> {
    q: string;
    includeArchived: boolean;
}

/** Identifies the control that initiated an own-contribution page read. */
export type PreparedContributionPageDirection = 'previous' | 'next';

/** The source owner's independent command and current own-state reader share the same finite descriptor. */
export interface PermissionItemRemedyOperations {
    apply(input: NormalizedPermissionReviewItemRemedyContract, scope: FrontendRequestScope):
        Promise<MutationResultContract | ListAssignmentResultContract>;
    inspect(input: NormalizedPermissionReviewItemRemedyContract, scope: FrontendRequestScope): Promise<boolean>;
    registration?: PermissionRegistrationRemedyOperations;
    finance?: PermissionFinanceReviewOperations;
}

/** Offer an exact current invoice through its independently admitted Finance source and native confirmation. */
export interface PermissionFinanceReviewOperations {
    canOpenFinanceReview(input: NormalizedPermissionReviewInvoiceRemedyContract): boolean;
    openFinanceReview(input: NormalizedPermissionReviewInvoiceRemedyContract, scope: FrontendRequestScope, onSaved: PermissionFinanceReviewSaved): void;
}

/** The initiating Access review may renew after the independent Finance operation confirms. */
export type PermissionFinanceReviewSaved = () => void;

/** Registration cancellation uses its own reviewed Event command and post-uncertainty exact current-state read. */
export interface PermissionRegistrationRemedyOperations {
    review(input: NormalizedPermissionReviewRegistrationRemedyContract, scope: FrontendRequestScope): Promise<NormalizedPermissionChangeReviewContract>;
    apply(input: NormalizedPermissionReviewRegistrationRemedyContract, acknowledgement: NormalizedPermissionReviewAcknowledgementContract,
        scope: FrontendRequestScope): Promise<MutationResultContract>;
    inspect(input: NormalizedPermissionReviewRegistrationRemedyContract, scope: FrontendRequestScope): Promise<boolean>;
}

/** An Access host can offer these prepared original source operations when it supplies their adapters. */
export type PermissionAccessRemedy = NormalizedPermissionReviewItemRemedyContract | NormalizedPermissionReviewRegistrationRemedyContract;

/** Binds one source remedy lifetime to the host's independently reviewed initiating action. */
export interface PermissionRemedyReviewSource {
    report(): PermissionChangeReviewProps['report'] | undefined;
    operations(): PermissionItemRemedyOperations | undefined;
    current(): boolean;
    blocked(): boolean;
    invalidate(): void;
    refresh(): Promise<void>;
    beforeWrite?(): void;
}

/** The standalone association hosts provide the review and its existing refresh action. */
export interface PermissionAssociationReviewProps extends Omit<PermissionChangeReviewProps, 'report'> {
    report?: PermissionChangeReviewProps['report'];
    blocked: boolean;
    refresh: FrontendAsyncOperation;
}

/** Reuses the same source-action choices and confirmation across review hosts. */
export interface PermissionRemedyControlsProps extends Pick<PermissionChangeReviewProps, 'presentation' | 'effectiveLabels' | 'responsibilityLabels'> {
    review: ReturnType<typeof usePermissionRemedyReview>;
    options?: readonly NormalizedPermissionReviewRemedyContract[];
    blocked: boolean;
}

/** Prepared host operations reuse actual qualified readers and one complete ordinary Save. No client recipient branch is accepted. */
export interface PermissionAccessMaintenanceOperations {
    readPolicy(target: NormalizedPermissionPolicyBaselineContract['target'], scope: FrontendRequestScope): Promise<NormalizedPermissionPolicyBaselineContract>;
    readGroup(groupId: string, scope: FrontendRequestScope): Promise<NormalizedPermissionGroupEditorContract>;
    readRecipient(profileId: string, scope: FrontendRequestScope): Promise<NormalizedPermissionRecipientEditorContract>;
    candidates(purpose: NormalizedPermissionCandidatePurposeContract, query: string, scope: FrontendRequestScope): Promise<EntityAdministratorProfileOptionsContract>;
    review(input: NormalizedPermissionAccessSaveContract, scope: FrontendRequestScope): Promise<NormalizedPermissionChangeReviewContract>;
    save(input: NormalizedPermissionAccessSaveContract, acknowledgement: NormalizedPermissionReviewAcknowledgementContract,
        scope: FrontendRequestScope): Promise<NormalizedPermissionAccessSaveResultContract>;
}

/** The existing four Settings hosts that can mount the prepared Access editor. */
export type PreparedAccessResourceType = Exclude<NormalizedPermissionResourceContract['resourceType'], 'survey'>;

/** The exact Access route is selected independently of ordinary entity Open. */
export type PreparedAccessResource = Omit<NormalizedPermissionResourceContract, 'resourceType'> & {
    resourceType: PreparedAccessResourceType;
};

/** Caller-localized maintenance wording contains no transport or implementation labels. */
export interface PermissionAccessMaintenanceLabels {
    addPerson: string; removePerson: string; search: string; selectPerson: string;
    group: string; createGroup: string; editGroup: string; deleteGroup: string;
    name: string; members: string; addMember: string; removeMember: string; cancel: string;
    selectedEffective: string;
    acknowledge: string;
}

/** Retain a removed policy's unsaved values without treating its old comparison as permission to recreate it. */
export interface PermissionAccessPolicyDraftState {
    entry: NormalizedPermissionPolicyEntryContract;
    draft: MetadataDraft<PermissionAccessDraftValues, PermissionAccessDraftSnapshot>;
    present: boolean;
}

/** Callers supply their current locale wording; static wire identities and server labels never select a locale. */
export interface PermissionAccessEditorLabels {
    policies: string;
    local: string;
    yourEffective: string;
    sourceLimited: string;
    review: string;
    save: string;
    removed: string;
    discard: string;
    refresh: string;
    values: Record<NormalizedPermissionLocalValueContract, string>;
    audiences: Record<NormalizedPermissionAudienceContract, string>;
    responsibilities: Record<NormalizedPermissionResponsibilityContract, string>;
    effective: Record<NormalizedPermissionEffectivePairContract['value'], string>;
    memberCount(count: number): string;
}

/** The real prepared caller supplies one admitted projection and its existing command/recovery owner; this creates no endpoint. */
export interface PermissionAccessEditorProps {
    snapshot: NormalizedPermissionAccessEditorContract;
    command: ReturnType<typeof useCommand>;
    labels: PermissionAccessEditorLabels;
    /** Additional write/edit barrier; the existing read recovery owner independently admits fresh authority reads. */
    blocked: boolean;

    /** Lock the task strip while its containing Settings dialog owns a pending operation or read recovery. */
    navigationLocked?: boolean;
    footerTarget?: HTMLElement | null;

    /** A Settings host that can inspect its Event connection may prove that this tool has no source. */
    inheritanceAttached?: boolean;
    review(input: NormalizedPermissionCellSaveContract, scope: FrontendRequestScope): Promise<NormalizedPermissionChangeReviewContract>;
    save(input: NormalizedPermissionCellSaveContract, acknowledgement: NormalizedPermissionReviewAcknowledgementContract,
        scope: FrontendRequestScope): Promise<NormalizedPermissionAccessSaveResultContract>;
    consequences: PermissionConsequencePresentation;
    remedies?: PermissionItemRemedyOperations;
    /** Execute an actual fresh read after confirmation or deliberate recovery, bypassing previously started observers. */
    read(scope: FrontendRequestScope): Promise<NormalizedPermissionAccessEditorContract>;
    maintenance?: PermissionAccessMaintenanceOperations;
    maintenanceLabels?: PermissionAccessMaintenanceLabels;

    /** The mounted host's resource for the private generic-link management transport. */
    linkResource?: PreparedAccessResource;
}

/** Adopt the optional Event source selection inside an admitted Access view. */
export interface PreparedPermissionInheritanceProps {
    resource: ApiOperationMap['getResourceInheritance']['parameters']['path'];
    pairs: readonly NormalizedPermissionAccessEditorContract['pairs'][number][];
    labels: PermissionAccessEditorLabels;
    presentation: PermissionConsequencePresentation;
    blocked: boolean;

    /** The enclosing Settings dialog can hold a read during a different pending task. */
    readLocked?: boolean;
    footerTarget?: HTMLElement | null;
    navigationLocked?: boolean;
    refreshAccess(): Promise<void>;
}

export type PreparedPermissionInheritanceValues = Record<string, boolean>;
export type PreparedPermissionInheritanceDraft = MetadataDraft<PreparedPermissionInheritanceValues,
    FrontendMetadataSnapshot<PreparedPermissionInheritanceValues>>;
