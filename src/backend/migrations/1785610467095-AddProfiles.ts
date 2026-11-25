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
 * Migrates historical User/Guest resource identity to shared Profiles across lists, Events, Activity and Surveys.
 * It validates actual account/Profile storage, unambiguous ownership and projected references before creating
 * missing default Profiles, moving five root owners and replacing legacy relation columns. The same frozen
 * transition owns administrator identity conversion, Activity role labels/audit spelling and Survey labels.
 * Preflight rejects lost provenance, conflicting temporary values, unsupported conversions, write triggers
 * and projected duplicate keys before FK checks change. Reversal is admitted only for empty affected payloads.
 * TypeORM invokes this historical schema/data operation through the settings-aware workflow; it neither
 * authenticates a current actor nor borrows live entity definitions or later permission conversion semantics.
 */

import type {UserOrGuestKey} from '../../types/shared/UtilityTypes';
import {MigrationInterface, QueryRunner} from 'typeorm';
import {
    addColumnIfNotExists, createConstraintIfNotExists, createIndexIfNotExists, createUniqueIndexIfNotExists,
    dropColumnIfExists, dropFkConstraintIfExists, dropIndexIfExists
} from '../modules/database/utils/migrations/schemaCommands';
import {columnExists, migrationIndexMatches, tableExists} from '../modules/database/utils/migrations/metadata';
import {getMigrationColumnStorage, sameMigrationColumnStorage} from '../modules/database/utils/migrations/columns';
import {hasPredecessorPermissionTables} from '../modules/database/utils/migrations/permissionSchema';
import {
    prepareMigrationReferences, applyMigrationReferences, assertMigrationColumnCanBeRetired,
    assertMigrationForeignKeyNameAvailable
} from '../modules/database/utils/migrations/references';
import type {MigrationColumnStorage, ForeignKeyDef, IndexDef, RelationMapping, ProfileOwnershipMigrationPlan, ProfileMigrationObjectName, ProfileMigrationTextEncoding, ProfileMigrationColumnPrecision} from '../../types/server/MigrationTypes';

/**
 * Owns the complete historical Profile introduction and its dependent cross-feature relation transition.
 * The supplied migration runner carries metadata reads, explicit SQL and shared physical-reference guards;
 * local helpers separate read-only admission, account-to-Profile projection and ordered mutation. Existing
 * Profile owners retain their identities, numeric User owners require proven mappings, and audit backfills
 * retain saved automatic-update timestamps. Stable inventories and empty-payload reversal preserve the
 * recorded schema generation; FK checking is restored in finally without promising rollback of MariaDB DDL.
 */
export class AddProfiles1785610467095 implements MigrationInterface {
    name = 'AddProfiles1785610467095';

    /**
     * Quote one caller-owned schema identifier by doubling embedded backticks.
     * Return a complete quoted name suitable for the migration's internally composed SQL; this accepts no
     * executable fragment outside that quoted identity. The helper checks neither schema existence nor
     * permission to access a table, and performs no database read or mutation.
     */
    private identifier(value: string): string {
        return `\`${value.replaceAll('`', '``')}\``;
    }

    /**
     * Execute the supplied trusted loss-probe SQL and bound parameters through queryRunner.
     * Any returned row raises a Profile migration refusal with the supplied reason, withholding selected
     * record values from that diagnostic. An empty result completes without mutation; native query errors
     * propagate, and callers own the probe's scope and the meaning of its independently chosen loss condition.
     */
    private async refuseRows(queryRunner: QueryRunner, sql: string, reason: string, parameters: unknown[] = []): Promise<void> {
        if ((await queryRunner.query(sql, parameters)).length) throw new Error(`Profile migration refused: ${reason}`);
    }

    /**
     * Report whether a present legacy table/column has at least one nonnull stored value.
     * Use queryRunner and shared column existence inspection before a bounded presence query; an absent
     * column returns false rather than being selected. This distinguishes unused schema from retained
     * reference evidence, without returning private values or swallowing metadata/query failures.
     */
    private async populated(queryRunner: QueryRunner, table: string, column: string): Promise<boolean> {
        if (!await columnExists(queryRunner, table, column)) return false;
        return (await queryRunner.query(`SELECT 1 FROM ${this.identifier(table)} WHERE ${this.identifier(column)} IS NOT NULL LIMIT 1`)).length > 0;
    }

    /**
     * Build a SQL assignment suffix preserving the table's actual automatic-update timestamp columns.
     * Read those columns through queryRunner, optionally qualify them with the trusted caller alias and
     * omit names already explicitly assigned. Return comma-prefixed self-assignments, or an empty string,
     * so a later backfill retains saved audit time; this helper itself issues no UPDATE and errors propagate.
     */
    private async timestampAssignments(queryRunner: QueryRunner, table: string, alias = '', assigned: string[] = []): Promise<string> {

        // Explicit self-assignment prevents MariaDB ON UPDATE from replacing historical audit time.
        const columns: ProfileMigrationObjectName[] = await queryRunner.query(`SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND LOWER(EXTRA) LIKE '%on update%'`, [table]);
        const prefix = alias ? `${alias}.` : '';
        return columns.filter(column => !assigned.includes(column.name))
            .map(column => `, ${prefix}${this.identifier(column.name)} = ${prefix}${this.identifier(column.name)}`).join('');
    }

    /**
     * Read the actual table charset/collation used by this migration's authored text definitions.
     * Use queryRunner metadata; only profiles with allowCreation=true may fall back to the selected schema's
     * defaults when the table is absent. Return that encoding projection or reject missing evidence, without
     * choosing a new collation, converting text or claiming a not-yet-created table has installed metadata.
     */
    private async tableCharacterStorage(queryRunner: QueryRunner, table: string, allowCreation = false) {
        const [existing] = await queryRunner.query(`SELECT t.TABLE_COLLATION AS collation, c.CHARACTER_SET_NAME AS charset
            FROM information_schema.TABLES t JOIN information_schema.COLLATIONS c ON c.COLLATION_NAME = t.TABLE_COLLATION
            WHERE t.TABLE_SCHEMA = DATABASE() AND t.TABLE_NAME = ?`, [table]);
        if (existing) return existing as ProfileMigrationTextEncoding;

        // Only a not-yet-created profiles table inherits DATABASE defaults.
        if (allowCreation && table === 'profiles') {
            const [defaults] = await queryRunner.query(`SELECT DEFAULT_CHARACTER_SET_NAME AS charset, DEFAULT_COLLATION_NAME AS collation
                FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = DATABASE()`);
            if (defaults) return defaults as ProfileMigrationTextEncoding;
        }
        throw new Error(`Profile migration refused: missing ${table} character storage`);
    }

    /**
     * Validate a populated legacy User/Guest reference and return its projected Profile-identity SQL expression.
     * The supplied account branch selects the real parent table; queryRunner/shared guards prove compatible
     * storage/resolving rows and reject multiple matching existing Profiles. Empty columns yield NULL;
     * otherwise use existing Profile identity or a stable account-tagged planned key, never a guessed future UUID.
     * This read-only projection does not create Profiles or change source values.
     */
    private async identityProjection(queryRunner: QueryRunner, table: string, column: string,
        account: UserOrGuestKey, hasProfiles: boolean): Promise<string> {
        if (!await this.populated(queryRunner, table, column)) return 'NULL';
        const source = `${account}s`;

        // A populated legacy ID must already match its actual account storage; no cast may invent a match.
        await prepareMigrationReferences(queryRunner, [{table, column, referencedTable: source, referencedColumn: 'id'}]);
        if (hasProfiles) {
            await this.refuseRows(queryRunner, `SELECT 1 FROM ${this.identifier(table)} t WHERE t.${this.identifier(column)} IS NOT NULL
                AND (SELECT COUNT(*) FROM profiles p WHERE p.${account}_id = t.${this.identifier(column)}) > 1 LIMIT 1`,
                `multiple profiles for ${table}.${column}`);
        }

        // A planned profile key identifies its retained account, not a guessed future UUID.
        const planned = `CONCAT('${account}:', HEX(t.${this.identifier(column)}))`;
        return hasProfiles ? `COALESCE((SELECT CONCAT('profile:', HEX(p.id)) FROM profiles p
            WHERE p.${account}_id = t.${this.identifier(column)}), ${planned})` : planned;
    }

    /**
     * Validate a populated current Profile reference before returning its exact provenance expression.
     * Use queryRunner/shared reference guards and require hasProfiles when nonnull values exist; empty
     * columns yield SQL NULL without inventing a parent. Return a profile-tagged binary identity lookup
     * for later conflict/uniqueness probes, without authenticating control or changing a stored reference.
     */
    private async profileProjection(queryRunner: QueryRunner, table: string, column: string, hasProfiles: boolean): Promise<string> {
        if (!await this.populated(queryRunner, table, column)) return 'NULL';
        if (!hasProfiles) throw new Error(`Profile migration refused: ${table}.${column} has no profiles table`);
        await prepareMigrationReferences(queryRunner, [{table, column, referencedTable: 'profiles', referencedColumn: 'id'}]);
        return `(SELECT CONCAT('profile:', HEX(p.id)) FROM profiles p WHERE p.id = t.${this.identifier(column)})`;
    }

