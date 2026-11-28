/**
 * Provides real Activity browser-test fixtures, admitted API observations and presentation assertions.
 * Fixture builders sign in through the configured account and translate existing creation-form data through the production API; assignment and sparse edits retain real warning/baseline evidence.
 * Keyboard checks exercise the browser and shared tab owner, while captures retain visible controls, optional screenshots and raw measurements for the selected surface.
 * These helpers create no substitute allocator, permission evaluator or persistence layer. Consuming journeys own browser/database lifetime, independent expected states and cleanup after failure.
 */

import type {
    ActivityCreateInputContract,
    ActivitySettingsContract,
    ActivitySlotBaselineContract,
    ActivitySlotPatchContract,
    ActivityWarningPreviewContract,
} from '../../src/types/shared/ApiSchemas';
import type {TestValueFactory} from '../../src/types/tests/TestTypes';
import type {TestActivityActionView} from '../../src/types/tests/TestFrontendTypes';

import type {Locale} from '../../src/types/shared/LocalizationTypes';
import {expect, type APIRequestContext, type Locator, type Page, type TestInfo} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {createTranslator} from '../../src/common/localization/translator';
import {createE2EActivityPlan, createE2ELogin, initialAudienceAllows} from '../factories/e2eCoreFactory';
import {commandHeadersForE2E} from './transport/http';
import {createResourceViaForm} from './resources/creation';
import {loginForE2E} from './identity/commands';
import {projectCreationPermissionDisclosure} from './presentation/comparison';
import {readVisiblePresentation} from './presentation/inspection';
import {expectUsableFrontendLayout} from './presentation/layout';
import {confirmFrontendEventAttendance, createFrontendEventFixture, frontendEventHeaders} from './frontendEventE2EKeywords';

/**
 * Sign in with the configured E2E account and create a two-slot Activity using the supplied optional Event and canonical date period.
 * Prepare historical form-shaped values, an explicit public View override and breakfast/lunch capacities, then use the shared create-context/multipart API adapter.
 * Return the actual saved resource and admitted Activity read. Other audience defaults remain context-owned; this helper neither registers attendance nor restores a prior request actor after failure.
 */
export async function createActivityForE2E(request: APIRequestContext, eventId?: string,
    period: Pick<ActivityCreateInputContract, 'startDate' | 'endDate'> = {startDate: '2030-06-01', endDate: '2030-06-02'}) {

    // Establish the configured real account before preparing this resource and its selected creation defaults.
    await loginForE2E(request, createE2ELogin());

    const input = createE2EActivityPlan();
    input.title = input.form.title = `P5 duties ${randomUUID().slice(0, 8)}`;
    input.permissions = {groups: [], policies: [initialAudienceAllows('profile', 'resource.read', 'activity.assignments.own.manage')]};
    Object.assign(input.form, {startDate: period.startDate, endDate: period.endDate,
        slots: JSON.stringify({[period.startDate]: [
                {id: randomUUID(), day: period.startDate, pos: 0, title: 'Breakfast help', description: 'Serve breakfast',
                    startTime: '09:00', endTime: '10:00', maxAssignees: 2},
                {id: randomUUID(), day: period.startDate, pos: 1, title: 'Lunch help', description: 'Prepare lunch',
                    startTime: '12:00', endTime: '13:00', maxAssignees: 1},
            ]}), ...(eventId ? {event_id: eventId} : {})});
    if (eventId) input.createPath += `?eventId=${eventId}`;

    // Persist through the existing creation adapter, then observe the actual admitted full-action projection.
    const resource = await createResourceViaForm(request, input);
    return {...resource, view: await readActivityForE2E(request, resource.id)};
}

/**
 * Read one supplied plan's real versioned Activity projection using headers obtained from the current server Session.
 * Require HTTP 200 and return its parsed full-action fixture projection, without entering the recommendation workspace or starting a generation command.
 * The caller prepares an actor with the expected action context; declaration typing does not manufacture capability, role or permission fields.
 */
