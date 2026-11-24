/**
 * Prepares normalized Activity shared-text authoring with independent information, structure and content authority.
 * Existing Activity admission supplies one current Session/actor/Event/graph manager; exact text rows lock after
 * that graph. Current field comparisons precede the shared feature writer, omitted content preserves its actual
 * nullable column and receipt preparation remains precommit. Legacy text routes keep their existing wire/defaults.
 */

import type {ActivityTextFieldInputContract, MutationResultContract, NormalizedActivityTextPatchContract} from '../../../../types/shared/ApiSchemas';
import type {ApiCommandPreparation} from '../../../../types/shared/ApiTypes';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {PermissionActivityTextBaseline} from '../../../../types/server/ActivityTypes';
import type {PermissionReadContext} from '../../../../types/server/PermissionTypes';
import type {ActivityPlanTextField} from '../../database/entities/activity/ActivityPlanTextField';

import {isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {ApiProblem} from '../../api/errors';
import {contractValidator} from '../../api/contracts';
import {comparisonToken, requireFieldComparison} from '../../api/transport';
import {getLockedActivityPlanTextField} from '../../database/services/ActivityService';
import {APIError} from '../../lib/errors';
import {permissionOperationAllowed} from '../../permissions/reading/reading';
import {createTextField, deleteTextField, updateTextField} from '../participation/text';
import {withPermissionActivityAction} from './authority';

/**
 * Project only independently editable current field values after actual scoped shared-text admission.
 * Manage permits the title and Edit permits existing contents; both retain required ordinary/shared-text
 * Reads through the catalogue. The content baseline uses its existing displayed empty value for null,
 * while omission in the writer preserves the physical column independently of this projection.
 */
function textEditValues(read: PermissionReadContext, field: Pick<ActivityPlanTextField, 'title' | 'text'>): NormalizedActivityTextPatchContract {
    return {...(permissionOperationAllowed(read, 'activity.sharedText.manage') ? {title: field.title} : {}),
        ...(permissionOperationAllowed(read, 'activity.sharedText.edit') ? {text: field.text ?? ''} : {})};
}

/** Use one comparison for the admitted page controls and guarded field writers. */
export function permissionActivityTextActions(read: PermissionReadContext,
    field: Pick<ActivityPlanTextField, 'id' | 'title' | 'text'>, session: Parameters<typeof comparisonToken>[2]) {
    const values = textEditValues(read, field);
    const editTitle = Object.hasOwn(values, 'title');
    const editText = Object.hasOwn(values, 'text');
    return {values, capabilities: {edit: editTitle || editText, editTitle, editText, delete: editTitle},
        editToken: comparisonToken('activity-text', uuidKey(field.id), session, values)};
}

/** Verify the actual parent before constructing editable or comparison evidence. */
function requireTextSource(read: PermissionReadContext, field: ActivityPlanTextField): void {
    if (!isUuidIdentity(field.id) || !sameUuid(field.entityId, read.resource.resourceId)) throw new APIError('Activity text source unavailable', {}, 503);
}

/**
 * Read this current actor's editable title/content baseline after ordinary and independent shared-text Read.
 * Capture the field identity before waiting, lock only its actual parent scope and expose no broader plan
 * or participant context. No editable fields means denial; the existing activity-text comparison grants
 * no future write authority and each mutation rechecks its submitted fields under current locks.
 */
export function readPermissionActivityTextBaseline(planId: string, fieldId: string,
    evidence: ApiSessionAdmissionEvidence): Promise<PermissionActivityTextBaseline> {
    if (!isUuidIdentity(fieldId)) throw new ApiProblem('VALIDATION_FAILED');
    const fieldKey = uuidKey(fieldId);
    return withPermissionActivityAction(planId, evidence,

    /** Select one actual admitted text row and its finite current edit values on this held manager. */
    async function readText(manager, context) {
        if (!permissionOperationAllowed(context.read, 'activity.sharedText.read')) throw new ApiProblem('FORBIDDEN');
        const field = await getLockedActivityPlanTextField(manager, context.plan.id, fieldKey);
        if (!field) throw new ApiProblem('NOT_FOUND');
        requireTextSource(context.read, field);
        const {values, editToken} = permissionActivityTextActions(context.read, field, context.session);
        const editableFields = Object.keys(values) as PermissionActivityTextBaseline['editableFields'];
        if (!editableFields.length) throw new ApiProblem('FORBIDDEN');
        return {values, editableFields, editToken};
    });
}

/**
 * Create a complete supported shared-text field through current structure management and independent information Read.
 * Initial contents belong to this creation payload, independently of editing existing contents later. Clone
 * generated scalars before waiting, reuse original length/trim/default validation and create-only persistence,
 * then prepare the invariant acknowledgement while the same Activity transaction can still roll back.
 */
export function createPermissionActivityTextField(planId: string, input: ActivityTextFieldInputContract,
    evidence: ApiSessionAdmissionEvidence, prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    const fields = {...input};
    if (!contractValidator('ActivityTextFieldInput')(fields)) throw new ApiProblem('VALIDATION_FAILED');
    return withPermissionActivityAction(planId, evidence,

    /** Admit complete initial contents through Manage rather than borrowing later existing-content Edit. */
    async function createText(manager, context) {
        if (!permissionOperationAllowed(context.read, 'activity.sharedText.manage')) throw new ApiProblem('FORBIDDEN');
        await createTextField(context.plan.id, fields, manager);
        const result = {changed: true};
        prepare?.(result);
        return result;
    });
}

/**
 * Save one nonempty sparse text patch only when every submitted component has current independent authority.
 * Capture the closed request before waiting, require both Reads before lookup and lock the actual field.
 * Compare submitted title/content only, then inject the current title decision into the same feature writer.
 * Omitted content remains undefined through DBAL so even physical null is preserved without demanding Edit.
 * The complete patch and optional receipt preparation share the existing Activity transaction.
 */
export function patchPermissionActivityTextField(planId: string, fieldId: string, input: NormalizedActivityTextPatchContract,
    editToken: string | undefined, evidence: ApiSessionAdmissionEvidence,
    prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    const fields = {...input};
    if (!isUuidIdentity(fieldId) || !contractValidator('NormalizedActivityTextPatch')(fields)) throw new ApiProblem('VALIDATION_FAILED');
    const fieldKey = uuidKey(fieldId);
    return withPermissionActivityAction(planId, evidence,

    /** Compare and authorize the whole sparse request before calling the actual shared business writer. */
    async function saveText(manager, context) {
        if (!permissionOperationAllowed(context.read, 'activity.sharedText.read')) throw new ApiProblem('FORBIDDEN');
        const field = await getLockedActivityPlanTextField(manager, context.plan.id, fieldKey);
        if (!field) throw new ApiProblem('NOT_FOUND');
        requireTextSource(context.read, field);
        const {values, editToken: currentToken} = permissionActivityTextActions(context.read, field, context.session);
        if (Object.keys(fields).some(key => !Object.hasOwn(values, key))) throw new ApiProblem('FORBIDDEN');
        requireFieldComparison(editToken, currentToken, Object.keys(fields));
        await updateTextField(context.plan.id, field.id, fields, undefined,
            {manager, field, allowTitle: permissionOperationAllowed(context.read, 'activity.sharedText.manage')});
        const result = {changed: true};
        prepare?.(result);
        return result;
    });
}

/**
 * Remove one actual shared-text field after current ordinary/shared-text Read and structure management.
 * Capture identity before waiting and lock its exact plan scope before the existing deletion feature.
 * The native field lifetime remains unchanged and receipt preparation precedes this transaction's commit.
 */
export function deletePermissionActivityTextField(planId: string, fieldId: string, evidence: ApiSessionAdmissionEvidence,
    prepare?: ApiCommandPreparation<MutationResultContract>, editToken?: string): Promise<MutationResultContract> {
    if (!isUuidIdentity(fieldId)) throw new ApiProblem('VALIDATION_FAILED');
    const fieldKey = uuidKey(fieldId);
    return withPermissionActivityAction(planId, evidence,

    /** Require the field's independent Manage route before selecting or deleting it. */
    async function removeText(manager, context) {
        if (!permissionOperationAllowed(context.read, 'activity.sharedText.manage')) throw new ApiProblem('FORBIDDEN');
        const field = await getLockedActivityPlanTextField(manager, context.plan.id, fieldKey);
        if (!field) throw new ApiProblem('NOT_FOUND');
        requireTextSource(context.read, field);
        if (editToken !== undefined) {
            const {values, editToken: currentToken} = permissionActivityTextActions(context.read, field, context.session);
            requireFieldComparison(editToken, currentToken, Object.keys(values));
        }
        await deleteTextField(context.plan.id, field.id, {manager, field});
        const result = {changed: true};
        prepare?.(result);
        return result;
    });
}
