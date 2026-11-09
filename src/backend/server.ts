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

import http from 'node:http';
import {initDataSource} from './modules/database/dataSource';
import {startInvoiceRetentionJob} from './modules/invoice/retention';
import {startEntityArchivalJob} from './modules/entityArchival';
import {startPermissionCleanupJob} from './modules/permissions/cleanup';
import {startPermissionPolicyCacheCleanupJob} from './modules/permissions/evaluator';
import settings from './modules/settings';
import {initializeFrontendDevelopment} from './modules/frontendDevelopment';
import {initializeFrontendRenderer} from './modules/frontendRenderer';

/** Await settings, persistence and maintenance readiness before constructing the
 * HTTP application and renderer. Any startup failure follows the existing fatal
 * exit path rather than accepting requests with partially initialized owners. */
async function bootstrap() {
    try {
        console.log('🔧 Initializing database connection...');
        await settings.read();
        await initDataSource();
        await startInvoiceRetentionJob();

        // Start archival only after settings and the database are ready. Await its
        // catch-up sweep so the first overview reflects periods expired during downtime
        // and configuration/schema errors reach this bootstrap error handler.
        // Its hourly schedule changes metadata only and never invokes file retention.
        await startEntityArchivalJob();

        // The permission worker owns a separate full-pass/hourly schedule. It removes
        // only metadata whose real resource is permanently gone, including FK cascades.
        await startPermissionCleanupJob();

        // The same job owner reclaims only expired process RAM at the cache's configured cadence.
        await startPermissionPolicyCacheCleanupJob();

        const {default: app} = await require('./app');
        const server = http.createServer(app);
        await initializeFrontendDevelopment(server);

        // Prepare renderer definitions before the first visitor waits for their
        // import. Each document still owns a fresh request-local application.
        await initializeFrontendRenderer();
        server.listen(settings.value.appPort, () => {
            console.log(`🚀 Server listening on ${settings.value.rootUrl}`);
        });
    } catch (err) {
        console.error('❌ Failed to initialize app:', err);
        process.exit(1);
    }
}

bootstrap();
