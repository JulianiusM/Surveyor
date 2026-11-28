/**
 * Selects the Node-only maintained-Help advisory tests at the repository root.
 * Keep explicit imports, serial file execution and disabled coverage; a complete-run parent may supply an isolated
 * writable cache directory.
 * The documentation reporter owns advisory findings and separation from application delivery gates. This configuration
 * opens no server or database.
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

import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vitest/config';

// Run only through the advisory documentation reporter, never application CI.
export default defineConfig({
    root: fileURLToPath(new URL('../../', import.meta.url)),

    // The complete runner assigns this advisory parent its own writable caches.
    cacheDir: process.env.SURVEYOR_VITEST_CACHE_DIR,
    test: {
        include: ['tests/documentation/*.spec.ts'],
        environment: 'node',
        globals: false,
        fileParallelism: false,
        coverage: {enabled: false},
    },
});
