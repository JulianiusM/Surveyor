/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns shared resource Access presentation, candidate discovery and command transport. Validate separate inventory,
 * consequence-review and Save contracts, with material recheck and response preparation inside the
 * policy transaction. Independent list remedies enter their original guarded writers and return those receipts.
 */

import type {
    EntityAdministratorProfileOptionsContract,
    NormalizedPermissionOwnContributionPageContract, NormalizedPermissionOwnContributionQueryContract, NormalizedPermissionOwnContributionsContract,
} from '../../../types/shared/ApiSchemas';
import type {ApiSessionAdmissionEvidence} from '../../../types/server/ApiServerTypes';
import type {ApiCommandPreparation} from '../../../types/shared/ApiTypes';
import {sameUuid} from '../../../common/lib/uuid';
import {ApiProblem} from '../../modules/api/errors';
import type {SessionLike} from '../../../types/server/PermissionTypes';
import type {NormalizedPermissionAccessEditorContract, NormalizedPermissionCellSaveContract,
    NormalizedPermissionAccessSaveContract, NormalizedPermissionAccessSaveResultContract, NormalizedPermissionGroupEditorContract,
    NormalizedPermissionPolicyBaselineContract, NormalizedPermissionPolicyTargetContract,
    NormalizedPermissionCandidatePurposeContract, NormalizedPermissionRecipientEditorContract,
    NormalizedPermissionChangeReviewContract, NormalizedPermissionReviewAcknowledgementContract,
    NormalizedPermissionAssociationBaselineContract, NormalizedPermissionAssociationChangeContract,
    NormalizedPermissionEventConnectionInventoryContract, NormalizedPermissionEventConnectionInventoryQueryContract,
    NormalizedPermissionAssociationResultContract, NormalizedPermissionInheritanceBaselineContract,
    NormalizedPermissionInheritanceChangeContract,
    NormalizedPermissionReviewItemRemedyContract, NormalizedPermissionReviewRegistrationRemedyContract,
    MutationResultContract, ListAssignmentResultContract} from '../../../types/shared/ApiSchemas';
import type {PermissionAdministrationSave, PermissionAdministrationSaveResult, PermissionCell, PermissionAssociationChange,
    PermissionInheritanceChange, PermissionResourceReference, PermissionGroupMutation} from '../../../types/server/PermissionTypes';
import {capturePermissionCommandAdmission} from '../../modules/permissions/management/administration';
import {readPermissionAccessEditor, readPermissionGroupEditor, readPermissionPolicyEdit} from '../../modules/permissions/delivery/access';
import {reviewPermissionAdministrationSave, saveReviewedPermissionAdministration} from '../../modules/permissions/review/commands';
import {reviewPermissionAssociation, reviewPermissionInheritance, saveReviewedPermissionAssociation,
    saveReviewedPermissionInheritance} from '../../modules/permissions/review/association';
import {readPermissionAssociation, readPermissionEventUnlinkBaseline, readPermissionInheritance} from '../../modules/event/linkage';
import {readPermissionEventConnectionInventory} from '../../modules/event/reading/discovery';
import {assertPermissionPairs} from '../../modules/permissions/evaluation/resolution';
import {PERMISSION_LOCAL_VALUES} from '../../modules/permissions/catalogue/values';
import {contractValidator} from '../../modules/api/contracts';
import {searchPermissionProfileCandidates} from '../../modules/permissions/management/candidates';
import {inspectSelectedPermissionRecipient, presentPermissionAccessResults, withPermissionAccessRead} from '../../modules/permissions/delivery/inspection';
import {setPermissionListSelfAssignment} from '../../modules/lists/management/commands';
import {deletePermissionOwnDriversOffer} from '../../modules/lists/management/itemCommands';
import {setPermissionActivitySelfAssignment} from '../../modules/activity/management/selfAssignment';
import {reviewEventRegistration, saveReviewedEventRegistration} from '../../modules/event/participation/registration';
import {presentPermissionContributionRecord, readPermissionOwnContributionComponent, readPermissionOwnContributionPage,
    readPermissionOwnContributions} from '../../modules/permissions/delivery/contributions';

