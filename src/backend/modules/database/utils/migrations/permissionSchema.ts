/**
 * Supplies the common frozen receiving-schema contract for the permission storage, Session
 * confirmation and permission conversion migrations. These checks inspect native metadata without
 * importing live ORM entities, changing schema or granting permission authority.
 */

import type {QueryRunner} from 'typeorm';
import {Table, TableColumn, TableForeignKey, TableIndex} from 'typeorm';
import type {MigrationCheckRow} from '../../../../../types/server/MigrationTypes';
import {migrationReferenceHasOrphans, sameMigrationForeignKey} from './references';
import {getMigrationChecks, getMigrationPrimaryColumns, getMigrationTableEngines, migrationIndexesHavePrefixes, tableExists} from './metadata';
import {getMigrationColumnEncoding, getMigrationColumnStorage, migrationColumnDefault, migrationColumnLength, migrationReferenceColumn} from './columns';

/** Frozen canonical UUID storage used by the UUID conversion and permission tables. */
export const UUID_MIGRATION_STORAGE = Object.freeze({type: 'varchar', length: '36', charset: 'ascii', collation: 'ascii_general_ci'});

export const PERMISSION_STORAGE_TABLES = [
    'permission_personal_policies', 'permission_audience_policies',
    'permission_groups', 'permission_group_members',
    'permission_acceptances', 'permission_links', 'permission_link_pairs',
] as const;

/** Exact names of the two original permission stores, in migration retirement order. */
export const PREDECESSOR_PERMISSION_TABLES = Object.freeze({audience: 'entity_permissions', personal: 'entity_admin_assignments'});

/**
 * Select the historical permission steps only when both original tables exist.
 * When both are absent, require the synchronized receiving schema. An unexplained partial pair
 * or missing receiving schema refuses before either historical migration can write. Rows in the
 * synchronized schema belong to the existing migration's own preservation checks.
 */
export async function hasPredecessorPermissionTables(runner: QueryRunner): Promise<boolean> {
    const predecessorTables = Object.values(PREDECESSOR_PERMISSION_TABLES);
    const predecessor = await getMigrationTableEngines(runner, predecessorTables);
    if (predecessor.length === predecessorTables.length
        && predecessorTables.every(table => predecessor.some(row => row.tableName === table && row.engine))) return true;
    if (predecessor.length) throw new Error('Permission migration requires both predecessor tables or a verified synchronized schema');

    // Current synchronization supplies the receiving permission storage and private Session field together.
    const receiving = await getMigrationTableEngines(runner, PERMISSION_STORAGE_TABLES);
    if (receiving.length !== PERMISSION_STORAGE_TABLES.length || PERMISSION_STORAGE_TABLES.some(table =>
        !receiving.some(row => row.tableName === table && row.engine?.toLowerCase() === 'innodb'))
        || !await hasExactConfirmationColumn(runner)) {
        throw new Error('Permission migration requires both predecessor tables or a verified synchronized schema');
    }
    const checks = await getMigrationChecks(runner, PERMISSION_STORAGE_TABLES, 'synchronized permission prerequisites');
    const definitions = await frozenPermissionStorageSchema(runner, await runner.getTable('profiles'));
    for (const definition of definitions) {
        const table = await runner.getTable(definition.name);
        if (!table || table.columns.length !== definition.columns.length || table.foreignKeys.length !== definition.foreignKeys.length) {
            throw new Error('Permission migration requires both predecessor tables or a verified synchronized schema');
        }
        await inspectFrozenPermissionStorageTable(runner, definition, checks, table);
    }
    return false;
}

/**
 * Check the supplied index names on tableName for physical prefix lengths using the migration runner.
 * TypeORM's index projection omits those lengths, so the shared information-schema reader supplies the
 * missing evidence. Any detected prefix throws before a narrowed index can count as complete identity;
 * this helper changes no index and does not infer uniqueness from a TypeScript declaration.
 */
async function assertFullLengthIndexes(runner: QueryRunner, tableName: string, indexes: readonly string[]): Promise<void> {
    if (await migrationIndexesHavePrefixes(runner, tableName, indexes)) {
        throw new Error(`Unsupported permission index prefix on ${tableName}`);
    }
}

/**
 * Build the frozen permission table definitions after validating the runner's actual profiles.id key.
 * Require the preflighted canonical Profile identity and full-length primary indexing, then derive compatible
 * references and the frozen ordinary-string UUID shape shared by both supported database engines.
 * Return fresh Table metadata in dependency order without importing live entities/catalogues or issuing target DDL.
 */
