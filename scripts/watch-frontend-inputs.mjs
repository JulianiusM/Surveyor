/**
 * Owns development observation of authored API contracts, language catalogs and permission identities.
 * Changes trigger serialized API-then-locale generation; a readiness marker allows the Express watcher to
 * restart after a complete current batch. Generated outputs are deliberately unwatched, and newer saves
 * supersede publication without racing generators or advertising partial contract/catalog state.
 */
import {renameSync, watch} from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readinessPublicationAttempts = 5;
const readinessPublicationRetryDelay = 25;
let timer;
let running = false;
let queued = false;
let stopping = false;
let child;

/**
 * Run the named repository generator through the installed Node process and await its exit.
 * Output remains attached to the development terminal; launch errors or nonzero exits reject this batch.
 * Retain the current child so shutdown can stop it without copying generator logic into the watcher.
 */
function generate(script) {

    /**
     * Start this generator and bridge its native lifecycle into the caller's completion promise.
     * resolve/reject belong to this invocation only, so another save cannot complete the wrong batch.
     */
    return new Promise(function startGenerator(resolve, reject) {

        // Use the installed Node and existing script owner; the watcher does not copy
        // generation logic or add a network/package-runner fallback.
        const generation = spawn(process.execPath, [path.join(root, 'scripts', script)], {cwd: root, stdio: 'inherit'});
        child = generation;

        /**
         * Retire this exact child after exit and resolve only a successful generator status.
         * A later child, if present, retains its handle; failure identifies the selected script and code.
         */
        function completeGenerator(code) {
            if (child === generation) child = undefined;
            if (code === 0) resolve();
            else reject(new Error(`${script} exited with ${code}`));
        }
        generation.once('error', reject);
        generation.once('exit', completeGenerator);
    });
}

/**
 * Run one serialized dependency batch and publish readiness only if no newer save or shutdown owns it.
 * Concurrent requests queue another pass rather than starting competing children. Invalid intermediate edits
 * report their generator failure while observation remains alive; finally releases the running state and
 * schedules any queued work without pretending the failed/currently superseded batch is ready.
 */
async function regenerate() {
    if (running) { queued = true; return; }
    running = true;

    try {

        // Locale generation consumes API problem contracts and the authored permission
        // registry, so its dependent outputs must never race API regeneration.
        await generate('generate-api.mjs');
        if (stopping) return;
        await generate('generate-locales.mjs');
        if (stopping || queued) return;

        // A known newer save owns another complete batch. Generated files themselves
        // are unwatched, and this marker is the only dependent Express restart signal.
        await fs.mkdir(path.join(root, '.generated'), {recursive: true});
        if (stopping || queued) return;
        await publishReadiness();
    } catch (error) {

        // Keep watching after a malformed intermediate edit; the next saved correction recovers.
        if (!stopping) console.error(error.message);
    } finally {
        running = false;
        if (queued && !stopping) { queued = false; schedule(); }
    }
}

/**
 * Stage this process's readiness receipt and atomically replace the shared marker for a still-current batch.
 * Check newer-save/shutdown state immediately before each synchronous rename, so that check cannot yield to
 * another input event. Retry only brief declared sharing failures within the fixed publication allowance;
 * all other failures propagate, and finally removes this process's unused staging file.
 */
