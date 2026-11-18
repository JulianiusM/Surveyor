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
 * Owns runtime settings defaults, CSV names/coercion and the existing environment precedence.
 * Dotenv selection occurs at import; explicit store.read initializes effective settings before
 * database/application consumers start. Operational budgets are validated after overlays, while
 * the public API shell selects its own small projection rather than exposing this private store.
 */

import type {SettingCoercion, SettingEnvironmentEntry, Settings} from '../../types/server/SettingsTypes';

import * as dotenv from 'dotenv';
import crypto from 'node:crypto';
import fs from 'node:fs';

// Load env before anything else.
// Priority: E2E_DOTENV_FILE > .env.e2e (when NODE_ENV=e2e) > .env
const envPath =
    process.env.E2E_DOTENV_FILE ??
    (process.env.NODE_ENV === "e2e" ? ".env.e2e" : ".env");
dotenv.config({path: envPath});

const defaults: Settings = {
    initialized: false,
    appName: "Surveyor",
    rootUrl: "http://localhost:3000",

    dbType: "mariadb",
    dbHost: "localhost",
    dbPort: 3306,
    dbUser: "user",
    dbPassword: "password",
    dbName: "database",

    maintenanceJobIntervalMs: 3600000,
    identityLookupBatchSize: 100,

    // Bound dormant permission reads independently of the shared pool's other consumers.
    // These limits control admission, never permission semantics or transaction cancellation.
    permissionReadConcurrency: 8,
    permissionReadBatchSize: 128,
    permissionReadQueueLimit: 4096,
    permissionReadWaitMs: 2000,

    // Ordinary complete prepared policies reuse one return-stamped lease, without writer invalidation.
    permissionPolicyCacheTtlMs: 1000,
    permissionPolicyCacheCleanupIntervalMs: 5000,
    permissionPolicyCacheMaxEntries: 4096,
    permissionPolicyCacheMaxBytes: 16777216,
    permissionPolicyCacheMaxPendingLoads: 4096,
    permissionPolicyCacheEntryOverheadBytes: 128,
    permissionPolicyCachePreparedOverheadBytes: 256,

    // Transport and maintenance sizing affect work per statement, never policy meaning.
    permissionStorageBatchSize: 100,
    permissionSourceBatchSize: 100,
    permissionSourceTemplateCacheMaxEntries: 20,
    permissionCleanupBatchSize: 200,
    permissionCleanupMaxBatchSize: 1000,

    // Durable access-change notices require a deployment opt-in and a separately justified lifetime.
    permissionAccessChangeNoticesEnabled: false,
    permissionAccessChangeNoticeRetentionMs: null,

    smtpPool: true,
    smtpHost: "smtp.example.com",
    smtpPort: 465,
    smtpSecure: true,
    smtpEmail: "test@example.com",
    smtpUser: "username",
    smtpPassword: "password",
    emailAccentColor: "#6d5dfc",

    oidcEnabled: false,
    oidcName: "OIDC Provider",
    oidcClientId: "CLIENT_ID",
    oidcClientSecret: "CLIENT_SECRET",
    oidcIssuerBaseUrl: "http://example.com",
    oidcRedirectUrl: "http://localhost:3000/users/oidc/callback",

    // Email claims acquire local identity only when the operator explicitly trusts
    // that provider's policy. Replacing an existing binding requires its own opt-in.
    oidcLinkByEmail: false,
    oidcAllowEmailRebinding: false,

    localLoginEnabled: true,

    sessionSecret:
        "CHANGE__" + crypto.randomBytes(32).toString("base64url").slice(0, 20),
    appPort: 3000,

    file: "./settings.csv",

    invoiceDir: "uploads/invoices/",
    invoiceRetentionMonths: 6,

    // A fresh installation archives expired dated roots after the waiting period.
    // Deployments may disable the job or choose a different delay through the normal
    // settings-file/environment precedence below; feature code uses this store only.
    autoArchiveEnabled: true,
    autoArchiveAfterDays: 30,
    headerImgDir: "uploads/headerImgs/",

    imprintUrl: "http://example.com/imprint",
    privacyPolicyUrl: "http://example.com/privacy",

    activityAvailabilityWeight: 0.30,
    activitySwapOptimizationIterations: 10,
    activityArrivalDeparturePenalty: 0.2,
    activityMaxDurationDays: 366,

    // Every identity entry consumes the same configured admission owners; limits
    // never depend on a browser component or on a submitted password value.
    authLoginClientLimit: 30,
    authLoginFailureClientLimit: 10,
    authLoginAccountLimit: 10,
    authLoginWindowMinutes: 15,
    authSignupClientLimit: 10,
    authSignupWindowMinutes: 60,
    authGuestCreationClientLimit: 20,
    authGuestCreationWindowMinutes: 60,
    authMailClientLimit: 10,
    authMailClientWindowMinutes: 15,
    authMailRecipientLimit: 3,
    authMailRecipientWindowMinutes: 60,
    authGuestLookupClientLimit: 30,
    authGuestLookupWindowMinutes: 15,
};

