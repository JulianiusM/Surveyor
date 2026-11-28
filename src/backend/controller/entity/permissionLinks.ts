/**
 * Adapts prepared generic-link wire contracts to the single current qualified management owner.
 * Mutations validate their actual result inside its held transaction. Copy remains a fresh qualified
 * secret read for the transport's immediate delivery. The claim service has its own receiving-Profile entry.
 */

import type {ApiCommandPreparation} from '../../../types/shared/ApiTypes';
import type {ApiSessionAdmissionEvidence} from '../../../types/server/ApiServerTypes';
import type {NormalizedPermissionLinkCreateContract, NormalizedPermissionLinkPatchContract,
    NormalizedPermissionLinkDiscontinueContract, NormalizedPermissionLinkClaimConfirmationContract,
    NormalizedPermissionLinkClaimPreviewContract, NormalizedPermissionLinkClaimResultContract} from '../../../types/shared/ApiSchemas';
import type {PermissionLinkManagementView, PermissionLinkPage, PermissionResourceReference, PermissionPair} from '../../../types/server/PermissionTypes';
import {contractValidator} from '../../modules/api/contracts';
import {createManagedPermissionLink, listManagedPermissionLinks, copyManagedPermissionLink,
    editManagedPermissionLink, discontinueManagedPermissionLink} from '../../modules/permissions/management/links';
import {assertPermissionPairs} from '../../modules/permissions/evaluation/resolution';
import {confirmPermissionLinkClaim, previewPermissionLinkClaim} from '../../modules/permissions/management/linkClaim';
import {capturePermissionCommandAdmission} from '../../modules/permissions/management/administration';

/** Decode a validated optional instant without converting omission into a request to clear expiry. */
function expiry(value: string | null | undefined): Date | null | undefined {
    if (value === undefined || value === null) return value;
    const instant = new Date(value);
    if (!Number.isFinite(instant.getTime())) throw new TypeError('Invalid permission link expiry');
    return instant;
}

/** Validate and prepare the actual token-free result while the original command can still roll back. */
function prepareView(prepare?: ApiCommandPreparation<PermissionLinkManagementView>): ApiCommandPreparation<PermissionLinkManagementView> {
    return result => {
        if (!contractValidator('NormalizedPermissionLinkView')(result)) throw new Error('Invalid permission link result');
        prepare?.(result);
    };
}

/** Read only the qualified page; hidden definitions never enter the controller's projection. */
export async function readPreparedPermissionLinks(resource: PermissionResourceReference, admission: ApiSessionAdmissionEvidence,
    offset = 0, limit = 20): Promise<PermissionLinkPage> {
    const result = await listManagedPermissionLinks({resource, ...capturePermissionCommandAdmission(admission), offset, limit});
    if (!contractValidator('NormalizedPermissionLinkPage')(result)) throw new Error('Invalid permission link page');
    return result;
}

/** Delegate immutable selection creation with the existing one-use/no-expiry omitted defaults. */
export function createPreparedPermissionLink(resource: PermissionResourceReference, admission: ApiSessionAdmissionEvidence,
    input: NormalizedPermissionLinkCreateContract, prepare?: ApiCommandPreparation<PermissionLinkManagementView>): Promise<PermissionLinkManagementView> {
    if (!contractValidator('NormalizedPermissionLinkCreate')(input)) throw new TypeError('Invalid permission link creation');
    const pairs = input.pairs.map(pair => ({...pair}));
    assertPermissionPairs(resource.resourceType, pairs as readonly PermissionPair[]);
    return createManagedPermissionLink({resource, ...capturePermissionCommandAdmission(admission), pairs: pairs as PermissionPair[],
        remainingUses: input.remainingUses, expiresAt: expiry(input.expiresAt), prepare: prepareView(prepare)});
}

/** Preserve sparse expiry-only intent and current remaining uses through the actual field-comparison owner. */
export function editPreparedPermissionLink(resource: PermissionResourceReference, admission: ApiSessionAdmissionEvidence, linkId: string,
    input: NormalizedPermissionLinkPatchContract, prepare?: ApiCommandPreparation<PermissionLinkManagementView>): Promise<PermissionLinkManagementView> {
    if (!contractValidator('NormalizedPermissionLinkPatch')(input)) throw new TypeError('Invalid permission link patch');
    return editManagedPermissionLink({resource, ...capturePermissionCommandAdmission(admission), linkId, editToken: input.editToken,
        remainingUses: input.remainingUses, expiresAt: expiry(input.expiresAt), prepare: prepareView(prepare)});
}

/** Discontinuation is one-way; receipt preparation failure remains in its rollback boundary. */
export function discontinuePreparedPermissionLink(resource: PermissionResourceReference, admission: ApiSessionAdmissionEvidence, linkId: string,
    input: NormalizedPermissionLinkDiscontinueContract, prepare?: ApiCommandPreparation<PermissionLinkManagementView>): Promise<PermissionLinkManagementView> {
    if (!contractValidator('NormalizedPermissionLinkDiscontinue')(input)) throw new TypeError('Invalid permission link discontinuation');
    return discontinueManagedPermissionLink({resource, ...capturePermissionCommandAdmission(admission), linkId,
        editToken: input.editToken, prepare: prepareView(prepare)});
}

/** Return a freshly qualified opaque secret only to the actual transport delivery owner; Copy consumes no use. */
export function copyPreparedPermissionLink(resource: PermissionResourceReference, admission: ApiSessionAdmissionEvidence, linkId: string): Promise<string> {
    return copyManagedPermissionLink({resource, ...capturePermissionCommandAdmission(admission), linkId});
}

/** Return only the receiving Profile, offered settings and currently admitted review consequences. */
export async function previewPreparedPermissionLinkClaim(token: string, admission: ApiSessionAdmissionEvidence,
    locale?: string): Promise<NormalizedPermissionLinkClaimPreviewContract> {
    const result = await previewPermissionLinkClaim(token, admission, locale);
    if (!contractValidator('NormalizedPermissionLinkClaimPreview')(result)) throw new Error('Invalid permission link preview');
    return result;
}

/** Validate the exact confirmation and prepare the result while policy and budget can still roll back together. */
export function confirmPreparedPermissionLinkClaim(token: string, admission: ApiSessionAdmissionEvidence,
    input: NormalizedPermissionLinkClaimConfirmationContract, locale?: string,
    prepare?: ApiCommandPreparation<NormalizedPermissionLinkClaimResultContract>): Promise<NormalizedPermissionLinkClaimResultContract> {
    if (!contractValidator('NormalizedPermissionLinkClaimConfirmation')(input)) throw new TypeError('Invalid permission link confirmation');
    return confirmPermissionLinkClaim(token, admission, input.reviewToken, locale, result => {
        if (!contractValidator('NormalizedPermissionLinkClaimResult')(result)) throw new Error('Invalid permission link claim result');
        prepare?.(result);
    });
}
