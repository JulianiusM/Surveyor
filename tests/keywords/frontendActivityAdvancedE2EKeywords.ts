/**
 * Builds real linked-Activity fixtures and drives advanced Rules/recommendation review journeys in the integrated
 * application.
 * Profiles register and assignments/rules are saved through existing production HTTP owners; pending recommendations
 * remain review records rather than applied work.
 * Swap helpers stage intentional reciprocal legs through the real editor and preserve independent pairs sharing slot
 * directions.
 * Readiness and presentation helpers observe hydrated saved controls and native layout; no allocator, authorization,
 * response or persisted recommendation origin is mocked.
 */


import type {
    ActivityRecommendationInputContract,
    ActivityRecommendationsContract,
    ActivityRequirementsContract,
    SessionViewContract,
} from '../../src/types/shared/ApiSchemas';
import type {AdvancedActivityFixtureOptions, ActivitySwapFixtureSelection} from '../../src/types/tests/TestDomainTypes';
import type {TestNamedIdentifierRow} from '../../src/types/tests/TestTypes';
import type {FrontendActivityAdvancedE2EKeywordsOpenActivityRulesForE2EPlanPathDays} from '../../src/types/tests/TestFrontendTypes';

import {
    patchActivitySlotForE2E, createActivityRoleForE2E, createActivityForE2E, assignActivityForE2E,
    captureActivityPresentation, readActivityForE2E,
} from './frontendActivityE2EKeywords';
import {commandHeadersForE2E} from './transport/http';
import {createProfileForE2E, selectProfileForE2E} from './identity/commands';
import {updateEntityMetadataForE2E} from './resources/commands';
import {expect, type APIRequestContext, type Locator, type Page, type TestInfo} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {createFrontendEventFixture, frontendEventHeaders} from './frontendEventE2EKeywords';
import {waitForFrontendHydration} from './frontendDynamicKeywords';

/**
 * Create a linked Activity with real attendance, two eligible nonoverlapping slots, a second Profile and saved
 * requirement rules.
 * Options select the calendar period, independent slot assignments and a saved pending recommendation; ordinary input
 * defaults retain the fixture's existing Event/plan spans.
 * Return the freshly read plan plus Event/actors/role/day/attendance descriptors. Restore the original actor on the
 * normal creation path; this helper has no enclosing failure-cleanup guarantee.
 */
export async function createAdvancedActivityForE2E(request: APIRequestContext,
    options: AdvancedActivityFixtureOptions = {}) {
    const event = await createFrontendEventFixture(request);
    const attendance = options.period ?? {startDate: '2030-06-01', endDate: '2030-06-04'};

    // Calendar scenarios reuse the existing Event operation before either real
    // registration. Ordinary fixtures retain their original four-day Event and
    // two-day plan; no business or attendance rule is bypassed for the test.
    if (options.period) await updateEntityMetadataForE2E(request, 'events', event.id, options.period);
    expect((await request.put(`/api/v1/events/${event.id}/registration`, {headers: await commandHeadersForE2E(request), data: {arrivalDate: attendance.startDate, departureDate: attendance.endDate, dietary: ['MEAT']}})).status()).toBe(200);
    const plan = await createActivityForE2E(request, event.id, options.period);

    // The base fixture's breakfast occurs on arrival morning. Advanced
    // recommendation application intentionally blocks that time, so choose two
    // eligible, nonoverlapping arrival-afternoon slots for these workflows.
    for (const [index, slot] of plan.view.slots.entries()) {
        await patchActivitySlotForE2E(request, plan.id, slot.id, {
            title: index === 0 ? 'Early duty' : 'Late duty',
            startTime: index === 0 ? '16:00' : '18:00', endTime: index === 0 ? '17:00' : '19:00',
        });
    }
    const session = await (await request.get('/api/v1/session')).json() as SessionViewContract;
    const owner = session.activeProfile!;

    // A second real registration makes participant override and swap choices
    // meaningful. Restore the original actor before returning the shared fixture.
    const name = `P6 participant ${randomUUID().slice(0, 8)}`;
    await createProfileForE2E(request, name);
    const roster = await (await request.get('/api/v1/session')).json() as SessionViewContract;
    const other = roster.profiles.find(profile => profile.name === name)!;
    expect(other).toBeTruthy();
    await selectProfileForE2E(request, other.id);
    expect((await request.put(`/api/v1/events/${event.id}/registration`, {headers: await commandHeadersForE2E(request), data: {arrivalDate: attendance.startDate, departureDate: attendance.endDate, dietary: ['MEAT']}})).status()).toBe(200);
    if (options.secondAssigned) await assignActivityForE2E(request, plan.id, plan.view.slots[1]!.id);
    await selectProfileForE2E(request, owner.id);

    const roleId = await createActivityRoleForE2E(request, plan.id, 'Kitchen lead');
    const days = Math.round((Date.parse(plan.view.endDate) - Date.parse(plan.view.startDate)) / 86_400_000) + 1;
    expect((await request.put(`/api/v1/activity-plans/${plan.id}/requirements`, {headers: await commandHeadersForE2E(request), data: {
            assignmentMode: 'REQUIRED', generalRequiredShifts: 2, roundingMode: 'CEIL', bindingDeadline: null,
            allowOverfillAfterFull: false, allowExternalAssignees: false,
            allowArrivalDayEvening: true, allowDepartureDayMorning: true,
            roleRequirements: [{roleId, requiredShifts: 0}],
            stayRequirements: Array.from({length: days}, (_, index) => ({stayDays: index + 1,
                requiredShifts: index === 0 ? 0 : index === days - 1 ? 2 : 1})),
            overrides: options.recommendation ? [{profileId: owner.id, roleId: null, requiredShifts: 1}] : [],
        }})).status()).toBe(200);
    if (options.assigned) await assignActivityForE2E(request, plan.id, plan.view.slots[0]!.id);
    if (options.recommendation) {
        await savePendingActivityRecommendationsForE2E(request, plan.id, [{
            itemId: plan.view.slots[1]!.id, profileId: other.id, status: 'PENDING', operation: 'ASSIGN', manual: false,
        }]);
    }
    return {...plan, view: await readActivityForE2E(request, plan.id), event, owner, other, roleId, days, attendance};
}