// CSV_KEY -> settings key
const keyMap: Record<string, keyof Settings> = {
    APP_NAME: "appName",
    ROOT_URL: "rootUrl",
    DB_TYPE: "dbType",
    DB_HOST: "dbHost",
    DB_PORT: "dbPort",
    DB_NAME: "dbName",
    DB_USER: "dbUser",
    DB_PASSWORD: "dbPassword",
    MAINTENANCE_JOB_INTERVAL_MS: 'maintenanceJobIntervalMs',
    IDENTITY_LOOKUP_BATCH_SIZE: 'identityLookupBatchSize',
    PERMISSION_READ_CONCURRENCY: 'permissionReadConcurrency',
    PERMISSION_READ_BATCH_SIZE: 'permissionReadBatchSize',
    PERMISSION_READ_QUEUE_LIMIT: 'permissionReadQueueLimit',
    PERMISSION_READ_WAIT_MS: 'permissionReadWaitMs',
    PERMISSION_POLICY_CACHE_TTL_MS: 'permissionPolicyCacheTtlMs',
    PERMISSION_POLICY_CACHE_CLEANUP_INTERVAL_MS: 'permissionPolicyCacheCleanupIntervalMs',
    PERMISSION_POLICY_CACHE_MAX_ENTRIES: 'permissionPolicyCacheMaxEntries',
    PERMISSION_POLICY_CACHE_MAX_BYTES: 'permissionPolicyCacheMaxBytes',
    PERMISSION_POLICY_CACHE_MAX_PENDING_LOADS: 'permissionPolicyCacheMaxPendingLoads',
    PERMISSION_POLICY_CACHE_ENTRY_OVERHEAD_BYTES: 'permissionPolicyCacheEntryOverheadBytes',
    PERMISSION_POLICY_CACHE_PREPARED_OVERHEAD_BYTES: 'permissionPolicyCachePreparedOverheadBytes',
    PERMISSION_STORAGE_BATCH_SIZE: 'permissionStorageBatchSize',
    PERMISSION_SOURCE_BATCH_SIZE: 'permissionSourceBatchSize',
    PERMISSION_SOURCE_TEMPLATE_CACHE_MAX_ENTRIES: 'permissionSourceTemplateCacheMaxEntries',
    PERMISSION_CLEANUP_BATCH_SIZE: 'permissionCleanupBatchSize',
    PERMISSION_CLEANUP_MAX_BATCH_SIZE: 'permissionCleanupMaxBatchSize',
    PERMISSION_ACCESS_CHANGE_NOTICES_ENABLED: 'permissionAccessChangeNoticesEnabled',
    PERMISSION_ACCESS_CHANGE_NOTICE_RETENTION_MS: 'permissionAccessChangeNoticeRetentionMs',
    SMTP_POOL: "smtpPool",
    SMTP_HOST: "smtpHost",
    SMTP_PORT: "smtpPort",
    SMTP_SECURE: "smtpSecure",
    SMTP_EMAIL: "smtpEmail",
    SMTP_USER: "smtpUser",
    SMTP_PASSWORD: "smtpPassword",
    EMAIL_ACCENT_COLOR: "emailAccentColor",
    OIDC_ENABLED: "oidcEnabled",
    OIDC_NAME: "oidcName",
    OIDC_CLIENT_ID: "oidcClientId",
    OIDC_CLIENT_SECRET: "oidcClientSecret",
    OIDC_ISSUER_BASE_URL: "oidcIssuerBaseUrl",
    OIDC_REDIRECT_URL: "oidcRedirectUrl",
    OIDC_LINK_BY_EMAIL: "oidcLinkByEmail",
    OIDC_ALLOW_EMAIL_REBINDING: "oidcAllowEmailRebinding",
    LOCAL_LOGIN_ENABLED: "localLoginEnabled",
    SESSION_SECRET: "sessionSecret",
    APP_PORT: "appPort",
    INVOICE_DIR: "invoiceDir",
    INVOICE_RETENTION_MONTHS: "invoiceRetentionMonths",

    // Keep archival on the existing settings path instead of reading process.env in the job.
    AUTO_ARCHIVE_ENABLED: "autoArchiveEnabled",
    AUTO_ARCHIVE_AFTER_DAYS: "autoArchiveAfterDays",
    HEADER_IMG_DIR: "headerImgDir",
    IMPRINT_URL: "imprintUrl",
    PRIVACY_POLICY_URL: "privacyPolicyUrl",
    ACTIVITY_AVAILABILITY_WEIGHT: "activityAvailabilityWeight",
    ACTIVITY_SWAP_OPTIMIZATION_ITERATIONS: "activitySwapOptimizationIterations",
    ACTIVITY_ARRIVAL_DEPARTURE_PENALTY: "activityArrivalDeparturePenalty",
    ACTIVITY_MAX_DURATION_DAYS: 'activityMaxDurationDays',
    AUTH_LOGIN_CLIENT_LIMIT: 'authLoginClientLimit',
    AUTH_LOGIN_FAILURE_CLIENT_LIMIT: 'authLoginFailureClientLimit',
    AUTH_LOGIN_ACCOUNT_LIMIT: 'authLoginAccountLimit',
    AUTH_LOGIN_WINDOW_MINUTES: 'authLoginWindowMinutes',
    AUTH_SIGNUP_CLIENT_LIMIT: 'authSignupClientLimit',
    AUTH_SIGNUP_WINDOW_MINUTES: 'authSignupWindowMinutes',
    AUTH_GUEST_CREATION_CLIENT_LIMIT: 'authGuestCreationClientLimit',
    AUTH_GUEST_CREATION_WINDOW_MINUTES: 'authGuestCreationWindowMinutes',
    AUTH_MAIL_CLIENT_LIMIT: 'authMailClientLimit',
    AUTH_MAIL_CLIENT_WINDOW_MINUTES: 'authMailClientWindowMinutes',
    AUTH_MAIL_RECIPIENT_LIMIT: 'authMailRecipientLimit',
    AUTH_MAIL_RECIPIENT_WINDOW_MINUTES: 'authMailRecipientWindowMinutes',
    AUTH_GUEST_LOOKUP_CLIENT_LIMIT: 'authGuestLookupClientLimit',
    AUTH_GUEST_LOOKUP_WINDOW_MINUTES: 'authGuestLookupWindowMinutes',
};