/** Capture the same human maintenance draft for preview and Save, including deliberate personal and Group intent. */
function captureAccessMaintenance(resource: PermissionResourceReference, admission: ApiSessionAdmissionEvidence,
    input: NormalizedPermissionAccessSaveContract,
    prepare?: ApiCommandPreparation<NormalizedPermissionAccessSaveResultContract>): PermissionAdministrationSave {
    if (!contractValidator('NormalizedPermissionAccessSave')(input)) throw new TypeError('Invalid prepared Access input');

    // Adapt only the validated variants. A personal operation is always bound to its supplied Profile subject.
    const policies = input.policies.map(policy => ({
        target: 'entry' in policy ? {kind: 'personal' as const, profileId: policy.profileId} : {...policy.target},
        ...('entry' in policy ? {entry: policy.entry} : {}),
        changes: capturePreparedPermissionCells(resource, policy.changes), editToken: policy.editToken,
    }));
    const groups = input.groups.map((group): PermissionGroupMutation => {

        // A new Group has no submitted stored identity. The review owner handles prospective identities separately.
        if (group.operation === 'create') return {operation: 'create', name: group.name, members: [...group.members],
            changes: capturePreparedPermissionCells(resource, group.changes)};
        if (group.operation === 'delete') return {operation: 'delete', groupId: group.groupId, editToken: group.editToken};
        return {operation: 'update', groupId: group.groupId, editToken: group.editToken,
            ...(group.name !== undefined ? {name: group.name} : {}),
            ...(group.members !== undefined ? {members: [...group.members]} : {}),
            ...(group.changes !== undefined ? {changes: capturePreparedPermissionCells(resource, group.changes)} : {})};
    });
    return {resource, ...capturePermissionCommandAdmission(admission), policies, groups, prepare: prepareReceipt};

    /** Keep the captured transport serialization within the same reversible Access transaction. */
    function prepareReceipt(result: PermissionAdministrationSaveResult): void {
        validateAccessReceipt(result);
        prepare?.({createdGroupIds: [...result.createdGroupIds]});
    }
}

/** Validate the actual reply inside the original atomic Save transaction. */
function validateAccessReceipt(result: PermissionAdministrationSaveResult): void {
    if (!contractValidator('NormalizedPermissionAccessSaveResult')(result)) throw new Error('Invalid prepared Access response');
}

/** Project an independently qualified consequence preview through the authored public contract. */
async function reviewAccessDraft(draft: PermissionAdministrationSave, locale?: string): Promise<NormalizedPermissionChangeReviewContract> {
    const report = await reviewPermissionAdministrationSave(draft, locale);
    if (!contractValidator('NormalizedPermissionChangeReview')(report)) throw new Error('Invalid prepared Access review');
    return report;
}

/** Hand the explicit acknowledgement to the shared owner, which rechecks the same intent and current sources before writing. */
function saveAccessDraft(draft: PermissionAdministrationSave, acknowledgement: NormalizedPermissionReviewAcknowledgementContract,
    locale?: string): Promise<PermissionAdministrationSaveResult> {
    if (!acknowledgement) throw new ApiProblem('PRECONDITION_REQUIRED');
    if (!contractValidator('NormalizedPermissionReviewAcknowledgement')(acknowledgement)) throw new ApiProblem('PRECONDITION_FAILED');
    return saveReviewedPermissionAdministration(draft, acknowledgement, locale);
}

/** Preview the exact full maintenance draft without persisting any of its effects. */
export function reviewPreparedEntityAccessMaintenance(resource: PermissionResourceReference, admission: ApiSessionAdmissionEvidence,
    input: NormalizedPermissionAccessSaveContract, locale?: string): Promise<NormalizedPermissionChangeReviewContract> {
    return reviewAccessDraft(captureAccessMaintenance(resource, admission, input), locale);
}

/** Commit the full maintenance draft only after an explicit and still-current consequence acknowledgement. */
export function savePreparedEntityAccessMaintenance(resource: PermissionResourceReference, admission: ApiSessionAdmissionEvidence,
    input: NormalizedPermissionAccessSaveContract, acknowledgement: NormalizedPermissionReviewAcknowledgementContract,
    locale?: string, prepare?: ApiCommandPreparation<NormalizedPermissionAccessSaveResultContract>): Promise<PermissionAdministrationSaveResult> {
    return saveAccessDraft(captureAccessMaintenance(resource, admission, input, prepare), acknowledgement, locale);
}