export async function readActivityForE2E(request: APIRequestContext, planId: string): Promise<TestActivityActionView> {

    // Read the current actor projection directly; no recommendation workspace entry is involved.
    const response = await request.get(`/api/v1/activity-plans/${planId}`, {headers: await frontendEventHeaders(request)});
    expect(response.status()).toBe(200);
    return response.json() as Promise<TestActivityActionView>;
}

/**
 * Read the supplied plan's separately admitted Settings projection using actual current Session headers.
 * Require HTTP 200 and return the generated Settings payload, allowing callers to inspect saved automation/access state independently of button wording.
 * Request or parsing failures propagate and no settings write, token renewal or optimistic state is supplied by this reader.
 */
export async function readActivitySettingsForE2E(request: APIRequestContext, planId: string): Promise<ActivitySettingsContract> {

    // Inspect saved Settings through its own admission boundary rather than a rendered control.
    const response = await request.get(`/api/v1/activity-plans/${planId}/settings`, {headers: await frontendEventHeaders(request)});
    expect(response.status()).toBe(200);
    return response.json() as Promise<ActivitySettingsContract>;
}

/**
 * Register a response observer for the supplied plan-relative suffix and exact HTTP method before invoking the caller's browser action.
 * Await that action and require the matching response's status to equal the supplied expectation, defaulting to 200.
 * This observes real dispatch once; it neither infers persistence from a refreshed card nor retries a command.
 * Retire the response observer after success or failure without cancelling the actual browser request.
 */
export async function observeActivityCommand(page: Page, planId: string, suffix: string, method: string,
    action: TestValueFactory<Promise<unknown>>, status = 200): Promise<void> {

    // Subscribe before the gesture so even an immediate matching response is observed.
    const cancellation = new AbortController();
    const response = page.waitForResponse(result => result.request().method() === method
        && new URL(result.url()).pathname === `/api/v1/activity-plans/${planId}${suffix}`, {signal: cancellation.signal});
    void response.catch(() => undefined);
    try {
        await action();

        // Response status is independent evidence from the browser interaction finishing.
        expect((await response).status()).toBe(status);
    } finally {
        cancellation.abort();
        await response.catch(() => undefined);
    }
}

/**
 * Exercise actual focus and selected-panel behavior for the supplied Activity page's tab strip.
 * Start at its selected roving tab, wait for existing smooth scroll to stabilize, then check Home/End, wrapping arrows and modified keys.
 * PageUp/PageDown must retain the selected tab and panel; this helper does not assert that those keys scroll the page.
 * Assert each selected tab's explicit panel association and retain pre-Page-key scroll positions. The browser and production tab owner handle interaction; this helper cancels no animation or navigation.
 */
