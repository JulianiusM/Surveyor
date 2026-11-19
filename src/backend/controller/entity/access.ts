/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns shared resource Access presentation, candidate discovery and command transport. Legacy callers retain
 * existing admission, masks and receipt ordering. Prepared normalized callers validate separate inventory,
 * consequence-review and Save contracts, with actual material recheck and response preparation inside the
 * policy transaction. Independent list remedies enter their original guarded writers and return those receipts.
 */

import type {
    EntityAccessContract,
    EntityAdministratorProfileOptionsContract,
    EntityCreationContextContract,
    NormalizedPermissionOwnContributionPageContract, NormalizedPermissionOwnContributionQueryContract, NormalizedPermissionOwnContributionsContract,
    PermissionDefaultsContract,
    PermissionDefaultsPatchContract,
} from '../../../types/shared/ApiSchemas';
import type {EntityDefaultReviewOptions, EntityAdministratorReviewOptions} from '../../../types/server/EntityTypes';
import type {ApiSessionAdmissionEvidence} from '../../../types/server/ApiServerTypes';
import type {ApiCommandPreparation} from '../../../types/shared/ApiTypes';
import Joi from 'joi';
import {coerceLimit, maskEmail, SQL_ALLOW_LIST} from '../../modules/lib/util';
import {sameUuid, uuidKey} from '../../../common/lib/uuid';
import type {UserInfo} from '../../../types/server/UserTypes';
import {comparisonToken, requireFieldComparison} from '../../modules/api/transport';
import {ApiProblem} from '../../modules/api/errors';
import type {EntityManager} from 'typeorm';
import {Profile} from '../../modules/database/entities/user/Profile';
import * as entityAdminService from '../../modules/database/services/EntityAdminService';
import * as userService from '../../modules/database/services/UserService';
import {getInitialPerms, getPresetMask, PERM, toMask} from '../../modules/lib/permissions';
import {entityMethodPermission, permissionDefinitions} from '../../modules/permissions/legacy/declarations';
import {applyEntityAdministrator, saveReviewedEntityAdministrator} from '../../modules/permissions/legacy/administrators';
import {saveReviewedEntityDefaults} from '../../modules/permissions/legacy/defaults';
import type {
    EntityAdministratorGrantReview,
    EntityAdministratorOutcome,
    SessionLike,
} from '../../../types/server/PermissionTypes';
import type {CombEntityType, EntityType} from '../../../types/shared/UtilityTypes';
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
    session: SessionLike | ApiSessionAdmissionEvidence): Promise<MutationResultContract | ListAssignmentResultContract> {
    const {operation, itemId, resource} = capturePermissionItemRemedy(input);
    if (operation === 'activity-leave') {
        if (!('sessionId' in session)) throw new ApiProblem('AUTH_REQUIRED');
        return setPermissionActivitySelfAssignment(resource.resourceId, itemId, {assigned: false}, session, validatePermissionItemRemedyReceipt);
    }
    const captured = 'sessionId' in session ? capturePermissionCommandAdmission(session) : {session};
    const options = 'sessionEntry' in captured ? {session: captured.sessionEntry} : undefined;
    if (operation === 'drivers-remove-offer' && resource.resourceType === 'drivers') {
        return deletePermissionOwnDriversOffer(resource.resourceId, itemId, captured.session, validatePermissionItemRemedyReceipt, options);
    }
    if (operation === 'packing-unassign' && resource.resourceType === 'packing'
        || operation === 'drivers-leave' && resource.resourceType === 'drivers') {
        return setPermissionListSelfAssignment(resource.resourceType, resource.resourceId, itemId, false,
            captured.session, validatePermissionItemRemedyReceipt, options);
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
    locale?: string): Promise<MutationResultContract> {
    const resource = registrationRemedyResource(input);
    if (!acknowledgement?.reviewToken) throw new ApiProblem('PRECONDITION_REQUIRED');
    if (!contractValidator('NormalizedPermissionReviewAcknowledgement')(acknowledgement) || acknowledgement.prospectiveGroupIds.length) {
        throw new ApiProblem('PRECONDITION_FAILED');
    }
    return saveReviewedEventRegistration(resource.resourceId, admission, {kind: 'cancel'}, acknowledgement.reviewToken,
        locale, validatePermissionItemRemedyReceipt);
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

/**
 * Build creation-form permission choices for the requested non-Survey feature before any resource exists. Return
 * that feature's initial four audience masks together with the shared legacy permission definitions. The type
 * selects defaults only: this pure presentation helper reads no resource, admits no creator and persists nothing.
 */
export function entityCreationPermissionContext(type: Exclude<EntityType, 'survey'>): EntityCreationContextContract {

    // Combine the feature-selected initial audience values with the single shared permission catalogue.
    return {defaults: completeDefaults(getInitialPerms(type)), ...permissionDefinitions()};
}

/**
 * Read the private ACL region after the feature has admitted permission management for type/id. Use the optional
 * held manager for the ordered administrator-then-default reads; Activity may retain its existing unlocked path.
 * Complete all audience masks and expose each loaded administrator's name, guest marker, numeric mask and
 * actor-bound edit token. comparisonId selects the feature's existing token identity without replacing the read ID.
 * This operation provides neither method admission nor a new transaction, lock or authority for a later command.
 */
export async function readEntitySettingsAccess(type: Exclude<EntityType, 'survey'>, id: string, session: SessionLike,
    manager?: EntityManager, comparisonId = id): Promise<EntityAccessContract> {

    // Keep both reads on the caller's optional manager. Activity deliberately
    // retains its direct path rather than acquiring a list/Event snapshot here.
    const admins = await entityAdminService.listAdmins(type, id, manager);
    const defaults = completeDefaults(await entityAdminService.getDefaultPerms(type, id, manager));

    // Each feature supplies its existing comparison reference. The shared token
    // owner keys typed UUID components consistently with narrow reads and writes.
    return {
        defaults,
        ...permissionDefinitions(),
        admins: admins.map(

            /**
             * Project one loaded administrator into the admitted ACL region. Retain its Profile identity/name/guest
             * attribution and numeric mask, deriving the edit token from the same captured feature/comparison
             * identity/session. No other Profile/account fields or new target lookup are introduced.
             */
            admin => ({
                profileId: admin.profileId,
                name: admin.profile.name,
                isGuest: Boolean(admin.profile.guestId),
                mask: admin.perms,
                editToken: entityAdministratorToken(type, comparisonId, admin.profileId, admin.perms, session),
            })),
    };
}

/**
 * Complete a read/presentation audience matrix from possibly absent numeric values. Supply zero only for nullish
 * public, guest, authenticated and participant masks, preserving an explicit stored zero. Return a new canonical
 * object; callers keep sparse write omission separate so this helper never fills a submitted patch.
 */
export function completeDefaults(defaults: Partial<PermissionDefaultsContract>): PermissionDefaultsContract {

    // Fill only nullish read values; an explicit zero remains a real mask rather than missing evidence.
    return {public: defaults.public ?? 0, guest: defaults.guest ?? 0,
        authenticated: defaults.authenticated ?? 0, participant: defaults.participant ?? 0};
}

/**
 * Convert a complete audience matrix into the field names used by settings comparison tokens. Return one
 * default:<audience> entry per supplied audience in its current enumeration order, retaining numeric masks. Full
 * settings, narrow baseline and write comparison callers share these names; this pure conversion grants no access.
 */
export function defaultPermissionValues(defaults: PermissionDefaultsContract): Record<string, number> {

    // Keep audience names aligned with the sparse writer and both settings comparison readers.
    return Object.fromEntries(Object.entries(defaults).map(

        /**
         * Name one existing audience/mask pair for the shared settings comparison vocabulary. Return the
         * default:<audience> tuple without changing its numeric value or order; the enclosing caller owns
         * admission.
         */
        ([audience, mask]) => [`default:${audience}`, mask]));
}

/**
 * Return audience masks and their review token after the feature's own method admission. Read type/id through the
 * optional manager and complete missing audience values. comparison.prepareToken, when provided, runs after that
 * read so Event keeps its existing full-settings comparison; otherwise use the shared settings token with
 * comparisonId or id and the captured session. This helper starts no snapshot and performs no write.
 */
export async function readEntityDefaultsBaseline(type: EntityType, id: string, session: SessionLike,
    manager?: EntityManager, comparison: EntityDefaultReviewOptions = {}) {

    // Read masks first; Event's explicit token callback retains its subsequent full-settings read.
    const defaultPermissions = completeDefaults(await entityAdminService.getDefaultPerms(type, id, manager));
    const editToken = comparison.prepareToken ? await comparison.prepareToken()
        : comparisonToken(`${type}-settings`, uuidKey(comparison.comparisonId ?? id), session, defaultPermissionValues(defaultPermissions));
    return {defaultPermissions, editToken};
}

/**
 * Compare a sparse audience patch against current type/id masks before delegating its existing persistence. The
 * feature supplies admitted session, optional token and held manager. Read complete current masks, then await any
 * feature-specific prepareToken callback; compare only default:<audience> names actually submitted in defaults.
 * Return the shared writer's changed result. Omitted audiences remain stored, and comparison failure precedes the
 * write; the caller retains lock/transaction ownership, validation and any final receipt preparation.
 */
export async function updateEntityDefaults(type: EntityType, id: string,
    defaults: PermissionDefaultsPatchContract, session: SessionLike, token?: string,
    manager?: EntityManager, comparison: EntityDefaultReviewOptions = {}) {

    // Omitted audiences retain their original values and never enter the comparison.
    const current = completeDefaults(await entityAdminService.getDefaultPerms(type, id, manager));
    const currentToken = comparison.prepareToken ? await comparison.prepareToken()
        : comparisonToken(`${type}-settings`, uuidKey(comparison.comparisonId ?? id), session, defaultPermissionValues(current));
    requireFieldComparison(token, currentToken, Object.keys(defaults).map(

        /**
         * Name one submitted audience for sparse comparison without adding omitted audiences. Return only its
         * default:<audience> field name; current masks and token construction are handled before persistence.
         */
        audience => `default:${audience}`));

    // Admission is complete. The feature retains sparse persistence and the
    // existing changed result without adding a read, transaction or lock.
    return saveReviewedEntityDefaults(type, id, defaults, current, manager);
}

/**
 * Create the review token for one administrator target in the feature's settings scope. Normalize resource and
 * Profile UUID values for token identity while retaining the captured session's comparison facts. A null mask means
 * no saved grant and compares the newAdmin marker; a numeric mask, including zero, compares the existing grant's
 * mask under the administrator-specific domain. Token construction performs no target lookup or admission.
 */
export function entityAdministratorToken(type: EntityType, id: string, profileId: string,
    mask: number | null, session: SessionLike): string {

    // Normalize resource/profile references before hashing; submitted token bytes
    // and captured actor/context evidence retain their exact comparison semantics.
    return mask === null ? comparisonToken(`${type}-settings`, uuidKey(id), session, {newAdmin: null})
        : comparisonToken(`${type}-admin`, `${uuidKey(id)}:${uuidKey(profileId)}`, session, {mask});
}

/**
 * Read one admitted administrator-edit baseline while preserving Profile-first error/disclosure order. Require that
 * profileId exists on the optional manager before loading its type/id grant; absence raises NOT_FOUND. Return the
 * saved mask, including zero, or null for no grant, plus the token built with comparisonId or id and session. The
 * feature already owns method admission and any snapshot/lock; this helper neither creates a grant nor opens a
 * transaction.
 */
export async function readEntityAdministratorBaseline(type: EntityType, id: string,
    profileId: string, session: SessionLike, manager?: EntityManager,
    comparison: Pick<EntityAdministratorReviewOptions, 'comparisonId'> = {}) {

    // A missing profile precedes grant disclosure. An existing zero mask remains a real baseline.
    if (!await userService.getProfileById(profileId, manager)) throw new ApiProblem('NOT_FOUND');
    const current = await entityAdminService.getAdminGrant(type, id, profileId, manager);
    const mask = current?.perms ?? null;
    return {mask, editToken: entityAdministratorToken(type, comparison.comparisonId ?? id, profileId, mask, session)};
}

/**
 * Apply the feature's reviewed add/update/removal intent for one resource/Profile target. The supplied mask is
 * numeric for a grant or null for removal. Build a comparison callback from token, captured session and
 * comparisonId/id, then delegate to the shared legacy command with the optional manager and explicit reviewOrder.
 * Locked callers retain Profile-first validation; Activity can retain review-first validation. Return the common
 * changed outcome without acquiring another lock, changing grant semantics or preparing the outer response/commit
 * receipt.
 */
export async function updateEntityAdministrator(type: EntityType, id: string, profileId: string,
    mask: number | null, session: SessionLike, token?: string, manager?: EntityManager,
    comparison: EntityAdministratorReviewOptions = {}) {

    /**
     * Review the shared command's observed previousMask and row-exists state at its selected stage. Compare mask
     * for an existing grant, including zero, or newAdmin for absence using the captured token/session/resource
     * identity. A failed comparison throws before the common command can persist the reviewed change.
     */
    const reviewGrant: EntityAdministratorGrantReview = (previousMask, exists) => {

        // Use the common command's actual row-exists evidence to choose the compared grant field.
        requireFieldComparison(token, entityAdministratorToken(type, comparison.comparisonId ?? id, profileId, previousMask, session),
            [exists ? 'mask' : 'newAdmin']);
    };

    // The feature owns target validity, command selection and changed outcomes.
    // This adapter keeps only comparison projection and the caller's explicit order.
    return saveReviewedEntityAdministrator(type, id, profileId, mask, session, reviewGrant,
        manager, comparison.reviewOrder);
}

/**
 * Return the legacy numeric mask expected by permission middleware for administrator management. Resolve the
 * managePermissions method through the shared declaration and index its existing PERM bit. This adapter supplies a
 * requirement to callers; it does not inspect an actor or authorize the request itself.
 */
export function requiredAdminManagePerm() {

    // Translate the canonical method name into the legacy middleware bitmask at the boundary.
    return PERM[entityMethodPermission('managePermissions')];
}

/**
 * Translate the shared direct administrator command's two failure outcomes into its established form errors.
 * profile-missing becomes the literal Not Found error; mask-required becomes the existing missing-mask message.
 * Other outcomes return normally, allowing callers to preserve their own acknowledgement even for an unchanged
 * grant. This private adapter performs no lookup, permission check or versioned API problem translation.
 */
function requireAdministratorOutcome(outcome: EntityAdministratorOutcome): void {

    // Keep target absence ahead of missing-mask handling, leaving successful/no-change outcomes untouched.
    if (outcome === 'profile-missing') throw new Error('Not Found');
    if (outcome === 'mask-required') throw new Error('Either mask or perms must be provided');
}

/**
 * Decode the legacy administrator-add form and delegate its grant through the shared command owner. Validate body
 * Profile UUID and optional preset/key-list/numeric mask while retaining unknown form fields and aggregated Joi
 * wording. Choose explicit mask before permission keys before preset, defaulting to zero; creator contributes only
 * its numeric user attribution when available. Translate command failures and return the existing Admin added text.
 * The enclosing feature/router owns admission; this adapter neither starts a transaction nor creates independent
 * grant rules.
 */
export async function addAdmin(entityType: CombEntityType, entityId: string, body: any, creator?: Profile | null) {

    // Validate the legacy form shape before choosing a mask or calling the common grant operation.
    const schema = Joi.object({
        profileId: Joi.string().uuid().required(),
        preset: Joi.string().trim().optional(),
        perms: Joi.array().items(Joi.string()).optional(),     // explicit keys override preset
        mask: Joi.number().integer().min(0).optional(),        // optional direct mask
    });

    const {value, error} = schema.validate(body, {abortEarly: false, allowUnknown: true});
    if (error) throw new Error(error.details.map(

        /**
         * Retain one Joi detail message in the established aggregated direct-form failure text. This is
         * presentation of validator output; target existence and permission interpretation remain with their
         * existing owners.
         */
        d => d.message).join(', '));

    // Choose mask: explicit mask > perms keys > preset > 0
    let mask = 0;
    if (typeof value.mask === 'number') mask = value.mask;
    else if (Array.isArray(value.perms)) mask = toMask(value.perms);
    else if (value.preset) {
        mask = getPresetMask(value.preset) ?? 0;
    }


    // Keep creator attribution on the add command and interpret its outcome before returning the form acknowledgement.
    const outcome = await applyEntityAdministrator(entityType, entityId, value.profileId,
        {kind: 'add', mask, createdBy: creator?.userId});
    requireAdministratorOutcome(outcome);
    return 'Admin added';
}

/**
 * Decode a legacy administrator-update form for the supplied resource and Profile identities. Validate optional
 * permission keys/numeric mask with the existing Joi wording and choose numeric mask before keys. An omitted mask
 * stays undefined so the shared command first checks Profile existence, then reports mask-required. Translate those
 * outcomes and retain the Permissions updated acknowledgement; method admission stays with the caller.
 */
export async function updateAdmin(entityType: CombEntityType, entityId: string, profileId: string, body: any) {

    // Validate optional mask/key input while preserving omission for the later Profile-first command.
    const schema = Joi.object({
        perms: Joi.array().items(Joi.string()).optional(),
        mask: Joi.number().integer().min(0).optional(),
    });

    const {value, error} = schema.validate(body, {abortEarly: false, allowUnknown: true});
    if (error) throw new Error(error.details.map(

        /**
         * Retain one Joi detail message in the direct update form's aggregated validation error. Preserve the
         * original message order/content without introducing a new API problem or target lookup.
         */
        d => d.message).join(', '));


    // Preserve omission so the shared command retains its Profile-first missing-mask error order.
    let mask: number | undefined;
    if (typeof value.mask === 'number') mask = value.mask;
    else if (Array.isArray(value.perms)) mask = toMask(value.perms);


    // Delegate the selected mask without opening another transaction or replacing the feature's admission.
    const outcome = await applyEntityAdministrator(entityType, entityId, profileId, {kind: 'update', mask});
    requireAdministratorOutcome(outcome);
    return 'Permissions updated';
}

/**
 * Remove the selected direct-form administrator grant through the shared Profile-first command. Use
 * entityType/entityId/profileId unchanged, translate the existing missing-Profile outcome, and return Admin removed
 * even when no grant row remains. Router/feature admission and the common owner's persistence behavior remain
 * authoritative; this adapter adds no comparison token, transaction or independent permission interpretation.
 */
export async function removeAdmin(entityType: CombEntityType, entityId: string, profileId: string) {

    // Delegate removal before interpreting the direct-form acknowledgement and failure categories.
    const outcome = await applyEntityAdministrator(entityType, entityId, profileId, {kind: 'remove'});
    requireAdministratorOutcome(outcome);
    return 'Admin removed';
}

/**
 * Produce the existing bounded account candidate list for already admitted administrator search callers. Trim q,
 * reject empty/unsupported SQL_ALLOW_LIST input with an empty result, and default limit to 10. Its shared numeric
 * coercion falls back to 10 for nonfinite input and clamps finite values to 1..25 without rounding fractions.
 * Delegate discovery to the DBAL's full-account Profile query, then return only identity/name/username and a masked
 * address or '-'. This helper does not admit the search request, rate-limit it or expose loaded ORM/account records.
 */
export async function searchUsers(q: string, limit = 10): Promise<UserInfo[]> {

    // Preserve trimming, the existing minimum/character rule and bounded limit before SQL.
    const query = String(q || '').trim();
    if (!query || !SQL_ALLOW_LIST.test(query)) return [];
    const rows = await userService.queryUserProfiles(query, coerceLimit(limit, 10, 25));

    // Account candidates retain the legacy masked-mail fallback without exposing full ORM records.
    return rows.map(

        /**
         * Project one discovered Profile into the bounded legacy search result. Prefer account identity over guest
         * fallback for username/address, mask any address and use '-' for missing values. The returned object
         * excludes the loaded account/guest/ORM records and grants no administrator authority.
         */
        profile => {

            // Choose only the address source needed for masked presentation, never returning loaded account records.
            const email = profile.user?.email || profile.guest?.email;
            return {id: profile.id, name: profile.name,
                username: profile.user?.username ?? profile.guest?.username ?? '-',
                email: email ? maskEmail(email) : '-'};
        });
}

/**
 * Adapt the admitted legacy account search into the versioned administrator-choice contract. Use
 * searchUsers(query)'s same validation, bounded lookup and existing masking work, then keep only Profile ID, name
 * and username with the existing false isGuest marker. No address field is returned, and the enclosing feature
 * continues to own method admission and rate limiting rather than deriving authority from these options.
 */
export async function searchEntityProfiles(query: string): Promise<EntityAdministratorProfileOptionsContract> {

    // Retain the established search and masking work; only this shared wire projection removes the unused address.
    return (await searchUsers(query)).map(

        /**
         * Project one safe legacy search candidate into the versioned administrator choice shape. Retain Profile
         * identity/name/username, omit the already masked address, and preserve the existing false guest marker.
         */
        profile => ({profileId: profile.id, name: profile.name,
            username: profile.username, isGuest: false}));
}
