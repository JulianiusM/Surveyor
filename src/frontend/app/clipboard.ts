/**
 * Deliver text through the browser's clipboard without keeping it in application state.
 * Existing Event and permission-link controls keep their own current-actor and error boundaries.
 */

/**
 * Attempt one browser copy. When the modern API is absent, select a transient field
 * and restore a still-connected invoker even if the legacy browser command fails.
 */
export async function copyClipboardText(value: string): Promise<void> {
    if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        return;
    }

    // The fallback element exists only for this synchronous browser command.
    const previous = document.activeElement;
    const input = document.createElement('textarea');
    input.value = value;
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.append(input);
    try {
        input.select();
        if (!document.execCommand('copy')) throw new Error('Clipboard unavailable');
    } finally {
        input.remove();
        if (previous instanceof HTMLElement && previous.isConnected) previous.focus({preventScroll: true});
    }
}
