/**
 * Owns the private, fully populated configuration shape read by the server's single SettingsStore.
 * Defaults, selected CSV values and environment overrides are assembled and coerced by the settings module;
 * feature owners consume that store rather than interpreting configuration themselves. Database/SMTP/provider
 * credentials and the loader's initialized marker stay server-private. Numeric bounds are validated by the
 * runtime owner, so these annotations alone neither validate configuration nor prove a disposable database target.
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

/**
 * Complete process configuration, including transport/authentication, storage, maintenance and operational bounds.
 * Required fields come from the loader's defaults/overlays; initialized records successful loading rather than a
 * configurable feature flag. Individual optional behaviors retain their existing owner-specific validation.
 */
export type Settings = {
    appName: string;
    appPort: number;
    file: string;
    dbType: "mariadb" | "mysql";
    dbName: string;
    dbHost: string;
    dbPassword: string;
    dbPort: number;
    dbUser: string;

    /** Cadence of the existing invoice, archival and permission-orphan maintenance jobs. */
    maintenanceJobIntervalMs: number;

    /** Maximum Root or Profile identities per shared DBAL lookup statement. */
    identityLookupBatchSize: number;

    /** Maximum concurrent permission read snapshots; this does not resize the shared database pool. */
    permissionReadConcurrency: number;

    /** Maximum ordinary misses for one captured recipient/context in a closed read batch. */
    permissionReadBatchSize: number;

    /** Logical waiting ordinary misses, including formation/acquisition; zero keeps immediate point reads. */
    permissionReadQueueLimit: number;

    /** Maximum queue and connection-acquisition wait in milliseconds, before the snapshot begins. */
    permissionReadWaitMs: number;

    /** Fixed ordinary prepared-policy residence from successful getter return, in milliseconds. */
    permissionPolicyCacheTtlMs: number;

    /** Shared-job cadence for idle expired entries; hits enforce expiry independently. */
    permissionPolicyCacheCleanupIntervalMs: number;
    permissionPolicyCacheMaxEntries: number;

    /** Estimated retention includes hidden vectors/keys, rather than an exact JavaScript heap claim. */
    permissionPolicyCacheMaxBytes: number;

    /** Tracked pending cache keys; new distinct overflow is unavailable while existing keys coalesce. */
    permissionPolicyCacheMaxPendingLoads: number;

    /** Estimated retained metadata per key, excluding its UTF-8 text and prepared value. */
    permissionPolicyCacheEntryOverheadBytes: number;

    /** Estimated prepared-mask metadata, excluding scalar text and numeric vector elements. */
    permissionPolicyCachePreparedOverheadBytes: number;

    /** Maximum reference/member/pair inputs per permission storage statement. */
    permissionStorageBatchSize: number;

    /** Maximum requested resources or source IDs per permission source statement. */
    permissionSourceBatchSize: number;

    /** Maximum retained generated point-read SQL templates per datasource, excluding request data. */
    permissionSourceTemplateCacheMaxEntries: number;

    /** Default page size for a complete permission-orphan maintenance pass. */
    permissionCleanupBatchSize: number;

    /** Largest explicit orphan-maintenance page size admitted by its storage reader. */
    permissionCleanupMaxBatchSize: number;

    rootUrl: string;
    sessionSecret: string;
    smtpEmail: string;
    smtpHost: string;
    smtpPassword: string;
    smtpPool: boolean;
    smtpPort: number;
    smtpSecure: boolean;
    smtpUser: string;
    emailAccentColor: string;
    localLoginEnabled: boolean;
    oidcEnabled: boolean;
    oidcName: string;
    oidcIssuerBaseUrl: string;
    oidcClientId: string;
    oidcClientSecret: string;
    oidcRedirectUrl: string;

    /** Trust configured provider email claims for automatic linking to local accounts. */
    oidcLinkByEmail: boolean;

    /** Permit email-based replacement only while automatic email linking is also enabled. */
    oidcAllowEmailRebinding: boolean;
    invoiceDir: string;
    invoiceRetentionMonths: number;

    /**
     * Controls the background archival job; manual archival and personal choices remain available.
     * This setting has no connection to invoice/file retention or permanent entity deletion.
     */
    autoArchiveEnabled: boolean;

    /**
     * Complete UTC days after the inclusive end date; zero still waits until the following day.
     * The archival policy validates the integer and resulting database-date cutoff at startup.
     */
    autoArchiveAfterDays: number;
    headerImgDir: string;
    imprintUrl: string;
    privacyPolicyUrl: string;
    initialized: boolean;
    activityAvailabilityWeight: number;
    activitySwapOptimizationIterations: number;
    activityArrivalDeparturePenalty: number;

    /** Maximum inclusive duration for new or expanded Activity plans and full requirement workflows. */
    activityMaxDurationDays: number;

    /** Per-client budgets for built frontend/Help assets and for headers/invoice proofs. */
    publicAssetClientLimit: number;
    publicAssetWindowMinutes: number;
    privateDownloadClientLimit: number;
    privateDownloadWindowMinutes: number;

    /** Shared HTTP abuse budgets; every limit/window is a positive safe integer. */
    authLoginClientLimit: number;
    authLoginFailureClientLimit: number;
    authLoginAccountLimit: number;
    authLoginWindowMinutes: number;
    authSignupClientLimit: number;
    authSignupWindowMinutes: number;
    authGuestCreationClientLimit: number;
    authGuestCreationWindowMinutes: number;
    authMailClientLimit: number;
    authMailClientWindowMinutes: number;
    authMailRecipientLimit: number;
    authMailRecipientWindowMinutes: number;
    authGuestLookupClientLimit: number;
    authGuestLookupWindowMinutes: number;
    authCapabilityClientLimit: number;
    authCapabilityWindowMinutes: number;
    authOidcClientLimit: number;
    authOidcWindowMinutes: number;
};

/**
 * Convert one CSV or environment text value for its declared setting key.
 * The loader assigns the returned value and subsequently validates supported bounds; this callable permits the
 * existing heterogeneous coercers and does not itself promise successful parsing or a particular value type.
 */
export type SettingCoercion = (v: string) => any;

/** Environment/CSV key paired with its private Settings property; overlay order remains owned by SettingsStore. */
export type SettingEnvironmentEntry = [string, keyof Settings];
