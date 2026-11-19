/**
 * Names the generated API contracts consumed by both server adapters and browser features.
 * Authored OpenAPI definitions in contracts/api/v1 remain the sole structural source; these aliases
 * provide stable domain names without copying fields or exposing private persistence/request types.
 * Computed generic selections use the same maps, while ordinary feature consumers import named aliases.
 */

import type {components, operations, paths} from './api/v1';

/** Complete generated component namespace for generic contract tooling. */
export type ApiComponentMap = components;

/** Named schema inventory for type-safe generic feature selection. */
export type ApiSchemaMap = components['schemas'];

/** Generated operation inventory binds route IDs, request bodies and responses together. */
export type ApiOperationMap = operations;

/** Generated path inventory binds HTTP client methods to the authored API. */
export type ApiPathMap = paths;

/** Application resource-root identity vocabulary used by generated transport and the common runtime registry. */
export type EntityRootTypeContract = ApiSchemaMap['EntityRootType'];

/** Minimal already-admitted Profile identity/name, without account, guest or contact fields. */
export type PublicProfileReferenceContract = ApiSchemaMap['PublicProfileReference'];

/** Retry classification from the authored operation metadata vocabulary, shared by manifest and browser policy delivery. */
export type ApiRetryPolicyContract = ApiSchemaMap['ApiRetryPolicy'];

/** Current-value comparison family selected by authored operation metadata; it grants no actor authority. */
export type ApiPreconditionContract = ApiSchemaMap['ApiPrecondition'];

/** Required operation-policy fields and permitted metadata extensions from the sole authored API definition. */
export type ApiCommandPolicyContract = ApiSchemaMap['ApiCommandPolicy'];

/** Neutral closed root values accepted by shared list creation fields. */
export type ListCreationInputContract = ApiSchemaMap['ListCreationInput'];

/** Neutral saved root values/context copied by list features before independent creation validation. */
export type ListDuplicateFieldsContract = ApiSchemaMap['ListDuplicateFields'];

/** Persisted and submitted Activity assignment mode from its shared finite API vocabulary. */
export type ActivityAssignmentModeContract = ApiSchemaMap['ActivityAssignmentMode'];

/** Non-null Activity rounding selection; nullable uses remain explicit at their property owner. */
export type ActivityRoundingModeContract = ApiSchemaMap['ActivityRoundingMode'];

/** Persisted recommendation lifecycle values used by both API review and ORM metadata. */
export type ActivityRecommendationStatusContract = ApiSchemaMap['ActivityRecommendationStatus'];

/** Recommendation placement operation from the common authored Activity vocabulary. */
export type ActivityRecommendationOperationContract = ApiSchemaMap['ActivityRecommendationOperation'];

/** An actual submitted Survey ballot value; empty/absent answers retain their own explicit null semantics. */
export type SurveyAnswerValueContract = ApiSchemaMap['SurveyAnswerValue'];

/** Finite saved Finance pool lifecycle from the API definition consumed by ORM metadata. */
export type FinancePoolStatusContract = ApiSchemaMap['FinancePoolStatus'];

/** Admitted uncalculated pool submission state; closed pools retain their separate workflow. */
export type FinanceSubmissionStateContract = ApiSchemaMap['FinanceSubmissionState'];

/** Invoice evidence lifecycle shared by saved rows, organizer review and personal history. */
export type FinanceInvoiceStatusContract = ApiSchemaMap['FinanceInvoiceStatus'];

/** Saved signed share display status shared by API projections and ledger filters. */
export type FinanceShareStatusContract = ApiSchemaMap['FinanceShareStatus'];

/** Supported finance allocation methods from the shared request and persistence vocabulary. */
export type FinancePoolDistributionContract = ApiSchemaMap['FinancePoolDistribution'];

/** Shared AccountDeletionInput wire contract, derived directly from its authored API definition. */
export type AccountDeletionInputContract = ApiSchemaMap['AccountDeletionInput'];

/** Shared ActivityAdminBaseline wire contract, derived directly from its authored API definition. */
export type ActivityAdminBaselineContract = ApiSchemaMap['ActivityAdminBaseline'];

/** Shared ActivityAssignmentInput wire contract, derived directly from its authored API definition. */
export type ActivityAssignmentInputContract = ApiSchemaMap['ActivityAssignmentInput'];

/** Shared ActivityCreateContext wire contract, derived directly from its authored API definition. */
export type ActivityCreateContextContract = ApiSchemaMap['ActivityCreateContext'];

/** Shared ActivityCreateEntry wire contract, derived directly from its authored API definition. */
export type ActivityCreateEntryContract = ApiSchemaMap['ActivityCreateEntry'];

/** Shared ActivityCreateInput wire contract, derived directly from its authored API definition. */
export type ActivityCreateInputContract = ApiSchemaMap['ActivityCreateInput'];

/** Shared ActivityCreated wire contract, derived directly from its authored API definition. */
export type ActivityCreatedContract = ApiSchemaMap['ActivityCreated'];

/** Shared ActivityDefaultsBaseline wire contract, derived directly from its authored API definition. */
export type ActivityDefaultsBaselineContract = ApiSchemaMap['ActivityDefaultsBaseline'];

/** Shared ActivityDuplicate wire contract, derived directly from its authored API definition. */
export type ActivityDuplicateContract = ApiSchemaMap['ActivityDuplicate'];

/** Shared ActivityEventChange wire contract, derived directly from its authored API definition. */
export type ActivityEventChangeContract = ApiSchemaMap['ActivityEventChange'];

/** Shared ActivityEventChanged wire contract, derived directly from its authored API definition. */
export type ActivityEventChangedContract = ApiSchemaMap['ActivityEventChanged'];

/** Shared ActivityEventOptions wire contract, derived directly from its authored API definition. */
export type ActivityEventOptionsContract = ApiSchemaMap['ActivityEventOptions'];

/** Shared ActivityHeaderBaseline wire contract, derived directly from its authored API definition. */
export type ActivityHeaderBaselineContract = ApiSchemaMap['ActivityHeaderBaseline'];

/** Shared ActivityMetadata wire contract, derived directly from its authored API definition. */
export type ActivityMetadataContract = ApiSchemaMap['ActivityMetadata'];

/** Shared ActivityMetadataPatch wire contract, derived directly from its authored API definition. */
export type ActivityMetadataPatchContract = ApiSchemaMap['ActivityMetadataPatch'];

/** Shared ActivityNewSlot wire contract, derived directly from its authored API definition. */
export type ActivityNewSlotContract = ApiSchemaMap['ActivityNewSlot'];

/** Shared ActivityOrderBaseline wire contract, derived directly from its authored API definition. */
export type ActivityOrderBaselineContract = ApiSchemaMap['ActivityOrderBaseline'];

/** Shared ActivityOrderInput wire contract, derived directly from its authored API definition. */
export type ActivityOrderInputContract = ApiSchemaMap['ActivityOrderInput'];

/** Shared ActivityParticipant wire contract, derived directly from its authored API definition. */
export type ActivityParticipantContract = ApiSchemaMap['ActivityParticipant'];

