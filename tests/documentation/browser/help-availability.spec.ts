/**
 * Checks the maintained Help index's actual HTTP availability and expected heading under the advisory browser
 * configuration.
 * Finite public-page fixtures declare status/text expectations, and each case reads the real response using exact or
 * contains matching as declared.
 * These corpus-content observations are documentation advice; they start no independent server and do not replace
 * application behavior tests.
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

import {test, expect} from '@playwright/test';
import {createPublicPageCase} from '../../factories/publicPageFactory';

const helpAvailabilityCases = [
    createPublicPageCase({description: 'renders the help index page', path: '/help', expectedStatus: 200,
        expectedText: '<h1 id="surveyor-user-guide">Surveyor User Guide</h1>'}),
];

// Keep the actual index response and its maintained heading in one advisory group.
test.describe('maintained help availability (advisory)', () => {
    for (const pageCase of helpAvailabilityCases) {

        // Compare the declared status and visible response text without rendering a replacement page.
        test(pageCase.description, async ({request}) => {
            const response = await request.get(pageCase.path);
            const body = await response.text();

            expect(response.status()).toBe(pageCase.expectedStatus);
            if (pageCase.textMatch === 'exact') {
                expect(body).toBe(pageCase.expectedText);
            } else {
                expect(body).toContain(pageCase.expectedText);
            }
        });
    }
});
