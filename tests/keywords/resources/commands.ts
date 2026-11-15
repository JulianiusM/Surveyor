/**
 * Provides real resource defaults, metadata, Event association and administrator commands used to prepare E2E browser scenes.
 * Read each operation's current baseline or Settings token, retain the original comparison evidence and submit the caller's bounded values through actual protected API operations.
 * The common HTTP owner supplies live actor/locale/CSRF headers. Controllers remain the authority for grants, relationships, validation and persistence; these keywords introduce no direct database edit or automatic replay.
 */

import type {PermissionDefaultsContract, PermissionDefaultsPatchContract} from '../../../src/types/shared/ApiSchemas';
import type {E2eCoreKeywordsUpdateEntityDefaultsForE2EEditToken} from '../../../src/types/tests/TestPermissionTypes';
import type {E2eCoreKeywordsEntitySettingsHeadersForE2ESettingsToken, E2eCoreKeywordsUpdateEntityEventForE2EDataEventIdExpectedEventId} from '../../../src/types/tests/TestDomainTypes';
import {expect, type APIRequestContext} from '@playwright/test';
import {PERM} from '../../../src/backend/modules/lib/permissions';
import {commandHeadersForE2E} from '../transport/http';

/**
 * Read the supplied resource's current defaults baseline and submit only the caller's canonical defaults patch.
 * Require its actual edit token, retain that original If-Match evidence and obtain current actor headers for the single PUT.
 * The real controller owns comparison and permissions; a rejected or uncertain write is not automatically retried.
 */
export async function updateEntityDefaultsForE2E(request: APIRequestContext, collection: string, id: string,
    defaults: PermissionDefaultsPatchContract): Promise<void> {
    const path = `/api/v1/${collection}/${id}/default-permissions`;
    const baseline = await request.get(path, {headers: await commandHeadersForE2E(request)});
    expect(baseline.status()).toBe(200);
    const {editToken} = await baseline.json() as E2eCoreKeywordsUpdateEntityDefaultsForE2EEditToken;
    const response = await request.put(path, {headers: {...await commandHeadersForE2E(request), 'If-Match': editToken}, data: defaults});
    expect(response.status(), await response.text()).toBe(200);
}

/**
 * Convert the caller's explicit audience/key fixture selections to masks using the existing legacy permission constants.
 * Combine selected bits and delegate the resulting patch to the actual defaults baseline/write helper.
 * Omitted audiences remain omitted; the helper introduces no second permission catalogue, grant evaluation or unchecked database edit.
 */
export async function updateEntityDefaultKeysForE2E(request: APIRequestContext, collection: string, id: string,
    defaults: Partial<Record<keyof PermissionDefaultsContract, readonly string[]>>): Promise<void> {

    // Translate only explicitly selected fixture audiences through the existing permission constants.
    const masks = Object.fromEntries(Object.entries(defaults).map(([audience, keys]) => [audience,
        keys.reduce((mask, key) => mask | PERM[key as keyof typeof PERM], 0)]));
    await updateEntityDefaultsForE2E(request, collection, id, masks);
}

/**
 * Submit the supplied desired/expected nullable Event identities through the real resource association command.
 * Obtain its current Settings token and actor headers, send one PUT and require success.
 * The existing feature validates relationship and consent; this keyword does not infer parent identity or replay a stale relink.
 */
export async function updateEntityEventForE2E(request: APIRequestContext, collection: string, id: string,
    data: E2eCoreKeywordsUpdateEntityEventForE2EDataEventIdExpectedEventId): Promise<void> {
    const response = await request.put(`/api/v1/${collection}/${id}/event`, {
        headers: await entitySettingsHeadersForE2E(request, collection, id), data,
    });
    expect(response.status(), await response.text()).toBe(200);
}

/**
 * Read the supplied resource's admitted Settings projection and extract its actual settingsToken.
 * Combine that original comparison evidence with freshly read actor/locale/CSRF headers for the caller's setting command.
 * The helper chooses no permission, grants no target and does not substitute a later token after rejection.
 */
export async function entitySettingsHeadersForE2E(request: APIRequestContext, collection: string, id: string): Promise<Record<string, string>> {
    const response = await request.get(`/api/v1/${collection}/${id}/settings`, {headers: await commandHeadersForE2E(request)});
    expect(response.status()).toBe(200);

    // Preserve the Settings comparison separately from the renewed actor headers used by its eventual command.
    const {settingsToken} = await response.json() as E2eCoreKeywordsEntitySettingsHeadersForE2ESettingsToken;
    return {...await commandHeadersForE2E(request), 'If-Match': settingsToken};
}

/**
 * Prepare one competing real-client metadata edit from the supplied resource's admitted baseline.
 * Use Packing's response ETag or the other families' body editToken, then PATCH the caller's values once with that original evidence.
 * Require success without bypassing schema, field permission or conditional-write checks; subsequent browser drafts still observe actual saved values.
 */
export async function updateEntityMetadataForE2E(request: APIRequestContext, collection: string, id: string,
    data: Record<string, unknown>): Promise<void> {
    const path = `/api/v1/${collection}/${id}/metadata`;
    const baseline = await request.get(path, {headers: await commandHeadersForE2E(request)});
    expect(baseline.status()).toBe(200);

    // Packing's metadata comparison is its HTTP representation ETag; the other
    // metadata projections carry their authored editToken in the body.
    const editToken = collection === 'packing-lists' ? baseline.headers().etag : (await baseline.json()).editToken;
    expect(editToken).toBeTruthy();
    const response = await request.patch(path, {headers: {...await commandHeadersForE2E(request), 'If-Match': editToken}, data});
    expect(response.status(), await response.text()).toBe(200);
}

/**
 * Add the supplied Profile/mask through this resource's admitted administrator operation.
 * Use current Settings comparison and actual actor headers for one POST, requiring the real response to succeed.
 * The server retains target eligibility, authority and persistence; the fixture installs no unchecked grant row.
 */
export async function addEntityAdministratorForE2E(request: APIRequestContext, collection: string, id: string,
    profileId: string, mask: number): Promise<void> {
    const response = await request.post(`/api/v1/${collection}/${id}/admins`, {
        headers: await entitySettingsHeadersForE2E(request, collection, id), data: {profileId, mask},
    });
    expect(response.status(), await response.text()).toBe(200);
}

/**
 * Read this exact administrator row's current edit baseline before submitting the supplied replacement mask.
 * Keep its original If-Match token and use current actor evidence for a single PATCH, requiring HTTP 200.
 * No newly read token is substituted after conflict and no alternate administrator implementation or direct grant mutation is used.
 */
export async function updateEntityAdministratorForE2E(request: APIRequestContext, collection: string, id: string,
    profileId: string, mask: number): Promise<void> {
    const path = `/api/v1/${collection}/${id}/admins/${profileId}`;
    const baseline = await request.get(path + '/edit-baseline', {headers: await commandHeadersForE2E(request)});
    expect(baseline.status()).toBe(200);

    // Row-specific comparison stays bound to the exact administrator selected before this one PATCH.
    const {editToken} = await baseline.json();
    const response = await request.patch(path, {headers: {...await commandHeadersForE2E(request), 'If-Match': editToken}, data: {mask}});
    expect(response.status(), await response.text()).toBe(200);
}
