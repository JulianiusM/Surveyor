/**
 * Exercises the production settings store's operator defaults, CSV round-trip and ordinary/E2E environment precedence.
 * Each file-backed case creates its own tracked temporary CSV, while explicit environment stubs isolate the settings
 * surface and are retired after the case.
 * Independent invalid bounds protect batches, cache/memory capacity, timer ranges, Activity duration, identity
 * pressure and read scheduling before readiness.
 * Cleanup verifies exact temporary-directory ownership before recursive removal; the suite starts no application
 * maintenance job, identity service or database.
 */

import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {SettingsStore} from '../../src/backend/modules/settings';

const directories: string[] = [];
const noticeEnabledKey = 'PERMISSION_ACCESS_CHANGE_NOTICES_ENABLED';
const noticeRetentionKey = 'PERMISSION_ACCESS_CHANGE_NOTICE_RETENTION_MS';
const keys = ['PERMISSION_STORAGE_BATCH_SIZE', 'PERMISSION_SOURCE_BATCH_SIZE',
    'PERMISSION_CLEANUP_BATCH_SIZE', 'PERMISSION_CLEANUP_MAX_BATCH_SIZE', 'PERMISSION_SOURCE_TEMPLATE_CACHE_MAX_ENTRIES',
    'IDENTITY_LOOKUP_BATCH_SIZE',
    'PERMISSION_POLICY_CACHE_TTL_MS', 'PERMISSION_POLICY_CACHE_CLEANUP_INTERVAL_MS',
    'PERMISSION_POLICY_CACHE_MAX_ENTRIES', 'PERMISSION_POLICY_CACHE_MAX_BYTES', 'PERMISSION_POLICY_CACHE_MAX_PENDING_LOADS',
    'PERMISSION_POLICY_CACHE_ENTRY_OVERHEAD_BYTES', 'PERMISSION_POLICY_CACHE_PREPARED_OVERHEAD_BYTES',
    'MAINTENANCE_JOB_INTERVAL_MS', 'PERMISSION_READ_BATCH_SIZE',
    'OIDC_LINK_BY_EMAIL', 'OIDC_ALLOW_EMAIL_REBINDING', 'ACTIVITY_MAX_DURATION_DAYS', 'AUTH_LOGIN_FAILURE_CLIENT_LIMIT'];

/**
 * Create and register one owned temporary directory, write the supplied CSV and load it through a fresh production
 * SettingsStore.
 * forceCsv selects the existing CSV-only behavior; otherwise the real loader applies current ordinary/E2E environment
 * precedence.
 * Return store/file for independent value/write assertions, with the registered directory retained for cleanup even
 * when loading rejects.
 */
async function readSettings(csv: string, forceCsv = false) {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'surveyor-permission-operational-settings-'));
    directories.push(directory);
    const file = path.join(directory, 'settings.csv');
    await writeFile(file, csv);
    const settings = new SettingsStore();
    await settings.read(file, forceCsv);
    return {settings, file};
}

/**
 * Stub test mode and clear only the operational fields exercised by this suite, including their E2E-prefixed variants.
 * This prevents an operator's process environment from changing independently expected CSV/default/override results.
 * The suite restores all environment stubs after each case; the helper neither rewrites dotenv files nor starts
 * services.
 */
function ordinaryEnvironment() {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('SETTINGS_FILE', '');
    for (const key of [...keys, 'PERMISSION_READ_CONCURRENCY', 'PERMISSION_READ_QUEUE_LIMIT', 'PERMISSION_READ_WAIT_MS',
        noticeEnabledKey, noticeRetentionKey]) {
        vi.stubEnv(key, ''); vi.stubEnv('E2E_' + key, '');
    }
}

/**
 * Restore environment stubs, then remove only the registered temporary CSV directories after checking their
 * exact parent and owned prefix.
 */
afterEach(async () => {
    vi.unstubAllEnvs();
    for (const directory of directories.splice(0)) {

        // Recursive removal stays confined to the exact temporary targets created above.
        expect(path.dirname(directory)).toBe(path.resolve(os.tmpdir()));
        expect(path.basename(directory)).toMatch(/^surveyor-permission-operational-settings-/);
        await rm(directory, {recursive: true, force: true});
    }
});

