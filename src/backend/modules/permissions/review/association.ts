/**
 * Prepares standalone Event connection and optional inheritance changes for consequence confirmation.
 * The same held relationship planner drives both preview and Save. The shared review projects only what
 * the current viewer can receive and binds the exact intent to fresh consequences. Confirmed writes use
 * the original linkage owner; the optional editor never returns the independently protected Event identity.
 */

import type {EntityManager} from 'typeorm';
import type {PermissionAssociationChange, PermissionAssociationContext, PermissionAssociationOutcome,
    PermissionInheritanceChange, PermissionInheritanceOutcome, PermissionResourceReference, PermissionWriteOptions,
    SessionLike} from '../../../../types/server/PermissionTypes';
import type {PermissionPreparedAssociationEffect, PermissionPreparedLocalSave} from '../../../../types/server/PermissionReviewTypes';
import type {NormalizedPermissionChangeReviewContract, NormalizedPermissionReviewAcknowledgementContract} from '../../../../types/shared/ApiSchemas';
import type {ApiCommandPreparation} from '../../../../types/shared/ApiTypes';

import {contractValidator} from '../../api/contracts';
import {ApiProblem} from '../../api/errors';
import {requireFieldComparison} from '../../api/transport';
import {applyPreparedPermissionAssociation, withPreparedPermissionAssociation, withPreparedPermissionInheritance} from '../../event/linkage';
import {assessPermissionLocalSave} from './assessment';
import {permissionChangeReviewToken} from './commands';
import {projectPermissionLocalChange} from './projection';

/** Assess the qualified standalone draft with its own authority and exact locked sources. */
async function prepareAssociationReview(manager: EntityManager, context: PermissionAssociationContext,
    effect: PermissionPreparedAssociationEffect, captured: PermissionAssociationChange,
    locale?: string): Promise<NormalizedPermissionChangeReviewContract> {

    // The association planner used only its accepted-pair evidence. That evidence carries no Access corpus disclosure.
    const {access: _acceptedPairs, ...authority} = context;
    const plan: PermissionPreparedLocalSave = {resource: context.resource, association: effect, policies: [], groups: []};
    const assessment = await assessPermissionLocalSave(manager, authority, plan, locale);
    const report = await projectPermissionLocalChange(manager, authority, plan, assessment, true);

    // Bind the exact request, including which side initiated unlinking, with the existing review envelope.
    const intent = {resource: context.resource, session: context.session, association: captured, policies: [], groups: []};
    return {...report, prospectiveGroupIds: [], reviewToken: permissionChangeReviewToken(intent, assessment, report)};
}

/** A standalone command has no prospective Groups; admit only the existing issued review acknowledgement shape. */
function associationAcknowledgement(value: NormalizedPermissionReviewAcknowledgementContract): string {
    if (!value?.reviewToken) throw new ApiProblem('PRECONDITION_REQUIRED');
    if (!contractValidator('NormalizedPermissionReviewAcknowledgement')(value) || value.prospectiveGroupIds.length !== 0) {
        throw new ApiProblem('PRECONDITION_FAILED');
    }
    return value.reviewToken;
}

/** Preview the authorized attach, replace or unlink effect without writing. */
export function reviewPermissionAssociation(resource: PermissionResourceReference, input: PermissionAssociationChange,
    session: SessionLike, locale?: string, sessionEntry?: PermissionWriteOptions['session']): Promise<NormalizedPermissionChangeReviewContract> {
    return withPreparedPermissionAssociation(resource, input, session,
        (manager, context, effect, captured) => prepareAssociationReview(manager, context, effect, captured, locale), sessionEntry);
}

/** Require the refreshed review for this same relationship draft and persist it in the original transaction. */
export async function saveReviewedPermissionAssociation(resource: PermissionResourceReference, input: PermissionAssociationChange,
    session: SessionLike, acknowledgement: NormalizedPermissionReviewAcknowledgementContract,
    locale?: string, prepare?: ApiCommandPreparation<PermissionAssociationOutcome>,
    sessionEntry?: PermissionWriteOptions['session']): Promise<PermissionAssociationOutcome> {
    const expected = associationAcknowledgement(acknowledgement);
    return withPreparedPermissionAssociation(resource, input, session, async (manager, context, effect, captured) => {

        // Current consent and the full material review must still match before the original relationship write.
        const current = await prepareAssociationReview(manager, context, effect, captured, locale);
        requireFieldComparison(expected, current.reviewToken, ['material']);
        const result = await applyPreparedPermissionAssociation(manager, context, effect);
        prepare?.(result);
        return result;
    }, sessionEntry);
}

/** Preview the effect of changing accepted pairs using optional-editor authority alone. */
export function reviewPermissionInheritance(resource: PermissionResourceReference, input: PermissionInheritanceChange,
    session: SessionLike, locale?: string, sessionEntry?: PermissionWriteOptions['session']): Promise<NormalizedPermissionChangeReviewContract> {
    return withPreparedPermissionInheritance(resource, input, session,
        (manager, context, effect, captured) => prepareAssociationReview(manager, context, effect, captured, locale), sessionEntry);
}

/** Confirm the exact current optional selection; return only its change flag on the held transaction. */
export async function saveReviewedPermissionInheritance(resource: PermissionResourceReference, input: PermissionInheritanceChange,
    session: SessionLike, acknowledgement: NormalizedPermissionReviewAcknowledgementContract,
    locale?: string, prepare?: ApiCommandPreparation<PermissionInheritanceOutcome>,
    sessionEntry?: PermissionWriteOptions['session']): Promise<PermissionInheritanceOutcome> {
    const expected = associationAcknowledgement(acknowledgement);
    return withPreparedPermissionInheritance(resource, input, session, async (manager, context, effect, captured) => {

        // The selected changes may affect people even if the initiating viewer's effective permission stays the same.
        const current = await prepareAssociationReview(manager, context, effect, captured, locale);
        requireFieldComparison(expected, current.reviewToken, ['material']);
        const {changed} = await applyPreparedPermissionAssociation(manager, context, effect);
        const result = {changed};
        prepare?.(result);
        return result;
    }, sessionEntry);
}
