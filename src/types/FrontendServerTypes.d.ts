import type {Request} from 'express';
import type {FrontendBootstrap, FrontendRenderResult} from './FrontendTypes';

/** Private frontend server contracts, kept separate from runtime implementations. */

/** Shared Vite manifest metadata; each reader consumes only its required optional fields. */
export interface FrontendManifestEntry {
    file: string;
    name?: string;
    isDynamicEntry?: boolean;
    css?: string[];
    assets?: string[];
    imports?: string[];
}

export type UnknownFlashMessage = {
    kind?: unknown;
    messageKey?: unknown;
};

export type RequestFlashState = {
    flash?: Record<string, unknown>;
};

export type NativeFlashReader = (this: Request, type: string) => unknown;

export type NativeFeedbackConsumer = (this: Request) => Record<string, string[]>;

export interface FrontendRenderer {
    render(url: string, bootstrap: FrontendBootstrap): Promise<FrontendRenderResult>;
}

export type FrontendDocumentAssets = {
    script: string;
    styles: string[];
    modules: string[];
};
