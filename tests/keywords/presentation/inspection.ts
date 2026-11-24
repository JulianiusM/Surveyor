/**
 * Owns actual browser field/text/style/geometry observations shared by E2E presentation journeys.
 * The serialized inspector and all of its local visibility, clipping and effective-control helpers remain together; public readers select actual controls or one surface without copying that implementation.
 * Callers supply independent comparison expectations and choose meaningful selectors. This owner observes existing DOM and starts no HTTP command, ORM connection or application fixture.
 */

import type {BrowserPresentationSelection} from '../../../src/types/tests/TestFrontendTypes';
import {expect, type Locator} from '@playwright/test';

/**
 * Read the supplied Playwright control collection through the shared serialized browser inspector.
 * Return the actual ordered field contracts after painted-control/associated-label selection, without treating names or wrapper markup as behavior.
 * The caller chooses meaningful controls and independent expected values; this read changes no DOM, request or saved state.
 */
export async function readControlContracts(controls: Locator) {
    const result = await controls.evaluateAll(inspectBrowserPresentation, {selectors: null, generatedToken: false});
    return result.fields;
}

/**
 * Read painted meaningful secondary instruction colors from the supplied ledger/history/dialog surface.
 * Prefer its modal body when present, then poll until at least one nonempty visible instruction is available and return actual computed colors.
 * This observes existing presentation after native opening; it neither restyles text nor claims every secondary element is semantically required.
 */
export async function readSecondaryInstructionColors(surface: Locator): Promise<string[]> {

    // A dialog's subtitle is new contextual presentation, not a native body
    // instruction. Ordinary history/ledger callers already select their region.
    await expect(surface).toBeVisible();
    const body = surface.locator('.modal-body');
    const content = await body.count() ? body : surface;

    // Native opening can finish asynchronously after the delegated button click.
    // Read painted instructions after that lifecycle, independent of their tag.
    await expect.poll(readColors, {message: 'Meaningful secondary instructions must be painted before comparison'})
        .not.toHaveLength(0);
    return readColors();

    /**
     * Read the current selected content's secondary-instruction nodes inside the browser.
     * Return computed color strings only for visible nonempty text, allowing the enclosing poll to observe actual opening readiness.
     * No CSS, text, locale or application state is modified by this observation.
     */
    function readColors(): Promise<string[]> {
        return content.locator('.text-secondary').evaluateAll(

            /**
             * Filter the supplied browser nodes by actual visibility and nonempty text, then read their computed text colors.
             * Return colors in DOM order without normalizing them into an expected theme or selecting another surface.
             * The enclosing Playwright reader owns retries and assertion failure; this serialized callback performs no application command.
             */
            function inspectInstructions(elements) {
                return elements.filter(element => element.checkVisibility({opacityProperty: true, visibilityProperty: true})
                    && !!element.textContent?.trim()).map(element => getComputedStyle(element).color);
            });
    }
}

/**
 * Read the supplied unique surface's painted text, selected semantic controls, computed styles and relative geometry.
 * Use the same self-contained browser inspector as control readers; optionally replace the observed generated token in text for stable comparison.
 * Return the selected elements and surface evidence in DOM order. A caller may omit one identified node from the
 * surface text projection without changing the observed controls or the page.
 */
export async function readVisiblePresentation(surface: Locator, selectors: string[], generatedToken = false,
    omitSurfaceTextSelector?: string) {
    await expect(surface).toHaveCount(1);
    const result = await surface.evaluateAll(inspectBrowserPresentation, {selectors, generatedToken, omitSurfaceTextSelector});
    return result.presentation!;
}

/**
 * Inspect supplied actual browser roots for either field contracts or one surface's selected painted presentation.
 * Keep all visibility, clipping, text traversal, geometry and effective input semantics in this serialized function's local helpers so Playwright captures no test-process closure.
 * Return ordered fields and optional text/style/relative-bound evidence without cloning, removing, restyling or submitting application nodes.
 */