/**
 * Exercise real CSV/default/environment selection and readiness validation without starting any configured
 * service or database.
 */
describe('shared operator settings', () => {

    /**
     * Compare a fresh store with the literal existing operational defaults, without loading environment
     * overlays or a settings file.
     */
    it('preserves the existing storage, source and orphan-page defaults', () => {
        expect(new SettingsStore().value).toMatchObject({permissionStorageBatchSize: 100,
            permissionSourceBatchSize: 100, permissionCleanupBatchSize: 200, permissionCleanupMaxBatchSize: 1000,
            permissionSourceTemplateCacheMaxEntries: 20, identityLookupBatchSize: 100,
            permissionPolicyCacheTtlMs: 1000, permissionPolicyCacheCleanupIntervalMs: 5000,
            permissionPolicyCacheMaxEntries: 4096, permissionPolicyCacheMaxBytes: 16777216,
            permissionPolicyCacheMaxPendingLoads: 4096, permissionReadConcurrency: 8,
            permissionReadQueueLimit: 4096, permissionReadWaitMs: 2000, permissionReadBatchSize: 128, maintenanceJobIntervalMs: 3600000,
            permissionPolicyCacheEntryOverheadBytes: 128, permissionPolicyCachePreparedOverheadBytes: 256,
            permissionAccessChangeNoticesEnabled: false, permissionAccessChangeNoticeRetentionMs: null,
            oidcLinkByEmail: false, oidcAllowEmailRebinding: false, authLoginAccountLimit: 10});
    });

    /** Verify that an explicit notice opt-in and a positive lifetime use the existing settings overlays and CSV writer. */
    it('requires explicit notice opt-in separately from the configured lifetime', async () => {
        ordinaryEnvironment();
        const csv = `${noticeRetentionKey},62\n`;

        // A usable lifetime alone preserves the built-in disabled state.
        expect((await readSettings(csv)).settings.value).toMatchObject({permissionAccessChangeNoticesEnabled: false,
            permissionAccessChangeNoticeRetentionMs: 62});

        // Explicit activation uses the existing Boolean coercion. CSV serialization keeps the selected lifetime.
        vi.stubEnv(noticeEnabledKey, 'yes');
        const {settings, file} = await readSettings(csv);
        expect(settings.value).toMatchObject({permissionAccessChangeNoticesEnabled: true, permissionAccessChangeNoticeRetentionMs: 62});
        await settings.write(file);
        expect(await readFile(file, 'utf8')).toContain(`${noticeEnabledKey},true\n${noticeRetentionKey},62\n`);

        // An operator can suspend notices without resetting the justified lifetime.
        vi.stubEnv(noticeEnabledKey, 'false');
        expect((await readSettings(`${noticeEnabledKey},true\n${csv}`)).settings.value).toMatchObject({
            permissionAccessChangeNoticesEnabled: false, permissionAccessChangeNoticeRetentionMs: 62});
    });

    /** Refuse unusable notice lifetimes without failing the loading of ordinary settings or email options. */
    it('keeps requested notices disabled when the final retention configuration is absent or invalid', async () => {
        ordinaryEnvironment();
        const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const csv = `${noticeEnabledKey},true\nSMTP_POOL,false\n`;
            expect((await readSettings(csv, true)).settings.value).toMatchObject({initialized: true, smtpPool: false,
                permissionAccessChangeNoticesEnabled: false, permissionAccessChangeNoticeRetentionMs: null});

            // Validation happens after the overlay, so an invalid environment value cannot fall back to a valid CSV duration.
            for (const invalid of ['0', '-1', '1.5', 'Infinity', '9007199254740992']) {
                vi.stubEnv(noticeRetentionKey, invalid);
                expect((await readSettings(`${csv}${noticeRetentionKey},62\n`)).settings.value).toMatchObject({
                    initialized: true, permissionAccessChangeNoticesEnabled: false, permissionAccessChangeNoticeRetentionMs: null});
            }
            expect(warning).toHaveBeenCalledWith(expect.stringContaining(noticeRetentionKey));
        } finally {
            warning.mockRestore();
        }
    });

    /**
     * Round-trip the selected CSV keys through real loading/writing, checking literal settings and the
     * normalized serialized boolean.
     */
    it('loads and writes operational bounds through the existing CSV map', async () => {
        ordinaryEnvironment();
        const values = [25, 30, 50, 75, 9, 40, 500, 2000, 100, 1000000, 20, 64, 128, 60000, 7, 'true', 'on', 730, 9];
        const {settings, file} = await readSettings(keys.map((key, index) => key + ',' + values[index]).join('\n'));

        // State loaded values independently of the loader before inspecting its on-disk serialization of every selected key.
        expect(settings.value).toMatchObject({permissionStorageBatchSize: 25, permissionSourceBatchSize: 30,
            permissionCleanupBatchSize: 50, permissionCleanupMaxBatchSize: 75, permissionSourceTemplateCacheMaxEntries: 9,
            identityLookupBatchSize: 40, permissionPolicyCacheTtlMs: 500, permissionPolicyCacheCleanupIntervalMs: 2000,
            permissionPolicyCacheMaxEntries: 100, permissionPolicyCacheMaxBytes: 1000000, permissionPolicyCacheMaxPendingLoads: 20,
            permissionPolicyCacheEntryOverheadBytes: 64, permissionPolicyCachePreparedOverheadBytes: 128, maintenanceJobIntervalMs: 60000,
            permissionReadBatchSize: 7, oidcLinkByEmail: true, oidcAllowEmailRebinding: true,
            activityMaxDurationDays: 730, authLoginFailureClientLimit: 9});
        await settings.write(file);
        const written = await readFile(file, 'utf8');
        for (const [index, key] of keys.entries()) {
            const stored = values[index] === 'on' ? 'true' : values[index];
            expect(written).toContain(key + ',' + stored + '\n');
        }
    });

    /**
     * Overlay ordinary environment values onto conflicting CSV values before validation, retaining the boolean
     * coercions and explicit limits.
     */
    it('applies ordinary environment overrides before cross-validating cleanup bounds', async () => {
        ordinaryEnvironment();
        for (const [index, key] of keys.entries()) vi.stubEnv(key, String(index + 10));
        vi.stubEnv('OIDC_LINK_BY_EMAIL', '0');
        vi.stubEnv('OIDC_ALLOW_EMAIL_REBINDING', 'yes');
        vi.stubEnv('ACTIVITY_MAX_DURATION_DAYS', '120');
        vi.stubEnv('AUTH_LOGIN_FAILURE_CLIENT_LIMIT', '7');
        const {settings} = await readSettings(keys.map(key => key + ',1').join('\n'));
        expect(settings.value).toMatchObject({permissionStorageBatchSize: 10, permissionSourceBatchSize: 11,
            permissionCleanupBatchSize: 12, permissionCleanupMaxBatchSize: 13, permissionSourceTemplateCacheMaxEntries: 14,
            identityLookupBatchSize: 15, oidcLinkByEmail: false, oidcAllowEmailRebinding: true,
            activityMaxDurationDays: 120, authLoginFailureClientLimit: 7});
    });

    /**
     * Prefer supplied E2E values, fall back to ordinary values only when absent, and retain CSV when an E2E
     * override is explicitly empty.
     */
    it('keeps the existing E2E-prefixed precedence for all operational bounds', async () => {
        ordinaryEnvironment();
        vi.stubEnv('NODE_ENV', 'e2e');
        vi.stubEnv('E2E_DB_NAME', 'surveyor_e2e_operational_settings');
        for (const [index, key] of keys.entries()) {
            vi.stubEnv(key, String(index + 10));
            vi.stubEnv('E2E_' + key, String(index + 20));
        }
        vi.stubEnv('OIDC_LINK_BY_EMAIL', 'false');
        vi.stubEnv('OIDC_ALLOW_EMAIL_REBINDING', 'true');
        vi.stubEnv('E2E_OIDC_LINK_BY_EMAIL', '1');
        vi.stubEnv('E2E_OIDC_ALLOW_EMAIL_REBINDING', '0');
        vi.stubEnv('ACTIVITY_MAX_DURATION_DAYS', '120');
        vi.stubEnv('E2E_ACTIVITY_MAX_DURATION_DAYS', '42');
        vi.stubEnv('AUTH_LOGIN_FAILURE_CLIENT_LIMIT', '7');
        vi.stubEnv('E2E_AUTH_LOGIN_FAILURE_CLIENT_LIMIT', undefined);
        const csv = keys.map(key => key + ',1').join('\n');
        const {settings} = await readSettings(csv);

        // Literal expectations distinguish E2E values, the absent-E2E ordinary fallback and the untouched account default.
        expect(settings.value).toMatchObject({permissionStorageBatchSize: 20, permissionSourceBatchSize: 21,
            permissionCleanupBatchSize: 22, permissionCleanupMaxBatchSize: 23, permissionSourceTemplateCacheMaxEntries: 24,
            identityLookupBatchSize: 25, permissionPolicyCacheTtlMs: 26, permissionPolicyCacheCleanupIntervalMs: 27,
            permissionPolicyCacheMaxEntries: 28, permissionPolicyCacheMaxBytes: 29, permissionPolicyCacheMaxPendingLoads: 30,
            permissionPolicyCacheEntryOverheadBytes: 31, permissionPolicyCachePreparedOverheadBytes: 32,
            maintenanceJobIntervalMs: 33, permissionReadBatchSize: 34,
            oidcLinkByEmail: true, oidcAllowEmailRebinding: false, activityMaxDurationDays: 42,
            authLoginFailureClientLimit: 7, authLoginAccountLimit: 10});

        // An explicitly empty E2E value suppresses the ordinary override,
        // retaining CSV; absence above falls back to the ordinary environment.
        vi.stubEnv('E2E_AUTH_LOGIN_FAILURE_CLIENT_LIMIT', '');
        expect((await readSettings(csv)).settings.value.authLoginFailureClientLimit).toBe(1);
        vi.stubEnv('E2E_AUTH_LOGIN_FAILURE_CLIENT_LIMIT', '3');
        expect((await readSettings(csv)).settings.value.authLoginFailureClientLimit).toBe(3);
    });

    /**
     * Load an existing CSV in forceCsv mode despite an invalid ordinary environment override, preserving that
     * mode's existing scope.
     */
    it('retains the explicit CSV-only read behavior', async () => {
        ordinaryEnvironment();
        vi.stubEnv('PERMISSION_STORAGE_BATCH_SIZE', '0');
        const {settings} = await readSettings('PERMISSION_STORAGE_BATCH_SIZE,7\n', true);
        expect(settings.value.permissionStorageBatchSize).toBe(7);
    });

    /**
     * Reject the listed invalid first-six operational bounds through the real loader before readiness; the
     * first key also covers noninteger/unsafe forms.
     */
    it.each(keys.slice(0, 6).flatMap((key, index) => (index === 0 ? ['0', '-1', '1.5', 'NaN', '9007199254740992'] : ['0'])
        .map(value => [key, value])))
    ('rejects unusable %s=%s before initialization', async (key, value) => {
        ordinaryEnvironment();
        vi.stubEnv(key, value);
        await expect(readSettings('APP_NAME,Operational settings fixture\n')).rejects.toThrow(key);
    });

    /**
     * Reject the explicit cache, read-batch and timer matrix under their distinct supported numeric bounds,
     * identifying the failing environment key.
     */
    it.each([
        ['PERMISSION_POLICY_CACHE_TTL_MS', '0'], ['PERMISSION_POLICY_CACHE_TTL_MS', '1.5'],
        ['PERMISSION_POLICY_CACHE_CLEANUP_INTERVAL_MS', '0'], ['PERMISSION_POLICY_CACHE_CLEANUP_INTERVAL_MS', '2147483648'],
        ['PERMISSION_POLICY_CACHE_MAX_ENTRIES', '-1'],
        ['PERMISSION_POLICY_CACHE_MAX_BYTES', '9007199254740992'],
        ['PERMISSION_POLICY_CACHE_MAX_PENDING_LOADS', '0'],
        ['PERMISSION_POLICY_CACHE_ENTRY_OVERHEAD_BYTES', '-1'], ['PERMISSION_POLICY_CACHE_PREPARED_OVERHEAD_BYTES', 'NaN'],
        ['MAINTENANCE_JOB_INTERVAL_MS', '0'], ['MAINTENANCE_JOB_INTERVAL_MS', '2147483648'],
        ['PERMISSION_READ_BATCH_SIZE', '0'], ['PERMISSION_READ_BATCH_SIZE', '1.5'], ['PERMISSION_READ_BATCH_SIZE', '9007199254740992'],
    ])('retains the distinct cache/timer bound %s=%s', async (key, value) => {
        ordinaryEnvironment();
        vi.stubEnv(key, value);
        await expect(readSettings('APP_NAME,Operator settings fixture\n')).rejects.toThrow(key);
    });

    /**
     * Reject a cleanup page exceeding its configured maximum using the exact cross-field diagnostic after both
     * CSV values load.
     */
    it('refuses a default cleanup page larger than the configured maximum', async () => {
        ordinaryEnvironment();
        await expect(readSettings('PERMISSION_CLEANUP_BATCH_SIZE,51\nPERMISSION_CLEANUP_MAX_BATCH_SIZE,50\n'))
            .rejects.toThrow('PERMISSION_CLEANUP_BATCH_SIZE must not exceed PERMISSION_CLEANUP_MAX_BATCH_SIZE');
    });

    /**
     * Admit literal one-unit operational bounds and equal cleanup sizes, distinguishing the valid boundary from
     * the refusal case.
     */
    it('accepts equal cleanup bounds and one-row storage/source pages', async () => {
        ordinaryEnvironment();
        const {settings} = await readSettings(keys.map(key => key + ',1').join('\n'));
        expect(settings.value).toMatchObject({permissionStorageBatchSize: 1, permissionSourceBatchSize: 1,
            permissionCleanupBatchSize: 1, permissionCleanupMaxBatchSize: 1, permissionSourceTemplateCacheMaxEntries: 1,
            identityLookupBatchSize: 1, permissionPolicyCacheTtlMs: 1, permissionPolicyCacheCleanupIntervalMs: 1,
            permissionPolicyCacheMaxEntries: 1, permissionPolicyCacheMaxBytes: 1, permissionPolicyCacheMaxPendingLoads: 1,
            permissionPolicyCacheEntryOverheadBytes: 1, permissionPolicyCachePreparedOverheadBytes: 1,
            maintenanceJobIntervalMs: 1, permissionReadBatchSize: 1});
    });

    /**
     * Override conflicting CSV read limits with ordinary environment values and independently retain zero as a
     * valid queue capacity.
     */
    it('applies read bounds through the shared CSV/environment owner with zero queue allowed', async () => {
        ordinaryEnvironment();
        vi.stubEnv('PERMISSION_READ_CONCURRENCY', '3');
        vi.stubEnv('PERMISSION_READ_QUEUE_LIMIT', '0');
        vi.stubEnv('PERMISSION_READ_WAIT_MS', '500');
        const {settings} = await readSettings('PERMISSION_READ_CONCURRENCY,2\nPERMISSION_READ_QUEUE_LIMIT,10\nPERMISSION_READ_WAIT_MS,100\n');
        expect(settings.value).toMatchObject({permissionReadConcurrency: 3, permissionReadQueueLimit: 0, permissionReadWaitMs: 500});
    });

    /**
     * Reject the listed Activity-duration, identity-pressure and read-scheduler settings before initialization
     * using each actual key's diagnostic.
     */
    it.each([
        ['ACTIVITY_MAX_DURATION_DAYS', '0'], ['ACTIVITY_MAX_DURATION_DAYS', '1.5'],
        ['AUTH_LOGIN_CLIENT_LIMIT', '-1'], ['AUTH_MAIL_RECIPIENT_LIMIT', 'not-a-number'],
        ['AUTH_GUEST_CREATION_CLIENT_LIMIT', '9007199254740992'], ['AUTH_LOGIN_WINDOW_MINUTES', '40000'],
        ['PERMISSION_READ_CONCURRENCY', '0'], ['PERMISSION_READ_QUEUE_LIMIT', '-1'],
        ['PERMISSION_READ_WAIT_MS', '1.5'], ['PERMISSION_READ_WAIT_MS', '2147483648'],
    ])('rejects unusable %s configuration before admission becomes ready', async (key, value) => {
        ordinaryEnvironment();
        vi.stubEnv(key, value);
        await expect(readSettings('APP_NAME,Bounded settings fixture\n')).rejects.toThrow(key);
    });
});
