/**
 * Owns browser document startup, pre-hydration draft protection and deliberate failure recovery.
 * The shared stylesheet is loaded once, complete bootstrap decoding precedes private app construction,
 * and original editable controls remain protected until mounted draft owners successfully take over.
 * A failed route/codec/mount keeps existing DOM and exposes the shell's guarded reload capability,
 * with localized discard consent rather than serializing values or replaying actions. Successful startup
 * aligns document language/direction, retains the app through bfcache and moves focus only after real
 * path commitment; feature reads/commands retain their existing scoped admission and recovery owners.
 */

import {nextTick, watch} from 'vue';
import type {NavigationFailure, RouteLocationNormalized} from 'vue-router';
import {decodeBootstrap} from './hydration/serializeBootstrap';
import {createFrontendApp, initializeFrontendApp} from './createApp';
import {hasHydrationDrafts} from './hydration/mountPreservingDrafts';
import {createTranslator, localeManifest} from '../../common/localization/translator';
import type {Locale} from '../../types/shared/LocalizationTypes';
import type {FrontendContext, FrontendVoidCallback} from '../../types/browser/FrontendUiTypes';

// Client loading and SSR links consume one frontend-owned cascade composition.
import '../styles/application.sass';

/**
 * Set the actual document language and reading direction from the current generated locale declaration.
 * The watcher supplies Locale at initial render and later confirmed changes; use the shared manifest
 * and existing ltr fallback rather than another direction registry. This updates accessibility/
 * presentation attributes only and performs no preference write, actor transition or feature refetch.
 */
function updateDocumentLanguage(locale: Locale): void {

    // Assistive technology reads the selected interface language from the document;
    // direction comes from the same generated catalog rather than a second registry.
    document.documentElement.lang = locale;
    document.documentElement.dir = localeManifest.find(entry => entry.locale === locale)?.direction ?? 'ltr';
}

/**
 * Attach the supplied deliberate reload callback to the shell's existing recovery button and expose readiness.
 * Find that actual node within container, return if absent, and attach its listener before setting
 * the root recovery-ready attribute. Keep all current/partially hydrated controls and markup mounted;
 * entry owns one startup attempt and this helper creates no replacement DOM, form submission or reload itself.
 */
function showStartupRecovery(container: Element, recover: FrontendVoidCallback): void {

    // Static Help inputs and any partially mounted owners keep their original
    // nodes. Attach the guarded action before making that capability visible.
    const button = container.querySelector<HTMLButtonElement>('[data-frontend-startup-reload]');
    if (!button) return;
    button.addEventListener('click', recover);
    container.setAttribute('data-frontend-startup-recovery-ready', 'true');
}

/**
 * Start this browser document once by locating its container, protecting native drafts and decoding complete bootstrap.
 * Construct the app with a live reload guard, settle routing/language and initialize restored controls
 * before transferring protection to mounted owners. Install bfcache-aware disposal/resume and committed
 * path focus handling on success; failure retains initial/partial DOM guards, exposes deliberate
 * recovery and marks startup failed without treating unavailable initialization as a successful app.
 */
