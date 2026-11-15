/**
 * Inspects the maintained Help corpus through its actual index, search, trust validation and Markdown renderer.
 * Advisory cases compare guide completeness/deduplication, packaged raster rewriting, metadata removal and visible
 * task labels without starting an HTTP application.
 * Editorial ordering is intentionally separate from the finite completeness oracle. Findings belong to documentation
 * advice and do not certify application correctness or gate delivery.
 */

/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

import {beforeAll, describe, expect, it} from 'vitest';
import {
    fetchHelpDoc, fetchHelpIndex, renderTrustedHelpMarkdown, searchHelpDocuments, validateTrustedHelpMarkdown,
} from '../../src/backend/controller/helpController';

describe('maintained help corpus (advisory)', () => {
    let index: ReturnType<typeof fetchHelpIndex>;

    beforeAll(() => { index = fetchHelpIndex(); });

    it('lists every shipped guide once', () => {

        // Editorial group titles and ordering are reviewed content rather than
        // another runtime specification. Keep completeness and deduplication.
        expect(index.docsList.map(doc => doc.path).sort()).toEqual([
            'activity_plans', 'dashboard', 'drivers_lists', 'events', 'getting_started', 'invoice_pools',
            'localization', 'packing_lists', 'permissions', 'readme', 'surveys',
        ]);
        expect(new Set(index.docsList.map(doc => doc.path)).size).toBe(index.docsList.length);
    });

    it('requires packaged raster assets and rewrites them to the help asset route', () => {
        const rendered = renderTrustedHelpMarkdown('# Visual\n\n![Navigation map](assets/navigation-at-a-glance.png)');
        expect(rendered.content).toContain('src="/help/assets/navigation-at-a-glance.png?locale=en"');
        expect(() => validateTrustedHelpMarkdown('# Bad\n\n![Missing](assets/missing.png)')).toThrow(/packaged file/iu);
    });

    it('renders every shipped guide through the trusted renderer', () => {
        for (const doc of index.docsList) {
            const rendered = doc.path === 'readme' ? index : fetchHelpDoc(doc.path);
            expect(rendered.content).toContain('<h1 id=');
            expect(rendered.content).not.toContain('documentation-metadata');
            expect(rendered.toc.length).toBeGreaterThan(0);
        }
    });

    it('indexes visible control labels in the maintained corpus', () => {
        expect(searchHelpDocuments('Auto generate')).toContainEqual(expect.objectContaining({title: 'Activity Plans'}));
    });
});
