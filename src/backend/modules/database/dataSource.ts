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
 * Owns the application TypeORM datasource used by DBAL services and server startup.
 * Initialization loads effective settings and combines the generated class registry with explicit
 * UTC/date-string, where-value and no-synchronization options. The exported reference is assigned
 * before connection completes; only successful initialization sets the completed guard. This
 * owner opens the configured connection but never implicitly synchronizes or migrates its schema.
 */

import {DataSource} from 'typeorm';
import settings from '../settings';
import {entities, migrations, subscribers} from './__index__';

export let AppDataSource: DataSource;
let initialized: boolean = false;

/**
 * Initialize the settings-backed application datasource, returning after connection succeeds.
 * There are no arguments: effective settings and the generated entity/migration/subscriber registry
 * supply configuration. A completed call makes later calls return immediately; this guard does
 * not coalesce concurrent unfinished calls. Settings/constructor/connection failures propagate,
 * leaving the success guard unset while preserving the existing exported-reference assignment.
 */
export async function initDataSource() {
    if (initialized) {
        return;
    }

    // Resolve database settings before constructing a source. The existing
    // exported reference is assigned before connection, independently of the success guard.
    if (!settings.value.initialized) {
        await settings.read();
    }

    // Construct the runtime mapping explicitly: DATE stays a civil-day string, timestamps use UTC,
    // and startup never infers schema changes from entity metadata.
    AppDataSource = new DataSource({
        type: settings.value.dbType,
        host: settings.value.dbHost,
        port: settings.value.dbPort,
        username: settings.value.dbUser,
        password: settings.value.dbPassword,
        database: settings.value.dbName,
        timezone: 'Z',              // treat TIMESTAMP / DATETIME as UTC
        dateStrings: ['DATE'],       // A & B: return DATE as **string**
        entities: entities,
        migrations: migrations,
        migrationsTransactionMode: 'each',
        subscribers: subscribers,
        synchronize: false,
        invalidWhereValuesBehavior: {
            null: "sql-null",
            undefined: "ignore",
        },
    });

    // Only a successful connection sets the completed flag; constructor/connection
    // failures propagate without making a subsequent call skip initialization.
    await AppDataSource.initialize();
    initialized = true;
}
