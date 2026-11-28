/**
 * Bind generic link management and claims to the shared managed-offer and receiving-Profile owners.
 * Secret delivery is private, and validation of successful command responses precedes commit.
 */
import {Router, type Request} from 'express';
import type {PermissionLinkManagementView, PermissionResourceReference} from '../../../../types/server/PermissionTypes';
import type {PermissionLinkGuestRegistrationInputContract} from '../../../../types/shared/ApiSchemas';
import * as links from '../../../controller/entity/permissionLinks';
import {registerGuestWithSession} from '../../../controller/identity/authentication';
import {getIdentityAdmission} from '../../../middleware/identityAdmission';
import {captureApiSessionAdmission, prepareGuestIdentityReplies, requireApiContext} from '../../../modules/api/session';
import {executePreparedJson, prepareValidatedJson, sendPreparedJson, sendValidatedJson, validateOperationRequest} from '../../../modules/api/transport';
import {ApiProblem} from '../../../modules/api/errors';
import {asyncHandler} from '../../../modules/lib/transport/asyncHandler';
import {requestLocale} from '../../../modules/lib/transport/http';
import {requirePermissionLinkGuestEntry} from '../../../modules/permissions/management/linkClaim';

const collection = '/access/:resourceType/:resourceId/links';
const selected = collection + '/:linkId';
const claim = '/permission-links/claim';

/** Use the already validated resource identity for every management operation. */
function resource(req: Request): PermissionResourceReference {
    return {resourceType: req.params.resourceType as PermissionResourceReference['resourceType'],
        resourceId: String(req.params.resourceId)};
}

/** Convert the immutable saved offer to the generated token-free wire representation. */
function offerReply(offer: PermissionLinkManagementView) {
    return {...offer, pairs: offer.pairs.map(pair => ({...pair}))};
}

/** Create the generic link transport consumed at the shared Access boundary. */
export function createPermissionLinksApiRouter(): Router {
    const router = Router();

    /** List only currently manageable offers and the bounded aggregate from the guarded reader. */
    router.get(collection, asyncHandler(async function listOffers(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'listPermissionLinks');
        const page = await links.readPreparedPermissionLinks(resource(req), admission, Number(req.query.offset ?? 0));
        sendValidatedJson(req, res, 'listPermissionLinks', 200, {...page, links: page.links.map(offerReply)});
    }));

    /** Commit a fixed selection only after preparing its token-free receipt. */
    router.post(collection, asyncHandler(async function createOffer(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'createPermissionLink');

        // Prepare the token-free reply before releasing the original write transaction.
        const {prepared} = await executePreparedJson(
            (result: PermissionLinkManagementView) => prepareValidatedJson(req, 'createPermissionLink', 200, offerReply(result)),
            prepare => links.createPreparedPermissionLink(resource(req), admission, req.body, prepare));
        if (!prepared) throw new ApiProblem('INTERNAL_ERROR');
        sendPreparedJson(req, res, prepared);
    }));

    /** Update only submitted offer metadata under the original comparison and actor admission. */
    router.patch(selected, asyncHandler(async function editOffer(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'editPermissionLink');

        // A reply invalid for this operation must roll back the metadata change.
        const {prepared} = await executePreparedJson(
            (result: PermissionLinkManagementView) => prepareValidatedJson(req, 'editPermissionLink', 200, offerReply(result)),
            prepare => links.editPreparedPermissionLink(resource(req), admission, String(req.params.linkId), req.body, prepare));
        if (!prepared) throw new ApiProblem('INTERNAL_ERROR');
        sendPreparedJson(req, res, prepared);
    }));

    /** Deliver the irreversible discontinuation receipt under the same confirmed offer identity. */
    router.delete(selected, asyncHandler(async function discontinueOffer(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'discontinuePermissionLink');

        // Validate against the supplied offer under its guarded discontinuation transaction.
        const {prepared} = await executePreparedJson(
            (result: PermissionLinkManagementView) => prepareValidatedJson(req, 'discontinuePermissionLink', 200, offerReply(result)),
            prepare => links.discontinuePreparedPermissionLink(resource(req), admission, String(req.params.linkId), req.body, prepare));
        if (!prepared) throw new ApiProblem('INTERNAL_ERROR');
        sendPreparedJson(req, res, prepared);
    }));

    /** Return the bearer only through the private response after fresh per-pair authorization. */
    router.post(selected + '/copy', asyncHandler(async function copyOffer(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'copyPermissionLink');
        const token = await links.copyPreparedPermissionLink(resource(req), admission, String(req.params.linkId));
        sendValidatedJson(req, res, 'copyPermissionLink', 200, {token});
    }));

    /** Admit a guest against a private offer and commit identity before any separate claim review. */
    router.post('/permission-links/guest', asyncHandler(async function registerClaimGuest(req, res) {
        const actor = await requireApiContext(req, res);
        const operation = 'createPermissionLinkClaimGuest';
        validateOperationRequest(req, operation);
        if (actor.auth || actor.profile) throw new ApiProblem('FORBIDDEN');
        const {token, identity} = req.body as PermissionLinkGuestRegistrationInputContract;

        // Use the same shared visitor budget as other Guest routes. The link check returns no private source facts.
        const admission = getIdentityAdmission();
        await admission.guestCreation(req, res);
        await requirePermissionLinkGuestEntry(token);
        if (identity.email) await admission.mail(req, res, identity.email);

        // The existing identity owner captures the guest, Profile, Session and delivery variants atomically.
        // Its guest login receipt and mail never receive the permission offer or a claim return address.
        const result = await registerGuestWithSession(identity.username, identity.email ?? undefined, req, {
            frontend: true,
            context: actor.context,
            prepareResult: (staged, personalLink) => prepareGuestIdentityReplies(req, staged, personalLink, operation),
        });
        req.session = result.session;
        sendPreparedJson(req, res, result.result);
    }));

    /** Preview a body-only credential for the current receiving Profile without consuming the offer. */
    router.post(claim, asyncHandler(async function previewClaim(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'previewPermissionLink');
        const report = await links.previewPreparedPermissionLinkClaim(req.body.token, admission, requestLocale(req));
        sendValidatedJson(req, res, 'previewPermissionLink', 200, report);
    }));

    /** Commit current receiving-Profile settings and finite use through the guarded claim writer. */
    router.patch(claim, asyncHandler(async function confirmClaim(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, 'claimPermissionLink');
        const {token, reviewToken} = req.body;

        // Validate while the receiving Profile's grant, offer count and Session value can still roll back.
        const {prepared} = await executePreparedJson(
            (result: Awaited<ReturnType<typeof links.confirmPreparedPermissionLinkClaim>>) => prepareValidatedJson(req, 'claimPermissionLink', 200, result),
            prepare => links.confirmPreparedPermissionLinkClaim(token, admission, {reviewToken}, requestLocale(req), prepare));
        if (!prepared) throw new ApiProblem('INTERNAL_ERROR');
        sendPreparedJson(req, res, prepared);
    }));
    return router;
}
