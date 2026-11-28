/**
 * Supplies the shared text and quoted-attribute escaping used by HTML documents and email.
 * The five substitutions are pure and context-specific. Document and mail renderers select
 * what to disclose and handle URL, script and other encodings at their own boundaries.
 */

const HTML_ENTITIES: Record<string, string> = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};

/**
 * Encode the supplied plain string's five HTML-sensitive characters for text and quoted attributes.
 * Use the fixed shared entity map and return a new string without touching other characters. This
 * is context-specific HTML escaping, not script-element JSON serialization, URL admission or a decision
 * that the caller may disclose the original text.
 */
export function escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g,

        /**
         * Return the fixed HTML entity for one character selected by escapeHtml's exact match expression.
         * The caller's regex restricts character to the shared five-key map, so no arbitrary markup rule or
         * fallback is inferred. This callback performs only character substitution and does not parse HTML,
         * encode a URL or choose which input may enter a document.
         */
        function replaceCharacter(character) {return HTML_ENTITIES[character]!;});
}