/** Read the existing explicit true spellings. Empty CSV values and other spellings stay off. */
function coerceBooleanSetting(value: string): boolean {
    return /^(1|true|yes|on)$/i.test(value);
}

// per-field coercion
const coerce: Partial<Record<keyof Settings, SettingCoercion>> = {
    dbPort: Number,
    smtpPort: Number,
    appPort: Number,
    maintenanceJobIntervalMs: Number,
    identityLookupBatchSize: Number,
    permissionReadConcurrency: Number,
    permissionReadBatchSize: Number,
    permissionReadQueueLimit: Number,
    permissionReadWaitMs: Number,
    permissionPolicyCacheTtlMs: Number,
    permissionPolicyCacheCleanupIntervalMs: Number,
    permissionPolicyCacheMaxEntries: Number,
    permissionPolicyCacheMaxBytes: Number,
    permissionPolicyCacheMaxPendingLoads: Number,
    permissionPolicyCacheEntryOverheadBytes: Number,
    permissionPolicyCachePreparedOverheadBytes: Number,
    permissionStorageBatchSize: Number,
    permissionSourceBatchSize: Number,
    permissionSourceTemplateCacheMaxEntries: Number,
    permissionCleanupBatchSize: Number,
    permissionCleanupMaxBatchSize: Number,
    permissionAccessChangeNoticesEnabled: coerceBooleanSetting,

    /** Use only a positive whole number of milliseconds as the deployment's notice lifetime. */
    permissionAccessChangeNoticeRetentionMs(value) {
        const milliseconds = Number(value);
        return Number.isSafeInteger(milliseconds) && milliseconds > 0 ? milliseconds : null;
    },

    smtpPool: coerceBooleanSetting,
    smtpSecure: coerceBooleanSetting,
    localLoginEnabled: coerceBooleanSetting,
    oidcEnabled: coerceBooleanSetting,
    oidcLinkByEmail: coerceBooleanSetting,
    oidcAllowEmailRebinding: coerceBooleanSetting,
    activityAvailabilityWeight: Number,
    activitySwapOptimizationIterations: Number,
    activityArrivalDeparturePenalty: Number,
    invoiceRetentionMonths: Number,

    // Match the existing boolean setting convention. Number conversion is followed by
    // stricter integer/range validation in the archival policy before any database write.
    autoArchiveEnabled: coerceBooleanSetting,
    autoArchiveAfterDays: Number,
    activityMaxDurationDays: Number,
    authLoginClientLimit: Number,
    authLoginFailureClientLimit: Number,
    authLoginAccountLimit: Number,
    authLoginWindowMinutes: Number,
    authSignupClientLimit: Number,
    authSignupWindowMinutes: Number,
    authGuestCreationClientLimit: Number,
    authGuestCreationWindowMinutes: Number,
    authMailClientLimit: Number,
    authMailClientWindowMinutes: Number,
    authMailRecipientLimit: Number,
    authMailRecipientWindowMinutes: Number,
    authGuestLookupClientLimit: Number,
    authGuestLookupWindowMinutes: Number,
};

