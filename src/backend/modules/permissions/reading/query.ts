/**
 * Owns normalized permission query semantics between the read dispatcher and data-only SQL construction.
 * Required tuples are grouped into permanent word masks and reuse the same generic Event/local/
 * effective resolution as detailed and prepared readers. Complete selected source vocabulary is
 * preflighted before an action receives the private authorized relation, so later search/count/
 * paging cannot observe unauthorized candidates. The dispatcher/source owner supplies captured
 * actor and snapshot admission; DBAL alone binds these logical facts to physical SQL expressions.
 */

import type {
    PermissionQuerySourceState,
    PermissionWinnerChoice,
    PermissionQueryAction,
    PermissionQueryVariantsAction,
    PermissionQuerySelection,
    PermissionQueryEffectiveFacts,
    PermissionQueryEventFacts,
    PermissionQueryLocalFacts,
    PermissionQueryResult,
    PermissionQuerySemantics,
    PermissionQueryWord,
    PermissionQueryWordDraft,
    PermissionDecisionAlgebra
} from '../../../../types/server/PermissionTypes';

import type {EntityManager, ObjectLiteral, SelectQueryBuilder} from 'typeorm';

import {
    applyPermissionQuerySemantics, createPermissionAuthorizationQuery, finishPermissionQuery,
    readPermissionQueryIntegrity,
} from '../../database/services/permissions/PermissionQueryService';
import {isPermissionPairApplicable, PERMISSION_CATALOGUE} from '../catalogue/catalogue';
import {
    PERMISSION_COMPILED_LAYOUT, permissionPairIndex, recognizedPermissionWords, supportedPermissionWords,
} from '../evaluation/compilation';
import {
    isMandatoryPermissionPair, permissionRecipientSources, resolvePermissionEvent, resolvePermissionInputs,
    resolvePermissionEffective,
} from '../evaluation/resolution';
import {PERMISSION_AUDIENCES} from '../catalogue/values';

/**
 * Describe a captured relational selection as source selectors, grouped word masks and shared decision operations.
 * Each required pair retains its permanent bit, Event applicability and mandatory-floor identity.
 * Return logical semantics rather than physical aliases or SQL execution; event/inputs/effective
 * methods delegate the one generic precedence owner so query ordering cannot become a parallel
 * permission implementation.
 */
function permissionQuerySemantics(selection: PermissionQuerySelection): PermissionQuerySemantics {
    const sources = permissionRecipientSources(selection.recipient);
    const grouped = new Map<number, PermissionQueryWordDraft>();

    // A request groups its actual word values. SQL never creates one resolver/source
    // graph per pair, and every bit retains the compiler's single catalogue position.
    for (const pair of selection.requiredPairs) {
        const index = permissionPairIndex(pair);
        const word = Math.floor(index / 32);
        const value = grouped.get(word) ?? {index: word, required: 0, eventApplicable: 0, mandatory: 0, pairs: []};
        const mask = (1 << (index % 32)) >>> 0;
        value.required = (value.required | mask) >>> 0;
        if (isPermissionPairApplicable('event', pair)) value.eventApplicable = (value.eventApplicable | mask) >>> 0;
        if (isMandatoryPermissionPair(pair)) value.mandatory = (value.mandatory | mask) >>> 0;
        value.pairs.push({...pair, mask});
        grouped.set(word, value);
    }
    const words: readonly PermissionQueryWord[] = [...grouped.values()];
    return {
        sources,
        words,

        /**
         * Resolve upstream Event facts through the supplied algebra and winner representation before child qualification.
         * The enclosing selection supplies the captured recipient; facts/algebra/chooseWinner/empty retain
         * their physical or symbolic representation. Return the shared Event resolution without executing
         * SQL, checking actual registration independently or changing accepted child pairs.
         */
        event<T, Winner>(facts: PermissionQueryEventFacts<T>, algebra: PermissionDecisionAlgebra<T>,
            chooseWinner: PermissionWinnerChoice<T, Winner>, empty: Winner) {
            return resolvePermissionEvent(selection.recipient, facts, algebra, chooseWinner, empty);
        },

        /**
         * Compose local and qualified inherited decisions from the supplied logical facts and algebra.
         * Use this selection's captured recipient and the one shared specificity/participation/acceptance
         * owner, including separate mandatory floors. The result remains represented inputs rather than
         * an authorized SQL relation or an independently evaluated grant.
         */
        inputs<T>(facts: PermissionQueryLocalFacts<T>, algebra: PermissionDecisionAlgebra<T>) {
            return resolvePermissionInputs(selection.recipient, facts, algebra);
        },

        /**
         * Combine supplied completeness, protected ownership, mandatory and ordinary facts through their algebra.
         * Delegate the shared effective resolver so complete source evidence remains required before any
         * Allow, including ownership. Return a represented predicate/value without choosing physical
         * column bindings, loading source rows or persisting an effective result.
         */
        effective<T>(facts: PermissionQueryEffectiveFacts<T>, algebra: PermissionDecisionAlgebra<T>): T {
            return resolvePermissionEffective(facts, algebra);
        },
    };
}

/**
 * Preflight all selected source vocabulary for the recipient/host on the supplied candidate snapshot.
 * The feature supplies format, active/retired word masks and exact accepted pair identities while
 * DBAL inspects actual rows in aggregate. Missing Event/invalid identity yields incomplete before
 * invalid compiled evidence yields unavailable; otherwise complete. This checks evidence beyond
 * requested bits and does not transfer canonical policies or reinterpret malformed rows as absence.
 */
