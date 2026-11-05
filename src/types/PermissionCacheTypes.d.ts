import type {Settings} from './SettingsTypes';

/** The settings owner supplies one immutable configuration snapshot per cache instance. */
export type PermissionPolicyCacheSettings = Readonly<Pick<Settings, 'permissionPolicyCacheTtlMs'
    | 'permissionPolicyCacheCleanupIntervalMs' | 'permissionPolicyCacheMaxEntries'
    | 'permissionPolicyCacheMaxBytes' | 'permissionPolicyCacheMaxPendingLoads'>>;

export interface PermissionPolicyCacheTimer {
    unref?(): unknown;
}

/** A replaceable process timer keeps expiry tests deterministic without changing lookup semantics. */
export interface PermissionPolicyCacheScheduler {
    setInterval(callback: () => void, milliseconds: number): PermissionPolicyCacheTimer;
    clearInterval(timer: PermissionPolicyCacheTimer): void;
}

/** The caller captures immutable inputs and complete values; the cache owns no permission parsing. */
export interface PermissionPolicyCacheOptions<Input, Value> {
    readonly load: (input: Input) => Value | PromiseLike<Value>;
    readonly isCacheable: (value: Value) => boolean;
    /** Include opaque retained state; this is estimated retention, not exact JavaScript heap. */
    readonly sizeOf: (value: Value) => number;
    readonly settings: PermissionPolicyCacheSettings;
    readonly now?: () => number;
    readonly scheduler?: PermissionPolicyCacheScheduler;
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
    readonly bypassed: number;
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