/** Validate only the newly configured bounds after CSV/environment precedence.
 * Invalid budgets must fail before admission starts, rather than expire immediately
 * through a truncated timer or silently stop protecting an identity operation. */
function validateProductionBounds(target: Settings): void {

    // The existing settings map owns names and coercion; select these numeric
    // policies without another loader or a duplicate source of default values.
    for (const [environmentKey, settingsKey] of Object.entries(keyMap)) {

        // Notice enablement is assessed separately so an invalid notice choice stays local to that feature.
        if (settingsKey === 'permissionAccessChangeNoticesEnabled' || settingsKey === 'permissionAccessChangeNoticeRetentionMs') continue;
        if (environmentKey === 'MAINTENANCE_JOB_INTERVAL_MS') {
            const value = target[settingsKey];
            if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 2_147_483_647) {
                throw new Error(`${environmentKey} must be a positive supported timer interval`);
            }
            continue;
        }
        if (environmentKey.startsWith('PERMISSION_POLICY_CACHE_')) {
            const value = target[settingsKey];
            if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1
                || environmentKey === 'PERMISSION_POLICY_CACHE_CLEANUP_INTERVAL_MS' && value > 2_147_483_647) {
                throw new Error(`${environmentKey} must be a positive safe cache bound within its supported range`);
            }
            continue;
        }
        if (environmentKey.startsWith('PERMISSION_READ_')) {
            const value = target[settingsKey];
            const minimum = environmentKey === 'PERMISSION_READ_QUEUE_LIMIT' ? 0 : 1;
            if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum
                || environmentKey === 'PERMISSION_READ_WAIT_MS' && value > 2_147_483_647) {
                throw new Error(`${environmentKey} must be a safe admission bound within its supported range`);
            }
            continue;
        }
        if (environmentKey.startsWith('PERMISSION_') || environmentKey === 'IDENTITY_LOOKUP_BATCH_SIZE') {
            const value = target[settingsKey];
            if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
                throw new Error(`${environmentKey} must be a positive safe operational bound`);
            }
            continue;
        }
        if (!environmentKey.startsWith('AUTH_') && environmentKey !== 'ACTIVITY_MAX_DURATION_DAYS') continue;
        const value = target[settingsKey];
        if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
            throw new Error(`${environmentKey} must be a positive safe integer`);
        }

        // Node's interval implementation cannot represent a longer millisecond
        // window. Reject it rather than let a large operator value wrap to 1ms.
        if (environmentKey.endsWith('_WINDOW_MINUTES') && value * 60_000 > 2_147_483_647) {
            throw new Error(`${environmentKey} exceeds the supported timer window`);
        }
    }
    if (target.permissionCleanupBatchSize > target.permissionCleanupMaxBatchSize) {
        throw new Error('PERMISSION_CLEANUP_BATCH_SIZE must not exceed PERMISSION_CLEANUP_MAX_BATCH_SIZE');
    }

    // Only the notices setting depends on a usable lifetime. Apply the decision after all overlays
    // so a notice configuration error leaves ordinary application startup available.
    if (target.permissionAccessChangeNoticesEnabled && target.permissionAccessChangeNoticeRetentionMs === null) {
        target.permissionAccessChangeNoticesEnabled = false;
        console.warn('[settings] Access-change notices are disabled. PERMISSION_ACCESS_CHANGE_NOTICE_RETENTION_MS must be a positive safe integer.');
    }
}

