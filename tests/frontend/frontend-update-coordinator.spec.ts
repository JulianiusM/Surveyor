/**
 * Exercises actual installed-release coordination with controlled reload delivery, route policy and Session-storage
 * boundaries.
 * Live draft/command guards must delay compatible or incompatible replacement, while deliberate recovery stays
 * distinct from automatic reload and uncertain command replay.
 * Independent document instances test repeated chunk-failure markers and storage failures; server-rendered
 * coordinators never request a browser reload. Global storage facades are restored after each case.
 */

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {createUpdateCoordinator} from '../../src/frontend/app/updateCoordinator';

const original = {buildId: 'original', apiCompatibility: 'v1'};
const replacement = {buildId: 'replacement', apiCompatibility: 'v1'};

/**
 * Permit automatic reload for cases whose separate draft/command guards are the intended control.
 * This fixed route-policy input returns true without observing or changing application state.
 * The actual coordinator still decides whether update compatibility, active commands and saved reload markers allow
 * delivery.
 */
function allowsAutomaticReload(): boolean { return true; }

beforeEach(() => {
    const storage = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {

        /**
         * Read the requested reload marker from this case's private in-memory Session-storage map.
         * Return its stored string or absence without synthesizing a reload decision.
         * The actual coordinator writes/checks markers through the separately supplied storage boundary.
         */
        getItem: (key: string) => storage.get(key),

        /**
         * Store the supplied reload marker key/value in this case's private Session-storage map.
         * The real coordinator selects the key and controls when a successful write permits automatic reload.
         * No browser storage or document navigation is changed by this observer.
         */
        setItem: (key: string, value: string) => storage.set(key, value)});
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('installed release replacement', () => {
    it('keeps a static document through release and chunk failures without blocking guarded deliberate recovery', async () => {
        const reload = vi.fn();
        const updates = createUpdateCoordinator(original, true, () => false, reload);
        let clean = false;
        updates.registerGuard(() => clean);
        updates.observe(replacement);
        updates.chunkFailed();
        await Promise.resolve();
        expect(updates.available.value).toBe(true);
        expect(updates.requestReload()).toBe(false);
        expect(reload).not.toHaveBeenCalled();
        expect(sessionStorage.getItem('surveyor:reload:original:replacement')).toBeUndefined();
        expect(updates.requestRecoveryReload()).toBe(false);

        // Static-route policy never substitutes for draft or admitted-command
        // protection. Deliberate recovery still waits for both owners to release.
        clean = true;
        const finish = updates.commandStarted();
        expect(updates.requestRecoveryReload()).toBe(false);
        finish();
        await Promise.resolve();
        expect(reload).not.toHaveBeenCalled();
        expect(updates.requestRecoveryReload()).toBe(true);
        expect(reload).toHaveBeenCalledOnce();
        updates.dispose();
    });

    it('consults live route policy when a delayed command releases an automatic replacement', async () => {
        const reload = vi.fn();
        let dynamic = true;
        const updates = createUpdateCoordinator(original, true, () => dynamic, reload);
        const finish = updates.commandStarted();
        updates.observe(replacement);
        await Promise.resolve();

        // A newly committed static visit must not inherit the source list's
        // reload permission when an older asynchronous command finally settles.
        dynamic = false;
        finish();
        await Promise.resolve();
        expect(reload).not.toHaveBeenCalled();
        expect(updates.requestReload()).toBe(false);

        dynamic = true;
        expect(updates.requestReload()).toBe(true);
        expect(reload).toHaveBeenCalledOnce();
        updates.dispose();
    });

    it('preserves a mounted draft and lets a compatible save finish before one reload', async () => {
        const reload = vi.fn();
        const updates = createUpdateCoordinator(original, true, allowsAutomaticReload, reload);
        let dirty = true;
        updates.registerGuard(() => !dirty);
        updates.observe(replacement);
        await Promise.resolve();
        expect(updates.available.value).toBe(true);
        expect(updates.incompatible.value).toBe(false);
        expect(reload).not.toHaveBeenCalled();
        const finish = updates.commandStarted();
        dirty = false;
        expect(updates.requestReload()).toBe(false);
        finish();
        await Promise.resolve();
        updates.observe(replacement);
        await Promise.resolve();
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('defers an incompatible update or retired lazy chunk while an uncertain command remains', async () => {
        const reload = vi.fn();
        const updates = createUpdateCoordinator(original, true, allowsAutomaticReload, reload);
        let uncertain = true;
        updates.registerGuard(() => !uncertain);
        updates.observe({...replacement, apiCompatibility: 'v2'});
        updates.chunkFailed();
        await Promise.resolve();
        expect(updates.incompatible.value).toBe(true);
        expect(reload).not.toHaveBeenCalled();
        uncertain = false; // The user acknowledged departure; no command was replayed.
        expect(updates.requestReload()).toBe(true);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('prevents repeated unchanged-build chunk failures from becoming a reload loop', async () => {
        const storage = new Map<string, string>();
        vi.stubGlobal('sessionStorage', {

            /**
             * Read a saved reload marker shared by the controlled successive-document instances in this one case.
             * Preserve the exact map value so actual coordinator logic can suppress a repeated unchanged-build chunk
             * failure.
             * This fixture does not infer or reset markers between those document instances.
             */
            getItem: (key: string) => storage.get(key),

            /**
             * Record the actual coordinator's reload marker in the controlled successive-document map.
             * Retain it for the later instance so the assertion can detect an unintended reload loop.
             * No network request, document replacement or independent retry policy is implemented here.
             */
            setItem: (key: string, value: string) => storage.set(key, value)});
        const reload = vi.fn();
        for (let document = 0; document < 2; document++) {
            const updates = createUpdateCoordinator(original, true, allowsAutomaticReload, reload);
            updates.chunkFailed();
            await Promise.resolve();
            updates.dispose();
        }
        expect(reload).toHaveBeenCalledTimes(1);
        expect(sessionStorage.getItem('surveyor:reload:original:original')).toBe('1');
        const deliberateReload = vi.fn();
        const deliberate = createUpdateCoordinator(original, true, allowsAutomaticReload, deliberateReload);
        let clean = false;
        deliberate.registerGuard(() => clean);
        deliberate.chunkFailed();
        await Promise.resolve();
        expect(deliberate.requestReload()).toBe(false);
        expect(deliberate.requestRecoveryReload()).toBe(false);

        clean = true;
        const finish = deliberate.commandStarted();
        expect(deliberate.requestRecoveryReload()).toBe(false);
        finish();
        await Promise.resolve();
        expect(deliberateReload).not.toHaveBeenCalled();
        expect(deliberate.requestRecoveryReload()).toBe(true);
        expect(deliberateReload).toHaveBeenCalledTimes(1);
        deliberate.dispose();
    });

    it.each(['getter', 'read', 'write'] as const)(
        'retains explicit recovery without automatic document retries after storage %s failure', async phase => {
            if (phase === 'getter') {
                Object.defineProperty(globalThis, 'sessionStorage', {configurable: true,

                    /**
                     * Throw the controlled storage-access failure when the real coordinator obtains Session storage.
                     * Supply no storage object or saved marker in this selected failure case.
                     * The coordinator must retain deliberate recovery while refusing unguarded automatic retries.
                     */
                    get() { throw new Error('Storage unavailable'); }});
            } else {
                vi.stubGlobal('sessionStorage', {

                    /**
                     * Model this selected storage failure phase at the marker-read boundary.
                     * Throw for the read-failure case and otherwise return ordinary absent marker evidence for the
                     * later write-failure case.
                     * The real coordinator owns automatic-refusal and deliberate-recovery decisions; this method
                     * injects no retry.
                     */
                    getItem() { if (phase === 'read') throw new Error('Storage read failed'); return null; },

                    /**
                     * Throw the controlled marker-write failure after the real coordinator's prior storage
                     * access/read.
                     * Store no marker and provide no successful persistence acknowledgment.
                     * The case requires automatic reload to remain blocked rather than loop across successive document
                     * instances.
                     */
                    setItem() { throw new Error('Storage write failed'); },
                });
            }
            const reload = vi.fn();
            for (let document = 0; document < 2; document++) {
                const updates = createUpdateCoordinator(original, true, allowsAutomaticReload, reload);
                updates.chunkFailed();
                await Promise.resolve();
                expect(updates.available.value).toBe(true);
                expect(updates.requestReload()).toBe(false);
                updates.dispose();
            }
            expect(reload).not.toHaveBeenCalled();

            const deliberate = createUpdateCoordinator(original, true, allowsAutomaticReload, reload);
            expect(deliberate.requestRecoveryReload()).toBe(true);
            expect(deliberate.requestRecoveryReload()).toBe(false);
            expect(reload).toHaveBeenCalledTimes(1);
            deliberate.dispose();
        },
    );

    it('allows restoring a fallback copy and never reloads from server rendering', async () => {
        const reload = vi.fn();
        const restored = createUpdateCoordinator(replacement, true, allowsAutomaticReload, reload);
        restored.observe(original);
        const server = createUpdateCoordinator(original, false, allowsAutomaticReload, reload);
        server.observe(replacement);
        await Promise.resolve();
        expect(reload).toHaveBeenCalledTimes(1);
        server.dispose(); restored.dispose();
    });
});
