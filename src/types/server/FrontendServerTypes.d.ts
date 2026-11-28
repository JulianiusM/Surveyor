/**
 * Owns private Express-to-Vue document rendering and feedback/asset-loader contracts.
 * The server reads Vite manifest entries, consumes request flash values and supplies an already admitted shared
 * bootstrap to the installed or development SSR renderer. Resulting assets complete the HTML document, while
 * request-bound flash readers retain their Express receiver. Browser-safe bootstrap/results stay in the shared
 * frontend owner; filesystem manifest and native session method details remain here.
 */

import type {Request} from 'express';
import type {FrontendBootstrap, FrontendRenderResult} from '../shared/FrontendTypes';

/** Classify a filesystem candidate before static delivery, separating ordinary misses from rejected targets. */
export type PublicAssetTarget = 'contained' | 'missing' | 'denied';

/**
 * Describe the build-authored Vite chunk fields used by installed document and static-asset delivery.
 * file locates the emitted chunk; optional names, dependency keys and adjacent assets support route preloads,
 * ordered styles and compressed-asset selection. Readers validate paths and required entries separately;
 * this private manifest projection neither selects a request route nor grants access to application data.
 */
export interface FrontendManifestEntry {
    file: string;
    name?: string;
    isDynamicEntry?: boolean;
    css?: string[];
    assets?: string[];
    imports?: string[];
}

/**
 * Represent the two untrusted fields inspected after parsing a stored frontend-notice flash value.
 * Both remain optional and unknown until document middleware checks the notice kind and plain catalog key.
 * This assertion supplies no validation, interpolation permission or authority to expose submitted message text.
 */
export type UnknownFlashMessage = {
    kind?: unknown;
    messageKey?: unknown;
};

/**
 * Expose the existing optional connect-flash bag on a real or completion-staged Express Session.
 * Channel contents remain unknown so middleware must inspect them before invoking a consuming getter.
 * Reading this projection creates no empty bag; the native library and Session completion owner retain mutation.
 */
export type RequestFlashState = {
    flash?: Record<string, unknown>;
};

/**
 * Call the installed flash getter for one named channel with its Request receiver intact.
 * The native getter removes that channel and may initialize an empty bag; middleware first checks stored values
 * and invokes it against the selected Session. Keep the result unknown until the caller verifies an array;
 * the declaration supplies neither request admission nor safe notice contents.
 */
export type NativeFlashReader = (this: Request, type: string) => unknown;

/**
 * Consume all existing native-rendering flash channels through the installed no-argument getter.
 * Bind the selected Session through the Request receiver; connect-flash returns the old bag and replaces it
 * with an empty one. The legacy string-array projection is not validation of stored contents, and guarded
 * document completion owns Session persistence before the native renderer receives these messages.
 */
export type NativeFeedbackConsumer = (this: Request) => Record<string, string[]>;

/**
 * Describe the SSR module loaded from the matching installed release or Vite development graph.
 * Its render operation consumes an already admitted shared bootstrap and returns the shared rendering result;
 * private asset lookup and Express response delivery remain with the server document owner.
 */
export interface FrontendRenderer {

    /**
     * Render the requested route URL from the supplied already admitted bootstrap for one server request.
     * Resolve the shared HTML/title/serialized-state and initialization metadata after Vue routing and SSR finish; the
     * implementation creates request-local app state and does not fetch its own HTTP API to reauthorize that bootstrap.
     * Rendering, route-loading or serialization failures reject so the owning Express renderer can handle the request.
     */
    render(url: string, bootstrap: FrontendBootstrap): Promise<FrontendRenderResult>;
}

/**
 * Supply the client entry URL, ordered stylesheet URLs and module-preload URLs for one prepared document.
 * Installed delivery derives them from the current build manifest; development supplies its source entry/CSS
 * with no module hints. These are public asset locations, not filesystem paths, private bootstrap data or grants.
 */
export type FrontendDocumentAssets = {
    script: string;
    styles: string[];
    modules: string[];
};