export async function frozenPermissionStorageSchema(runner: QueryRunner, profiles: Table | undefined): Promise<Table[]> {

    // Existing native/text Profile keys were admitted by conversion preflight; every new FK uses its projected target.
    // Event identity is not mirrored here: optional selection belongs directly to its actual resource.
    const profileId = profiles?.findColumnByName('id');
    if (!profileId) throw new Error('Permission storage requires profiles.id');
    const engines = await getMigrationTableEngines(runner, ['profiles']);
    if (engines.length !== 1 || engines[0].engine?.toLowerCase() !== 'innodb'
        || profiles!.primaryColumns.length !== 1 || !profileId.isPrimary || profileId.asExpression
        || profileId.type !== 'varchar' || profileId.length !== '36' || profileId.charset !== 'ascii' || profileId.collation !== 'ascii_general_ci') {
        throw new Error('Unsupported permission Profile identity key, storage or table engine');
    }
    await assertFullLengthIndexes(runner, 'profiles', ['PRIMARY']);

    // Whole-graph admission already proves physical Profile integrity and case-equivalent uniqueness.
    // Frozen creation now uses the same target as the admitted existing-table conversion on both engines.

    /**
     * Build one frozen UUID column named by the caller with its optional primary-key role.
     * Use the same ASCII text definition for generated, scalar and reference identities without introducing a
     * database default or a generation hook. Return metadata only; runtime generation remains with TypeORM callers.
     */
    function uuidColumn(name: string, primary = false): TableColumn {

        // Application generation changes no physical default or server generation ownership.
        return new TableColumn({...UUID_MIGRATION_STORAGE, name, isPrimary: primary});
    }

    /**
     * Build the policy row's historical auto-increment integer primary-key metadata.
     * There are no arguments and each call returns a fresh column named id; policy subject uniqueness is
     * separately represented by resource/subject indexes. This helper creates no row or numeric identity
     * and performs no database read or schema mutation.
     */
    function numericId(): TableColumn {
        return new TableColumn({name: 'id', type: 'int', isPrimary: true, isGenerated: true, generationStrategy: 'increment'});
    }

    /**
     * Build resource_type/resource_id metadata, optionally participating in the containing table's primary key.
     * Retain the frozen open varchar kind and canonical text UUID rather than a finite current-host enum
     * or polymorphic target FK. Return fresh columns only; runtime resource validity and relationship
     * checks remain with actual source/feature owners, not this schema-construction helper.
     */
    function resourceColumns(primary = false): TableColumn[] {

        // This open physical kind uses the application-wide runtime owner, not a frozen current-host enum.
        return [new TableColumn({name: 'resource_type', type: 'varchar', length: '32', isPrimary: primary}),
            uuidColumn('resource_id', primary)];
    }

    /**
     * Build the frozen created_at/updated_at microsecond tracking columns for one owned table.
     * Retain CURRENT_TIMESTAMP(6) defaults and the updated timestamp's automatic-update expression rather
     * than importing a live tracked base. Return fresh metadata without sampling time, setting existing
     * row timestamps or executing a policy write.
     */
    function trackingColumns(): TableColumn[] {

        // Freeze the existing TrackedBase physical columns; live entities reuse that owner directly.
        return [new TableColumn({name: 'created_at', type: 'timestamp', precision: 6, default: 'CURRENT_TIMESTAMP(6)'}),
            new TableColumn({name: 'updated_at', type: 'timestamp', precision: 6, default: 'CURRENT_TIMESTAMP(6)',
                onUpdate: 'CURRENT_TIMESTAMP(6)'})];
    }

    /**
     * Build exact binary capability/responsibility primary-key columns for one fixed-pair owner.
     * Freeze the reviewed 96/24 Unicode-point capacities at four UTF-8 bytes per point, represented as
     * varbinary lengths 384/96. These definitions neither validate encoded values nor allocate catalogue
     * positions; actual runtime pair admission/encoding remains outside the historical migration helper.
     */
    function pairColumns(): TableColumn[] {

        // Freeze the approved 96/24 code-point limits at four UTF-8 bytes per point.
        return [new TableColumn({name: 'capability', type: 'varbinary', length: '384', isPrimary: true}),
            new TableColumn({name: 'responsibility', type: 'varbinary', length: '96', isPrimary: true})];
    }

    /**
     * Build required inline canonical/layout/Allow/Deny storage for one policy family.
     * Return JSON canonical data, the stable-layout text field and both longblob vector columns as fresh
     * metadata, with no nullable fallback or second policy authority. No JSON is parsed and no vector is
     * compiled here; runtime writers/readers own the actual data and format validation.
     */
    function policyColumns(): TableColumn[] {

        // Keep the semantic JSON type; inspection accepts its native or checked-text metadata.
        return [new TableColumn({name: 'policy_json', type: 'json'}),
            new TableColumn({name: 'policy_layout', type: 'varchar', length: '64'}),
            new TableColumn({name: 'policy_allow', type: 'longblob'}),
            new TableColumn({name: 'policy_deny', type: 'longblob'})];
    }

    /**
     * Build named ordered index metadata from the supplied column list and optional uniqueness flag.
     * Return a fresh TableIndex retaining caller order/default nonuniqueness; the surrounding schema
     * inspector later checks actual physical names, columns and prefix lengths. This helper executes no
     * index statement and cannot establish that existing rows satisfy a proposed unique key.
     */
    function index(name: string, columns: string[], unique = false): TableIndex {
        return new TableIndex({name, columnNames: columns, isUnique: unique});
    }

    /**
     * Build one named single-column reference from column to the supplied table's id.
     * Freeze CASCADE for both delete/update actions and return fresh TableForeignKey metadata; callers
     * choose the actual historical owner/parent relation. The helper performs no orphan check, grants no
     * authority and does not create the constraint until the enclosing admitted DDL phase.
     */
    function foreignKey(name: string, column: string, table: string): TableForeignKey {
        return new TableForeignKey({name, columnNames: [column], referencedTableName: table,
            referencedColumnNames: ['id'], onDelete: 'CASCADE', onUpdate: 'CASCADE'});
    }

    /**
     * Build a fixed-pair child table from the supplied owner column, parent table and constraint name.
     * Combine frozen tracking and binary pair fields so the owner precedes pair components in primary-key
     * order, then attach its declared cascading parent FK. Return Table metadata only; no pair is selected,
     * policy is compiled or stored row is read by this construction helper.
     */
    function pairTable(name: string, owner: TableColumn, ownerTable: string, constraint: string): Table {

        // Owner-first primary keys match their containing-record reads/deletes, independent of tracking order.
        return new Table({name, columns: [owner, ...pairColumns(), ...trackingColumns()],
            foreignKeys: [foreignKey(constraint, owner.name, ownerTable)]});
    }

    // This explicit UUID property differs from the inferred personal-policy Profile join.
    // Retain the actual referenced encoding, including historical CHAR Profile identities.
    const memberProfile = migrationReferenceColumn(profileId, 'profile_id');
    memberProfile.isPrimary = true;

    return [
        new Table({name: 'permission_personal_policies', columns: [numericId(), ...resourceColumns(),
            new TableColumn({name: 'created_by', type: 'int', isNullable: true}), migrationReferenceColumn(profileId, 'profile_id'),
            ...trackingColumns(), ...policyColumns()],
        indices: [index('uk_permission_personal_subject', ['resource_type', 'resource_id', 'profile_id'], true)],
        foreignKeys: [foreignKey('fk_permission_personal_profile', 'profile_id', 'profiles')]}),
        new Table({name: 'permission_audience_policies', columns: [numericId(), ...resourceColumns(),
            new TableColumn({name: 'audience', type: 'enum', enum: ['everyone', 'profile', 'guest', 'fullAccount', 'participant']}),
            ...trackingColumns(), ...policyColumns()],
        indices: [index('uk_permission_audience_subject', ['resource_type', 'resource_id', 'audience'], true)]}),
        new Table({name: 'permission_groups', columns: [uuidColumn('id', true), ...resourceColumns(),
            new TableColumn({name: 'name', type: 'varchar', length: '255'}), ...trackingColumns(), ...policyColumns()],
        indices: [index('idx_permission_group_resource', ['resource_type', 'resource_id'])]}),
        new Table({name: 'permission_group_members', columns: [uuidColumn('group_id', true), memberProfile, ...trackingColumns()],
        indices: [index('idx_permission_group_member_profile', ['profile_id'])], foreignKeys: [
            foreignKey('fk_permission_member_group', 'group_id', 'permission_groups'),
            foreignKey('fk_permission_member_profile', 'profile_id', 'profiles')]}),
        new Table({name: 'permission_acceptances', columns: [...resourceColumns(true), ...pairColumns(), ...trackingColumns()]}),
        new Table({name: 'permission_links', columns: [uuidColumn('id', true), ...resourceColumns(),
            new TableColumn({name: 'token', type: 'varchar', length: '64', charset: 'utf8mb4', collation: 'utf8mb4_bin'}),
            uuidColumn('issuer_profile_id'),
            new TableColumn({name: 'remaining_uses', type: 'int', unsigned: true, isNullable: true, default: '1'}),
            new TableColumn({name: 'expires_at', type: 'datetime', isNullable: true}),
            new TableColumn({name: 'revoked', type: 'tinyint', default: '0'}), ...trackingColumns()], indices: [
            index('uk_permission_link_token', ['token'], true), index('idx_permission_link_resource', ['resource_type', 'resource_id'])]}),
        pairTable('permission_link_pairs', uuidColumn('link_id', true), 'permission_links', 'fk_permission_pair_link'),
    ];
}