/** Shared ActivityProfileOptions wire contract, derived directly from its authored API definition. */
export type ActivityProfileOptionsContract = ApiSchemaMap['ActivityProfileOptions'];

/** Shared ActivityRecommendationApplication wire contract, derived directly from its authored API definition. */
export type ActivityRecommendationApplicationContract = ApiSchemaMap['ActivityRecommendationApplication'];

/** Shared ActivityRecommendationApplyResult wire contract, derived directly from its authored API definition. */
export type ActivityRecommendationApplyResultContract = ApiSchemaMap['ActivityRecommendationApplyResult'];

/** Shared ActivityRecommendationInput wire contract, derived directly from its authored API definition. */
export type ActivityRecommendationInputContract = ApiSchemaMap['ActivityRecommendationInput'];

/** Shared ActivityRecommendationJob wire contract, derived directly from its authored API definition. */
export type ActivityRecommendationJobContract = ApiSchemaMap['ActivityRecommendationJob'];

/** Shared ActivityRecommendationJobResult wire contract, derived directly from its authored API definition. */
export type ActivityRecommendationJobResultContract = ApiSchemaMap['ActivityRecommendationJobResult'];

/** Shared ActivityRecommendationPreview wire contract, derived directly from its authored API definition. */
export type ActivityRecommendationPreviewContract = ApiSchemaMap['ActivityRecommendationPreview'];

/** Shared ActivityRecommendationProfile wire contract, derived directly from its authored API definition. */
export type ActivityRecommendationProfileContract = ApiSchemaMap['ActivityRecommendationProfile'];

/** Shared ActivityRecommendationQueued wire contract, derived directly from its authored API definition. */
export type ActivityRecommendationQueuedContract = ApiSchemaMap['ActivityRecommendationQueued'];

/** Shared ActivityRecommendationReview wire contract, derived directly from its authored API definition. */
export type ActivityRecommendationReviewContract = ApiSchemaMap['ActivityRecommendationReview'];

/** Shared ActivityRecommendationSlot wire contract, derived directly from its authored API definition. */
export type ActivityRecommendationSlotContract = ApiSchemaMap['ActivityRecommendationSlot'];

/** Shared ActivityRecommendationWarning wire contract, derived directly from its authored API definition. */
export type ActivityRecommendationWarningContract = ApiSchemaMap['ActivityRecommendationWarning'];

/** Shared ActivityRecommendations wire contract, derived directly from its authored API definition. */
export type ActivityRecommendationsContract = ApiSchemaMap['ActivityRecommendations'];
export type NormalizedActivityRecommendationsContract = ApiSchemaMap['NormalizedActivityRecommendations'];
export type NormalizedActivityRecommendationApplyResultContract = ApiSchemaMap['NormalizedActivityRecommendationApplyResult'];
export type ActivityRecommendationGenerationOutcomeContract = ApiSchemaMap['ActivityRecommendationGenerationOutcome'];

/** Shared ActivityRequirementRole wire contract, derived directly from its authored API definition. */
export type ActivityRequirementRoleContract = ApiSchemaMap['ActivityRequirementRole'];

/** Shared ActivityRequirementStay wire contract, derived directly from its authored API definition. */
export type ActivityRequirementStayContract = ApiSchemaMap['ActivityRequirementStay'];

/** Shared ActivityRequirements wire contract, derived directly from its authored API definition. */
export type ActivityRequirementsContract = ApiSchemaMap['ActivityRequirements'];

/** Shared ActivityRequirementsInput wire contract, derived directly from its authored API definition. */
export type ActivityRequirementsInputContract = ApiSchemaMap['ActivityRequirementsInput'];

/** Shared ActivityResourceEntry wire contract, derived directly from its authored API definition. */
export type ActivityResourceEntryContract = ApiSchemaMap['ActivityResourceEntry'];

/** Shared ActivityRole wire contract, derived directly from its authored API definition. */
export type ActivityRoleContract = ApiSchemaMap['ActivityRole'];

/** Shared ActivityRoleAssignmentsInput wire contract, derived directly from its authored API definition. */
export type ActivityRoleAssignmentsInputContract = ApiSchemaMap['ActivityRoleAssignmentsInput'];

/** Shared ActivityRoleInput wire contract, derived directly from its authored API definition. */
export type ActivityRoleInputContract = ApiSchemaMap['ActivityRoleInput'];

/** Shared ActivitySettings wire contract, derived directly from its authored API definition. */
export type ActivitySettingsContract = ApiSchemaMap['ActivitySettings'];

/** Shared ActivitySlotBaseline wire contract, derived directly from its authored API definition. */
export type ActivitySlotBaselineContract = ApiSchemaMap['ActivitySlotBaseline'];

/** Shared ActivitySlotPatch wire contract, derived directly from its authored API definition. */
export type ActivitySlotPatchContract = ApiSchemaMap['ActivitySlotPatch'];

/** Shared ActivitySlotRole wire contract, derived directly from its authored API definition. */
export type ActivitySlotRoleContract = ApiSchemaMap['ActivitySlotRole'];

/** Shared ActivitySlotView wire contract, derived directly from its authored API definition. */
export type ActivitySlotViewContract = ApiSchemaMap['ActivitySlotView'];

/** Shared ActivityTextField wire contract, derived directly from its authored API definition. */
export type ActivityTextFieldContract = ApiSchemaMap['ActivityTextField'];

/** Shared ActivityTextFieldInput wire contract, derived directly from its authored API definition. */
export type ActivityTextFieldInputContract = ApiSchemaMap['ActivityTextFieldInput'];

/** Shared ActivityTextFieldPatch wire contract, derived directly from its authored API definition. */
export type ActivityTextFieldPatchContract = ApiSchemaMap['ActivityTextFieldPatch'];

/** Prepared sparse Activity shared-text input; authored property rules remain shared with the existing full-content patch. */
export type NormalizedActivityTextPatchContract = ApiSchemaMap['NormalizedActivityTextPatch'];

/** Shared ActivityView wire contract, derived directly from its authored API definition. */
export type ActivityViewContract = ApiSchemaMap['ActivityView'];

/** Shared ActivityWarning wire contract, derived directly from its authored API definition. */
export type ActivityWarningContract = ApiSchemaMap['ActivityWarning'];

/** Shared ActivityWarningDetail wire contract, derived directly from its authored API definition. */
export type ActivityWarningDetailContract = ApiSchemaMap['ActivityWarningDetail'];

/** Shared ActivityWarningPreview wire contract, derived directly from its authored API definition. */
export type ActivityWarningPreviewContract = ApiSchemaMap['ActivityWarningPreview'];

/** Shared ActivityWarningTarget wire contract, derived directly from its authored API definition. */
export type ActivityWarningTargetContract = ApiSchemaMap['ActivityWarningTarget'];

/** Shared ActivityWeek wire contract, derived directly from its authored API definition. */
export type ActivityWeekContract = ApiSchemaMap['ActivityWeek'];