/** Capture catalogue-qualified symbolic cells; the generated structural validator and shared Save retain distinct duties. */
function capturePreparedPermissionCells(resource: PermissionResourceReference,
    cells: NormalizedPermissionPolicyBaselineContract['cells']): PermissionCell[] {
    const captured = cells.map(cell => ({...cell}));
    assertPermissionPairs(resource.resourceType, captured as PermissionCell[]);
    return captured as PermissionCell[];
}

/** Read an existing or absent selected personal baseline without upserting it or minting client authority. */
export async function readPreparedPermissionPolicy(resource: PermissionResourceReference, session: ApiSessionAdmissionEvidence,
    target: NormalizedPermissionPolicyTargetContract): Promise<NormalizedPermissionPolicyBaselineContract> {
    if (!contractValidator('NormalizedPermissionPolicyTarget')(target)) throw new TypeError('Invalid prepared policy target');
    const baseline = await readPermissionPolicyEdit(resource, target, session);
    const result = {...baseline, cells: [...baseline.cells]};
    if (!contractValidator('NormalizedPermissionPolicyBaseline')(result)) throw new Error('Invalid prepared policy response');
    return result;
}

/** Complete Group names/roster are delivered only by the existing same-snapshot maintenance qualification. */
export async function readPreparedPermissionGroup(resource: PermissionResourceReference, session: ApiSessionAdmissionEvidence,
    groupId: string): Promise<NormalizedPermissionGroupEditorContract> {
    const result = await readPermissionGroupEditor(resource, groupId, session);
    if (!contractValidator('NormalizedPermissionGroupEditor')(result)) throw new Error('Invalid prepared Group response');
    return result;
}

/** Purpose-qualified account discovery exposes only minimal stable choices and never a global guest lookup. */
export async function searchPreparedPermissionProfiles(resource: PermissionResourceReference, session: ApiSessionAdmissionEvidence,
    purpose: NormalizedPermissionCandidatePurposeContract, query: string): Promise<EntityAdministratorProfileOptionsContract> {
    if (!contractValidator('NormalizedPermissionCandidatePurpose')(purpose)) throw new TypeError('Invalid prepared candidate purpose');
    const result = await searchPermissionProfileCandidates(resource, session, purpose, query);
    if (!contractValidator('EntityAdministratorProfileOptions')(result)) throw new Error('Invalid prepared candidate response');
    return result;
}

/** Current actor control qualifies inspection; the backend derives the existing selected subject's actual account branch. */
export function readPreparedPermissionRecipient(resource: PermissionResourceReference, session: ApiSessionAdmissionEvidence,
    profileId: string): Promise<NormalizedPermissionRecipientEditorContract> {
    return withPermissionAccessRead(resource, session,

        /** Load the selected subject's current branch and qualified source labels on the admitted Access snapshot. */
        async (manager, context) => {
            const selected = await inspectSelectedPermissionRecipient(manager, context, profileId);
            const result = {profile: {id: selected.id, name: selected.name}, controlled: selected.controlled,
                effective: presentPermissionAccessResults(context, selected.effective)};
            if (!contractValidator('NormalizedPermissionRecipientEditor')(result)) throw new Error('Invalid prepared recipient response');
            return result;
        });
}

/** Read the prepared normalized editor through its current Session-qualified shared owner; no active route is switched here. */
export async function readPreparedEntityAccess(resource: PermissionResourceReference,
    session: ApiSessionAdmissionEvidence): Promise<NormalizedPermissionAccessEditorContract> {
    const editor = await readPermissionAccessEditor(resource, session);

    // The prepared controller validates the actual browser projection without substituting a broader internal source object.
    if (!contractValidator('NormalizedPermissionAccessEditor')(editor)) throw new Error('Invalid prepared Access response');
    return editor;
}