async function start(): Promise<void> {
    const container = document.getElementById('surveyor-frontend');
    if (!container) {
        console.error('The frontend application container is missing.');
        return;
    }
    let context: FrontendContext | undefined;
    let discardApproved = false;

    /**
     * Read whether a deliberately approved departure or absence of current native hydration drafts permits initial reload.
     * Use the same live editable-field rules as mountPreservingDrafts, retaining no copied value or
     * secret/File serialization. The update owner may still refuse because of independently mounted
     * drafts or admitted commands; this predicate grants only this temporary document guard's consent.
     */
    function mayReloadInitialDocument(): boolean {
        return discardApproved || !hasHydrationDrafts(container!);
    }

    /**
     * Handle native beforeunload while initial controls have not handed protection to mounted owners.
     * Consume a one-use discard approval at actual departure, otherwise prevent unloading only when
     * current editable controls contain a genuine draft. A cancelled departure retains no approval
     * lease, and this listener neither clears fields nor automatically submits or acknowledges a command.
     */
    function protectInitialDrafts(event: BeforeUnloadEvent): void {

        // Consume explicit consent at the actual browser departure, which can
        // happen after location.reload returns. A canceled departure retains no lease.
        if (discardApproved) { discardApproved = false; return; }
        if (mayReloadInitialDocument()) return;
        event.preventDefault();
        event.returnValue = '';
    }

    /**
     * Request deliberate recovery reload after consulting live initial controls and localized discard consent.
     * Use the existing context coordinator when available, otherwise native reload before context creation;
     * release consent immediately if dispatch was blocked and let beforeunload consume dispatched consent.
     * Other mounted/command guards remain independent, and no form value, credential or File is serialized
     * or replayed while repairing codec, lazy-route or initialization delivery.
     */
    function recoverStartup(): void {

        // Read live controls, including files and autofill, at the decision boundary.
        // No form value is serialized or automatically submitted by recovery.
        if (!mayReloadInitialDocument()) {

            // Healthy startup needs only the application's locale instance. Build
            // a fallback translator only when recovery precedes context creation.
            const messages = context?.messages.value ?? createTranslator(document.documentElement.lang);
            if (!window.confirm(messages.t('draft.discard'))) return;
        }
        discardApproved = true;
        let dispatched = false;
        try {
            if (context) dispatched = context.updates.requestRecoveryReload();
            else {
                window.location.reload();
                dispatched = true;
            }
        } finally {

            // A blocked attempt releases consent immediately. A dispatched reload
            // consumes it in beforeunload instead of triggering a second prompt.
            if (!dispatched) discardApproved = false;
        }
    }

    window.addEventListener('beforeunload', protectInitialDrafts);
    try {

        // Bootstrap must validate before any private application owner exists.
        // Its own lazy validator can fail before Router/context construction.
        const node = document.getElementById('surveyor-frontend-state');
        const value: unknown = JSON.parse(node?.textContent ?? 'null');
        const bootstrap = await decodeBootstrap(value);
        const application = createFrontendApp(bootstrap, true, mayReloadInitialDocument);
        const {router} = application;
        context = application.context;
        await router.isReady();
        watch(context.locale, updateDocumentLanguage, {immediate: true});
        const stop = await initializeFrontendApp(application, container);

        // Mounted guards now protect the restored models. Only after that handoff
        // may the temporary DOM guard and its beforeunload listener retire.
        container.setAttribute('data-frontend-hydrated', 'true');

        // The same success marker dismisses the safe-default notice even when
        // the independent inline monitor could not execute. Vue owns no hidden prop.
        application.releaseInitialReloadGuard();
        window.removeEventListener('beforeunload', protectInitialDrafts);

        // A bfcache restore resumes this same application; disposing a persisted
        // pagehide would leave visible controls with permanently obsolete transport.
        window.addEventListener('pagehide', event => { if (!event.persisted) stop(); });
        window.addEventListener('pageshow', event => {
            if (event.persisted) window.dispatchEvent(new Event('focus'));
        });

        /**
         * Move focus to the main region only after a successful path-changing navigation actually commits.
         * Ignore failed/same-path visits, wait for Vue's render and verify the exact destination still matches
         * before focusing without scroll. Query/preview owners keep their own interaction, and cancelled,
         * obsolete or superseded lazy delivery cannot steal focus from the retained draft or newer destination.
         */
        async function focusDestination(to: RouteLocationNormalized, from: RouteLocationNormalized,
            failure?: NavigationFailure | void): Promise<void> {

            // Path/query owners handle their own unchanged-document interaction.
            if (failure || to.path === from.path) return;
            await nextTick();
            if (router.currentRoute.value.fullPath !== to.fullPath) return;
            document.getElementById('frontend-main')?.focus({preventScroll: true});
        }
        router.afterEach(focusDestination);
    } catch (error) {

        // Keep available initial controls and surface recovery even when no component
        // mounted. Existing partial command owners, if any, retain their guards.
        showStartupRecovery(container, recoverStartup);
        container.setAttribute('data-frontend-startup-failed', 'true');
        console.error('Frontend startup failed.', error);
    }
}

void start();
