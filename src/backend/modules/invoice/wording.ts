/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 */

/**
 * Owns catalog selection, named interpolation, labels and stable rejection identifiers for server Finance wording.
 * One supported catalog supplies complete messages and plural rules, with regional/base language lookup
 * and English fallback. Finance operations, explanations, email and Joi reuse these owners rather than
 * construct English fragments locally. Returned text remains plain for escaped rendering; this module
 * neither localizes user-authored history nor grants transport permission to expose a rejection cause.
 */

import type {InvoiceRejectionStatus, InvoiceCatalog, InvoiceTextKey, InvoiceTextParameters, InvoiceTextFormatter, InvoiceRejectionKey} from '../../../types/server/InvoicePoolTypes';
import {englishInvoiceCatalog} from './locales/en';

const invoiceCatalogs: Readonly<Record<string, InvoiceCatalog>> = {en: englishInvoiceCatalog};

/**
 * Build the stable Finance rejection identifier for an authored reason and selected HTTP status.
 * Convert camel-case key boundaries to uppercase underscore form and append the supplied status suffix,
 * retaining existing reasons that serve different statuses. Return a string only; the versioned Problem
 * adapter separately validates which identifiers are safe to expose, without changing saved evidence or prose.
 */
export function invoiceRejectionCause(key: InvoiceRejectionKey, status: InvoiceRejectionStatus = 400): string {

    // Stable identifiers follow the authored contract's camel-case conversion;
    // the status suffix retains reasons shared by distinct operations.
    return `FINANCE_${key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()}_${status}`;
}

/**
 * Choose the supported catalog language for a supplied locale string.
 * Lowercase it, prefer an exact catalog key, then its hyphen-separated base language, otherwise English.
 * Return that same language for message selection and plural grammar; this does not change global
 * request locale or add a catalog for an unsupported language.
 */
function invoiceLocale(locale: string): string {

    // Catalog and plural grammar share this one supported exact/base-language selection.
    const normalized = locale.toLowerCase();
    if (normalized in invoiceCatalogs) return normalized;
    const language = normalized.split('-')[0];
    return language in invoiceCatalogs ? language : 'en';
}

/**
 * Return the existing supported Finance message catalog for locale, defaulting to English.
 * Reuse invoiceLocale so region/base fallback and plural-language selection stay coherent. This returns
 * the catalog object rather than a clone; callers use it as wording data and must not mutate it or
 * treat its availability as evidence of a translated user-authored invoice description.
 */
export function getInvoiceCatalog(locale = 'en'): InvoiceCatalog {

    // Regional language variants may share the base-language catalog; unsupported languages use English.
    return invoiceCatalogs[invoiceLocale(locale)];
}

/**
 * Format one complete Finance catalog message using named parameters and the selected locale.
 * Resolve catalog and plural category from parameters.count, falling back to the authored other form.
 * Replace named brace placeholders with plain String values; a missing parameter throws the localized
 * missing-parameter error. Return unescaped text for the established escaping renderer, preserving
 * catalog sentence order rather than concatenating translated fragments.
 */
export function invoiceText(key: InvoiceTextKey, parameters: InvoiceTextParameters = {}, locale = 'en'): string {

    // Catalog lookup precedes interpolation so translations control grammar and placeholder order.
    const selectedLocale = invoiceLocale(locale);
    const entry = invoiceCatalogs[selectedLocale][key];

    // Plural messages keep complete sentences in the catalog, including languages with more than
    // two plural forms. They never append an English suffix to a translated participant or payer.
    const count = Number(parameters.count ?? 0);
    const message = typeof entry === 'string' ? entry
        : entry[new Intl.PluralRules(selectedLocale).select(count)] ?? entry.other;

    // Replace only our named placeholders. Values remain plain text for escaped Pug and DOM rendering.

    /**
     * Replace one matched named message placeholder with its supplied plain-text parameter value.
     * The first replacement argument is the full matched token; name selects the required parameter.
     * Throw the existing localized missing-parameter error when absent, otherwise String-coerce the value.
     * Escaping belongs to the consuming renderer; this callback neither evaluates template expressions nor changes inputs.
     */
    function substitute(_placeholder: string, name: string): string {
        if (!(name in parameters)) throw new Error(invoiceText('missingTranslationParameter', {name}, locale));
        return String(parameters[name]);
    }
    return message.replace(/\{([A-Za-z]\w*)\}/g, substitute);
}

/**
 * Build the established Finance label object from one locale and optional explicit interface translator.
 * Use invoiceText by default, then select each stable label's authored key once. Return plain label
 * values without mutating the catalog, resolving user-entered history or introducing local fallback
 * wording. A supplied translator owns its message resolution while retaining this fixed presentation shape.
 */
export function getInvoiceLabels(locale = 'en', text?: InvoiceTextFormatter) {

    /**
     * Resolve one Finance label key using the enclosing getInvoiceLabels locale and default catalog path.
     * Pass no interpolation values because these selected label keys are complete standalone labels.
     * Return plain text through invoiceText; an explicitly supplied interface translator bypasses this
     * default callback without changing the label object's keys.
     */
    function localizedText(key: InvoiceTextKey): string { return invoiceText(key, {}, locale); }
    text ??= localizedText;

    // This stable presentation contract selects catalog keys once; views and clients do not supply fallback labels.
    return {
        payer: text('payer'),
        base: text('base'),
        adjustments: text('adjustments'),
        invoiceCredit: text('invoiceCredit'),
        calculated: text('calculated'),
        previous: text('previous'),
        original: text('original'),
        settled: text('settled'),
        remaining: text('remaining'),
        due: text('due'),
        refund: text('refund'),
        settledStatus: text('settledStatus'),
        paymentCompleted: text('paymentCompleted'),
        refundCompleted: text('refundCompleted'),
        settledFilter: text('settledFilter'),
        recordPayment: text('recordPayment'),
        recordRefund: text('recordRefund'),
        reversePayment: text('reversePayment'),
        reverseRefund: text('reverseRefund'),
        paymentsDue: text('paymentsDue'),
        refundsDue: text('refundsDue'),
        netRemaining: text('netRemaining'),
        invoiceCosts: text('invoiceCosts'),
        redistributedAdjustments: text('redistributedAdjustments'),
        additionalAdjustments: text('additionalAdjustments'),
        distributable: text('distributable'),
        baseCalculation: text('baseCalculation'),
        calculationNotes: text('calculationNotes'),
        recordSettlement: text('recordSettlement'),
        reverseSettlement: text('reverseSettlement'),
        awaitingReview: text('awaitingReview'),
        accepted: text('accepted'),
        rejected: text('rejected'),
        retracted: text('retracted'),
        closed: text('closed'),
    };
}

// English is the initial application language; callers can select another complete catalog later.
export const invoiceLabels = getInvoiceLabels();

/**
 * Return the selected Finance catalog's complete Joi message map for existing invoice workflows.
 * Supply wildcard, required, positive and precision messages through invoiceText using one locale.
 * Joi later substitutes its own double-brace field values; this mapper does not validate data, change
 * schema limits or expose a second set of distributed English validation defaults.
 */
export function getInvoiceValidationMessages(locale = 'en'): Record<string, string> {

    // Joi substitutes its own double-braced field placeholders after selecting our full message.
    // The wildcard also covers new validation rules without exposing distributed default English.
    return {
        '*': invoiceText('validationInvalid', {}, locale),
        'any.required': invoiceText('validationRequired', {}, locale),
        'number.positive': invoiceText('validationPositive', {}, locale),
        'number.precision': invoiceText('validationPrecision', {}, locale),
    };
}
