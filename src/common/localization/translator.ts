/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns locale negotiation and checked translation contexts shared by server and browser output.
 * The generated manifest supplies supported locales, message parameters, rich-node declarations
 * and Help source directories. Each fixed context isolates its resources and language from other
 * requests; Vue may supply a reactive translation function with the same contract checks. Plain
 * results remain text for their output boundary, while rich results keep scalar data in text slots.
 */

import {createInstance} from 'i18next';
import type {i18n, TFunction} from 'i18next';
import resources from './generated/resources.json';
import manifest from './generated/manifest.json';
import type {
    Locale, LocaleDefinition, LocalizationContext, MessageKey, RichMessageContent, RichMessageKey, RichTranslator,
    Translator,
} from '../../types/shared/LocalizationTypes';

/** Public names and available languages come from discovery, never a second manually maintained registry. */
export const localeManifest: readonly LocaleDefinition[] = Object.freeze(manifest.locales.map(locale => Object.freeze({...locale})) as LocaleDefinition[]);
export const catalogVersion: string = manifest.version;

/**
 * Narrow an unknown value to a generated message requiring no parameters or authored nodes.
 * Exact own-key lookup prevents arbitrary strings from entering entry notices and simple labels.
 * Messages that need interpolation or rich slots return false even if their catalog identity
 * exists, because those callers cannot supply the additional contract payload.
 */
export function isPlainMessageKey(value: unknown): value is MessageKey {
    if (typeof value !== 'string' || !Object.hasOwn(manifest.messages, value)) return false;
    const contract = manifest.messages[value as MessageKey];
    return contract.required.length === 0 && contract.nodes.length === 0;
}

/**
 * Verify that supplied rich-node names exactly match the generated declaration for key.
 * Unknown keys, nonrich messages, duplicates, missing names and extra names throw Error. Order
 * is irrelevant, but the full set must match so Vue cannot silently leave a marker or admit
 * an unauthored node. Scalar interpolation values are checked separately by the translator.
 */
export function assertRichMessageNodes(key: RichMessageKey, supplied: readonly string[]): void {
    if (!Object.hasOwn(manifest.messages, key)) throw new Error(`Unknown translation key: ${key}`);
    const expected = manifest.messages[key].nodes;
    if (!expected.length || expected.length !== supplied.length || new Set(supplied).size !== supplied.length
        || supplied.some(name => !expected.includes(name))) {
        throw new Error(`Authored translation nodes differ: ${key}`);
    }
}

/**
 * Resolve the fixed Help source directory for an optional requested locale hint.
 * Locale negotiation falls back through resolveLocale, then the generated manifest supplies
 * the directory. This returns a reviewed directory identity, not a user-controlled path;
 * missing localized content is handled by the Help feature that reads the source.
 */
export function helpSourceDirectory(requestedLocale?: string | null): string {
    return manifest.helpSources[resolveLocale(requestedLocale)];
}

/**
 * Resolve an optional language hint against generated supported catalogs without a default.
 * An exact regional base name is tried before the supported script/language fallback. Invalid
 * Intl locale syntax and unsupported values yield undefined, allowing ordered negotiation to
 * continue rather than treating an unsupported first hint as an English preference.
 */
export function resolveSupportedLocale(value?: string | null): Locale | undefined {
    try {
        if (typeof value === 'string' && value) {

            // Match an exact regional catalog first, then its supported script or
            // language. All candidates use the same generated registry.
            const requested = new Intl.Locale(value);
            const candidates = [requested.baseName, requested.script ? `${requested.language}-${requested.script}` : requested.language];
            for (const candidate of candidates) {
                const found = localeManifest.find(locale => locale.locale.toLowerCase() === candidate.toLowerCase());
                if (found) return found.locale;
            }
        }
    } catch {

        // Invalid browser hints are harmless. Preference mutations validate membership separately.
    }
    return undefined;
}

/**
 * Resolve one optional locale hint to a supported catalog with the established English fallback.
 * Regional/script handling is delegated to resolveSupportedLocale. This convenience is for
 * presentation contexts that always need a language; strict preference/source admission uses
 * the nondefaulting helper to distinguish unsupported input from an actual English choice.
 */
export function resolveLocale(value?: string | null): Locale {
    return resolveSupportedLocale(value) ?? 'en';
}

/**
 * Format the supplied epoch-millisecond receipt/deadline instant in the chosen supported locale.
 * The complete date and second-resolution time include an explicit UTC zone, keeping server
 * and browser output independent of host time zones. These are confirmed read/retry instants,
 * not entity civil dates or deadlines interpreted in a feature-specific zone.
 */
export function formatReadTime(timestamp: number, locale: Locale): string {
    return new Intl.DateTimeFormat(locale, {year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'UTC', timeZoneName: 'short'}).format(timestamp);
}

/**
 * Negotiate the supplied ordered language hints before applying the English fallback.
 * Each value uses the same regional/script support lookup; unsupported earlier values do not
 * override a supported later preference. The first supported catalog is returned without
 * mutating process-global language or persisting a user preference.
 */
export function resolvePreferredLocale(values: readonly string[]): Locale {
    for (const value of values) {
        const locale = resolveSupportedLocale(value);
        if (locale) return locale;
    }
    return 'en';
}

/**
 * Create an isolated synchronously initialized i18next instance for one optional locale hint.
 * Bundled resources are cloned so a writable Vue store cannot affect concurrent server contexts.
 * English fallback and plain-text interpolation options are fixed here; failure to initialize
 * synchronously throws Error. Output owners still escape text or create text nodes at their
 * own HTML/Pug/Vue/email/PDF boundary.
 */