/** Shared BasicEntityMetadataPatch wire contract, derived directly from its authored API definition. */
export type BasicEntityMetadataPatchContract = ApiSchemaMap['BasicEntityMetadataPatch'];

/** Shared DeploymentView wire contract, derived directly from its authored API definition. */
export type DeploymentViewContract = ApiSchemaMap['DeploymentView'];

/** Shared DriversAdminBaseline wire contract, derived directly from its authored API definition. */
export type DriversAdminBaselineContract = ApiSchemaMap['DriversAdminBaseline'];

/** Shared DriversAdminInput wire contract, derived directly from its authored API definition. */
export type DriversAdminInputContract = ApiSchemaMap['DriversAdminInput'];

/** Shared DriversAssignmentResult wire contract, derived directly from its authored API definition. */
export type DriversAssignmentResultContract = ApiSchemaMap['DriversAssignmentResult'];

/** Shared DriversCreateContext wire contract, derived directly from its authored API definition. */
export type DriversCreateContextContract = ApiSchemaMap['DriversCreateContext'];

/** Shared DriversCreateEntry wire contract, derived directly from its authored API definition. */
export type DriversCreateEntryContract = ApiSchemaMap['DriversCreateEntry'];

/** Shared DriversCreateInput wire contract, derived directly from its authored API definition. */
export type DriversCreateInputContract = ApiSchemaMap['DriversCreateInput'];

/** Shared DriversCreated wire contract, derived directly from its authored API definition. */
export type DriversCreatedContract = ApiSchemaMap['DriversCreated'];

/** Shared DriversDefaultsBaseline wire contract, derived directly from its authored API definition. */
export type DriversDefaultsBaselineContract = ApiSchemaMap['DriversDefaultsBaseline'];

/** Shared DriversDescriptionBaseline wire contract, derived directly from its authored API definition. */
export type DriversDescriptionBaselineContract = ApiSchemaMap['DriversDescriptionBaseline'];

/** Shared DriversDescriptionPatch wire contract, derived directly from its authored API definition. */
export type DriversDescriptionPatchContract = ApiSchemaMap['DriversDescriptionPatch'];

/** Shared DriversDuplicate wire contract, derived directly from its authored API definition. */
export type DriversDuplicateContract = ApiSchemaMap['DriversDuplicate'];

/** Shared DriversEventChange wire contract, derived directly from its authored API definition. */
export type DriversEventChangeContract = ApiSchemaMap['DriversEventChange'];

/** Shared DriversEventChanged wire contract, derived directly from its authored API definition. */
export type DriversEventChangedContract = ApiSchemaMap['DriversEventChanged'];

/** Shared DriversHeaderBaseline wire contract, derived directly from its authored API definition. */
export type DriversHeaderBaselineContract = ApiSchemaMap['DriversHeaderBaseline'];

/** Shared DriversItemEditBaseline wire contract, derived directly from its authored API definition. */
export type DriversItemEditBaselineContract = ApiSchemaMap['DriversItemEditBaseline'];

/** Shared DriversItemOrder wire contract, derived directly from its authored API definition. */
export type DriversItemOrderContract = ApiSchemaMap['DriversItemOrder'];

/** Shared DriversItemPatch wire contract, derived directly from its authored API definition. */
export type DriversItemPatchContract = ApiSchemaMap['DriversItemPatch'];

/** Shared DriversItemView wire contract, derived directly from its authored API definition. */
export type DriversItemViewContract = ApiSchemaMap['DriversItemView'];

/** Shared DriversListView wire contract, derived directly from its authored API definition. */
export type DriversListViewContract = ApiSchemaMap['DriversListView'];

/** Shared DriversMetadata wire contract, derived directly from its authored API definition. */
export type DriversMetadataContract = ApiSchemaMap['DriversMetadata'];

/** Shared DriversMetadataPatch wire contract, derived directly from its authored API definition. */
export type DriversMetadataPatchContract = ApiSchemaMap['DriversMetadataPatch'];

/** Shared DriversNewItem wire contract, derived directly from its authored API definition. */
export type DriversNewItemContract = ApiSchemaMap['DriversNewItem'];

/** Shared DriversOrderEditBaseline wire contract, derived directly from its authored API definition. */
export type DriversOrderEditBaselineContract = ApiSchemaMap['DriversOrderEditBaseline'];

/** Shared DriversProfileOptions wire contract, derived directly from its authored API definition. */
export type DriversProfileOptionsContract = ApiSchemaMap['DriversProfileOptions'];

/** Shared DriversResourceEntry wire contract, derived directly from its authored API definition. */
export type DriversResourceEntryContract = ApiSchemaMap['DriversResourceEntry'];

/** Shared DriversSettings wire contract, derived directly from its authored API definition. */
export type DriversSettingsContract = ApiSchemaMap['DriversSettings'];

/** Shared EmailDelivery wire contract, derived directly from its authored API definition. */
export type EmailDeliveryContract = ApiSchemaMap['EmailDelivery'];

/** Shared EmailInput wire contract, derived directly from its authored API definition. */
export type EmailInputContract = ApiSchemaMap['EmailInput'];

/** Shared EntityAccess wire contract, derived directly from its authored API definition. */
export type EntityAccessContract = ApiSchemaMap['EntityAccess'];

/** Shared EntityAdministratorBaseline wire contract, derived directly from its authored API definition. */
export type EntityAdministratorBaselineContract = ApiSchemaMap['EntityAdministratorBaseline'];

/** Shared EntityAdministratorInput wire contract, derived directly from its authored API definition. */
export type EntityAdministratorInputContract = ApiSchemaMap['EntityAdministratorInput'];

/** Shared EntityAdministratorProfileOption wire contract, derived directly from its authored API definition. */
export type EntityAdministratorProfileOptionContract = ApiSchemaMap['EntityAdministratorProfileOption'];

/** Shared EntityAdministratorProfileOptions wire contract, derived directly from its authored API definition. */
export type EntityAdministratorProfileOptionsContract = ApiSchemaMap['EntityAdministratorProfileOptions'];

/** Shared EntityArchive wire contract, derived directly from its authored API definition. */
export type EntityArchiveContract = ApiSchemaMap['EntityArchive'];

/** Shared EntityCard wire contract, derived directly from its authored API definition. */
export type EntityCardContract = ApiSchemaMap['EntityCard'];

/** Shared EntityCreationContext wire contract, derived directly from its authored API definition. */
export type EntityCreationContextContract = ApiSchemaMap['EntityCreationContext'];

/** Shared EntityCreationEntry wire contract, derived directly from its authored API definition. */
export type EntityCreationEntryContract = ApiSchemaMap['EntityCreationEntry'];

/** Shared EntityCreationResult wire contract, derived directly from its authored API definition. */
export type EntityCreationResultContract = ApiSchemaMap['EntityCreationResult'];

/** Shared EntityDescriptionBaseline wire contract, derived directly from its authored API definition. */
export type EntityDescriptionBaselineContract = ApiSchemaMap['EntityDescriptionBaseline'];

/** Shared EntityDescriptionPatch wire contract, derived directly from its authored API definition. */
export type EntityDescriptionPatchContract = ApiSchemaMap['EntityDescriptionPatch'];

