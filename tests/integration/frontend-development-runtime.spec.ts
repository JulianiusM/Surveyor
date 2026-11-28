/**
 * Integrates public static/manifest delivery and the frontend ownership plugin with actual Express and Vite APIs.
 * Named temporary trees provide controlled public files, private neighbors, junctions and compressed sidecars;
 * cases inspect real HTTP/build results and installed-mode initialization without starting application persistence.
 * These component fixtures do not establish browser hydration or full source-server workflows, which have separate coverage.
 */

import {afterEach, describe, expect, it, vi} from 'vitest';
import express, {type Request, type Response} from 'express';
import http from 'node:http';
import {randomInt} from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import {brotliCompressSync, brotliDecompressSync, gzipSync} from 'node:zlib';
import {frontendDevelopmentServer, initializeFrontendDevelopment} from '../../src/backend/modules/frontend/development';
import {createFrontendAssets} from '../../src/backend/modules/frontend/assets';
import {frontendBoundary} from '../../src/backend/modules/frontend/boundary';
import {createPublicAssets} from '../../src/backend/modules/frontend/publicAssets';
import settings from '../../src/backend/modules/settings';

/** Restore per-case environment choices after their owned Vite/listener cleanup has run. */
afterEach(() => { vi.unstubAllEnvs(); });

const frontendFixtureBindAttempts = 8;

/**
 * Bind the supplied fixture server in the dynamic port range and return its Fetch-reachable origin.
 * Retry only unbound EADDRINUSE failures up to the fixture limit; other failures propagate without
 * closing/rebinding an initialized Vite owner. An inert consumed 404 verifies transport before tested requests.
 */
async function listenFrontendFixture(server: http.Server): Promise<string> {

    // The protocol's dynamic/private range avoids Fetch's restricted service ports.
    // These fixture-only setup choices are neither application settings nor a fixed application port.
    for (let attempt = 0; attempt < frontendFixtureBindAttempts; attempt++) {
        try {
            await new Promise<void>((resolve, reject) => {
                const listening = () => { server.off('error', failed); resolve(); };
                const failed = (error: Error) => { server.off('listening', listening); reject(error); };
                server.once('error', failed);
                try {
                    server.listen(randomInt(49_152, 65_536), '127.0.0.1', listening);
                } catch (error) {

                    // Synchronous setup failures must not leave callbacks attached to this owner.
                    server.off('error', failed);
                    server.off('listening', listening);
                    reject(error);
                }
            });
            break;
        } catch (error) {

            // A failed native bind emits error, not close. Retry only that unbound port collision;
            // closing/rebinding a successfully started server would destroy its attached Vite/HMR owner.
            if (server.listening || !(error instanceof Error) || !('code' in error) || error.code !== 'EADDRINUSE'
                || attempt === frontendFixtureBindAttempts - 1) throw error;
        }
    }
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('The frontend fixture listener has no port');
    const origin = `http://127.0.0.1:${address.port}`;

    // Prove actual Fetch transport on an inert missing route before any tested request.
    // Consume its body; every fetch/response error propagates without retrying application operations.
    const ready = await fetch(origin + '/__frontend-fixture-ready__');
    await ready.arrayBuffer();
    if (ready.status !== 404) throw new Error('The frontend fixture readiness path must remain inert');
    return origin;
}

/** Resolve the supplied named fixture and temporary-root parent before recursive removal.
 * An unexpected parent or prefix refuses cleanup; callers close their own Vite/listener before invoking it. */
async function removeBoundaryFixture(directory: string, prefix: string): Promise<void> {

    // Resolve both parents before recursive removal. A junction or an unexpected
    // caller path must not redirect cleanup outside this explicitly named fixture.
    const temporaryRoot = await fs.realpath(os.tmpdir());
    const target = await fs.realpath(directory);
    if (path.dirname(target) !== temporaryRoot || !path.basename(target).startsWith(prefix)) {
        throw new Error('Refusing to remove an unexpected frontend fixture directory');
    }
    await fs.rm(target, {recursive: true, force: true});
}

