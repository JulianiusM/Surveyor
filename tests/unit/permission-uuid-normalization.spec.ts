/**
 * Exercises UUID-value capture, root/source admission and portable ORM expression construction without connecting a
 * datasource.
 * Independent malformed, uppercase, nil and unrestricted-version values distinguish canonical UUID admission
 * from exact token text.
 * Controlled manager observations prove early rejection or empty-scope return before repository access, while real
 * MySQL/MariaDB query builders expose native UUID predicates and bound canonical parameters.
 * These checks establish construction/guard behavior, not executed SQL collation, physical uniqueness, lock order or
 * persisted policy equivalence.
 */

import type {Settings} from '../../src/types/server/SettingsTypes';
import type {EntityManager} from 'typeorm';
import {DataSource, EntitySchema, FindOperator} from 'typeorm';
import type {TestIdentifierRow} from '../../src/types/tests/TestTypes';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {capturePermissionRecipient} from '../../src/backend/modules/permissions/evaluation/resolution';
import {isUuidIdentity, uuidKey} from '../../src/common/lib/uuid';
import {PERMISSION_MAX_COMPILED_BYTES} from '../../src/backend/modules/permissions/evaluation/compilation';
import {sqlTextEqual} from '../../src/backend/modules/database/utils/textComparison';
import {UUID_COLUMN_OPTIONS} from '../../src/backend/modules/database/utils/uuidColumns';
import {
    lockRootIdentity, lockTarget, preparedRootReference, resolveRootIdentityIds, rootIdentityExists,
    rootIdentityWhere,
} from '../../src/backend/modules/database/services/EntityLifecycleService';
import {
    assertPermissionGroupIdentityScope, readCompiledPermissionInputsOnManager,
} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {PermissionStorageScopeError} from '../../src/backend/modules/database/errors';

const profile = 'a1234567-b89c-4def-a123-456789abcdef';
const resourceId = 'b1234567-b89c-4def-a123-456789abcdef';

/** Prepare a minimal shared UUID mapping for actual ORM SQL construction without opening a connection. */
class UuidExpressionSource extends DataSource {

    /** Build only the supplied schema metadata; connection acquisition and schema synchronization remain unused. */
    async prepare(): Promise<void> {
        await this.buildMetadatas();
    }
}

/**
 * Clear the recorded unit mock calls after each UUID boundary case without executing a database cleanup.
 * The cases use local observed repository callbacks and uninitialized ORM query builders, so no datasource lifetime is owned here.
 * This hook adds no spy restoration, module reset, transaction rollback or connection operation beyond the existing clearAllMocks call.
 */
afterEach(() => {
    vi.clearAllMocks();
});

/**
 * Inspect the common complete UUID grammar and detached structural recipient capture with independent literal values.
 * Nil and unrestricted-version spellings retain their full identity while case is canonicalized and unrelated actor state is excluded.
 * These pure operations validate supplied shape only; they do not load a Profile or establish current actor control.
 */
describe('UUID values at permission capture', () => {

    /**
     * Pass the explicit ordinary, unrestricted-version, nil and all-ones UUID literals through the shared grammar and logical-key owner.
     * Require every supplied uppercase spelling to recover its complete lowercase value, then distinguish a changed final hexadecimal digit.
     * These finite independent vectors protect value preservation and case folding without a stored identity lookup or UUID reservation.
     */
    it('preserves all 128 bits while canonicalizing case without a UUID-version restriction', () => {
        for (const value of [profile, 'a1234567-b89c-9def-a123-456789abcdef',
            '00000000-0000-0000-0000-000000000000', 'ffffffff-ffff-ffff-ffff-ffffffffffff']) {
            expect(isUuidIdentity(value)).toBe(true);
            expect(uuidKey(value.toUpperCase())).toBe(value);
        }

        // Distinguish a real changed UUID value from the accepted case-only spellings.
        expect(uuidKey(profile)).not.toBe(uuidKey(profile.slice(0, -1) + '0'));
    });

    /**
     * Capture a full-account recipient whose uppercase Profile and unrelated privateState remain on the caller-owned object.
     * Require an exact frozen two-field lowercase result, unchanged caller spelling, valid anonymous/null capture and TypeError for malformed identity.
     * The actual structural capture creates no Session, Profile lookup or current-control proof.
     */
    it('captures a canonical UUID without mutating the actor or carrying unrelated state', () => {
        const input = {accountKind: 'fullAccount' as const, profileId: profile.toUpperCase(), privateState: 'not captured'};

        // Capture only the structural identity through the actual owner, then inspect its detachment and immutability.
        const captured = capturePermissionRecipient(input);
        expect(captured).toEqual({accountKind: 'fullAccount', profileId: profile});
        expect(Object.isFrozen(captured)).toBe(true);
        expect(input.profileId).toBe(profile.toUpperCase());

        // Check anonymous capture and malformed identified capture independently of the positive detached result.
        expect(capturePermissionRecipient({accountKind: 'anonymous', profileId: null}))
            .toEqual({accountKind: 'anonymous', profileId: null});
        expect(() => capturePermissionRecipient({accountKind: 'fullAccount', profileId: 'not a UUID'})).toThrow(TypeError);
    });
});

