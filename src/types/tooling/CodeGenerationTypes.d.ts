/**
 * Owns the TypeORM source-index generator's section configuration and discovered-export contracts.
 * The generator uses directory/filter/matching settings to collect entity, migration and subscriber classes, then
 * formats their names and relative import paths into its generated inventory. These declarations describe static
 * source discovery only; they neither import ORM entities for execution nor grant permission to run a migration.
 */

/** Static source inventory consumed by the TypeORM index generator. */
export interface SectionConfig {
    key: 'entities' | 'migrations' | 'subscribers' | (string & {});

    /** Directory and optional filename filters for this generated inventory section. */
    dir: string;
    filePattern?: RegExp;
    exclude?: string[];
    recursive?: boolean;

    /** Collect decorated classes or classes implementing the selected TypeORM contract. */
    matchStrategy: 'decorator:Entity' | 'interface:MigrationInterface' | 'decorator:EventSubscriber' | 'interface:EntitySubscriberInterface';

    /** Migrations retain chronological filename ordering. */
    sortBy?: 'filenameAsc';
}

/** A discovered runtime class and its import path relative to the generated output. */
export interface ExportSymbol {
    name: string;
    isDefault: boolean;

    /** Extensionless path relative to the generated output's directory. */
    importPath: string;
}