async function publishReadiness() {
    const directory = path.join(root, '.generated');
    const marker = path.join(directory, 'frontend-ready.json');
    const pending = path.join(directory, `frontend-ready-${process.pid}.tmp`);
    try {

        // This process owns one serialized batch and one ignored sibling. Writing
        // it can yield to input callbacks without touching Express's restart marker.
        await fs.writeFile(pending, JSON.stringify({completed: Date.now()}));
        for (let attempt = 1; attempt <= readinessPublicationAttempts; attempt++) {

            // A known newer save or shutdown retires this batch even if it arrived
            // during a retry delay. Never yield between this check and rename.
            if (stopping || queued) return;
            try {
                renameSync(pending, marker);
                return;
            } catch (error) {

                // Windows file handles can briefly block atomic replacement. Retain
                // both files and retry only publication; other/exhausted failures
                // still reach the existing regeneration error owner immediately.
                if (attempt === readinessPublicationAttempts
                    || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error;
            }
            await delay(readinessPublicationRetryDelay);
        }
    } finally {

        // Remove only this process's exact staging file. A successful rename has
        // already consumed it; a queued/stopped/failed batch leaves no false marker.
        await fs.unlink(pending).catch(ignoreConsumedMarker);
    }
}

/**
 * Admit ENOENT when removing the marker staging file because a successful rename already consumed it.
 * Other unlink errors propagate through publication cleanup instead of hiding an unretired staging file.
 */
function ignoreConsumedMarker(error) {
    if (error.code !== 'ENOENT') throw error;
}

/**
 * Coalesce idle input events behind the existing debounce timer or mark a running batch as superseded.
 * The queued flag changes immediately, before any timer delay, so late input prevents obsolete readiness.
 * This function starts no concurrent generator and retains at most one pending timer.
 */
function schedule() {

    // Mark a running batch before the debounce delay: otherwise a late save could
    // publish readiness for that batch before its delayed callback noticed the edit.
    if (running) { queued = true; return; }
    clearTimeout(timer);
    timer = setTimeout(regenerateScheduledInputs, 200);
}

/**
 * Consume the pending debounce timer and hand work to regenerate's own asynchronous error owner.
 * The timer handle is cleared before starting, allowing subsequent idle saves to own a new delay.
 */
function regenerateScheduledInputs() {
    timer = undefined;
    void regenerate();
}

/**
 * React to a contract/catalog directory event only when its supplied filename has an authored YAML/JSON suffix.
 * The event kind is immaterial, including rename-based editor saves; missing filenames do not trigger a batch.
 * The watched directories exclude generated output, preventing self-triggered generation loops.
 */
function observeContractOrCatalog(_event, filename) {
    if (filename && /\.(?:ya?ml|json)$/.test(filename.toString())) schedule();
}

/**
 * React only to permissions.ts changes within the watched native-library parent directory.
 * Watching the parent survives atomic editor replacement; other library events remain outside generated-input
 * ownership and keep the development server's ordinary source-restart behavior.
 */
function observePermissionRegistry(_event, filename) {
    if (filename && filename.toString() === 'permissions.ts') schedule();
}

/**
 * Schedule locale regeneration when the invoice catalog parent's en.ts entry changes.
 * The parent watch survives atomic saves and ignores unrelated filenames; selected invoice messages then flow
 * through the same serialized API/catalog batch as common locale changes.
 */
function observeInvoiceCatalog(_event, filename) {
    if (filename && filename.toString() === 'en.ts') schedule();
}

/**
 * Schedule regeneration when the watched common-library entry is exactly utf8.ts.
 * The API compiler embeds this runtime-neutral password measurement in standalone validators, so its source
 * change must rebuild generated input contracts before Express receives the readiness marker.
 */
function observeUtf8Measurement(_event, filename) {
    if (filename && filename.toString() === 'utf8.ts') schedule();
}

const watchers = [];
for (const directory of ['contracts/api/v1', 'src/common/locales']) {
    watchers.push(watch(path.join(root, directory), {recursive: true}, observeContractOrCatalog));
}
watchers.push(watch(path.join(root, 'src/backend/modules/lib'), observePermissionRegistry));
watchers.push(watch(path.join(root, 'src/backend/modules/invoice/locales'), observeInvoiceCatalog));
watchers.push(watch(path.join(root, 'src/common/lib'), observeUtf8Measurement));

/**
 * Retire observation after SIGINT/SIGTERM by marking shutdown, clearing the timer and closing every watch.
 * Signal the retained generator child when one is active; running asynchronous cleanup sees stopping and
 * cannot publish readiness or enqueue another batch after the development group has begun shutdown.
 */
function stop() {
    stopping = true;
    clearTimeout(timer);
    for (const watcher of watchers) watcher.close();
    child?.kill();
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
console.log('Watching frontend contracts, language catalogs and permission registry.');
