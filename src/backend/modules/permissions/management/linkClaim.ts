/**
 * Previews and confirms a fixed bearer offer on the existing controlled-Profile and resource transaction.
 * Both paths use the same private effect plan and consequences. Confirmation installs ordinary personal Allows
 * and consumes a finite use atomically, with no issuer lookup, activation or claim history.
 */
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {ApiCommandPreparation} from '../../../../types/shared/ApiTypes';
import type {EntityManager} from 'typeorm';
import type {PermissionCell, PermissionResourceReference} from '../../../../types/server/PermissionTypes';
import type {PermissionLinkClaimAction} from '../../../../types/server/PermissionReviewTypes';
import type {NormalizedPermissionLinkClaimPreviewContract, NormalizedPermissionLinkClaimResultContract} from '../../../../types/shared/ApiSchemas';
import {getProfilesByIds, readLockedPermissionLinkConfirmation, replaceLockedPermissionLinkConfirmation} from '../../database/services/UserService';
import {discoverPermissionLinkResource, readCurrentPermissionLinkOffer, decrementPermissionLink} from '../../database/services/permissions/PermissionStorageService';
import {readPermissionPolicyForWrite} from '../../database/services/permissions/EntityAdminService';
import {withLockedRootReference} from '../../database/services/EntityLifecycleService';
import {requireLockedApiSessionGeneration} from '../../api/session';
import {requireFieldComparison} from '../../api/transport';
import {captureFrontendSessionIdentity} from '../../lib/identity/frontendSession';
import {APIError} from '../../lib/errors';
import {PERMISSION_MAX_COMPILED_BYTES, readCanonicalPolicy} from '../evaluation/compilation';
import {samePermissionPair} from '../evaluation/resolution';
import {assessPermissionLocalSave} from '../review/assessment';
import {permissionChangeReviewToken} from '../review/commands';
import {projectPermissionLocalChange} from '../review/projection';
import {capturePermissionAdministrationSession, withPermissionAuthority} from './administration';
import {applyPreparedPermissionLocalSave} from './commands';
import {activePermissionLinkSelection} from './links';
import {preparePermissionPolicyStore} from './planning';

/** Use one credential failure regardless of the reason a well-formed token is no longer usable. */
function unavailable(): APIError {
    return new APIError('Permission link unavailable', {}, 404);
}

/** Resolve an exact private offer to its current resource before entering its root and offer locks. */
async function resolveOfferResource(token: string): Promise<PermissionResourceReference> {
    if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) throw unavailable();
    const resource = await discoverPermissionLinkResource(token);
    if (!resource) throw unavailable();
    return resource;
}

/** Require the current fixed offer and usable pair selection independently of any recipient or issuer. */
async function readUsableOffer(manager: EntityManager, resource: PermissionResourceReference, token: string) {
    const offer = await readCurrentPermissionLinkOffer(manager, resource, token);
    if (!offer) throw unavailable();

    // Interpret the stored selection and all expiry/budget states through the shared active-link owner.
    const pairs = activePermissionLinkSelection(resource.resourceType, offer);
    const expiresAt = offer.expiresAt?.getTime() ?? Infinity;
    if (!pairs.length || offer.revoked || offer.remainingUses === 0 || expiresAt <= Date.now()) throw unavailable();
    return {offer, pairs, expiresAt};
}

/** Admit the offer's Guest entry without exposing source facts or claiming any pair or use. */
export async function requirePermissionLinkGuestEntry(token: string): Promise<void> {
    const resource = await resolveOfferResource(token);

    // Complete this short source check before the independent Guest identity transaction starts.
    // The later preview and claim recheck availability under the receiving Profile's own admission.
    await withLockedRootReference({type: resource.resourceType, id: resource.resourceId}, async function checkOffer(manager, root) {
        if (!root) throw unavailable();
        await readUsableOffer(manager, resource, token);
    });
}

