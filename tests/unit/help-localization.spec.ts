/**
 * Exercises the production fixed-source Help selector, renderer, navigation, search and asset boundary against
 * synthetic release files.
 * A controlled filesystem and additional catalog locale expose complete English fallback, available translations,
 * stable anchors and same-corpus article/figure references.
 * Unsafe, malformed, unreadable, symlinked and escaped existing translations must fail instead of borrowing safe
 * English content; missing dependencies alone may select a complete replacement article.
 * The suite retains the real parsing/selection logic and clears synthetic files/spies after cases; maintained guide
 * wording and image bytes are not application delivery gates.
 */

import type {HelpLocalizationOriginalDefault} from '../../src/types/tests/TestFrontendTypes';
import path from 'node:path';
import fs from 'node:fs';
import {afterEach, describe, expect, it, vi} from 'vitest';

// Synthetic release files test the runtime boundary without making maintained prose a delivery gate.
const files = vi.hoisted(() => new Map<string, string>());

/** Replace only synchronous filesystem observations with a case-owned map while retaining real Help selection. */
vi.mock('node:fs', async importOriginal => {
    const original = await importOriginal<typeof import('node:fs')>();
    const fs = {
        ...original,

        /**
         * Answer existence from this case's synthetic release-file map using the supplied path's string spelling.
         * No physical filesystem is consulted and no fallback file is created.
         * Production Help selection still decides what absence means for the selected language/topic.
         */
        existsSync: (file: string) => files.has(String(file)),

        /**
         * Return the minimal stat observation consumed by the synthetic release-file fixture.
         * Its isFile lookup remains tied to the current map entry, allowing the enclosing production selector to
         * perform its own file decisions.
         * No disk metadata, permissions, size or path canonicalization is inferred here.
         */
        statSync: (file: string) => ({

            /**
             * Report whether the enclosing stat path is currently present in the synthetic release-file map.
             * This live map lookup models only the regular-file fact needed by these cases.
             * Malformed-entry scenarios separately override inspection to establish the production refusal boundary.
             */
            isFile: () => files.has(String(file)),
        }),

        /**
         * Inspect the supplied synthetic release path without following any real filesystem entry.
         * Missing map entries throw ENOENT; present entries return the explicit regular-file/non-symlink descriptor
         * used by baseline cases.
         * Individual failure cases override this boundary for directories, symlinks or inaccessible assets instead of
         * changing production selection.
         */
        lstatSync: (file: string) => {
            if (!files.has(String(file))) throw Object.assign(new Error('Synthetic Help file absent'), {code: 'ENOENT'});

            return {

                /**
                 * Identify a present baseline map entry as an ordinary release file.
                 * This constant descriptor applies only after the enclosing lstat fixture has required existence.
                 * Directory refusal is exercised by a separate explicit spy on the real selection boundary.
                 */
                isFile: () => true,

                /**
                 * Identify a present baseline synthetic release entry as a non-symlink.
                 * No physical target is resolved by this descriptor.
                 * Symlink and escape cases separately override lstat/realpath so the production regular-file guard
                 * remains under test.
                 */
                isSymbolicLink: () => false,
            };
        },

        /**
         * Retain the supplied synthetic path's exact string as its baseline canonical coordinate.
         * The map contains no real filesystem links, and this callback does not resolve disk aliases.
         * Escape scenarios explicitly override this return value so production tree confinement is checked
         * independently.
         */
        realpathSync: (file: string) => String(file),

        /**
         * Return the exact text stored at the supplied synthetic release path.
         * A missing entry throws the fixture's read error rather than borrowing another language or producing an empty
         * article.
         * Production Markdown parsing and translation fallback remain outside this controlled byte-source adapter.
         */
        readFileSync: (file: string) => {
            const text = files.get(String(file));
            if (text === undefined) throw new Error('Synthetic help file missing');
            return text;
        },

        /**
         * Enumerate only synthetic map entries whose immediate parent equals the supplied directory.
         * Return basename/regular-file observations for real production topic discovery without traversing physical or
         * nested directories.
         * The map's content belongs to each case, and no duplicate navigation/search expectation is computed here.
         */
        readdirSync: (directory: string) => [...files.keys()]
            .filter(file => path.dirname(file) === String(directory))
            .map(file => ({
                name: path.basename(file),

                /**
                 * Mark the enumerated direct synthetic map entry as a baseline regular file.
                 * The enclosing enumeration already selected its immediate directory and name.
                 * Malformed release-entry behavior is isolated by explicit lstat spies rather than hidden in this
                 * baseline descriptor.
                 */
                isFile: () => true,
            })),
    };
    return {...original, default: fs};
});