/**
 * Inspect real lifecycle/source guard ordering using a controlled manager whose repository access is observable.
 * Malformed identities reject before access, an empty resource set remains query-free, and ORM bindings use one canonical spelling.
 * Only construction and early-return behavior is exercised; no source existence, executed SQL, row lock or persisted permission result is established.
 */
describe('approved UUID-only Root and permission-source boundaries', () => {

    /**
     * Pass each empty, accented or newline-suffixed identity through actual Root predicates, existence/discovery/lock guards and the compiled-source Profile boundary.
     * Supply an active-transaction marker so the lock prerequisite cannot mask the malformed identity, and require each original synchronous or asynchronous TypeError form.
     * The observed repository callback must stay untouched; no query, lock, fallback identity or source result is fabricated.
     */
    it.each(['', 'á1234567-b89c-4def-a123-456789abcdef', resourceId + '\n'])
    ('refuses malformed Root or source Profile ID %j before any repository operation', async id => {
        const repository = vi.fn();
        const manager = {getRepository: repository, queryRunner: {isTransactionActive: true}} as unknown as EntityManager;

        // Challenge each real guard with the same malformed input, retaining its original synchronous or asynchronous failure form.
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

    /**
     * Call the real compiled-source reader with an empty resource set and each absent, null, lowercase or uppercase valid Profile input.
     * Require the exact empty inputs/registrationReferences/participantEventIds package for every supplied variant.
     * The observed repository callback must remain unused; acceptance of an empty scope establishes no Profile existence or permission.
     */
    it('admits absent or case-equivalent UUID source actors without reading an empty resource scope', async () => {
        const repository = vi.fn();
        const manager = {getRepository: repository} as unknown as EntityManager;

        // Retain the exact empty source package across absent and valid case-equivalent actor spellings.
        for (const profileId of [undefined, null, profile, profile.toUpperCase()]) {
            expect(await readCompiledPermissionInputsOnManager(manager, [], profileId, PERMISSION_MAX_COMPILED_BYTES))
                .toEqual({inputs: [], registrationReferences: [], participantEventIds: []});
        }
        expect(repository).not.toHaveBeenCalled();
    });

    /**
     * Construct real lifecycle ORM predicates from one uppercase caller-held Root UUID.
     * Require canonical native equality/membership for both discovery and prepared FK values; empty prepared
     * scope stays empty while empty discovery scope rejects.
     * Inspect the actual FindOperator data without executing SQL, acquiring a lock or resolving a physical row.
     */
    it('binds lookup and prepared FK aliases as ordinary canonical equality and membership', () => {
        const physical = resourceId.toUpperCase();
        const lookup = rootIdentityWhere([physical])[0]!.id;
        expect(lookup).toBeInstanceOf(FindOperator);
        if (!(lookup instanceof FindOperator)) throw new Error('Expected a bound UUID lookup');
        expect(lookup.type).toBe('equal');
        expect(lookup.value).toBe(resourceId);

        // Scalar and batch inputs share canonical identity, including case-only deduplication and empty scope.
        expect(preparedRootReference(physical).type).toBe('equal');
        expect(preparedRootReference(physical).value).toBe(resourceId);
        expect(preparedRootReference([physical, resourceId]).type).toBe('in');
        expect(preparedRootReference([physical, resourceId]).value).toEqual([resourceId]);
        expect(preparedRootReference([]).value).toEqual([]);
        expect(() => rootIdentityWhere([])).toThrow(TypeError);
    });
});

/**
 * Inspect selected-Group UUID grammar with malformed, repeated and case-equivalent supplied references.
 * Persisted Group uniqueness belongs to actual native/migration fixtures; this pure check selects no stored owner,
 * scans no namespace and creates no membership or effective grant.
 */
describe('selected permission Group UUID evidence', () => {

    /**
     * Feed empty, accented and newline-suffixed identities to the actual selected-Group evidence guard and require its dedicated scope error.
     * Valid repeated/case-equivalent references remain admitted strings; they do not describe two persisted owners.
     * These supplied evidence checks perform no repository access or physical uniqueness inference.
     */
    it('refuses malformed selected Group evidence while admitting complete UUID references', () => {
        for (const id of ['', 'á1234567-b89c-4def-a123-456789abcdef', resourceId + '\n']) {
            expect(() => assertPermissionGroupIdentityScope([id])).toThrow(PermissionStorageScopeError);
        }

        // Native canonical storage owns persisted uniqueness; repeated supplied aliases retain valid UUID shape.
        expect(() => assertPermissionGroupIdentityScope([resourceId, resourceId])).not.toThrow();
        expect(() => assertPermissionGroupIdentityScope([resourceId, resourceId.toUpperCase()])).not.toThrow();
    });
});

/**
 * Build actual ORM expressions separately for the declared MySQL and MariaDB driver configurations.
 * Uninitialized DataSource/query-builder objects expose actual native UUID operators and exact-text expressions.
 * Construction connects no database and cannot prove physical collation, execution plans, uniqueness or live comparison outcomes.
 */
describe.each(['mysql', 'mariadb'] satisfies readonly Settings['dbType'][])('portable ORM UUID expression construction: %s', type => {

    /**
     * Build a minimal schema from the shared UUID mapping and apply the actual Root predicates through TypeORM.
     * Require canonical bound values and ordinary equality/membership SQL without conversion, casing or binary
     * comparison wrappers. This is metadata/query construction, not an executed database comparison or plan.
     */
    it('binds canonical UUID data through native ORM equality and membership', async () => {
        const schema = new EntitySchema<TestIdentifierRow>({name: 'UuidExpressionFixture',
            tableName: 'uuid_expression_fixture', columns: {id: {...UUID_COLUMN_OPTIONS, primary: true}}});
        const database = new UuidExpressionSource({type, database: 'uuid_expression_fixture', entities: [schema]});
        await database.prepare();
        const query = database.getRepository(schema).createQueryBuilder('fixture').where(rootIdentityWhere([profile.toUpperCase()]))
            .andWhere({id: preparedRootReference([profile.toUpperCase(), profile])});

        // Inspect actual driver SQL and bound data without initializing or executing the datasource.
        const [sql, parameters] = query.getQueryAndParameters();
        expect(parameters).toEqual([profile, profile]);
        expect(sql).toContain(' = ?');
        expect(sql).toContain(' IN (?)');
        expect(sql).not.toMatch(/LOWER|CONVERT|BINARY|COLLATE|COERCIBILITY|REGEXP|JSON_QUOTE/);
        expect(sql).not.toContain(profile);
        expect(database.isInitialized).toBe(false);
    });

    /**
     * For this driver row, construct the actual exact-text equality expression using a token that happens to have UUID spelling.
     * Require its original uppercase bound parameter and no SQL LOWER operation, preserving the distinction between exact token text and logical UUID identity.
     * No connection or query execution occurs and no token admission, credential lookup or physical comparison outcome is inferred.
     */
    it('keeps exact text values outside UUID normalization even when they look like UUIDs', () => {
        const database = new DataSource({type, database: 'uuid_expression_fixture'});
        const [sql, parameters] = database.createQueryBuilder().select(sqlTextEqual('fixture.token', ':token'), 'matched')
            .from('uuid_expression_fixture', 'fixture').setParameter('token', profile.toUpperCase()).getQueryAndParameters();
        expect(parameters).toEqual([profile.toUpperCase()]);
        expect(sql).not.toContain('LOWER');
    });
});
