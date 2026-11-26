/**
 * Configures the TypeORM command-line datasource used by source-checkout schema and migration commands.
 * scripts/runMigration.ts first loads application settings and supplies the DB_* environment values;
 * this module combines those values with the generated entity/migration/subscriber registry.
 * Construction does not synchronize a schema. The command owner must verify its target before running
 * a schema-changing action; ordinary application startup uses its separate settings-backed datasource.
 */

import {entities, migrations, subscribers} from './src/backend/modules/database/__index__';
import {SurveyorMigrationDataSource} from './src/backend/modules/database/utils/migrations/migrationDataSource';
import type {Settings} from './src/types/server/SettingsTypes';

export const AppDataSource = new SurveyorMigrationDataSource({
    type: (process.env.DB_TYPE as Settings['dbType']) || 'mysql',
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306'),
    username: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'test',
    entities: entities,
    migrations: migrations,
    migrationsTransactionMode: 'each',
    subscribers: subscribers,
    synchronize: false,
});
