/**
 * Owns real browser usability and reachable-action checks used before E2E workflow assertions.
 * Inspect Refresh/header and mobile-row geometry plus actual field names/clipping, and release obscuring ordinary successful notices through their accessible Close controls.
 * Errors and durable reconciliation feedback retain their existing owners. These helpers alter no stylesheet, saved data or command outcome and load no database fixture infrastructure.
 */

import {expect, type Locator, type Page} from '@playwright/test';

/**
 * Dismiss currently accessible ordinary successful frontend notifications through their real Close buttons.
 * Bound work by the initial button count and reselect after each actual click so removal or natural expiry does not reuse a stale positional locator.
 * Errors and durable reconciliation feedback are outside the selector; this helper does not clear command outcomes or acknowledge uncertain delivery.
 */
export async function dismissFrontendSuccessNotifications(page: Page): Promise<void> {

    // A modal can leave background notices painted but inaccessible. Select its
    // actual accessible Close controls, excluding errors and durable feedback.
    const closes = page.getByRole('button').and(page.locator(
        '[data-frontend-notices] .frontend-notification.alert-success.alert-dismissible > button.btn-close'));
    const initialCount = await closes.count();
    for (let remaining = initialCount; remaining > 0; remaining--) {

        // Normal dismissal changes the list; retain no positional locator from
        // the previous iteration. Natural expiry can already have emptied it.
        if (!await closes.count()) return;
        const close = closes.first();
        await expect(close).toHaveAccessibleName(/\S/u);
        await close.click();
    }
}

/**
 * Require exactly one usable compact Refresh heading action in the supplied enhanced surface.
 * Check its visible/enabled name, title and icon, then independently require adequate dimensions, header containment and no overlap with heading/sibling actions.
 * This asserts actual rendered geometry before comparison; it neither removes the action nor establishes that its read command succeeded.
 */
export async function expectEmbeddedFrontendRefresh(surface: Locator): Promise<void> {

    // Identify the one real heading action before testing geometry against independently selected bounds.
    const refresh = surface.locator('.frontend-page-heading-actions').getByRole('button', {name: 'Refresh', exact: true});
    await expect(refresh).toHaveCount(1);
    await expect(refresh).toBeVisible();
    await expect(refresh).toBeEnabled();
    await expect(refresh).toHaveAttribute('title', 'Refresh');
    await expect(refresh.locator('.bi')).toHaveCount(1);
    await expect(surface.locator('.bi-arrow-clockwise')).toHaveCount(1);
    const geometry = await refresh.evaluate(

        /**
         * Measure the actual Refresh button, containing header, heading and sibling actions inside the browser.
         * Return button dimensions and geometric containment/overlap observations, allowing normal wrapping within the header.
         * The enclosing test supplies minimum-size and no-overlap expectations; no node, style or scroll position is changed here.
         */
        function inspectRefresh(control) {
            const header = control.closest('.card-header')!.getBoundingClientRect();
            const own = control.getBoundingClientRect();
            const heading = control.closest('.frontend-page-heading')!.querySelector('h1')!.getBoundingClientRect();
            const actions = [...control.closest('.frontend-page-heading-actions')!.querySelectorAll('a,button')]
                .filter(action => action !== control).map(action => action.getBoundingClientRect());

            // Header controls can wrap together on narrow screens. They must stay
            // inside the header and cannot paint over the title or another action.
            return {width: own.width, height: own.height,
                contained: own.left >= header.left - 1 && own.right <= header.right + 1
                    && own.top >= header.top - 1 && own.bottom <= header.bottom + 1,
                overlaps: [heading, ...actions].some(box => Math.min(own.right, box.right) - Math.max(own.left, box.left) > 1
                    && Math.min(own.bottom, box.bottom) - Math.max(own.top, box.top) > 1)};
        });

    // The measured browser rectangles face explicit usability limits rather than being accepted as their own expectation.
    expect(geometry.width).toBeGreaterThanOrEqual(30);
    expect(geometry.height).toBeGreaterThanOrEqual(30);
    expect(geometry.contained).toBe(true);
    expect(geometry.overlaps).toBe(false);
}

