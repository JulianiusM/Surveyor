/**
 * Owns the two bounded presentation projections used when comparing native and enhanced resource controls.
 * Check exact visible preconditions before projecting the native mobile action separator or the expanded creation-permissions heading from previously captured evidence.
 * The shared browser inspector retains field/visibility semantics, while callers preserve original captures and independent behavior assertions. These helpers neither edit DOM nor omit permission inputs.
 */

import {expect, type Locator} from '@playwright/test';
import type {readVisiblePresentation} from './inspection';

/**
 * Project only the actual expanded creation-permissions heading from a previously captured presentation.
 * Without that heading return the original evidence; otherwise require unique heading, expanded toggle, visible associated panel and unambiguous text/element match.
 * Return a copied projection with that heading and matching bounds removed. Permission controls, values and raw prior captures remain independently available.
 */
export async function projectCreationPermissionDisclosure(surface: Locator, measured: Awaited<ReturnType<typeof readVisiblePresentation>>) {
    const heading = surface.locator('[data-creation-permissions] .accordion-header');
    if (await heading.count() === 0) return measured;
    await expect(heading).toHaveCount(1);
    const toggle = heading.locator('button');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const panelId = await toggle.getAttribute('aria-controls');
    expect(panelId).not.toBeNull();
    await expect(surface.locator(`[id="${panelId}"]`)).toBeVisible();
    const label = (await heading.innerText()).replace(/\s+/gu, ' ').trim();
    expect(label).not.toBe('');

    // Refuse an ambiguous match rather than stripping an unrelated field/value.
    // No permission checkbox, label, input constraint or audience is excluded.
    expect(measured.content.text.split(label)).toHaveLength(2);
    const matches = measured.content.elements.map((element, index) => ({element, index}))
        .filter(({element}) => element.text === label);
    expect(matches.length).toBeLessThanOrEqual(1);
    const omitted = matches[0]?.index;
    return {...measured, content: {...measured.content, text: measured.content.text.replace(label, '').replace(/\s+/gu, ' ').trim(),
            elements: measured.content.elements.filter((_element, index) => index !== omitted)},
        geometry: measured.geometry.filter((_bounds, index) => omitted === undefined || index !== omitted + 1)};
}