export async function expectActivityTabKeyboard(page: Page): Promise<void> {

    // Require a genuine multi-tab strip before testing its wrapping keyboard behavior.
    const tabs = page.locator('main .nav-tabs [role="tab"]');
    const count = await tabs.count();
    expect(count).toBeGreaterThan(1);

    // Keyboard entry starts at the selected roving tab, after its actual click
    // has activated the associated panel.
    await page.locator('main .nav-tabs [role="tab"][aria-selected="true"]').evaluate(element => (element as HTMLElement).focus({preventScroll: true}));

    // Opening Rules may already have started Bootstrap's smooth scrolling, and
    // Vue renders its focus-selected panel asynchronously. Observe the actual
    // browser position until that setup settles, without canceling its motion.
    await page.evaluate(() => new Promise<void>(resolve => {
        let previous = window.scrollY;
        let stableFrames = 0;

        /**
         * Observe the current browser scroll position on successive animation frames until it remains equal for three frames.
         * Resolve only this setup promise after stability; otherwise request another frame without forcing or cancelling scroll motion.
         * The enclosing Playwright journey owns the browser lifetime and deadline; this callback starts no separate timer or application action.
         */
        function observePosition(): void {
            const current = window.scrollY;
            stableFrames = current === previous ? stableFrames + 1 : 0;
            previous = current;
            if (stableFrames >= 3) resolve();
            else requestAnimationFrame(observePosition);
        }
        requestAnimationFrame(observePosition);
    }));

    // Keep expected tab positions independent of the application keyboard implementation.
    const steps = [
        {key: 'Home', index: 0}, {key: 'End', index: count - 1},
        {key: 'ArrowRight', index: 0}, {key: 'ArrowDown', index: 1},
        {key: 'ArrowLeft', index: 0}, {key: 'ArrowUp', index: count - 1},
        {key: 'Control+Home', index: 0}, {key: 'Shift+End', index: count - 1},
        {key: 'PageUp', index: count - 1}, {key: 'PageDown', index: count - 1},
        {key: 'Home', index: 0},
    ];
    for (const [index, step] of steps.entries()) {
        const before = await page.evaluate(() => window.scrollY);
        await page.keyboard.press(step.key);
        const selected = tabs.nth(step.index);
        await expect(selected).toBeFocused();
        await expect(selected).toHaveAttribute('aria-selected', 'true');

        // The shared tab owner declares its selected panel explicitly.
        const controls = await selected.getAttribute('aria-controls');
        expect(controls).toBeTruthy();
        const target = '#' + controls;
        expect(target).toMatch(/^#tab-(?:schedule|participants|rules)$/u);
        await expect(page.locator(target)).toBeVisible();

        // Page keys keep the browser's default scroll, which may still settle
        // when the final Home restores Schedule. Measure only the preceding keys.
        if (index < 8) expect(await page.evaluate(() => window.scrollY), `Scroll after ${step.key}`).toBe(before);
    }
}

/**
 * Check usable layout and await the supplied page's fonts before measuring the selected Activity surface and semantic selectors.
 * Blur focus and move the pointer away, optionally save/attach a screenshot under the existing environment switch, then always write and attach raw presentation JSON.
 * Return the actual measurement or its checked creation-disclosure projection. Capture artifacts support review; this method does not assert complete visual parity or alter persisted Activity data.
 */
export async function captureActivityPresentation(page: Page, info: TestInfo, name: string, surface: Locator,
    selectors: string[], creation = false) {

    // Stabilize actual layout, fonts and incidental focus/pointer presentation before preserving evidence.
    await expectUsableFrontendLayout(surface);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(

        /**
         * Remove focus from the currently active HTMLElement in the browser before presentation capture.
         * Read document.activeElement inside the serialized browser callback and do nothing for another active-element kind.
         * This changes only capture presentation and dispatches no command or application navigation.
         */
        function releaseFocus() {
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        });
    await page.mouse.move(0, 0);

    // Screenshots are opt-in, while raw text/control/geometry evidence is retained on every capture.
    const path = info.outputPath(`${name}.png`);
    if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
        await surface.screenshot({path, animations: 'disabled'});
    }
    if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
        await info.attach(name, {path, contentType: 'image/png'});
    }

    // Preserve the complete raw measurement before an optional checked creation-disclosure projection.
    const measured = await readVisiblePresentation(surface, selectors);
    const evidence = JSON.stringify(measured, null, 2);
    await writeFile(info.outputPath(`${name}-presentation.json`), evidence);
    await info.attach(`${name}-presentation`, {body: evidence, contentType: 'application/json'});
    return creation ? projectCreationPermissionDisclosure(surface, measured) : measured;
}

/**
 * Capture the supplied saved-schedule surface and require its visible checklist badge to equal the independently supplied total.
 * Use the common raw text/control/geometry capture before checking exact badge text and visibility.
 * Return those measurements without deriving expected capacity or slot counts from the production calendar.
 */
