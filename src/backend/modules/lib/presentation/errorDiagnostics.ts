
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
 * Owns bounded exception classification for server error diagnostics.
 * API and document delivery adapters use it to correlate failures without logging messages,
 * request values or private payloads. It supplies diagnostic text only and selects no HTTP response.
 */

/**
 * Select a bounded diagnostic category from an unknown caught value.
 * Only an actual Error with a short alphanumeric name contributes its name; every other value
 * becomes UnexpectedError. Messages, stack traces and request payloads never enter this result.
 */
export function errorCategory(error: unknown): string {
    return error instanceof Error && /^[A-Za-z][A-Za-z0-9]{0,63}$/u.test(error.name)
        ? error.name : 'UnexpectedError';
}
