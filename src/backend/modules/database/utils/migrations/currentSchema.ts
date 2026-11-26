/**
 * Freezes the converged post-permission schema and the read-only comparisons shared by migration admission.
 * The table definitions capture the independently verified rc.12 upgrade destination on each supported SQL engine.
 * Future entity changes belong to later migration identities and cannot alter this checkpoint.
 */

import type {QueryRunner} from 'typeorm';
import type {MigrationCapacityTrigger} from '../../../../../types/server/MigrationTypes';
import tables from './schema1795651200000.json';

const activityCapacityBody = `BEGIN
    DECLARE v_max SMALLINT;
    DECLARE v_cnt INT;

    SELECT max_qty INTO v_max
    FROM activity_slot_role
    WHERE item_id = (SELECT item_id
                     FROM activity_assignments
                     WHERE id = NEW.assignment_id)
      AND role_id = NEW.role_id;

    IF v_max IS NOT NULL THEN
        SELECT COUNT(*) INTO v_cnt
        FROM activity_assignment_roles ar
        JOIN activity_assignments aa ON aa.id = ar.assignment_id
        WHERE aa.item_id = (SELECT item_id
                            FROM activity_assignments
                            WHERE id = NEW.assignment_id)
          AND ar.role_id = NEW.role_id;

        IF v_cnt >= v_max THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Role capacity reached for this slot';
        END IF;
    END IF;
END`;

const activityCapacityName = 'trg_check_slot_role_limit';
const activityCapacityTable = 'activity_assignment_roles';
export const currentActivityCapacityDdl = `CREATE TRIGGER ${activityCapacityName}
    BEFORE INSERT ON ${activityCapacityTable} FOR EACH ROW ${activityCapacityBody}`;

// Captured MySQL SHOW CREATE may display the table-default collation with or without the charset token.
const inheritedCollationColumn = /^(\s*`[^`]+` (?:(?:var)?char\(\d+\)|(?:tiny|medium|long)?text|enum\((?:'[^']*'(?:,'[^']*')*)\)))(?: CHARACTER SET utf8mb4)? COLLATE utf8mb4_unicode_ci(?= |,|$)/u;
const frozenTableDefaults = /\) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci$/u;

/** Return the frozen table definitions in their declared foreign-key dependency order. */
export function frozenCurrentSchemaTables(runner: QueryRunner): Readonly<Record<string, readonly string[]>> {
    const engine = runner.connection.options.type;
    if (engine !== 'mariadb' && engine !== 'mysql') throw new Error('Current schema uses MariaDB or MySQL');
    return tables[engine];
}

/** Reproduce the captured defaults and avoid making MySQL's COLLATE-only display explicit on replay. */
export function frozenCurrentTableDdl(lines: readonly string[]): string {
    return lines.map(line => line.includes(' CHARACTER SET ') ? line : line.replace(inheritedCollationColumn, '$1')).join('\n');
}

/**
 * Compare complete table clauses, allowing the table allocator, equivalent inherited collation rendering and
 * independent permutations of complete ordinary indexes named for their local foreign keys.
 * Preserve column order, differing charsets/collations, uniqueness, keys' component order and other clauses.
 */
export function normalizeFrozenTableDefinition(definition: string): string {
    const lines = definition.replace(/(\) ENGINE=InnoDB) AUTO_INCREMENT=\d+\b/u, '$1').split('\n');
    const usesFrozenDefaults = frozenTableDefaults.test(lines.at(-1)!);
    const foreignKeyNames = new Set(lines.flatMap(line => {
        const name = /^\s*CONSTRAINT `([^`]+)` FOREIGN KEY /u.exec(line)?.[1];
        return name === undefined ? [] : [name];
    }));

    // Keep the verified index declarations in their original positions and leave every other clause ordered.
    const positions = lines.flatMap((line, position) => {
        const name = /^\s*KEY `([^`]+)` \(/u.exec(line)?.[1];
        return name !== undefined && foreignKeyNames.has(name) ? [position] : [];
    });
    const definitions = positions.map(position => lines[position]!).sort();
    positions.forEach((position, index) => { lines[position] = definitions[index]!; });

    // This normalization applies only to columns that already have the frozen table-level defaults.
    return (usesFrozenDefaults ? lines.map(line => line.replace(inheritedCollationColumn, '$1')) : lines).join('\n');
}

/** Read all current-schema triggers so an unexpected second definition cannot escape admission. */
export async function readMigrationCapacityTriggers(runner: QueryRunner): Promise<MigrationCapacityTrigger[]> {
    return runner.query(`SELECT TRIGGER_NAME AS name, EVENT_OBJECT_TABLE AS tableName,
        EVENT_MANIPULATION AS event, ACTION_TIMING AS timing, ACTION_ORIENTATION AS orientation,
        ACTION_STATEMENT AS statement FROM information_schema.TRIGGERS WHERE BINARY TRIGGER_SCHEMA = BINARY DATABASE()`);
}

/** Compare the trigger's stored identity and executable body, preserving literal SQL content. */
export function matchesFrozenActivityCapacityTrigger(trigger: MigrationCapacityTrigger): boolean {
    return trigger.name === activityCapacityName && trigger.tableName === activityCapacityTable
        && trigger.event === 'INSERT' && trigger.timing === 'BEFORE' && trigger.orientation === 'ROW'
        && comparableTriggerBody(trigger.statement) === comparableTriggerBody(activityCapacityBody);
}

/** Normalize whitespace between SQL tokens while retaining quoted literals exactly. */
function comparableTriggerBody(statement: string): string | undefined {
    return statement.trim().replace(/;$/u, '').match(/'(?:[^']|'')*'|[^\s']+/gu)?.join(' ');
}