/**
 * Require the selected card's archival, Duplicate and Delete actions to occupy usable separate full-width rows.
 * Read the actual footer row bounds, then check each visible/enabled action's positive height, aligned width and nonoverlap with the previous row.
 * This observes ordinary phone layout and performs no card mutation or geometry correction.
 */
export async function expectMobileOverviewActionRows(card: Locator): Promise<void> {
    const row = card.locator(':scope > .card-footer > .frontend-action-row');
    const rowBounds = (await row.boundingBox())!;
    expect(rowBounds.width).toBeGreaterThan(0);
    const actions = [row.getByRole('button', {name: /^Archival and visibility for /u}),
        row.getByRole('link', {name: 'Duplicate', exact: true}),
        row.getByRole('button', {name: 'Delete', exact: true})];
    let previousBottom = rowBounds.y;
    for (const action of actions) {
        await expect(action).toBeVisible();
        await expect(action).toBeEnabled();
        const bounds = (await action.boundingBox())!;
        expect(bounds.height).toBeGreaterThan(0);
        expect(Math.abs(bounds.x - rowBounds.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(bounds.width - rowBounds.width)).toBeLessThanOrEqual(1);
        expect(bounds.y).toBeGreaterThanOrEqual(previousBottom - 1);
        previousBottom = bounds.y + bounds.height;
    }
}

/**
 * Inspect actual visible headings, labels, actions and form controls in the supplied built frontend surface.
 * Require positive surface area, meaningful accessible names for ordinary fields and no horizontal clipping by enclosing hidden/clip overflow; intentional table scrolling and clipped alternate controls retain their separate treatment.
 * Fail with collected diagnostics without repairing layout or requiring unrelated native wrapper/for attributes.
 */
export async function expectUsableFrontendLayout(surface: Locator): Promise<void> {
    const failures = await surface.evaluate(

        /**
         * Collect actual browser surface, field-naming and horizontal clipping defects for the supplied root.
         * Skip unpainted/intentional clipped alternates, inspect accessible labels/title/ARIA for real fields and check non-table controls against clipping ancestors.
         * Return diagnostics only; the enclosing assertion chooses failure and this callback performs no layout or accessibility repair.
         */
        function inspectClipping(root) {
            const failures: string[] = [];
            const rootBox = root.getBoundingClientRect();
            if (rootBox.width <= 0 || rootBox.height <= 0) failures.push('Surface has no visible area');
            for (const element of root.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6,label,button,input,select,textarea')) {
                if (!element.checkVisibility({opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true})) continue;
                const style = getComputedStyle(element);
                if (style.clip !== 'auto' || style.clipPath !== 'none') continue;
                const box = element.getBoundingClientRect();
                if (box.width <= 0 || box.height <= 0) continue;
                if (element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement) {

                    // Native mismatched/empty for attributes are not a migration
                    // requirement. Check actual accessible naming in the new renderer,
                    // including slotted controls and explicit ARIA references.
                    const labelledBy = (element.getAttribute('aria-labelledby') ?? '').split(/\s+/u)
                        .some(id => !!document.getElementById(id)?.textContent?.trim());
                    const named = !!element.getAttribute('aria-label')?.trim() || labelledBy
                        || Array.from(element.labels ?? []).some(label => !!label.textContent?.trim())
                        || !!element.getAttribute('title')?.trim();
                    if (!named) failures.push(`Unnamed ${element.tagName}: ${element.id || element.getAttribute('name') || element.type}`);
                }

                // A semantic table's intentionally wide cells remain reachable through
                // its scroll owner. This check targets clipped ordinary controls.
                if (element.closest('.table-responsive, table')) continue;
                for (let parent = element.parentElement; parent && root.contains(parent); parent = parent.parentElement) {
                    const overflow = getComputedStyle(parent).overflowX;
                    if (overflow !== 'hidden' && overflow !== 'clip') continue;
                    const boundary = parent.getBoundingClientRect();
                    if (box.left < boundary.left - 2 || box.right > boundary.right + 2) {
                        failures.push(`${element.tagName}: ${element.innerText || element.getAttribute('aria-label') || element.id}`);
                        break;
                    }
                }
            }
            return failures;
        });

    // Preserve the complete diagnostic collection; the fixture never fixes clipped or unnamed product controls.
    expect(failures, 'Visible headings, labels and actions must remain reachable').toEqual([]);
}