    /**
     * Classify all five root owner columns using actual metadata before any migration mutation.
     * Use queryRunner and hasProfiles to distinguish compatible Profile owners from FK-proven numeric User
     * owners, validate every populated reference and check temporary owner agreement/dependencies. Return
     * ordered conversion plans retaining actual protected FK names; missing, ambiguous or unsupported
     * evidence throws without choosing a Profile or dropping the original ownership proof.
     */
    private async preflightOwners(queryRunner: QueryRunner, hasProfiles: boolean): Promise<ProfileOwnershipMigrationPlan[]> {
        const owners: ProfileOwnershipMigrationPlan[] = [];
        const profileId = hasProfiles ? await getMigrationColumnStorage(queryRunner, 'profiles', 'id') : null;
        const userId = await getMigrationColumnStorage(queryRunner, 'users', 'id');
        const [context] = await queryRunner.query('SELECT DATABASE() AS selectedDatabase');

        // Classify every root against installed account/Profile storage, retaining actual owner FKs as conversion proof.
        for (const table of ['drivers_lists', 'packing_lists', 'events', 'activity_plans', 'surveys']) {
            const metadata = await queryRunner.getTable(table);
            const owner = await getMigrationColumnStorage(queryRunner, table, 'owner_id');
            if (!metadata || !owner) throw new Error(`Profile migration refused: missing ${table} ownership evidence`);
            const keys = metadata.foreignKeys.filter(key => key.columnNames.includes('owner_id'));
            const numeric = /^(?:tinyint|smallint|mediumint|int|bigint)(?:\(| |$)/u.test(owner.columnType);
            const target = numeric ? 'users' : 'profiles';

            // Existing owner constraints are proof, and remain installed until a verified replacement is ready.
            for (const key of keys) {
                if (!key.name || key.columnNames.length !== 1 || key.referencedColumnNames.length !== 1 || key.referencedColumnNames[0] !== 'id'
                    || ![target, `${context.selectedDatabase}.${target}`].includes(key.referencedTableName)
                    || key.referencedDatabase && key.referencedDatabase !== context.selectedDatabase) {
                    throw new Error(`Profile migration refused: conflicting ${table} ownership constraint`);
                }
            }
            if (!numeric) {
                if (!profileId || !sameMigrationColumnStorage(owner, profileId)) throw new Error(`Profile migration refused: unsupported ${table} profile ownership`);
                await this.profileProjection(queryRunner, table, 'owner_id', hasProfiles);
            } else {
                if (!userId || !sameMigrationColumnStorage(owner, userId)
                    || await this.populated(queryRunner, table, 'owner_id') && keys.length === 0) {
                    throw new Error(`Profile migration refused: unproven ${table} numeric user ownership`);
                }
                await this.identityProjection(queryRunner, table, 'owner_id', 'user', hasProfiles);
                await assertMigrationColumnCanBeRetired(queryRunner, table, 'owner_id');
            }
            if (await columnExists(queryRunner, table, 'owner_profile_id')) {

                // Every populated temporary value must agree with the still-present original source.
                if (numeric) {
                    await assertMigrationColumnCanBeRetired(queryRunner, table, 'owner_profile_id');
                    if (!hasProfiles && await this.populated(queryRunner, table, 'owner_profile_id')) throw new Error('Profile migration refused: unproven temporary owner');
                    if (hasProfiles) {
                        await prepareMigrationReferences(queryRunner, [{table, column: 'owner_profile_id', referencedTable: 'profiles', referencedColumn: 'id'}]);
                        await this.verifyTemporaryOwner(queryRunner, table);
                    }
                } else {
                    await this.profileProjection(queryRunner, table, 'owner_profile_id', hasProfiles);
                    await this.refuseRows(queryRunner, `SELECT 1 FROM ${this.identifier(table)} WHERE owner_profile_id IS NOT NULL
                        AND NOT (BINARY owner_profile_id <=> BINARY owner_id) LIMIT 1`, `conflicting ${table} temporary owner`);
                }
            }
            owners.push({table, kind: numeric ? 'user' : 'profile', protectedForeignKeys: keys.map(key => key.name!)});
        }
        return owners;
    }

    /**
     * Reject any temporary owner_profile_id that is not the original User owner's matching Profile.
     * Run the bounded query through queryRunner for the supplied internal table. complete=true also rejects
     * a nonnull original owner whose temporary replacement is still null, fencing final column retirement;
     * false tolerates unfinished empty replacements. This validates existing values without backfilling them.
     */
    private async verifyTemporaryOwner(queryRunner: QueryRunner, table: string, complete = false): Promise<void> {
        await this.refuseRows(queryRunner, `SELECT 1 FROM ${this.identifier(table)} t WHERE
            (t.owner_profile_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM profiles p WHERE p.user_id = t.owner_id
                AND BINARY p.id = BINARY t.owner_profile_id))
            ${complete ? 'OR (t.owner_id IS NOT NULL AND t.owner_profile_id IS NULL)' : ''} LIMIT 1`,
            `conflicting or incomplete ${table} temporary owner`);
    }

    /**
     * Verify two present source/destination columns do not retain conflicting nonnull binary values.
     * Use queryRunner for the supplied internal table and names; if either column is absent, return without
     * querying their values. Null on one side remains available for later COALESCE copying, while a real
     * conflict rejects rather than choosing which provenance to erase. Native inspection/query errors propagate.
     */
    private async requireAgreeingColumns(queryRunner: QueryRunner, table: string, source: string, destination: string): Promise<void> {
        if (!await columnExists(queryRunner, table, source) || !await columnExists(queryRunner, table, destination)) return;
        await this.refuseRows(queryRunner, `SELECT 1 FROM ${this.identifier(table)} WHERE ${this.identifier(source)} IS NOT NULL
            AND ${this.identifier(destination)} IS NOT NULL AND NOT (BINARY ${this.identifier(source)} <=> BINARY ${this.identifier(destination)}) LIMIT 1`,
            `conflicting ${table}.${source}/${destination}`);
    }

    /**
     * Validate one populated direct parent reference and return its binary parent-identity SQL projection.
     * Use queryRunner/shared physical guards for the supplied table/column/parent; an empty column yields
     * NULL. The returned expression is used by later compatibility and uniqueness probes without creating
     * a row, normalizing identifiers or dropping the original reference evidence.
     */
    private async directProjection(queryRunner: QueryRunner, table: string, column: string, parent: string): Promise<string> {
        if (!await this.populated(queryRunner, table, column)) return 'NULL';
        await prepareMigrationReferences(queryRunner, [{table, column, referencedTable: parent, referencedColumn: 'id'}]);
        return `(SELECT HEX(parent.id) FROM ${this.identifier(parent)} parent WHERE parent.id = t.${this.identifier(column)})`;
    }

    /**
     * Inspect the frozen relation mappings and final FK definitions before their COALESCE/drop transitions.
     * Use queryRunner and hasProfiles to validate existing/current User/Guest/Profile and direct parent
     * references, reject disagreement, and retain projected final values per table. Include the separate
     * administrator numeric/staged identity branch with storage/dependency checks. Return projection maps
     * for unique-key admission, without copying data or selecting an arbitrary source when evidence conflicts.
     */
    private async preflightRelations(queryRunner: QueryRunner, mappings: RelationMapping[], foreignKeys: ForeignKeyDef[],
        hasProfiles: boolean, hasPredecessorPermissions: boolean) {
        const projections = new Map<string, Map<string, string>>();
        for (const mapping of mappings) {
            const expressions = new Map<string, string>();
            if (mapping.profile) {
                const current = await this.profileProjection(queryRunner, mapping.table, 'profile_id', hasProfiles);
                const user = mapping.profile.oldUser ? await this.identityProjection(queryRunner, mapping.table, mapping.profile.oldUser, 'user', hasProfiles) : 'NULL';
                const guest = mapping.profile.oldGuest ? await this.identityProjection(queryRunner, mapping.table, mapping.profile.oldGuest, 'guest', hasProfiles) : 'NULL';

                // A source that disagrees with another source or destination cannot be dropped.
                await this.refuseRows(queryRunner, `SELECT 1 FROM ${this.identifier(mapping.table)} t WHERE
                    (${user} IS NOT NULL AND ${guest} IS NOT NULL AND NOT (BINARY (${user}) <=> BINARY (${guest})))
                    OR (${current} IS NOT NULL AND ${user} IS NOT NULL AND NOT (BINARY (${current}) <=> BINARY (${user})))
                    OR (${current} IS NOT NULL AND ${guest} IS NOT NULL AND NOT (BINARY (${current}) <=> BINARY (${guest}))) LIMIT 1`,
                    `conflicting ${mapping.table} identity sources`);
                expressions.set('profile_id', `COALESCE(${current}, ${user}, ${guest})`);
            }
            for (const [column, relation] of [['entity_id', mapping.entity], ['item_id', mapping.item]] as const) {
                if (!relation) continue;
                const definition = foreignKeys.find(key => key.table === mapping.table && key.definition.startsWith(`FOREIGN KEY (\`${column}\`)`));
                const parent = definition && /REFERENCES `([^`]+)`/u.exec(definition.definition)?.[1];
                if (!parent) throw new Error(`Profile migration refused: missing ${mapping.table}.${column} reference definition`);
                await this.requireAgreeingColumns(queryRunner, mapping.table, relation.old, column);
                const current = await this.directProjection(queryRunner, mapping.table, column, parent);
                const legacy = await this.directProjection(queryRunner, mapping.table, relation.old, parent);
                expressions.set(column, `COALESCE(${current}, ${legacy})`);
            }
            projections.set(mapping.table, expressions);
        }

        // Administrator assignments have the same loss risks but a separate historical branch.
        if (!hasPredecessorPermissions) return projections;
        const admin = new Map<string, string>();
        if (await columnExists(queryRunner, 'entity_admin_assignments', 'user_id')) {
            const current = await this.profileProjection(queryRunner, 'entity_admin_assignments', 'profile_id', hasProfiles);
            const user = await this.identityProjection(queryRunner, 'entity_admin_assignments', 'user_id', 'user', hasProfiles);
            await this.refuseRows(queryRunner, `SELECT 1 FROM entity_admin_assignments t WHERE ${current} IS NOT NULL AND ${user} IS NOT NULL
                AND NOT (BINARY (${current}) <=> BINARY (${user})) LIMIT 1`, 'conflicting administrator identity');
            admin.set('profile_id', `COALESCE(${current}, ${user})`);
        } else {
            const type = await this.getColumnType(queryRunner, 'entity_admin_assignments', 'profile_id');
            if (!type && await columnExists(queryRunner, 'entity_admin_assignments', 'profile_uuid')) {
                throw new Error('Profile migration refused: original administrator identity evidence is missing');
            }
            if (type && ['int', 'bigint', 'smallint'].includes(type)) {
                const user = await this.identityProjection(queryRunner, 'entity_admin_assignments', 'profile_id', 'user', hasProfiles);
                if (await columnExists(queryRunner, 'entity_admin_assignments', 'profile_uuid')) {
                    const stagedStorage = await getMigrationColumnStorage(queryRunner, 'entity_admin_assignments', 'profile_uuid');
                    const target = hasProfiles ? await getMigrationColumnStorage(queryRunner, 'profiles', 'id') : null;
                    const planned = !hasProfiles ? await this.tableCharacterStorage(queryRunner, 'profiles', true) : null;
                    if (!stagedStorage || (target ? !sameMigrationColumnStorage(stagedStorage, target)
                        : stagedStorage.columnType !== 'varchar(36)' || stagedStorage.characterSet !== planned?.charset || stagedStorage.collation !== planned?.collation)) {
                        throw new Error('Profile migration refused: unsupported temporary administrator identity storage');
                    }
                    await assertMigrationColumnCanBeRetired(queryRunner, 'entity_admin_assignments', 'profile_uuid');
                    const staged = await this.profileProjection(queryRunner, 'entity_admin_assignments', 'profile_uuid', hasProfiles);
                    await this.refuseRows(queryRunner, `SELECT 1 FROM entity_admin_assignments t WHERE ${staged} IS NOT NULL
                        AND NOT (BINARY (${staged}) <=> BINARY (${user})) LIMIT 1`, 'conflicting temporary administrator identity');
                }
                admin.set('profile_id', user);
            }
        }
        projections.set('entity_admin_assignments', admin);
        return projections;
    }

    /**
     * Admit only Profile storage that can preserve the migration's missing-account Profile creation.
     * Use queryRunner and hasProfiles to validate original account storage/default encoding or required
     * existing Profile fields. Missing mappings reject unsupported binary UUID creation or insufficient
     * text capacity, and duplicate Guest Profiles reject. The helper performs no INSERT or schema change
     * and does not treat an unapproved encoding conversion as a routine Profile backfill.
     */
    private async preflightProfileCreation(queryRunner: QueryRunner, hasProfiles: boolean): Promise<void> {

        // A new frozen Profile table inherits database text encoding; original account references must already fit it.
        if (!hasProfiles) {
            const guest = await getMigrationColumnStorage(queryRunner, 'guests', 'id');
            const user = await getMigrationColumnStorage(queryRunner, 'users', 'id');
            const defaults = await this.tableCharacterStorage(queryRunner, 'profiles', true);
            if (!guest || guest.columnType !== 'varchar(36)' || guest.characterSet !== defaults?.charset || guest.collation !== defaults?.collation
                || !user || !/^int(?:\([0-9]+\))?$/u.test(user.columnType)) {
                throw new Error('Profile migration refused: legacy profile creation requires a separately reviewed account reference conversion');
            }
            return;
        }

        // Existing Profile storage needs every backfill field before missing account mappings can be considered.
        for (const column of ['id', 'name', 'migration_token', 'migration_token_expiration', 'default_for_owner',
            'user_id', 'guest_id', 'created_at', 'updated_at']) {
            if (!await columnExists(queryRunner, 'profiles', column)) throw new Error('Profile migration refused: incomplete existing profiles table');
        }
        const id = await getMigrationColumnStorage(queryRunner, 'profiles', 'id');
        if (!id || !/^(?:uuid|(?:var)?char\(|(?:var)?binary\()/u.test(id.columnType)) throw new Error('Profile migration refused: unsupported Profile identifier');
        const missing = await queryRunner.query(`SELECT 1 FROM users a LEFT JOIN profiles p ON p.user_id = a.id WHERE p.user_id IS NULL
            UNION ALL SELECT 1 FROM guests a LEFT JOIN profiles p ON p.guest_id = a.id WHERE p.guest_id IS NULL LIMIT 1`);
        if (missing.length) {
            if (/binary/u.test(id.columnType)) throw new Error('Profile migration refused: binary profile creation has no approved UUID encoding');
            const capacity = /char\(([0-9]+)\)/u.exec(id.columnType)?.[1];
            if (capacity && Number(capacity) < 36) throw new Error('Profile migration refused: UUID() exceeds existing profile identifier capacity');
        }
        await this.refuseRows(queryRunner, `SELECT 1 FROM profiles WHERE guest_id IS NOT NULL GROUP BY guest_id HAVING COUNT(*) > 1 LIMIT 1`,
            'multiple profiles for one guest');
    }

    /**
     * Compare actual parent storage with this table's frozen unchanged sibling reference definition.
     * The supplied table/parent/storage describe signed integer or varchar(36) expectations; text must
     * match actual table encoding read through queryRunner, with defaults allowed for not-yet-created
     * profiles. Return compatibility only, without widening a sibling reference or mutating either column.
     */
    private async originalReferenceFits(queryRunner: QueryRunner, table: string, parent: string, storage: MigrationColumnStorage): Promise<boolean> {

        // The historical definitions are signed INT or VARCHAR(36), never an inferred binary UUID.
        if (parent === 'users' || parent === 'survey_combinations') return /^int(?:\([0-9]+\))?$/u.test(storage.columnType);
        if (storage.columnType !== 'varchar(36)') return false;
        const defaults = await this.tableCharacterStorage(queryRunner, table, table === 'profiles');
        return storage.characterSet === defaults.charset && storage.collation === defaults.collation;
    }

    /**
     * Refuse installed triggers that could alter unrelated rows or audit timestamps during the planned writes.
     * Build the affected UPDATE-table inventory from mappings and numeric-owner plans and inspect it through
     * queryRunner, also checking Profile INSERT triggers. The unrelated assignment-role insert trigger is
     * outside that write set. Any selected trigger rejects for separate preservation review; none is dropped.
     */
    private async preflightTriggers(queryRunner: QueryRunner, mappings: RelationMapping[], owners: ProfileOwnershipMigrationPlan[],
        hasPredecessorPermissions: boolean): Promise<void> {
        const adminTables = hasPredecessorPermissions ? ['entity_admin_assignments'] : [];
        const updates = [...new Set([...mappings.map(mapping => mapping.table), ...adminTables, 'activity_roles',
            'activity_assignments', 'survey_combinations', ...owners.filter(owner => owner.kind === 'user').map(owner => owner.table)])];

        // The canonical assignment-role BEFORE INSERT trigger is not on this write inventory.
        await this.refuseRows(queryRunner, `SELECT 1 FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE()
            AND ((EVENT_OBJECT_TABLE = 'profiles' AND EVENT_MANIPULATION = 'INSERT')
            OR (EVENT_MANIPULATION = 'UPDATE' AND EVENT_OBJECT_TABLE IN (${updates.map(() => '?').join(', ')}))) LIMIT 1`,
            'write triggers require separate preservation review', updates);
    }

    /**
     * Validate the legacy Activity assignment updatedAt-to-updated_at transition before retirement.
     * Use queryRunner to require compatible timestamp range/precision, defaulting a missing destination to
     * the frozen timestamp(6) definition, then reject conflicting nonnull source/destination values. An
     * absent legacy column returns; this read-only check neither rounds audit time nor updates a row.
     */
    private async preflightTracking(queryRunner: QueryRunner): Promise<void> {
        if (!await columnExists(queryRunner, 'activity_assignments', 'updatedAt')) return;
        const columns: ProfileMigrationColumnPrecision[] = await queryRunner.query(`SELECT COLUMN_NAME AS name,
            DATA_TYPE AS type, DATETIME_PRECISION AS \`precision\` FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'activity_assignments' AND COLUMN_NAME IN ('updatedAt', 'updated_at')`);
        const source = columns.find(column => column.name === 'updatedAt');
        const destination = columns.find(column => column.name === 'updated_at');

        // The unchanged absent-column definition is TIMESTAMP(6). DATETIME carries
        // different range/timezone semantics and needs a separately reviewed conversion.
        if (!source || source.type !== 'timestamp' || source.precision === null
            || destination && (destination.type !== 'timestamp' || destination.precision === null)
            || Number(source.precision) > Number(destination?.precision ?? 6)) {
            throw new Error('Profile migration refused: audit-time storage conversion could lose precision or range');
        }
        await this.requireAgreeingColumns(queryRunner, 'activity_assignments', 'updatedAt', 'updated_at');
    }

