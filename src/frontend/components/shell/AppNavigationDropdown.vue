<script setup lang="ts">

/**
 * Owns native-details disclosure, dismissal, placement and keyboard focus for mixed navigation/action dropdowns.
 * Props choose navigation/card wrappers, labels and menu geometry; slots retain links, forms and controls in
 * normal DOM/Tab order instead of introducing menu/dialog semantics that would reinterpret them. One local open
 * projection follows the actual details node, the placement helper constrains it, and initialized pointer/focus
 * listeners close outside interaction while Escape returns to the trigger. Listeners retire on unmount and
 * contained form drafts stay mounted rather than being submitted or discarded by disclosure changes.
 */


import type {AppNavigationDropdownProps} from '../../../types/browser/FrontendComponentTypes';
import {nextTick, onBeforeUnmount, onMounted, ref} from 'vue';
import {useDropdownPlacement} from '../../composables/presentation/dropdownPlacement';
import {useClientInitialization} from '../../app/context';

withDefaults(defineProps<AppNavigationDropdownProps>(), {navigation: true});
const element = ref<HTMLDetailsElement | null>(null);
const open = ref(false);
const initialized = useClientInitialization();
const {dropdownStyle, updatePlacement} = useDropdownPlacement(element);

// Header links/form controls and card actions share disclosure behavior. Reka's
// public menu adds registered/roving/hover-focused items; its Popover adds dialog semantics.
// Neither replaces this mixed content unchanged, and DismissableLayer is internal-only.
// Keep native DOM/Tab semantics here, without competing Bootstrap plugin ownership.

/**
 * Close the mounted native details and its local open projection, optionally restoring focus to its summary.
 * A missing element is a no-op; restoreFocus defaults false so outside destinations retain their own focus.
 * Only the disclosure changes: contained forms remain mounted and no selected navigation or feature command
 * is replayed. Escape supplies true through navigate when explicit trigger restoration is appropriate.
 */
function close(restoreFocus = false): void {
    if (!element.value) return;
    element.value.open = false;
    open.value = false;
    if (restoreFocus) element.value.querySelector('summary')?.focus();
}

/**
 * Close an initialized open disclosure when the supplied pointer/focus event targets a node outside it.
 * Document listeners share this predicate and retire on unmount; internal inputs and another focus within
 * the same details do not close it. Use ordinary close without trigger focus restoration so the user's
 * outside destination remains focused and any contained draft stays intact.
 */
function outside(event: Event): void {
    if (initialized.value && element.value?.open && !element.value.contains(event.target as Node)) close();
}

/**
 * Dismiss an initialized dropdown when the supplied click originates in a link or dropdown-item button.
 * Other contained field clicks/submissions keep the disclosure open, retaining native mixed-content form
 * behavior. This method only closes presentation and leaves navigation/command handling to the actual
 * clicked control; it does not prevent default, move focus or submit another action.
 */
function follow(event: MouseEvent): void {
    if (initialized.value && (event.target as Element).closest('a, button.dropdown-item')) close();
}

/**
 * Copy the actual native details open flag into this component's one reactive presentation boolean.
 * Run for native toggle events and once after mount, including a disclosure opened before hydration.
 * A missing element yields false; no open/close command, focus movement or feature edit is emitted, so
 * ARIA/style state follows the browser-owned node rather than a second disclosure controller.
 */
function synchronizeOpen(): void {
    open.value = !!element.value?.open;
}

/**
 * Handle initialized Escape and ArrowUp/ArrowDown interactions without taking over embedded text/select keys.
 * Escape closes an open disclosure and restores its summary; arrows open it, update placement and focus
 * the nearest enabled dropdown item with clamped boundaries. Native default-prevented or input/select/
 * textarea events retain their owner; nextTick only reveals the focused item within the constrained menu.
 */
function navigate(event: KeyboardEvent): void {
    if (!initialized.value || !element.value || event.defaultPrevented) return;
    if (event.key === 'Escape') {
        if (!element.value.open) return;
        event.preventDefault();
        close(true);
        return;
    }
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;

    // An embedded profile selector retains its own browser keyboard behavior.
    if ((event.target as Element).closest('input, select, textarea')) return;
    event.preventDefault();
    element.value.open = true;
    open.value = true;
    updatePlacement();
    const links = [...element.value.querySelectorAll<HTMLElement>('.dropdown-item:not(:disabled):not(.disabled)')]
        .filter(link => link.getAttribute('aria-disabled') !== 'true');
    const current = links.indexOf(document.activeElement as HTMLElement);
    const index = current < 0 ? (event.key === 'ArrowDown' ? 0 : links.length - 1)
        : Math.max(0, Math.min(links.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1)));
    const item = links[index];
    item?.focus({preventScroll: true});
    void nextTick(revealFocusedItem);
}

/**
 * Scroll the constrained dropdown itself just enough to reveal its currently focused descendant item.
 * After Vue installs measured bounds, compare item/menu rectangles only when the menu actually overflows;
 * missing elements, unrelated focus and fully visible items require no movement. The surrounding document/
 * dialog remains at its reading position, and this helper changes neither selection nor command state.
 */
function revealFocusedItem(): void {

    // A viewport-constrained menu scrolls its own focused item into view. Keep
    // that recovery local rather than moving the surrounding document/dialog.
    const menu = element.value?.querySelector<HTMLElement>(':scope > .dropdown-menu');
    const item = document.activeElement;
    if (item instanceof HTMLElement && menu?.contains(item) && menu.scrollHeight > menu.clientHeight) {
        const itemBounds = item.getBoundingClientRect();
        const menuBounds = menu.getBoundingClientRect();
        if (itemBounds.top < menuBounds.top) menu.scrollTop -= menuBounds.top - itemBounds.top;
        else if (itemBounds.bottom > menuBounds.bottom) menu.scrollTop += itemBounds.bottom - menuBounds.bottom;
    }
}

onMounted(() => {

    // A native disclosure may already be open before hydration attaches its
    // toggle listener. Read that same node before enabling enhanced ARIA/keys.
    synchronizeOpen();
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
});
onBeforeUnmount(() => {
    document.removeEventListener('pointerdown', outside);
    document.removeEventListener('focusin', outside);
});
</script>

<template>
    <component :is="navigation ? 'li' : 'div'" :class="navigation ? 'nav-item dropdown' : 'd-inline-block'">
        <details ref="element" class="frontend-dropdown" :class="navigation ? 'frontend-nav-dropdown' : 'position-relative'"
                 @toggle="synchronizeOpen" @keydown="navigate">

            <!-- Header links and card/filter buttons expose the button role.
                 Preserve that role while details retains disclosure keyboard/open-state ownership. -->
            <summary role="button" :class="[navigation ? 'nav-link dropdown-toggle' : triggerClass, {show: navigation && open}]"
                     :aria-expanded="initialized ? open : undefined" :aria-label="triggerLabel">
                <slot name="trigger"><i v-if="icon" class="bi me-1" :class="icon" aria-hidden="true"></i>{{ label }}</slot>
            </summary>

            <!-- The ul/li navigation and card div/button structures remain separate
                 presentation choices; dismissal and keyboard policy have one owner. -->
            <component :is="menuTag ?? (navigation ? 'ul' : 'div')" class="dropdown-menu"
                       :class="{'dropdown-menu-end': alignEnd, show: !navigation}" :style="dropdownStyle" @click="follow"><slot /></component>
        </details>
    </component>
</template>