/** Capture a cell-only request without deriving personal header, Group roster or link intent from the selected cells. */
function captureAccessCells(resource: PermissionResourceReference, admission: ApiSessionAdmissionEvidence,
    input: NormalizedPermissionCellSaveContract): PermissionAdministrationSave {
    if (!contractValidator('NormalizedPermissionCellSave')(input)) throw new TypeError('Invalid prepared Access input');
    const policies = input.policies.map(policy => {

        // Wire keys are symbolic strings, never an independent capability registry or authority claim.
        const changes = capturePreparedPermissionCells(resource, policy.changes);
        if (changes.some(cell => !PERMISSION_LOCAL_VALUES.includes(cell.value))) throw new TypeError('Invalid permission value');
        return {target: {...policy.target}, changes, editToken: policy.editToken};
    });
    return {resource, ...capturePermissionCommandAdmission(admission), policies, groups: [], prepare: validateAccessReceipt};
}

/** Cell-only editors use the same guarded human review owner as complete maintenance. */
export function reviewPreparedEntityAccess(resource: PermissionResourceReference, admission: ApiSessionAdmissionEvidence,
    input: NormalizedPermissionCellSaveContract, locale?: string): Promise<NormalizedPermissionChangeReviewContract> {
    return reviewAccessDraft(captureAccessCells(resource, admission, input), locale);
}

/** A cell-only payload requires the same explicit consequence acknowledgement before atomic Save. */
export function savePreparedEntityAccess(resource: PermissionResourceReference, admission: ApiSessionAdmissionEvidence,
    input: NormalizedPermissionCellSaveContract, acknowledgement: NormalizedPermissionReviewAcknowledgementContract,
    locale?: string): Promise<PermissionAdministrationSaveResult> {
    return saveAccessDraft(captureAccessCells(resource, admission, input), acknowledgement, locale);
}

/** Deliver the independently authorized connection baseline from its current held source. */
export async function readPreparedPermissionAssociation(resource: PermissionResourceReference,
    admission: ApiSessionAdmissionEvidence): Promise<NormalizedPermissionAssociationBaselineContract> {
    const {session, sessionEntry} = capturePermissionCommandAdmission(admission);
    const result = await readPermissionAssociation(resource, session, sessionEntry);
    if (!contractValidator('NormalizedPermissionAssociationBaseline')(result)) throw new Error('Invalid prepared association baseline');
    return result;
}

/** Return only one held page of current Event connection context through the prepared transport contract. */
export async function readPreparedPermissionEventConnectionInventory(eventId: string,
    input: NormalizedPermissionEventConnectionInventoryQueryContract,
    admission: ApiSessionAdmissionEvidence): Promise<NormalizedPermissionEventConnectionInventoryContract> {
    if (!contractValidator('Uuid')(eventId) || !contractValidator('NormalizedPermissionEventConnectionInventoryQuery')(input)) {
        throw new ApiProblem('VALIDATION_FAILED');
    }
    const result = await readPermissionEventConnectionInventory(eventId, input, admission);
    if (!contractValidator('NormalizedPermissionEventConnectionInventory')(result)) throw new Error('Invalid Event connection inventory');
    return result;
}

/** Prepare one current Event-side unlink for the existing association review and Save adapters. */
export async function readPreparedPermissionEventUnlinkBaseline(eventId: string, resource: PermissionResourceReference,
    admission: ApiSessionAdmissionEvidence): Promise<NormalizedPermissionAssociationChangeContract> {
    if (!contractValidator('Uuid')(eventId) || !contractValidator('NormalizedPermissionResource')(resource)) {
        throw new ApiProblem('VALIDATION_FAILED');
    }
    if (!admission.recognized) throw new ApiProblem('AUTH_REQUIRED');
    const result = await readPermissionEventUnlinkBaseline(eventId, resource, admission);
    if (!contractValidator('NormalizedPermissionAssociationChange')(result)) throw new Error('Invalid Event unlink baseline');
    return result;
}

/** Deliver only the accepted optional selections, without the protected Event identity. */
export async function readPreparedPermissionInheritance(resource: PermissionResourceReference,
    admission: ApiSessionAdmissionEvidence): Promise<NormalizedPermissionInheritanceBaselineContract> {
    const {session, sessionEntry} = capturePermissionCommandAdmission(admission);
    const baseline = await readPermissionInheritance(resource, session, sessionEntry);
    const result = {...baseline, optionalPairs: [...baseline.optionalPairs]};
    if (!contractValidator('NormalizedPermissionInheritanceBaseline')(result)) throw new Error('Invalid prepared inheritance baseline');
    return result;
}

