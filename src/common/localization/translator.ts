/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */
import {createInstance} from 'i18next';
import type {i18n, TFunction} from 'i18next';
import resources from './generated/resources.json';
import manifest from './generated/manifest.json';
import type {
    Locale, LocaleDefinition, LocalizationContext, MessageKey, RichMessageContent, RichMessageKey, RichTranslator,
    Translator,
} from '../../types/LocalizationTypes';

/** Public names and available languages come from discovery, never a second manually maintained registry. */
export const localeManifest: readonly LocaleDefinition[] = Object.freeze(manifest.locales.map(locale => Object.freeze({...locale})) as LocaleDefinition[]);
export const catalogVersion: string = manifest.version;

/** Entry outcomes and one-time notices carry catalog identity rather than translated text.
 * Only known parameter-free messages can be rendered without a separate parameter payload;
 * the generated manifest remains the single owner of those message contracts. */
export function isPlainMessageKey(value: unknown): value is MessageKey {
    if (typeof value !== 'string' || !Object.hasOwn(manifest.messages, value)) return false;
    const contract = manifest.messages[value as MessageKey];
    return contract.required.length === 0 && contract.nodes.length === 0;
}

/** Authored Vue nodes must exactly match the catalog's generated declaration.
 * Missing/extra slots cannot silently leave markers or introduce another node. */
export function assertRichMessageNodes(key: RichMessageKey, supplied: readonly string[]): void {
    if (!Object.hasOwn(manifest.messages, key)) throw new Error(`Unknown translation key: ${key}`);
    const expected = manifest.messages[key].nodes;
    if (!expected.length || expected.length !== supplied.length || new Set(supplied).size !== supplied.length
        || supplied.some(name => !expected.includes(name))) {
        throw new Error(`Authored translation nodes differ: ${key}`);
    }
}

/** The same locale definition names interface messages and its fixed directory under
 * docs/user-guide. Missing localized content is resolved explicitly by the Help controller. */
export function helpSourceDirectory(requestedLocale?: string | null): string {
    return manifest.helpSources[resolveLocale(requestedLocale)];
}

/**
 * Resolve a supported catalog, including its regional hints, without an English
 * default. Strict source callers distinguish unsupported input from actual English;
 * request negotiation adds its existing fallback separately. Script subtags stay intact.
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

export function resolveLocale(value?: string | null): Locale {
    return resolveSupportedLocale(value) ?? 'en';
}

/** Read receipts and server retry deadlines are instants, independent of an entity's civil date or deadline
 * zone. Show its explicit UTC zone with the selected language so SSR and browser
 * output do not depend on the host's local time zone. Read notices share this one
 * format; feature consumers supply their query's confirmed time or transport deadline. */
export function formatReadTime(timestamp: number, locale: Locale): string {
    return new Intl.DateTimeFormat(locale, {year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'UTC', timeZoneName: 'short'}).format(timestamp);
}

/** Negotiate all ordered hints before falling back; an unsupported first hint is not an English preference. */
export function resolvePreferredLocale(values: readonly string[]): Locale {
    for (const value of values) {
        const locale = resolveSupportedLocale(value);
        if (locale) return locale;
    }
    return 'en';
}

/**
 * Bind plain-text translations to one request/recipient. Resources are already bundled, so initialization
 * is synchronous; no asynchronous loader or process-global changeLanguage can mix simultaneous locales.
 * HTML/Pug/Vue/email/PDF owners must escape or create text nodes at their own output boundary.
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

/** The Vue binding supplies its reactive translator; all other owners use a fixed request locale.
 * Both paths keep the same generated key/parameter checks and interpolation boundary. */
export function createTranslator(requestedLocale?: string | null, translation?: TFunction): LocalizationContext {
    const locale = resolveLocale(requestedLocale);
    const fixed = translation ?? createLocalizationInstance(locale).getFixedT(locale);

    /** Both text and node messages retain the same scalar/option-injection guard. */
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

    /** Only count selects grammar; replacement values cannot override library options. */
    function interpolate(key: MessageKey, values: Record<string, string | number | boolean>, count?: number): string {
        return fixed(key, {replace: values, ...(count === undefined ? {} : {count})});
    }

    /** Plain outputs remain text for their existing escaped rendering boundary. */
    function translate(key: MessageKey, parameters: Record<string, unknown> = {}): string {
        const values = checkedParameters(key, parameters);
        return interpolate(key, values, typeof values.count === 'number' ? values.count : undefined);
    }

    /** Keep scalar data outside the binding's node parser, including literal braces.
     * The component renders these values as Vue text; only generated slot names
     * enter i18next-vue, so user text cannot impersonate an authored placeholder. */
    function rich(key: RichMessageKey, parameters: Record<string, unknown>): RichMessageContent {
        const values = checkedParameters(key, parameters);
        if (!manifest.messages[key].nodes.length) throw new Error(`Translation has no authored nodes: ${key}`);
        const replacements: Record<string, string> = {};
        const literalValues: Record<string, string | number | boolean> = {};
        for (const [index, [name, value]] of Object.entries(values).entries()) {
            const slot = `value-${index}`;
            replacements[name] = `{${slot}}`;
            literalValues[slot] = value;
        }
        return Object.freeze({text: interpolate(key, replacements, typeof values.count === 'number' ? values.count : undefined),
            values: Object.freeze(literalValues)});
    }
    return Object.freeze({locale, t: translate as Translator, rich: rich as RichTranslator});
}
