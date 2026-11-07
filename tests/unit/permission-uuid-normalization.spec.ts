import type {PermissionCompiledSourceStorage, PermissionPreparedRequest} from '../../src/types/PermissionCompiledTypes';
import type {Settings} from '../../src/types/SettingsTypes';
import type {TestVoidCallback} from '../../src/types/TestTypes';
import type {EntityManager} from 'typeorm';
import {DataSource, FindOperator} from 'typeorm';
import {afterEach, describe, expect, it, vi} from 'vitest';
import settings from '../../src/backend/modules/settings';
import {capturePermissionRecipient} from '../../src/backend/modules/permissions/resolution';
import {isUuidIdentity, uuidKey} from '../../src/backend/modules/lib/util';
import {compilePermissionPolicy, PERMISSION_MAX_COMPILED_BYTES} from '../../src/backend/modules/permissions/compilation';
import {sqlTextEqual, sqlUuidEqual, sqlUuidKey} from '../../src/backend/modules/database/utils/textComparison';
import {lockRootIdentity, lockTarget, preparedRootReference, resolveRootIdentityIds,
    rootIdentityExists, rootIdentityWhere} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {assertPermissionGroupIdentityScope, readCompiledPermissionInputsOnManager} from '../../src/backend/modules/database/services/EntityAdminService';
import {PermissionStorageScopeError} from '../../src/backend/modules/database/services/PermissionStorageService';

const source = vi.hoisted(() => ({read: vi.fn(), snapshot: vi.fn(), batch: vi.fn()}));
vi.mock('../../src/backend/modules/database/services/PermissionSourceService', async importOriginal => ({
    ...await importOriginal<typeof import('../../src/backend/modules/database/services/PermissionSourceService')>(),
    readCompiledPermissionSources: source.read,
    withPermissionReadSnapshot: source.snapshot,
    reservePermissionReadBatch: source.batch,
}));

import {checkPermissions, closePermissionPolicyCache, getPreparedPermissions} from '../../src/backend/modules/permissions/evaluator';

const profile = 'a1234567-b89c-4def-a123-456789abcdef';
const resourceId = 'b1234567-b89c-4def-a123-456789abcdef';
const originalTtl = settings.value.permissionPolicyCacheTtlMs;

afterEach(() => {
    closePermissionPolicyCache();
    settings.value.permissionPolicyCacheTtlMs = originalTtl;
    vi.clearAllMocks();
});

describe('UUID values at permission capture', () => {
    it('preserves all 128 bits while canonicalizing case without a UUID-version restriction', () => {
        for (const value of [profile, '00000000-0000-0000-0000-000000000000', 'ffffffff-ffff-ffff-ffff-ffffffffffff']) {
            expect(isUuidIdentity(value)).toBe(true);
            expect(uuidKey(value.toUpperCase())).toBe(value);
        }
        expect(uuidKey(profile)).not.toBe(uuidKey(profile.slice(0, -1) + '0'));
    });

    it('captures a canonical UUID without mutating the actor or carrying unrelated state', () => {
        const input = {accountKind: 'fullAccount' as const, profileId: profile.toUpperCase(), privateState: 'not captured'};
        const captured = capturePermissionRecipient(input);
        expect(captured).toEqual({accountKind: 'fullAccount', profileId: profile});
        expect(Object.isFrozen(captured)).toBe(true);
        expect(input.profileId).toBe(profile.toUpperCase());
        expect(capturePermissionRecipient({accountKind: 'anonymous', profileId: null}))
            .toEqual({accountKind: 'anonymous', profileId: null});
        expect(() => capturePermissionRecipient({accountKind: 'fullAccount', profileId: 'not a UUID'})).toThrow(TypeError);
    });

    it('shares one actual prepared mask for simultaneous and repeated UUID case variants and different subsets', async () => {
        settings.value.permissionPolicyCacheTtlMs = 60_000;
        let finish!: TestVoidCallback;
        const held = new Promise<void>(resolve => { finish = resolve; });
        const local: PermissionCompiledSourceStorage = {input: {
            resource: {resourceType: 'event', resourceId}, exists: true, ownerProfileId: null, eventId: null,
            acceptedPairs: [], policies: [{target: {kind: 'audience', audience: 'everyone'},
                compiled: compilePermissionPolicy('event', [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]).compiled}],
        }, participant: false, eventSource: null};
        // Only persistence/snapshot ownership is replaced; actual capture, dispatcher, RAM wrapper and compiler run.
        source.snapshot.mockImplementation(action => action({}));
        source.batch.mockImplementation(() => ({include: vi.fn(), run: source.snapshot}));
        source.read.mockImplementation(async () => { await held; return [local]; });
        const request: PermissionPreparedRequest = {resource: local.input.resource,
            recipient: {accountKind: 'fullAccount', profileId: profile}, context: 'ordinary'};
        const upper: PermissionPreparedRequest = {...request, resource: {...request.resource, resourceId: resourceId.toUpperCase()},
            recipient: {accountKind: 'fullAccount', profileId: profile.toUpperCase()}};
        const first = getPreparedPermissions(upper);
        const second = getPreparedPermissions(request);
        expect(source.batch).toHaveBeenCalledOnce();
        await Promise.resolve();
        expect(source.read).toHaveBeenCalledOnce();
        expect(source.read.mock.calls[0]![1]).toEqual([request.resource]);
        expect(source.read.mock.calls[0]![2]).toBe(profile);
        finish();
        const [one, two] = await Promise.all([first, second]);
        expect(one.status).toBe('complete');
        expect(two).toBe(one);
        expect(await checkPermissions({...request, pairs: [{capability: 'resource.read', responsibility: 'use'}]}))
            .toEqual({status: 'complete', allowed: true});
        expect(await checkPermissions({...request, pairs: [{capability: 'description.read', responsibility: 'use'}]}))
            .toEqual({status: 'complete', allowed: false});
        expect(source.read).toHaveBeenCalledOnce();
        expect(upper.recipient.profileId).toBe(profile.toUpperCase());
    });
});

