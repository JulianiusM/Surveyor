import type {MigrationInterface, QueryRunner, Table} from 'typeorm';
import {assertMigrationForeignKeyNameAvailable, getMigrationColumnStorage, sameMigrationColumnStorage} from '../modules/database/utils/migration-helper';

// This is the frozen November 2026 encoding, not an import of the future runtime compiler/catalogue.
const LAYOUT = 'ed2ff169655bb5f5da395c478074b7af412ec503dec2936d24a2684e609b9188';
const RESPONSIBILITIES = ['use', 'share', 'appoint', 'pass'];
const ROOTS = ['activity', 'drivers', 'event', 'packing', 'survey'];
const CAPABILITIES = [
    'resource.read', 'description.read', 'participants.read', 'self.contribute', 'items.add', 'items.title.edit',
    'items.description.edit', 'items.remove', 'items.own.manage', 'assignments.others.manage', 'resource.title.edit',
    'resource.description.edit', 'resource.header.edit', 'resource.archive.manage', 'resource.duplicate', 'resource.export',
    'connections.read', 'connections.manage', 'packing.items.order', 'packing.items.capacity', 'packing.requiredByAll.edit',
    'drivers.items.order', 'drivers.items.capacity', 'drivers.assignments.ownOffers.manage', 'activity.slots.order',
    'activity.slots.capacity', 'activity.slots.times.edit', 'activity.slots.roles.configure', 'activity.roles.create',
    'activity.sharedText.manage', 'activity.sharedText.edit', 'activity.sharedText.read', 'activity.assignments.own.manage',
    'activity.assignments.ownSlots.manage', 'activity.requirements.manage', 'activity.dates.edit', 'event.attendance.read',
    'event.contacts.read', 'event.dietary.read', 'event.location.edit', 'event.dates.edit', 'event.capacity.edit',
    'event.registration.use', 'event.registration.manage', 'event.admin.access', 'event.attachments.read',
];
const FAMILIES = [
    ['permission_personal_policies', 'permission_personal_decisions', 'policy_id', 'fk_permission_personal_decision_policy'],
    ['permission_audience_policies', 'permission_audience_decisions', 'policy_id', 'fk_permission_audience_decision_policy'],
    ['permission_groups', 'permission_group_decisions', 'group_id', 'fk_permission_group_decision_group'],
] as const;
const WORD_COLUMNS = [...Array.from({length: 6}, (_, word) => 'allow_' + word),
    ...Array.from({length: 6}, (_, word) => 'deny_' + word)];
const INLINE_COLUMNS = ['policy_json', 'policy_layout', ...WORD_COLUMNS];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Freeze the existing UUID-case/exact-opaque rule without normalizing stored physical evidence. */
function sameIdentity(left: unknown, right: unknown): boolean {
    return typeof left === 'string' && typeof right === 'string'
        ? UUID.test(left) && UUID.test(right) ? left.toLowerCase() === right.toLowerCase() : left === right
        : typeof left === 'number' && left === right;
}

/** Compile one finite historical policy; no actor, membership, Event or effective result is persisted. */
function prepare(type: unknown, input: unknown) {
    if (typeof type !== 'string' || !ROOTS.includes(type) || !Array.isArray(input)) throw new Error('Unsupported permission conversion source');
    const cells: {capability: string; responsibility: string; value: string}[] = [];
    const seen = new Set<number>();
    const allow = Array<number>(6).fill(0), deny = Array<number>(6).fill(0);
    for (const value of input) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid historical permission cell');
        const cell = value as Record<string, unknown>;
        const capability = typeof cell.capability === 'string' ? CAPABILITIES.indexOf(cell.capability) : -1;
        const responsibility = typeof cell.responsibility === 'string' ? RESPONSIBILITIES.indexOf(cell.responsibility) : -1;
        const owner = capability < 18 ? 'common' : capability < 21 ? 'packing' : capability < 24 ? 'drivers'
            : capability < 36 ? 'activity' : 'event';
        if (capability < 0 || responsibility < 0 || owner !== 'common' && owner !== type
            || cell.value !== 'allow' && cell.value !== 'deny'
            || Object.keys(cell).some(key => !['capability', 'responsibility', 'value'].includes(key))) {
            throw new Error('Unsupported historical permission vocabulary');
        }
        const index = capability * 4 + responsibility;
        if (seen.has(index)) throw new Error('Ambiguous historical permission tuple');
        seen.add(index);
        cells.push({capability: cell.capability as string, responsibility: cell.responsibility as string, value: cell.value as string});
        const words = cell.value === 'allow' ? allow : deny;
        words[index >>> 5] = (words[index >>> 5]! | (1 << (index & 31))) >>> 0;
    }
    cells.sort((left, right) => CAPABILITIES.indexOf(left.capability) - CAPABILITIES.indexOf(right.capability)
        || RESPONSIBILITIES.indexOf(left.responsibility) - RESPONSIBILITIES.indexOf(right.responsibility));
    return {canonical: JSON.stringify({version: 1, cells}), words: [...allow, ...deny]};
}

