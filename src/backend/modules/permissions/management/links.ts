/**
 * Owns fresh generic permission-link creation, manageable listing, Copy and metadata/discontinuation.
 * The existing administration entry supplies current actor control, complete permission evidence and
 * the held identity/root transaction. Every selected grant requires current Use and its declared
 * delegation; creator identity never substitutes for authority. Fixed definitions and secrets remain
 * with the concrete storage owner. Claim preview and confirmation consume the same stored selection.
 */

import type {
    PermissionAuthorityContext, PermissionLinkCreateRequest, PermissionLinkEditRequest,
    PermissionLinkListRequest, PermissionLinkManagementView, PermissionLinkPage, PermissionLinkSelection,
    PermissionPair, PermissionResourceType, PermissionStoredLink,
} from '../../../../types/server/PermissionTypes';

import {comparisonToken, requireFieldComparison} from '../../api/transport';
import {contractValidator} from '../../api/contracts';
import {APIError} from '../../lib/errors';
import {canonicalUuid, uuidKey} from '../../../../common/lib/uuid';
import {assertPermissionPairs} from '../evaluation/resolution';
import {getPermissionPairs, PERMISSION_CATALOGUE, readStoredPermissionPairs} from '../catalogue/catalogue';
import * as storage from '../../database/services/permissions/PermissionStorageService';
import {PermissionStorageScopeError} from '../../database/errors';
import {
    capturePermissionAdministrationSession, permissionCellsAllowed, qualifiesPermissionInspection,
    requirePermissionCellAuthority, withPermissionAuthority,
} from './administration';

/**
 * Validate current fixed-selection facts without rewriting retired definitions or treating defects as absence.
 * Recognized retired pairs are ignored for current applicability; callers handle an inactive offer without
 * a vacuous authority check. Validate metadata even for a row later hidden from a partial manager.
 * Issuer attribution has no effect on which pairs can be offered or applied.
 */
export function activePermissionLinkSelection(type: PermissionResourceType, link: PermissionStoredLink): readonly PermissionPair[] {
    try {
        canonicalUuid(link.id);
        canonicalUuid(link.issuerProfileId);
        if (typeof link.revoked !== 'boolean' || link.remainingUses !== null
            && (!Number.isSafeInteger(link.remainingUses) || link.remainingUses < 0)
            || link.expiresAt !== null && (!(link.expiresAt instanceof Date) || !Number.isFinite(link.expiresAt.getTime()))) {
            throw new TypeError('Invalid stored link metadata');
        }
        const pairs = readStoredPermissionPairs(type, link.pairs);
        if (!link.pairs.length) throw new TypeError('Link has no fixed selection');
        return pairs;
    } catch (error) {
        throw new APIError('Permission link source unavailable', {}, 503, {cause: error});
    }
}

/**
 * Produce a token-free view and private field comparisons for one already qualified current link.
 * The fixed definition uses the existing hashed comparison rather than exposing issuer evidence in the view. Separate
 * metadata fields allow an expiry-only edit to retain a concurrently changed remaining budget.
 */
function managementView(context: PermissionAuthorityContext, link: PermissionStoredLink): PermissionLinkManagementView {
    const expiresAt = link.expiresAt?.toISOString() ?? null;
    const pairs = link.pairs.map(pair => ({...pair})).sort((left, right) => left.capability < right.capability ? -1
        : left.capability > right.capability ? 1 : left.responsibility < right.responsibility ? -1
            : left.responsibility > right.responsibility ? 1 : 0);
    return {id: link.id, pairs: link.pairs.map(pair => ({...pair})), remainingUses: link.remainingUses,
        expiresAt, revoked: link.revoked,
        editToken: comparisonToken(`permission-link-${context.resource.resourceType}`, uuidKey(context.resource.resourceId), context.session, {
            definition: {id: uuidKey(link.id), issuer: uuidKey(link.issuerProfileId), pairs},
            remainingUses: link.remainingUses, expiresAt, revoked: link.revoked,
        })};
}

