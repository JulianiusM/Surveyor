/**
 * Prepare E2E browser scenes through the real resource Access, metadata and Event association commands.
 * Read the current baseline, retain the original comparison evidence and submit the caller's bounded values through protected API operations.
 * The common HTTP owner supplies live actor/locale/CSRF headers. Controllers remain the authority for grants, relationships, validation and persistence; these keywords introduce no direct database edit or automatic replay.
 */

import type {NormalizedPermissionAccessEditorContract, NormalizedPermissionAccessSaveContract, NormalizedPermissionAssociationBaselineContract,
    NormalizedPermissionAssociationChangeContract, NormalizedPermissionAssociationResultContract, NormalizedPermissionChangeReviewContract,
    NormalizedPermissionPolicyBaselineContract, NormalizedPermissionPolicyTargetContract, NormalizedPermissionResourceContract,
} from '../../../src/types/shared/ApiSchemas';
import type {TestReviewedResourcePolicy} from '../../../src/types/tests/TestPermissionTypes';
import {expect, type APIRequestContext, type Locator, type Page, type Request} from '@playwright/test';
import {permissionPairKey} from '../../../src/common/lib/permissionIdentifiers';
import {permissionTaskForCapability} from '../../../src/frontend/components/permissions/permissionRuleTasks';
import {commandHeadersForE2E} from '../transport/http';

/** Read the mounted editor's real policy projection for saved-state assertions. */
export async function readResourceAccessForE2E(request: APIRequestContext,
    resource: NormalizedPermissionResourceContract): Promise<NormalizedPermissionAccessEditorContract> {
    const response = await request.get(`/api/v1/access/${resource.resourceType}/${resource.resourceId}`,
        {headers: await commandHeadersForE2E(request)});
    expect(response.status()).toBe(200);
    return response.json();
}

/** Reach the exact ordinary ability through the actual task and action controls. */
export async function chooseResourceAbilityForE2E(surface: Locator, capability: string): Promise<Locator> {
    const rules = surface.locator('[data-permission-rules]');
    const task = rules.locator(`[data-permission-task="${permissionTaskForCapability(capability)}"]`);
    if (await task.getAttribute('aria-pressed') !== 'true') await task.click();
    const action = rules.locator('[data-permission-action]');
    if (await action.isVisible()) await action.selectOption(capability);
    const setting = rules.locator(`[data-permission-rule='${permissionPairKey(capability, 'use')}'] select`);
    await expect(setting).toBeVisible();
    return setting;
}

/** Open the real relationship review and leave its distinct confirmation to the calling browser scenario. */
export async function reviewResourceAssociationInBrowserForE2E(page: Page, dialog: Locator,
    resource: NormalizedPermissionResourceContract): Promise<string> {
    const path = `/api/v1/access/${resource.resourceType}/${resource.resourceId}/association`;
    const review = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === path);
    await dialog.getByRole('button', {name: 'Review access changes', exact: true}).click();
    expect((await review).status()).toBe(200);
    return path;
}

/** Complete the shared browser review and observe a new editor read after confirmed Save. */
export async function confirmResourceAccessInBrowserForE2E(page: Page, dialog: Locator, resource: NormalizedPermissionResourceContract): Promise<void> {
    const path = `/api/v1/access/${resource.resourceType}/${resource.resourceId}`;
    const review = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === path
        && response.request().postDataJSON()?.kind !== 'candidates');
    await dialog.locator('[data-permission-review-request]').click();
    expect((await review).status()).toBe(200);

    // An earlier in-flight poll is not evidence of the browser's confirmed-read recovery.
    const subsequentReads = new WeakSet<Request>();
    let confirmed = false;
    page.on('request', observeRead);
    try {
        const save = page.waitForResponse(response => {
            if (response.request().method() !== 'PATCH' || new URL(response.url()).pathname !== path) return false;
            confirmed = true;
            return true;
        });
        const refreshed = page.waitForResponse(response => subsequentReads.has(response.request()));
        await dialog.locator('[data-permission-review-confirm]').click();
        expect((await save).status()).toBe(200);
        expect((await refreshed).status()).toBe(200);
    } finally {
        page.off('request', observeRead);
    }

    function observeRead(request: Request): void {
        if (confirmed && request.method() === 'GET' && new URL(request.url()).pathname === path
            && request.headers()['x-surveyor-access-selection'] === undefined) subsequentReads.add(request);
    }
}

/** Compare each selected symbolic policy, then review and confirm the combined draft once. */
export async function saveResourcePoliciesForE2E(request: APIRequestContext, resource: NormalizedPermissionResourceContract,
    policies: readonly TestReviewedResourcePolicy[]): Promise<void> {
    const path = `/api/v1/access/${resource.resourceType}/${resource.resourceId}`;
    const headers = await commandHeadersForE2E(request);
    const draft: NormalizedPermissionAccessSaveContract = {groups: [], policies: []};
    for (const policy of policies) {
        const target: NormalizedPermissionPolicyTargetContract = 'target' in policy ? policy.target
            : {kind: 'personal', profileId: policy.profileId};
        const selection = JSON.stringify({kind: 'policy', target});
        const response = await request.get(path, {headers: {...headers, 'X-Surveyor-Access-Selection': selection}});
        expect(response.status()).toBe(200);
        const baseline: NormalizedPermissionPolicyBaselineContract = await response.json();
        expect(baseline.target).toEqual(target);
        draft.policies.push({...policy, editToken: baseline.editToken});
    }
    await confirmReviewedResourceDraft(request, path, headers, draft);
}

/** Attach, replace or unlink the selected Event using the current independently admitted relationship baseline. */
export async function saveResourceAssociationForE2E(request: APIRequestContext, resource: NormalizedPermissionResourceContract,
    draft: NormalizedPermissionAssociationChangeContract): Promise<NormalizedPermissionAssociationResultContract> {
    const path = `/api/v1/access/${resource.resourceType}/${resource.resourceId}/association`;
    const headers = await commandHeadersForE2E(request);
    const response = await request.get(path, {headers});
    expect(response.status()).toBe(200);
    const baseline: NormalizedPermissionAssociationBaselineContract = await response.json();
    expect(baseline.connection.event?.id ?? null).toBe(draft.expectedEventId);
    const saved = await confirmReviewedResourceDraft(request, path, headers, {...draft, editToken: baseline.editToken});
    return saved.json();
}

/** Retain the issued consequence acknowledgement and confirm the exact same captured draft. */
async function confirmReviewedResourceDraft(request: APIRequestContext, path: string, headers: Record<string, string>,
    draft: NormalizedPermissionAccessSaveContract | NormalizedPermissionAssociationChangeContract) {
    const review = await request.post(path, {headers, data: draft});
    expect(review.status(), await review.text()).toBe(200);
    const {reviewToken, prospectiveGroupIds}: NormalizedPermissionChangeReviewContract = await review.json();
    const saved = await request.patch(path, {headers, data: {draft, acknowledgement: {reviewToken, prospectiveGroupIds}}});
    expect(saved.status(), await saved.text()).toBe(200);
    return saved;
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
