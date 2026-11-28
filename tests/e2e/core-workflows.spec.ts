/**
 * Protects built-application creation boundaries that differ across Event, Survey and Activity.
 * One serial authenticated browser context owns a shared parent Event; actual multipart API creation is followed by
 * document navigation and hydration.
 * Independent assertions retain a full-length Unicode description, standalone Survey creation despite Event navigation
 * context, and Activity's saved Event identity/link.
 * The fixture replaces no HTTP response, evaluator or persistence operation; teardown closes only its owned browser
 * context.
 */


import type {ActivityViewContract} from '../../src/types/shared/ApiSchemas';
import {expect, test, type APIRequestContext, type BrowserContext, type Page} from '@playwright/test';

import {
    createE2EActivityPlan, createE2EEvent, createE2ELogin, createE2ESurvey,
} from '../factories/e2eCoreFactory';
import type {CreatedResource} from '../../src/types/tests/TestDomainTypes';
import {createResourceViaForm, expectCreatedResourceLoaded} from '../keywords/resources/creation';
import {loginForE2E} from '../keywords/identity/commands';
import {frontendEventHeaders} from '../keywords/frontendEventE2EKeywords';

// These creation boundary cases share one authenticated actor and parent Event.
// Generic family creation/read smoke is covered by the complete SPA journeys.
test.describe.configure({mode: 'serial'});

/**
 * Group the creation-boundary cases around one authenticated browser context and saved parent Event.
 * Serial execution retains the shared fixtures without changing the production creation/read operations.
 * Each case supplies its own resource inputs and independent expected output; teardown retires the owned context.
 */
test.describe('authenticated core workflow smoke suite', () => {
    let authedRequest: APIRequestContext;
    let context: BrowserContext;
    let page: Page;
    const resources: Record<string, CreatedResource> = {};

    /**
     * Allocate a private context from the runner's browser and configured built-application base URL.
     * Sign in with the real account selected by configured E2E credentials, open its page and create the shared Event
     * used by the two Event-context cases.
     * Keep the context/request pair for the serial group; do not reuse another test's cookies or Session.
     */
    test.beforeAll(async ({browser, baseURL}) => {
        context = await browser.newContext({baseURL});
        authedRequest = context.request;
        await loginForE2E(authedRequest, createE2ELogin());
        page = await context.newPage();

        // Only the two context-specific creation cases need a shared parent.
        // Generic family create/read/Overview smoke lives in deeper SPA journeys.
        resources.event = await createResourceViaForm(authedRequest, createE2EEvent());
    });

    /**
     * Close this group's explicitly allocated context after its serial creation cases finish.
     * This releases the owned page and request context without removing persisted application records.
     * The suite runner retains disposable schema cleanup; context closure does not prove that each case passed.
     */
    test.afterAll(async () => {
        await context.close();
    });

    /**
     * Create an Event with sixteen thousand multibyte characters through the real multipart command.
     * Navigate the saved resource and require its hydrated document to retain the complete description.
     * The shared authenticated actor and production creation/read paths remain in use; no length oracle comes from a local serializer.
     */
    test('preserves a full-length Unicode description submitted through the multipart command', async () => {

        // Exercise the character-length boundary with multibyte content, then observe the actual hydrated saved value.
        const description = '食'.repeat(16000);
        const eventCase = createE2EEvent();
        const resource = await createResourceViaForm(authedRequest, {
            ...eventCase,
            form: {...eventCase.form, title: 'Detailed Unicode event', description},
        });
        await expectCreatedResourceLoaded(page, resource, [description]);
    });

    /**
     * Submit a Survey fixture whose creation URL carries the real shared Event identity.
     * Require a saved Survey route, hydrated recurring-choice text and absence of an Event parent link.
     * The test preserves the standalone Survey contract rather than inferring association from navigation context.
     */
    test('keeps survey creation standalone when entered with an Event context', async () => {

        // Supply genuine Event navigation context without introducing a Survey association into the submitted shape.
        const eventSurvey = createE2ESurvey({
            title: 'E2E Event Survey',
            createPath: `/survey/create?eventId=${resources.event.id}`,
            expectedViewText: 'E2E Event Survey',
            expectedDetailTexts: ['E2E Event Survey', 'Monday of the month'],
            form: {...createE2ESurvey().form, title: 'E2E Event Survey'},
        });
        resources.eventSurvey = await createResourceViaForm(authedRequest, eventSurvey);

        // A saved standalone Survey renders its own content and no Event parent affordance.
        expect(resources.eventSurvey.path).toContain('/survey/');
        await expectCreatedResourceLoaded(page, resources.eventSurvey, eventSurvey.expectedDetailTexts);
        await expect(page.getByRole('link', {name: 'Go to event', exact: true})).toHaveCount(0);
    });

    /**
     * Create an Activity plan with the shared real Event in its creation navigation context.
     * Require saved/hydrated slot text, then independently read the actual API projection and exact current Event ID/URL.
     * The rendered parent link must be visible; a successful command receipt alone does not establish persisted association.
     */
    test('creates an event-scoped activity plan', async () => {

        // The creation adapter translates this navigation context into the Activity command's actual Event input.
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

        // Read persisted association independently from the command receipt before checking the visible parent link.
        const saved = await authedRequest.get(`/api/v1/activity-plans/${resources.eventActivity.id}`,
            {headers: await frontendEventHeaders(authedRequest)});
        expect(saved.status()).toBe(200);
        const view = await saved.json() as ActivityViewContract;
        expect(view.currentEventId).toBe(resources.event.id);
        expect(view.currentEventUrl).toBe(`/event/${resources.event.id}`);
        await expect(page.locator(`main a[href="/event/${resources.event.id}"]`).first()).toBeVisible();
    });
});
