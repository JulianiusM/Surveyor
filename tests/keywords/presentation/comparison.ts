/**
 * Owns the two bounded presentation projections used when comparing native and enhanced resource controls.
 * Check exact visible preconditions before projecting the native mobile action separator or the expanded creation-permissions heading from previously captured evidence.
 * The shared browser inspector retains field/visibility semantics, while callers preserve original captures and independent behavior assertions. These helpers neither edit DOM nor omit permission inputs.
 */

import {expect, type Locator} from '@playwright/test';
import {readVisiblePresentation} from './inspection';

/**
 * Project only the actual expanded creation-permissions heading from a previously captured presentation.
 * Without that heading return the original evidence; otherwise require a unique heading, its expanded toggle and the visible associated panel.
 * Return a copied projection with that heading and matching bounds removed. Permission controls, values and raw prior captures remain independently available.
 */
export async function projectCreationPermissionDisclosure(surface: Locator, measured: Awaited<ReturnType<typeof readVisiblePresentation>>) {
    const headingSelector = '[data-creation-permissions] .accordion-header';
    const heading = surface.locator(headingSelector);
    if (await heading.count() === 0) return measured;
    await expect(heading).toHaveCount(1);
    const toggle = heading.locator('button');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const panelId = await toggle.getAttribute('aria-controls');
    expect(panelId).not.toBeNull();
    await expect(surface.locator(`[id="${panelId}"]`)).toBeVisible();
    const label = (await heading.innerText()).replace(/\s+/gu, ' ').trim();
    expect(label).not.toBe('');

    // A nearby field or selected Event can repeat the same wording.
    // Identify the measured toggle by position and omit only its actual heading node from the text.
    expect(measured.content.text).toContain(label);
    const surfaceBounds = (await surface.boundingBox())!;
    const toggleBounds = (await toggle.boundingBox())!;
    const x = toggleBounds.x - surfaceBounds.x;
    const y = toggleBounds.y - surfaceBounds.y;
    const matches = measured.content.elements.map((element, index) => ({element, index}))
        .filter(({element, index}) => element.text === label
            && Math.abs(measured.geometry[index + 1]!.x - x) < 1
            && Math.abs(measured.geometry[index + 1]!.y - y) < 1);
    expect(matches).toHaveLength(1);
    const omitted = matches[0]!.index;
    const projected = await readVisiblePresentation(surface, [], false, headingSelector);
    return {...measured, content: {...measured.content, text: projected.content.text,
            elements: measured.content.elements.filter((_element, index) => index !== omitted)},
        geometry: measured.geometry.filter((_bounds, index) => index !== omitted + 1)};
}
