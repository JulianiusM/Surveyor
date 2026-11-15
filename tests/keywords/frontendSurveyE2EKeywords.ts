/**
 * Creates integrated Survey fixtures and observes real command delivery, saved response projections and browser
 * layout.
 * Wide fixtures persist recurring columns so native table overflow, sticky participant identity and reachable answers
 * can be tested through actual DOM geometry.
 * Measurements retain original content/styles/pixels and glyph hit-testing; no fabricated table, response interception
 * or CSS substitution establishes these witnesses.
 * Scenarios own final assertions and browser/fixture lifetime; these helpers use actual production creation and
 * versioned API boundaries.
 */

import type {TestValueFactory} from '../../src/types/tests/TestTypes';
import type {FrontendSurveyE2EKeywordsCreateFrontendSurveyFixtureOptionsWide, TestSurveyActionView} from '../../src/types/tests/TestFrontendTypes';
import type {SurveyStickyParticipantExpectation} from '../../src/types/tests/TestDomainTypes';
import {expect, type APIRequestContext, type Locator, type Page, type TestInfo} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {createE2ELogin, createE2ESurvey} from '../factories/e2eCoreFactory';
import {createResourceViaForm} from './resources/creation';
import {loginForE2E} from './identity/commands';
import {readVisiblePresentation} from './presentation/inspection';
import {expectUsableFrontendLayout} from './presentation/layout';
import {frontendEventHeaders} from './frontendEventE2EKeywords';

/**
 * Log in through the real fixture account and create a uniquely titled Survey with the supplied description.
 * The wide option appends recurring native-form choices to produce real table overflow, then every fixture adds a
 * last-Friday choice through the generated combination endpoint.
 * Require successful persistence and return the created resource descriptor; this does not submit ballots or
 * manufacture a rendered table.
 */
export async function createFrontendSurveyFixture(request: APIRequestContext, description = '', options: FrontendSurveyE2EKeywordsCreateFrontendSurveyFixtureOptionsWide = {}) {
    await loginForE2E(request, createE2ELogin());
    const input = createE2ESurvey();
    input.title = input.form.title = `P4 monthly survey ${randomUUID().slice(0, 8)}`;
    input.form.description = description;
    if (options.wide) {

        // Enough real recurring columns force both tables to overflow even at
        // desktop width. The versioned creation command persists all choices.
        const weekdays = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;
        for (let index = 1; index < 28; index++) {
            Object.assign(input.form, {[`combinations[${index}][weekday]`]: weekdays[index % weekdays.length],
                [`combinations[${index}][week]`]: String(Math.floor(index / weekdays.length) + 1)});
        }
    }
    const resource = await createResourceViaForm(request, input);
    expect((await request.post(`/api/v1/surveys/${resource.id}/combinations`, {
        headers: await frontendEventHeaders(request), data: {weekday: 'FRI', nthWeek: 'LAST'},
    })).status()).toBe(200);
    return resource;
}

/**
 * Read id through the real Survey API with Session-derived headers and require HTTP200.
 * Require the response families and Profile/capability fields needed by these action-oriented scenarios before
 * returning the decoded view.
 * Those explicit expectations assume the fixture actor's admission; they do not claim every restricted Survey
 * projection exposes those fields.
 */
export async function readSurveyForE2E(request: APIRequestContext, id: string): Promise<TestSurveyActionView> {
    const response = await request.get(`/api/v1/surveys/${id}`, {headers: await frontendEventHeaders(request)});
    expect(response.status()).toBe(200);
    const view: TestSurveyActionView = await response.json();
    expect(view.responses).toBeDefined();
    expect(view.ownAnswers).toBeDefined();
    expect(typeof view.profileName).toBe('string');
    expect(view.capabilities).toBeDefined();
    return view;
}

/**
 * Arm a response observation for this Survey's exact suffix and method, then invoke act once.
 * Require the caller-selected response status, default200, to distinguish generated command delivery from a merely
 * changed visible card.
 * This helper neither intercepts HTTP nor proves persistence, which remains an independent scenario assertion.
 */
export async function observeSurveyCommand(page: Page, id: string, suffix: string, method: string,
    act: TestValueFactory<Promise<unknown>>, status = 200): Promise<void> {
    const response = page.waitForResponse(result => result.request().method() === method
        && new URL(result.url()).pathname === `/api/v1/surveys/${id}${suffix}`);
    await act();
    expect((await response).status()).toBe(status);
}

