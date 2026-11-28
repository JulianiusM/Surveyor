/**
 * Owns the application's uniform UUID column mapping for TypeORM entity metadata.
 * Entity bases, scalar references and polymorphic identity fields share ordinary ASCII strings,
 * length and case-insensitive indexed comparison. UUID admission belongs to the shared identity
 * utility; this mapping also preserves legacy mixed identity columns without reclassifying their values.
 * Historical migrations freeze their own schema contract rather than importing current entity options.
 */

import type {ColumnOptions} from 'typeorm';

/**
 * Supply physical storage options without a transformer, generation hook or driver-specific branch.
 * Callers spread these immutable options and add their own name, primary-key and nullability metadata.
 * Creation owners allocate UUIDs explicitly before INSERT. Implicit foreign keys inherit this same
 * physical mapping from their referenced column.
 */
export const UUID_COLUMN_OPTIONS = Object.freeze({
    type: 'varchar',
    length: 36,
    charset: 'ascii',
    collation: 'ascii_general_ci',
} satisfies ColumnOptions);
