/**
 * Selects maintainer-facing Help content browser checks for the advisory documentation runner.
 * Inherit the application's disposable E2E initializer/server configuration, browser projects and environment, overriding only this
 * corpus's test directory/match and list reporting.
 * The inherited runner owns process/database setup and teardown; this configuration grants no installed-data mutation
 * or application acceptance.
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

import {defineConfig} from '@playwright/test';
import path from 'node:path';
import applicationConfig from '../../playwright.config';

// Maintainer-only content checks. Reuse the normal disposable E2E environment.
export default defineConfig({
    ...applicationConfig,
    testDir: path.join(__dirname, 'browser'),
    testMatch: '**/*.spec.ts',
    reporter: 'list',
});