export async function captureActivitySchedulePresentation(page: Page, info: TestInfo, name: string,
    surface: Locator, total: number) {

    // Capture the saved schedule before checking the separately supplied visible-slot total.
    const selectors = ['h4', 'th', 'small', 'strong', '.badge', '[data-count]', '[data-max]', '.slot', 'button', 'a'];
    const measured = await captureActivityPresentation(page, info, name, surface, selectors);
    const badge = surface.locator('.fs-6').filter({has: page.locator('.bi-card-checklist')}).locator('.badge').first();
    await expect(badge).toHaveText(String(total));
    await expect(badge).toBeVisible();
    return measured;
}

/**
 * Capture the supplied creation surface and check every initial slot's five localized labels and removal accessible name.
 * Use the requested locale's shared message catalogue for wording; inspect actual browser control/label associations, unique IDs, visibility, containment and clipping.
 * Fail with all collected diagnostics and return raw capture evidence. This checks real rendered controls without submitting creation or claiming pixel-for-pixel native parity.
 */
export async function captureActivityCreationPresentation(page: Page, info: TestInfo, name: string, surface: Locator,
    locale: Locale = 'en') {

    // Retain actual creation controls before evaluating localized accessibility and containment.
    const selectors = ['label', 'input:not([type="hidden"])', 'textarea', 'select', 'th', 'td', 'button'];
    const measured = await captureActivityPresentation(page, info, name, surface, selectors, true);

    // Catalogue labels supply wording only; actual DOM associations and bounds are independently inspected.
    const messages = createTranslator(locale);
    const labels = [messages.t('packing.title') + ' *', messages.t('packing.description'),
        messages.t('activity.startTime'), messages.t('activity.endTime'), messages.t('activity.maxParticipants')];
    const failures = await surface.evaluate(

        /**
         * Inspect initial-slot controls in this browser element against the supplied localized field/removal labels.
         * Require five inputs and five labels per slot, exact one-to-one association and usable painted bounds, plus one correctly named remove button.
         * Return collected string diagnostics rather than mutating fields, repairing IDs or replacing the production renderer.
         */
        function inspectInitialSlotLabels(element, expected) {
            const root = element as HTMLElement;
            const failures: string[] = [];
            const slots = root.querySelectorAll<HTMLElement>('#slotArea .slot');
            if (!slots.length) failures.push('No initial slot to review');

            // Every initial field has exactly one readable label inside its slot.
            for (const slot of slots) {
                const controls = slot.querySelectorAll<HTMLInputElement>('input');
                if (controls.length !== 5 || slot.querySelectorAll('label').length !== 5) {
                    failures.push('Initial slot must contain exactly five labelled controls');
                    continue;
                }
                for (const [index, control] of Array.from(controls).entries()) {
                    const label = control.labels?.[0];
                    if (control.labels?.length !== 1 || !label || label.control !== control
                        || !control.id || document.getElementById(control.id) !== control || !slot.contains(label)
                        || label.innerText.replace(/\s+/gu, ' ').trim() !== expected.labels[index]) {
                        failures.push(`Incorrect initial-slot label ${index + 1}`);
                        continue;
                    }
                    const box = label.getBoundingClientRect();
                    const boundary = slot.getBoundingClientRect();
                    if (!label.checkVisibility({opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true})
                        || label.classList.contains('visually-hidden') || box.width <= 0 || box.height <= 0
                        || box.left < boundary.left - 1 || box.right > boundary.right + 1
                        || label.scrollWidth > label.clientWidth + 1) failures.push(`Unreadable initial-slot label ${index + 1}`);
                }
                const remove = slot.querySelectorAll('button');
                if (remove.length !== 1 || remove[0]!.getAttribute('aria-label') !== expected.removeLabel)
                    failures.push('Initial slot removal must keep its localized accessible name');
            }

            return failures;
        }, {labels, removeLabel: messages.t('packing.removeRow')});

    // Report every collected accessibility/layout defect instead of repairing the browser fixture.
    expect(failures, 'Initial-slot labels must remain visible and associated').toEqual([]);
    return measured;
}

/**
 * Prepare one real self-assignment for the supplied plan and slot through the current actor's admitted API.
 * Read warning preview first, then send assigned:true with its actual overlap confirmation and require both responses to succeed.
 * The explicit fixture confirmation prepares a sibling commitment; it does not replace the later browser review or bypass the server's assignment rules.
 */