// Runtime discovery is exercised with an additional catalog language without
// committing a fake supported language or modifying generated production output.
vi.mock('../../src/common/localization/generated/manifest.json', async importOriginal => {

    // Vitest exposes the JSON import as an ESM default; its shape still comes
    // directly from generated output rather than a handwritten catalog contract.
    const original = await importOriginal<HelpLocalizationOriginalDefault>();
    return {default: {...original.default,
            locales: [...original.default.locales, {locale: 'nl', nativeName: 'Nederlands', direction: 'ltr'}],
            helpSources: {...original.default.helpSources, nl: 'nl'}}};
});

import {
    fetchHelpDoc, fetchHelpIndex, fetchHelpSearch, renderTrustedHelpMarkdown, resolveHelpAssetPath,
    resolveHelpAssetSource, validateTrustedHelpMarkdown,
} from '../../src/backend/controller/helpController';

// Specify the approved release layout independently of the production selector.
// Fixtures placed through that selector could accidentally bless a staged-source regression.
const helpSources = {
    native: path.join(process.cwd(), 'docs', 'user-guide'),
    en: path.join(process.cwd(), 'docs', 'user-guide', 'en'),
    de: path.join(process.cwd(), 'docs', 'user-guide', 'de'),
};

/**
 * Build a synthetic Markdown article with explicit title, heading and independently supplied stable-anchor metadata.
 * The body is retained exactly so individual cases can introduce safe content, missing figures or invalid references
 * for the production validator.
 * This helper neither derives anchors from the renderer nor writes maintained Help files.
 */
function article(title: string, heading: string, anchors: string, body: string): string {
    return `# ${title}\n<!--\ndocumentation-metadata\nheading-anchors: ${anchors}\n-->\n\n## ${heading}\n\n${body}`;
}

/**
 * Select complete article/content locales from synthetic release files while keeping navigation locale
 * independent.
 */