/**
 * Validate an existing target table against expected frozen metadata on the supplied runner.
 * An absent table returns; otherwise check engine, physical primary order, owned columns/indexes/FKs,
 * full-length identity and resolved references, permitting only compatible additive structure.
 * Unsupported identity, uniqueness, lifetime or rows throw without DDL; reversal separately refuses before reads.
 */
export async function inspectFrozenPermissionStorageTable(runner: QueryRunner, expected: Table,
    checks: readonly MigrationCheckRow[], projected?: Table): Promise<void> {
    const actual = projected ?? await runner.getTable(expected.name);
    if (!actual) return;
    const primary = expected.primaryColumns.map(column => column.name);
    const actualPrimary = actual.primaryColumns.map(column => column.name);
    const engines = await getMigrationTableEngines(runner, [expected.name]);
    if (engines[0]?.engine?.toLowerCase() !== 'innodb'
        || actualPrimary.length !== primary.length || primary.some(name => !actualPrimary.includes(name))) {
        throw new Error(`Incompatible existing permission table ${expected.name}`);
    }

    // Loaded Table.columns has no ordering guarantee. Only index ordinals prove
    // the resource/owner-first physical key required by the frozen storage model.
    const physicalPrimary = await getMigrationPrimaryColumns(runner, expected.name);
    if (physicalPrimary.length !== primary.length || physicalPrimary.some((column, index) => column !== primary[index])) {
        throw new Error(`Incompatible existing permission table ${expected.name}`);
    }

    // Owned columns cannot change identity, current state, tracking or required reference interpretation.
    // A later nullable description column is not grounds to reject current-schema bootstrap.
    for (const column of expected.columns) {
        const found = actual.findColumnByName(column.name);
        const encoding = column.charset || column.collation ? await getMigrationColumnEncoding(runner, expected.name, column.name) : undefined;
        const sameEnum = !column.enum || column.enum.every(value => found?.enum?.includes(value));
        const sameType = found?.type === column.type || column.type === 'json' && found?.type === 'longtext'
            && found.collation === 'utf8mb4_bin' && checks.some(check => check.tableName === expected.name
                && check.clause.replace(/[`\s]/g, '').toLowerCase() === 'json_valid(policy_json)');
        if (!found || !sameType || migrationColumnLength(runner, found) !== migrationColumnLength(runner, column) || found.precision !== column.precision
            || found.isNullable !== column.isNullable || found.isPrimary !== column.isPrimary
            || found.unsigned !== column.unsigned || migrationColumnDefault(found) !== migrationColumnDefault(column) || !sameEnum
            || column.charset && (found.charset ?? encoding?.characterSet) !== column.charset
            || column.collation && (found.collation ?? encoding?.collation) !== column.collation || found.asExpression
            || found.isGenerated !== column.isGenerated || found.onUpdate !== column.onUpdate) {
            throw new Error(`Incompatible existing permission column ${expected.name}.${column.name}`);
        }
    }
    for (const index of expected.indices) {
        const found = actual.indices.find(candidate => candidate.name === index.name);
        if (!found || found.isUnique !== index.isUnique || found.columnNames.join() !== index.columnNames.join()
            || Boolean(found.isFulltext) !== Boolean(index.isFulltext) || Boolean(found.isSpatial) !== Boolean(index.isSpatial)) {
            throw new Error(`Incompatible permission index ${expected.name}.${index.name}`);
        }
    }

    // A future-only column may have its own FK. A dependency on an owned column
    // changes this schema's identity contract; a new delete cascade changes the
    // whole owned row's lifetime even through a future-only column (for example,
    // a second creator FK). Neither is a harmless additive bootstrap extension.
    const ownedColumns = new Set(expected.columns.map(column => column.name));
    const ownedUniqueIndexes = actual.indices.filter(index => index.isUnique && index.columnNames.some(column => ownedColumns.has(column)));
    if (actual.foreignKeys.some(key => (key.columnNames.some(column => ownedColumns.has(column)) || key.onDelete === 'CASCADE')
        && !expected.foreignKeys.some(reference => sameMigrationForeignKey(key, reference)))) {
        throw new Error(`Unexpected permission identity or lifetime reference on ${expected.name}`);
    }

    // A query index is additive; new uniqueness on owned values can couple
    // independent resources or creators. Including a complete frozen unique key
    // is redundant and cannot make an otherwise valid owned row collide.
    const uniqueKeys = [expected.primaryColumns.map(column => column.name),
        ...expected.indices.filter(index => index.isUnique).map(index => index.columnNames)];
    if (ownedUniqueIndexes.some(index => !uniqueKeys.some(key => key.every(column => index.columnNames.includes(column))))) {
        throw new Error(`Unexpected permission uniqueness on owned columns of ${expected.name}`);
    }

    // Required query indexes must retain their full encoding too. Extra unique
    // indexes cannot claim redundant identity using only a prefix of that key.
    const fullLengthIndexes = new Set(['PRIMARY', ...expected.indices.map(index => index.name!),
        ...ownedUniqueIndexes.map(index => index.name!)]);
    await assertFullLengthIndexes(runner, expected.name, [...fullLengthIndexes]);

    for (const foreignKey of expected.foreignKeys) {
        const found = actual.foreignKeys.find(candidate => candidate.name === foreignKey.name
            || candidate.columnNames.join() === foreignKey.columnNames.join());
        if (!found || !sameMigrationForeignKey(found, foreignKey)) {
            throw new Error(`Incompatible permission reference ${expected.name}.${foreignKey.name}`);
        }

        // A constraint installed while checks were disabled does not prove that current rows resolve.
        const targetExists = await tableExists(runner, foreignKey.referencedTableName);
        const column = foreignKey.columnNames[0]!;
        if (await migrationReferenceHasOrphans(runner, expected.name, column, foreignKey.referencedTableName, 'id', targetExists)) {
            throw new Error(`Unresolved permission reference ${expected.name}.${column}`);
        }
    }
}

export const sessionTable = 'session';
export const confirmationColumn = 'permission_link_confirmation';

/**
 * Admit an exact nullable, default-free confirmation field with no independent key or
 * constraint on it. Return false if absent, and refuse drift before altering the table.
 */
export async function hasExactConfirmationColumn(queryRunner: QueryRunner): Promise<boolean> {
    const storage = await getMigrationColumnStorage(queryRunner, sessionTable, confirmationColumn);
    if (!storage) return false;

    // Engines report a missing nullable default as SQL NULL or its unquoted spelling.
    if (storage.columnType !== 'varchar(64)' || storage.characterSet !== 'utf8mb4' || storage.collation !== 'utf8mb4_bin'
        || !storage.isNullable || storage.extra.trim() !== '' || storage.defaultValue !== null && storage.defaultValue !== 'NULL') {
        throw new Error('Incompatible Session Permission Link confirmation column');
    }

    // An exact scalar on the Session is the only selected state. Dropping a key or
    // dependent constraint would silently discard a different schema responsibility.
    const table = await queryRunner.getTable(sessionTable);
    const column = table?.findColumnByName(confirmationColumn);
    const keys = [...table?.indices ?? [], ...table?.uniques ?? [], ...table?.foreignKeys ?? []];
    const checks = await getMigrationChecks(queryRunner, [sessionTable], 'Permission Link confirmation');
    if (!column || column.isPrimary || column.isUnique || column.comment
        || keys.some(key => key.columnNames.includes(confirmationColumn))
        || checks.some(check => /\bpermission_link_confirmation\b/iu.test(check.clause))) {
        throw new Error('Incompatible Session Permission Link confirmation dependencies');
    }
    return true;
}