/**
 * Capture optional use/expiry values before transaction admission can wait and validate their actual types.
 * Omitted fields remain omitted; null deliberately means Unlimited or no expiry. Clone Date values so
 * a mutable caller cannot change the submitted instant while identity/source locks are being acquired.
 */
function captureMetadata(input: Pick<PermissionLinkCreateRequest, 'remainingUses' | 'expiresAt'>) {
    if (input.remainingUses !== undefined && !contractValidator('NormalizedPermissionLinkBudget')(input.remainingUses)) {
        throw new TypeError('Invalid remaining uses');
    }
    if (input.expiresAt !== undefined && input.expiresAt !== null
        && (!(input.expiresAt instanceof Date) || !Number.isFinite(input.expiresAt.getTime()))) throw new TypeError('Invalid link expiry');
    return {...(input.remainingUses !== undefined ? {remainingUses: input.remainingUses} : {}),
        ...(input.expiresAt !== undefined ? {expiresAt: input.expiresAt === null ? null : new Date(input.expiresAt.getTime())} : {})};
}

/**
 * Create one nonempty fixed offer using the acting Profile as issuer and its current full grant authority.
 * Capture resource/session/pairs/metadata before the first await, then persist on the existing coordinated
 * manager. Return only a manageable baseline; optional synchronous reply preparation can still roll
 * back its creation. Secret Copy is a separate fresh qualified operation.
 */
export function createManagedPermissionLink(input: PermissionLinkCreateRequest): Promise<PermissionLinkManagementView> {
    const resource = storage.normalizePermissionResource(input.resource);
    const session = capturePermissionAdministrationSession(input.session);

    // Match the stored pair shape before calculating the new definition's comparison token.
    const pairs = input.pairs.map(({capability, responsibility}) => ({capability, responsibility}));
    assertPermissionPairs(resource.resourceType, pairs);
    if (!pairs.length) throw new TypeError('A permission link requires a nonempty selection');
    const metadata = captureMetadata(input);
    const prepare = input.prepare;
    return withPermissionAuthority(resource, session, [], async (manager, context) => {

        // Only current authority qualifies the immutable definition, independently of any future recipient setting.
        requirePermissionCellAuthority(context.authority, pairs);
        const link = await storage.createPermissionLink(manager, {...metadata, resource: context.resource,
            issuerProfileId: context.recipient.profileId!, pairs});
        const result = managementView(context, {...link, pairs});
        prepare?.(result);
        return result;
    }, {session: input.sessionEntry});
}

/**
 * List manageable links after current Access qualification and before presentation sorting/pagination.
 * Validate complete source rows first, then filter by the same full-pair rule used for Copy/edits.
 * The separately authorized hidden aggregate reveals only a total; no hidden identity or metadata enters
 * the output or a page boundary. Pagination limits output size, never resource storage capacity.
 */
export function listManagedPermissionLinks(input: PermissionLinkListRequest): Promise<PermissionLinkPage> {
    const offset = input.offset ?? 0;
    const limit = input.limit ?? 20;
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
        throw new TypeError('Invalid permission link pagination');
    }
    return withPermissionAuthority(input.resource, input.session, [], async (manager, context) => {
        if (!qualifiesPermissionInspection(context.authority)) throw new APIError('Permission link inspection not allowed', {}, 403);
        const type = context.resource.resourceType;
        const applicable = getPermissionPairs(type);
        const permitted = applicable.filter(pair => permissionCellsAllowed(context.authority, [pair]));
        const retired = PERMISSION_CATALOGUE.allocatedPairs.filter(pair => pair.retired);

        // Supply the exact tuple sets to storage before it counts or pages. Revalidate each hydrated definition.
        try {
            const page = await storage.readCurrentPermissionLinkPage(manager, context.resource, {applicable, permitted, retired, offset, limit});
            return {...page, links: page.links.map(link => {
                const pairs = activePermissionLinkSelection(type, link);
                if (!pairs.length || !permissionCellsAllowed(context.authority, pairs)) throw new PermissionStorageScopeError();
                return managementView(context, link);
            })};
        } catch (error) {
            if (error instanceof PermissionStorageScopeError) throw new APIError('Permission link source unavailable', {}, 503, {cause: error});
            throw error;
        }
    }, {session: input.sessionEntry});
}