/**
 * Require a usable real surface, settle fonts/focus/pointer and record the requested visible control/style/geometry
 * projection.
 * When the screenshot flag is true, save and attach its unmodified element pixels under TestInfo's output owner.
 * Always attach measured JSON and return it for comparison; failed expectations are never repaired by rewriting
 * evidence.
 */
export async function captureSurveyPresentation(page: Page, info: TestInfo, name: string, surface: Locator,
    selectors: string[]) {
    await expectUsableFrontendLayout(surface);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(

        /**
         * Blur the actual active HTML element before the enclosing Survey presentation measurement.
         * This removes transient focus appearance without changing DOM structure, input values or production styling.
         * When focus is outside an HTMLElement the callback leaves it untouched.
         */
        function releaseFocus() {
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        });
    await page.mouse.move(0, 0);
    const path = info.outputPath(name + '.png');
    if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
        await surface.screenshot({path, animations: 'disabled'});
    }
    if (process.env.E2E_FRONTEND_STATE_SCREENSHOTS === 'true') {
        await info.attach(name, {path, contentType: 'image/png'});
    }
    const presentation = await readVisiblePresentation(surface, selectors);
    await info.attach(name + '-presentation', {body: JSON.stringify(presentation, null, 2), contentType: 'application/json'});
    return presentation;
}

/**
 * Measure the supplied real card's full dimensions and visible header/body/content surfaces relative to its own
 * origin.
 * The browser callback selects headings, forms, tables and notices using actual visibility, returning original boxes
 * without subtracting Refresh or other controls.
 * The caller separately checks the expected structure and text; this read does not alter layout.
 */
export async function readSurveyCardLayout(card: Locator) {
    return card.evaluate(

        /**
         * Collect the actual card origin, direct header/body and visible child content rectangles in browser context.
         * Convert positions to card-relative coordinates while preserving native width/height for every selected
         * surface.
         * The selector/visibility projection defines this fixture's measured structure, not an application-rendering
         * substitute.
         */
        function inspectSurveyCard(element) {
            const root = element as HTMLElement;
            const origin = root.getBoundingClientRect();
            const body = root.querySelector<HTMLElement>(':scope > .card-body')!;
            const content = Array.from(body.querySelectorAll<HTMLElement>('h2, form, .table-responsive, .status-notice'))
                .filter(surface => surface.checkVisibility({opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true}));
            const surfaces = [root.querySelector<HTMLElement>(':scope > .card-header')!, body, ...content];
            const boxes = surfaces.map(surface => {
                const rectangle = surface.getBoundingClientRect();
                return {x: rectangle.left - origin.left, y: rectangle.top - origin.top,
                    width: rectangle.width, height: rectangle.height};
            });
            return {width: origin.width, height: origin.height, boxes};
        });
}

/**
 * Require positive card dimensions and exactly nine positive-sized expected surfaces in the supplied measurement.
 * This structure protects the header/body, headings, forms and table-or-empty areas used by the current fixture.
 * Text, order and visual comparison remain separate scenario assertions; these scalar checks alone do not establish
 * content correctness.
 */
export function expectSurveyCardLayout(layout: Awaited<ReturnType<typeof readSurveyCardLayout>>): void {
    expect(layout.width).toBeGreaterThan(0);
    expect(layout.height).toBeGreaterThan(0);
    expect(layout.boxes).toHaveLength(9);
    for (const box of layout.boxes) {
        expect(box.width).toBeGreaterThan(0);
        expect(box.height).toBeGreaterThan(0);
    }
}

/**
 * Measure document/body/main horizontal bounds and actual reachable window scroll in browser context.
 * Attempt a native horizontal scroll, restore the original viewport and retain samples of offscreen clipped radio
 * boxes for diagnosis.
 * Return unmodified geometry/CSS evidence so callers can distinguish harmless clipped inputs from document-level
 * overflow.
 */