/** Read a complete already-converted row, refusing inconsistent or unsupported partial state. */
function preparedRow(row: Record<string, unknown>) {
    let document: unknown = row.policy_json;
    if (typeof document === 'string') document = JSON.parse(document);
    if (!document || typeof document !== 'object' || Array.isArray(document)
        || (document as Record<string, unknown>).version !== 1
        || Object.keys(document).some(key => !['version', 'cells'].includes(key))) throw new Error('Invalid inline permission source');
    const prepared = prepare(row.resourceType, (document as Record<string, unknown>).cells);
    if (row.policy_layout !== LAYOUT || WORD_COLUMNS.some((column, index) => row[column] !== prepared.words[index])) {
        throw new Error('Inconsistent inline permission compilation');
    }
    return prepared;
}

/** Refuse physical generated source columns before ORM introspection can depend on optional bookkeeping. */
async function inspectGeneratedColumns(runner: QueryRunner, name: string): Promise<void> {
    const generated = await runner.query('SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() '
        + 'AND BINARY TABLE_NAME = BINARY ? AND (COALESCE(GENERATION_EXPRESSION, \'\') <> \'\' '
        + "OR EXTRA LIKE '%VIRTUAL GENERATED%' OR EXTRA LIKE '%STORED GENERATED%') LIMIT 1", [name]);
    // MysqlQueryRunner consults typeorm_metadata for generated expressions. Unsupported raw schemas may have
    // no such table; this physical preflight still refuses them predictably and performs no schema repair.
    if (generated.length) throw new Error('Unsupported generated permission policy columns');
}

/** Validate only columns owned by this amendment; preserve existing header keys, tracking and relationships. */
async function inspectParent(runner: QueryRunner, name: string): Promise<Table> {
    await inspectGeneratedColumns(runner, name);
    const table = await runner.getTable(name);
    if (!table || table.primaryColumns.length !== 1 || table.primaryColumns[0]!.name !== 'id'
        || !['id', 'resource_type', 'resource_id', 'created_at', 'updated_at'].every(column => table.findColumnByName(column))) {
        throw new Error('Missing or unsupported existing permission row ' + name);
    }
    const engines = await runner.query('SELECT ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND BINARY TABLE_NAME = BINARY ?', [name]);
    if (engines.length !== 1 || String(engines[0].engine).toLowerCase() !== 'innodb') throw new Error('Unsupported permission storage engine');
    // A later generated field can depend on any inline value. Its unknown expression/lifetime must not be
    // discovered only after scalar restoration or implicit-commit DDL has already changed the source schema.
    if (table.columns.some(column => column.asExpression || column.generatedType)) {
        throw new Error('Unsupported generated permission policy columns');
    }
    for (const column of table.columns.filter(column => INLINE_COLUMNS.includes(column.name))) {
        const json = column.name === 'policy_json';
        const layout = column.name === 'policy_layout';
        if (column.isPrimary || column.isUnique || column.isGenerated || column.asExpression || !column.isNullable
            || json && !['json', 'longtext'].includes(column.type)
            || layout && (column.type !== 'varchar' || column.length !== '64')
            || !json && !layout && (column.type !== 'int' || !column.unsigned)) {
            throw new Error('Incompatible inline permission column ' + name + '.' + column.name);
        }
    }
    return table;
}

