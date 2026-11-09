/** Static source inventory consumed by the TypeORM index generator. */
export interface SectionConfig {
    key: 'entities' | 'migrations' | 'subscribers' | (string & {});

    /** Directory and optional filename filters for this generated inventory section. */
    dir: string;
    filePattern?: RegExp;
    exclude?: string[];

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
