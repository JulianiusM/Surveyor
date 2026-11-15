/**
 * Owns private server error metadata used by the shared request-error family and response adapters.
 * Retry hints, the error/info/warning presentation vocabulary and optional catalog identity describe an already
 * selected failure; they do not select HTTP delivery, trigger a retry or expose arbitrary causes to the browser.
 * Executable error constructors remain in their dedicated family owner, and localization keys use the generated catalog.
 */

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

import type {MessageKey} from '../shared/LocalizationTypes';

export type RetryAfterError = {
    retryAfter: number;
};

export type Severity = 'error' | 'info' | 'warning';

/** Optional catalog identity belongs to the error's actual business/presentation owner. */
export interface ExpectedErrorOptions extends ErrorOptions {
    messageKey?: MessageKey;
}
