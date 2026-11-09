import {shallowRef} from 'vue';
import {useFrontend} from '../app/context';
import type {FrontendMountedSource, FrontendRequestScope, FrontendValueGetter} from '../../types/FrontendUiTypes';

/** Keep an already mounted private subsection with its own admitted read through
 * an ordinary parent response that omits entry hints. This records component
 * ownership only; the child remains responsible for its source and commands. */
export function useMountedSource(resourceId: FrontendValueGetter<string>): FrontendMountedSource {
    const context = useFrontend();
    const scope = shallowRef<FrontendRequestScope>();
    const resource = shallowRef<string>();
    let component: unknown;

    /** Capture only a real newly mounted instance. Re-rendering the same instance
     * cannot transfer an old child's ownership to another actor or resource. */
    function bind(instance: unknown): void {
        if (instance === component) return;
        component = instance;

        // Vue releases this reference at unmount; no cache content keeps it alive.
        scope.value = instance ? context.capture() : undefined;
        resource.value = instance ? resourceId() : undefined;
    }

    /** Parent omission may preserve only this exact actor and resource lifetime.
     * Temporary session revalidation does not release an admitted child. */
    function current(): boolean {
        return !!scope.value && resource.value === resourceId()
            && scope.value.epoch === context.epoch.value
            && scope.value.context === context.session.value?.context;
    }

    return {bind, current};
}
