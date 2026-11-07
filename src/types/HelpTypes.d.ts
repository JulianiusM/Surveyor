import type {components, operations} from './api/v1';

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

export type HelpTokenVisitor = (token: Record<string, any>) => void;

/** The existing fixed-source renderer and v1 client consume the same authored help shapes. */
export type HelpDocumentSummary = components['schemas']['HelpDocumentSummary'];

export type HelpNavigationGroup = components['schemas']['HelpNavigationGroup'];

export type HelpTocEntry = components['schemas']['HelpTocEntry'];

export type HelpSearchResult = components['schemas']['HelpSearchResult'];

export type HelpPageData = components['schemas']['HelpPageData'];

/** Trusted release asset selected by the Help controller. Routes use the actual
 * source language for HTTP disclosure and never derive a filesystem root themselves. */
export interface HelpAssetSource {
    readonly filePath: string;
    readonly locale?: string;
}

/** Pure destination classification; each reader owns its diagnostics and parser. */
export type HelpUriIssue = {kind: 'control' | 'protocol-relative'} | {kind: 'scheme'; scheme: string};

export type FrontendHelpQuery = NonNullable<operations['getHelpPage']['parameters']['query']>;

export type HelpPathRule = [RegExp, string];
