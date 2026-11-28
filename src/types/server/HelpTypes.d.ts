/**
 * Owns private Help source, parsed-article, heading and navigation-assembly contracts for the server renderer.
 * The Help controller selects reviewed article/assets from fixed release corpora and combines their parsed content
 * with shared generated navigation shapes. Filesystem locations, token traversal and search scores remain here;
 * browser-safe wire projections and destination-policy types live at the shared Help owner rather than exposing paths.
 */

import type {HelpTocEntry, HelpDocumentSummary, HelpNavigationGroup} from '../shared/HelpTypes';
import type {components, operations} from '../shared/api/v1';

export interface ParsedHelpDocument {
    content: string;
    title: string;
    toc: HelpTocEntry[];
    headings: HelpTocEntry[];
    fallbackToEnglish: boolean;
}

/** Implementation-only source selection. Requests never provide a filesystem directory. */
export interface HelpFileSource {
    filePath: string;
    locale: string;
}

export interface HeadingInfo extends HelpTocEntry {
    renderedIndex: number;
}

export type HelpDocumentPath = {
    base: string;
    suffix: string;
};

export type HelpDocumentNavigation = {
    docsList: HelpDocumentSummary[];
    docsGroups: HelpNavigationGroup[];
};

export type HelpSearchScore = {
    score: number;
};

/**
 * Inspect one Marked token object selected by the private token-tree traversal during trusted-Help validation.
 * The traversal supplies objects with a string type, visits nested objects once and skips primitive/array wrappers;
 * the callback returns no replacement value and may throw to reject the authored document. The broad record mirrors
 * Marked's heterogeneous token fields and does not declare unreviewed Markdown safe for HTML rendering.
 */
export type HelpTokenVisitor = (token: Record<string, any>) => void;

/** Trusted release asset selected by the Help controller. Routes use the actual
 * source language for HTTP disclosure and never derive a filesystem root themselves. */
export interface HelpAssetSource {
    readonly filePath: string;
    readonly locale?: string;
}