/**
 * Save the supplied plan's review rows through the real recommendations batch endpoint after requiring every row to be
 * PENDING.
 * Use current command headers, require HTTP200 and independently require applied:0 in the returned receipt.
 * This establishes pending-state persistence without applying assignments; callers own the scene's identities and
 * later saved-state assertions.
 */
export async function savePendingActivityRecommendationsForE2E(request: APIRequestContext, planId: string,
    recommendations: ActivityRecommendationInputContract[]): Promise<void> {
    expect(recommendations.every(row => row.status === 'PENDING')).toBe(true);
    const response = await request.post(`/api/v1/activity-plans/${planId}/recommendations/apply`, {
        headers: await commandHeadersForE2E(request), data: {recommendations},
    });
    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({applied: 0});
}

/**
 * Prepare four registered Profiles occupying two shared slots so two independent reciprocal swap pairs can be
 * reviewed.
 * Start from the advanced assigned fixture, expand second-slot capacity and add one real additional occupant per slot
 * through ordinary routes.
 * Restore the original organizer in finally while building extra occupants, then return fresh plan data and both extra
 * identities; no recommendation pair metadata is written directly.
 */
export async function createActivitySwapPairsForE2E(request: APIRequestContext) {
    const plan = await createAdvancedActivityForE2E(request, {assigned: true, secondAssigned: true});
    const [first, second] = plan.view.slots;

    // Each slot needs two real occupants. Increasing the existing second slot
    // keeps capacity warnings separate from the review-pairing regression.
    await patchActivitySlotForE2E(request, plan.id, second!.id, {maxAssignees: 2});
    const additional: Array<TestNamedIdentifierRow> = [];

    try {
        for (const slot of [first!, second!]) {
            const name = `Swap participant ${randomUUID().slice(0, 8)}`;
            await createProfileForE2E(request, name);
            const session = await (await request.get('/api/v1/session')).json() as SessionViewContract;
            const profile = session.profiles.find(candidate => candidate.name === name);
            expect(profile).toBeTruthy();
            await selectProfileForE2E(request, profile!.id);
            expect((await request.put(`/api/v1/events/${plan.event.id}/registration`, {headers: await commandHeadersForE2E(request), data: {
                    arrivalDate: plan.attendance.startDate, departureDate: plan.attendance.endDate, dietary: ['MEAT'],
                }})).status()).toBe(200);
            await assignActivityForE2E(request, plan.id, slot.id);
            additional.push({id: profile!.id, name});
        }
    } finally {

        // The page under test belongs to the original organizer, independently
        // of which fixture registration/assignment last changed the session.
        await selectProfileForE2E(request, plan.owner.id);
    }

    return {...plan, view: await readActivityForE2E(request, plan.id),
        extraFirst: additional[0]!, extraSecond: additional[1]!};
}