/** Shared EntityEventChangeInput wire contract, derived directly from its authored API definition. */
export type EntityEventChangeInputContract = ApiSchemaMap['EntityEventChangeInput'];

/** Shared EntityEventChangeResult wire contract, derived directly from its authored API definition. */
export type EntityEventChangeResultContract = ApiSchemaMap['EntityEventChangeResult'];

/** Shared EntityHeaderBaseline wire contract, derived directly from its authored API definition. */
export type EntityHeaderBaselineContract = ApiSchemaMap['EntityHeaderBaseline'];

/** Shared EntityPermissionDefaultsBaseline wire contract, derived directly from its authored API definition. */
export type EntityPermissionDefaultsBaselineContract = ApiSchemaMap['EntityPermissionDefaultsBaseline'];

/** Shared EntityResourceEntry wire contract, derived directly from its authored API definition. */
export type EntityResourceEntryContract = ApiSchemaMap['EntityResourceEntry'];

/** Shared EntryNotice wire contract, derived directly from its authored API definition. */
export type EntryNoticeContract = ApiSchemaMap['EntryNotice'];

/** Shared EventAutomaticArchivalInput wire contract, derived directly from its authored API definition. */
export type EventAutomaticArchivalInputContract = ApiSchemaMap['EventAutomaticArchivalInput'];

/** Shared EventCreateContext wire contract, derived directly from its authored API definition. */
export type EventCreateContextContract = ApiSchemaMap['EventCreateContext'];

/** Shared EventCreateEntry wire contract, derived directly from its authored API definition. */
export type EventCreateEntryContract = ApiSchemaMap['EventCreateEntry'];

/** Shared EventCreateInput wire contract, derived directly from its authored API definition. */
export type EventCreateInputContract = ApiSchemaMap['EventCreateInput'];

/** Shared EventCreated wire contract, derived directly from its authored API definition. */
export type EventCreatedContract = ApiSchemaMap['EventCreated'];

/** Shared EventCreatedRegistrationLink wire contract, derived directly from its authored API definition. */
export type EventCreatedRegistrationLinkContract = ApiSchemaMap['EventCreatedRegistrationLink'];

/** Shared EventDietaryChoice wire contract, derived directly from its authored API definition. */
export type EventDietaryChoiceContract = ApiSchemaMap['EventDietaryChoice'];

/** Shared EventDuplicate wire contract, derived directly from its authored API definition. */
export type EventDuplicateContract = ApiSchemaMap['EventDuplicate'];

/** Shared EventMetadata wire contract, derived directly from its authored API definition. */
export type EventMetadataContract = ApiSchemaMap['EventMetadata'];

/** Shared EventMetadataPatch wire contract, derived directly from its authored API definition. */
export type EventMetadataPatchContract = ApiSchemaMap['EventMetadataPatch'];

/** Shared EventMetadataValues wire contract, derived directly from its authored API definition. */
export type EventMetadataValuesContract = ApiSchemaMap['EventMetadataValues'];

/** Shared EventParticipant wire contract, derived directly from its authored API definition. */
export type EventParticipantContract = ApiSchemaMap['EventParticipant'];

/** Shared EventParticipants wire contract, derived directly from its authored API definition. */
export type EventParticipantsContract = ApiSchemaMap['EventParticipants'];

/** Shared EventPickerOption wire contract, derived directly from its authored API definition. */
export type EventPickerOptionContract = ApiSchemaMap['EventPickerOption'];

/** Shared EventPickerOptions wire contract, derived directly from its authored API definition. */
export type EventPickerOptionsContract = ApiSchemaMap['EventPickerOptions'];

/** Shared EventPickerQuery wire contract, derived directly from its authored API definition. */
export type EventPickerQueryContract = ApiSchemaMap['EventPickerQuery'];

/** Shared EventRegistration wire contract, derived directly from its authored API definition. */
export type EventRegistrationContract = ApiSchemaMap['EventRegistration'];

/** Shared EventRegistrationDates wire contract, derived directly from its authored API definition. */
export type EventRegistrationDatesContract = ApiSchemaMap['EventRegistrationDates'];
export type EventRegistrationDateBaselineContract = ApiSchemaMap['EventRegistrationDateBaseline'];
export type EventRegistrationReviewCommandContract = ApiSchemaMap['EventRegistrationReviewCommand'];
export type EventRegistrationReviewedInputContract = ApiSchemaMap['EventRegistrationReviewedInput'];

/** Shared EventRegistrationInput wire contract, derived directly from its authored API definition. */
export type EventRegistrationInputContract = ApiSchemaMap['EventRegistrationInput'];

/** Shared EventRegistrationLink wire contract, derived directly from its authored API definition. */
export type EventRegistrationLinkContract = ApiSchemaMap['EventRegistrationLink'];
export type PreparedEventRegistrationLinksContract = ApiSchemaMap['PreparedEventRegistrationLinks'];

/** Shared EventRegistrationLinkInput wire contract, derived directly from its authored API definition. */
export type EventRegistrationLinkInputContract = ApiSchemaMap['EventRegistrationLinkInput'];

/** Shared EventRegistrationLinks wire contract, derived directly from its authored API definition. */
export type EventRegistrationLinksContract = ApiSchemaMap['EventRegistrationLinks'];

/** Shared EventResourceEntry wire contract, derived directly from its authored API definition. */
export type EventResourceEntryContract = ApiSchemaMap['EventResourceEntry'];

/** Shared EventSettings wire contract, derived directly from its authored API definition. */
export type EventSettingsContract = ApiSchemaMap['EventSettings'];

/** Shared EventThingsToDo wire contract, derived directly from its authored API definition. */
export type EventThingsToDoContract = ApiSchemaMap['EventThingsToDo'];

/** Shared EventView wire contract, derived directly from its authored API definition. */
export type EventViewContract = ApiSchemaMap['EventView'];
export type PermissionOperationBlockedReasonContract = ApiSchemaMap['PermissionOperationBlockedReason'];

/** Shared FieldDiagnostic wire contract, derived directly from its authored API definition. */
export type FieldDiagnosticContract = ApiSchemaMap['FieldDiagnostic'];

/** Shared FieldError wire contract, derived directly from its authored API definition. */
export type FieldErrorContract = ApiSchemaMap['FieldError'];

/** Shared FinanceAcceptanceInput wire contract, derived directly from its authored API definition. */
export type FinanceAcceptanceInputContract = ApiSchemaMap['FinanceAcceptanceInput'];

/** Shared FinanceAcceptedRejectionInput wire contract, derived directly from its authored API definition. */
export type FinanceAcceptedRejectionInputContract = ApiSchemaMap['FinanceAcceptedRejectionInput'];

/** Shared FinanceAdjustmentInput wire contract, derived directly from its authored API definition. */
export type FinanceAdjustmentInputContract = ApiSchemaMap['FinanceAdjustmentInput'];

/** Shared FinanceAssignmentsInput wire contract, derived directly from its authored API definition. */
export type FinanceAssignmentsInputContract = ApiSchemaMap['FinanceAssignmentsInput'];