async function sourcesComplete(manager: EntityManager, selection: PermissionQuerySelection,
    candidates: SelectQueryBuilder<ObjectLiteral>): Promise<PermissionQuerySourceState> {

    // Vocabulary and applicability remain feature-owned. The DBAL inspects every actual
    // selected row in one aggregate rather than transferring/scanning each family again.

    /**
     * Describe the supplied host's complete compiled vocabulary for the enclosing integrity preflight.
     * Use the stable layout, current applicability and retired recognition masks; accepted identities
     * retain retired allocations or active pairs applicable to both this host and Event. This pure
     * metadata projection reads no rows and supplies no effective or actor-specific authority.
     */
    const frame = (type: PermissionQuerySelection['resourceType']) => ({layout: PERMISSION_COMPILED_LAYOUT,
        supported: supportedPermissionWords(type), recognized: recognizedPermissionWords(type),
        acceptedPairs: PERMISSION_CATALOGUE.allocatedPairs.filter(allocation => {
            if (allocation.retired) return true;
            const pair = PERMISSION_CATALOGUE.pair(allocation.capability, allocation.responsibility)!;
            return isPermissionPairApplicable(type, pair) && isPermissionPairApplicable('event', pair);
        }).map(({capability, responsibility}) => ({capability, responsibility}))});
    const integrity = await readPermissionQueryIntegrity(manager, selection.resourceType, selection.recipient, candidates,
        frame(selection.resourceType), frame('event'), {audiences: PERMISSION_AUDIENCES});
    if (integrity.missingEvent || integrity.invalidIdentity) return 'incomplete';
    if (integrity.invalidCompiled) return 'unavailable';
    return 'complete';
}

/**
 * Validate complete source evidence once per Profile for this captured same-host candidate relation.
 * Required masks and account branches do not narrow integrity inspection, so independently selected
 * masks can share this invocation's preflight. Return the first controlled defect without exposing
 * a relation; the local Profile set is discarded on return and cannot validate another snapshot.
 */
async function completeQuerySources(manager: EntityManager, selections: readonly PermissionQuerySelection[],
    candidates: SelectQueryBuilder<ObjectLiteral>): Promise<PermissionQuerySourceState> {
    const completeProfiles = new Set<string | null>();
    for (const selection of selections) {

        // Integrity inspects all source vocabulary independently of masks and account kind.
        // Reuse only this exact Profile lookup on this candidate snapshot, never later reads.
        if (completeProfiles.has(selection.recipient.profileId)) continue;
        const complete = await sourcesComplete(manager, selection, candidates);
        if (complete !== 'complete') return complete;
        completeProfiles.add(selection.recipient.profileId);
    }
    return 'complete';
}

/**
 * Construct one independent authorized relation after this invocation's complete source preflight.
 * Every supplied selection remains a required conjunction over the same captured host/candidates.
 * The returned mutable result builder contains its own private authorization join and bindings;
 * changing its later filters cannot widen candidates or modify a sibling relation's permission mask.
 */
function authorizedQuery(manager: EntityManager, selections: readonly PermissionQuerySelection[],
    candidates: SelectQueryBuilder<ObjectLiteral>): SelectQueryBuilder<ObjectLiteral> {
    const type = selections[0]!.resourceType;

    // Every recipient's complete selection constrains the same private authorized relation.
    const authorized = createPermissionAuthorizationQuery(manager, type, candidates);
    for (const selection of selections) {
        applyPermissionQuerySemantics(manager, authorized, selection, permissionQuerySemantics, candidates);
    }
    return finishPermissionQuery(manager, type, authorized);
}

/**
 * Apply captured selections as one conjunctive relation on the caller's admitted snapshot.
 * Complete source validation remains local to this invocation and precedes the result callback.
 * Failure returns no relation; successful callbacks retain the same manager and their own error
 * contract. Neither a result builder nor its predicates provide reusable validation for later reads.
 */
export async function authorizePermissionQuery<T>(manager: EntityManager, selections: readonly PermissionQuerySelection[],
    candidates: SelectQueryBuilder<ObjectLiteral>,
    action: PermissionQueryAction<T>): Promise<PermissionQueryResult<T>> {

    // No consumer sees a relation until all of its selected recipients' complete source evidence validates.
    const complete = await completeQuerySources(manager, selections, candidates);
    if (complete !== 'complete') return {status: 'failed', reason: complete};

    // The callback owns subsequent projection; its failures remain distinct from a controlled source defect.
    const value = await action(authorizedQuery(manager, selections, candidates), manager);
    return {status: 'complete', value};
}

/**
 * Prepare independently authorized mask variants over one captured candidate scope and held snapshot.
 * Validate all selected source vocabulary once per Profile across the supplied same-host selections,
 * including inactive audiences and unrequested corrupt bits. Only then build a separate relation for
 * each selection in input order. The callback receives no validation handle or shared mutable mask;
 * this reuse ends with the invocation and never supplies evidence to another manager or later read.
 */
export async function authorizePermissionQueryVariants<T>(manager: EntityManager, selections: readonly PermissionQuerySelection[],
    candidates: SelectQueryBuilder<ObjectLiteral>, action: PermissionQueryVariantsAction<T>): Promise<PermissionQueryResult<T>> {

    // One complete source inspection covers the identical candidates, not merely either requested mask.
    const complete = await completeQuerySources(manager, selections, candidates);
    if (complete !== 'complete') return {status: 'failed', reason: complete};

    // Each variant retains its own full authorization relation; mask conjunction remains with ordinary query calls.
    const queries = Object.freeze(selections.map(selection => authorizedQuery(manager, [selection], candidates)));
    const value = await action(queries, manager);
    return {status: 'complete', value};
}
