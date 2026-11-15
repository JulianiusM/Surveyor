/**
 * Records ownership of an already mounted private subsection when ordinary parent reads omit its entry hint.
 * The component ref callback captures only a changed mounted instance's actor epoch/context and resource;
 * re-rendering the same instance cannot transfer ownership to a replacement actor/resource. Currentness
 * intentionally survives temporary Session revalidation and locale/readiness changes so the child can
 * retain its own independently admitted read/draft. This is mount evidence only, never first-mount
 * admission, a copied protected DTO or a grant to execute the child's commands.
 */

import {shallowRef} from 'vue';
import {useFrontend} from '../../app/context';
import type {FrontendMountedSource, FrontendRequestScope, FrontendValueGetter} from '../../../types/browser/FrontendUiTypes';

/**
 * Create a component-ref binding and same-resource/actor ownership predicate for the supplied live resource getter.
 * Retain only instance identity plus captured scope/resource, leaving the child responsible for its
 * actual source and command state. The parent may preserve an already admitted child through omitted
 * entry hints; this helper cannot create admission from a warm cache or an absent mount.
 */
export function useMountedSource(resourceId: FrontendValueGetter<string>): FrontendMountedSource {
    const context = useFrontend();
    const scope = shallowRef<FrontendRequestScope>();
    const resource = shallowRef<string>();
    let component: unknown;

    /**
     * Receive the caller's actual Vue component ref, capturing scope/resource only when instance identity changes.
     * An identical reference is a no-op so a rerender cannot rebind old private ownership to a new actor;
     * a null/unmounted ref clears the captures. The callback stores no child DTO or draft and performs
     * no read, permission inference or command disposal on the child's behalf.
     */
    function bind(instance: unknown): void {
        if (instance === component) return;
        component = instance;

        // Vue releases this reference at unmount; no cache content keeps it alive.
        scope.value = instance ? context.capture() : undefined;
        resource.value = instance ? resourceId() : undefined;
    }

    /**
     * Report whether the captured mount still belongs to the live resource and the same actor epoch/context.
     * Compare those explicit ownership fields rather than full request readiness, locale or CSRF state,
     * so temporary Session revalidation does not discard an independently admitted child. A true result
     * retains component lifetime only; current reads/writes still require that child's full scope/admission.
     */
    function current(): boolean {
        return !!scope.value && resource.value === resourceId()
            && scope.value.epoch === context.epoch.value
            && scope.value.context === context.session.value?.context;
    }

    return {bind, current};
}