/** Validate the reviewed consequence presentation without exposing the private plan or its source rows. */
async function deliverPermissionReview(review: Promise<NormalizedPermissionChangeReviewContract>): Promise<NormalizedPermissionChangeReviewContract> {
    const result = await review;
    if (!contractValidator('NormalizedPermissionChangeReview')(result)) throw new Error('Invalid prepared association review');
    return result;
}

/** Check transport shape; the linkage owner checks catalogue applicability for both hosts. */
function associationDraft(input: NormalizedPermissionAssociationChangeContract): PermissionAssociationChange {
    if (!contractValidator('NormalizedPermissionAssociationChange')(input)) throw new ApiProblem('VALIDATION_FAILED');
    return input as PermissionAssociationChange;
}

/** Keep optional-only transport distinct while letting the same source owner admit its pairs. */
function inheritanceDraft(input: NormalizedPermissionInheritanceChangeContract): PermissionInheritanceChange {
    if (!contractValidator('NormalizedPermissionInheritanceChange')(input)) throw new ApiProblem('VALIDATION_FAILED');
    return input as PermissionInheritanceChange;
}

/** Prepare the exact attach, replace or unlink request without writing to its relationship. */
export function reviewPreparedPermissionAssociation(resource: PermissionResourceReference, admission: ApiSessionAdmissionEvidence,
    input: NormalizedPermissionAssociationChangeContract, locale?: string): Promise<NormalizedPermissionChangeReviewContract> {
    const {session, sessionEntry} = capturePermissionCommandAdmission(admission);
    return deliverPermissionReview(reviewPermissionAssociation(resource, associationDraft(input), session, locale, sessionEntry));
}

/** Save only the currently reviewed relationship, preparing its finite result before the original transaction commits. */
export function savePreparedPermissionAssociation(resource: PermissionResourceReference, admission: ApiSessionAdmissionEvidence,
    input: NormalizedPermissionAssociationChangeContract, acknowledgement: NormalizedPermissionReviewAcknowledgementContract,
    locale?: string, prepare?: ApiCommandPreparation<NormalizedPermissionAssociationResultContract>): Promise<NormalizedPermissionAssociationResultContract> {
    const {session, sessionEntry} = capturePermissionCommandAdmission(admission);
    return saveReviewedPermissionAssociation(resource, associationDraft(input), session, acknowledgement, locale, result => {
        if (!contractValidator('NormalizedPermissionAssociationResult')(result)) throw new Error('Invalid prepared association response');
        prepare?.(result);
    }, sessionEntry);
}

/** Prepare optional choices through their own authority, independently of relationship inspection. */
export function reviewPreparedPermissionInheritance(resource: PermissionResourceReference, admission: ApiSessionAdmissionEvidence,
    input: NormalizedPermissionInheritanceChangeContract, locale?: string): Promise<NormalizedPermissionChangeReviewContract> {
    const {session, sessionEntry} = capturePermissionCommandAdmission(admission);
    return deliverPermissionReview(reviewPermissionInheritance(resource, inheritanceDraft(input), session, locale, sessionEntry));
}

/** Save only the reviewed optional selection and prepare its identity-free result under the held source locks. */
export function savePreparedPermissionInheritance(resource: PermissionResourceReference, admission: ApiSessionAdmissionEvidence,
    input: NormalizedPermissionInheritanceChangeContract, acknowledgement: NormalizedPermissionReviewAcknowledgementContract,
    locale?: string, prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    const {session, sessionEntry} = capturePermissionCommandAdmission(admission);
    return saveReviewedPermissionInheritance(resource, inheritanceDraft(input), session, acknowledgement, locale, result => {
        if (!contractValidator('MutationResult')(result)) throw new Error('Invalid prepared inheritance response');
        prepare?.(result);
    }, sessionEntry);
}

/** Validate an original source command's finite reply while its independent transaction can still roll back. */
function validatePermissionItemRemedyReceipt(result: MutationResultContract | ListAssignmentResultContract): void {
    const schema = 'selfAssigned' in result ? 'ListAssignmentResult' : 'MutationResult';
    if (!contractValidator(schema)(result)) throw new Error('Invalid prepared contribution remedy response');
}

