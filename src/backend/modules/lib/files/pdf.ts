/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Supplies the shared PDF export font registration, sizing and small presentation primitives.
 * Import registers the packaged Roboto faces with pdfmake; Event and finance exports reuse margins and
 * font sizes rather than copying presentation defaults. Date formatting preserves absent/invalid values
 * and falls back when a requested zone is unsupported, while key/value layout builds one pdfmake row.
 * Callers own admitted export data, localized labels, document composition, file delivery and any side effects.
 */

import type {PdfPageMargins} from '../../../../types/server/UtilTypes';
import pdfmake from 'pdfmake';
import type {Content, TFontDictionary} from 'pdfmake/interfaces';

export const PAGE_MARGINS: PdfPageMargins = [28, 28, 28, 36];
export const FONT_SIZE_BASE = 8;
export const FONT_SIZE_SMALL = 7;
export const FONT_SIZE_TITLE = 16;
export const FONT_SIZE_SECTION = 11;

const fonts: TFontDictionary = {
    Roboto: {
        normal: 'fonts/Roboto/Roboto-Regular.ttf',
        bold: 'fonts/Roboto/Roboto-Medium.ttf',
        italics: 'fonts/Roboto/Roboto-Italic.ttf',
        bolditalics: 'fonts/Roboto/Roboto-MediumItalic.ttf',
    }
}
pdfmake.addFonts(fonts);

/**
 * Format a supplied export instant in timezone, defaulting to UTC, without changing its stored value.
 * Absent/empty input yields an em dash; an invalid supplied string is returned verbatim, while invalid
 * Date objects yield the dash. Valid instants use the environment's medium-date/short-time presentation;
 * unsupported Intl configuration falls back to ISO text. This is presentation, not date/window admission.
 */
export function formatDateTime(value: string | Date | null | undefined, timezone?: string | null): string {

    // Distinguish an absent instant from an invalid supplied string before Intl.
    if (!value) return '—';
    const date = typeof value === 'string' ? new Date(value) : value;
    if (Number.isNaN(date.getTime())) {
        if (typeof value === 'string') {
            return value;
        }
        return '—';
    }

    // Export formatting is best effort; an unsupported zone keeps a valid instant.
    try {
        return new Intl.DateTimeFormat(undefined, {
            timeZone: timezone || 'UTC',
            dateStyle: 'medium',
            timeStyle: 'short',
        }).format(date);
    } catch {
        return date.toISOString();
    }
}

/**
 * Construct one pdfmake key/value row from caller-provided label and value text.
 * Place a bold auto-width colon-suffixed label beside a flexible value column, using shared base font
 * size and spacing. Return content metadata only: the caller owns localization, sensitive-data admission,
 * surrounding document generation and binary response delivery.
 */
export function keyValueLine(label: string, value: string): Content {
    return {
        columns: [
            {text: `${label}:`, width: "auto", bold: true, marginRight: 4},
            {text: value, width: "*"},
        ],
        margin: [0, 0, 0, 4],
        fontSize: FONT_SIZE_BASE,
    };
}