export function createLocalizationInstance(requestedLocale?: string | null): i18n {
    const locale = resolveLocale(requestedLocale);
    const instance = createInstance();

    // A Vue binding can update its resources during development. Keep its writable store
    // separate from concurrent server requests and other applications using this module.
    void instance.init({resources: structuredClone(resources), lng: locale, fallbackLng: 'en', defaultNS: 'ui', ns: Object.keys(resources.en),
        initAsync: false, returnNull: false, returnEmptyString: false, saveMissing: false,
        interpolation: {escapeValue: false, skipOnVariables: true}});
    if (!instance.isInitialized) throw new Error('Bundled localization resources did not initialize synchronously');
    return instance;
}

/**
 * Build a frozen checked localization context for a locale hint and optional Vue translation function.
 * Without an injected function, a request-local fixed translator is created. Both paths validate
 * generated key/parameter contracts before interpolation and expose plain and rich presentation
 * through the same locale. Scalar data is kept separate from authored rich nodes; no global
 * language mutation or output-escaping responsibility is introduced.
 */
export function createTranslator(requestedLocale?: string | null, translation?: TFunction): LocalizationContext {
    const locale = resolveLocale(requestedLocale);
    const fixed = translation ?? createLocalizationInstance(locale).getFixedT(locale);

    /**
     * Validate key and the supplied parameter object against the generated message contract.
     * Reject unknown keys/names, missing required values, wrong primitive kinds and nonfinite or
     * fractional integer values before interpolation. Return a fresh record containing admitted
     * scalars only, preventing caller data from becoming i18next options or retaining extra fields.
     */
    function checkedParameters(key: MessageKey, parameters: Record<string, unknown>): Record<string, string | number | boolean> {

        // Reject unknown keys/names and missing required values before looking
        // up individual scalar contracts or passing anything to interpolation.
        if (!Object.hasOwn(manifest.messages, key)) throw new Error(`Unknown translation key: ${key}`);
        const contract = manifest.messages[key];
        const values: Record<string, string | number | boolean> = {};
        for (const name of Object.keys(parameters)) {
            if (!Object.hasOwn(contract.parameters, name)) throw new Error(`Unknown translation parameter: ${name}`);
        }
        for (const name of contract.required) {
            if (!Object.hasOwn(parameters, name)) throw new Error(`Missing translation parameter: ${name}`);
        }

        // Copy only admitted primitive values; numeric parameters must be finite,
        // and integer placeholders do not silently accept fractional numbers.
        for (const [name, type] of Object.entries(contract.parameters)) {
            if (!Object.hasOwn(parameters, name)) continue;
            const value = parameters[name];
            if (typeof value !== (type === 'integer' ? 'number' : type)
                || (typeof value === 'number' && (!Number.isFinite(value) || (type === 'integer' && !Number.isInteger(value))))) {
                throw new Error(`Invalid translation parameter: ${name}`);
            }
            values[name] = value as string | number | boolean;
        }
        return values;
    }

    /**
     * Interpolate a checked key and scalar replacements through this context's bound translation function.
     * An optional count alone selects plural grammar; replacement values remain nested under replace
     * and cannot override library options. The returned string is text for the caller's established
     * rendering boundary, with no HTML escaping or node parsing performed here.
     */
    function interpolate(key: MessageKey, values: Record<string, string | number | boolean>, count?: number): string {
        return fixed(key, {replace: values, ...(count === undefined ? {} : {count})});
    }

    /**
     * Render one plain message from key and an optional parameter object using this bound context.
     * The generated contract is checked first, then a numeric count is passed solely for grammar
     * selection. Missing/unknown/invalid parameters throw rather than leaking an unresolved marker;
     * the returned string still requires the output owner's normal text-rendering treatment.
     */
    function translate(key: MessageKey, parameters: Record<string, unknown> = {}): string {
        const values = checkedParameters(key, parameters);
        return interpolate(key, values, typeof values.count === 'number' ? values.count : undefined);
    }

    /**
     * Prepare a rich message from key and parameters while keeping scalar data outside the node parser.
     * After contract validation, a message without authored nodes throws. Each admitted scalar gets
     * a generated value slot and is returned separately in frozen data; translated text contains
     * only those slots and authored nodes. Vue renders the values as text, so braces in user data
     * cannot impersonate an authored component or placeholder.
     */
    function rich(key: RichMessageKey, parameters: Record<string, unknown>): RichMessageContent {

        // Validate scalar contracts and require authored nodes before constructing parser-facing text.
        const values = checkedParameters(key, parameters);
        if (!manifest.messages[key].nodes.length) throw new Error(`Translation has no authored nodes: ${key}`);

        // Generated slot names enter the message parser; actual scalar values remain a separate text payload.
        const replacements: Record<string, string> = {};
        const literalValues: Record<string, string | number | boolean> = {};
        for (const [index, [name, value]] of Object.entries(values).entries()) {
            const slot = `value-${index}`;
            replacements[name] = `{${slot}}`;
            literalValues[slot] = value;
        }

        // Freeze both levels so a retained render result cannot change interpolation identity later.
        return Object.freeze({text: interpolate(key, replacements, typeof values.count === 'number' ? values.count : undefined),
            values: Object.freeze(literalValues)});
    }
    return Object.freeze({locale, t: translate as Translator, rich: rich as RichTranslator});
}