/** Detach the same closed source descriptor for independent application and current-own-state inspection. */
function capturePermissionItemRemedy(input: NormalizedPermissionReviewItemRemedyContract): NormalizedPermissionReviewItemRemedyContract {
    if (!contractValidator('NormalizedPermissionReviewItemRemedy')(input)) throw new ApiProblem('VALIDATION_FAILED');
    const {operation, itemId} = input;
    const resource = {...input.resource};
    if (operation === 'packing-unassign' && resource.resourceType === 'packing'
        || (operation === 'drivers-leave' || operation === 'drivers-remove-offer') && resource.resourceType === 'drivers'
        || operation === 'activity-leave' && resource.resourceType === 'activity') {
        return {operation, itemId, resource};
    }
    throw new ApiProblem('VALIDATION_FAILED');
}

/**
 * Apply one separately confirmed own-source item remedy through its existing fresh guarded command.
 * A displayed descriptor supplies no authority: the source command rechecks actor control, ordinary
 * Read, its exact action and the held item's containment/current attribution. Commit is independent
 * of the later Access Save, and this adapter neither impersonates a summarized person nor writes policies.
 */
export function applyPreparedPermissionItemRemedy(input: NormalizedPermissionReviewItemRemedyContract,
    session: SessionLike | ApiSessionAdmissionEvidence, prepare?: ApiCommandPreparation<MutationResultContract | ListAssignmentResultContract>):
    Promise<MutationResultContract | ListAssignmentResultContract> {
    const {operation, itemId, resource} = capturePermissionItemRemedy(input);
    const prepareResult = (result: MutationResultContract | ListAssignmentResultContract) => {
        validatePermissionItemRemedyReceipt(result);
        prepare?.(result);
    };
    if (operation === 'activity-leave') {
        if (!('sessionId' in session)) throw new ApiProblem('AUTH_REQUIRED');
        return setPermissionActivitySelfAssignment(resource.resourceId, itemId, {assigned: false}, session, prepareResult);
    }
    const captured = 'sessionId' in session ? capturePermissionCommandAdmission(session) : {session};
    const options = 'sessionEntry' in captured ? {session: captured.sessionEntry} : undefined;
    if (operation === 'drivers-remove-offer' && resource.resourceType === 'drivers') {
        return deletePermissionOwnDriversOffer(resource.resourceId, itemId, captured.session, prepareResult, options);
    }
    if (operation === 'packing-unassign' && resource.resourceType === 'packing'
        || operation === 'drivers-leave' && resource.resourceType === 'drivers') {
        return setPermissionListSelfAssignment(resource.resourceType, resource.resourceId, itemId, false,
            captured.session, prepareResult, options);
    }
    throw new ApiProblem('VALIDATION_FAILED');
}

/**
 * Inspect only the actual current actor's exact saved source relationship after an uncertain remedy.
 * Retained-own reading survives ordinary Deny; source failures still refuse. A missing relationship
 * says nothing about which earlier operation committed, and never supplies confirmation or permission
 * to repeat it. The prepared boolean reveals no non-own identity, containing-resource existence or roster.
 */
export async function inspectPreparedPermissionItemRemedy(input: NormalizedPermissionReviewItemRemedyContract,
    session: SessionLike | ApiSessionAdmissionEvidence): Promise<boolean> {
    const {operation, itemId, resource} = capturePermissionItemRemedy(input);
    const component = await readPermissionOwnContributionComponent(session, undefined, [resource]);
    return component.records.some(record => record.resource.resourceType === resource.resourceType
        && sameUuid(record.resource.resourceId, resource.resourceId)
        && (operation === 'packing-unassign' && record.kind === 'packing-assignment' && sameUuid(record.itemId, itemId)
            || operation === 'drivers-leave' && record.kind === 'drivers-passenger' && sameUuid(record.itemId, itemId)
            || operation === 'drivers-remove-offer' && record.kind === 'drivers-offer' && sameUuid(record.sourceId, itemId)
            || operation === 'activity-leave' && record.kind === 'activity-assignment' && sameUuid(record.itemId, itemId)));
}