export async function assignActivityForE2E(request: APIRequestContext, planId: string, slotId: string): Promise<void> {

    // Bind both evidence and command to the exact supplied plan/slot pair.
    const endpoint = `/api/v1/activity-plans/${planId}/slots/${slotId}`;
    const preview = await request.post(`${endpoint}/warnings`, {headers: await commandHeadersForE2E(request), data: {}});
    expect(preview.status()).toBe(200);
    const data = await preview.json() as ActivityWarningPreviewContract;

    // Explicitly confirm this real fixture assignment with the preview returned for the current actor.
    const assigned = await request.put(`${endpoint}/self-assignment`, {
        headers: await commandHeadersForE2E(request), data: {assigned: true, overlapConfirmation: data.overlapConfirmation},
    });
    expect(assigned.status()).toBe(200);
}

/**
 * Create one dated Event, register the configured actor, and create two genuinely linked Activity plans through existing helpers.
 * Assign that actor to the sibling's first saved slot and return target/sibling handles for a later overlap-warning journey.
 * All data is persisted by real operations; the consuming scenario retains its own warning expectations and cleanup.
 */
export async function createActivityOverlapForE2E(request: APIRequestContext) {

    // Real Event attendance is established before either linked Activity fixture is created.
    const event = await createFrontendEventFixture(request);
    expect((await confirmFrontendEventAttendance(request, event.id, {kind: 'save',
        input: {arrivalDate: '2030-06-01', departureDate: '2030-06-04', dietary: ['MEAT']},
    })).status()).toBe(200);

    // Persist only the sibling commitment; the consuming browser journey owns the later target warning/review.
    const target = await createActivityForE2E(request, event.id);
    const sibling = await createActivityForE2E(request, event.id);
    await assignActivityForE2E(request, sibling.id, sibling.view.slots[0]!.id);
    return {target, sibling};
}

/**
 * Read the supplied slot's current edit baseline, then send the caller's canonical sparse patch with that exact If-Match token.
 * Obtain real current actor headers for both requests and require successful baseline/command responses.
 * This performs one fixture edit without substituting fresh evidence after rejection, retrying the write or inferring success from browser state.
 */
export async function patchActivitySlotForE2E(request: APIRequestContext, planId: string, slotId: string,
    values: ActivitySlotPatchContract): Promise<void> {

    // Bind both evidence and command to the exact supplied plan/slot pair.
    const endpoint = `/api/v1/activity-plans/${planId}/slots/${slotId}`;
    const baseline = await request.get(`${endpoint}/edit-baseline`, {headers: await commandHeadersForE2E(request)});
    expect(baseline.status()).toBe(200);
    const {editToken} = await baseline.json() as ActivitySlotBaselineContract;

    // Submit once with the original baseline token; no rejected write is silently replayed.
    const response = await request.patch(endpoint, {
        headers: {...await commandHeadersForE2E(request), 'If-Match': editToken}, data: values,
    });
    expect(response.status()).toBe(200);
}

/**
 * Create the supplied role name through the admitted plan operation, then discover its identity from the real Activity read model.
 * Require the write to succeed and the refreshed allRoles collection to contain exactly one matching title before returning its identifier.
 * No retired response envelope, synthetic role ID or alternate role persistence is used.
 */
export async function createActivityRoleForE2E(request: APIRequestContext, planId: string, name: string): Promise<string> {

    // Require the real mutation receipt before discovering the saved role through the current read model.
    const response = await request.post(`/api/v1/activity-plans/${planId}/roles`, {
        headers: await commandHeadersForE2E(request), data: {name},
    });
    expect(response.status()).toBe(200);
    const view = await readActivityForE2E(request, planId);
    const matching = view.allRoles.filter(role => role.title === name);
    expect(matching).toHaveLength(1);
    return matching[0]!.id;
}
