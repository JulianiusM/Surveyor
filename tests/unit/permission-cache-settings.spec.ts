import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {SettingsStore} from '../../src/backend/modules/settings';

const directories: string[] = [];
const keys = ['PERMISSION_POLICY_CACHE_TTL_MS', 'PERMISSION_POLICY_CACHE_CLEANUP_INTERVAL_MS',
    'PERMISSION_POLICY_CACHE_MAX_ENTRIES', 'PERMISSION_POLICY_CACHE_MAX_BYTES', 'PERMISSION_POLICY_CACHE_MAX_PENDING_LOADS',
    'PERMISSION_POLICY_CACHE_ENTRY_OVERHEAD_BYTES', 'PERMISSION_POLICY_CACHE_PREPARED_OVERHEAD_BYTES', 'MAINTENANCE_JOB_INTERVAL_MS',
    'PERMISSION_READ_BATCH_SIZE'];

/** Use only a test-owned temporary CSV; normal settings loading owns coercion and precedence. */
async function readSettings(csv: string) {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'surveyor-permission-cache-settings-'));
    directories.push(directory);
    const file = path.join(directory, 'settings.csv');
    await writeFile(file, csv);
    const settings = new SettingsStore();
    await settings.read(file);
    return {settings, file};
}

/** Isolate only this settings surface; other existing configuration keeps its normal owner. */
function ordinaryEnvironment() {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('SETTINGS_FILE', '');
    for (const key of keys) { vi.stubEnv(key, ''); vi.stubEnv('E2E_' + key, ''); }
}

afterEach(async () => {
    vi.unstubAllEnvs();
    for (const directory of directories.splice(0)) {
        // Only delete the exact mkdtemp targets allocated by this fixture.
        expect(path.dirname(directory)).toBe(path.resolve(os.tmpdir()));
        expect(path.basename(directory)).toMatch(/^surveyor-permission-cache-settings-/);
        await rm(directory, {recursive: true, force: true});
    }
});

describe('ordinary permission cache operator settings', () => {
    it('starts with the approved cache and normal read-admission defaults', () => {
        const settings = new SettingsStore().value;
        expect(settings).toMatchObject({permissionPolicyCacheTtlMs: 1000, permissionPolicyCacheCleanupIntervalMs: 5000,
            permissionPolicyCacheMaxEntries: 4096, permissionPolicyCacheMaxBytes: 16777216,
            permissionPolicyCacheMaxPendingLoads: 4096, permissionReadConcurrency: 8,
            permissionReadQueueLimit: 4096, permissionReadWaitMs: 2000, permissionReadBatchSize: 128, maintenanceJobIntervalMs: 3600000,
            permissionPolicyCacheEntryOverheadBytes: 128, permissionPolicyCachePreparedOverheadBytes: 256});
    });

    it('loads cache and shared maintenance CSV settings and writes them through the existing map', async () => {
        ordinaryEnvironment();
        const values = [500, 2000, 100, 1000000, 20, 64, 128, 60000, 7];
        const {settings, file} = await readSettings(keys.map((key, index) => key + ',' + values[index]).join('\n'));
        expect(settings.value).toMatchObject({permissionPolicyCacheTtlMs: 500, permissionPolicyCacheCleanupIntervalMs: 2000,
            permissionPolicyCacheMaxEntries: 100, permissionPolicyCacheMaxBytes: 1000000, permissionPolicyCacheMaxPendingLoads: 20,
            permissionPolicyCacheEntryOverheadBytes: 64, permissionPolicyCachePreparedOverheadBytes: 128, maintenanceJobIntervalMs: 60000,
            permissionReadBatchSize: 7});
        await settings.write(file);
        const written = await readFile(file, 'utf8');
        for (const [index, key] of keys.entries()) expect(written).toContain(key + ',' + values[index] + '\n');
    });

    it('keeps ordinary environment overrides and E2E-prefixed precedence', async () => {
        ordinaryEnvironment();
        vi.stubEnv('NODE_ENV', 'e2e');
        vi.stubEnv('E2E_DB_NAME', 'surveyor_e2e_cache_settings');
        for (const [index, key] of keys.entries()) {
            vi.stubEnv(key, String(index + 100));
            vi.stubEnv('E2E_' + key, String(index + 200));
        }
        const {settings} = await readSettings(keys.map(key => key + ',50').join('\n'));
        expect(settings.value).toMatchObject({permissionPolicyCacheTtlMs: 200, permissionPolicyCacheCleanupIntervalMs: 201,
            permissionPolicyCacheMaxEntries: 202, permissionPolicyCacheMaxBytes: 203, permissionPolicyCacheMaxPendingLoads: 204,
            permissionPolicyCacheEntryOverheadBytes: 205, permissionPolicyCachePreparedOverheadBytes: 206, maintenanceJobIntervalMs: 207,
            permissionReadBatchSize: 208});
    });

    it.each([
        ['PERMISSION_POLICY_CACHE_TTL_MS', '0'], ['PERMISSION_POLICY_CACHE_TTL_MS', '1.5'],
        ['PERMISSION_POLICY_CACHE_CLEANUP_INTERVAL_MS', '0'], ['PERMISSION_POLICY_CACHE_CLEANUP_INTERVAL_MS', '2147483648'],
        ['PERMISSION_POLICY_CACHE_MAX_ENTRIES', '-1'], ['PERMISSION_POLICY_CACHE_MAX_BYTES', 'not-a-number'],
        ['PERMISSION_POLICY_CACHE_MAX_BYTES', '9007199254740992'], ['PERMISSION_POLICY_CACHE_MAX_PENDING_LOADS', '0'],
        ['PERMISSION_POLICY_CACHE_ENTRY_OVERHEAD_BYTES', '-1'], ['PERMISSION_POLICY_CACHE_PREPARED_OVERHEAD_BYTES', 'NaN'],
        ['MAINTENANCE_JOB_INTERVAL_MS', '0'], ['MAINTENANCE_JOB_INTERVAL_MS', '2147483648'],
        ['PERMISSION_READ_BATCH_SIZE', '0'], ['PERMISSION_READ_BATCH_SIZE', '-1'], ['PERMISSION_READ_BATCH_SIZE', '1.5'],
        ['PERMISSION_READ_BATCH_SIZE', 'NaN'], ['PERMISSION_READ_BATCH_SIZE', '9007199254740992'],
    ])('rejects unusable %s=%s before the settings owner is ready', async (key, value) => {
        ordinaryEnvironment();
        vi.stubEnv(key, value);
        await expect(readSettings('APP_NAME,Policy cache configuration fixture\n')).rejects.toThrow(key);
    });
});
