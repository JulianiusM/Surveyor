/**
 * Configures Surveyor's Vue browser build, request-local SSR build and development asset pipeline.
 * Both graphs share the explicit frontend source/dependency boundary; browser output alone receives
 * license notices, a manifest and precompressed assets. SSR output remains outside public delivery.
 * The existing server/watch owners coordinate generated API/catalog inputs and application restarts;
 * this configuration selects compilation outputs without starting an application or opening a database.
 */

import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {writeFile} from 'node:fs/promises';
import {brotliCompress, constants, gzip} from 'node:zlib';
import {promisify} from 'node:util';
import {defineConfig, type Plugin} from 'vite';
import vue from '@vitejs/plugin-vue';
import {frontendBoundary, frontendBrowserDependencies} from './src/backend/modules/frontend/boundary.js';

const projectRoot = fileURLToPath(new URL('.', import.meta.url));
const compressBrotli = promisify(brotliCompress);
const compressGzip = promisify(gzip);

/**
 * Build the browser plugin which publishes the upstream Bootstrap icon-font license with public assets.
 * Its bundle hook reads the installed notice verbatim; release packaging retains that emitted file.
 * CSS-only font dependencies need this explicit asset because JavaScript license discovery may omit them.
 */
function frontendAssetLicenses(): Plugin {
    return {name: 'surveyor-frontend-asset-licenses',

        /**
         * Emit the installed font notice into the current browser bundle's licenses directory.
         * This hook adds one asset through Vite's output owner and modifies no dependency/source file.
         */
        generateBundle() {

            // Release packaging copies this public build tree verbatim, keeping
            // the upstream notice with the same release's emitted font files.
            this.emitFile({type: 'asset', fileName: 'licenses/bootstrap-icons-LICENSE.txt',
                source: readFileSync(resolve(projectRoot, 'node_modules/bootstrap-icons/LICENSE'), 'utf8')});
        },
    };
}

/**
 * Build the plugin which prepares Brotli/gzip alternatives for emitted browser text assets.
 * Compression belongs to release compilation so request delivery can select existing bytes directly.
 * The SSR graph does not install this plugin, and a sidecar is published only when smaller than its source.
 */
function precompressedAssets(): Plugin {
    return {name: 'surveyor-precompressed-assets',

        /**
         * Compress the current output bundle's JavaScript, CSS and SVG files beside their ordinary output.
         * The output directory bounds writes; bundle bytes supply content without rereading arbitrary files.
         * Missing output directories do nothing, while compression/write failures remain build failures.
         */
        async writeBundle(output, bundle) {
            if (!output.dir) return;

            // Only emitted browser text assets get sidecars. Source maps and SSR
            // modules remain outside public encoding negotiation and its manifest.
            for (const asset of Object.values(bundle)) {
                if (!/\.(?:js|css|svg)$/u.test(asset.fileName)) continue;
                const source = asset.type === 'chunk' ? asset.code : asset.source;
                const bytes = Buffer.from(source);
                const encoded = await Promise.all([

                    // Spend release-build time for the smallest slow-network
                    // payload; requests only serve the prepared representation.
                    compressBrotli(bytes, {params: {[constants.BROTLI_PARAM_QUALITY]: 11}}),
                    compressGzip(bytes, {level: 9}),
                ]);

                // A tiny file can be smaller without compression. Preserve its
                // original fallback instead of publishing a slower representation.
                for (const [index, extension] of ['br', 'gz'].entries()) {
                    if (encoded[index]!.length < bytes.length) {
                        await writeFile(resolve(output.dir, `${asset.fileName}.${extension}`), encoded[index]!);
                    }
                }
            }
        },
    };
}

/**
 * Select the browser or SSR compilation graph from Vite's isSsrBuild input.
 * Both use the existing Vue/source boundary and /app base; their entry points and output directories
 * stay distinct so either build preserves backend/print assets and never publishes SSR code as a browser file.
 */
export default defineConfig(({isSsrBuild}) => ({
    plugins: [frontendBoundary(projectRoot), vue(), ...isSsrBuild ? [] : [frontendAssetLicenses(), precompressedAssets()]],
    publicDir: false,
    base: '/app/',

    // Only reviewed browser entry points may produce publicly served optimized
    // modules. A request cannot discover or prebundle another installed package.
    optimizeDeps: {noDiscovery: true, include: frontendBrowserDependencies},
    server: {
        watch: {

            // API validators and catalog resources are published together by the
            // authored-input watcher, then its ready marker restarts Express/Vite.
            // Do not hydrate against intermediate generator writes; ordinary Vue
            // and stylesheet source edits still use Vite's normal HMR boundary.
            // Test traces and review/coverage reports contain HTML, but they are
            // runtime evidence rather than application inputs. Watching them would
            // replace a live document and discard drafts while a browser test runs.
            ignored: ['**/.generated/**', '**/src/common/localization/generated/**', '**/src/types/**',
                '**/.temp/**', '**/artifacts/**', '**/test-results/**', '**/playwright-report/**', '**/coverage/**', '**/dist/**'],
        },
    },
    build: {
        target: 'es2020',
        outDir: resolve(projectRoot, isSsrBuild ? 'dist/frontend-server' : 'dist/public/app'),
        emptyOutDir: true,
        manifest: !isSsrBuild,
        ssrManifest: !isSsrBuild,
        sourcemap: true,
        rollupOptions: {
            input: resolve(projectRoot, isSsrBuild
                ? 'src/frontend/app/entry-server.ts'
                : 'src/frontend/app/entry-client.ts'),
            output: isSsrBuild ? {entryFileNames: 'entry-server.mjs', chunkFileNames: '[name]-[hash].mjs'} : undefined,
        },
    },
}));
