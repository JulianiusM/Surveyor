/**
 * Supplies the scalar result bound and text grammar for Access profile candidate discovery.
 * Creation and existing-resource discovery retain their own admission and call these rules
 * before issuing a bounded query. Neither rule loads account data or confers authority.
 */

/**
 * Convert n through Number and clamp a finite result between one and the supplied max.
 * Nonfinite conversion returns def unchanged. Preserve fractional values and the caller's configured
 * bounds rather than rounding or independently validating def/max. This helper supplies the existing
 * query-input fallback; feature owners still decide acceptable limits and authorized source selection.
 */
export function coerceLimit(n: any, def = 10, max = 25) {
    const v = Number(n);
    if (!Number.isFinite(v)) return def;
    return Math.min(Math.max(v, 1), max);
}

/**
 * Retain the existing ASCII search-pattern filter used before caller-owned queries.
 * The expression requires its declared three-character minimum and keeps ordinary JavaScript anchor
 * behavior. It supplies neither SQL parameter binding, query authorization nor a runtime cost guarantee.
 */
export const SQL_ALLOW_LIST = /^[a-z0-9._+\-@ ]{3,}$/i;
