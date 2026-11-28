/**
 * Inspects actual TypeORM entity metadata and pure storage-value contracts without connecting a datasource.
 * Canonical UUID physical attributes, base inheritance, required policy fields and exact symbolic-key
 * transformations are unit subjects. Controlled read transport exercises signed numeric decoding only.
 * Real migration conversion, dependency/refusal and rollback evidence belongs to guarded integration
 * suites; this owner does not simulate the complete migration or claim an executed database outcome.
 */

import {afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {DataSource, QueryResult, Table, TableColumn, TableForeignKey} from 'typeorm';
import type {PermissionCompiledSourceTransportRow} from '../../src/types/server/PermissionTypes';
import {readCompiledPermissionInputsOnManager} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {PermissionStorageScopeError} from '../../src/backend/modules/database/errors';
import {PERMISSION_WORD_COUNT} from '../../src/backend/modules/permissions/evaluation/compilation';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {entities} from '../../src/backend/modules/database/__index__';
import {migrationColumnDefault} from '../../src/backend/modules/database/utils/migrations/columns';
import {NumericProfileBase} from '../../src/backend/modules/database/entities/abstract/profiles';
import {NumericBase, TrackedBase, UuidBase} from '../../src/backend/modules/database/entities/abstract/tracking';
import {PermissionPersonalPolicy} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {PermissionAudiencePolicy} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {PermissionGroup} from '../../src/backend/modules/database/entities/permissions/PermissionGroup';
import {PermissionLink} from '../../src/backend/modules/database/entities/permissions/PermissionLink';
import {PermissionGroupMember} from '../../src/backend/modules/database/entities/permissions/PermissionGroupMember';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {PermissionLinkPair} from '../../src/backend/modules/database/entities/permissions/PermissionLinkPair';
import {EntityAdminAssignment, predecessorPermissionEntities} from '../fixtures/permissions/predecessorEntities';

/** Expose public entity metadata preparation without connecting, synchronizing or patching driver state. */
class PermissionMetadataSource extends DataSource {

    /** Build the actual decorator graph and render fresh driver-native Tables and foreign-key metadata. */
    async readTables(): Promise<Table[]> {
        await this.buildMetadatas();

        // Keep physical metadata construction separate from all migration/data compatibility decisions.
        return this.entityMetadatas.map(metadata => {
            const table = Table.create(metadata, this.driver);
            table.foreignKeys = metadata.foreignKeys.map(key => TableForeignKey.create(key, this.driver));
            return table;
        });
    }
}

describe('permission storage ORM UUID metadata', () => {
    const source = new PermissionMetadataSource({type: 'mysql', database: 'permission_metadata_only', entities});
    let tables: Table[];

    /** Restore controlled read-transport observations; this source never acquires a connection. */
    afterEach(() => vi.restoreAllMocks());

    /** Prepare the complete real registry once without invoking a migration or synthesizing database results. */
    beforeAll(async () => {
        tables = await source.readTables();
        expect(source.isInitialized).toBe(false);
    }, 30_000);

    /** Retain policy/header identity and tracking inheritance independently of the physical UUID representation. */
    it('retains permission identity and tracking inheritance without a database connection', () => {
        expect(PermissionPersonalPolicy.prototype).toBeInstanceOf(NumericBase);
        expect(PermissionPersonalPolicy.prototype).not.toBeInstanceOf(NumericProfileBase);
        expect(PermissionAudiencePolicy.prototype).toBeInstanceOf(NumericBase);
        for (const entity of [PermissionGroup, PermissionLink]) expect(entity.prototype).toBeInstanceOf(UuidBase);
        for (const entity of [PermissionGroupMember, PermissionAcceptance, PermissionLinkPair]) {
            expect(entity.prototype).toBeInstanceOf(TrackedBase);
        }
        expect(source.isInitialized).toBe(false);
    });

    /**
     * Supply explicit compiled-source transport fixtures through the real query builder, with runner.query
     * returning controlled results and runner.connect refusing acquisition. A coherent compiler/storage frame and root
     * isolate audience policyId admission: signed INT numeric/canonical decimal boundaries succeed, malformed
     * or out-of-range header values refuse. Require one audience source, observed query calls and no
     * connection; finally restores both methods and releases this runner without executing SQL.
     */
    it('strictly admits signed INT transport identities before reconstituting an audience source', async () => {

        // Construct a coherent root/audience transport fixture on this uninitialized source.
        const runner = source.createQueryRunner();
        const reference = {resourceType: 'packing', resourceId: '11111111-1111-4111-8111-111111111111'} as const;
        const frame = inlinePolicyData('packing');
        const root: PermissionCompiledSourceTransportRow = {kind: 'root', scopeType: 'packing', scopeId: reference.resourceId,
            resourceType: 'packing', resourceId: reference.resourceId, policyId: null, groupId: null, profileId: null,
            memberGroupId: null, audience: null, capability: null, responsibility: null,
            ownerProfileId: '22222222-2222-4222-8222-222222222222', eventId: null,
            layout: null, allow: null, deny: null};
        const header: PermissionCompiledSourceTransportRow = {...root, kind: 'audience', policyId: 7,
            audience: 'everyone', layout: frame.layout, allow: frame.allow, deny: frame.deny};
        let policyId: PermissionCompiledSourceTransportRow['policyId'] = header.policyId;

        // Forbid connection acquisition and replace only query results with the explicit transport rows.
        const connect = vi.spyOn(runner, 'connect').mockRejectedValue(new Error('Transport unit must not acquire a connection'));
        const query = vi.spyOn(runner, 'query').mockImplementation(

            /**
             * Return an actual QueryResult container holding this case's coherent root and audience transport
             * rows. Copy the current policyId variant into the header so the real compiled-source decoder
             * handles every signed-INT admission or refusal. The callback executes no SQL, changes no stored
             * row and fabricates no normalized result or expected permission grant.
             */
            async () => {
                const result = new QueryResult();
                result.records = [root, {...header, policyId}];
                return result;
            });
        try {

            // A complete valid root/header frame proves every other precondition.
            // NULL is ordinary root transport absence, while a header requires ID.
            for (const valid of [7, '7', -2_147_483_648, '-2147483648', 2_147_483_647, '2147483647']) {
                policyId = valid;
                const result = await readCompiledPermissionInputsOnManager(runner.manager, [reference], null, PERMISSION_WORD_COUNT * 4);
                expect(result.inputs).toMatchObject([{resource: reference, exists: true,
                    policies: [{target: {kind: 'audience', audience: 'everyone'}}]}]);
                expect(result.inputs[0]!.policies).toHaveLength(1);
            }

            // Challenge signed range, canonical decimal spelling, noninteger and absent header identity while
            // retaining the same valid frame.
            for (const invalid of ['1.0', '+1', '01', '-0', ' 1', '1e2', '2147483648', '-2147483649', '9007199254740993',
                Number.NaN, 1.5, 2_147_483_648, null]) {
                policyId = invalid;
                await expect(readCompiledPermissionInputsOnManager(runner.manager, [reference], null, PERMISSION_WORD_COUNT * 4),
                    `policyId=${String(invalid)}`).rejects.toBeInstanceOf(PermissionStorageScopeError);
            }

            // Confirm the actual reader used the observed transport query and never acquired a connection.
            expect(query).toHaveBeenCalled();
            expect(connect).not.toHaveBeenCalled();
            expect(source.isInitialized).toBe(false);
        } finally {
            query.mockRestore();
            connect.mockRestore();
            await runner.release();
        }
    });

    /**
     * Inspect the complete live UUID graph, including nonpermission roots/items/finance and polymorphic
     * references. Independent literal expectations catch engine-dependent uuid or generated metadata.
     */
    it('maps all 78 classified live columns to ordinary ASCII strings with no UUID generation metadata', () => {
        expect(source.hasMetadata('entity_admin_assignments')).toBe(false);
        expect(source.hasMetadata('entity_permissions')).toBe(false);
        const columns = source.entityMetadatas.flatMap(metadata => metadata.columns);
        expect(columns.some(column => column.type === 'uuid' || column.generationStrategy === 'uuid')).toBe(false);
        const uuidColumns = columns.filter(column => column.type === 'varchar' && column.length === '36'
            && column.charset === 'ascii' && column.collation === 'ascii_general_ci');
        expect(uuidColumns).toHaveLength(78);
        expect(uuidColumns.filter(column => column.isPrimary && column.databaseName === 'id')).toHaveLength(16);
        for (const column of uuidColumns) {
            expect(column.isGenerated).toBe(false);
            if (column.referencedColumn) {
                expect(column.referencedColumn.type).toBe('varchar');
                expect(column.referencedColumn.length).toBe('36');
                expect(column.referencedColumn.charset).toBe('ascii');
                expect(column.referencedColumn.collation).toBe('ascii_general_ci');
            }
        }

        // UUID-looking security evidence remains a separate exact token column.
        const token = source.getMetadata('invoice_proof_files').findColumnWithDatabaseName('owner_token')!;
        expect(token.type).toBe('char');
        expect(token.charset).toBeUndefined();

        // Private Session confirmation is opaque comparison evidence omitted by ordinary ORM selection and insertion.
        const confirmation = source.getMetadata('session').findColumnWithDatabaseName('permission_link_confirmation');
        expect(confirmation).toMatchObject({type: 'varchar', length: '64', charset: 'utf8mb4', collation: 'utf8mb4_bin',
            isNullable: true, isSelect: false, isInsert: false, isUpdate: true});
    });

    /** Scalar and explicit composite-key references use the same width as their ordinary string parents. */
    it.each([
        ['permission_group_members', 'group_id'], ['permission_group_members', 'profile_id'],
        ['permission_links', 'issuer_profile_id'], ['permission_link_pairs', 'link_id'],
        ['permission_groups', 'id'], ['permission_links', 'id'],
    ])('keeps ordinary canonical UUID metadata for %s.%s', (tableName, name) => {
        const column = tables.find(table => table.name === tableName)!.findColumnByName(name)!;
        expect(column.isGenerated).toBe(false);
        expect(column.generationStrategy).toBeUndefined();
        expect(source.driver.createFullType(column)).toBe('varchar(36)');
        expect(column.charset).toBe('ascii');
        expect(column.collation).toBe('ascii_general_ci');
    });

    /** Required personal subjects remain distinct from deliberately optional legacy attribution. */
    it('keeps the personal Profile subject required and legacy administrator attribution optional', async () => {
        const subject = source.getMetadata(PermissionPersonalPolicy).findColumnWithDatabaseName('profile_id')!;
        expect(subject.isNullable).toBe(false);
        expect(subject.length).toBe('36');

        // The historical mapping belongs to a separate connection-free source.
        const historical = new PermissionMetadataSource({...source.options, entities: [...entities, ...predecessorPermissionEntities]});
        await historical.readTables();
        expect(historical.getMetadata(EntityAdminAssignment).findColumnWithDatabaseName('profile_id')!.isNullable).toBe(true);
        expect(historical.isInitialized).toBe(false);
    });

    /** Policy writers must supply every canonical/compiled component atomically; no mapping default invents policy data. */
    it.each(['permission_personal_policies', 'permission_audience_policies', 'permission_groups'])
    ('requires every atomic policy component without defaults in %s', tableName => {
        const table = tables.find(table => table.name === tableName)!;
        for (const name of ['policy_json', 'policy_layout', 'policy_allow', 'policy_deny']) {
            const column = table.findColumnByName(name)!;
            expect(column.isNullable).toBe(false);
            expect(column.default).toBeUndefined();
        }
    });

    /** Normalize only canonical quoted integer metadata, retaining malformed text and SQL expressions exactly. */
    it('keeps literal-default normalization distinct from native migration acceptance', () => {
        for (const [input, expected] of [["'1'", '1'], ["'0'", '0'], ['1', '1'], ['0', '0'],
            [null, undefined], ['NULL', undefined], [undefined, undefined]] as const) {
            expect(migrationColumnDefault(new TableColumn({name: 'value', type: 'int', default: input}))).toBe(expected);
        }
        for (const value of ["'01'", "'1.0'", "'1 + 0'", "''1''", "'CURRENT_TIMESTAMP(6)'", 'CURRENT_TIMESTAMP(6)']) {
            expect(migrationColumnDefault(new TableColumn({name: 'value', type: 'timestamp', default: value}))).toBe(value);
        }
    });

    /**
     * Use the actual selected entity metadata and installed driver transformations for both capability and
     * responsibility composite-key fields. Require exact UTF-8 bytes for the BOM/CJK/emoji/trailing-space
     * literal, then exact first hydration and repeat hydration of the already decoded string. This finite
     * save-result revisit witness retains symbolic identity without saving a row or proving
     * every malformed-byte refusal.
     */
    it.each(['permission_acceptances', 'permission_link_pairs'])('rehydrates logical composite keys after %s save-result hydration', tableName => {
        const metadata = source.getMetadata(tableName);
        for (const name of ['capability', 'responsibility']) {
            const column = metadata.findColumnWithPropertyName(name)!;
            const value = '\uFEFF第五责任😀 ';

            // Apply actual entity transformers through the installed driver before checking exact bytes and
            // repeated hydration.
            const stored = source.driver.preparePersistentValue(value, column);
            expect(stored).toEqual(Buffer.from(value, 'utf8'));
            const decoded = source.driver.prepareHydratedValue(stored, column);
            expect(decoded).toBe(value);

            // SubjectExecutor prepares generatedMap values again after the returned row was hydrated.
            expect(source.driver.prepareHydratedValue(decoded, column)).toBe(value);
        }
    });
});