/** Register installed-file, source-HTTP/build ownership and representation-negotiation stories on isolated real owners. */
describe('frontend public asset delivery', () => {

    /** Exercise both real file limiters over loopback HTTP and prove exhausted requests skip file delivery. */
    it('bounds public assets and private downloads independently before serving files', async function boundsFileDelivery() {

        // The middleware captures limits at import. Give this fixture one request
        // per bucket without mutating the production values shared by other cases.
        const limits = {...settings.value, publicAssetClientLimit: 1, publicAssetWindowMinutes: 1,
            privateDownloadClientLimit: 1, privateDownloadWindowMinutes: 1};
        const configured = vi.spyOn(settings, 'value', 'get').mockReturnValue(limits);
        const {publicAssetLimiter, privateDownloadLimiter} = await import('../../src/backend/middleware/requestFileRateLimit.js')
            .finally(() => configured.mockRestore());
        const fixturePrefix = 'surveyor-file-admission-';
        const directory = await fs.mkdtemp(path.join(os.tmpdir(), fixturePrefix));
        const publicRoot = path.join(directory, 'public');
        const privateFile = path.join(directory, 'report.txt');
        const app = express();
        const server = http.createServer(app);
        try {

            // Observe each handler entry around real Express file delivery. Only
            // the existing private limiter selects the exhausted API response.
            await fs.mkdir(publicRoot);
            await fs.writeFile(path.join(publicRoot, 'fixture.js'), 'public fixture');
            await fs.writeFile(privateFile, 'private fixture');
            const servePublic = vi.fn(createFrontendAssets(publicRoot));

            /** Send the fixture's fixed private file when its limiter admits the request. */
            const servePrivate = vi.fn(function sendPrivateFixture(_request: Request, response: Response): void {
                response.sendFile(privateFile);
            });
            app.use('/app', publicAssetLimiter, servePublic);
            app.use(createPublicAssets(publicRoot, publicAssetLimiter));
            app.get('/api/v1/fixture-download', privateDownloadLimiter, servePrivate);
            app.get('/', (_request, response) => response.status(204).end());
            app.use((_request, response) => response.sendStatus(404));
            const origin = await listenFrontendFixture(server);
            const publicUrl = origin + '/app/fixture.js';
            const privateUrl = origin + '/api/v1/fixture-download';

            // Exhaust public capacity first. The same client can still fetch one
            // private download before that independent budget is also exhausted.
            const publicFile = await fetch(publicUrl);
            expect(publicFile.status).toBe(200);
            expect(await publicFile.text()).toBe('public fixture');
            const deniedPublic = await fetch(publicUrl);
            expect(deniedPublic.status).toBe(429);
            expect(deniedPublic.headers.get('content-type')).toContain('text/plain');
            expect(Number(deniedPublic.headers.get('retry-after'))).toBeGreaterThan(0);
            expect(await deniedPublic.text()).toBe('Too many requests');
            expect(servePublic).toHaveBeenCalledTimes(1);

            // General static delivery shares the public budget. An index-free
            // public root still falls through to the application homepage.
            const deniedGeneralAsset = await fetch(origin + '/fixture.js');
            expect(deniedGeneralAsset.status).toBe(429);
            await deniedGeneralAsset.text();
            expect((await fetch(origin + '/')).status).toBe(204);

            const privateFileResponse = await fetch(privateUrl);
            expect(privateFileResponse.status).toBe(200);
            expect(await privateFileResponse.text()).toBe('private fixture');
            const deniedPrivate = await fetch(privateUrl);
            expect(deniedPrivate.status).toBe(429);
            expect(deniedPrivate.headers.get('content-type')).toContain('application/problem+json');
            expect(Number(deniedPrivate.headers.get('retry-after'))).toBeGreaterThan(0);
            expect(await deniedPrivate.json()).toMatchObject({code: 'RATE_LIMITED', status: 429});
            expect(servePrivate).toHaveBeenCalledTimes(1);
        } finally {

            // Close the listener before removing its files and reset only the
            // loopback key used by these isolated limiter instances.
            if (server.listening) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
            await Promise.all([publicAssetLimiter.resetKey('127.0.0.1'), privateDownloadLimiter.resetKey('127.0.0.1')]);
            await removeBoundaryFixture(directory, fixturePrefix);
        }
    });

    /**
     * Mount both production static owners over a synthetic installed tree containing real private-target junctions.
     * Require the ordinary public file while rejecting linked private bytes, sidecars, dependency paths and an aliased root.
     */
    it('confines installed frontend and general static files to the public tree', async function confinesInstalledPublicFiles() {
        const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'surveyor-public-boundary-'));
        const publicRoot = path.join(directory, 'public');
        const frontendRoot = path.join(publicRoot, 'app');
        const privateRoot = path.join(directory, 'backend');
        const app = express();
        const server = http.createServer(app);
        try {

            // Both real production static owners see junctions that would expose
            // private bytes through plain express.static, including manifest assets.
            await fs.mkdir(path.join(frontendRoot, '.vite'), {recursive: true});
            await fs.mkdir(path.join(publicRoot, 'node_modules/private'), {recursive: true});
            await fs.mkdir(privateRoot);
            await fs.writeFile(path.join(publicRoot, 'visible.txt'), 'public fixture');
            await fs.writeFile(path.join(privateRoot, 'private.js'), 'private fixture');
            await fs.writeFile(path.join(privateRoot, 'private.js.br'), 'private sidecar fixture');
            await fs.writeFile(path.join(publicRoot, 'node_modules/private/package.json'), '{"private":true}');
            await fs.symlink(privateRoot, path.join(publicRoot, 'linked'), 'junction');
            await fs.symlink(privateRoot, path.join(frontendRoot, 'linked'), 'junction');
            await fs.writeFile(path.join(frontendRoot, '.vite/manifest.json'), JSON.stringify({entry: {file: 'linked/private.js'}}));
            app.use('/app', createFrontendAssets(frontendRoot));
            app.use('/public', createPublicAssets(publicRoot));
            app.use('/aliased-root', createPublicAssets(path.join(publicRoot, 'linked')));
            app.use((_req, res) => res.status(404).end());
            const origin = await listenFrontendFixture(server);
            const admitted = await fetch(origin + '/public/visible.txt');
            expect(admitted.status).toBe(200);
            expect(await admitted.text()).toBe('public fixture');
            for (const target of ['/public/linked/private.js', '/public/linked/private.js.br',
                '/app/linked/private.js', '/app/linked/private.js.br', '/public/node_modules/private/package.json',
                '/aliased-root/private.js']) {
                const denied = await fetch(origin + target, {headers: {'Accept-Encoding': 'br'}});
                expect(denied.status, target).toBe(404);
                expect(await denied.text(), target).not.toContain('private');
            }
        } finally {
            if (server.listening) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
            await removeBoundaryFixture(directory, 'surveyor-public-boundary-');
        }
    });

    /**
     * Run the actual boundary plugin in Vite middleware over public and private fixture sources, including a junction.
     * Require normal/absolute public URLs in a path with spaces and Unicode while rejecting private and malformed requests.
     */
    it('denies private files and dependency directories before real Vite HTTP transforms', async function deniesPrivateHttpFiles() {
        const {createServer} = await import('vite');
        const fixturePrefix = 'surveyor-http-boundary with spaces-ü-';
        const directory = await fs.mkdtemp(path.join(os.tmpdir(), fixturePrefix));
        const app = express();
        const server = http.createServer(app);
        try {

            // Vite's ordinary root includes these private files. The production
            // boundary must reject them independently of compiler/plugin routing.
            await fs.mkdir(path.join(directory, 'src/frontend'), {recursive: true});
            await fs.mkdir(path.join(directory, 'src/backend'), {recursive: true});
            await fs.mkdir(path.join(directory, 'node_modules/private'), {recursive: true});
            await fs.writeFile(path.join(directory, 'src/frontend/entry.ts'), 'export const visible = "public fixture";');
            await fs.writeFile(path.join(directory, 'src/backend/private.ts'), 'export const secret = "private fixture";');
            await fs.writeFile(path.join(directory, 'node_modules/private/package.json'), '{"private":true}');
            await fs.symlink(path.join(directory, 'src/backend'), path.join(directory, 'src/frontend/linked'), 'junction');
            const vite = await createServer({configFile: false, root: directory, base: '/app/',
                appType: 'custom', plugins: [frontendBoundary(directory)],
                optimizeDeps: {noDiscovery: true, include: []}, server: {middlewareMode: true, ws: {server}},
            });
            app.use(vite.middlewares);
            app.use((_req, res) => res.status(404).end());
            try {
                const origin = await listenFrontendFixture(server);
                const admitted = await fetch(origin + '/app/src/frontend/entry.ts');
                expect(admitted.status).toBe(200);
                expect(await admitted.text()).toContain('public fixture');

                // Match Vite's POSIX join so an absolute fixture path supplies
                // exactly one separator after @fs on either host platform.
                const publicFile = path.join(directory, 'src/frontend/entry.ts').split(path.sep).join('/');
                const absolute = await fetch(origin + encodeURI(path.posix.join('/app/@fs/', publicFile)));
                expect(absolute.status).toBe(200);
                expect(await absolute.text()).toContain('public fixture');

                // Exercise the same absolute URL form for private files, then
                // keep an internal repeated slash intact for the rejection case.
                const privateFile = path.join(directory, 'src/backend/private.ts').split(path.sep).join('/');
                const privateUrl = encodeURI(path.posix.join('/app/@fs/', privateFile));
                const malformedPublicUrl = encodeURI(path.posix.join('/app/@fs/', publicFile)
                    .replace('/src/frontend/entry.ts', '//src/frontend/entry.ts'));
                for (const target of ['/app/src/backend/private.ts', '/app/src/backend/private.ts?raw',
                    '/app/src/backend/private.ts?url', '/app/src/backend/private.ts.map',
                    '/app/src/frontend/linked/private.ts?raw', '/app/node_modules/private/package.json',
                    privateUrl, `${privateUrl}?raw`, malformedPublicUrl, '/app/@fs/src/frontend/entry.ts',
                    '/app/@id/private', '/app/@id/__x00__src/backend/private.ts',
                    '/app/src%2fbackend%2fprivate.ts?raw', '/app/src%5cbackend%5cprivate.ts?raw',
                    '/app/src%252fbackend%252fprivate.ts?raw', '/app/src/frontend/%2e%2e/backend/private.ts?raw',
                    `/app/__open-in-editor?file=${encodeURIComponent(privateFile)}`]) {
                    const denied = await fetch(origin + target);
                    expect(denied.status, target).toBe(404);
                    expect(await denied.text(), target).not.toContain('private fixture');
                }
            } finally { await vite.close(); }
        } finally {
            if (server.listening) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
            await removeBoundaryFixture(directory, fixturePrefix);
        }
    });

    /**
     * Build real source imports without writing output: shared media/UUID owners are public, private imports are refused.
     * Repeat through a public-folder junction to ensure filesystem aliasing cannot grant browser graph ownership.
     */
    it('rejects private sources and dependency paths in the actual browser build graph', async function rejectsPrivateBrowserImports() {
        const {build} = await import('vite');
        const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'surveyor-browser-boundary-'));
        try {

            // Compile real imports in a disposable source-shaped checkout. No
            // database, application setup or repository source edits are needed.
            await fs.mkdir(path.join(directory, 'src/frontend'), {recursive: true});
            await fs.mkdir(path.join(directory, 'src/backend'), {recursive: true});
            await fs.writeFile(path.join(directory, 'src/backend/private.ts'), 'export const secret = "private fixture";');
            const input = path.join(directory, 'src/frontend/entry.ts');

            // The new shared media owner is explicitly public; importing it
            // must not require broad publication of the common source tree.
            await fs.mkdir(path.join(directory, 'src/common/lib'), {recursive: true});
            await fs.copyFile('src/common/lib/fileMedia.ts', path.join(directory, 'src/common/lib/fileMedia.ts'));
            await fs.writeFile(input, 'export {imageFileAccept} from "../common/lib/fileMedia.ts";');
            await expect(build({configFile: false, root: directory, logLevel: 'silent',
                plugins: [frontendBoundary(directory)], build: {write: false, rollupOptions: {input}},
            })).resolves.toBeDefined();

            // The shared UUID implementation must reach the browser without exposing neighboring common sources.
            await fs.copyFile('src/common/lib/uuid.ts', path.join(directory, 'src/common/lib/uuid.ts'));
            await fs.writeFile(input, 'export {canonicalUuid, uuidKey} from "../common/lib/uuid.ts";');
            await expect(build({configFile: false, root: directory, logLevel: 'silent',
                plugins: [frontendBoundary(directory)], build: {write: false, rollupOptions: {input}},
            })).resolves.toBeDefined();
            await fs.writeFile(path.join(directory, 'src/common/lib/private.ts'), 'export const secret = "private fixture";');
            await fs.writeFile(input, 'export {secret} from "../common/lib/private.ts";');
            await expect(build({configFile: false, root: directory, logLevel: 'silent',
                plugins: [frontendBoundary(directory)], build: {write: false, rollupOptions: {input}},
            })).rejects.toThrow('Private source cannot enter the browser module graph');
            await fs.writeFile(input, 'export {secret} from "../backend/private.ts";');
            await expect(build({configFile: false, root: directory, logLevel: 'silent',
                plugins: [frontendBoundary(directory)], build: {write: false, rollupOptions: {input}},
            })).rejects.toThrow('Private source cannot enter the browser module graph');

            // A junction/symlink inside the public folder cannot make a private
            // target public. Directory junctions also work on unprivileged Windows.
            await fs.symlink(path.join(directory, 'src/backend'), path.join(directory, 'src/frontend/linked'), 'junction');
            await fs.writeFile(input, 'export {secret} from "./linked/private.ts";');
            await expect(build({configFile: false, root: directory, logLevel: 'silent',
                plugins: [frontendBoundary(directory)], build: {write: false, rollupOptions: {input}},
            })).rejects.toThrow('Private source cannot enter the browser module graph');
        } finally { await removeBoundaryFixture(directory, 'surveyor-browser-boundary-'); }
    });

    /**
     * Serve authored manifest files, compressed sidecars and a real font through the installed frontend middleware.
     * Check decoded content plus representation headers for weighted/tied encodings, HEAD/revalidation and identity/encoded Range.
     * Unlisted/missing files and invalid manifest escapes retain their separate fallback, refusal and construction contracts.
     */
    it('negotiates prepared encodings and retains original, HEAD, Range and missing-asset delivery', async function servesPreparedEncodings() {
        const fontBytes = await fs.readFile('node_modules/bootstrap-icons/font/fonts/bootstrap-icons.woff2');
        const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'surveyor-frontend-assets-'));
        const source = 'export const message = "A compressible application module";\n'.repeat(100);
        const style = '.fixture { color: white; }\n'.repeat(100);
        const scriptBytes = Buffer.from(source);
        const app = express();
        const server = http.createServer(app);
        try {

            // This isolated build-shaped directory owns public files and its
            // manifest. The actual Express middleware selects their encodings.
            await fs.mkdir(path.join(directory, 'assets'));
            await fs.mkdir(path.join(directory, '.vite'));
            await fs.writeFile(path.join(directory, '.vite/manifest.json'), JSON.stringify({entry: {
                    file: 'assets/entry-hash.js', css: ['assets/entry-hash.css'], assets: ['assets/icons-hash.woff2'],
                }}));
            await fs.writeFile(path.join(directory, 'assets/entry-hash.js'), scriptBytes);
            await fs.writeFile(path.join(directory, 'assets/entry-hash.js.br'), brotliCompressSync(scriptBytes));
            await fs.writeFile(path.join(directory, 'assets/entry-hash.js.gz'), gzipSync(scriptBytes));
            await fs.writeFile(path.join(directory, 'assets/entry-hash.css'), style);
            await fs.writeFile(path.join(directory, 'assets/entry-hash.css.gz'), gzipSync(style));
            await fs.writeFile(path.join(directory, 'assets/icons-hash.woff2'), fontBytes);
            await fs.writeFile(path.join(directory, 'assets/unlisted.js'), source);
            await fs.writeFile(path.join(directory, 'assets/unlisted.js.br'), brotliCompressSync(scriptBytes));
            app.use('/app', createFrontendAssets(directory));
            app.use((_req, res) => res.status(404).end());
            const origin = await listenFrontendFixture(server) + '/app';

            // Fetch decodes the real HTTP body. Its encoding/type/length headers
            // establish which stored representation supplied these same bytes.
            for (const encoding of ['br', 'gzip', 'identity']) {
                const response = await fetch(`${origin}/assets/entry-hash.js`, {headers: {'Accept-Encoding': encoding}});
                expect(response.status).toBe(200);
                expect(response.headers.get('content-encoding')).toBe(encoding === 'identity' ? null : encoding);
                expect(response.headers.get('content-type')).toContain('javascript');
                expect(response.headers.get('vary')).toContain('Accept-Encoding');
                expect(await response.text()).toBe(source);
            }

            // Actual browsers commonly list gzip first at the same quality as
            // Brotli. That order must not hide the smaller prepared encoding;
            // explicit weights/exclusions still keep their existing semantics.
            for (const [encoding, expected] of [
                ['gzip, deflate, br, zstd', 'br'],
                ['GZip, DEFLATE, BR', 'br'],
                ['gzip;q=1, br;q=0.5', 'gzip'],
                ['gzip;q=0.5, br;q=1', 'br'],
                ['gzip, br;q=0', 'gzip'],
                ['gzip, br, br;q=0.2', 'gzip'],
            ]) {
                const response = await fetch(`${origin}/assets/entry-hash.js`, {headers: {'Accept-Encoding': encoding!}});
                expect(response.headers.get('content-encoding'), encoding).toBe(expected);
                expect(await response.text()).toBe(source);
            }
            const head = await fetch(`${origin}/assets/entry-hash.js`, {method: 'HEAD', headers: {'Accept-Encoding': 'br'}});
            expect(head.status).toBe(200);
            expect(head.headers.get('content-encoding')).toBe('br');
            expect(head.headers.get('content-length')).toBe(String(brotliCompressSync(scriptBytes).length));
            expect(await head.text()).toBe('');
            const revalidated = await fetch(`${origin}/assets/entry-hash.js`, {

                // Explicit revalidation avoids Fetch adding Cache-Control:no-cache,
                // which intentionally requests a complete response from Express.
                headers: {'Accept-Encoding': 'br', 'If-None-Match': head.headers.get('etag')!, 'Cache-Control': 'max-age=0'},
            });
            expect(revalidated.status).toBe(304);
            expect(revalidated.headers.get('vary')).toContain('Accept-Encoding');
            expect(await revalidated.text()).toBe('');

            const fallback = await fetch(`${origin}/assets/entry-hash.css`, {headers: {'Accept-Encoding': 'br, gzip'}});
            expect(fallback.headers.get('content-encoding')).toBe('gzip');
            expect(fallback.headers.get('content-type')).toContain('text/css');
            expect(await fallback.text()).toBe(style);

            // WOFF2 is already a compressed binary format. The actual public
            // owner must preserve its font MIME, bytes and ordinary HEAD delivery.
            const font = await fetch(`${origin}/assets/icons-hash.woff2`, {headers: {'Accept-Encoding': 'br, gzip'}});
            expect(font.status).toBe(200);
            expect(font.headers.get('content-type')).toContain('font/woff2');
            expect(font.headers.get('content-encoding')).toBeNull();
            expect(Buffer.from(await font.arrayBuffer())).toEqual(fontBytes);
            const fontHead = await fetch(`${origin}/assets/icons-hash.woff2`, {method: 'HEAD'});
            expect(fontHead.status).toBe(200);
            expect(fontHead.headers.get('content-length')).toBe(String(fontBytes.length));
            expect(await fontHead.text()).toBe('');
            const range = await fetch(`${origin}/assets/entry-hash.js`, {headers: {'Accept-Encoding': 'br', Range: 'bytes=0-5'}});
            expect(range.status).toBe(206);
            expect(range.headers.get('content-encoding')).toBeNull();
            expect(await range.text()).toBe(source.slice(0, 6));

            // Fetch adds identity to Range requests itself. Use the actual HTTP
            // headers here to exercise a client explicitly forbidding identity.
            const encodedRange = await new Promise<http.IncomingMessage>((resolve, reject) => {
                http.get(`${origin}/assets/entry-hash.js`, {
                    headers: {'Accept-Encoding': 'br, identity;q=0', Range: 'bytes=0-5'},
                }, resolve).once('error', reject);
            });
            const chunks: Buffer[] = [];
            for await (const chunk of encodedRange) chunks.push(Buffer.from(chunk));
            expect(encodedRange.statusCode).toBe(200);
            expect(encodedRange.headers['content-encoding']).toBe('br');
            expect(brotliDecompressSync(Buffer.concat(chunks)).toString()).toBe(source);
            const weighted = await fetch(`${origin}/assets/entry-hash.js`, {
                headers: {'Accept-Encoding': 'br;q=0, gzip;q=0.8, identity;q=0.1'},
            });
            expect(weighted.headers.get('content-encoding')).toBe('gzip');
            expect(await weighted.text()).toBe(source);


            // Manifest eligibility controls sidecars independently of ordinary public-file presence.
            const unlisted = await fetch(`${origin}/assets/unlisted.js`, {headers: {'Accept-Encoding': 'br'}});
            expect(unlisted.headers.get('content-encoding')).toBeNull();
            expect(await unlisted.text()).toBe(source);
            expect((await fetch(`${origin}/assets/missing.js`)).status).toBe(404);
            expect((await fetch(`${origin}/assets/entry-hash.js`, {
                headers: {'Accept-Encoding': 'identity;q=0, br;q=0, gzip;q=0'},
            })).status).toBe(406);

            // Reject escaping manifest input when constructing the owner, before any file delivery.
            for (const file of ['../outside.js', 'C:/outside.js']) {
                await fs.writeFile(path.join(directory, '.vite/manifest.json'), JSON.stringify({entry: {file}}));
                expect(() => createFrontendAssets(directory)).toThrow('Invalid frontend asset manifest path');
            }
        } finally {

            // Close the owned listener before removing its named temporary root;
            // a failed assertion must not leave streams referencing that fixture.
            if (server.listening) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
            if (path.dirname(path.resolve(directory)) !== path.resolve(os.tmpdir())
                || !path.basename(directory).startsWith('surveyor-frontend-assets-')) throw new Error('Unexpected asset fixture cleanup path');
            await fs.rm(directory, {recursive: true, force: true});
        }
    });
});

// Public source transport, real SSR and actual hydration share the managed
// source-browser server. This database-free case protects installed mode.

/** Register the installed-release control independently of the temporary public/source fixture servers above. */
describe('Express-integrated frontend development', () => {

    /** Production mode must refuse source Vite initialization even when the development opt-in variable is present. */
    it('does not initialize Vite in an installed production release', async () => {

        // An unbound inert server is sufficient because the production guard must return before Vite creation.
        vi.stubEnv('NODE_ENV', 'production');
        vi.stubEnv('SURVEYOR_FRONTEND_DEV', '1');
        const server = http.createServer();
        await initializeFrontendDevelopment(server);
        expect(frontendDevelopmentServer()).toBeUndefined();
    });
});