export async function readSurveyPageOverflow(page: Page) {
    return page.evaluate(

        /**
         * Read document widths, body/main bounds and overflow styles, including actual horizontal travel when
         * scrolling toward the document edge.
         * Restore the original x/y viewport before collecting escaped-radio samples and returning the measured
         * snapshot.
         * Only public viewport scrolling changes temporarily; no element styles, boxes or content are substituted.
         */
        function inspectPageOverflow() {
            const root = document.documentElement;
            const body = document.body;
            const main = document.querySelector<HTMLElement>('main')!;
            const initialX = window.scrollX;
            const initialY = window.scrollY;
            const bodyBox = body.getBoundingClientRect();
            const mainBox = main.getBoundingClientRect();

            // Attempt the actual public document scroll, then restore the original
            // viewport before subsequent snapshots or component reachability checks.
            window.scrollTo({left: root.scrollWidth, top: initialY, behavior: 'instant'});
            const reachableScrollX = window.scrollX;
            window.scrollTo({left: initialX, top: initialY, behavior: 'instant'});
            const escapedRadios = [];
            for (const input of document.querySelectorAll<HTMLElement>('main .btn-check')) {
                const box = input.getBoundingClientRect();
                if (box.right <= root.clientWidth && box.left >= 0) continue;
                escapedRadios.push({left: box.left, right: box.right, width: box.width,
                    position: getComputedStyle(input).position, clip: getComputedStyle(input).clip});
            }
            return {clientWidth: root.clientWidth, scrollWidth: root.scrollWidth,
                htmlOverflowX: getComputedStyle(root).overflowX, bodyOverflowX: getComputedStyle(body).overflowX,
                body: {x: bodyBox.x, width: bodyBox.width, height: bodyBox.height},
                main: {x: mainBox.x, width: mainBox.width, height: mainBox.height},
                reachableScrollX, escapedRadioCount: escapedRadios.length, escapedRadioSamples: escapedRadios.slice(0, 5)};
        });
}

/**
 * Attach the supplied page's actual overflow measurement under the case's report owner.
 * Require document width, real horizontal travel and main bounds to remain within the viewport with the existing
 * one-pixel tolerance.
 * These independent measures prevent a hidden scrollbar from masquerading as contained usable tables; table-local
 * reachability is tested separately.
 */
export async function expectSurveyPageContained(page: Page, info: TestInfo, name: string): Promise<void> {
    const overflow = await readSurveyPageOverflow(page);
    await info.attach(name, {body: JSON.stringify(overflow, null, 2), contentType: 'application/json'});

    // A hidden document scrollbar would conceal the defect rather than keep
    // every column in its existing usable table viewport. Check both measures.
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
    expect(Math.abs(overflow.reachableScrollX)).toBeLessThanOrEqual(1);
    expect(overflow.main.x).toBeGreaterThanOrEqual(-1);
    expect(overflow.main.x + overflow.main.width).toBeLessThanOrEqual(overflow.clientWidth + 1);
}

/**
 * Exercise native horizontal scrolling in the supplied real overflowing Survey table viewport.
 * Reset earlier scroll state, measure sticky header/participant and final-answer positions, reveal the last column and
 * compare their actual movement/visible width.
 * Return the measured width/overflow/travel after requiring stable sticky identities and a reachable final answer; no
 * CSS, response or rendered column is replaced.
 */
