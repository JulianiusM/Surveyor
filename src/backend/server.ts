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
 * Bootstraps the HTTP process after settings, persistence, maintenance and frontend owners are ready.
 * Read configuration and initialize the datasource before catch-up retention/archival and independent permission metadata
 * and RAM-cache cleanup jobs. Only then load the Express application, create its HTTP server, prepare development serving
 * and the frontend renderer, and request listening on the configured port. Awaited startup failures log through the existing
 * fatal process-exit path; feature request authority, maintenance schedules, native server events and transaction/file cleanup
 * remain with their actual owners. This entry point neither deploys a release nor activates staged permission routes.
 */

import http from 'node:http';
import {initDataSource} from './modules/database/dataSource';
import {startInvoiceRetentionJob} from './modules/invoice/proofs/retention';
import {startEntityArchivalJob} from './modules/archive/lifecycle';
import {startPermissionCleanupJob} from './modules/permissions/management/cleanup';
import {startPermissionPolicyCacheCleanupJob} from './modules/permissions/evaluation/evaluator';
import settings from './modules/settings';
import {initializeFrontendDevelopment} from './modules/frontend/development';
import {initializeFrontendRenderer} from './modules/frontend/renderer';

/**
 * Initialize application dependencies in their required order before asking the HTTP server to listen.
 * Await settings, datasource and each existing maintenance startup, then require the configured Express app and create
 * its server. Prepare development middleware and renderer definitions before listen so those awaited failures reach the
 * existing fatal log/exit path. The native listen callback only reports its event; listen itself is not awaited and later
 * server errors retain their existing native behavior. This owner adds no retry, shutdown orchestration or policy cutover.
 */
async function bootstrap() {
    try {

        // Configuration precedes datasource construction and the retention owner's own awaited startup work.
        console.log('🔧 Initializing database connection...');
        await settings.read();
        await initDataSource();
        await startInvoiceRetentionJob();

        // Start archival only after settings and the database are ready. Await its
        // catch-up sweep so the first overview reflects periods expired during downtime
        // and configuration/schema errors reach this bootstrap error handler.
        // Its configured schedule changes metadata only and never invokes file retention.
        await startEntityArchivalJob();

        // The permission worker owns a separate full-pass/configured schedule. It removes
        // only metadata whose real resource is permanently gone, including FK cascades.
        await startPermissionCleanupJob();

        // The same job owner reclaims only expired process RAM at the cache's configured cadence.
        await startPermissionPolicyCacheCleanupJob();

        // Load Express only after its settings/database dependencies, then prepare this server's development adapter.
        const {default: app} = await require('./app');
        const server = http.createServer(app);
        await initializeFrontendDevelopment(server);

        // Prepare renderer definitions before the first visitor waits for their
        // import. Each document still owns a fresh request-local application.
        await initializeFrontendRenderer();

        // Request native listening after awaited readiness; the callback reports that event without awaiting server lifetime.
        server.listen(settings.value.appPort,

            /**
             * Report this server's actual listening event using the configured public root URL.
             * All awaited initialization has already completed; this notification supplies no new readiness or cleanup.
             * Later native HTTP server errors retain their existing handling rather than becoming bootstrap Promise failures.
             */
            () => {
                console.log(`🚀 Server listening on ${settings.value.rootUrl}`);
            });
    } catch (err) {

        // Preserve the existing fatal startup diagnostic and exit rather than retrying partially initialized owners.
        console.error('❌ Failed to initialize app:', err);
        process.exit(1);
    }
}

bootstrap();