/** Refuse unknown objects before implicit-commit DDL or row updates could affect them. */
async function inspectObjects(runner: QueryRunner): Promise<void> {
    const parents = FAMILIES.map(family => family[0]);
    const children = FAMILIES.map(family => family[1]);
    const names = [...parents, ...children];
    const placeholders = names.map(() => '?').join(',');
    const triggers = await runner.query('SELECT TRIGGER_NAME FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE() AND EVENT_OBJECT_TABLE IN (' + placeholders + ') LIMIT 1', names);
    if (triggers.length) throw new Error('Permission conversion refuses source triggers');
    const incoming = await runner.query('SELECT TABLE_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE REFERENCED_TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IN ('
        + children.map(() => '?').join(',') + ') LIMIT 1', children);
    if (incoming.length) throw new Error('Permission decision storage has external references');
    const checks: Record<string, unknown>[] = await runner.query('SELECT TABLE_NAME AS tableName, CONSTRAINT_NAME AS name, CHECK_CLAUSE AS clause FROM information_schema.CHECK_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME IN (' + placeholders + ')', names);
    for (const check of checks) {
        // MariaDB's native JSON alias owns this automatic check on synchronized or migrated inline columns.
        const clause = String(check.clause).toLowerCase().replace(/[\s`]/g, '');
        if (!parents.includes(check.tableName as typeof parents[number]) || clause !== 'json_valid(policy_json)') {
            throw new Error('Permission conversion refuses unknown source checks');
        }
    }
}

/** Establish the complete old child schema and actual FK parent, including retained text/native UUID storage. */
async function inspectDecisions(runner: QueryRunner, family: typeof FAMILIES[number]): Promise<boolean> {
    const [parent, child, owner] = family;
    await inspectGeneratedColumns(runner, child);
    const table = await runner.getTable(child);
    if (!table) return false;
    const names = ['created_at', 'updated_at', owner, 'capability', 'responsibility', 'value'];
    const reference = table.foreignKeys[0];
    if (table.columns.length !== names.length || names.some(name => !table.findColumnByName(name))
        || table.primaryColumns.map(column => column.name).join() !== [owner, 'capability', 'responsibility'].join()
        || table.indices.length || table.foreignKeys.length !== 1 || !reference
        || reference.columnNames.join() !== owner || reference.referencedTableName !== parent
        || reference.referencedColumnNames.join() !== 'id' || reference.onDelete !== 'CASCADE' || reference.onUpdate !== 'CASCADE') {
        throw new Error('Unsupported historical decision schema ' + child);
    }
    const parentStorage = await getMigrationColumnStorage(runner, parent, 'id');
    const childStorage = await getMigrationColumnStorage(runner, child, owner);
    if (!parentStorage || !childStorage || childStorage.isNullable || !sameMigrationColumnStorage(parentStorage, childStorage)) {
        throw new Error('Unsupported historical permission owner reference');
    }
    const capability = table.findColumnByName('capability')!;
    const responsibility = table.findColumnByName('responsibility')!;
    const value = table.findColumnByName('value')!;
    if (capability.type !== 'varchar' || capability.length !== '96' || capability.collation !== 'utf8mb4_bin'
        || responsibility.type !== 'enum' || JSON.stringify(responsibility.enum) !== JSON.stringify(RESPONSIBILITIES)
        || value.type !== 'enum' || JSON.stringify(value.enum) !== JSON.stringify(['allow', 'deny'])
        || table.columns.some(column => column.asExpression || column.isGenerated || column.isNullable)) {
        throw new Error('Unsupported historical permission scalar columns');
    }
    const prefixes = await runner.query('SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND BINARY TABLE_NAME = BINARY ? AND SUB_PART IS NOT NULL LIMIT 1', [child]);
    if (prefixes.length) throw new Error('Unsupported historical permission key prefix');
    const orphans = await runner.query('SELECT 1 FROM `' + child + '` child LEFT JOIN `' + parent + '` parent ON parent.id = child.`' + owner + '` WHERE parent.id IS NULL LIMIT 1');
    if (orphans.length) throw new Error('Unresolved historical permission owner');
    return true;
}

/** Iterate by the actual physical primary key; retain no whole-resource or whole-database policy corpus. */
async function visitPolicies(runner: QueryRunner, family: typeof FAMILIES[number], visit: (row: Record<string, unknown>, cells: readonly Record<string, unknown>[]) => Promise<void>): Promise<void> {
    const [parent, child, owner] = family;
    const table = (await runner.getTable(parent))!;
    const hasChildren = await runner.hasTable(child);
    const fields = INLINE_COLUMNS.map(column => table.findColumnByName(column) ? 'parent.`' + column + '` AS `' + column + '`' : 'NULL AS `' + column + '`');
    let cursor: unknown;
    while (true) {
        const rows: Record<string, unknown>[] = await runner.query('SELECT parent.id AS id, parent.resource_type AS resourceType, '
            + fields.join(', ') + ' FROM `' + parent + '` parent' + (cursor === undefined ? '' : ' WHERE parent.id > ?') + ' ORDER BY parent.id LIMIT 100', cursor === undefined ? [] : [cursor]);
        if (!rows.length) break;
        const ids = rows.map(row => row.id);
        const cells: Record<string, unknown>[] = hasChildren ? await runner.query('SELECT parent.id AS parentId, child.`' + owner
            + '` AS childOwner, child.capability AS capability, child.responsibility AS responsibility, child.value AS value FROM `'
            + child + '` child INNER JOIN `' + parent + '` parent ON parent.id = child.`' + owner + '` WHERE parent.id IN (' + ids.map(() => '?').join(',') + ')', ids) : [];
        const byParent = new Map<unknown, Record<string, unknown>[]>();
        for (const cell of cells) {
            // A raw alias may name another selected logical Group; only the joined actual parent proves ownership.
            if (!ids.includes(cell.parentId) || !sameIdentity(cell.childOwner, cell.parentId)) throw new Error('Ambiguous historical permission owner spelling');
            const selected = byParent.get(cell.parentId) ?? [];
            selected.push({capability: cell.capability, responsibility: cell.responsibility, value: cell.value});
            byParent.set(cell.parentId, selected);
        }
        for (const row of rows) {
            if (typeof row.id !== 'string' && typeof row.id !== 'number' || row.id === '') throw new Error('Invalid permission policy identity');
            const selected = byParent.get(row.id) ?? [];
            if (!hasChildren && row.policy_json === null) throw new Error('Missing both historical and inline permission authority');
            await visit(row, selected);
        }
        cursor = rows[rows.length - 1]!.id;
    }
}

/** Reconcile retry/fresh-bootstrap inline records with any remaining normalized source. */
function conversionValue(row: Record<string, unknown>, cells: readonly Record<string, unknown>[]) {
    const source = prepare(row.resourceType, cells);
    if (row.policy_json === null) {
        if (['policy_layout', ...WORD_COLUMNS].some(column => row[column] !== null)) throw new Error('Partial inline permission state');
        return source;
    }
    const existing = preparedRow(row);
    // Historical bootstrap may recreate empty obsolete child tables alongside a complete current schema.
    // Nonempty competing authorities must agree; never overwrite a newer canonical policy with old rows.
    if (cells.length && existing.canonical !== source.canonical) throw new Error('Competing permission conversion authorities');
    return existing;
}

/** A reverse retry may already contain some restored scalar rows; they must be a lossless subset of authority. */
function reverseValue(row: Record<string, unknown>, cells: readonly Record<string, unknown>[]) {
    const restored = prepare(row.resourceType, cells);
    if (row.policy_json === null) {
        // A completed earlier DROP prefix already has the historical rows as its sole surviving authority.
        if (['policy_layout', ...WORD_COLUMNS].some(column => row[column] !== null)) throw new Error('Partial inline permission state');
        return restored;
    }
    const current = preparedRow(row);
    const wanted = new Map<string, string>(JSON.parse(current.canonical).cells
        .map((cell: Record<string, string>) => [cell.capability + ':' + cell.responsibility, cell.value]));
    // Never overwrite conflicting/extra historical evidence to make reversal pass. Exact existing rows retain
    // their ordinary creation/update times, while missing rows are created once with the SQL defaults below.
    for (const cell of cells) {
        if (wanted.get(String(cell.capability) + ':' + String(cell.responsibility)) !== cell.value) {
            throw new Error('Competing permission reverse-conversion authorities');
        }
    }
    return current;
}

/** Replace only scalar decision storage; existing real policy identities, FKs and row tracking remain. */
export class CompilePermissionPolicies1793836800000 implements MigrationInterface {
    name = 'CompilePermissionPolicies1793836800000';

    /** Inspect all source data before DDL, backfill bounded records, then retire only validated old children. */
    public async up(runner: QueryRunner): Promise<void> {
        await inspectObjects(runner);
        for (const family of FAMILIES) {
            await inspectParent(runner, family[0]);
            await inspectDecisions(runner, family);
            await visitPolicies(runner, family, async (row, cells) => { conversionValue(row, cells); });
        }
        // MariaDB DDL commits independently. Nullable additions and deterministic checks make every prefix retryable.
        for (const [parent] of FAMILIES) {
            const table = (await runner.getTable(parent))!;
            const additions = INLINE_COLUMNS.filter(column => !table.findColumnByName(column)).map(column => 'ADD COLUMN `' + column + '` '
                + (column === 'policy_json' ? 'JSON' : column === 'policy_layout' ? 'varchar(64)' : 'int UNSIGNED') + ' NULL');
            if (additions.length) await runner.query('ALTER TABLE `' + parent + '` ' + additions.join(', '));
        }
        for (const family of FAMILIES) {
            await visitPolicies(runner, family, async (row, cells) => {
                const prepared = conversionValue(row, cells);
                if (row.policy_json !== null) return;
                const values = [prepared.canonical, LAYOUT, ...prepared.words, row.id];
                // Explicit self-assignment preserves existing row timestamps at their original SQL precision.
                await runner.query('UPDATE `' + family[0] + '` SET ' + INLINE_COLUMNS.map(column => '`' + column + '` = ?').join(', ')
                    + ', updated_at = updated_at WHERE id = ?', values);
            });
        }
        // Verify the persisted result before the first destructive statement. Cell tracking is deliberately retired by D1.
        for (const family of FAMILIES) await visitPolicies(runner, family, async (row, cells) => { conversionValue(row, cells); });
        for (const [, child] of FAMILIES) if (await runner.hasTable(child)) await runner.query('DROP TABLE `' + child + '`');
    }

    /** Restore finite policy values as ordinary new scalar entries before removing their inline representation.
     * D1 discarded cell history deliberately; existing policy IDs/attribution/row timestamps remain unchanged. */
    public async down(runner: QueryRunner): Promise<void> {
        await inspectObjects(runner);
        for (const family of FAMILIES) {
            const table = await inspectParent(runner, family[0]);
            if (table.indices.some(index => index.columnNames.some(column => INLINE_COLUMNS.includes(column)))
                || table.foreignKeys.some(key => key.columnNames.some(column => INLINE_COLUMNS.includes(column)))) {
                throw new Error('Cannot remove extended inline permission dependencies');
            }
            await inspectDecisions(runner, family);
            await visitPolicies(runner, family, async (row, cells) => {
                // Validate every layout, cell and already-restored tuple before even creating a missing table.
                reverseValue(row, cells);
            });
            if (!await runner.hasTable(family[1])) await assertMigrationForeignKeyNameAvailable(runner, family[1], family[3]);
        }
        // Restore the exact former scalar schema only after every unknown-state/dependency refusal above.
        for (const [parent, child, owner, foreignKey] of FAMILIES) {
            if (!await runner.hasTable(child)) {
                const storage = (await getMigrationColumnStorage(runner, parent, 'id'))!;
                await runner.query('CREATE TABLE `' + child + '` (`created_at` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), '
                    + '`updated_at` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), `'
                    + owner + '` ' + storage.definition + ' NOT NULL, capability varchar(96) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL, '
                    + "responsibility enum('use','share','appoint','pass') NOT NULL, value enum('allow','deny') NOT NULL, PRIMARY KEY (`"
                    + owner + '`, capability, responsibility), CONSTRAINT `' + foreignKey + '` FOREIGN KEY (`' + owner + '`) REFERENCES `'
                    + parent + '` (id) ON DELETE CASCADE ON UPDATE CASCADE) ENGINE=InnoDB');
            }
        }
        for (const family of FAMILIES) {
            await visitPolicies(runner, family, async (row, cells) => {
                const prepared = reverseValue(row, cells);
                const existing = new Set(cells.map(cell => String(cell.capability) + ':' + String(cell.responsibility)));
                const missing: Record<string, string>[] = JSON.parse(prepared.canonical).cells
                    .filter((cell: Record<string, string>) => !existing.has(cell.capability + ':' + cell.responsibility));
                // At most 184 frozen pairs fit in one policy. One insert restores all missing tuples using
                // normal SQL defaults, without touching existing rows/times or multiplying resource-wide work.
                if (missing.length) {
                    await runner.query('INSERT INTO `' + family[1] + '` (`' + family[2] + '`, capability, responsibility, value) VALUES '
                        + missing.map(() => '(?, ?, ?, ?)').join(', '),
                    missing.flatMap(cell => [row.id, cell.capability, cell.responsibility, cell.value]));
                }
            });
        }
        // All values must be represented before the first destructive DROP COLUMN. This also proves a retry
        // completed any interrupted scalar INSERT prefix, without re-updating its already restored rows.
        for (const family of FAMILIES) await visitPolicies(runner, family, async (row, cells) => {
            // A subset was sufficient for retry admission; destructive retirement requires the complete value.
            if (reverseValue(row, cells).canonical !== prepare(row.resourceType, cells).canonical) {
                throw new Error('Incomplete permission reverse conversion');
            }
        });
        for (const [parent] of FAMILIES) {
            const table = (await runner.getTable(parent))!;
            const removals = INLINE_COLUMNS.filter(column => table.findColumnByName(column)).map(column => 'DROP COLUMN `' + column + '`');
            // MariaDB's JSON_VALID constraint is attached to the JSON column, not an independently droppable
            // table constraint. Removing that column removes its inspected automatic check with it.
            if (removals.length) await runner.query('ALTER TABLE `' + parent + '` ' + removals.join(', '));
        }
    }
}
