import type {Settings} from './SettingsTypes';
import type {PermissionPreparedRequest, PermissionPreparedResult} from './PermissionCompiledTypes';
import type {PermissionReadBatchAdmission} from './PermissionSourceTypes';

/** RAM-owned successful value and its fixed return-time lease. */
export interface PermissionPolicyCacheEntry<Value> {
    value: Value;
    loadedAt: number;
    bytes: number;
}

/** The settings owner supplies one immutable configuration snapshot per cache instance. */
export type PermissionPolicyCacheSettings = Readonly<Pick<Settings, 'permissionPolicyCacheTtlMs'
    | 'permissionPolicyCacheMaxEntries' | 'permissionPolicyCacheMaxBytes'
    | 'permissionPolicyCacheMaxPendingLoads' | 'permissionPolicyCacheEntryOverheadBytes'>>;

/** The caller captures immutable inputs and complete values; the cache owns no permission parsing. */
export interface PermissionPolicyCacheOptions<Input, Value> {
    readonly load: (input: Input) => Value | PromiseLike<Value>;
    readonly isCacheable: (value: Value) => boolean;
    /** Include opaque retained state; this is estimated retention, not exact JavaScript heap. */
    readonly sizeOf: (value: Value) => number;
    readonly settings: PermissionPolicyCacheSettings;
    readonly now?: () => number;
}

export interface PermissionPolicyCacheStats {
    readonly hits: number;
    readonly misses: number;
    readonly loads: number;
    readonly coalesced: number;
    readonly expired: number;
    readonly evicted: number;
    readonly oversized: number;
    readonly failures: number;
    readonly refused: number;
    readonly accountingErrors: number;
    readonly uncacheable: number;
    readonly entries: number;
    readonly bytes: number;
    /** Tracked pending keys only; the normal getter retains its existing admission owner. */
    readonly pendingLoads: number;
    readonly closed: boolean;
}

export interface PermissionPolicyCache<Input, Value> {
    readonly settings: PermissionPolicyCacheSettings;
    get(key: string, input: Input): Promise<Value>;
    purgeExpired(): number;
    stats(): PermissionPolicyCacheStats;
    close(): void;
}

/** Every permission read crosses this boundary; only an eligible ordinary result may enter RAM reuse. */
export type PermissionCacheRead<Input, Value> = {
    readonly mode: 'ordinary';
    readonly cache: () => PermissionPolicyCache<Input, Value>;
    readonly key: string;
    readonly input: Input;
} | {
    readonly mode: 'fresh';
    readonly load: () => Promise<Value>;
};

export type PermissionCacheLoadResolution<Value> = (value: Value | PromiseLike<Value>) => void;

export type PermissionCacheLoadRejection = (reason: unknown) => void;

/** Internal evaluator dispatch, independent of canonical storage and the result shapes of fresh consumers. */
export interface PermissionPreparedRead {
    readonly kind: 'prepared';
    readonly request: PermissionPreparedRequest;
    readonly inspection: boolean;
}

/** The evaluator owns a fresh loader's capture/snapshot; the cache boundary never interprets its result. */
export interface PermissionFreshRead<Value> {
    readonly kind: 'detailed' | 'query';
    readonly load: () => Promise<Value>;
}

/** One captured ordinary miss; its cache promise is resolved only after the shared snapshot finishes. */
export interface PermissionPreparedBatchEntry {
    readonly request: PermissionPreparedRequest;
    readonly resolve: (result: PermissionPreparedResult) => void;
}

/** The evaluator owns grouping; persistence owns capacity, deadlines and transaction lifetime. */
export interface PermissionPreparedBatch {
    readonly entries: PermissionPreparedBatchEntry[];
    readonly admission: PermissionReadBatchAdmission;
    closed: boolean;
}