    /**
     * Validate the final frozen FK inventory while all original schema/reference evidence remains available.
     * Use queryRunner, owner plans and hasProfiles to check name availability, exact installed child/parent
     * storage and resolving rows. Explicit owner/admin/new-Profile branches retain their separately admitted
     * projection rules; unchanged sibling definitions must fit their original encoding. Unsupported/missing
     * evidence rejects without enabling FK bypass, creating a constraint or broadening physical conversion.
     */
    private async preflightFinalReferences(queryRunner: QueryRunner, definitions: ForeignKeyDef[], owners: ProfileOwnershipMigrationPlan[], hasProfiles: boolean): Promise<void> {
        for (const definition of definitions) {
            const match = /^FOREIGN KEY \(`([^`]+)`\) REFERENCES `([^`]+)` \(`id`\)/u.exec(definition.definition);
            if (!match) throw new Error('Profile migration refused: unsupported reference inventory');
            const [, column, parent] = match;
            await assertMigrationForeignKeyNameAvailable(queryRunner, definition.table, definition.name);
            if (owners.some(owner => owner.table === definition.table && column === 'owner_id' && owner.kind === 'user')) continue;
            if (definition.table === 'profiles' && !hasProfiles) continue;
            const adminConversion = definition.table === 'entity_admin_assignments' && column === 'profile_id'
                && ['int', 'bigint', 'smallint'].includes(await this.getColumnType(queryRunner, definition.table, column!) ?? '');
            const child = adminConversion ? null : await getMigrationColumnStorage(queryRunner, definition.table, column!);
            const storage = parent === 'profiles' && !hasProfiles ? null : await getMigrationColumnStorage(queryRunner, parent!, 'id');
            if (!child || adminConversion) {

                // These sibling branches still author varchar(36) or int. Refuse rather than expanding
                // the owner conversion into unreviewed changes to those separate reference encodings.
                if (storage && !await this.originalReferenceFits(queryRunner, definition.table, parent!, storage)) {
                    throw new Error(`Profile migration refused: unreviewed ${definition.table}.${column} storage conversion`);
                }
                continue;
            }
            if (!storage || !sameMigrationColumnStorage(child, storage)) throw new Error(`Profile migration refused: incompatible final ${definition.table}.${column}`);
            await prepareMigrationReferences(queryRunner, [{table: definition.table, column: column!, referencedTable: parent!, referencedColumn: 'id'}]);
        }
    }

    /**
     * Reject duplicate complete keys in the final projected unique-index definitions before changing rows.
     * Use queryRunner plus each table's projected relation map, including Activity title fallback, and
     * require actual column evidence for unprojected components. Probe only all-nonnull tuples to retain
     * SQL uniqueness semantics; a collision throws rather than merging or deleting rows. No index is created here.
     */
    private async preflightUniqueIndexes(queryRunner: QueryRunner, definitions: IndexDef[], projections: Map<string, Map<string, string>>): Promise<void> {
        for (const definition of definitions) {
            if (!definition.unique) continue;
            const columns = [...definition.columns.matchAll(/`([^`]+)`/gu)].map(match => match[1]!);
            const values: string[] = [];
            for (const column of columns) {
                let expression = projections.get(definition.table)?.get(column);
                if (!expression && column === 'title' && definition.table === 'activity_roles') {
                    const title = await columnExists(queryRunner, definition.table, 'title') ? 't.title' : 'NULL';
                    const name = await columnExists(queryRunner, definition.table, 'name') ? 't.name' : 'NULL';
                    expression = `COALESCE(${title}, ${name}, CONCAT(t.id, ':role'))`;
                }
                if (!expression) {
                    if (!await columnExists(queryRunner, definition.table, column)) throw new Error(`Profile migration refused: missing unique-key evidence ${definition.table}.${column}`);
                    expression = `t.${this.identifier(column)}`;
                }
                values.push(expression);
            }

            // SQL unique indexes permit repeated rows containing NULL. Compare only complete keys.
            const names = values.map((_, index) => `v${index}`);
            await this.refuseRows(queryRunner, `SELECT 1 FROM (SELECT ${values.map((value, index) => `${value} AS ${names[index]}`).join(', ')}
                FROM ${this.identifier(definition.table)} t) projected WHERE ${names.map(name => `${name} IS NOT NULL`).join(' AND ')}
                GROUP BY ${names.join(', ')} HAVING COUNT(*) > 1 LIMIT 1`, `projected duplicate ${definition.name}`);
        }
    }

    /**
     * Complete the Profile upgrade's ordered read-only admission before FOREIGN_KEY_CHECKS changes.
     * Require already enabled checks, validate Profile creation/owners/write triggers and relation projections,
     * then inspect retiring dependencies, text/audit conversions, final references and projected unique keys.
     * Return owner plans only after every declared phase succeeds; missing/conflicting evidence throws
     * without issuing schema or data writes through the supplied runner.
     */
    private async preflightUp(queryRunner: QueryRunner, mappings: RelationMapping[], indexes: IndexDef[], foreignKeys: ForeignKeyDef[],
        hasPredecessorPermissions: boolean) {

        // Existing FK enforcement is part of the provenance proof, not a setting this migration may assume was enabled.
        const [checks] = await queryRunner.query('SELECT @@FOREIGN_KEY_CHECKS AS enabled');
        if (Number(checks?.enabled) !== 1) throw new Error('Profile migration refused: foreign-key checking must already be enabled');

        // Admit account/Profile creation and all projected relationships while original evidence remains available.
        const hasProfiles = await tableExists(queryRunner, 'profiles');
        await this.preflightProfileCreation(queryRunner, hasProfiles);
        const owners = await this.preflightOwners(queryRunner, hasProfiles);
        await this.preflightTriggers(queryRunner, mappings, owners, hasPredecessorPermissions);
        const projections = await this.preflightRelations(queryRunner, mappings, foreignKeys, hasProfiles, hasPredecessorPermissions);

        // Retired sibling fields may have custom checks/generated/incoming dependencies.
        // Such schemas require their own recovery decision, not silent constraint loss.
        const retirements = mappings.flatMap(mapping => [mapping.profile?.oldUser, mapping.profile?.oldGuest,
        mapping.entity?.old, mapping.item?.old].filter((column): column is string => !!column).map(column => ({table: mapping.table, column})));
        if (hasPredecessorPermissions) retirements.push({table: 'entity_admin_assignments', column: 'user_id'});
        retirements.push({table: 'activity_roles', column: 'name'},
            {table: 'activity_assignments', column: 'updatedAt'});
        if (hasPredecessorPermissions
            && ['int', 'bigint', 'smallint'].includes(await this.getColumnType(queryRunner, 'entity_admin_assignments', 'profile_id') ?? '')) {
            retirements.push({table: 'entity_admin_assignments', column: 'profile_id'});
        }
        for (const {table, column} of retirements) {
            if (await columnExists(queryRunner, table, column)) await assertMigrationColumnCanBeRetired(queryRunner, table, column);
        }
        await this.requireAgreeingColumns(queryRunner, 'activity_roles', 'name', 'title');
        await this.preflightTracking(queryRunner);

        // Historical text definitions may narrow or inherit another encoding; reject loss before any ALTER.
        for (const [table, column] of [['activity_slots', 'description'], ['activity_roles', 'description'],
        ['activity_roles', 'name'], ['activity_roles', 'title'], ['survey_combinations', 'title']]) {
            if (await columnExists(queryRunner, table!, column!)) {
                await this.refuseRows(queryRunner, `SELECT 1 FROM ${this.identifier(table!)} WHERE CHAR_LENGTH(${this.identifier(column!)}) > 255 LIMIT 1`,
                    `text narrowing would lose ${table}.${column}`);
                const storage = await queryRunner.query(`SELECT CHARACTER_SET_NAME AS charset, COLLATION_NAME AS collation FROM information_schema.COLUMNS
                    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`, [table, column]);
                const defaults = await this.tableCharacterStorage(queryRunner, table!);
                if (storage[0]?.charset !== defaults?.charset || storage[0]?.collation !== defaults?.collation) {
                    throw new Error(`Profile migration refused: unreviewed text storage conversion ${table}.${column}`);
                }
            }
        }

        // Final references and projected uniqueness must agree before FK bypass, schema change or row backfill.
        await this.preflightFinalReferences(queryRunner, foreignKeys, owners, hasProfiles);
        await this.preflightUniqueIndexes(queryRunner, indexes, projections);
        return owners;
    }

    /**
     * Admit reversal only when every affected historical payload table is empty and FK checking is enabled.
     * Use queryRunner for the supplied mapping tables plus explicit Profile/admin/Activity/Survey/root owners,
     * skipping absent tables and probing row presence without private output. Any retained row rejects for
     * paired-backup recovery before DDL; this method clears no data and does not claim arbitrary populated
     * Profile relationships can be reconstructed by the historical reverse statements.
     */
    private async preflightDown(queryRunner: QueryRunner, tables: readonly string[]): Promise<void> {

        // Reverse SQL retains historical conversions, so only empty affected payloads can enter its write phase.
        const [checks] = await queryRunner.query('SELECT @@FOREIGN_KEY_CHECKS AS enabled');
        if (Number(checks?.enabled) !== 1) throw new Error('Profile migration refused: foreign-key checking must already be enabled');

        for (const table of new Set([...tables, 'profiles', 'entity_admin_assignments', 'activity_roles', 'activity_assignments',
            'survey_combinations', 'drivers_lists', 'packing_lists', 'events', 'activity_plans', 'surveys'])) {
            if (await tableExists(queryRunner, table)) {
                await this.refuseRows(queryRunner, `SELECT 1 FROM ${this.identifier(table)} LIMIT 1`,
                    `populated ${table} requires the paired database/file backup for rollback`);
            }
        }
    }

    /**
     * Read one selected schema table/column's DATA_TYPE through bound queryRunner metadata parameters.
     * Return its lowercase type string or null when no metadata row exists; no complete physical definition,
     * nullability or encoding guarantee follows from that scalar. Owner/admin conversion branches use the
     * result only for their declared legacy-kind routing, with native query errors preserved.
     */
    private async getColumnType(queryRunner: QueryRunner, table: string, column: string): Promise<string | null> {
        const result = await queryRunner.query(
            `SELECT DATA_TYPE as dataType
             FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE()
               AND TABLE_NAME = ?
               AND COLUMN_NAME = ?`,
            [table, column]
        );

        return result[0]?.dataType?.toLowerCase() ?? null;
    }

    /**
     * Replace only an already admitted numeric User owner according to its supplied conversion plan.
     * Use queryRunner to prepare the matching temporary Profile reference, revalidate account mapping,
     * backfill without overwriting populated replacements and self-assign automatic audit fields. Verify
     * complete agreement before one ALTER drops protected old FKs/owner column and renames the replacement.
     * Profile-kind plans return unchanged; errors propagate without treating committed DDL as rolled back.
     */
    private async migrateOwnerToProfile(queryRunner: QueryRunner, plan: ProfileOwnershipMigrationPlan): Promise<void> {
        if (plan.kind === 'profile') return;
        const {table} = plan;
        const references = await prepareMigrationReferences(queryRunner,
            [{table, column: 'owner_profile_id', referencedTable: 'profiles', referencedColumn: 'id'}]);
        await this.identityProjection(queryRunner, table, 'owner_id', 'user', true);
        await applyMigrationReferences(queryRunner, references);
        await this.verifyTemporaryOwner(queryRunner, table);
        const timestamps = await this.timestampAssignments(queryRunner, table, 't');

        // Retain original owner and audit values while the exact replacement is populated.
        await queryRunner.query(
            `UPDATE \`${table}\` t
                INNER JOIN \`profiles\` p ON p.user_id = t.owner_id
             SET t.owner_profile_id = p.id${timestamps}
             WHERE t.owner_profile_id IS NULL
               AND t.owner_id IS NOT NULL`
        );
        await this.verifyTemporaryOwner(queryRunner, table, true);
        const storage = references[0]!.storage;

        // One ALTER retires the validated old column and renames its replacement;
        // a separate DROP must never leave a populated table without its owner.
        const drops = plan.protectedForeignKeys.map(name => `DROP FOREIGN KEY ${this.identifier(name)}`);
        await queryRunner.query(`ALTER TABLE ${this.identifier(table)} ${[...drops, 'DROP COLUMN `owner_id`',
        `CHANGE COLUMN \`owner_profile_id\` \`owner_id\` ${storage.definition} NULL`].join(', ')}`);
    }

    /**
     * Restore the supplied root's historical numeric User ownership within the enclosing empty-payload reversal.
     * Use queryRunner to skip absent or already int/bigint/smallint owners, otherwise add/backfill a temporary
     * User column through still-present Profiles before retiring/renaming columns. The historical lookup can
     * yield null for a Profile without a User; enclosing preflight forbids retained payload rather than
     * claiming this conversion is lossless for arbitrary populated roots. Native failures propagate.
     */
    private async migrateOwnerToUser(queryRunner: QueryRunner, table: string): Promise<void> {

        // Skip absent/already numeric references and retain NULL for profiles with
        // no matching user, as the pre-profile ownership model requires.
        if (!await columnExists(queryRunner, table, 'owner_id')) {
            return;
        }

        const ownerType = await this.getColumnType(queryRunner, table, 'owner_id');
        if (ownerType === 'int' || ownerType === 'bigint' || ownerType === 'smallint') {
            return;
        }

        // Keep the profile reference until the temporary user column is populated.
        await addColumnIfNotExists(queryRunner, table, 'owner_user_id', 'int', 'NULL');
        await queryRunner.query(
            `UPDATE \`${table}\` t
                LEFT JOIN \`profiles\` p ON p.id = t.owner_id
             SET t.owner_user_id = p.user_id
             WHERE t.owner_user_id IS NULL
               AND t.owner_id IS NOT NULL`
        );