describe('localized fixed-source help documents', () => {

    /** Clear synthetic release contents and restore overridden file/error observations between cases. */
    afterEach(() => { files.clear(); vi.restoreAllMocks(); });

    /**
     * Add a manifest-only locale and require English article/assets with the requested navigation/search
     * locale.
     */
    it('retains a newly discovered interface locale when its entire Help corpus is absent', () => {
        files.set(path.join(helpSources.native, 'README.md'), '# Native-only guide\n\nDo not borrow native instructions.');
        files.set(path.join(helpSources.en, 'README.md'), article('Frontend guide', 'Take an item', '1:guide; 2:take-an-item',
            'Take bottles. [Packing](PACKING_LISTS.md#take-an-item) ![Frontend figure](assets/figure.png)'));
        files.set(path.join(helpSources.en, 'PACKING_LISTS.md'), article('Frontend packing', 'Take an item',
            '1:packing; 2:take-an-item', 'Take bottles.'));
        files.set(path.join(helpSources.en, 'assets', 'figure.png'), 'Reviewed English frontend figure');

        const page = fetchHelpIndex('nl-NL');
        expect(page.locale).toBe('nl');
        expect(page.contentLocale).toBe('en');
        expect(page.fallbackToEnglish).toBe(true);
        expect(page.content).toContain('Take bottles.');
        expect(page.content).not.toContain('Native-only');
        expect(page.content).toContain('/help/packing_lists?locale=nl#take-an-item');
        expect(page.content).toContain('/help/assets/figure.png?locale=en');
        expect(page.docsList).toEqual(expect.arrayContaining([expect.objectContaining({
            title: 'Frontend packing', contentLocale: 'en', url: '/help/packing_lists?locale=nl',
        })]));
        const search = fetchHelpSearch('bottles', 'nl');
        expect(search.locale).toBe('nl');
        expect(search.fallbackToEnglish).toBe(true);
        expect(search.searchResults).toHaveLength(2);
        expect(search.searchResults?.every(result => result.contentLocale === 'en' && result.url.includes('locale=nl'))).toBe(true);
        expect(resolveHelpAssetSource('figure.png', 'nl')).toBeNull();
        expect(resolveHelpAssetSource('figure.png', 'en')).toEqual({filePath: path.join(helpSources.en, 'assets', 'figure.png'), locale: 'en'});
    });

    /**
     * Combine one translated topic with one absent translation to inspect merged navigation and fallback
     * search.
     */
    it('merges absent translated topics into navigation and search without duplicating available articles', () => {
        files.set(path.join(helpSources.en, 'README.md'), '# Guide\n\nEnglish bottles.');
        files.set(path.join(helpSources.en, 'PACKING_LISTS.md'), '# Packing\n\nEnglish bottles.');
        files.set(path.join(helpSources.de, 'README.md'), '# Anleitung\n\nDeutsche Flaschen. [Packen](PACKING_LISTS.md)');

        const page = fetchHelpIndex('de');
        expect(page.contentLocale).toBe('de');
        expect(page.fallbackToEnglish).toBe(true);
        expect(page.docsList).toHaveLength(2);
        expect(page.docsList).toEqual(expect.arrayContaining([
            expect.objectContaining({title: 'Anleitung', contentLocale: 'de'}),
            expect.objectContaining({title: 'Packing', contentLocale: 'en'}),
        ]));
        expect(page.content).toContain('/help/packing_lists?locale=de');
        expect(fetchHelpSearch('bottles', 'de').searchResults).toEqual([
            expect.objectContaining({title: 'Packing', contentLocale: 'en', url: '/help/packing_lists?locale=de'}),
        ]);
        expect(() => fetchHelpDoc('../packing_lists', 'de')).toThrow('Anleitung nicht gefunden');
        expect(() => fetchHelpDoc('nonexistent', 'de')).toThrow('Anleitung nicht gefunden');
    });

    /**
     * Vary an existing translation's markup, anchors and read failure while a safe English control remains
     * present.
     */
    it('fails existing unsafe, invalid and unreadable translations rather than replacing them with English', () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        files.set(path.join(helpSources.en, 'README.md'), '# Guide\n\nSafe reviewed English.');
        const localizedPath = path.join(helpSources.de, 'README.md');
        files.set(localizedPath, '# Anleitung\n\n<script>alert(1)</script>');
        expect(() => fetchHelpIndex('de')).toThrow('Die Anleitung konnte nicht geladen werden');
        expect(() => fetchHelpDoc('readme', 'de')).toThrow('Die Anleitung konnte nicht geladen werden');
        files.set(localizedPath, article('Anleitung', 'Aufgabe', '1:guide; 3:wrong-level', 'Lokale Anleitung.'));
        expect(() => fetchHelpDoc('readme', 'de')).toThrow('Die Anleitung konnte nicht geladen werden');
        const readFile = fs.readFileSync;
        vi.spyOn(fs, 'readFileSync').mockImplementation(

            /**
             * Simulate a read failure only for the selected existing translated article.
             * Delegate every other path/options pair to the original filesystem fixture implementation retained before
             * installing the spy.
             * This distinguishes unreadable content from absence, so fallback cannot silently hide the failure.
             */
            function readUnavailable(file, options) {
                if (String(file) === localizedPath) throw new Error('Synthetic unreadable localized file');
                return readFile(file, options);
            });
        expect(() => fetchHelpDoc('readme', 'de')).toThrow('Die Anleitung konnte nicht geladen werden');
    });

    /** Change only translated-entry metadata through directory, symlink and escaped-realpath refusal cases. */
    it('rejects malformed release entries and realpath escapes instead of treating them as absent translations', () => {
        const localizedPath = path.join(helpSources.de, 'README.md');
        files.set(localizedPath, '# Anleitung');
        files.set(path.join(helpSources.en, 'README.md'), '# Guide');
        const inspectFile = fs.lstatSync;
        vi.spyOn(fs, 'lstatSync').mockImplementation(

            /**
             * Describe the selected translated article as an existing non-file while preserving the fixture's other
             * stat fields.
             * Delegate all other paths to the original inspector so the case changes only this release-entry boundary.
             * Production selection must reject the malformed entry rather than treating it as missing translation.
             */
            function inspectDirectory(file) {
                if (String(file) === localizedPath) return {
                    ...inspectFile(file),

                    /**
                     * Report the selected existing translated entry as a directory/non-file for the refusal case.
                     * Other descriptor fields come from the retained baseline inspector.
                     * The production selector must reject this malformed existing release entry rather than selecting
                     * fallback.
                     */
                    isFile: () => false,
                } as ReturnType<typeof fs.lstatSync>;

                return inspectFile(file);
            });
        expect(() => fetchHelpDoc('readme', 'de')).toThrow(/regular file/u);
        vi.restoreAllMocks();
        vi.spyOn(fs, 'lstatSync').mockImplementation(

            /**
             * Describe the selected existing translated article as a symbolic link under the otherwise unchanged
             * fixture inspector.
             * Other paths retain their original file metadata, isolating the fixed-source regular-file refusal.
             * The spy supplies no replacement article or English fallback outcome.
             */
            function inspectSymlink(file) {
                if (String(file) === localizedPath) return {
                    ...inspectFile(file),

                    /**
                     * Mark only the selected existing translated article as a symbolic link in the explicit refusal
                     * fixture.
                     * The containing spy retains other file metadata and delegates unrelated paths normally.
                     * Production Help confinement still owns rejection; this callback resolves no physical target.
                     */
                    isSymbolicLink: () => true,
                } as ReturnType<typeof fs.lstatSync>;

                return inspectFile(file);
            });
        expect(() => fetchHelpDoc('readme', 'de')).toThrow(/regular file/u);
        vi.restoreAllMocks();
        const canonicalPath = fs.realpathSync;
        vi.spyOn(fs, 'realpathSync').mockImplementation(

            /**
             * Return a canonical path outside the reviewed Help tree only for the selected translated article.
             * Delegate every other canonicalization to the original fixture implementation.
             * The production realpath boundary must refuse this escape even though the requested path itself appears
             * inside the language corpus.
             */
            function inspectEscape(file) {
                return String(file) === localizedPath ? path.join(process.cwd(), 'uploads', 'README.md') : canonicalPath(file);
            });
        expect(() => fetchHelpDoc('readme', 'de')).toThrow(/regular file/u);
    });

    /** Compare complete English/German article projections and search, then remove one translation for fallback. */
    it('selects the complete body, catalog, headings, links and search corpus using one locale', () => {
        const english = helpSources.en;
        const german = helpSources.de;
        const native = helpSources.native;
        files.set(path.join(native, 'README.md'), '# Native guide\n\n## Native task\n\nOriginal English body. [Packing](PACKING_LISTS.md#native-task)');
        files.set(path.join(english, 'README.md'), '# Guide\n\n## Bring bottles\n\nFill the bottles. [Packing](PACKING_LISTS.md#take-an-item)');
        files.set(path.join(english, 'PACKING_LISTS.md'), '# Packing\n\n## Take an item\n\nTake bottles.'
            + '\n\n## Auto-generate\n\n- Choose **Auto-generate** to add rows.\n\n---'
            + '\n\n| Label | Action |\n|---|---:|\n| Auto-generate | Add rows |');
        files.set(path.join(german, 'README.md'), article('Anleitung', 'Flaschen mitbringen', '1:guide; 2:bring-bottles', 'Fülle die Flaschen. [Packen](PACKING_LISTS.md#take-an-item)'));
        files.set(path.join(german, 'PACKING_LISTS.md'), article('Packen', 'Gegenstand übernehmen', '1:packing; 2:take-an-item', 'Übernimm die Flaschen.'));
        try {
            const de = fetchHelpIndex('de-DE');
            const en = fetchHelpIndex('en');

            // An omitted locale uses the same reviewed English corpus, including
            // catalog groups, stable links and exact visible-control searches.
            const original = fetchHelpIndex();
            expect(original).toEqual(en);
            expect(original.content).not.toContain('Original English body.');
            expect(original.content).toContain('/help/packing_lists?locale=en#take-an-item');
            expect(fetchHelpSearch('Auto-generate').searchResults).toEqual([expect.objectContaining({title: 'Packing'})]);
            expect(fetchHelpSearch('Auto generate').searchResults).toEqual([expect.objectContaining({title: 'Packing'})]);
            expect(de.locale).toBe('de');
            expect(de.contentLocale).toBe('de');
            expect(de.fallbackToEnglish).toBe(false);
            expect(de.title).toBe('Anleitung');
            expect(de.content).toContain('Fülle die Flaschen.');
            expect(de.content).not.toContain('Fill the bottles.');
            expect(de.content).toContain('/help/packing_lists?locale=de#take-an-item');
            expect(de.toc).toEqual([{id: 'bring-bottles', title: 'Flaschen mitbringen', level: 2}]);
            expect(de.content).toContain('<h2 id="bring-bottles">Flaschen mitbringen</h2>');
            expect(de.docsGroups[0].title).toBe('Erste Schritte');
            expect(de.docsList.every(doc => doc.url.endsWith('locale=de'))).toBe(true);
            expect(en.content).toContain('Fill the bottles.');
            expect(en.docsGroups[0].title).toBe('Start here');
            const search = fetchHelpSearch('  Flaschen  ', 'de');
            expect(search.locale).toBe('de');
            expect(search.searchQuery).toBe('Flaschen');
            expect(search.searchResults).toHaveLength(2);
            expect(search.searchResults?.every(result => result.url.includes('?locale=de'))).toBe(true);
            expect(search.searchResults?.some(result => result.url.endsWith('#bring-bottles'))).toBe(true);
            expect(fetchHelpSearch('Flaschen', 'en').searchResults).toEqual([]);

            // A visible hyphenated control remains an exact query and also matches
            // its unpunctuated component words, within the selected corpus only.
            const controlSearch = fetchHelpSearch('  Auto-generate  ', 'en');
            expect(controlSearch.searchQuery).toBe('Auto-generate');
            expect(controlSearch.searchResults).toEqual([expect.objectContaining({
                title: 'Packing', url: '/help/packing_lists?locale=en#auto-generate', sectionTitle: 'Auto-generate',
            })]);
            expect(controlSearch.searchResults?.[0].excerpt).toContain('Auto-generate Choose Auto-generate to add rows.');
            expect(controlSearch.searchResults?.[0].excerpt).not.toContain('---');
            expect(fetchHelpSearch('Auto generate', 'en').searchResults).toEqual(controlSearch.searchResults);
            expect(fetchHelpSearch('Auto-generate', 'de').searchResults).toEqual([]);
            expect(fetchHelpDoc('packing_lists', 'de').content).toContain('id="take-an-item"');

            // Removing only the translated article changes content selection while retaining the requested UI locale.
            files.delete(path.join(german, 'PACKING_LISTS.md'));
            const fallback = fetchHelpDoc('packing_lists', 'de');
            expect(fallback.locale).toBe('de');
            expect(fallback.contentLocale).toBe('en');
            expect(fallback.fallbackToEnglish).toBe(true);
            expect(fallback.content).toContain('Take bottles.');
        } finally { files.clear(); }
    });

    /** Supply only German files so valid translated reading/search cannot depend on English or native sources. */
    it('loads and searches an independent translated corpus when every other corpus is absent', () => {
        const german = helpSources.de;
        files.set(path.join(german, 'README.md'), article('Anleitung', 'Flaschen mitbringen', '1:guide; 2:bring-bottles',
            'Fülle die Flaschen. [Packen](PACKING_LISTS.md#take-an-item)'));
        files.set(path.join(german, 'PACKING_LISTS.md'), article('Packen', 'Gegenstand übernehmen', '1:packing; 2:take-an-item', 'Übernimm die Flaschen.'));
        try {
            expect(fetchHelpIndex('de').toc).toEqual([{id: 'bring-bottles', title: 'Flaschen mitbringen', level: 2}]);
            expect(fetchHelpDoc('packing_lists', 'de').content).toContain('id="take-an-item"');
            expect(fetchHelpSearch('Flaschen', 'de').searchResults).toHaveLength(2);
        } finally { files.clear(); }
    });

    /**
     * Render same-language references, then delete their selected asset to require absence rather than
     * cross-locale borrowing.
     */
    it('keeps same-language article, image and full-size references in their selected corpus', () => {
        const english = helpSources.en;
        const german = helpSources.de;
        files.set(path.join(english, 'assets', 'figure.png'), 'English figure');
        files.set(path.join(german, 'assets', 'figure.png'), 'Deutsche Abbildung');
        files.set(path.join(german, 'PACKING_LISTS.md'), '# Packen');
        try {
            const rendered = renderTrustedHelpMarkdown('# Anleitung\n\n![Abbildung](assets/figure.png?locale=de)\n\n[Vollbild](/help/assets/figure.png?locale=de) [Weiter](/help/packing_lists?locale=de#take-an-item) [Datei](PACKING_LISTS.md?locale=de#take-an-item)',
                'synthetic translation', 'de');
            expect(rendered.content).toContain('src="/help/assets/figure.png?locale=de"');
            expect(rendered.content).toContain('href="/help/assets/figure.png?locale=de"');
            expect(rendered.content.match(/href="\/help\/packing_lists\?locale=de#take-an-item"/gu)).toHaveLength(2);
            expect(rendered.content).not.toContain('locale=en');
            expect(resolveHelpAssetPath('figure.png', 'de')).toBe(path.join(german, 'assets', 'figure.png'));
            expect(resolveHelpAssetPath('../assets/figure.png', 'de')).toBeNull();

            // Direct asset reads never borrow the still-present English file after the German dependency disappears.
            files.delete(path.join(german, 'assets', 'figure.png'));
            expect(resolveHelpAssetPath('figure.png', 'de')).toBeNull();
            expect(resolveHelpAssetSource('figure.png', 'de')).toBeNull();
            expect(() => renderTrustedHelpMarkdown('# Anleitung\n\n![Abbildung](assets/figure.png)\n\n[Vollbild](/help/assets/figure.png?locale=de)',
                'synthetic translation', 'de')).toThrow(/packaged file/u);
            files.delete(path.join(english, 'assets', 'figure.png'));
            expect(resolveHelpAssetPath('figure.png', 'de')).toBeNull();
            expect(() => validateTrustedHelpMarkdown('# Anleitung\n\n![Abbildung](assets/figure.png)', 'synthetic translation', 'de')).toThrow(/packaged file/u);
        } finally { files.clear(); }
    });

    /**
     * Keep English controls present while refusing relative article/image traversal out of the selected German
     * corpus.
     */
    it('rejects cross-language relative article and image paths rather than borrowing their contents', () => {
        const english = helpSources.en;
        files.set(path.join(english, 'README.md'), '# Guide');
        files.set(path.join(english, 'assets', 'figure.png'), 'English figure');
        try {
            expect(() => validateTrustedHelpMarkdown('# Anleitung\n\n[Andere Anleitung](../README.md)', 'synthetic translation', 'de')).toThrow(/selected help language/u);
            expect(() => validateTrustedHelpMarkdown('# Anleitung\n\n![Andere Abbildung](../assets/figure.png)', 'synthetic translation', 'de')).toThrow(/packaged file/u);
        } finally { files.clear(); }
    });

    /**
     * Probe explicit other-language hints on each listed managed Help destination despite available control
     * files.
     */
    it.each([
        '![Abbildung](assets/figure.png?locale=en)',
        '[Vollbild](/help/assets/figure.png?locale=en)',
        '[Weiter](/help/packing_lists?locale=en#task)',
        '[Datei](PACKING_LISTS.md?locale=en#task)',
        '[Index](/help?locale=en)',
        '[Suche](/help/search?locale=en&q=packing)',
    ])('rejects explicitly authored other-language Help references: %s', reference => {
        files.set(path.join(helpSources.de, 'PACKING_LISTS.md'), '# Packen');
        files.set(path.join(helpSources.de, 'assets', 'figure.png'), 'Deutsche Abbildung');
        files.set(path.join(helpSources.en, 'assets', 'figure.png'), 'English figure');
        expect(() => validateTrustedHelpMarkdown(`# Anleitung\n\n${reference}`, 'synthetic translation', 'de'))
            .toThrow(/only their own language/u);
    });

    /** Admit supported regional aliases for each language and compare rewritten canonical article/asset URLs. */
    it('retains supported same-corpus regional hints for both authored languages', () => {
        for (const [locale, hint] of [
        ['de', 'de-DE'],
        ['en', 'en-US'],
        ] as const) {
            files.set(path.join(helpSources[locale], 'PACKING_LISTS.md'), '# Guide');
            files.set(path.join(helpSources[locale], 'assets', 'figure.png'), 'Reviewed same-language figure');
            const markdown = `# Guide\n\n![Figure](assets/figure.png?locale=${hint}) [Full size](/help/assets/figure.png?locale=${hint})`
                + ` [Next](PACKING_LISTS.md?locale=${hint}) [Index](/help?locale=${hint})`;
            const rendered = renderTrustedHelpMarkdown(markdown, 'synthetic regional hint', locale);
            expect(rendered.content).toContain(`/help/assets/figure.png?locale=${locale}`);
            expect(rendered.content).toContain(`/help/packing_lists?locale=${locale}`);
            expect(rendered.fallbackToEnglish).toBe(false);
            expect(resolveHelpAssetSource('figure.png', locale)).toMatchObject({locale});
        }
    });

    /** Refuse invalid authored locale hints instead of using request negotiation's English default. */
    it.each(['fr', ''])('rejects unsupported or malformed authored English hints instead of defaulting them: %s', hint => {
        files.set(path.join(helpSources.en, 'assets', 'figure.png'), 'Reviewed English figure');
        expect(() => validateTrustedHelpMarkdown(`# Guide\n\n![Figure](assets/figure.png?locale=${hint})`, 'synthetic unsupported hint', 'en'))
            .toThrow(/only their own language/u);
    });

    /**
     * Remove a selected translated figure and require whole-article English content, anchors and asset URLs
     * together.
     */
    it.each([
        '![Abbildung](assets/figure.png)',
        '[Vollbild](/help/assets/figure.png?locale=de)',
    ])('selects a complete English article for a missing translated figure dependency: %s', reference => {
        files.set(path.join(helpSources.native, 'README.md'), '# Native reference\n\nOriginal native body.');
        files.set(path.join(helpSources.en, 'README.md'), article('English overview', 'Bring bottles', '1:overview; 2:bring-bottles',
            'English bottles. ![English figure](assets/english-figure.png) [Full size](/help/assets/english-figure.png?locale=en) [Next](PACKING_LISTS.md)'));
        files.set(path.join(helpSources.en, 'PACKING_LISTS.md'), '# Packing');
        files.set(path.join(helpSources.en, 'assets', 'english-figure.png'), 'Reviewed English figure');
        files.set(path.join(helpSources.de, 'README.md'), article('Deutsche Übersicht', 'Flaschen mitbringen', '1:overview; 2:bring-bottles',
            `Deutsche Flaschen. ${reference}`));

        const page = fetchHelpIndex('de');
        const topic = fetchHelpDoc('readme', 'de');

        // Compare the whole selected bundle through both page readers before checking its search/index projections.
        for (const result of [page, topic]) {
            expect(result).toMatchObject({locale: 'de', contentLocale: 'en', fallbackToEnglish: true, title: 'English overview'});
            expect(result.content).toContain('English bottles.');
            expect(result.content).not.toContain('Deutsche Flaschen.');
            expect(result.content).toContain('src="/help/assets/english-figure.png?locale=en"');
            expect(result.content).toContain('href="/help/assets/english-figure.png?locale=en"');
            expect(result.content).toContain('/help/packing_lists?locale=de');
            expect(result.toc).toEqual([{id: 'bring-bottles', title: 'Bring bottles', level: 2}]);
            expect(result.docsList.find(doc => doc.path === 'readme')).toMatchObject({title: 'English overview', contentLocale: 'en', url: '/help?locale=de'});
        }
        expect(fetchHelpSearch('Flaschen', 'de').searchResults).toEqual([]);
        expect(fetchHelpSearch('bottles', 'de').searchResults).toEqual([expect.objectContaining({
            title: 'English overview', contentLocale: 'en', url: '/help?locale=de#bring-bottles',
        })]);
        expect(resolveHelpAssetSource('figure.png', 'de')).toBeNull();
        expect(resolveHelpAssetSource('english-figure.png', 'de')).toBeNull();
        expect(fetchHelpIndex().content).toContain('English bottles.');
        expect(fetchHelpIndex().content).not.toContain('Original native body.');
    });

    /**
     * Combine a missing translated figure with unsafe content to ensure absence cannot conceal validation
     * failure.
     */
    it.each([
        '<script>alert(1)</script>',
        '[Unsafe](javascript:alert(1))',
        '[Other language](/help/packing_lists?locale=en)',
        '[Other figure](../en/assets/figure.png)',
    ])('never hides unsafe translated content behind a missing-figure fallback: %s', unsafe => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        files.set(path.join(helpSources.en, 'README.md'), '# English overview\n\nReviewed English.');
        files.set(path.join(helpSources.en, 'assets', 'figure.png'), 'Reviewed English figure');
        files.set(path.join(helpSources.de, 'README.md'), `# Deutsche Übersicht\n\n![Fehlende Abbildung](assets/figure.png)\n\n${unsafe}`);
        expect(() => fetchHelpDoc('readme', 'de')).toThrow('Die Anleitung konnte nicht geladen werden');
        expect(() => fetchHelpIndex('de')).toThrow('Die Anleitung konnte nicht geladen werden');

        // General search retains its existing invalid-matching-article skip,
        // instead of selecting or indexing a replacement English body.
        expect(fetchHelpSearch('Übersicht', 'de').searchResults).toEqual([]);
    });

    /**
     * Repair translated anchors and English dependencies separately so only a complete valid replacement
     * succeeds.
     */
    it('requires valid translated anchors and a complete English replacement before falling back', () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const localizedPath = path.join(helpSources.de, 'README.md');
        const englishPath = path.join(helpSources.en, 'README.md');
        files.set(localizedPath, article('Deutsche Übersicht', 'Aufgabe', '1:overview; 3:wrong-level', '![Abbildung](assets/figure.png)'));
        files.set(englishPath, '# English overview\n\nReviewed English.');
        expect(() => fetchHelpDoc('readme', 'de')).toThrow('Die Anleitung konnte nicht geladen werden');

        files.set(localizedPath, article('Deutsche Übersicht', 'Aufgabe', '1:overview; 2:task', '![Abbildung](assets/figure.png)'));
        files.set(englishPath, '# English overview\n\n![Missing English figure](assets/figure.png)');
        expect(() => fetchHelpDoc('readme', 'de')).toThrow('Die Anleitung konnte nicht geladen werden');
        files.set(path.join(helpSources.en, 'assets', 'figure.png'), 'Reviewed English figure');
        expect(fetchHelpDoc('readme', 'de')).toMatchObject({contentLocale: 'en', title: 'English overview'});
    });

    /**
     * Fail a present translated figure's inspection and symlink checks rather than treating either as missing
     * content.
     */
    it('rejects malformed or unreadable translated figure files even when complete English exists', () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        files.set(path.join(helpSources.en, 'README.md'), '# English overview\n\nReviewed English.');
        files.set(path.join(helpSources.de, 'README.md'), '# Deutsche Übersicht\n\n![Abbildung](assets/figure.png)');
        const figurePath = path.join(helpSources.de, 'assets', 'figure.png');
        files.set(figurePath, 'Translated figure');
        const inspectFile = fs.lstatSync;
        vi.spyOn(fs, 'lstatSync').mockImplementation(

            /**
             * Throw a synthetic EACCES only while inspecting the selected translated figure entry.
             * Other paths use the original stat implementation, preserving the complete English control article.
             * This isolates an inaccessible existing asset from a missing dependency and leaves refusal with the
             * production selector.
             */
            function rejectFigureReleaseEntry(file) {
                if (String(file) === figurePath) throw Object.assign(new Error('Synthetic inaccessible figure'), {code: 'EACCES'});
                return inspectFile(file);
            });
        expect(() => resolveHelpAssetSource('figure.png', 'de')).toThrow('Synthetic inaccessible figure');
        expect(() => fetchHelpDoc('readme', 'de')).toThrow('Die Anleitung konnte nicht geladen werden');
        vi.restoreAllMocks();
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        vi.spyOn(fs, 'lstatSync').mockImplementation(

            /**
             * Mark the selected translated figure as a symbolic link while retaining the fixture's other original stat
             * fields.
             * Other release entries are inspected normally, including complete English controls.
             * The runtime must reject the existing malformed figure rather than replacing its article through absence
             * fallback.
             */
            function rejectFigureSymlink(file) {
                if (String(file) === figurePath) return {
                    ...inspectFile(file),

                    /**
                     * Mark the selected existing translated figure as a symbolic link for the asset-refusal case.
                     * Other metadata comes from the retained baseline inspector and unrelated paths remain unchanged.
                     * The actual source selector must refuse this malformed dependency rather than treating it as
                     * missing.
                     */
                    isSymbolicLink: () => true,
                } as ReturnType<typeof fs.lstatSync>;

                return inspectFile(file);
            });
        expect(() => resolveHelpAssetSource('figure.png', 'de')).toThrow(/regular file/u);
        expect(() => fetchHelpDoc('readme', 'de')).toThrow('Die Anleitung konnte nicht geladen werden');
    });
});
