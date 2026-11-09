import type {ObjectLiteral, SelectQueryBuilder} from 'typeorm';

/** Compose an ORM-built read while keeping every child's bound names private to that statement.
 * This transports generated SQL and values only; callers retain execution and snapshot ownership. */
export function composedSubquery<T extends ObjectLiteral>(facts: SelectQueryBuilder<ObjectLiteral>, source: SelectQueryBuilder<T>, prefix: string): string {
    const sql = source.getQuery();
    const namespace = `${prefix}_source${Object.keys(facts.getParameters()).length}`;
    const names = new Map<string, string>();

    // Source-module parameter names are private to that query. Rename at composition
    // so two recipients/predicates cannot overwrite each other's real registration checks.
    for (const [key, value] of Object.entries(source.getParameters())) {
        const name = `${namespace}_${key}`;
        names.set(key, name);
        facts.setParameter(name, value);
    }

    // Rewrite each bound token once, including native spread parameters. Per-key
    // whole-query scans become quadratic for complete multi-chunk selections.
    const bound = sql.replace(/:(\.\.\.)?([A-Za-z0-9_.]+)/g, (match, spread: string | undefined, key: string) => {
        const name = names.get(key);
        return name ? `:${spread ?? ''}${name}` : match;
    });
    return `(${bound})`;
}