        await dropColumnIfExists(queryRunner, table, 'owner_id');
        await queryRunner.query(`ALTER TABLE \`${table}\`
            CHANGE \`owner_user_id\` \`owner_id\` int NULL`);
    }

    /**
     * Create the frozen historical Profile table when absent and ensure its unique Guest-reference index.
     * Use queryRunner explicit DDL with varchar UUIDs, account links, migration-token/default-owner fields
     * and microsecond audit defaults. Existing table storage is not replaced; earlier preflight owns its
     * compatibility. Final account FKs are installed by the enclosing later phase, and no Profile row is inserted here.
     */
    private async ensureProfileTable(queryRunner: QueryRunner): Promise<void> {

        // Freeze the predecessor Profile row shape; earlier preflight owns existing table compatibility.
        await queryRunner.query(`CREATE TABLE IF NOT EXISTS \`profiles\`
                                 (
                                     \`id\`                         varchar(36)  NOT NULL,
                                     \`name\`                       varchar(50)  NOT NULL,
                                     \`migration_token\`            varchar(255) NULL,
                                     \`migration_token_expiration\` datetime     NULL,
                                     \`default_for_owner\`          tinyint      NOT NULL DEFAULT 0,
                                     \`user_id\`                    int          NULL,
                                     \`guest_id\`                   varchar(36)  NULL,
                                     \`created_at\`                 timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                                     \`updated_at\`                 timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
                                     PRIMARY KEY (\`id\`)
                                 ) ENGINE = InnoDB`);

        await createUniqueIndexIfNotExists(queryRunner, 'profiles', 'REL_74c607202390168d8cb82bfd1e', '`guest_id`');
    }

    /**
     * Backfill one preflight-admitted relation mapping before removing its legacy source columns.
     * Use queryRunner to conditionally add shared Profile/entity/item destinations; Profile lookup joins
     * actual User/Guest owners while direct identities copy through COALESCE, preserving existing nonnull
     * destinations and automatic audit time. Retire sources only after these ordered writes. The caller
     * already proved agreement/storage/uniqueness; this helper neither chooses between conflicting sources nor swallows DDL errors.
     */
    private async migrateRelationColumnsUp(queryRunner: QueryRunner, mapping: RelationMapping): Promise<void> {

        // Resolve user/guest references through profiles only when the corresponding
        // legacy columns are present; existing profile identifiers take precedence.
        if (mapping.profile) {
            await addColumnIfNotExists(queryRunner, mapping.table, 'profile_id', 'varchar(36)', 'NULL');

            const hasOldUser = mapping.profile.oldUser ? await columnExists(queryRunner, mapping.table, mapping.profile.oldUser) : false;
            const hasOldGuest = mapping.profile.oldGuest ? await columnExists(queryRunner, mapping.table, mapping.profile.oldGuest) : false;

            if (hasOldUser || hasOldGuest) {
                const joins = [];
                const sources = ['t.profile_id'];
                if (hasOldUser && mapping.profile.oldUser) {
                    joins.push(`LEFT JOIN \`profiles\` pu ON pu.user_id = t.\`${mapping.profile.oldUser}\``);
                    sources.push('pu.id');
                }
                if (hasOldGuest && mapping.profile.oldGuest) {
                    joins.push(`LEFT JOIN \`profiles\` pg ON pg.guest_id = t.\`${mapping.profile.oldGuest}\``);
                    sources.push('pg.id');
                }

                await queryRunner.query(
                    `UPDATE \`${mapping.table}\` t
                         ${joins.join('\n                     ')}
                    SET t.profile_id = COALESCE(${sources.join(', ')})${await this.timestampAssignments(queryRunner, mapping.table, 't')} WHERE t.profile_id IS NULL`
                );
            }
        }

        // Entity and item identifiers are direct renames through temporary columns,
        // separate from the identity lookup needed by profile references.
        if (mapping.entity) {
            await addColumnIfNotExists(queryRunner, mapping.table, 'entity_id', mapping.entity.type, 'NULL');
            if (await columnExists(queryRunner, mapping.table, mapping.entity.old)) {
                await queryRunner.query(
                    `UPDATE \`${mapping.table}\`
                     SET \`entity_id\` = COALESCE(\`entity_id\`, \`${mapping.entity.old}\`)${await this.timestampAssignments(queryRunner, mapping.table)}
                     WHERE \`entity_id\` IS NULL`
                );
            }
        }

        if (mapping.item) {
            await addColumnIfNotExists(queryRunner, mapping.table, 'item_id', mapping.item.type, 'NULL');
            if (await columnExists(queryRunner, mapping.table, mapping.item.old)) {
                await queryRunner.query(
                    `UPDATE \`${mapping.table}\`
                     SET \`item_id\` = COALESCE(\`item_id\`, \`${mapping.item.old}\`)${await this.timestampAssignments(queryRunner, mapping.table)}
                     WHERE \`item_id\` IS NULL`
                );
            }
        }

        // Remove source columns only after every declared destination is backfilled.
        if (mapping.profile?.oldUser) {
            await dropColumnIfExists(queryRunner, mapping.table, mapping.profile.oldUser);
        }
        if (mapping.profile?.oldGuest) {
            await dropColumnIfExists(queryRunner, mapping.table, mapping.profile.oldGuest);
        }
        if (mapping.entity?.old) {
            await dropColumnIfExists(queryRunner, mapping.table, mapping.entity.old);
        }
        if (mapping.item?.old) {
            await dropColumnIfExists(queryRunner, mapping.table, mapping.item.old);
        }
    }

    /**
     * Restore one frozen legacy mapping while the enclosing empty-payload reversal still retains Profiles.
     * Use queryRunner to add old User/Guest/entity/item columns, apply historical COALESCE copies, then
     * remove the corresponding shared columns. Existing legacy destinations take precedence and parent
     * lookup is conditional on installed Profile metadata. No claim of arbitrary populated lossless recovery
     * is made; the enclosing preflight rejects retained payload before these statements can run.
     */
    private async migrateRelationColumnsDown(queryRunner: QueryRunner, mapping: RelationMapping): Promise<void> {

        // Recreate destinations first. Profile lookup must finish before the shared
        // profile table is removed by the enclosing rollback.
        const hasProfiles = await tableExists(queryRunner, 'profiles');

        if (mapping.profile?.oldUser) {
            await addColumnIfNotExists(queryRunner, mapping.table, mapping.profile.oldUser, 'int', 'NULL');
        }
        if (mapping.profile?.oldGuest) {
            await addColumnIfNotExists(queryRunner, mapping.table, mapping.profile.oldGuest, 'varchar(36)', 'NULL');
        }

        if (mapping.entity) {
            await addColumnIfNotExists(queryRunner, mapping.table, mapping.entity.old, mapping.entity.type, 'NULL');
        }
        if (mapping.item) {
            await addColumnIfNotExists(queryRunner, mapping.table, mapping.item.old, mapping.item.type, 'NULL');
        }

        if (hasProfiles && mapping.profile && await columnExists(queryRunner, mapping.table, 'profile_id')) {
            if (mapping.profile.oldUser) {
                await queryRunner.query(
                    `UPDATE \`${mapping.table}\` t
                        LEFT JOIN \`profiles\` p ON p.id = t.profile_id
                     SET t.\`${mapping.profile.oldUser}\` = COALESCE(t.\`${mapping.profile.oldUser}\`, p.user_id)
                     WHERE t.profile_id IS NOT NULL`
                );
            }
            if (mapping.profile.oldGuest) {
                await queryRunner.query(
                    `UPDATE \`${mapping.table}\` t
                        LEFT JOIN \`profiles\` p ON p.id = t.profile_id
                     SET t.\`${mapping.profile.oldGuest}\` = COALESCE(t.\`${mapping.profile.oldGuest}\`, p.guest_id)
                     WHERE t.profile_id IS NOT NULL`
                );
            }
        }

        // Preserve existing legacy values while copying back entity/item identifiers,
        // then remove the corresponding shared columns.
        if (mapping.entity && await columnExists(queryRunner, mapping.table, 'entity_id')) {
            await queryRunner.query(
                `UPDATE \`${mapping.table}\`
                 SET \`${mapping.entity.old}\` = COALESCE(\`${mapping.entity.old}\`, \`entity_id\`)
                 WHERE \`${mapping.entity.old}\` IS NULL`
            );

            await dropColumnIfExists(queryRunner, mapping.table, 'entity_id');
        }

        if (mapping.item && await columnExists(queryRunner, mapping.table, 'item_id')) {
            await queryRunner.query(
                `UPDATE \`${mapping.table}\`
                 SET \`${mapping.item.old}\` = COALESCE(\`${mapping.item.old}\`, \`item_id\`)
                 WHERE \`${mapping.item.old}\` IS NULL`
            );

            await dropColumnIfExists(queryRunner, mapping.table, 'item_id');
        }

        await dropColumnIfExists(queryRunner, mapping.table, 'profile_id');
    }

    /**
     * Introduce Profiles and migrate all frozen dependent references after complete read-only upgrade admission.
     * Use queryRunner to retain exact target indexes/protected owner FKs, temporarily disable FK checking,
     * create missing default account Profiles with saved audit times, convert owners/relations/admin identity
     * and apply declared Activity/Survey label/audit changes before rebuilding keys. finally restores FK
     * checking on success or failure; native partial DDL is not undone. Recorded migration history and
     * invocation remain with the TypeORM caller rather than a separate replay mechanism here.
     */
    public async up(queryRunner: QueryRunner): Promise<void> {
        const hasPredecessorPermissions = await hasPredecessorPermissionTables(queryRunner);

        // These inventories preserve the original constraint/index and table order;
        // dependent references are rebuilt only after their data has been converted.
        const oldForeignKeys = [
            ['drivers_items', 'FK_357c0fbec24aac87ee423ba5168'],
            ['drivers_items', 'FK_ccd3f1ec65169179b395e5ba903'],
            ['drivers_items', 'FK_ee27f34d81abc82359683f84e38'],
            ['drivers_assignments', 'FK_33c32c9f3dbd2e9eaa63b7f08bf'],
            ['drivers_assignments', 'FK_797f953903af106421d5f2cada2'],
            ['drivers_assignments', 'FK_dc269892d22b330ef2c60aead83'],
            ['drivers_lists', 'FK_f124e3b4cbdb69f28f796e1cc99'],
            ['packing_items', 'FK_6207edc397ed15fcbf1b87b1927'],
            ['packing_items', 'FK_9cbf247de70a55b58841e7b0941'],
            ['packing_items', 'FK_a0bad64d810ac4e76c23b86785d'],
            ['packing_assignments', 'FK_574be0a35d91af3bac4e3f5ee73'],
            ['packing_assignments', 'FK_99ffd07a41b38d3a13aadd7ce74'],
            ['packing_assignments', 'FK_c217003837bbf8a7b3a2c1eeb80'],
            ['packing_lists', 'FK_a801f486411025640abc78bbd91'],
            ['event_reg_links', 'FK_a2b8c0843d19876a98b16b8461f'],
            ['event_reg_links', 'FK_febc2c20c1ea64180fa09040f28'],
            ['event_registrations', 'FK_52165ba60768fd87815d733e562'],
            ['event_registrations', 'FK_e42ba7c85b05c49c8de4f360543'],
            ['events', 'FK_918130b4f882fda431503d6f4e0'],
            ['activity_slot_role', 'FK_0302a1df8a7c1ea8bc3cd8f98f0'],
            ['activity_slots', 'FK_01ebc30d7c6c9f3c764be121cda'],
            ['activity_slots', 'FK_46f987c26b60e3396f22d53735e'],
            ['activity_slots', 'FK_c4e8f0a94193ce0883305a90e88'],
            ['activity_assignment_recommendations', 'FK_0e34a6eb8333caef959e50f1682'],
            ['activity_assignment_recommendations', 'FK_3a84aa083a3749f16515d67b131'],
            ['activity_assignment_recommendations', 'FK_44fca84f2c94b85a4aa0f857af4'],
            ['activity_assignment_recommendations', 'FK_caa6eb650afe861c890f134afa9'],
            ['activity_plan_requirements', 'FK_3e411697f33a4269726c347d12d'],
            ['activity_plan_requirement_overrides', 'FK_d0ca8a723a711cac289a0572660'],
            ['activity_plan_requirement_overrides', 'FK_d6ad3e7aaa1d11ef848f03a80e5'],
            ['activity_plan_requirement_overrides', 'FK_eaed15cf3bb93c39608b4fcd38b'],
            ['activity_plan_text_fields', 'FK_bfaec999480077e410bddc977b3'],
            ['activity_plans', 'FK_d4636d5c694bae3fd270f7c266f'],
            ['activity_roles', 'FK_f8218a37990e864e813f6451487'],
            ['activity_assignments', 'FK_9e96938fab1057b20f085550ed0'],
            ['activity_assignments', 'FK_aec8db1f4174e3b0f6bfc8fad09'],
            ['activity_assignments', 'FK_b56fb307a2d9170d1fd91d53240'],
            ['activity_assignments', 'FK_c9be315fed7f07cfc32196eb73d'],
            ['entity_admin_assignments', 'FK_d9e6ddc59fdf807a57068e4a717'],
            ['survey_responses', 'FK_14bcf49cc71d7f857892abbfb0e'],
            ['survey_responses', 'FK_15c9124bfeb633545c5de42edb6'],
            ['survey_responses', 'FK_235dcfd351bc1eb6d12894b7e8f'],
            ['survey_responses', 'FK_2b4e3f83ce0b4a0d7617ac0cd44'],
            ['survey_combinations', 'FK_c0e64c6fe4352a75372af4e98be'],
            ['surveys', 'FK_9532b923178387169ff592c12a9']
        ] as const;

        // Legacy uniqueness is retired only after projected complete keys have passed duplicate checks.
        const oldUniqueIndexes = [
            ['drivers_assignments', 'uk_driver_assignment_user'],
            ['drivers_assignments', 'uk_driver_assignment_guest'],
            ['packing_assignments', 'uk_packing_assignment_user'],
            ['packing_assignments', 'uk_packing_assignment_guest'],
            ['event_registrations', 'uk_event_participant'],
            ['activity_slot_role', 'unique_act_slot_role_map'],
            ['activity_plan_requirements', 'uk_plan_role'],
            ['activity_plan_requirement_overrides', 'uk_plan_participant_role'],
            ['activity_roles', 'act_roles_name_plan'],
            ['activity_assignments', 'uk_unique_activity_assignment_user'],
            ['activity_assignments', 'uk_activity_assignment_guest'],
            ['entity_admin_assignments', 'uk_entity_admin_assignment_user'],
            ['survey_combinations', 'combinations_single_entry']
        ] as const;

        // One frozen mapping inventory drives both preflight projection and actual relation-column backfills.
        const mappings: RelationMapping[] = [
            {
                table: 'drivers_items',
                profile: {oldUser: 'user_id', oldGuest: 'guest_id'},
                entity: {old: 'list_id', type: 'varchar(36)'}
            },
            {
                table: 'drivers_assignments',
                profile: {oldUser: 'user_id', oldGuest: 'guest_id'},
                entity: {old: 'list_id', type: 'varchar(36)'}
            },
            {
                table: 'packing_items',
                profile: {oldUser: 'user_id', oldGuest: 'guest_id'},
                entity: {old: 'list_id', type: 'varchar(36)'}
            },
            {
                table: 'packing_assignments',
                profile: {oldUser: 'user_id', oldGuest: 'guest_id'},
                entity: {old: 'list_id', type: 'varchar(36)'}
            },
            {table: 'event_reg_links', profile: {oldUser: 'user_id', oldGuest: 'guest_id'}},
            {table: 'event_registrations', profile: {oldUser: 'user_id', oldGuest: 'guest_id'}},
            {table: 'activity_slot_role', item: {old: 'slot_id', type: 'varchar(36)'}},
            {
                table: 'activity_slots',
                profile: {oldUser: 'user_id', oldGuest: 'guest_id'},
                entity: {old: 'plan_id', type: 'varchar(36)'}
            },
            {
                table: 'activity_assignment_recommendations',
                profile: {oldUser: 'user_id', oldGuest: 'guest_id'},
                item: {old: 'slot_id', type: 'varchar(36)'},
                entity: {old: 'plan_id', type: 'varchar(36)'}
            },
            {table: 'activity_plan_requirements', entity: {old: 'plan_id', type: 'varchar(36)'}},
            {
                table: 'activity_plan_requirement_overrides',
                profile: {oldUser: 'user_id', oldGuest: 'guest_id'},
                entity: {old: 'plan_id', type: 'varchar(36)'}
            },
            {table: 'activity_plan_text_fields', entity: {old: 'plan_id', type: 'varchar(36)'}},
            {table: 'activity_roles', entity: {old: 'plan_id', type: 'varchar(36)'}},
            {
                table: 'activity_assignments',
                profile: {oldUser: 'user_id', oldGuest: 'guest_id'},
                item: {old: 'slot_id', type: 'varchar(36)'},
                entity: {old: 'plan_id', type: 'varchar(36)'}
            },
            {
                table: 'survey_responses',
                profile: {oldUser: 'user_id', oldGuest: 'guest_id'},
                item: {old: 'combination_id', type: 'int'},
                entity: {old: 'survey_id', type: 'varchar(36)'}
            },
            {table: 'survey_combinations', entity: {old: 'survey_id', type: 'varchar(36)'}}
        ];

        // Final logical keys use admitted shared columns and the updated Activity/Survey labels.
        const newIndexes: IndexDef[] = [
            {
                table: 'activity_slot_role',
                name: 'unique_act_slot_role_map',
                columns: '`item_id`, `role_id`',
                unique: true
            },
            {
                table: 'activity_plan_requirements',
                name: 'uk_plan_role',
                columns: '`entity_id`, `role_id`',
                unique: true
            },
            {
                table: 'activity_plan_requirement_overrides',
                name: 'uk_plan_participant_role',
                columns: '`entity_id`, `profile_id`, `role_id`', unique: true
            },
            {table: 'activity_roles', name: 'act_roles_name_plan', columns: '`title`, `entity_id`', unique: true},
            {
                table: 'entity_admin_assignments',
                name: 'uk_entity_admin_assignment_user',
                columns: '`entity_type`, `entity_id`, `profile_id`', unique: true
            },
            {
                table: 'survey_combinations',
                name: 'combinations_single_entry',
                columns: '`WEEKDAY`, `entity_id`, `nth_week`', unique: true
            },
        ];

        // Supporting indexes must exist before retiring old uniqueness on still-referenced columns.
        const prioNewIndexes: IndexDef[] = [
            {
                table: 'drivers_assignments',
                name: 'FK_b2fa5cb20b56122626e22bce5ee',
                columns: '`item_id`', unique: false
            },
            {
                table: 'event_registrations',
                name: 'FK_28b0a253c87a80a4b013c437f7d',
                columns: '`event_id`',
                unique: false
            },
            {
                table: 'packing_assignments',
                name: 'FK_8424e042fc819f09baadaf30bb8',
                columns: '`item_id`',
                unique: false
            }
        ]

        // Frozen reference actions preserve each feature's intended account/Profile/root lifetime.
        const newForeignKeys: ForeignKeyDef[] = [
            {
                table: 'profiles',
                name: 'FK_9e432b7df0d182f8d292902d1a2',
                definition: 'FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE'
            },
            {
                table: 'profiles',
                name: 'FK_74c607202390168d8cb82bfd1eb',
                definition: 'FOREIGN KEY (`guest_id`) REFERENCES `guests` (`id`) ON DELETE SET NULL ON UPDATE CASCADE'
            },
            {
                table: 'drivers_items',
                name: 'FK_65f5d44f8502c7993c5909abf46',
                definition: 'FOREIGN KEY (`profile_id`) REFERENCES `profiles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'drivers_items',
                name: 'FK_60fe7fbeb7989e3d57e25497433',
                definition: 'FOREIGN KEY (`entity_id`) REFERENCES `drivers_lists` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'drivers_assignments',
                name: 'FK_7dd7dc3d7513cf40f4969f62d59',
                definition: 'FOREIGN KEY (`profile_id`) REFERENCES `profiles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'drivers_assignments',
                name: 'FK_632373c9b9b3e96655056a5e84b',
                definition: 'FOREIGN KEY (`entity_id`) REFERENCES `drivers_lists` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'drivers_lists',
                name: 'FK_f124e3b4cbdb69f28f796e1cc99',
                definition: 'FOREIGN KEY (`owner_id`) REFERENCES `profiles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'packing_items',
                name: 'FK_d6105c3023345bcce04315a5348',
                definition: 'FOREIGN KEY (`profile_id`) REFERENCES `profiles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'packing_items',
                name: 'FK_4071e785ceac4c6d7099dba956c',
                definition: 'FOREIGN KEY (`entity_id`) REFERENCES `packing_lists` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'packing_assignments',
                name: 'FK_08a98dc969604d0f178d7c0cdc6',
                definition: 'FOREIGN KEY (`profile_id`) REFERENCES `profiles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'packing_assignments',
                name: 'FK_806cf12016987469923cc77a3b4',
                definition: 'FOREIGN KEY (`entity_id`) REFERENCES `packing_lists` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'packing_lists',
                name: 'FK_a801f486411025640abc78bbd91',
                definition: 'FOREIGN KEY (`owner_id`) REFERENCES `profiles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'event_reg_links',
                name: 'FK_4dfdcde929610d6b678eb836cc2',
                definition: 'FOREIGN KEY (`profile_id`) REFERENCES `profiles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'event_registrations',
                name: 'FK_b074710f3b4c3aca254d0abe3e3',
                definition: 'FOREIGN KEY (`profile_id`) REFERENCES `profiles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'events',
                name: 'FK_918130b4f882fda431503d6f4e0',
                definition: 'FOREIGN KEY (`owner_id`) REFERENCES `profiles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'activity_slot_role',
                name: 'FK_1ed51ea6ae527bc884ad9861fea',
                definition: 'FOREIGN KEY (`item_id`) REFERENCES `activity_slots` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'activity_slots',
                name: 'FK_e579c5629494fd4d816c50c667b',
                definition: 'FOREIGN KEY (`profile_id`) REFERENCES `profiles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'activity_slots',
                name: 'FK_68a28d504f04eec65cf934c90ea',
                definition: 'FOREIGN KEY (`entity_id`) REFERENCES `activity_plans` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'activity_assignment_recommendations',
                name: 'FK_2e18c15367e05aee82757393d95',
                definition: 'FOREIGN KEY (`profile_id`) REFERENCES `profiles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'activity_assignment_recommendations',
                name: 'FK_1a55a0030ef6b7b86196836d662',
                definition: 'FOREIGN KEY (`item_id`) REFERENCES `activity_slots` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'activity_assignment_recommendations',
                name: 'FK_6570f82bd747c7f97ba98b142b2',
                definition: 'FOREIGN KEY (`entity_id`) REFERENCES `activity_plans` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'activity_plan_requirements',
                name: 'FK_c7cb790d8ad53f2c7fe28a342ee',
                definition: 'FOREIGN KEY (`entity_id`) REFERENCES `activity_plans` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'activity_plan_requirement_overrides',
                name: 'FK_8d17c638d85a798f61ef1a61552',
                definition: 'FOREIGN KEY (`profile_id`) REFERENCES `profiles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'activity_plan_requirement_overrides',
                name: 'FK_649c9cf6e6fc5e58b31fe218931',
                definition: 'FOREIGN KEY (`entity_id`) REFERENCES `activity_plans` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'activity_plan_text_fields',
                name: 'FK_b52f7ff10af34cf2da73143d686',
                definition: 'FOREIGN KEY (`entity_id`) REFERENCES `activity_plans` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'activity_plans',
                name: 'FK_d4636d5c694bae3fd270f7c266f',
                definition: 'FOREIGN KEY (`owner_id`) REFERENCES `profiles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'activity_roles',
                name: 'FK_6891e834b28f40fa0bb3e35cc46',
                definition: 'FOREIGN KEY (`entity_id`) REFERENCES `activity_plans` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'activity_assignments',
                name: 'FK_6d9982498d8251bef63c3a50209',
                definition: 'FOREIGN KEY (`profile_id`) REFERENCES `profiles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'activity_assignments',
                name: 'FK_fa9ac67f0e40ba558ced367f643',
                definition: 'FOREIGN KEY (`item_id`) REFERENCES `activity_slots` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'activity_assignments',
                name: 'FK_7506e0df035e88c0245f6321bd4',
                definition: 'FOREIGN KEY (`entity_id`) REFERENCES `activity_plans` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'entity_admin_assignments',
                name: 'FK_8c6662705ae5eb730b1fb9c9a61',
                definition: 'FOREIGN KEY (`profile_id`) REFERENCES `profiles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'survey_responses',
                name: 'FK_8c6c1e7621847e0136637c8e531',
                definition: 'FOREIGN KEY (`profile_id`) REFERENCES `profiles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'survey_responses',
                name: 'FK_e4c476f0c2aba82738e89bbd41a',
                definition: 'FOREIGN KEY (`item_id`) REFERENCES `survey_combinations` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'survey_responses',
                name: 'FK_af45d53d0468a292c0d19edc731',
                definition: 'FOREIGN KEY (`entity_id`) REFERENCES `surveys` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'survey_combinations',
                name: 'FK_5ba76f6069cd86d911d3f7025c0',
                definition: 'FOREIGN KEY (`profile_id`) REFERENCES `profiles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'survey_combinations',
                name: 'FK_fd1e0eb96ae7d76e1c85363e726',
                definition: 'FOREIGN KEY (`entity_id`) REFERENCES `surveys` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'surveys',
                name: 'FK_9532b923178387169ff592c12a9',
                definition: 'FOREIGN KEY (`owner_id`) REFERENCES `profiles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            }
        ];

        // A synchronized schema omits only the predecessor permission relations from the frozen inventories.
        const finalIndexes = hasPredecessorPermissions ? newIndexes : newIndexes.filter(index => index.table !== 'entity_admin_assignments');
        const finalForeignKeys = hasPredecessorPermissions ? newForeignKeys : newForeignKeys.filter(key => key.table !== 'entity_admin_assignments');
        const owners = await this.preflightUp(queryRunner, mappings, [...prioNewIndexes, ...finalIndexes], finalForeignKeys, hasPredecessorPermissions);

        // A current bootstrap or admitted retry can already have the final key.
        // Retain only an exact physical match: dropping it can orphan the index
        // support of a still-current FK even while FOREIGN_KEY_CHECKS is disabled.
        // Resolve this complete read-only plan before the first schema mutation.
        const retainedTargetIndexes = new Set<string>();
        for (const [table, name] of oldUniqueIndexes) {
            const target = finalIndexes.find(index => index.table === table && index.name === name);
            if (!target) continue;
            const columns = [...target.columns.matchAll(/`([^`]+)`/gu)].map(match => match[1]!);
            if (await migrationIndexMatches(queryRunner, table, name, columns, target.unique)) {
                retainedTargetIndexes.add(`${table}.${name}`);
            }
        }

        // MariaDB constraint names compare without case; retain the actual spelling for DDL.
        const protectedOwnerKeys = new Set(owners.flatMap(owner => owner.protectedForeignKeys.map(name => `${owner.table}.${name}`.toLowerCase())));

        // Temporarily release old references, create profiles and migrate their
        // consumers before installing the replacement indexes and foreign keys.
        await queryRunner.query('SET FOREIGN_KEY_CHECKS = 0');
        try {
            for (const [table, fk] of oldForeignKeys) {
                if (!hasPredecessorPermissions && table === 'entity_admin_assignments') continue;
                if (protectedOwnerKeys.has(`${table}.${fk}`.toLowerCase())) continue;
                await dropFkConstraintIfExists(queryRunner, table, fk);
            }

            for (const index of prioNewIndexes) {
                if (index.unique) {
                    await createUniqueIndexIfNotExists(queryRunner, index.table, index.name, index.columns);
                } else {
                    await createIndexIfNotExists(queryRunner, index.table, index.name, index.columns);
                }
            }

            for (const [table, index] of oldUniqueIndexes) {
                if (!hasPredecessorPermissions && table === 'entity_admin_assignments') continue;
                if (!retainedTargetIndexes.has(`${table}.${index}`)) await dropIndexIfExists(queryRunner, table, index);
            }

            // Create missing Profile storage, then backfill only absent User/Guest mappings with original account audit times.
            await this.ensureProfileTable(queryRunner);

            await queryRunner.query(`INSERT INTO \`profiles\` (\`id\`, \`name\`, \`migration_token\`,
                                                               \`migration_token_expiration\`,
                                                               \`default_for_owner\`, \`user_id\`, \`guest_id\`,
                                                               \`created_at\`, \`updated_at\`)
                                     SELECT UUID(),
                                            LEFT(COALESCE(NULLIF(TRIM(u.name), ''), u.username), 50),
                                            NULL,
                                            NULL,
                                            1,
                                            u.id,
                                            NULL,
                                            u.created_at,
                                            u.updated_at
                                     FROM \`users\` u
                                              LEFT JOIN \`profiles\` p ON p.user_id = u.id
                                     WHERE p.user_id IS NULL`);

            await queryRunner.query(`INSERT INTO \`profiles\` (\`id\`, \`name\`, \`migration_token\`,
                                                               \`migration_token_expiration\`,
                                                               \`default_for_owner\`, \`user_id\`, \`guest_id\`,
                                                               \`created_at\`, \`updated_at\`)
                                     SELECT UUID(),
                                            LEFT(g.username, 50),
                                            NULL,
                                            NULL,
                                            1,
                                            NULL,
                                            g.id,
                                            g.created_at,
                                            g.updated_at
                                     FROM \`guests\` g
                                              LEFT JOIN \`profiles\` p ON p.guest_id = g.id
                                     WHERE p.guest_id IS NULL`);

            // Proven numeric owners move through verified temporary references; existing Profile-owned roots remain unchanged.
            for (const owner of owners) await this.migrateOwnerToProfile(queryRunner, owner);

            // Administrator attribution has both historical branches only when the predecessor tables exist.
            if (hasPredecessorPermissions) {
                await addColumnIfNotExists(queryRunner, 'entity_admin_assignments', 'profile_id', 'varchar(36)', 'NULL');
                if (await columnExists(queryRunner, 'entity_admin_assignments', 'user_id')) {
                    await queryRunner.query(`UPDATE \`entity_admin_assignments\` e
                        LEFT JOIN \`profiles\` p ON p.user_id = e.user_id
                                             SET e.profile_id = COALESCE(e.profile_id, p.id)${await this.timestampAssignments(queryRunner, 'entity_admin_assignments', 'e')}
                                             WHERE e.profile_id IS NULL`);
                    await dropColumnIfExists(queryRunner, 'entity_admin_assignments', 'user_id');
                } else {
                    const profileType = await this.getColumnType(queryRunner, 'entity_admin_assignments', 'profile_id');
                    if (profileType === 'int' || profileType === 'bigint' || profileType === 'smallint') {
                        await addColumnIfNotExists(queryRunner, 'entity_admin_assignments', 'profile_uuid', 'varchar(36)', 'NULL');
                        await queryRunner.query(`UPDATE \`entity_admin_assignments\` e
                            LEFT JOIN \`profiles\` p ON p.user_id = e.profile_id
                                                 SET e.profile_uuid = COALESCE(e.profile_uuid, p.id)${await this.timestampAssignments(queryRunner, 'entity_admin_assignments', 'e')}
                                                 WHERE e.profile_id IS NOT NULL`);
                        await dropColumnIfExists(queryRunner, 'entity_admin_assignments', 'profile_id');
                        await queryRunner.query('ALTER TABLE `entity_admin_assignments` CHANGE `profile_uuid` `profile_id` varchar(36) NULL');
                    }
                }
            }

            // Copy each admitted feature destination before its original identity columns can be retired.
            for (const mapping of mappings) {
                await this.migrateRelationColumnsUp(queryRunner, mapping);
            }

            // Preserve Activity role names as titles, using the frozen ID fallback only where no label existed.
            await addColumnIfNotExists(queryRunner, 'activity_roles', 'title', 'varchar(255)', 'NULL');
            if (await columnExists(queryRunner, 'activity_roles', 'name')) {
                await queryRunner.query(`UPDATE \`activity_roles\` SET \`title\` = COALESCE(\`title\`, \`name\`)${await this.timestampAssignments(queryRunner, 'activity_roles')} WHERE \`title\` IS NULL`);
                await dropColumnIfExists(queryRunner, 'activity_roles', 'name');
            }
            await queryRunner.query(`UPDATE \`activity_roles\` SET \`title\` = COALESCE(\`title\`, CONCAT(\`id\`, ':role'))${await this.timestampAssignments(queryRunner, 'activity_roles')} WHERE \`title\` IS NULL`);
            await queryRunner.query('ALTER TABLE `activity_roles` CHANGE `title` `title` varchar(255) NOT NULL');

            // Survey display fields use retained weekday/week position only when the original title is missing.
            await addColumnIfNotExists(queryRunner, 'survey_combinations', 'title', 'varchar(255)', 'NULL');
            await addColumnIfNotExists(queryRunner, 'survey_combinations', 'description', 'varchar(255)', 'NULL');
            await addColumnIfNotExists(queryRunner, 'survey_combinations', 'profile_id', 'varchar(36)', 'NULL');
            await queryRunner.query(`UPDATE \`survey_combinations\`
                                     SET \`title\` = COALESCE(\`title\`, CONCAT(\`WEEKDAY\`, ' ', \`nth_week\`))${await this.timestampAssignments(queryRunner, 'survey_combinations')}
                                     WHERE \`title\` IS NULL`);
            await queryRunner.query('ALTER TABLE `survey_combinations` CHANGE `title` `title` varchar(255) NOT NULL');

            // Complete preflight already proved these descriptions fit the frozen varchar definitions and encoding.
            if (await columnExists(queryRunner, 'activity_slots', 'description')) {
                await queryRunner.query('ALTER TABLE `activity_slots` CHANGE `description` `description` varchar(255) NULL');
            }
            if (await columnExists(queryRunner, 'activity_roles', 'description')) {
                await queryRunner.query('ALTER TABLE `activity_roles` CHANGE `description` `description` varchar(255) NULL');
            }

            // Change the legacy audit spelling while retaining its exact value and suppressing other automatic updates.
            if (await columnExists(queryRunner, 'activity_assignments', 'updatedAt')) {
                await addColumnIfNotExists(queryRunner, 'activity_assignments', 'updated_at', 'timestamp(6)', 'NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)');
                await queryRunner.query(`UPDATE \`activity_assignments\` SET \`updated_at\` = \`updatedAt\`${await this.timestampAssignments(queryRunner, 'activity_assignments', '', ['updated_at'])} WHERE \`updatedAt\` IS NOT NULL`);
                await dropColumnIfExists(queryRunner, 'activity_assignments', 'updatedAt');
            }

            // Install final uniqueness only after every admitted row/label projection has been materialized.
            for (const index of finalIndexes) {
                if (index.unique) {
                    await createUniqueIndexIfNotExists(queryRunner, index.table, index.name, index.columns);
                } else {
                    await createIndexIfNotExists(queryRunner, index.table, index.name, index.columns);
                }
            }

            // Protected Profile-owner FKs remain installed; other final references follow the frozen inventory.
            for (const fk of finalForeignKeys) {
                if (fk.definition.startsWith('FOREIGN KEY (`owner_id`)')
                    && owners.some(owner => owner.table === fk.table && owner.kind === 'profile' && owner.protectedForeignKeys.length > 0)) continue;
                await createConstraintIfNotExists(queryRunner, fk.table, fk.name, fk.definition);
            }
        } finally {

            // Restore the previously proved enabled setting; this does not undo independently committed DDL.
            await queryRunner.query('SET FOREIGN_KEY_CHECKS = 1');
        }
    }

    /**
     * Restore the frozen predecessor schema only after complete affected-payload emptiness admission.
     * Use queryRunner to disable FK checking, retire new constraints/indexes, restore historical relation/
     * label/audit/owner columns while Profiles remain available, then remove Profile storage and rebuild old
     * keys. finally reenables checking on success or failure. No populated history is truncated or deleted
     * to force this path; a failed DDL prefix remains an actual migration recovery concern rather than an inferred rollback.
     */
    public async down(queryRunner: QueryRunner): Promise<void> {

        // Rollback uses its own historical mappings and index definitions rather
        // than assuming every new reference has a symmetric legacy equivalent.
        const newForeignKeys = [
            ['surveys', 'FK_9532b923178387169ff592c12a9'],
            ['survey_combinations', 'FK_fd1e0eb96ae7d76e1c85363e726'],
            ['survey_combinations', 'FK_5ba76f6069cd86d911d3f7025c0'],
            ['survey_responses', 'FK_af45d53d0468a292c0d19edc731'],
            ['survey_responses', 'FK_e4c476f0c2aba82738e89bbd41a'],
            ['survey_responses', 'FK_8c6c1e7621847e0136637c8e531'],
            ['entity_admin_assignments', 'FK_8c6662705ae5eb730b1fb9c9a61'],
            ['activity_assignments', 'FK_7506e0df035e88c0245f6321bd4'],
            ['activity_assignments', 'FK_fa9ac67f0e40ba558ced367f643'],
            ['activity_assignments', 'FK_6d9982498d8251bef63c3a50209'],
            ['activity_roles', 'FK_6891e834b28f40fa0bb3e35cc46'],
            ['activity_plans', 'FK_d4636d5c694bae3fd270f7c266f'],
            ['activity_plan_text_fields', 'FK_b52f7ff10af34cf2da73143d686'],
            ['activity_plan_requirement_overrides', 'FK_649c9cf6e6fc5e58b31fe218931'],
            ['activity_plan_requirement_overrides', 'FK_8d17c638d85a798f61ef1a61552'],
            ['activity_plan_requirements', 'FK_c7cb790d8ad53f2c7fe28a342ee'],
            ['activity_assignment_recommendations', 'FK_6570f82bd747c7f97ba98b142b2'],
            ['activity_assignment_recommendations', 'FK_1a55a0030ef6b7b86196836d662'],
            ['activity_assignment_recommendations', 'FK_2e18c15367e05aee82757393d95'],
            ['activity_slots', 'FK_68a28d504f04eec65cf934c90ea'],
            ['activity_slots', 'FK_e579c5629494fd4d816c50c667b'],
            ['activity_slot_role', 'FK_1ed51ea6ae527bc884ad9861fea'],
            ['events', 'FK_918130b4f882fda431503d6f4e0'],
            ['event_registrations', 'FK_b074710f3b4c3aca254d0abe3e3'],
            ['event_reg_links', 'FK_4dfdcde929610d6b678eb836cc2'],
            ['packing_lists', 'FK_a801f486411025640abc78bbd91'],
            ['packing_assignments', 'FK_806cf12016987469923cc77a3b4'],
            ['packing_assignments', 'FK_08a98dc969604d0f178d7c0cdc6'],
            ['packing_items', 'FK_4071e785ceac4c6d7099dba956c'],
            ['packing_items', 'FK_d6105c3023345bcce04315a5348'],
            ['drivers_lists', 'FK_f124e3b4cbdb69f28f796e1cc99'],
            ['drivers_assignments', 'FK_632373c9b9b3e96655056a5e84b'],
            ['drivers_assignments', 'FK_7dd7dc3d7513cf40f4969f62d59'],
            ['drivers_items', 'FK_60fe7fbeb7989e3d57e25497433'],
            ['drivers_items', 'FK_65f5d44f8502c7993c5909abf46'],
            ['profiles', 'FK_74c607202390168d8cb82bfd1eb'],
            ['profiles', 'FK_9e432b7df0d182f8d292902d1a2']
        ] as const;

        const newUniqueIndexes = [
            ['survey_combinations', 'combinations_single_entry'],
            ['entity_admin_assignments', 'uk_entity_admin_assignment_user'],
            ['activity_roles', 'act_roles_name_plan'],
            ['activity_plan_requirement_overrides', 'uk_plan_participant_role'],
            ['activity_plan_requirements', 'uk_plan_role'],
            ['activity_slot_role', 'unique_act_slot_role_map'],
            ['drivers_assignments', 'FK_b2fa5cb20b56122626e22bce5ee'],
            ['event_registrations', 'FK_28b0a253c87a80a4b013c437f7d'],
            ['packing_assignments', 'FK_8424e042fc819f09baadaf30bb8'],
        ] as const;

        const mappings: RelationMapping[] = [
            {table: 'survey_combinations', entity: {old: 'survey_id', type: 'varchar(36)'}},
            {
                table: 'survey_responses',
                profile: {oldUser: 'user_id', oldGuest: 'guest_id'},
                item: {old: 'combination_id', type: 'int'},
                entity: {old: 'survey_id', type: 'varchar(36)'}
            },
            {
                table: 'activity_assignments',
                profile: {oldUser: 'user_id', oldGuest: 'guest_id'},
                item: {old: 'slot_id', type: 'varchar(36)'},
                entity: {old: 'plan_id', type: 'varchar(36)'}
            },
            {table: 'activity_roles', entity: {old: 'plan_id', type: 'varchar(36)'}},
            {table: 'activity_plan_text_fields', entity: {old: 'plan_id', type: 'varchar(36)'}},
            {
                table: 'activity_plan_requirement_overrides',
                profile: {oldUser: 'user_id', oldGuest: 'guest_id'},
                entity: {old: 'plan_id', type: 'varchar(36)'}
            },
            {table: 'activity_plan_requirements', entity: {old: 'plan_id', type: 'varchar(36)'}},
            {
                table: 'activity_assignment_recommendations',
                profile: {oldUser: 'user_id', oldGuest: 'guest_id'},
                item: {old: 'slot_id', type: 'varchar(36)'},
                entity: {old: 'plan_id', type: 'varchar(36)'}
            },
            {
                table: 'activity_slots',
                profile: {oldUser: 'user_id', oldGuest: 'guest_id'},
                entity: {old: 'plan_id', type: 'varchar(36)'}
            },
            {table: 'activity_slot_role', item: {old: 'slot_id', type: 'varchar(36)'}},
            {table: 'event_registrations', profile: {oldUser: 'user_id', oldGuest: 'guest_id'}},
            {table: 'event_reg_links', profile: {oldUser: 'user_id', oldGuest: 'guest_id'}},
            {
                table: 'packing_assignments',
                profile: {oldUser: 'user_id', oldGuest: 'guest_id'},
                entity: {old: 'list_id', type: 'varchar(36)'}
            },
            {
                table: 'packing_items',
                profile: {oldUser: 'user_id', oldGuest: 'guest_id'},
                entity: {old: 'list_id', type: 'varchar(36)'}
            },
            {
                table: 'drivers_assignments',
                profile: {oldUser: 'user_id', oldGuest: 'guest_id'},
                entity: {old: 'list_id', type: 'varchar(36)'}
            },
            {
                table: 'drivers_items',
                profile: {oldUser: 'user_id', oldGuest: 'guest_id'},
                entity: {old: 'list_id', type: 'varchar(36)'}
            }
        ];

        const oldIndexes: IndexDef[] = [
            {
                table: 'drivers_assignments',
                name: 'uk_driver_assignment_user',
                columns: '`item_id`, `user_id`',
                unique: true
            },
            {
                table: 'drivers_assignments',
                name: 'uk_driver_assignment_guest',
                columns: '`item_id`, `guest_id`',
                unique: true
            },
            {
                table: 'packing_assignments',
                name: 'uk_packing_assignment_user',
                columns: '`item_id`, `user_id`',
                unique: true
            },
            {
                table: 'packing_assignments',
                name: 'uk_packing_assignment_guest',
                columns: '`item_id`, `guest_id`',
                unique: true
            },
            {
                table: 'event_registrations',
                name: 'uk_event_participant',
                columns: '`event_id`, `user_id`, `guest_id`',
                unique: true
            },
            {
                table: 'activity_slot_role',
                name: 'unique_act_slot_role_map',
                columns: '`slot_id`, `role_id`',
                unique: true
            },
            {table: 'activity_plan_requirements', name: 'uk_plan_role', columns: '`plan_id`, `role_id`', unique: true},
            {
                table: 'activity_plan_requirement_overrides',
                name: 'uk_plan_participant_role',
                columns: '`plan_id`, `user_id`, `guest_id`, `role_id`', unique: true
            },
            {table: 'activity_roles', name: 'act_roles_name_plan', columns: '`name`, `plan_id`', unique: true},
            {
                table: 'activity_assignments',
                name: 'uk_unique_activity_assignment_user',
                columns: '`slot_id`, `user_id`', unique: true
            },
            {
                table: 'activity_assignments',
                name: 'uk_activity_assignment_guest',
                columns: '`slot_id`, `guest_id`',
                unique: true
            },
            {
                table: 'entity_admin_assignments',
                name: 'uk_entity_admin_assignment_user',
                columns: '`entity_type`, `entity_id`, `user_id`', unique: true
            },
            {
                table: 'survey_combinations',
                name: 'combinations_single_entry',
                columns: '`WEEKDAY`, `survey_id`, `nth_week`', unique: true
            },
        ];

        const oldForeignKeys: ForeignKeyDef[] = [
            {
                table: 'surveys',
                name: 'FK_9532b923178387169ff592c12a9',
                definition: 'FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'survey_combinations',
                name: 'FK_c0e64c6fe4352a75372af4e98be',
                definition: 'FOREIGN KEY (`survey_id`) REFERENCES `surveys` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'survey_responses',
                name: 'FK_2b4e3f83ce0b4a0d7617ac0cd44',
                definition: 'FOREIGN KEY (`survey_id`) REFERENCES `surveys` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'survey_responses',
                name: 'FK_235dcfd351bc1eb6d12894b7e8f',
                definition: 'FOREIGN KEY (`combination_id`) REFERENCES `survey_combinations` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'survey_responses',
                name: 'FK_15c9124bfeb633545c5de42edb6',
                definition: 'FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT'
            },
            {
                table: 'survey_responses',
                name: 'FK_14bcf49cc71d7f857892abbfb0e',
                definition: 'FOREIGN KEY (`guest_id`) REFERENCES `guests` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT'
            },
            {
                table: 'entity_admin_assignments',
                name: 'FK_d9e6ddc59fdf807a57068e4a717',
                definition: 'FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'activity_assignments',
                name: 'FK_c9be315fed7f07cfc32196eb73d',
                definition: 'FOREIGN KEY (`plan_id`) REFERENCES `activity_plans` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'activity_assignments',
                name: 'FK_b56fb307a2d9170d1fd91d53240',
                definition: 'FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION'
            },
            {
                table: 'activity_assignments',
                name: 'FK_aec8db1f4174e3b0f6bfc8fad09',
                definition: 'FOREIGN KEY (`slot_id`) REFERENCES `activity_slots` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'activity_assignments',
                name: 'FK_9e96938fab1057b20f085550ed0',
                definition: 'FOREIGN KEY (`guest_id`) REFERENCES `guests` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION'
            },
            {
                table: 'activity_roles',
                name: 'FK_f8218a37990e864e813f6451487',
                definition: 'FOREIGN KEY (`plan_id`) REFERENCES `activity_plans` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION'
            },
            {
                table: 'activity_plans',
                name: 'FK_d4636d5c694bae3fd270f7c266f',
                definition: 'FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'activity_plan_text_fields',
                name: 'FK_bfaec999480077e410bddc977b3',
                definition: 'FOREIGN KEY (`plan_id`) REFERENCES `activity_plans` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'activity_plan_requirement_overrides',
                name: 'FK_eaed15cf3bb93c39608b4fcd38b',
                definition: 'FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION'
            },
            {
                table: 'activity_plan_requirement_overrides',
                name: 'FK_d6ad3e7aaa1d11ef848f03a80e5',
                definition: 'FOREIGN KEY (`guest_id`) REFERENCES `guests` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION'
            },
            {
                table: 'activity_plan_requirement_overrides',
                name: 'FK_d0ca8a723a711cac289a0572660',
                definition: 'FOREIGN KEY (`plan_id`) REFERENCES `activity_plans` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION'
            },
            {
                table: 'activity_plan_requirements',
                name: 'FK_3e411697f33a4269726c347d12d',
                definition: 'FOREIGN KEY (`plan_id`) REFERENCES `activity_plans` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION'
            },
            {
                table: 'activity_assignment_recommendations',
                name: 'FK_caa6eb650afe861c890f134afa9',
                definition: 'FOREIGN KEY (`guest_id`) REFERENCES `guests` (`id`) ON DELETE SET NULL ON UPDATE NO ACTION'
            },
            {
                table: 'activity_assignment_recommendations',
                name: 'FK_44fca84f2c94b85a4aa0f857af4',
                definition: 'FOREIGN KEY (`slot_id`) REFERENCES `activity_slots` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION'
            },
            {
                table: 'activity_assignment_recommendations',
                name: 'FK_3a84aa083a3749f16515d67b131',
                definition: 'FOREIGN KEY (`plan_id`) REFERENCES `activity_plans` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION'
            },
            {
                table: 'activity_assignment_recommendations',
                name: 'FK_0e34a6eb8333caef959e50f1682',
                definition: 'FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE NO ACTION'
            },
            {
                table: 'activity_slots',
                name: 'FK_c4e8f0a94193ce0883305a90e88',
                definition: 'FOREIGN KEY (`guest_id`) REFERENCES `guests` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT'
            },
            {
                table: 'activity_slots',
                name: 'FK_46f987c26b60e3396f22d53735e',
                definition: 'FOREIGN KEY (`plan_id`) REFERENCES `activity_plans` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION'
            },
            {
                table: 'activity_slots',
                name: 'FK_01ebc30d7c6c9f3c764be121cda',
                definition: 'FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT'
            },
            {
                table: 'activity_slot_role',
                name: 'FK_0302a1df8a7c1ea8bc3cd8f98f0',
                definition: 'FOREIGN KEY (`slot_id`) REFERENCES `activity_slots` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'events',
                name: 'FK_918130b4f882fda431503d6f4e0',
                definition: 'FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'event_registrations',
                name: 'FK_e42ba7c85b05c49c8de4f360543',
                definition: 'FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT'
            },
            {
                table: 'event_registrations',
                name: 'FK_52165ba60768fd87815d733e562',
                definition: 'FOREIGN KEY (`guest_id`) REFERENCES `guests` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT'
            },
            {
                table: 'event_reg_links',
                name: 'FK_febc2c20c1ea64180fa09040f28',
                definition: 'FOREIGN KEY (`guest_id`) REFERENCES `guests` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT'
            },
            {
                table: 'event_reg_links',
                name: 'FK_a2b8c0843d19876a98b16b8461f',
                definition: 'FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT'
            },
            {
                table: 'packing_lists',
                name: 'FK_a801f486411025640abc78bbd91',
                definition: 'FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'packing_assignments',
                name: 'FK_c217003837bbf8a7b3a2c1eeb80',
                definition: 'FOREIGN KEY (`guest_id`) REFERENCES `guests` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT'
            },
            {
                table: 'packing_assignments',
                name: 'FK_99ffd07a41b38d3a13aadd7ce74',
                definition: 'FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT'
            },
            {
                table: 'packing_assignments',
                name: 'FK_574be0a35d91af3bac4e3f5ee73',
                definition: 'FOREIGN KEY (`list_id`) REFERENCES `packing_lists` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT'
            },
            {
                table: 'packing_items',
                name: 'FK_a0bad64d810ac4e76c23b86785d',
                definition: 'FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT'
            },
            {
                table: 'packing_items',
                name: 'FK_9cbf247de70a55b58841e7b0941',
                definition: 'FOREIGN KEY (`guest_id`) REFERENCES `guests` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT'
            },
            {
                table: 'packing_items',
                name: 'FK_6207edc397ed15fcbf1b87b1927',
                definition: 'FOREIGN KEY (`list_id`) REFERENCES `packing_lists` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'drivers_lists',
                name: 'FK_f124e3b4cbdb69f28f796e1cc99',
                definition: 'FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'drivers_assignments',
                name: 'FK_dc269892d22b330ef2c60aead83',
                definition: 'FOREIGN KEY (`guest_id`) REFERENCES `guests` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT'
            },
            {
                table: 'drivers_assignments',
                name: 'FK_797f953903af106421d5f2cada2',
                definition: 'FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT'
            },
            {
                table: 'drivers_assignments',
                name: 'FK_33c32c9f3dbd2e9eaa63b7f08bf',
                definition: 'FOREIGN KEY (`list_id`) REFERENCES `drivers_lists` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'drivers_items',
                name: 'FK_ee27f34d81abc82359683f84e38',
                definition: 'FOREIGN KEY (`list_id`) REFERENCES `drivers_lists` (`id`) ON DELETE CASCADE ON UPDATE CASCADE'
            },
            {
                table: 'drivers_items',
                name: 'FK_ccd3f1ec65169179b395e5ba903',
                definition: 'FOREIGN KEY (`guest_id`) REFERENCES `guests` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT'
            },
            {
                table: 'drivers_items',
                name: 'FK_357c0fbec24aac87ee423ba5168',
                definition: 'FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT'
            }
        ];

        // Empty-payload admission finishes before enforcement, constraints or schema can change.
        await this.preflightDown(queryRunner, mappings.map(mapping => mapping.table));

        await queryRunner.query('SET FOREIGN_KEY_CHECKS = 0');
        try {

            // Retire new references and their supporting keys before reconstructing predecessor column names.
            for (const [table, fk] of newForeignKeys) {
                await dropFkConstraintIfExists(queryRunner, table, fk);
            }
            for (const [table, index] of newUniqueIndexes) {
                await dropIndexIfExists(queryRunner, table, index);
            }

            // Restore the predecessor audit field; enclosing emptiness admission prevents precision loss to saved rows.
            if (await columnExists(queryRunner, 'activity_assignments', 'updated_at')) {
                await addColumnIfNotExists(queryRunner, 'activity_assignments', 'updatedAt', 'timestamp', 'NOT NULL DEFAULT CURRENT_TIMESTAMP()');
                await queryRunner.query('UPDATE `activity_assignments` SET `updatedAt` = `updated_at` WHERE `updated_at` IS NOT NULL');
                await dropColumnIfExists(queryRunner, 'activity_assignments', 'updated_at');
            }

            // Recreate the old role label while its successor field is still available, before later title retirement.
            if (await columnExists(queryRunner, 'activity_roles', 'title')) {
                await addColumnIfNotExists(queryRunner, 'activity_roles', 'name', 'varchar(50)', 'NULL');
                await queryRunner.query('UPDATE `activity_roles` SET `name` = COALESCE(`name`, LEFT(`title`, 50)) WHERE `name` IS NULL');
            }

            // Administrator attribution returns to its historical User column before the shared Profile reference is removed.
            await addColumnIfNotExists(queryRunner, 'entity_admin_assignments', 'user_id', 'int', 'NULL');
            if (await tableExists(queryRunner, 'profiles') && await columnExists(queryRunner, 'entity_admin_assignments', 'profile_id')) {
                await queryRunner.query(`UPDATE \`entity_admin_assignments\` e
                    LEFT JOIN \`profiles\` p ON p.id = e.profile_id
                                         SET e.user_id = COALESCE(e.user_id, p.user_id)
                                         WHERE e.profile_id IS NOT NULL`);
            }
            await dropColumnIfExists(queryRunner, 'entity_admin_assignments', 'profile_id');

            // Profiles remain installed while each reverse mapping reconstructs its legacy account/parent columns.
            for (const mapping of mappings) {
                await this.migrateRelationColumnsDown(queryRunner, mapping);
            }

            // These additional Survey display fields have no predecessor counterpart; payload emptiness was required above.
            if (await columnExists(queryRunner, 'survey_combinations', 'title')) {
                await dropColumnIfExists(queryRunner, 'survey_combinations', 'title');
            }
            await dropColumnIfExists(queryRunner, 'survey_combinations', 'description');
            await dropColumnIfExists(queryRunner, 'survey_combinations', 'profile_id');

            if (await columnExists(queryRunner, 'activity_slots', 'description')) {
                await queryRunner.query('ALTER TABLE `activity_slots` CHANGE `description` `description` text NULL');
            }
            if (await columnExists(queryRunner, 'activity_roles', 'description')) {
                await queryRunner.query('ALTER TABLE `activity_roles` CHANGE `description` `description` text NULL');
            }
            if (await columnExists(queryRunner, 'activity_roles', 'name')) {
                await dropColumnIfExists(queryRunner, 'activity_roles', 'title');
                await queryRunner.query('ALTER TABLE `activity_roles` CHANGE `name` `name` varchar(50) NOT NULL');
            }

            // Root owner references must return to Users before the shared Profile table can be retired.
            await this.migrateOwnerToUser(queryRunner, 'drivers_lists');
            await this.migrateOwnerToUser(queryRunner, 'packing_lists');
            await this.migrateOwnerToUser(queryRunner, 'events');
            await this.migrateOwnerToUser(queryRunner, 'activity_plans');
            await this.migrateOwnerToUser(queryRunner, 'surveys');

            if (await tableExists(queryRunner, 'profiles')) {
                await dropIndexIfExists(queryRunner, 'profiles', 'REL_74c607202390168d8cb82bfd1e');
                await queryRunner.query('DROP TABLE IF EXISTS `profiles`');
            }

            // Reestablish the frozen predecessor indexes only after relation/label/owner storage is in place.
            for (const index of oldIndexes) {
                if (index.unique) {
                    await createUniqueIndexIfNotExists(queryRunner, index.table, index.name, index.columns);
                } else {
                    await createIndexIfNotExists(queryRunner, index.table, index.name, index.columns);
                }
            }

            // Restore original parent lifetimes and then reenable enforcement even when a native statement fails.
            for (const fk of oldForeignKeys) {
                await createConstraintIfNotExists(queryRunner, fk.table, fk.name, fk.definition);
            }
        } finally {

            // Reenable the setting proved at entry; earlier DDL failures retain their actual database outcome.
            await queryRunner.query('SET FOREIGN_KEY_CHECKS = 1');
        }
    }
}