/** Shared FinanceBreakdown wire contract, derived directly from its authored API definition. */
export type FinanceBreakdownContract = ApiSchemaMap['FinanceBreakdown'];

/** Shared FinanceCalculation wire contract, derived directly from its authored API definition. */
export type FinanceCalculationContract = ApiSchemaMap['FinanceCalculation'];

/** Shared FinanceCalculationInput wire contract, derived directly from its authored API definition. */
export type FinanceCalculationInputContract = ApiSchemaMap['FinanceCalculationInput'];

/** Shared FinanceCoverageGroup wire contract, derived directly from its authored API definition. */
export type FinanceCoverageGroupContract = ApiSchemaMap['FinanceCoverageGroup'];

/** Shared FinanceDeclineInput wire contract, derived directly from its authored API definition. */
export type FinanceDeclineInputContract = ApiSchemaMap['FinanceDeclineInput'];

/** Shared FinanceInvoice wire contract, derived directly from its authored API definition. */
export type FinanceInvoiceContract = ApiSchemaMap['FinanceInvoice'];

/** Shared FinanceInvoiceInput wire contract, derived directly from its authored API definition. */
export type FinanceInvoiceInputContract = ApiSchemaMap['FinanceInvoiceInput'];

/** Shared FinanceMetric wire contract, derived directly from its authored API definition. */
export type FinanceMetricContract = ApiSchemaMap['FinanceMetric'];

/** Shared FinanceNotificationResult wire contract, derived directly from its authored API definition. */
export type FinanceNotificationResultContract = ApiSchemaMap['FinanceNotificationResult'];

/** Shared FinanceOrganizerInvoiceInput wire contract, derived directly from its authored API definition. */
export type FinanceOrganizerInvoiceInputContract = ApiSchemaMap['FinanceOrganizerInvoiceInput'];

/** Shared FinanceParticipant wire contract, derived directly from its authored API definition. */
export type FinanceParticipantContract = ApiSchemaMap['FinanceParticipant'];

/** Shared FinancePool wire contract, derived directly from its authored API definition. */
export type FinancePoolContract = ApiSchemaMap['FinancePool'];

/** Shared FinancePoolCreateInput wire contract, derived directly from its authored API definition. */
export type FinancePoolCreateInputContract = ApiSchemaMap['FinancePoolCreateInput'];

/** Shared FinancePoolSettings wire contract, derived directly from its authored API definition. */
export type FinancePoolSettingsContract = ApiSchemaMap['FinancePoolSettings'];

/** Shared FinancePoolSettingsInput wire contract, derived directly from its authored API definition. */
export type FinancePoolSettingsInputContract = ApiSchemaMap['FinancePoolSettingsInput'];

/** Shared FinancePreview wire contract, derived directly from its authored API definition. */
export type FinancePreviewContract = ApiSchemaMap['FinancePreview'];

/** Shared FinancePreviewTotals wire contract, derived directly from its authored API definition. */
export type FinancePreviewTotalsContract = ApiSchemaMap['FinancePreviewTotals'];

/** Shared FinanceRevisionInput wire contract, derived directly from its authored API definition. */
export type FinanceRevisionInputContract = ApiSchemaMap['FinanceRevisionInput'];

/** Shared FinanceRollbackResult wire contract, derived directly from its authored API definition. */
export type FinanceRollbackResultContract = ApiSchemaMap['FinanceRollbackResult'];

/** Shared FinanceSettlementInput wire contract, derived directly from its authored API definition. */
export type FinanceSettlementInputContract = ApiSchemaMap['FinanceSettlementInput'];

/** Shared FinanceShare wire contract, derived directly from its authored API definition. */
export type FinanceShareContract = ApiSchemaMap['FinanceShare'];

/** Shared FinanceSubmissionStateInput wire contract, derived directly from its authored API definition. */
export type FinanceSubmissionStateInputContract = ApiSchemaMap['FinanceSubmissionStateInput'];

/** Shared FinanceSummary wire contract, derived directly from its authored API definition. */
export type FinanceSummaryContract = ApiSchemaMap['FinanceSummary'];

/** Shared FinanceTakeoverInput wire contract, derived directly from its authored API definition. */
export type FinanceTakeoverInputContract = ApiSchemaMap['FinanceTakeoverInput'];

/** Shared FinanceView wire contract, derived directly from its authored API definition. */
export type FinanceViewContract = ApiSchemaMap['FinanceView'];

/** Shared GuestEntry wire contract, derived directly from its authored API definition. */
export type GuestEntryContract = ApiSchemaMap['GuestEntry'];

/** Shared GuestLoginInput wire contract, derived directly from its authored API definition. */
export type GuestLoginInputContract = ApiSchemaMap['GuestLoginInput'];

/** Shared GuestRegistrationInput wire contract, derived directly from its authored API definition. */
export type GuestRegistrationInputContract = ApiSchemaMap['GuestRegistrationInput'];

/** Shared HelpDocumentSummary wire contract, derived directly from its authored API definition. */
export type HelpDocumentSummaryContract = ApiSchemaMap['HelpDocumentSummary'];

/** Shared HelpNavigationGroup wire contract, derived directly from its authored API definition. */
export type HelpNavigationGroupContract = ApiSchemaMap['HelpNavigationGroup'];

/** Shared HelpPageData wire contract, derived directly from its authored API definition. */
export type HelpPageDataContract = ApiSchemaMap['HelpPageData'];

/** Shared HelpSearchResult wire contract, derived directly from its authored API definition. */
export type HelpSearchResultContract = ApiSchemaMap['HelpSearchResult'];

/** Shared HelpTocEntry wire contract, derived directly from its authored API definition. */
export type HelpTocEntryContract = ApiSchemaMap['HelpTocEntry'];

/** Shared IdentityResult wire contract, derived directly from its authored API definition. */
export type IdentityResultContract = ApiSchemaMap['IdentityResult'];

/** Shared ListAssignee wire contract, derived directly from its authored API definition. */
export type ListAssigneeContract = ApiSchemaMap['ListAssignee'];

/** Shared ListAssignmentResult wire contract, derived directly from its authored API definition. */
export type ListAssignmentResultContract = ApiSchemaMap['ListAssignmentResult'];

/** Shared ListItemOrderInput wire contract, derived directly from its authored API definition. */
export type ListItemOrderInputContract = ApiSchemaMap['ListItemOrderInput'];

/** Shared ListOrderBaseline wire contract, derived directly from its authored API definition. */
export type ListOrderBaselineContract = ApiSchemaMap['ListOrderBaseline'];

/** Shared ListSettings wire contract, derived directly from its authored API definition. */
export type ListSettingsContract = ApiSchemaMap['ListSettings'];

/** Shared LocaleUpdate wire contract, derived directly from its authored API definition. */
export type LocaleUpdateContract = ApiSchemaMap['LocaleUpdate'];

/** Shared LoginInput wire contract, derived directly from its authored API definition. */
export type LoginInputContract = ApiSchemaMap['LoginInput'];