/** Prepare the same current Profile, fixed selection and review evidence before preview or persistence. */
async function withClaim<Result>(token: string, input: ApiSessionAdmissionEvidence, locale: string | undefined,
    action: PermissionLinkClaimAction<Result>): Promise<Result> {
    const evidence = Object.freeze({...input, identity: captureFrontendSessionIdentity(input.identity)});
    const session = capturePermissionAdministrationSession(evidence.identity);
    const resource = await resolveOfferResource(token);
    let confirmation: string | null = null;

    return withPermissionAuthority(resource, session, [], async (manager, context) => {

        // Re-read the exact secret after identity and root locks. Check only current offer validity and applicable pairs.
        const {offer, pairs, expiresAt} = await readUsableOffer(manager, context.resource, token);

        // The offer authorizes only the controlled receiver's exact Inherit-to-Allow changes.
        const profileId = context.recipient.profileId!;
        const [profile] = await getProfilesByIds([profileId], manager);
        if (!profile) throw new APIError('Receiving Profile unavailable', {}, 503);
        const receivingProfile = {id: profile.id, name: profile.name};
        const target = {kind: 'personal' as const, profileId: receivingProfile.id};
        const existing = await readPermissionPolicyForWrite(manager, context.resource, target, PERMISSION_MAX_COMPILED_BYTES);
        const current = existing ? readCanonicalPolicy(context.resource.resourceType, existing.canonical).cells : [];
        const selectedSettings: PermissionCell[] = pairs.map(pair => ({...pair,
            value: current.find(cell => samePermissionPair(cell, pair))?.value ?? 'inherit'}));
        const changes = selectedSettings.filter(cell => cell.value === 'inherit').map(cell => ({...cell, value: 'allow' as const}));
        const policies = changes.length ? [preparePermissionPolicyStore(context, target, current, changes, existing?.parent ?? null)] : [];
        const plan = {resource: context.resource, policies, groups: []};

        // Only this Profile can be affected. Project every affected contribution through current receiver visibility.
        const assessment = changes.length ? await assessPermissionLocalSave(manager, context, plan, locale, profileId) : {scope: [], subjects: []};
        const consequences = changes.length ? await projectPermissionLocalChange(manager, context, plan, assessment)
            : {status: 'no-affected-contributions' as const, disclosure: 'complete' as const, accessChanges: [], contributions: [], warnings: []};
        const reviewToken = permissionChangeReviewToken({resource: context.resource, session, policies: [], groups: []},
            assessment, consequences, {offerId: offer.id, receivingProfile, selectedSettings,
                sessionId: evidence.sessionId, generation: evidence.identity, confirmation});
        if (expiresAt <= Date.now()) throw unavailable();
        return action(manager, plan, {receivingProfile, selectedSettings, consequences, reviewToken}, offer.id);
    }, {session: {id: evidence.sessionId, validate: async (_stored, manager) => {
        await requireLockedApiSessionGeneration(manager, evidence);
        confirmation = await readLockedPermissionLinkConfirmation(manager, evidence.sessionId);
    }}});
}

/** Preview the offered settings and admitted consequences before the receiver deliberately confirms them. */
export function previewPermissionLinkClaim(token: string, admission: ApiSessionAdmissionEvidence,
    locale?: string): Promise<NormalizedPermissionLinkClaimPreviewContract> {
    return withClaim(token, admission, locale, async (_manager, _plan, preview) => preview);
}

/** Re-check current control and material evidence, then persist the reviewed changes and use together. */
export function confirmPermissionLinkClaim(token: string, admission: ApiSessionAdmissionEvidence, reviewToken: string, locale?: string,
    prepare?: ApiCommandPreparation<NormalizedPermissionLinkClaimResultContract>): Promise<NormalizedPermissionLinkClaimResultContract> {
    const sessionId = admission.sessionId;
    return withClaim(token, admission, locale, async (manager, plan, preview, offerId) => {
        requireFieldComparison(reviewToken, preview.reviewToken, ['material']);

        // A true no-op writes neither a policy nor a use. Successful confirmation still consumes its review.
        if (plan.policies.length) {
            await applyPreparedPermissionLocalSave(manager, plan);
            if (!await decrementPermissionLink(manager, plan.resource, offerId)) throw unavailable();
        }
        const pairsWith = (value: PermissionCell['value']) => preview.selectedSettings
            .filter(cell => cell.value === value).map(({capability, responsibility}) => ({capability, responsibility}));
        const result = {applied: pairsWith('inherit'), protectedDenials: pairsWith('deny')};
        await replaceLockedPermissionLinkConfirmation(manager, sessionId);
        prepare?.(result);
        return result;
    });
}