export async function scrollSurveyTable(table: Locator) {
    const viewport = table.locator('..');
    await viewport.scrollIntoViewIfNeeded();

    // A viewport resize reuses the actual already-scrolled table. Establish the
    // real left edge before measuring another native scroll movement.
    await viewport.evaluate(

        /**
         * Set the real table viewport's scrollLeft to zero before an independent movement measurement.
         * The enclosing Playwright assertion waits for the observed value so a prior viewport or screenshot's scroll
         * state cannot supply the baseline.
         * Only native scroll position changes; dimensions and sticky styling remain production-owned.
         */
        function resetInitialScroll(element) { (element as HTMLElement).scrollLeft = 0; });
    await expect.poll(() => viewport.evaluate(element => element.scrollLeft)).toBe(0);
    const before = await viewport.evaluate(

        /**
         * Read actual viewport width/overflow and the sticky header, first participant and final answer's initial left
         * positions.
         * The enclosing helper requires genuine overflow and production sticky CSS before performing the subsequent
         * scroll.
         * This browser callback only measures existing elements and returns scalar geometry.
         */
        function measureInitialScroll(element) {
            const root = element as HTMLElement;
            const header = root.querySelector<HTMLElement>('thead .sticky-col')!;
            const participant = root.querySelector<HTMLElement>('tbody .sticky-col')!;
            const final = root.querySelector<HTMLElement>('tbody tr td:last-child')!;
            return {width: root.clientWidth, overflow: root.scrollWidth - root.clientWidth,
                header: header.getBoundingClientRect().left, participant: participant.getBoundingClientRect().left,
                final: final.getBoundingClientRect().left};
        });
    expect(before.overflow).toBeGreaterThan(100);
    await expect(table.locator('thead .sticky-col')).toHaveCSS('position', 'sticky');
    await expect(table.locator('tbody .sticky-col').first()).toHaveCSS('position', 'sticky');

    // Set only the public DOM scroll position. Native layout and sticky CSS
    // perform the movement; no response, document or rendered column is replaced.
    await viewport.evaluate(

        /**
         * Scroll the actual table viewport toward its full native scrollWidth.
         * The browser clamps to its real maximum while production sticky rules retain the participant/header
         * positions.
         * The enclosing helper waits for travel and measures final-column reachability; no content or styling is
         * changed.
         */
        function revealFinalColumn(element) {
            const root = element as HTMLElement;
            root.scrollLeft = root.scrollWidth;
        });
    await expect.poll(() => viewport.evaluate(element => element.scrollLeft)).toBeGreaterThan(100);
    const after = await viewport.evaluate(

        /**
         * Read the viewport, sticky identity cells and final answer rectangles after actual horizontal travel.
         * Compute final visible width using both viewport and participant edges so overlap cannot count as reachable
         * answer content.
         * Return original positions and scroll state for independent movement/bounds assertions.
         */
        function measureScrolledTable(element) {
            const root = element as HTMLElement;
            const bounds = root.getBoundingClientRect();
            const header = root.querySelector<HTMLElement>('thead .sticky-col')!.getBoundingClientRect();
            const participant = root.querySelector<HTMLElement>('tbody .sticky-col')!.getBoundingClientRect();
            const final = root.querySelector<HTMLElement>('tbody tr td:last-child')!.getBoundingClientRect();
            return {scroll: root.scrollLeft, header: header.left, participant: participant.left,
                final: final.left, finalRight: final.right, viewportRight: bounds.left + root.clientWidth,
                finalVisibleWidth: Math.min(final.right, bounds.left + root.clientWidth) - Math.max(final.left, participant.right)};
        });
    expect(Math.abs(after.header - before.header)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.participant - before.participant)).toBeLessThanOrEqual(1);
    expect(before.final - after.final).toBeGreaterThan(100);
    expect(after.finalRight).toBeLessThanOrEqual(after.viewportRight + 1);
    expect(after.finalVisibleWidth).toBeGreaterThan(20);
    return {width: before.width, overflow: before.overflow, scroll: after.scroll};
}

/**
 * Scan rendered participant-name glyphs in the supplied table's sticky column until the first intercepted glyph in
 * each text node.
 * Record a covering element when the topmost hit falls outside the identity cell and require no covered identities
 * after scrolling.
 * Actual text ranges and elementFromPoint expose interception/paint defects that a fixed coordinate, z-index or
 * sticky-position check could miss.
 */
export async function expectSurveyStickyParticipantVisible(table: Locator): Promise<void> {
    const covered = await table.locator('tbody .sticky-col').evaluateAll(

        /**
         * Walk the actual sticky cells' text nodes and inspect the center of each positive-sized nonblank glyph
         * rectangle.
         * Record the participant text and covering element when the topmost hit is absent or outside that cell,
         * without changing the DOM.
         * Return coverage evidence for the enclosing assertion; the callback does not infer usability merely from
         * declared CSS.
         */
        function inspectStickyNamePaint(cells) {
            const covered: Array<SurveyStickyParticipantExpectation> = [];
            for (const cell of cells) {
                const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
                let node: Node | null;
                while ((node = walker.nextNode())) {
                    const text = node.textContent ?? '';
                    for (let index = 0; index < text.length; index++) {
                        if (!text[index]!.trim()) continue;
                        const range = document.createRange();
                        range.setStart(node, index);
                        range.setEnd(node, index + 1);
                        const glyph = range.getBoundingClientRect();
                        if (!glyph.width || !glyph.height) continue;

                        // Measure the rendered glyph, not a fixed coordinate, column
                        // width or z-index value that could reproduce the defect.
                        const top = document.elementFromPoint(glyph.x + glyph.width / 2, glyph.y + glyph.height / 2);
                        if (!top || !cell.contains(top)) {
                            covered.push({name: text.trim(), coveredBy: top?.tagName ?? 'outside viewport'});
                            break;
                        }
                    }
                }
            }
            return covered;
        });
    expect(covered, 'Scrolled choices must not cover the sticky participant name').toEqual([]);
}