function inspectBrowserPresentation(roots: Element[], selection: BrowserPresentationSelection) {

    // Select actual roots and the requested observation mode without capturing test-process state in this browser function.
    const root = roots[0] as HTMLElement | undefined;
    const origin = root?.getBoundingClientRect();
    const token = selection.generatedToken ? root?.querySelector('h3')?.textContent?.trim() : undefined;
    const elements = selection.selectors === null ? roots
        : selection.selectors.length ? [...root!.querySelectorAll<HTMLElement>(selection.selectors.join(','))] : [];

    // Field evidence includes painted controls and genuinely associated visible toggle labels in the selected DOM order.
    const selected = elements.filter(controlExposed);
    const fields = selected.map(contract);
    if (selection.selectors === null) return {fields, presentation: null};

    // Whole-surface text/style and local geometry are additional evidence only in presentation mode.
    const content = selected.map(presentationElement);
    return {fields, presentation: {content: {text: visibleText(root!), style: appearance(root!), elements: content},
            geometry: [{x: origin!.x, y: 0, width: origin!.width, height: origin!.height}, ...selected.map(bounds)]}};

    /**
     * Decide whether this supplied element contributes a meaningful field contract.
     * Ordinary visible controls qualify directly; a clipped checkbox/radio also qualifies when one actual associated label is visible.
     * Return only eligibility, preserving its real checked/value/disabled semantics rather than manufacturing a visible replacement control.
     */
    function controlExposed(element: Element): boolean {
        if (visible(element)) return true;
        if (element instanceof HTMLInputElement && (element.type === 'radio' || element.type === 'checkbox'))
            return Array.from(element.labels ?? []).some(visible);
        return false;
    }

    /**
     * Apply the browser visibility predicate and reject an actual zero-area CSS clip on the element or any ancestor.
     * Keep scrolling and partial clipping independent from this empty-region test.
     * Return a boolean without changing the node or claiming viewport attention, accessibility completeness or successful interaction.
     */
    function visible(element: Element): boolean {
        if (!element.checkVisibility({opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true})) return false;
        for (let current: Element | null = element; current; current = current.parentElement)
            if (zeroClip(current)) return false;
        return true;
    }

    /**
     * Recognize the existing zero-area inset clip or an absolute/fixed empty rectangular clip on the supplied element.
     * Read actual computed style and parsed rectangle edges, preserving ordinary and partially clipped regions.
     * This narrow predicate changes no classes and does not infer clipping merely from a label or framework name.
     */
    function zeroClip(element: Element): boolean {
        const style = getComputedStyle(element);
        if (style.clipPath === 'inset(50%)') return true;
        if (style.position !== 'absolute' && style.position !== 'fixed') return false;
        const rectangle = /^rect\((.*)\)$/u.exec(style.clip);
        if (!rectangle) return false;
        const edges = rectangle[1]!.split(/[,\s]+/u).map(Number.parseFloat);
        return edges.length === 4 && (edges[2]! <= edges[0]! || edges[1]! <= edges[3]!);
    }

    /**
     * Read painted text from the supplied element, omitting clipped descendants and any specifically selected surface node.
     * Normalize whitespace and optionally substitute the single observed generated-token text for comparison stability.
     * Ordinary subtrees retain browser innerText; this projection removes no arbitrary authored words or DOM nodes.
     */
    function visibleText(element: Element): string {
        const omitted = [...element.querySelectorAll('*')].filter(zeroClip);
        if (element === root && selection.omitSurfaceTextSelector) {
            const selected = element.querySelector(selection.omitSurfaceTextSelector);
            if (!selected) throw new Error('The named surface text omission is missing');
            omitted.push(selected);
        }
        const text = omitted.length ? textWithoutClipped(element, omitted) : (element as HTMLElement).innerText;
        const normalized = text.replace(/\s+/gu, ' ').trim();
        return token ? normalized.replace(token, '[generated migration token]') : normalized;
    }

    /**
     * Read this subtree while excluding only the supplied actual zero-area clip regions.
     * Reuse untouched subtree innerText; otherwise walk child text and rendered elements, retaining line breaks at real block/table/list boundaries and inline punctuation adjacency.
     * Return observed text without constructing a general browser layout engine or modifying hidden/native controls.
     */
    function textWithoutClipped(element: Element, clipped: Element[]): string {
        if (clipped.includes(element)) return '';
        if (!clipped.some(element.contains.bind(element))) return (element as HTMLElement).innerText;
        let text = '';
        for (const child of element.childNodes) {
            if (child.nodeType === Node.TEXT_NODE) text += child.textContent ?? '';
            else if (child instanceof HTMLElement) {
                const display = getComputedStyle(child).display;

                // A hidden subtree's own innerText can fall back to textContent.
                // Keep it omitted, while display:contents retains its painted children.
                if (!visible(child) && display !== 'contents') continue;
                if (child.tagName === 'BR') text += '\n';
                else {
                    const content = textWithoutClipped(child, clipped);

                    // Inline wrappers keep punctuation/word adjacency. Real
                    // block/table boundaries retain the separation innerText
                    // supplies to the untouched native comparator.
                    const boundary = display === 'block' || display === 'flex' || display === 'grid'
                        || display.startsWith('table') || display === 'list-item';
                    text += boundary ? '\n' + content + '\n' : content;
                }
            }
        }
        return text;
    }

    /**
     * Pair this selected element's visible text and computed appearance with its already captured field contract.
     * Also identify an actual Refresh icon/button whose accessible name matches the covered English/German labels.
     * The positional field reference preserves the inspector's selected order and supplies no new action or control implementation.
     */
    function presentationElement(element: Element, index: number) {
        return {text: visibleText(element), style: appearance(element), field: fields[index] ?? null,
            refresh: element instanceof HTMLButtonElement && !!element.querySelector('.bi-arrow-clockwise')
                && ['Refresh', 'Aktualisieren'].includes(element.getAttribute('aria-label') ?? '')};
    }

    /**
     * Measure this selected element relative to the captured surface origin.
     * Return its actual width/height and local x/y so outer shell movement does not become a control-layout identity.
     * The reader preserves evidence only and performs no scrolling, viewport adjustment or inferred expected geometry.
     */
    function bounds(element: Element) {
        const rectangle = element.getBoundingClientRect();
        return {x: rectangle.x - origin!.x, y: rectangle.y - origin!.y,
            width: rectangle.width, height: rectangle.height};
    }

    /**
     * Select the actual computed typography, colors, borders, spacing and layout properties used by presentation comparisons.
     * Return their browser strings without normalizing them into a theme or claiming an exhaustive stylesheet model.
     * Reading appearance mutates no CSS and gives callers no evidence of command, permission or persistence behavior.
     */
    function appearance(element: Element) {
        const style = getComputedStyle(element);
        return {font: style.fontFamily, size: style.fontSize, weight: style.fontWeight,
            lineHeight: style.lineHeight, color: style.color, background: style.backgroundColor,
            border: style.border, radius: style.borderRadius, padding: style.padding,
            margin: style.margin, display: style.display, opacity: style.opacity,
            shadow: style.boxShadow, textAlign: style.textAlign, verticalAlign: style.verticalAlign};
    }

    /**
     * Read the supplied element's effective input, textarea, select or button behavior contract.
     * Preserve real constraints, checked/selected state, fieldset-aware disabled status, keyboard hints and selectable options; omit implementation-specific toggle machine values and submit mechanics.
     * Unknown elements return null, while a semantic button retains aria-disabled. This observes current browser semantics without editing or validating the form.
     */
    function contract(element: Element) {

        // :disabled includes the actual fieldset/option-group boundary;
        // a control's own disabled property cannot establish availability.
        if (element instanceof HTMLInputElement) {
            const toggle = element.type === 'checkbox' || element.type === 'radio';
            return {type: element.type, value: toggle ? null : element.value,
                checked: element.checked, required: element.required, disabled: element.matches(':disabled'),
                readOnly: element.readOnly, min: bound(element.min, element.type), max: bound(element.max, element.type), step: step(element),
                minLength: Math.max(0, element.minLength), maxLength: element.maxLength, pattern: element.pattern,
                accept: element.accept, multiple: element.multiple, inputMode: element.inputMode,
                autocomplete: autocomplete(element), placeholder: element.placeholder};
        }

        // Multiline controls retain their real row and lexical-input hints under the same fieldset-aware availability rule.
        if (element instanceof HTMLTextAreaElement) {
            return {value: element.value, required: element.required, disabled: element.matches(':disabled'),
                readOnly: element.readOnly, minLength: Math.max(0, element.minLength), maxLength: element.maxLength,
                placeholder: element.placeholder, rows: element.rows, inputMode: element.inputMode,
                autocomplete: autocomplete(element)};
        }

        // Keep every actual option and selected value so hidden/disabled choice changes cannot disappear from comparison.
        if (element instanceof HTMLSelectElement) {
            return {value: element.value, required: element.required, disabled: element.matches(':disabled'),
                multiple: element.multiple, selected: [...element.selectedOptions].map(option => option.value),
                options: [...element.options].map(option => ({text: option.text, value: option.value, disabled: option.matches(':disabled')}))};
        }

        // Buttons contribute current availability; native submit mechanics are intentionally outside this behavior comparison.
        if (element instanceof HTMLButtonElement) return {disabled: element.matches(':disabled')};

        // A shared disclosure can expose the same action through semantic
        // summary markup; its wrapper must not erase disabled-state checks.
        if (element.getAttribute('role') === 'button') return {disabled: element.getAttribute('aria-disabled') === 'true'};
        return null;
    }

    /**
     * Normalize a supplied browser min/max value only for number and range controls.
     * Return null for absence, numeric equivalence for those two types and the original string for date/text-like bounds.
     * This comparison helper neither imposes a missing limit nor converts user input or changes the control.
     */
    function bound(value: string, type: string): string | number | null {
        if (!value) return null;
        return type === 'number' || type === 'range' ? Number(value) : value;
    }

    /**
     * Read an input's effective step using its actual explicit value or the established browser-type default.
     * Preserve any, numeric explicit steps, one-minute time defaults and one-unit numeric/date defaults; unrelated input kinds return null.
     * The helper records comparison semantics only and does not alter step validity or normalize an entered value.
     */
    function step(input: HTMLInputElement): string | number | null {
        if (input.step === 'any') return 'any';
        if (input.step) return Number(input.step);
        if (input.type === 'time' || input.type === 'datetime-local') return 60;
        return ['number', 'range', 'date', 'week', 'month'].includes(input.type) ? 1 : null;
    }

    /**
     * Read the control's actual autocomplete setting, then its form setting, then the existing on default.
     * Return the effective observation without changing browser credential storage or performing identity admission.
     * This is comparison evidence rather than an instruction to fill or submit the control.
     */
    function autocomplete(input: HTMLInputElement | HTMLTextAreaElement): string {
        return input.autocomplete || input.form?.autocomplete || 'on';
    }
}