/**
 * Open the selected target slot's real recommendation dialog and choose SWAP plus the supplied
 * participant/source/counterpart identities.
 * Click the supplied staging label once and require the dialog to close, leaving both emitted legs in the client
 * review draft.
 * Application to saved assignments remains a separate reviewed command; this helper neither supplies backend origin
 * metadata nor persists the swap.
 */
export async function stageActivitySwapForE2E(page: Page,
    selection: ActivitySwapFixtureSelection, stageLabel = 'Stage as approved'): Promise<void> {
    await page.locator(`.slot[data-slot-id="${selection.targetSlotId}"] [data-add-recommendation]`).click();
    const dialog = page.locator('#addRecommendationModal');

    // Use the real participant/source controls so pairing is established by
    // the same intentional staging gesture as an organizer's ordinary swap.
    await dialog.locator('#addRecommendationOperation').selectOption('SWAP');
    await dialog.locator('#addRecommendationParticipant').selectOption(`profile:${selection.profileId}`);
    await dialog.locator('#addRecommendationSource').selectOption(selection.sourceSlotId);
    await dialog.locator('#addRecommendationSwapParticipant').selectOption(selection.counterpartId);
    await dialog.getByRole('button', {name: stageLabel, exact: true}).click();
    await expect(dialog).not.toBeVisible();
}

/**
 * Navigate to the supplied plan path in English, await hydration and open Rules & auto-assign.
 * Require one saved stay-rule input per supplied day, completed coverage text and a Saved dirty-state marker.
 * These DOM witnesses establish populated review controls rather than merely mounted components or completed network
 * delivery.
 */
export async function openActivityRulesForE2E(page: Page, plan: FrontendActivityAdvancedE2EKeywordsOpenActivityRulesForE2EPlanPathDays): Promise<void> {
    await page.goto(`${plan.path}?locale=en`, {waitUntil: 'domcontentloaded'});
    await waitForFrontendHydration(page);
    await page.getByRole('tab', {name: 'Rules & auto-assign', exact: true}).click();
    await expect(page.locator('#stayRequirementList input[data-stay-days]')).toHaveCount(plan.days);
    await expect(page.locator('#requirementCoverageStatus')).not.toContainText('Loading coverage');
    await expect(page.locator('[data-requirements-dirty]')).toHaveText('Saved');
}

/**
 * Align the supplied Rules surface to the actual viewport before delegating its visible-content/pixel measurement.
 * Await two animation frames so native scrolling/sticky layout settles, then retain the shared capture's return value
 * and output ownership.
 * Selectors/name/TestInfo choose what to measure and where to retain it; application positioning, styles and values
 * remain untouched.
 */
export async function captureAdvancedActivityPresentation(page: Page, info: TestInfo, name: string, surface: Locator,
    selectors: string[]) {

    // Explicitly settle the browser's real scrolling and sticky layout before
    // the shared screenshot/metric owner measures the unmodified presentation.
    await surface.evaluate(element => element.scrollIntoView({block: 'start', inline: 'nearest', behavior: 'instant'}));
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    return captureActivityPresentation(page, info, name, surface, selectors);
}

/**
 * Read the selected plan's saved recommendation collection with the current admitted request headers.
 * Require HTTP200 and return the decoded shared response without invoking a generation or maintenance command.
 * The caller supplies independent expectations and owns resource lifetime; a type cast alone supplies no semantic
 * validation.
 */
export async function readActivityRecommendationsForE2E(request: APIRequestContext, planId: string): Promise<ActivityRecommendationsContract> {
    const response = await request.get(`/api/v1/activity-plans/${planId}/recommendations`, {
        headers: await frontendEventHeaders(request),
    });
    expect(response.status()).toBe(200);
    return response.json() as Promise<ActivityRecommendationsContract>;
}

/**
 * Read the selected plan's saved Rules inputs through their independently admitted requirements GET.
 * Require HTTP200 before returning the decoded generated contract for persistence/recovery assertions.
 * The server reader assembles requirement analysis; this helper performs no local analysis, rule update or
 * recommendation generation, and callers retain value assertions.
 */
export async function readActivityRequirementsForE2E(request: APIRequestContext, planId: string): Promise<ActivityRequirementsContract> {
    const response = await request.get(`/api/v1/activity-plans/${planId}/requirements`, {
        headers: await frontendEventHeaders(request),
    });
    expect(response.status()).toBe(200);
    return response.json() as Promise<ActivityRequirementsContract>;
}
