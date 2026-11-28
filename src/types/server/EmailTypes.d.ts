/**
 * Owns the server email renderer's structured message inputs, rendered outputs and prepared-delivery receipt.
 * Identity and finance notifications carry authored display labels, links, details and caller-owned arithmetic;
 * the email module turns those sections into paired text/HTML without taking over their business calculations.
 * Prepared identity messages retain private transport options across a committed workflow. Delivery reports the
 * awaited send-call outcome separately from database success and does not establish recipient inbox receipt.
 * These server contracts are not browser API or SMTP configuration.
 */

/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 */

import type {FinanceCalculationMetric, FinanceCalculationFormula} from '../shared/FinanceTypes';

/**
 * Supply one feature-authored button/link label and its intended absolute HTTP(S) destination.
 * The common HTML renderer escapes the label and parsed URL; the text alternative keeps the supplied spelling
 * after the same protocol check.
 * Malformed or other-scheme destinations omit this action from both outputs. This value carries no admission,
 * token creation or recipient selection.
 */
export interface EmailAction {
    label: string;
    url: string;
}

/**
 * Select the neutral label/value strings consumed by generic email detail rendering from the shared metric contract.
 * The owning feature supplies already formatted values; identity and Finance messages retain their own source/wording decisions.
 * The renderer escapes and displays these fields without performing financial arithmetic or adding metric-specific payload fields.
 */
export type EmailDetail = Pick<FinanceCalculationMetric, 'label' | 'value'>;

/**
 * Select only the shared formatted formula fields consumed by generic email HTML/text rendering.
 * Terms/result keep their required label/value strings and optional authored operators; note remains optional.
 * The feature owns calculation and localization before this boundary, while the renderer only lays out and escapes supplied values.
 */
export type EmailFormula = Pick<FinanceCalculationFormula, 'terms' | 'result' | 'note'>;

/**
 * Group one optional heading and its already prepared prose, details, formula, list items and actions into a
 * message section.
 * Both renderers visit paragraphs, details, formula and its note, list items, then actions in that order after the
 * heading.
 * HTML uses multiline breaks for paragraphs, list items, detail values and formula notes; headings, labels and
 * formula operands/results remain escaped inline.
 * Plain text retains readable strings and includes every section.
 * The feature supplies all saved facts and calculations, while this optional composition creates no new
 * arithmetic, source lookup or delivery operation.
 */
export interface EmailSection {
    title?: string;
    paragraphs?: string[];
    items?: string[];
    details?: EmailDetail[];
    formula?: EmailFormula;
    actions?: EmailAction[];
}

/**
 * Keep related prepared sections under one required group title for the shared email composition.
 * With disclosure:true HTML uses native details/summary; otherwise it emits an ordinary visible heading and the
 * same sections.
 * The text alternative always includes the group title and every nested section, independent of HTML client
 * disclosure support.
 * Grouping changes presentation only and neither removes private data from an inadmissible message nor performs
 * recipient or feature authorization.
 */
export interface EmailSectionGroup {
    title: string;
    sections: EmailSection[];
    disclosure?: boolean;
}

/**
 * Provide the feature-authored message body consumed by the common paired HTML/text renderer.
 * heading is required. Optional eyebrow and preheader supply HTML presentation; absent preheader falls back to the
 * first paragraph or subject.
 * Normalization replaces greeting with the normalized recipient's name. From the first top-level paragraph it
 * strips only an initial Hello/Hi/Dear salutation matching comma/exclamation punctuation and the line/end
 * boundary; other or inline greetings remain.
 * Top-level paragraphs/details come first. The primary action follows these facts and precedes sections/groups
 * only for beforeSections; omission and afterSections place it after both collections.
 * Optional notice follows the complete body, and closing replaces the configured application-team fallback.
 * Sections retain their own ordered content and link checks.
 * Callers supply already permitted facts, display strings, calculations and destinations; this structure does not
 * contain SMTP options or authorize a business change.
 */
export interface StructuredEmailContent {
    heading: string;
    preheader?: string;
    eyebrow?: string;
    greeting?: string;
    paragraphs?: string[];
    details?: EmailDetail[];
    sections?: EmailSection[];
    sectionGroups?: EmailSectionGroup[];
    action?: EmailAction;
    actionPosition?: 'beforeSections' | 'afterSections';
    notice?: string;
    closing?: string;
}

/**
 * Accept either the existing legacy prose string or the explicit structured message at the same email boundary.
 * A legacy string supplies subject as heading and splits nonempty paragraphs at blank lines; structured content
 * retains its optional composition.
 * Both paths then share recipient-derived greeting normalization and paired rendering, rather than introducing a
 * second message implementation or raw HTML input.
 */
export type EmailContent = string | StructuredEmailContent;

/**
 * Identify the one intended destination by its required human display name and address before rendering or
 * sending.
 * The common normalizer collapses name whitespace, trims the address and rejects missing values or CR/LF in the
 * original address.
 * It invents no fallback name, validates no account ownership and supplies no feature/contact permission; actual
 * callers resolve permitted recipient facts first.
 */
export interface EmailRecipient {
    name: string;
    address: string;
}

/**
 * Return the plain-text and HTML representations prepared from one normalized message and named recipient.
 * Both preserve the authored body and section order, while HTML-only metadata/styling and native disclosure retain
 * their own presentation roles.
 * The transport consumes these strings without recalculating feature data. Rendering alone sends no mail and
 * proves no delivery or database outcome.
 */
export interface RenderedEmail {
    text: string;
    html: string;
}

/**
 * Retain the opaque process-local delivery receipt produced after identity message rendering/preparation.
 * Its closure captures private MailOptions and, for the reset path, an already prepared transport; callers invoke
 * deliver only at their existing completion stage after the identity write commits.
 * The frozen receipt exposes no recipient, token, content or transport fields and supplies no durable outbox or
 * automatic workflow retry.
 * Its Boolean records the existing send-call outcome, independently of the committed business result and any
 * recipient inbox receipt.
 */
export interface PreparedIdentityEmail {

    /**
     * Attempt the already prepared identity message using captured options and an optional prepared transport.
     * There are no new content or recipient arguments: preparation owns them before the surrounding identity write commits.
     * The sender may initialize its transport during delivery when preparation supplied none. Resolve true when
     * the awaited sendMail call fulfills, or false when the existing sender reports its failure. This does not
     * inspect transport acceptance details, prove inbox receipt, reopen the workflow or authorize another mutation.
     */
    deliver(): Promise<boolean>;
}
