/**
 * Owns Finance numeric-control protection and decimal spelling at the browser submit boundary.
 * Pool and invoice forms preserve lexical drafts while preventing wheel gestures from stepping a focused amount
 * and expanding valid exponent input into ordinary decimal text. The helpers retain excess precision for normal
 * validation, perform no currency rounding or persistence, and do not change financial calculation rules.
 */

/**
 * Release focus only when the wheel event targets the currently focused native number input.
 * Forms install this listener in passive capture so page/dialog scrolling cannot accidentally step an amount
 * or factor. Other controls and unfocused number inputs are unchanged; no value is parsed or written here.
 */
export function protectFinanceNumberFromScroll(event: WheelEvent): void {
    const input = event.target;

    // Forms install this shared behavior directly; the event target identifies
    // the owning numeric control without a document-level registry.
    if (input instanceof HTMLInputElement && input.type === 'number' && document.activeElement === input) input.blur();
}

/**
 * Convert a finite numeric draft string into ordinary decimal spelling without rounding its significant digits.
 * Preserve malformed/nonfinite or excessively distant nonzero values so the existing validator can reject them.
 * When fractionDigits is supplied, pad representable precision to that scale but retain excess precision; zero
 * and native numeric underflow keep the existing factor-zero representation. The caller supplies a valid
 * nonnegative integer scale (factor forms use four); native padding/repetition failures propagate.
 * The visible draft is not mutated.
 */
export function financeDecimal(value: string, fractionDigits?: number): string {
    const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/iu.exec(value);
    if (!match || !(match[2] || match[3]) || !Number.isFinite(Number(value))) return value;

    // Remove insignificant mantissa zeroes before bounding expansion. A large
    // exponent can balance an equally long mantissa and still denote ordinary
    // finite input; bounding the exponent alone would reject that value.
    const rawDigits = match[2] + (match[3] ?? '');
    if (!/[1-9]/u.test(rawDigits) || fractionDigits !== undefined && Number(value) === 0) {

        // Zero accepts any exponent. Factors also retain the native number
        // control's zero meaning after numeric underflow, without expanding an
        // arbitrarily distant decimal point into an unbounded temporary string.
        return fractionDigits === undefined ? '0' : `0.${'0'.repeat(fractionDigits)}`;
    }
    const exponent = Number(match[4] ?? 0);
    const leadingZeroes = rawDigits.length - rawDigits.replace(/^0+/u, '').length;
    const digits = withoutTrailingZeroes(rawDigits.slice(leadingZeroes));
    const point = match[2].length + exponent - leadingZeroes;

    // Bound only added zeroes around the retained significant digits. Every
    // nonzero finite native number fits this window; excessive underflow money
    // remains invalid instead of requiring unbounded exponent expansion.
    if (!Number.isSafeInteger(point) || point < -324 || point > 309) return value;
    let expanded: string;
    if (point <= 0) expanded = `0.${'0'.repeat(-point)}${digits}`;
    else if (point >= digits.length) expanded = digits + '0'.repeat(point - digits.length);
    else expanded = `${digits.slice(0, point)}.${digits.slice(point)}`;
    const [whole, fraction = ''] = expanded.split('.');
    const integer = whole.replace(/^0+(?=\d)/u, '');
    let decimal = withoutTrailingZeroes(fraction);

    // Factors have one canonical four-place representation. Excess meaningful
    // precision is deliberately retained so validation rejects rather than rounds.
    if (fractionDigits !== undefined && decimal.length <= fractionDigits) decimal = decimal.padEnd(fractionDigits, '0');
    const negative = match[1] === '-' && /[1-9]/u.test(integer + decimal);
    const decimalSuffix = decimal ? `.${decimal}` : '';
    return `${negative ? '-' : ''}${integer}${decimalSuffix}`;
}

/**
 * Remove only a decimal digit string's insignificant trailing zero suffix.
 * Inspect backward once and return the retained prefix, preserving interior zeros and all significant digits.
 * This linear helper avoids repeated suffix-regex attempts on long input and performs no rounding or sign handling.
 */
function withoutTrailingZeroes(value: string): string {

    // Inspect the suffix once; retain every interior digit so excess precision
    // still reaches ordinary command validation instead of being rounded.
    let end = value.length;
    while (end > 0 && value[end - 1] === '0') end--;
    return value.slice(0, end);
}
