import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {SettingsStore} from '../../src/backend/modules/settings';

const directories: string[] = [];
const keys = ['PERMISSION_STORAGE_BATCH_SIZE', 'PERMISSION_SOURCE_BATCH_SIZE',
    'PERMISSION_CLEANUP_BATCH_SIZE', 'PERMISSION_CLEANUP_MAX_BATCH_SIZE', 'PERMISSION_SOURCE_TEMPLATE_CACHE_MAX_ENTRIES',
    'IDENTITY_LOOKUP_BATCH_SIZE'];

/** Keep this settings fixture on its own CSV and let the production loader apply precedence. */
async function readSettings(csv: string, forceCsv = false) {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'surveyor-permission-operational-settings-'));
    directories.push(directory);
    const file = path.join(directory, 'settings.csv');
    await writeFile(file, csv);
    const settings = new SettingsStore();
    await settings.read(file, forceCsv);
    return {settings, file};
}

/** Clear only this configuration surface so an operator's environment cannot change the fixture. */
function ordinaryEnvironment() {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('SETTINGS_FILE', '');
    for (const key of keys) { vi.stubEnv(key, ''); vi.stubEnv('E2E_' + key, ''); }
}

afterEach(async () => {
    vi.unstubAllEnvs();
    for (const directory of directories.splice(0)) {
        // Recursive removal stays confined to the exact temporary targets created above.
        expect(path.dirname(directory)).toBe(path.resolve(os.tmpdir()));
        expect(path.basename(directory)).toMatch(/^surveyor-permission-operational-settings-/);
        await rm(directory, {recursive: true, force: true});
    }
});

describe('permission operational settings', () => {
    it('preserves the existing storage, source and orphan-page defaults', () => {
        expect(new SettingsStore().value).toMatchObject({permissionStorageBatchSize: 100,
            permissionSourceBatchSize: 100, permissionCleanupBatchSize: 200, permissionCleanupMaxBatchSize: 1000,
            permissionSourceTemplateCacheMaxEntries: 20, identityLookupBatchSize: 100});
    });

    it('loads and writes operational bounds through the existing CSV map', async () => {
        ordinaryEnvironment();
        const values = [25, 30, 50, 75, 9, 40];
        const {settings, file} = await readSettings(keys.map((key, index) => key + ',' + values[index]).join('\n'));
        expect(settings.value).toMatchObject({permissionStorageBatchSize: 25, permissionSourceBatchSize: 30,
            permissionCleanupBatchSize: 50, permissionCleanupMaxBatchSize: 75, permissionSourceTemplateCacheMaxEntries: 9,
            identityLookupBatchSize: 40});
        await settings.write(file);
        const written = await readFile(file, 'utf8');
        for (const [index, key] of keys.entries()) expect(written).toContain(key + ',' + values[index] + '\n');
    });

    it('applies ordinary environment overrides before cross-validating cleanup bounds', async () => {
        ordinaryEnvironment();
        for (const [index, key] of keys.entries()) vi.stubEnv(key, String(index + 10));
        const {settings} = await readSettings(keys.map(key => key + ',1').join('\n'));
        expect(settings.value).toMatchObject({permissionStorageBatchSize: 10, permissionSourceBatchSize: 11,
            permissionCleanupBatchSize: 12, permissionCleanupMaxBatchSize: 13, permissionSourceTemplateCacheMaxEntries: 14,
            identityLookupBatchSize: 15});
    });

    it('keeps the existing E2E-prefixed precedence for all operational bounds', async () => {
        ordinaryEnvironment();
        vi.stubEnv('NODE_ENV', 'e2e');
        vi.stubEnv('E2E_DB_NAME', 'surveyor_e2e_operational_settings');
        for (const [index, key] of keys.entries()) {
            vi.stubEnv(key, String(index + 10));
            vi.stubEnv('E2E_' + key, String(index + 20));
        }
        const {settings} = await readSettings(keys.map(key => key + ',1').join('\n'));
        expect(settings.value).toMatchObject({permissionStorageBatchSize: 20, permissionSourceBatchSize: 21,
            permissionCleanupBatchSize: 22, permissionCleanupMaxBatchSize: 23, permissionSourceTemplateCacheMaxEntries: 24,
            identityLookupBatchSize: 25});
    });

    it('retains the explicit CSV-only read behavior', async () => {
        ordinaryEnvironment();
        vi.stubEnv('PERMISSION_STORAGE_BATCH_SIZE', '0');
        const {settings} = await readSettings('PERMISSION_STORAGE_BATCH_SIZE,7\n', true);
        expect(settings.value.permissionStorageBatchSize).toBe(7);
    });

    it.each(keys.flatMap(key => ['0', '-1', '1.5', 'NaN', '9007199254740992'].map(value => [key, value])))
    ('rejects unusable %s=%s before initialization', async (key, value) => {
        ordinaryEnvironment();
        vi.stubEnv(key, value);
        await expect(readSettings('APP_NAME,Operational settings fixture\n')).rejects.toThrow(key);
    });

    it('refuses a default cleanup page larger than the configured maximum', async () => {
        ordinaryEnvironment();
        await expect(readSettings('PERMISSION_CLEANUP_BATCH_SIZE,51\nPERMISSION_CLEANUP_MAX_BATCH_SIZE,50\n'))
            .rejects.toThrow('PERMISSION_CLEANUP_BATCH_SIZE must not exceed PERMISSION_CLEANUP_MAX_BATCH_SIZE');
    });

    it('accepts equal cleanup bounds and one-row storage/source pages', async () => {
        ordinaryEnvironment();
        const {settings} = await readSettings(keys.map(key => key + ',1').join('\n'));
        expect(settings.value).toMatchObject({permissionStorageBatchSize: 1, permissionSourceBatchSize: 1,
            permissionCleanupBatchSize: 1, permissionCleanupMaxBatchSize: 1, permissionSourceTemplateCacheMaxEntries: 1,
            identityLookupBatchSize: 1});
    });
});
