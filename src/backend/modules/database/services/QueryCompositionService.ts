/**
 * Shares TypeORM-generated parameter-token rewriting and subquery composition for persistence reads.
 * Callers retain their distinct namespace, parameter-collection and wrapping strategies; one pure
 * rewrite owns normal/spread/unmapped token spelling. composedSubquery copies all source bindings
 * into its host and returns a parenthesized fragment without executing it or changing snapshot ownership.
 * These helpers accept ORM-built text rather than interpreting authored complete runtime SQL.
 */

import type {ObjectLiteral, SelectQueryBuilder} from 'typeorm';
import type {QueryParameterResolver} from '../../../../types/server/UtilTypes';
import type {OverviewSource} from '../../../../types/server/OverviewTypes';
import type {ProfileContributionEventAnchor} from '../../../../types/server/ContributionTypes';

/** Attach one prepared ordered set of native Overview CTEs and their existing generated UNION binds. */
export function withOverviewSource<T extends ObjectLiteral>(query: SelectQueryBuilder<T>, source: OverviewSource): SelectQueryBuilder<T> {
    for (const expression of source.expressions) query.addCommonTableExpression(expression.query, expression.alias);
    return query.setParameters(source.parameters);
}

/**
 * Rewrite generated scalar/spread parameter tokens once using the caller's synchronous name resolver.
 * Call resolveName left to right for every match, including repeated keys; undefined preserves the exact
 * matched token. Construct only the replacement token, without collecting bindings, wrapping SQL,
 * parsing quoted text, memoizing calls or revisiting replacements. Resolver effects/errors stay with callers.
 */
export function rewriteQueryParameters(sql: string, resolveName: QueryParameterResolver): string {
    return sql.replace(/:(\.\.\.)?([A-Za-z0-9_.]+)/g,

        /** Resolve this matched key once, retaining its optional native spread marker or its complete original token when unmapped. */
        function rewriteParameter(match, spread: string | undefined, key: string): string {
            const name = resolveName(key);
            return name === undefined ? match : `:${spread ?? ''}${name}`;
        });
}

/**
 * Embed source's TypeORM-generated query in facts without overwriting its bound parameter names.
 * Read source SQL/parameters, derive a prefix namespace from facts' current parameter count and copy
 * values into facts under renamed keys. Rewrite matching named and native spread placeholders once,
 * leaving unmatched tokens unchanged, then return a parenthesized SQL fragment. facts is mutated only
 * through setParameter; source execution, prefix selection, transaction scope and policy stay with callers.
 */
export function composedSubquery<T extends ObjectLiteral>(facts: SelectQueryBuilder<ObjectLiteral>, source: SelectQueryBuilder<T>, prefix: string): string {

    // Capture generated SQL and a host-local namespace before copying source values.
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

    // All source values, including unused binds, already belong to the host.
    // The shared rewrite only selects their captured private names.
    const bound = rewriteQueryParameters(sql, resolveParameter);

    /** Read the already built namespace map without collecting another parameter or changing the host's later namespace count. */
    function resolveParameter(key: string): string | undefined {
        return names.get(key);
    }

    return `(${bound})`;
}

/** Select bounded Event headings using the same date and identity order as the sealed commitments seek. */
export function contributionEventHeads<T extends ObjectLiteral>(query: SelectQueryBuilder<T>, event: string, limit: number,
    at?: ProfileContributionEventAnchor): SelectQueryBuilder<T> {
    if (at) query.andWhere(`(${event}.start_date > CAST(:groupStartDay AS DATE) OR (${event}.start_date = CAST(:groupStartDay AS DATE)`
        + ` AND ${event}.id >= :groupStartId))`, {groupStartDay: at.startDate, groupStartId: at.id});
    return query.select(`${event}.id`, 'id').addSelect(`${event}.title`, 'title')
        .addSelect(`DATE_FORMAT(${event}.start_date, '%Y-%m-%d')`, 'startDate')
        .groupBy(`${event}.id`).addGroupBy(`${event}.title`).addGroupBy(`${event}.start_date`)
        .orderBy(`${event}.start_date`, 'ASC').addOrderBy(`${event}.id`, 'ASC').limit(limit);
}
