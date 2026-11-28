/**
 * Owns the process-local Vite source server used by explicit nonproduction frontend development.
 * Bootstrap initializes it on Express's HTTP/WebSocket server and warms the exact client/style inputs
 * before listening. Middleware preserves Express URL ownership on fallthrough, and the renderer obtains
 * the same Vite instance for current source SSR. Installed releases skip this path; this module starts
 * no database, stores no actor state and introduces no separate development origin or asset registry.
 */

import type {NextFunction, Request, Response} from 'express';
import type {Server} from 'node:http';
import path from 'node:path';
import type {ViteDevServer} from 'vite';

let developmentServer: ViteDevServer | undefined;

/** Source URLs shared by document delivery and startup preparation. */
export const frontendDevelopmentAssets = {script: '/src/frontend/app/entry-client.ts',
    styles: ['/src/frontend/styles/application.sass'], modules: [] as string[]};

/**
 * Initialize the source Vite server on the supplied HTTP server when explicit development mode permits it.
 * Require SURVEYOR_FRONTEND_DEV=1 outside production, then load Vite with the maintained project-relative
 * configuration and shared middleware/WebSocket server. Warm the declared client/direct-CSS sources and
 * await idle requests. A preparation failure attempts awaited closure of that Vite instance: the
 * preparation error propagates if closure succeeds, while a closure rejection propagates instead.
 * Publish it only after success and attach its close lifecycle to the HTTP server. Bootstrap owns this once-per-start call.
 */
export async function initializeFrontendDevelopment(server: Server): Promise<void> {
    if (process.env.SURVEYOR_FRONTEND_DEV !== '1' || process.env.NODE_ENV === 'production') return;
    const {createServer} = await import('vite');

    // Source and compiled server modules share this project-relative layout. Bind
    // Vite to the maintained configuration so another launch directory or a stray
    // compiler output cannot silently select a different application configuration.
    const projectRoot = path.resolve(__dirname, '../../../..');
    const viteServer = await createServer({
        root: projectRoot,
        configFile: path.join(projectRoot, 'vite.config.mts'),
        appType: 'custom',
        server: {middlewareMode: true, ws: {server}},
    });
    try {

        // Prepare the exact document assets before advertising HTTP readiness.
        // A linked stylesheet uses Vite's direct CSS representation; warming its
        // JavaScript wrapper would compile Sass again on the first browser visit.
        const client = viteServer.environments.client;
        await client.transformRequest(frontendDevelopmentAssets.script);
        for (const style of frontendDevelopmentAssets.styles) {
            await client.transformRequest(style + '?direct');
        }
        await client.waitForRequestsIdle();
    } catch (error) {

        // A failed source graph must not leave a watcher/WebSocket server alive
        // or let bootstrap report a usable application after a compile failure.
        await viteServer.close();
        throw error;
    }

    // Publish only the successfully warmed instance; the HTTP server owns its later shutdown signal.
    developmentServer = viteServer;
    server.once('close',

        /**
         * Retire the published reference only if it still names this captured Vite instance.
         * Begin closing that same instance after the HTTP server's close event without awaiting completion here.
         * A later replacement reference remains untouched; this callback closes no database or unrelated process.
         */
        () => {
            if (developmentServer === viteServer) developmentServer = undefined;
            void viteServer.close();
        });
}

/**
 * Pass requests under the active Vite base into its existing development middleware.
 * Without a server or matching URL prefix call next unchanged. Capture req.url before Vite may strip
 * its base and restore it when middleware falls through with an optional error, so later Express
 * static/application owners receive their original URL. Handled source responses remain Vite-owned.
 */
export function frontendDevelopmentMiddleware(req: Request, res: Response, next: NextFunction): void {
    if (!developmentServer || !req.url.startsWith(developmentServer.config.base)) {
        next();
        return;
    }

    // Vite strips its base from req.url in-place. Restore it on fallthrough so
    // Express still resolves its own /app assets/routes using the original URL.
    const originalUrl = req.url;
    developmentServer.middlewares(req, res,

        /**
         * Restore this request's captured URL when Vite yields to the next Express owner.
         * Forward the optional middleware error unchanged after restoration; handled source responses never call this path.
         * This callback performs no redirect, identity update or second source request.
         */
        (error?: unknown) => {
            req.url = originalUrl;
            next(error);
        });
}

/**
 * Return the currently initialized process-local Vite development instance, or undefined.
 * The frontend renderer uses that same owner for source SSR and module invalidation; reading it starts
 * no server, compiles no module and supplies no alternate release fallback. HTTP-server close clears
 * only the matching instance through the initializer's existing lifecycle callback.
 */
export function frontendDevelopmentServer(): ViteDevServer | undefined {
    return developmentServer;
}
