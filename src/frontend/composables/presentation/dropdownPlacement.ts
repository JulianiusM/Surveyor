/**
 * Owns viewport measurement and computed placement for a caller's retained native-details dropdown.
 * The stable details ref supplies actual summary/menu nodes; mounted toggle, resize and captured ancestor
 * scroll events recompute above/below choice, horizontal gutter and local height constraints. Static
 * mobile navigation menus reset to ordinary flow rather than inheriting desktop absolute placement.
 * Listeners retire with the component, while disclosure, mixed native content, focus and feature commands
 * remain with AppNavigationDropdown/callers rather than a competing menu/portal owner.
 */

import {onBeforeUnmount, onMounted, ref, type CSSProperties, type Ref} from 'vue';

/**
 * Return reactive placement styles and an explicit measurement function for the retained details ref.
 * Register actual-node toggle plus window/document geometry listeners after mount and remove them
 * on unmount; the caller owns that stable node's lifecycle. This helper neither opens/closes the
 * menu nor translates layout measurements into command, navigation or focus admission.
 */
export function useDropdownPlacement(element: Ref<HTMLDetailsElement | null>) {
    const dropdownStyle = ref<CSSProperties>({});

    /**
     * Measure the actual open details summary and direct dropdown menu, returning early when either is absent.
     * For static-position menus clear prior overrides; otherwise compare full scroll height with room
     * above/below, retain the existing spacer and correct measured horizontal collision within a viewport
     * gutter. Publish bounded local max-height/overflow styles without moving DOM ownership or focus;
     * closed menus keep their existing state until the caller's next actual opening/measurement.
     */
    function updatePlacement(): void {
        const disclosure = element.value;
        if (!disclosure?.open) return;
        const trigger = disclosure.querySelector('summary');
        const menu = disclosure.querySelector<HTMLElement>(':scope > .dropdown-menu');
        if (!trigger || !menu) return;

        // Bootstrap keeps collapsed mobile navigation menus in normal document flow.
        // Those menus need no collision handling and must retain their natural height.
        if (getComputedStyle(menu).position === 'static') {
            dropdownStyle.value = {};
            return;
        }

        const bounds = trigger.getBoundingClientRect();
        const menuBounds = menu.getBoundingClientRect();
        const height = Math.max(menuBounds.height, menu.scrollHeight);
        const roomBelow = window.innerHeight - bounds.bottom;
        const roomAbove = bounds.top;
        const above = height + 2 > roomBelow && roomAbove > roomBelow;
        const vertical: CSSProperties = above
            ? {top: 'auto', bottom: '100%', marginTop: '0', marginBottom: 'var(--bs-dropdown-spacer)'}
            : {top: '100%', bottom: 'auto', marginTop: 'var(--bs-dropdown-spacer)', marginBottom: '0'};

        // End-aligned profile menus can otherwise extend left of a narrow
        // viewport; card menus can extend past either edge. Correct the measured
        // position without changing their trigger, DOM ownership or focus.
        const previousShift = Number.parseFloat(menu.style.translate) || 0;
        const horizontalCorrection = Math.max(16 - menuBounds.left,
            Math.min(0, window.innerWidth - 16 - menuBounds.right));
        dropdownStyle.value = {...vertical, translate: `${previousShift + horizontalCorrection}px 0`,
            maxHeight: `${Math.max(1, (above ? roomAbove : roomBelow) - 2)}px`, overflowY: 'auto'};
    }

    onMounted(() => {
        element.value?.addEventListener('toggle', updatePlacement);
        window.addEventListener('resize', updatePlacement);

        // A card can move relative to the viewport while any ancestor scrolls.
        document.addEventListener('scroll', updatePlacement, true);
    });
    onBeforeUnmount(() => {
        element.value?.removeEventListener('toggle', updatePlacement);
        window.removeEventListener('resize', updatePlacement);
        document.removeEventListener('scroll', updatePlacement, true);
    });
    return {dropdownStyle, updatePlacement};
}