// Apply environment variable overrides AFTER reading CSV.
// In E2E: E2E_* vars override; otherwise plain vars override.
// Example: E2E_DB_HOST > DB_HOST > CSV value.

/** Overlay nonempty environment values using each setting's declared coercion.
 * E2E values take precedence in that mode; the dedicated-database notice remains
 * advisory and never changes the selected database or supplied credentials. */
function applyEnvOverrides(target: Settings): void {
    const entries = Object.entries(keyMap) as SettingEnvironmentEntry[];

    for (const [csvKey, settingsKey] of entries) {

        // Prefer E2E_ prefixed variables when running in E2E mode
        let raw;
        if (process.env.NODE_ENV === 'e2e') {
            raw = process.env[`E2E_${csvKey}` as keyof NodeJS.ProcessEnv]
        }
        raw = raw ?? process.env[csvKey as keyof NodeJS.ProcessEnv];

        if (raw === undefined || raw === "") continue;

        const conv = coerce[settingsKey];
        (target as any)[settingsKey] = conv ? conv(String(raw)) : String(raw);
    }

    // Allow overriding the settings file location itself.
    if (process.env.SETTINGS_FILE) {
        target.file = process.env.SETTINGS_FILE;
    }

    // Safety: when in E2E, nudge to use a dedicated database.
    if (
        process.env.NODE_ENV === "e2e" &&
        target.dbName &&
        !/e2e/i.test(target.dbName)
    ) {
        console.warn(
            `[settings] E2E mode: database name "${target.dbName}" does not contain "e2e". ` +
            `Consider setting E2E_DB_NAME for safety.`
        );
    }
}

/** Retain one mutable settings object across explicit reads/writes; callers own startup ordering and must observe initialized before dependent work. */
export class SettingsStore {
    private readonly _settings: Settings = {...defaults};

    /** Expose this store's actual current settings reference without reading files, applying overlays or implicitly initializing it. */
    get value(): Settings {
        return this._settings;
    }

    /** Load the selected CSV then environment overrides, or initialize from the
     * existing defaults when absent. E2E skips default-file creation; forceCsv
     * retains its existing file-selection and final-overlay exceptions. */
    async read(file = this._settings.file, forceCsv: boolean = false): Promise<void> {

        // If an env override for the file is present, prefer it.
        if (!forceCsv && process.env.SETTINGS_FILE) {
            file = process.env.SETTINGS_FILE;
            this._settings.file = file;
        }

        const isE2E = process.env.NODE_ENV === "e2e";

        // If the CSV doesn't exist:
        // - in normal modes, create it from defaults (original behavior)
        // - in E2E, SKIP writing (we rely on env-only for secrets)
        if (!fs.existsSync(file)) {
            if (!isE2E) {
                await this.write(file);
            }
            applyEnvOverrides(this._settings);
            validateProductionBounds(this._settings);
            this._settings.initialized = true;
            return;
        }

        // Parse CSV
        const text = fs.readFileSync(file, "utf8");
        for (const line of text.split(/\r?\n/)) {
            if (!line.trim()) continue;
            const [kRaw, ...rest] = line.split(",");
            const k = kRaw.trim();
            const vRaw = rest.join(","); // allow commas in values
            const mapKey = keyMap[k];
            if (!mapKey) {
                console.warn("Unknown setting:", k);
                continue;
            }
            const conv = coerce[mapKey];
            (this._settings as any)[mapKey] = conv ? conv(vRaw) : vRaw;
        }

        // Finally, apply env overrides on top.
        if (!forceCsv) applyEnvOverrides(this._settings);
        validateProductionBounds(this._settings);
        this._settings.initialized = true;
    }

    /** Serialize only mapped settings to the selected CSV in declaration order, including private values; filesystem failures propagate and no initialization/overlay occurs. */
    async write(file = this._settings.file): Promise<void> {
        const reverse = Object.fromEntries(
            Object.entries(keyMap).map(([csv, key]) => [key, csv])
        );
        const lines: string[] = [];
        for (const [key, value] of Object.entries(this._settings)) {
            const csvKey = (reverse as any)[key];
            if (!csvKey) continue; // skip fields not in CSV
            lines.push(`${csvKey},${String(value)}`);
        }
        fs.writeFileSync(file, lines.join("\n") + "\n", "utf8");
        console.log("Settings file written!");
    }
}

const settingsStore = new SettingsStore();
export default settingsStore;