/** Shared MutationResult wire contract, derived directly from its authored API definition. */
export type MutationResultContract = ApiSchemaMap['MutationResult'];

/** Shared OverviewCard wire contract, derived directly from its authored API definition. */
export type OverviewCardContract = ApiSchemaMap['OverviewCard'];

/** Shared OverviewRegion wire contract, derived directly from its authored API definition. */
export type OverviewRegionContract = ApiSchemaMap['OverviewRegion'];

/** Shared OverviewVisibilityInput wire contract, derived directly from its authored API definition. */
export type OverviewVisibilityInputContract = ApiSchemaMap['OverviewVisibilityInput'];

/** Shared OverviewVisibilityResult wire contract, derived directly from its authored API definition. */
export type OverviewVisibilityResultContract = ApiSchemaMap['OverviewVisibilityResult'];

/** Shared PackingCreateInput wire contract, derived directly from its authored API definition. */
export type PackingCreateInputContract = ApiSchemaMap['PackingCreateInput'];

/** Shared PackingDuplicate wire contract, derived directly from its authored API definition. */
export type PackingDuplicateContract = ApiSchemaMap['PackingDuplicate'];

/** Shared PackingDuplicateItem wire contract, derived directly from its authored API definition. */
export type PackingDuplicateItemContract = ApiSchemaMap['PackingDuplicateItem'];

/** Shared PackingItemEditBaseline wire contract, derived directly from its authored API definition. */
export type PackingItemEditBaselineContract = ApiSchemaMap['PackingItemEditBaseline'];

/** Shared PackingItemPatch wire contract, derived directly from its authored API definition. */
export type PackingItemPatchContract = ApiSchemaMap['PackingItemPatch'];

/** Shared PackingItemView wire contract, derived directly from its authored API definition. */
export type PackingItemViewContract = ApiSchemaMap['PackingItemView'];

/** Shared PackingListView wire contract, derived directly from its authored API definition. */
export type PackingListViewContract = ApiSchemaMap['PackingListView'];

/** Shared PackingMetadata wire contract, derived directly from its authored API definition. */
export type PackingMetadataContract = ApiSchemaMap['PackingMetadata'];

/** Shared PackingNewItem wire contract, derived directly from its authored API definition. */
export type PackingNewItemContract = ApiSchemaMap['PackingNewItem'];

/** Shared PageEntryOutcome wire contract, derived directly from its authored API definition. */
export type PageEntryOutcomeContract = ApiSchemaMap['PageEntryOutcome'];

/** Shared PasswordResetCheck wire contract, derived directly from its authored API definition. */
export type PasswordResetCheckContract = ApiSchemaMap['PasswordResetCheck'];

/** Shared PermissionDefaults wire contract, derived directly from its authored API definition. */
export type PermissionDefaultsContract = ApiSchemaMap['PermissionDefaults'];

/** Prepared normalized Access wire vocabulary, authored once and shared with the runtime choices generator. */
export type NormalizedPermissionResponsibilityContract = ApiSchemaMap['NormalizedPermissionResponsibility'];
export type NormalizedPermissionLocalValueContract = ApiSchemaMap['NormalizedPermissionLocalValue'];
export type NormalizedPermissionAudienceContract = ApiSchemaMap['NormalizedPermissionAudience'];

/** Shared symbolic identities and trinary cells; effective grants still require current server evaluation. */
export type NormalizedPermissionPairContract = ApiSchemaMap['NormalizedPermissionPair'];
export type NormalizedPermissionCellContract = ApiSchemaMap['NormalizedPermissionCell'];
export type NormalizedPermissionPolicyTargetContract = ApiSchemaMap['NormalizedPermissionPolicyTarget'];
export type NormalizedPermissionResourceContract = ApiSchemaMap['NormalizedPermissionResource'];

/** Separate closed connection and optional inheritance presentations with shared comparison evidence. */
export type NormalizedPermissionAssociationBaselineContract = ApiSchemaMap['NormalizedPermissionAssociationBaseline'];
export type NormalizedPermissionEventConnectionInventoryQueryContract = ApiSchemaMap['NormalizedPermissionEventConnectionInventoryQuery'];
export type NormalizedPermissionEventConnectionInventoryContract = ApiSchemaMap['NormalizedPermissionEventConnectionInventory'];
export type NormalizedPermissionAssociationChangeContract = ApiSchemaMap['NormalizedPermissionAssociationChange'];
export type NormalizedPermissionAssociationResultContract = ApiSchemaMap['NormalizedPermissionAssociationResult'];
export type NormalizedPermissionInheritanceBaselineContract = ApiSchemaMap['NormalizedPermissionInheritanceBaseline'];
export type NormalizedPermissionInheritanceChangeContract = ApiSchemaMap['NormalizedPermissionInheritanceChange'];

/** Current local comparison baselines and broad AD-qualified presentation, without roster or upstream evidence. */
export type NormalizedPermissionPolicyBaselineContract = ApiSchemaMap['NormalizedPermissionPolicyBaseline'];
export type NormalizedPermissionPolicyEntryContract = ApiSchemaMap['NormalizedPermissionPolicyEntry'];
export type NormalizedPermissionEditorPairContract = ApiSchemaMap['NormalizedPermissionEditorPair'];
export type NormalizedPermissionEffectivePairContract = ApiSchemaMap['NormalizedPermissionEffectivePair'];
export type NormalizedPermissionAccessEditorContract = ApiSchemaMap['NormalizedPermissionAccessEditor'];
export type NormalizedPermissionAccessSelectionContract = ApiSchemaMap['NormalizedPermissionAccessSelection'];
export type NormalizedPermissionAccessReadContract = ApiSchemaMap['NormalizedPermissionAccessRead'];
export type NormalizedPermissionAccessReviewInputContract = ApiSchemaMap['NormalizedPermissionAccessReviewInput'];
export type NormalizedPermissionAccessConfirmationContract = ApiSchemaMap['NormalizedPermissionAccessConfirmation'];

/** Sparse cell edits consumed by the existing atomic server administration owner. */
export type NormalizedPermissionPolicyMutationContract = ApiSchemaMap['NormalizedPermissionPolicyMutation'];
export type NormalizedPermissionCellSaveContract = ApiSchemaMap['NormalizedPermissionCellSave'];
export type NormalizedPermissionInitialPolicyContract = ApiSchemaMap['NormalizedPermissionInitialPolicy'];
export type NormalizedPermissionInitialGroupContract = ApiSchemaMap['NormalizedPermissionInitialGroup'];
export type NormalizedPermissionCreationSettingsContract = ApiSchemaMap['NormalizedPermissionCreationSettings'];
export type NormalizedPermissionCreationContextContract = ApiSchemaMap['NormalizedPermissionCreationContext'];
export type NormalizedPackingCreateInputContract = ApiSchemaMap['NormalizedPackingCreateInput'];
export type NormalizedDriversCreateInputContract = ApiSchemaMap['NormalizedDriversCreateInput'];
export type NormalizedActivityCreateInputContract = ApiSchemaMap['NormalizedActivityCreateInput'];
export type NormalizedEventCreateInputContract = ApiSchemaMap['NormalizedEventCreateInput'];
export type NormalizedPackingDuplicateContract = ApiSchemaMap['NormalizedPackingDuplicate'];
export type NormalizedDriversDuplicateContract = ApiSchemaMap['NormalizedDriversDuplicate'];
export type NormalizedActivityDuplicateContract = ApiSchemaMap['NormalizedActivityDuplicate'];
export type NormalizedEventDuplicateContract = ApiSchemaMap['NormalizedEventDuplicate'];

