import {expect, test, type APIRequestContext, type BrowserContext, type Page} from '@playwright/test';
import type {components} from '../../src/types/api/v1';
import {
    createE2EActivityPlan,
    createE2EEvent,
    createE2ELogin,
    createE2ESurvey,
} from '../factories/e2eCoreFactory';
import type {CreatedResource} from '../../src/types/TestDomainTypes';
import {createResourceViaForm, expectCreatedResourceLoaded, loginForE2E} from '../keywords/e2eCoreKeywords';
import {frontendEventHeaders} from '../keywords/frontendEventE2EKeywords';

// These creation boundary cases share one authenticated actor and parent Event.
// Generic family creation/read smoke is covered by the complete SPA journeys.
test.describe.configure({mode: 'serial'});

// Canary: groups related smoke checks so a maintainer can understand the protected workflow quickly.
test.describe('authenticated core workflow smoke suite', () => {
    let authedRequest: APIRequestContext;
    let context: BrowserContext;
    let page: Page;
    const resources: Record<string, CreatedResource> = {};

    test.beforeAll(async ({browser, baseURL}) => {
        context = await browser.newContext({baseURL});
        authedRequest = context.request;
        await loginForE2E(authedRequest, createE2ELogin());
        page = await context.newPage();
        // Only the two context-specific creation cases need a shared parent.
        // Generic family create/read/Overview smoke lives in deeper SPA journeys.
        resources.event = await createResourceViaForm(authedRequest, createE2EEvent());
    });

    test.afterAll(async () => {
        await context.close();
    });

    // Canary: protects a high-value production behavior while avoiding private implementation details.
    test('preserves a full-length Unicode description submitted through the multipart command', async () => {
        const description = '食'.repeat(16000);
        const eventCase = createE2EEvent();
        const resource = await createResourceViaForm(authedRequest, {
            ...eventCase,
            form: {...eventCase.form, title: 'Detailed Unicode event', description},
        });
        await expectCreatedResourceLoaded(page, resource, [description]);
    });

    // Canary: protects a high-value production behavior while avoiding private implementation details.
    test('keeps survey creation standalone when entered with an Event context', async () => {
        const eventSurvey = createE2ESurvey({
            title: 'E2E Event Survey',
            createPath: `/survey/create?eventId=${resources.event.id}`,
            expectedViewText: 'E2E Event Survey',
            expectedDetailTexts: ['E2E Event Survey', 'Monday of the month'],
            form: {...createE2ESurvey().form, title: 'E2E Event Survey'},
        });
        resources.eventSurvey = await createResourceViaForm(authedRequest, eventSurvey);
        expect(resources.eventSurvey.path).toContain('/survey/');
        await expectCreatedResourceLoaded(page, resources.eventSurvey, eventSurvey.expectedDetailTexts);
        await expect(page.getByRole('link', {name: 'Go to event', exact: true})).toHaveCount(0);
    });

    // Canary: protects a high-value production behavior while avoiding private implementation details.
    test('creates an event-scoped activity plan', async () => {
        const eventActivity = createE2EActivityPlan({
            title: 'E2E Event Activity Plan',
            createPath: `/activity/create?eventId=${resources.event.id}`,
            expectedViewText: 'E2E Event Activity Plan',
            expectedDetailTexts: ['E2E Event Activity Plan', 'Shared camp duties', 'Breakfast help', 'Serve breakfast'],
            form: {...createE2EActivityPlan().form, title: 'E2E Event Activity Plan'},
        });
        resources.eventActivity = await createResourceViaForm(authedRequest, eventActivity);
        expect(resources.eventActivity.path).toContain('/activity/');
        await expectCreatedResourceLoaded(page, resources.eventActivity, eventActivity.expectedDetailTexts);
        const saved = await authedRequest.get(`/api/v1/activity-plans/${resources.eventActivity.id}`,
            {headers: await frontendEventHeaders(authedRequest)});
        expect(saved.status()).toBe(200);
        const view = await saved.json() as components['schemas']['ActivityView'];
        expect(view.currentEventId).toBe(resources.event.id);
        expect(view.currentEventUrl).toBe(`/event/${resources.event.id}`);
        await expect(page.locator(`main a[href="/event/${resources.event.id}"]`).first()).toBeVisible();
    });
});