describe('approved UUID-only Root and permission-source boundaries', () => {
    it.each(['', ' ', 'opaque:root', 'á1234567-b89c-4def-a123-456789abcdef', resourceId + '\n'])
    ('refuses malformed Root or source Profile ID %j before any repository operation', async id => {
        const repository = vi.fn();
        const manager = {getRepository: repository, queryRunner: {isTransactionActive: true}} as unknown as EntityManager;
        expect(() => rootIdentityWhere([id])).toThrow(TypeError);
        expect(() => preparedRootReference(id)).toThrow(TypeError);
        expect(() => rootIdentityExists(manager, {type: 'event', id})).toThrow(TypeError);
        await expect(resolveRootIdentityIds(manager, 'event', [id])).rejects.toBeInstanceOf(TypeError);
        await expect(lockRootIdentity(manager, {type: 'event', id})).rejects.toBeInstanceOf(TypeError);
        await expect(lockTarget(manager, {type: 'event', id})).rejects.toBeInstanceOf(TypeError);
        await expect(readCompiledPermissionInputsOnManager(manager, [{resourceType: 'event', resourceId}], id,
            PERMISSION_MAX_COMPILED_BYTES)).rejects.toBeInstanceOf(TypeError);
        expect(repository).not.toHaveBeenCalled();
    });

    it('admits absent or case-equivalent UUID source actors without reading an empty resource scope', async () => {
        const repository = vi.fn();
        const manager = {getRepository: repository} as unknown as EntityManager;
        for (const profileId of [undefined, null, profile, profile.toUpperCase()]) {
            expect(await readCompiledPermissionInputsOnManager(manager, [], profileId, PERMISSION_MAX_COMPILED_BYTES))
                .toEqual({inputs: [], registrationReferences: [], participantEventIds: []});
        }
        expect(repository).not.toHaveBeenCalled();
    });

    it('normalizes lookup values while preserving a caller-held physical FK spelling', () => {
        const physical = resourceId.toUpperCase();
        const lookup = rootIdentityWhere([physical])[0]!.id;
        expect(lookup).toBeInstanceOf(FindOperator);
        if (!(lookup instanceof FindOperator)) throw new Error('Expected a bound UUID lookup');
        expect(lookup.objectLiteralParameters).toEqual({rootIdentity0: resourceId});
        expect(preparedRootReference(physical).objectLiteralParameters).toEqual({preparedRootId: physical});
        expect(preparedRootReference([]).getSql?.('root.id')).toBe('0');
        expect(() => rootIdentityWhere([])).toThrow(TypeError);
    });
});

describe('selected permission Group UUID evidence', () => {
    it('refuses malformed and competing physical owners while allowing repeated evidence for one UUID', () => {
        for (const id of ['', ' ', 'opaque:group', 'á1234567-b89c-4def-a123-456789abcdef', resourceId + '\n']) {
            expect(() => assertPermissionGroupIdentityScope([id])).toThrow(PermissionStorageScopeError);
        }
        expect(() => assertPermissionGroupIdentityScope([resourceId, resourceId])).not.toThrow();
        expect(() => assertPermissionGroupIdentityScope([resourceId, resourceId.toUpperCase()]))
            .toThrow(PermissionStorageScopeError);
    });
});

describe.each(['mysql', 'mariadb'] satisfies readonly Settings['dbType'][])('portable ORM UUID expression construction: %s', type => {
    it('binds the original UUID data while equality and grouping share a common-text normalization', () => {
        const database = new DataSource({type, database: 'uuid_expression_fixture'});
        const query = database.createQueryBuilder().select(sqlUuidEqual('fixture.id', ':key'), 'matched')
            .addSelect(sqlUuidKey('fixture.id'), 'logicalKey').from('uuid_expression_fixture', 'fixture')
            .setParameter('key', profile.toUpperCase());
        const [sql, parameters] = query.getQueryAndParameters();
        expect(parameters).toEqual([profile.toUpperCase()]);
        expect(sql).toContain('LOWER(CONVERT(fixture.id USING utf8mb4))');
        expect(sql).not.toMatch(/COERCIBILITY|REGEXP|JSON_QUOTE/);
        expect(sql).not.toContain(profile);
    });

    it('keeps exact text values outside UUID normalization even when they look like UUIDs', () => {
        const database = new DataSource({type, database: 'uuid_expression_fixture'});
        const [sql, parameters] = database.createQueryBuilder().select(sqlTextEqual('fixture.token', ':token'), 'matched')
            .from('uuid_expression_fixture', 'fixture').setParameter('token', profile.toUpperCase()).getQueryAndParameters();
        expect(parameters).toEqual([profile.toUpperCase()]);
        expect(sql).not.toContain('LOWER');
    });
});