/** Shared PermissionDefaultsPatch wire contract, derived directly from its authored API definition. */
export type PermissionDefaultsPatchContract = ApiSchemaMap['PermissionDefaultsPatch'];

/** Shared PermissionDefinition wire contract, derived directly from its authored API definition. */
export type PermissionDefinitionContract = ApiSchemaMap['PermissionDefinition'];

/** Shared PermissionPreset wire contract, derived directly from its authored API definition. */
export type PermissionPresetContract = ApiSchemaMap['PermissionPreset'];

/** Shared Problem wire contract, derived directly from its authored API definition. */
export type ProblemContract = ApiSchemaMap['Problem'];

/** Shared ProfileDeactivationInput wire contract, derived directly from its authored API definition. */
export type ProfileDeactivationInputContract = ApiSchemaMap['ProfileDeactivationInput'];

/** Shared ProfileManagement wire contract, derived directly from its authored API definition. */
export type ProfileManagementContract = ApiSchemaMap['ProfileManagement'];

/** Shared ProfileMigrationPreview wire contract, derived directly from its authored API definition. */
export type ProfileMigrationPreviewContract = ApiSchemaMap['ProfileMigrationPreview'];

/** Shared ProfileMigrationPreviewOutcome wire contract, derived directly from its authored API definition. */
export type ProfileMigrationPreviewOutcomeContract = ApiSchemaMap['ProfileMigrationPreviewOutcome'];

/** Shared ProfileMigrationToken wire contract, derived directly from its authored API definition. */
export type ProfileMigrationTokenContract = ApiSchemaMap['ProfileMigrationToken'];

/** Shared ProfileSettings wire contract, derived directly from its authored API definition. */
export type ProfileSettingsContract = ApiSchemaMap['ProfileSettings'];

/** Shared ProfileUpdateInput wire contract, derived directly from its authored API definition. */
export type ProfileUpdateInputContract = ApiSchemaMap['ProfileUpdateInput'];

/** Shared ProfileWorkflowCompletion wire contract, derived directly from its authored API definition. */
export type ProfileWorkflowCompletionContract = ApiSchemaMap['ProfileWorkflowCompletion'];

/** Shared ProfileWorkflowEntry wire contract, derived directly from its authored API definition. */
export type ProfileWorkflowEntryContract = ApiSchemaMap['ProfileWorkflowEntry'];

/** Shared RegistrationInput wire contract, derived directly from its authored API definition. */
export type RegistrationInputContract = ApiSchemaMap['RegistrationInput'];

/** Shared RegistrationResult wire contract, derived directly from its authored API definition. */
export type RegistrationResultContract = ApiSchemaMap['RegistrationResult'];

/** Shared ResetInput wire contract, derived directly from its authored API definition. */
export type ResetInputContract = ApiSchemaMap['ResetInput'];

/** Shared SafeProblemDetails wire contract, derived directly from its authored API definition. */
export type SafeProblemDetailsContract = ApiSchemaMap['SafeProblemDetails'];

/** Shared SessionView wire contract, derived directly from its authored API definition. */
export type SessionViewContract = ApiSchemaMap['SessionView'];

/** Shared SurveyBallotInput wire contract, derived directly from its authored API definition. */
export type SurveyBallotInputContract = ApiSchemaMap['SurveyBallotInput'];

/** Shared SurveyCombination wire contract, derived directly from its authored API definition. */
export type SurveyCombinationContract = ApiSchemaMap['SurveyCombination'];

/** Shared SurveyCombinationInput wire contract, derived directly from its authored API definition. */
export type SurveyCombinationInputContract = ApiSchemaMap['SurveyCombinationInput'];

/** Shared SurveyCreateContext wire contract, derived directly from its authored API definition. */
export type SurveyCreateContextContract = ApiSchemaMap['SurveyCreateContext'];

/** Shared SurveyCreateEntry wire contract, derived directly from its authored API definition. */
export type SurveyCreateEntryContract = ApiSchemaMap['SurveyCreateEntry'];

/** Shared SurveyCreateInput wire contract, derived directly from its authored API definition. */
export type SurveyCreateInputContract = ApiSchemaMap['SurveyCreateInput'];

/** Shared SurveyCreated wire contract, derived directly from its authored API definition. */
export type SurveyCreatedContract = ApiSchemaMap['SurveyCreated'];

/** Shared SurveyDuplicate wire contract, derived directly from its authored API definition. */
export type SurveyDuplicateContract = ApiSchemaMap['SurveyDuplicate'];

/** Shared SurveyMetadata wire contract, derived directly from its authored API definition. */
export type SurveyMetadataContract = ApiSchemaMap['SurveyMetadata'];

/** Shared SurveyMetadataPatch wire contract, derived directly from its authored API definition. */
export type SurveyMetadataPatchContract = ApiSchemaMap['SurveyMetadataPatch'];

/** Shared SurveyResourceEntry wire contract, derived directly from its authored API definition. */
export type SurveyResourceEntryContract = ApiSchemaMap['SurveyResourceEntry'];

/** Shared SurveyResponseView wire contract, derived directly from its authored API definition. */
export type SurveyResponseViewContract = ApiSchemaMap['SurveyResponseView'];

/** Shared SurveySettings wire contract, derived directly from its authored API definition. */
export type SurveySettingsContract = ApiSchemaMap['SurveySettings'];

/** Shared SurveyView wire contract, derived directly from its authored API definition. */
export type SurveyViewContract = ApiSchemaMap['SurveyView'];

/** Shared TokenInput wire contract, derived directly from its authored API definition. */
export type TokenInputContract = ApiSchemaMap['TokenInput'];

/** Shared UsernameInput wire contract, derived directly from its authored API definition. */
export type UsernameInputContract = ApiSchemaMap['UsernameInput'];