/** Select only the actual own-registration cancellation shape. The source command derives the Profile from Session. */
function registrationRemedyResource(input: NormalizedPermissionReviewRegistrationRemedyContract): PermissionResourceReference {
    if (!contractValidator('NormalizedPermissionReviewRegistrationRemedy')(input) || input.resource.resourceType !== 'event') {
        throw new ApiProblem('VALIDATION_FAILED');
    }
    return {...input.resource};
}

/** Read independent cancellation consequences through the exact owning Event command before confirmation. */
export function reviewPreparedPermissionRegistrationRemedy(input: NormalizedPermissionReviewRegistrationRemedyContract,
    admission: ApiSessionAdmissionEvidence, locale?: string): Promise<NormalizedPermissionChangeReviewContract> {
    const resource = registrationRemedyResource(input);
    return deliverPermissionReview(reviewEventRegistration(resource.resourceId, admission, {kind: 'cancel'}, locale));
}

/** Recheck the separate cancellation review before the native Event writer runs its existing cascade. */
export function applyPreparedPermissionRegistrationRemedy(input: NormalizedPermissionReviewRegistrationRemedyContract,
    admission: ApiSessionAdmissionEvidence, acknowledgement: NormalizedPermissionReviewAcknowledgementContract,
    locale?: string, prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    const resource = registrationRemedyResource(input);
    if (!acknowledgement?.reviewToken) throw new ApiProblem('PRECONDITION_REQUIRED');
    if (!contractValidator('NormalizedPermissionReviewAcknowledgement')(acknowledgement) || acknowledgement.prospectiveGroupIds.length) {
        throw new ApiProblem('PRECONDITION_FAILED');
    }
    return saveReviewedEventRegistration(resource.resourceId, admission, {kind: 'cancel'}, acknowledgement.reviewToken,
        locale, result => {
            validatePermissionItemRemedyReceipt(result);
            prepare?.(result);
        });
}

/** Inspect only this current actor's exact retained attendance after uncertain cancellation, without replay. */
export async function inspectPreparedPermissionRegistrationRemedy(input: NormalizedPermissionReviewRegistrationRemedyContract,
    admission: ApiSessionAdmissionEvidence): Promise<boolean> {
    const resource = registrationRemedyResource(input);
    const {records} = await readPermissionOwnContributionComponent(admission, undefined, [resource]);
    return records.some(record => record.kind === 'event-registration' && sameUuid(record.resource.resourceId, resource.resourceId));
}

/**
 * Prepare the controlled Profile's current contribution view, optionally narrowed by a validated Event identity.
 * The shared reader checks the captured stored Session and supplies actual retained nonfinancial and finance
 * records. Deliver only the shared presentation fields and ordinary Open references to a future prepared host.
 */
export async function readPreparedPermissionOwnContributions(admission: ApiSessionAdmissionEvidence,
    eventId?: string, locale?: string): Promise<NormalizedPermissionOwnContributionsContract> {
    if (eventId !== undefined && !contractValidator('Uuid')(eventId)) throw new ApiProblem('VALIDATION_FAILED');
    if (!admission.recognized) throw new ApiProblem('AUTH_REQUIRED');

    // Require the current recognized generation before selecting any retained source data.
    const {scope, records} = await readPermissionOwnContributions(admission, eventId, locale);

    // A retained title and owner display do not become unrestricted resource navigation or raw source handles.
    const result = {scope, records: records.map(record => presentPermissionContributionRecord(record, true))};

    // Apply the same closed contract the prepared browser consumes, including gated ordinary navigation.
    if (!contractValidator('NormalizedPermissionOwnContributions')(result)) throw new Error('Invalid prepared contributions response');
    return result;
}

/** Deliver the Overview host's finite current-source page under its actual stored Session. */
export async function readPreparedPermissionOwnContributionPage(admission: ApiSessionAdmissionEvidence,
    input: NormalizedPermissionOwnContributionQueryContract, locale?: string): Promise<NormalizedPermissionOwnContributionPageContract> {
    if (!contractValidator('NormalizedPermissionOwnContributionQuery')(input)) throw new ApiProblem('VALIDATION_FAILED');
    if (!admission.recognized) throw new ApiProblem('AUTH_REQUIRED');
    const result = await readPermissionOwnContributionPage(admission, input, locale);
    if (!contractValidator('NormalizedPermissionOwnContributionPage')(result)) throw new Error('Invalid prepared contributions page');
    return result;
}
