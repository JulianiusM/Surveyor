/**
 * Owns the common reactive page-title output used by server rendering and subsequent browser route/locale changes.
 * Feature callers supply a value/ref/getter and choose a complete title or the normal localized app suffix;
 * undefined lets another mounted feature retain title responsibility. The effect writes the shared output
 * without subscribing to that output, avoiding feedback between multiple mounted callers. Vue owns effect
 * teardown and the next feature writes its own title rather than this helper restoring an older page's text.
 */

import {toValue, watchEffect, type MaybeRefOrGetter} from 'vue';
import {useFrontend} from '../../app/context';

/**
 * Reactively publish the supplied feature title to shared context and, in browser mode, document.title.
 * Read title through toValue, leave the output untouched for undefined and append the localized app
 * name unless complete is true. The effect owns no navigation, admission or document HTML rendering;
 * callers provide their input wording rather than deriving it from the shared output and creating a loop.
 */
export function usePageTitle(title: MaybeRefOrGetter<string | undefined>, complete = false): void {
    const context = useFrontend();
    watchEffect(() => {

        // A route wrapper may own only an admission error. Undefined leaves the
        // mounted feature in charge of its ordinary page title.
        const value = toValue(title);
        if (value === undefined) return;

        // Do not read the shared output inside this effect: two mounted consumers
        // would otherwise subscribe to each other's writes and repeatedly rerun.
        const pageTitle = complete ? value : `${value} | ${context.messages.value.t('app.title')}`;
        context.pageTitle.value = pageTitle;
        if (context.browser) document.title = pageTitle;
    });
}