/** Prepared Access maintenance and link management contracts from the authored schema owners. */
export type NormalizedPermissionRecipientEditorContract = ApiSchemaMap['NormalizedPermissionRecipientEditor'];
export type NormalizedPermissionPersonalEntryChangeContract = ApiSchemaMap['NormalizedPermissionPersonalEntryChange'];
export type NormalizedPermissionGroupCreateContract = ApiSchemaMap['NormalizedPermissionGroupCreate'];
export type NormalizedPermissionGroupUpdateContract = ApiSchemaMap['NormalizedPermissionGroupUpdate'];
export type NormalizedPermissionGroupDeleteContract = ApiSchemaMap['NormalizedPermissionGroupDelete'];
export type NormalizedPermissionGroupMutationContract = ApiSchemaMap['NormalizedPermissionGroupMutation'];
export type NormalizedPermissionAccessSaveContract = ApiSchemaMap['NormalizedPermissionAccessSave'];
export type NormalizedPermissionAccessSaveResultContract = ApiSchemaMap['NormalizedPermissionAccessSaveResult'];
export type NormalizedPermissionGroupEditorContract = ApiSchemaMap['NormalizedPermissionGroupEditor'];
export type NormalizedPermissionCandidatePurposeContract = ApiSchemaMap['NormalizedPermissionCandidatePurpose'];
export type NormalizedPermissionLinkStoredPairContract = ApiSchemaMap['NormalizedPermissionLinkStoredPair'];
export type NormalizedPermissionLinkBudgetContract = ApiSchemaMap['NormalizedPermissionLinkBudget'];
export type NormalizedPermissionLinkExpiryContract = ApiSchemaMap['NormalizedPermissionLinkExpiry'];
export type NormalizedPermissionLinkViewContract = ApiSchemaMap['NormalizedPermissionLinkView'];
export type NormalizedPermissionLinkPageContract = ApiSchemaMap['NormalizedPermissionLinkPage'];
export type NormalizedPermissionLinkCreateContract = ApiSchemaMap['NormalizedPermissionLinkCreate'];
export type NormalizedPermissionLinkPatchContract = ApiSchemaMap['NormalizedPermissionLinkPatch'];
export type NormalizedPermissionLinkDiscontinueContract = ApiSchemaMap['NormalizedPermissionLinkDiscontinue'];
export type NormalizedPermissionLinkClaimPreviewContract = ApiSchemaMap['NormalizedPermissionLinkClaimPreview'];
export type NormalizedPermissionLinkClaimConfirmationContract = ApiSchemaMap['NormalizedPermissionLinkClaimConfirmation'];
export type NormalizedPermissionLinkClaimResultContract = ApiSchemaMap['NormalizedPermissionLinkClaimResult'];

/** Human consequence review projections; private subject/source facts remain server-owned. */
export type NormalizedPermissionReviewAcknowledgementContract = ApiSchemaMap['NormalizedPermissionReviewAcknowledgement'];
export type NormalizedPermissionReviewValueContract = ApiSchemaMap['NormalizedPermissionReviewValue'];
export type NormalizedPermissionReviewPairContract = ApiSchemaMap['NormalizedPermissionReviewPair'];
export type NormalizedPermissionReviewContextContract = ApiSchemaMap['NormalizedPermissionReviewContext'];
export type NormalizedPermissionReviewAccessChangeContract = ApiSchemaMap['NormalizedPermissionReviewAccessChange'];
export type NormalizedPermissionReviewItemContract = ApiSchemaMap['NormalizedPermissionReviewItem'];
export type NormalizedPermissionReviewPackingContract = ApiSchemaMap['NormalizedPermissionReviewPacking'];
export type NormalizedPermissionReviewDriversOfferContract = ApiSchemaMap['NormalizedPermissionReviewDriversOffer'];
export type NormalizedPermissionReviewDriversPassengerContract = ApiSchemaMap['NormalizedPermissionReviewDriversPassenger'];
export type NormalizedPermissionReviewRoleContract = ApiSchemaMap['NormalizedPermissionReviewRole'];
export type NormalizedPermissionReviewTextContract = ApiSchemaMap['NormalizedPermissionReviewText'];
export type NormalizedPermissionReviewActivityContract = ApiSchemaMap['NormalizedPermissionReviewActivity'];
export type NormalizedPermissionReviewRegistrationContract = ApiSchemaMap['NormalizedPermissionReviewRegistration'];
export type NormalizedPermissionReviewDietaryContract = ApiSchemaMap['NormalizedPermissionReviewDietary'];
export type NormalizedPermissionReviewPoolContract = ApiSchemaMap['NormalizedPermissionReviewPool'];
export type NormalizedPermissionReviewInvoiceContentContract = ApiSchemaMap['NormalizedPermissionReviewInvoiceContent'];
export type NormalizedPermissionReviewInvoiceContract = ApiSchemaMap['NormalizedPermissionReviewInvoice'];
export type NormalizedPermissionReviewMembershipContract = ApiSchemaMap['NormalizedPermissionReviewMembership'];
export type NormalizedPermissionReviewAllocationContract = ApiSchemaMap['NormalizedPermissionReviewAllocation'];
export type NormalizedPermissionReviewAdjustmentContract = ApiSchemaMap['NormalizedPermissionReviewAdjustment'];
export type NormalizedPermissionReviewFinancialComponentContract = ApiSchemaMap['NormalizedPermissionReviewFinancialComponent'];
export type NormalizedPermissionReviewPayerContract = ApiSchemaMap['NormalizedPermissionReviewPayer'];
export type NormalizedPermissionReviewCoverageContract = ApiSchemaMap['NormalizedPermissionReviewCoverage'];
export type NormalizedPermissionReviewFinancialParticipationContract = ApiSchemaMap['NormalizedPermissionReviewFinancialParticipation'];
export type NormalizedPermissionReviewContributionContentContract = ApiSchemaMap['NormalizedPermissionReviewContributionContent'];
export type NormalizedPermissionReviewItemRemedyContract = ApiSchemaMap['NormalizedPermissionReviewItemRemedy'];
export type NormalizedPermissionReviewRegistrationRemedyContract = ApiSchemaMap['NormalizedPermissionReviewRegistrationRemedy'];
export type NormalizedPermissionReviewInvoiceRemedyContract = ApiSchemaMap['NormalizedPermissionReviewInvoiceRemedy'];
export type NormalizedPermissionReviewRemedyContract = ApiSchemaMap['NormalizedPermissionReviewRemedy'];
export type NormalizedPermissionReviewContributionContract = ApiSchemaMap['NormalizedPermissionReviewContribution'];
export type NormalizedPermissionChangeReviewContract = ApiSchemaMap['NormalizedPermissionChangeReview'];

/** Retained-own display and current proof selection reuse existing contribution and finance wire fields. */
export type NormalizedPermissionOwnContributionsContract = ApiSchemaMap['NormalizedPermissionOwnContributions'];
export type NormalizedPermissionContributionRecordContract = ApiSchemaMap['NormalizedPermissionContributionRecord'];
export type NormalizedPermissionOwnContributionQueryContract = ApiSchemaMap['NormalizedPermissionOwnContributionQuery'];
export type NormalizedPermissionOwnContributionPageContract = ApiSchemaMap['NormalizedPermissionOwnContributionPage'];
export type NormalizedPermissionParticipantContributionsContract = ApiSchemaMap['NormalizedPermissionParticipantContributions'];
export type NormalizedPermissionOwnInvoiceProofReferenceContract = ApiSchemaMap['NormalizedPermissionOwnInvoiceProofReference'];

/** Shared bounded human review warnings; no hidden record identity or count. */
export type NormalizedPermissionReviewWarningContract = ApiSchemaMap['NormalizedPermissionReviewWarning'];
