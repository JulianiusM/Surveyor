/**
 * Compares actual permission ORM metadata and migration-rendered schema using the installed driver without
 * connecting a datasource. Registered entities expose inheritance, UUID widths, nullability, defaults and
 * composite-key order; controlled query/metadata boundaries capture actual migration decisions and DDL text.
 * Independent malformed transport identities and incompatible metadata must fail before DDL, while quoted
 * defaults and column-order differences retain their deliberate compatibility. These are
 * construction/transport/guard witnesses, not executed engine migration or physical storage evidence; spies are
 * restored and the transport case explicitly releases its runner. Other metadata fixtures
 * acquire no database connection.
 */

import {afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {DataSource, QueryResult, Table, TableForeignKey} from 'typeorm';
import type {PermissionCompiledSourceTransportRow} from '../../src/types/server/PermissionTypes';
import {readCompiledPermissionInputsOnManager} from '../../src/backend/modules/database/services/EntityAdminService';
import {PermissionStorageScopeError} from '../../src/backend/modules/database/errors';
import {PERMISSION_WORD_COUNT} from '../../src/backend/modules/permissions/evaluation/compilation';
import {inlinePolicyData} from '../factories/permissionStorageFactory';
import {entities} from '../../src/backend/modules/database/__index__';
import {AddPermissionStorage1793923200000} from '../../src/backend/migrations/1793923200000-AddPermissionStorage';
import {NumericProfileBase} from '../../src/backend/modules/database/entities/abstract/profiles';
import {NumericBase} from '../../src/backend/modules/database/entities/abstract/tracking';
import {TrackedBase} from '../../src/backend/modules/database/entities/abstract/tracking';
import {UuidBase} from '../../src/backend/modules/database/entities/abstract/tracking';
import {
    PermissionPersonalPolicy,
} from '../../src/backend/modules/database/entities/permissions/PermissionPersonalPolicy';
import {
    PermissionAudiencePolicy,
} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {PermissionGroup} from '../../src/backend/modules/database/entities/permissions/PermissionGroup';
import {PermissionLink} from '../../src/backend/modules/database/entities/permissions/PermissionLink';
import {PermissionGroupMember} from '../../src/backend/modules/database/entities/permissions/PermissionGroupMember';
import {PermissionAcceptance} from '../../src/backend/modules/database/entities/permissions/PermissionAcceptance';
import {PermissionLinkPair} from '../../src/backend/modules/database/entities/permissions/PermissionLinkPair';

/**
 * Expose TypeORM's protected metadata preparation for permission schema compatibility tests. The real
 * registered entities and installed driver construct columns, inheritance and foreign keys. This adapter
 * initializes no connection and executes no migration SQL; cases separately capture rendered DDL.
 */
class PermissionMetadataSource extends DataSource {

    /**
     * Prepare metadata from the actual configured entity registry and convert it to driver-native
     * Table/foreign-key objects. Return fresh table definitions for migration comparison while retaining the
     * datasource's uninitialized connection state. TypeORM owns all column/inheritance/FK interpretation; this
     * method issues no SQL or substitute schema declaration.
     */
    async readTables() {

        // Prepare the actual entity/decorator metadata before mapping it to installed-driver Table and foreign-key
        // definitions.
        await this.buildMetadatas();

        // Render each real entity mapping as fresh Table metadata without initializing the datasource.
        return this.entityMetadatas.map(

            /**
             * Map the supplied actual entity metadata to a fresh installed-driver Table definition. Attach
             * foreign keys built from that same metadata and return the complete table for the real migration
             * compatibility fixture. This projection neither copies a hand-authored schema nor initializes a
             * datasource, generates a row identity or issues DDL.
             */
            metadata => {
                const table = Table.create(metadata, this.driver);
                table.foreignKeys = metadata.foreignKeys.map(key => TableForeignKey.create(key, this.driver));
                return table;
            });
    }
}

/**
 * Inspect registered permission entity metadata and compare shared migration DDL with installed MySQL driver
 * full types. A shared uninitialized metadata source supplies actual Tables while controlled runner
 * boundaries model absent or equivalent existing storage and capture DDL. Cases retain independent
 * width/default/index-order and transport-identity expectations; no physical engine, schema migration or
 * installed data operation is executed.
 */
describe('permission storage ORM UUID metadata', () => {
    const source = new PermissionMetadataSource({type: 'mysql', database: 'permission_metadata_only', entities});
    let tables: Table[];
    const statements: string[] = [];

    /**
     * Clone the actual prepared tables into the controlled existing-schema view used by migration compatibility
     * cases. Retain independent physical primary-key order, normalize ORM-generated UUID flags and supply
     * quoted literal default metadata as a real driver may return it. Return the fake metadata/query runner
     * plus captured DDL; unexpected queries throw, and no physical schema or installed record is changed.
     */
    function existingStorage() {

        // Keep cloned Table projections and independent primary-index ordinal evidence separate for later
        // compatibility variants.
        const existing = new Map(tables.map(table => [table.name, table.clone()]));
        const primary = new Map(tables.map(table => [table.name, table.primaryColumns.map(column => column.name)]));

        // Normalize only the cloned client-generated UUID flags to the physical metadata used by compatibility
        // inspection.
        for (const table of existing.values()) {
            for (const column of table.columns) {

                // UUIDs are generated by the ORM client, not a physical AUTO_INCREMENT column.
                if (column.generationStrategy === 'uuid') {
                    column.isGenerated = false;
                    column.generationStrategy = undefined;
                }
            }
        }

        // Loaded metadata may quote literal defaults, including a boolean's physical integer value.
        existing.get('permission_links')!.findColumnByName('revoked')!.default = "'0'";
        const runner = source.createQueryRunner();
        const ddl: string[] = [];

        // Expose only this controlled existing-schema projection while the real migration retains all compatibility
        // decisions.
        vi.spyOn(runner, 'getTable').mockImplementation(async name => existing.get(name));
        vi.spyOn(runner, 'query').mockImplementation(

            /**
             * Receive the real migration query text and bound parameters at this controlled existing-schema
             * seam. Capture CREATE/DROP text, answer supported table/engine/primary categories and empty
             * compatibility probes, and reject remaining query categories. Return fake metadata results only;
             * no statement is dispatched to a connection and no production migration decision is replaced.
             */
            async (sql, parameters) => {

                // Capture the real rendered DDL as text rather than sending it to the uninitialized driver.
                if (sql.startsWith('CREATE TABLE ') || sql.startsWith('DROP TABLE ')) {
                    ddl.push(sql);
                    return [];
                }

                // Derive table presence from the controlled existing-schema map, with no physical catalogue lookup.
                if (sql.includes('COUNT(*) as count')) return [{count: Array.isArray(parameters) && existing.has(parameters[0]) ? 1 : 0}];

                // Supply InnoDB only for requested tables present in the cloned metadata view.
                if (sql.includes('SELECT TABLE_NAME AS tableName, ENGINE AS engine')) {
                    const names: unknown[] = Array.isArray(parameters) ? parameters : [];
                    return names.flatMap(name => typeof name === 'string' && existing.has(name)
                        ? [{tableName: name, engine: 'InnoDB'}] : []);
                }

                // Return the independent original physical primary-index order, even if a case permutes loaded
                // Table.columns.
                if (sql.includes("INDEX_NAME = 'PRIMARY' ORDER BY SEQ_IN_INDEX")) {
                    return (Array.isArray(parameters) ? primary.get(parameters[0]) ?? [] : []).map(columnName => ({columnName}));
                }

                // Model the declared compatibility/alias probes as empty; unknown query categories still reject
                // below.
                if (sql.includes('information_schema.') || sql.includes('SELECT LOWER(id)') || sql.startsWith('SELECT 1 FROM ')) return [];
                throw new Error(`Unexpected migration metadata query: ${sql}`);
            });
        return {existing, primary, runner, ddl};
    }

    /**
     * Restore all observed metadata/query/connection methods after each permission metadata case. The shared
     * metadata source remains uninitialized and the current fixtures retain their explicit controlled runner
     * boundaries. This hook restores spies only; it neither connects, reverses a physical migration nor
     * releases every constructed runner object.
     */
    afterEach(() => vi.restoreAllMocks());

    /**
     * Prepare the real registry metadata once and require its source to remain uninitialized. Expose only the
     * actual Profile table through a controlled metadata seam, model all seven permission targets as absent and
     * capture the real frozen migration CREATE statements. Driver type/default metadata feeds the shared
     * migration SQL renderers; unsupported query categories reject, and finally restores both spies under the
     * unchanged thirty-second hook budget. No SQL reaches a connection.
     */
    beforeAll(async () => {

        // Build the shared actual registry metadata before capturing absent-target migration rendering.
        tables = await source.readTables();
        expect(source.isInitialized).toBe(false);
        const profiles = tables.find(table => table.name === 'profiles')!;
        const runner = source.createQueryRunner();

        // The actual migration uses driver type/default metadata to construct its frozen schema, then shared
        // migration SQL helpers render the captured CREATE text. Cases compare that text with driver full types.

        // Model only the real Profile table as present so the actual migration must render all seven missing
        // targets.
        const metadata = vi.spyOn(runner, 'getTable').mockImplementation(async name => name === 'profiles' ? profiles : undefined);
        const query = vi.spyOn(runner, 'query').mockImplementation(

            /**
             * Receive actual frozen migration query text while this hook models only the Profile table as
             * present. Capture CREATE statements, report absent target counts, return the explicit Profile
             * engine and empty admitted metadata/alias probes, then reject unknown queries. This controlled
             * transport preserves real schema construction and shared migration SQL rendering without executing
             * SQL or creating a physical table.
             */
            async (sql, parameters) => {

                // Capture the actual frozen CREATE definition for later independent type/default assertions.
                if (sql.startsWith('CREATE TABLE ')) {
                    statements.push(sql);
                    return [];
                }

                // Model every permission target as absent so the migration retains its actual creation path.
                if (sql.includes('COUNT(*) as count')) return [{count: 0}];

                // The actual Profile metadata has the sole modeled existing engine; every target remains absent.
                if (sql.includes('SELECT TABLE_NAME AS tableName, ENGINE AS engine')) {
                    const names: unknown[] = Array.isArray(parameters) ? parameters : [];
                    return names.flatMap(name => name === 'profiles' ? [{tableName: name, engine: 'InnoDB'}] : []);
                }

                // Model the declared compatibility/alias probes as empty; unknown query categories still reject
                // below.
                if (sql.includes('information_schema.') || sql.includes('SELECT LOWER(id)')) return [];
                throw new Error(`Unexpected migration metadata query: ${sql}`);
            });
        try {

            // Invoke the real frozen migration against these controlled boundaries and count its complete captured
            // CREATE set.
            await new AddPermissionStorage1793923200000().up(runner);
            expect(statements).toHaveLength(7);
        } finally {
            query.mockRestore();
            metadata.mockRestore();
        }
    }, 30_000);

    /**
     * Inspect actual permission class prototype inheritance rather than constructing persisted instances.
     * Require both numeric policy parents, the personal parent's exclusion of the Profile-owning base, UUID
     * Group/Link parents and tracking-only composite-key rows. The shared metadata source must still be
     * uninitialized; these observations establish inheritance contracts without a
     * database or generated identity.
     */
    it('retains permission identity and tracking inheritance without a database connection', () => {

        // Distinguish numeric policy identity from Profile-owning inheritance before inspecting the UUID and
        // composite-key families.
        expect(PermissionPersonalPolicy.prototype).toBeInstanceOf(NumericBase);
        expect(PermissionPersonalPolicy.prototype).not.toBeInstanceOf(NumericProfileBase);
        expect(PermissionAudiencePolicy.prototype).toBeInstanceOf(NumericBase);

        // Inspect generated UUID parents separately from tracking-only composite-key rows.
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
            ownerProfileId: '22222222-2222-4222-8222-222222222222', eventId: null, physicalCandidateId: reference.resourceId,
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
     * For the selected ordinary UUID relation column, inspect the actual registered Table column and installed
     * driver full type. Require nongenerated varchar(255) metadata and that exact NOT NULL type in the captured
     * frozen migration CREATE. The four explicit relation rows distinguish this ordinary property mapping from
     * generated UUID keys and inferred Profile identity width without a physical schema.
     */
    it.each([
        ['permission_group_members', 'group_id'],
        ['permission_group_members', 'profile_id'],
        ['permission_links', 'issuer_profile_id'],
        ['permission_link_pairs', 'link_id'],
    ])('keeps the ordinary UUID property mapping for %s.%s', (tableName, name) => {
        const column = tables.find(table => table.name === tableName)!.findColumnByName(name)!;
        expect(column.isGenerated).toBe(false);
        expect(source.driver.createFullType(column)).toBe('varchar(255)');
        const statement = statements.find(sql => sql.startsWith(`CREATE TABLE \`${tableName}\``))!;
        expect(statement).toContain(`\`${name}\` ${source.driver.createFullType(column)} NOT NULL`);
    });

    /**
     * Inspect the selected Group or Link actual generated UUID primary-key metadata. Require the UUID
     * generation strategy, explicit varchar(36) rendering and matching NOT NULL id column in the captured
     * migration CREATE. This metadata/rendering comparison generates no identifier and does not
     * execute a table creation.
     */
    it.each(['permission_groups', 'permission_links'])('keeps the generated UUID identity mapping for %s.id', tableName => {
        const column = tables.find(table => table.name === tableName)!.findColumnByName('id')!;
        expect(column.generationStrategy).toBe('uuid');
        expect(source.driver.createFullType(column)).toBe('varchar(36)');
        expect(statements.find(sql => sql.startsWith(`CREATE TABLE \`${tableName}\``)))
            .toContain(`\`id\` ${source.driver.createFullType(column)} NOT NULL`);
    });

    /**
     * Inspect the actual required personal-policy Profile reference and its migration-rendered captured
     * column. Require nongenerated nonnullable varchar(36), then separately retain the legacy administrator
     * Profile reference nullable distinction. The shared registry and captured DDL expose these existing
     * contracts without changing either entity or physical storage.
     */
    it('keeps the inferred personal-policy Profile reference at the referenced identity width', () => {
        const column = tables.find(table => table.name === 'permission_personal_policies')!.findColumnByName('profile_id')!;
        expect(column.isGenerated).toBe(false);
        expect(column.isNullable).toBe(false);
        expect(source.driver.createFullType(column)).toBe('varchar(36)');
        expect(statements.find(sql => sql.startsWith('CREATE TABLE `permission_personal_policies`')))
            .toContain(`\`profile_id\` ${source.driver.createFullType(column)} NOT NULL`);

        // Retain the deliberately optional legacy administrator Profile reference independently of the required new
        // policy reference.
        expect(source.getMetadata('entity_admin_assignments').findColumnWithDatabaseName('profile_id')!.isNullable).toBe(true);
    });

    /**
     * For the selected personal, audience or Group policy parent, inspect each actual
     * canonical/layout/Allow/Deny column. Require all four atomic policy fields nonnullable and without
     * defaults, with literal JSON for canonical storage and the installed driver type for the remaining
     * captured columns. The case verifies required explicit writer data in metadata/DDL text; it performs no
     * policy write or live migration.
     */
    it.each(['permission_personal_policies', 'permission_audience_policies', 'permission_groups'])
    ('requires every atomic policy field without inventing field defaults in %s', tableName => {
        const table = tables.find(table => table.name === tableName)!;
        const statement = statements.find(sql => sql.startsWith(`CREATE TABLE \`${tableName}\``))!;
        for (const name of ['policy_json', 'policy_layout', 'policy_allow', 'policy_deny']) {
            const column = table.findColumnByName(name)!;
            expect(column.isNullable).toBe(false);
            expect(column.default).toBeUndefined();
            const type = name === 'policy_json' ? 'JSON' : source.driver.createFullType(column);
            expect(statement).toContain(`\`${name}\` ${type} NOT NULL`);
        }
    });

    /**
     * Clone the real equivalent Tables into the controlled existing-schema fixture and retain the ordinary UUID
     * column omitted length. Run the actual additive migration path and require no captured DDL, then its
     * strict empty-schema reversal and require seven captured DROP statements. Driver-default length
     * compatibility and reversal rendering are exercised through fake metadata/query boundaries, with
     * no physical table removed.
     */
    it('accepts omitted default lengths during both bootstrap and unused rollback inspection', async () => {
        const fixture = existingStorage();
        expect(fixture.existing.get('permission_group_members')!.findColumnByName('group_id')!.length).toBe('');
        await new AddPermissionStorage1793923200000().up(fixture.runner);
        expect(fixture.ddl).toEqual([]);

        // Exercise only controlled empty-schema reversal after additive compatibility has produced no DDL.
        await new AddPermissionStorage1793923200000().down(fixture.runner);
        expect(fixture.ddl).toHaveLength(7);
        expect(fixture.ddl.every(sql => sql.startsWith('DROP TABLE '))).toBe(true);
    });

    /**
     * Change only the ordinary group-member Group reference length to the selected explicit incompatible width.
     * Require the actual migration to identify that precise incompatible column and capture no DDL. The valid
     * cloned surrounding metadata isolates width admission; no installed schema or reference is altered.
     */
    it.each(['36', '512'])('refuses a different ordinary UUID physical width %s before DDL', async length => {
        const fixture = existingStorage();
        fixture.existing.get('permission_group_members')!.findColumnByName('group_id')!.length = length;
        await expect(new AddPermissionStorage1793923200000().up(fixture.runner))
            .rejects.toThrow('Incompatible existing permission column permission_group_members.group_id');
        expect(fixture.ddl).toEqual([]);
    });

    /**
     * Change only the cloned ordinary UUID Group reference from varchar to char while keeping length 255.
     * Require the precise column incompatibility before any captured DDL, retaining native type identity rather
     * than treating equal widths as equivalence. This controlled metadata change executes no ALTER, physical
     * migration or data conversion.
     */
    it('keeps CHAR and VARCHAR distinct even when their effective lengths match', async () => {
        const fixture = existingStorage();
        const column = fixture.existing.get('permission_group_members')!.findColumnByName('group_id')!;
        column.type = 'char';
        column.length = '255';
        await expect(new AddPermissionStorage1793923200000().up(fixture.runner))
            .rejects.toThrow('Incompatible existing permission column permission_group_members.group_id');
        expect(fixture.ddl).toEqual([]);
    });

    /**
     * Supply either canonical decimal strings or their quoted integer literal forms for remaining_uses and
     * revoked defaults. Require the actual migration to accept this equivalent existing schema without emitting
     * captured DDL. Only literal metadata normalization is exercised; the fixture changes no finite-use state
     * or installed column default.
     */
    it.each([['1', '0'], ["'1'", "'0'"]])
    ('accepts equivalent literal default metadata %j and %j', async (remaining, revoked) => {
        const fixture = existingStorage();
        fixture.existing.get('permission_links')!.findColumnByName('remaining_uses')!.default = remaining;
        fixture.existing.get('permission_links')!.findColumnByName('revoked')!.default = revoked;
        await new AddPermissionStorage1793923200000().up(fixture.runner);
        expect(fixture.ddl).toEqual([]);
    });

    /**
     * Replace only the cloned remaining_uses default with the selected changed, noncanonical, expression-like,
     * nested-quoted or absent value. Require the exact remaining_uses incompatibility and no captured DDL from
     * the real migration preflight. The literal refusal matrix does not evaluate submitted SQL or
     * modify any actual link budget.
     */
    it.each(['0', "'01'", "'1.0'", "'1 + 0'", "''1''", undefined])
    ('refuses changed or unsupported finite-use defaults %j before DDL', async value => {
        const fixture = existingStorage();
        fixture.existing.get('permission_links')!.findColumnByName('remaining_uses')!.default = value;
        await expect(new AddPermissionStorage1793923200000().up(fixture.runner))
            .rejects.toThrow('Incompatible existing permission column permission_links.remaining_uses');
        expect(fixture.ddl).toEqual([]);
    });

    /**
     * Replace the cloned revoked default with quoted integer 1 while keeping the equivalent surrounding schema.
     * Require the precise revocation-column incompatibility and no captured DDL despite syntactically valid
     * literal quoting. Literal normalization must not erase a real default-value change
     * or mutate a stored link.
     */
    it('refuses changing the revocation default even when it has literal quote syntax', async () => {
        const fixture = existingStorage();
        fixture.existing.get('permission_links')!.findColumnByName('revoked')!.default = "'1'";
        await expect(new AddPermissionStorage1793923200000().up(fixture.runner))
            .rejects.toThrow('Incompatible existing permission column permission_links.revoked');
        expect(fixture.ddl).toEqual([]);
    });

    /**
     * Replace only the cloned Group created_at default with quoted CURRENT_TIMESTAMP(6) text. Require the
     * precise tracking-column incompatibility and no captured DDL because quoted text differs from the
     * timestamp expression. The migration inspects metadata without evaluating that expression or
     * rewriting any tracking value.
     */
    it('keeps quoted text distinct from a timestamp default expression', async () => {
        const fixture = existingStorage();
        fixture.existing.get('permission_groups')!.findColumnByName('created_at')!.default = "'CURRENT_TIMESTAMP(6)'";
        await expect(new AddPermissionStorage1793923200000().up(fixture.runner))
            .rejects.toThrow('Incompatible existing permission column permission_groups.created_at');
        expect(fixture.ddl).toEqual([]);
    });

    /**
     * Reverse only the loaded acceptance/link-pair Table column arrays while retaining the separate original
     * physical primary-index ordinal evidence. Require additive preflight to capture no DDL and strict empty
     * reversal to capture seven statements. This protects independence from Table.columns order without
     * accepting a changed physical composite key or dropping real tables.
     */
    it('accepts permuted loaded columns while retaining the physical resource-first primary key', async () => {
        const fixture = existingStorage();
        fixture.existing.get('permission_acceptances')!.columns.reverse();
        fixture.existing.get('permission_link_pairs')!.columns.reverse();

        // Keep the actual physical primary order unchanged while testing arbitrary loaded-column array order.
        const migration = new AddPermissionStorage1793923200000();
        await migration.up(fixture.runner);
        expect(fixture.ddl).toEqual([]);
        await migration.down(fixture.runner);
        expect(fixture.ddl).toHaveLength(7);
    });

    /**
     * Keep the actual acceptance primary-column set but replace the controlled physical ordinal evidence with a
     * capability-first order. Require the precise permission_acceptances table incompatibility before any
     * captured DDL. Matching key members alone cannot satisfy the frozen resource-first index contract;
     * no real index is changed.
     */
    it('refuses a permuted physical primary index even when its components are unchanged', async () => {
        const fixture = existingStorage();
        fixture.primary.set('permission_acceptances', ['capability', 'resource_id', 'resource_type', 'responsibility']);
        await expect(new AddPermissionStorage1793923200000().up(fixture.runner))
            .rejects.toThrow('Incompatible existing permission table permission_acceptances');
        expect(fixture.ddl).toEqual([]);
    });

    /**
     * For the selected variant, remove capability or add created_at in both cloned primary flags and separate
     * physical ordinal evidence. Require the exact permission_acceptances table incompatibility and no captured
     * DDL from the actual preflight. Both malformed variants keep other schema facts intact and never alter a
     * physical key or data row.
     */
    it.each(['missing', 'additional'] as const)('refuses an %s primary component before DDL', async kind => {
        const fixture = existingStorage();
        const table = fixture.existing.get('permission_acceptances')!;

        // Make the selected primary-component defect agree in both ORM flags and independent physical index
        // evidence.
        if (kind === 'missing') {
            table.findColumnByName('capability')!.isPrimary = false;
            fixture.primary.set(table.name, ['resource_type', 'resource_id', 'responsibility']);
        } else {
            table.findColumnByName('created_at')!.isPrimary = true;
            fixture.primary.get(table.name)!.push('created_at');
        }
        await expect(new AddPermissionStorage1793923200000().up(fixture.runner))
            .rejects.toThrow('Incompatible existing permission table permission_acceptances');
        expect(fixture.ddl).toEqual([]);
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