/**
 * Read a selected link under the existing resource transaction and require current complete grant authority.
 * A different root's ID is never a valid selector; source validation precedes the authority decision.
 * The caller owns the resulting operation, and no token is loaded by this metadata/authority helper.
 */
async function selectedLink(manager: Parameters<typeof storage.readCurrentPermissionLink>[0],
    context: PermissionAuthorityContext, linkId: string): Promise<PermissionStoredLink> {
    const link = await storage.readCurrentPermissionLink(manager, context.resource, linkId);
    if (!link) throw new APIError('Permission link not found', {}, 404);
    const pairs = activePermissionLinkSelection(context.resource.resourceType, link);
    if (!pairs.length || !permissionCellsAllowed(context.authority, pairs)) throw new APIError('Permission link not found', {}, 404);
    return link;
}

/**
 * Retrieve one token only after fresh full-selection authority, independently of previously displayed controls.
 * Capture the exact link UUID before admission, load metadata/authority on the held manager, then request
 * its secret through the separate storage query. Copy consumes no use and changes no issuer or validity.
 */
export function copyManagedPermissionLink(input: PermissionLinkSelection): Promise<string> {
    const linkId = canonicalUuid(input.linkId);
    return withPermissionAuthority(input.resource, input.session, [], async (manager, context) => {
        const link = await selectedLink(manager, context, linkId);
        const token = await storage.readCurrentPermissionLinkToken(manager, context.resource, link.id);
        if (token === null) throw new APIError('Permission link source unavailable', {}, 503);
        return token;
    }, {session: input.sessionEntry});
}

/**
 * Change explicitly submitted budget/expiry fields using current values and the qualified baseline.
 * An expiry-only edit compares no budget and preserves its latest value. Fixed selection, issuer and
 * revocation cannot be edited. Return and synchronously prepare the refreshed baseline inside the same
 * rollback-capable transaction, before any transport can reject an already committed mutation.
 */
export function editManagedPermissionLink(input: PermissionLinkEditRequest): Promise<PermissionLinkManagementView> {
    const linkId = canonicalUuid(input.linkId);
    const editToken = input.editToken;
    const metadata = captureMetadata(input);
    const prepare = input.prepare;
    return withPermissionAuthority(input.resource, input.session, [], async (manager, context) => {
        const link = await selectedLink(manager, context, linkId);
        requireFieldComparison(editToken, managementView(context, link).editToken, ['definition', ...Object.keys(metadata)]);
        const saved = await storage.updatePermissionLinkMetadata(manager, context.resource, link.id, metadata);
        const result = managementView(context, {...link, ...saved});
        prepare?.(result);
        return result;
    }, {session: input.sessionEntry});
}

/**
 * Discontinue a currently qualified fixed offer without revoking already accepted personal decisions.
 * Compare current definition/revocation, then use the existing one-way storage mutation. No metadata
 * edit can undo this result; repeated confirmation against a stale revocation baseline is rejected.
 * Optional synchronous preparation remains inside the transaction and can roll back this discontinuation.
 */
export function discontinueManagedPermissionLink(input: PermissionLinkSelection & Pick<PermissionLinkEditRequest, 'editToken' | 'prepare'>): Promise<PermissionLinkManagementView> {
    const linkId = canonicalUuid(input.linkId);
    const editToken = input.editToken;
    const prepare = input.prepare;
    return withPermissionAuthority(input.resource, input.session, [], async (manager, context) => {
        const link = await selectedLink(manager, context, linkId);
        requireFieldComparison(editToken, managementView(context, link).editToken, ['definition', 'revoked']);
        await storage.revokePermissionLink(manager, context.resource, link.id);
        const result = managementView(context, {...link, revoked: true});
        prepare?.(result);
        return result;
    }, {session: input.sessionEntry});
}
