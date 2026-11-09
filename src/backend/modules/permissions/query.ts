/** Compile the same permission precedence into private authorized SQL relations before downstream collection operations. */

import type {
    PermissionQuerySourceState, PermissionWinnerChoice, PermissionQueryAction, PermissionQuerySelection,
    PermissionQueryEffectiveFacts, PermissionQueryEventFacts, PermissionQueryLocalFacts, PermissionQueryResult,
    PermissionQuerySemantics, PermissionQueryWord, PermissionQueryWordDraft, PermissionDecisionAlgebra,
} from '../../../types/PermissionTypes';

import type {EntityManager, ObjectLiteral, SelectQueryBuilder} from 'typeorm';

import {
    applyPermissionQuerySemantics, createPermissionAuthorizationQuery, finishPermissionQuery,
    readPermissionQueryIntegrity,
} from '../database/services/PermissionQueryService';
import {isPermissionPairApplicable, PERMISSION_CATALOGUE} from './catalogue';
import {
    PERMISSION_COMPILED_LAYOUT, permissionPairIndex, recognizedPermissionWords, supportedPermissionWords,
} from './compilation';
import {
    isMandatoryPermissionPair, permissionRecipientSources, resolvePermissionEvent, resolvePermissionInputs,
    resolvePermissionEffective,
} from './resolution';
import {PERMISSION_AUDIENCES} from './values';

/** Describe permission decisions over logical facts; only DBAL knows their physical bindings. */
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

        /** Resolve the Event winner before qualifying it as an inherited child source. */
        event<T, Winner>(facts: PermissionQueryEventFacts<T>, algebra: PermissionDecisionAlgebra<T>,
            chooseWinner: PermissionWinnerChoice<T, Winner>, empty: Winner) {
            return resolvePermissionEvent(selection.recipient, facts, algebra, chooseWinner, empty);
        },

        /** Compose local and qualified inherited classes using the shared order. */
        inputs<T>(facts: PermissionQueryLocalFacts<T>, algebra: PermissionDecisionAlgebra<T>) {
            return resolvePermissionInputs(selection.recipient, facts, algebra);
        },

        /** Combine complete evidence, actual ownership and the independent mandatory connection floor. */
        effective<T>(facts: PermissionQueryEffectiveFacts<T>, algebra: PermissionDecisionAlgebra<T>): T {
            return resolvePermissionEffective(facts, algebra);
        },
    };
}

/** Validate the complete selected source vocabulary without turning unsupported evidence into absence. */
async function sourcesComplete(manager: EntityManager, selection: PermissionQuerySelection,
    candidates: SelectQueryBuilder<ObjectLiteral>): Promise<PermissionQuerySourceState> {

    // Vocabulary and applicability remain feature-owned. The DBAL inspects every actual
    // selected row in one aggregate rather than transferring/scanning each family again.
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
 * Resolve relational authorization inside the evaluator's already captured and admitted snapshot.
 * This internal helper owns query semantics, not a separate public read/cache/snapshot entry.
 * The private authorized relation protects later matching, counts and pagination.
 */
export async function authorizePermissionQuery<T>(manager: EntityManager, selections: readonly PermissionQuerySelection[],
    candidates: SelectQueryBuilder<ObjectLiteral>,
    action: PermissionQueryAction<T>): Promise<PermissionQueryResult<T>> {
    const type = selections[0]!.resourceType;
    const completeProfiles = new Set<string | null>();
    for (const selection of selections) {

        // Integrity inspects all source vocabulary independently of masks and account kind.
        // Reuse only this exact Profile lookup on this candidate snapshot, never later reads.
        if (completeProfiles.has(selection.recipient.profileId)) continue;
        const complete = await sourcesComplete(manager, selection, candidates);
        if (complete !== 'complete') return {status: 'failed', reason: complete};
        completeProfiles.add(selection.recipient.profileId);
    }

    // Every recipient's complete selection constrains the same private authorized relation.
    const authorized = createPermissionAuthorizationQuery(manager, type, candidates);
    for (const selection of selections) {
        applyPermissionQuerySemantics(manager, authorized, selection, permissionQuerySemantics, candidates);
    }
    const value = await action(finishPermissionQuery(manager, type, authorized), manager);
    return {status: 'complete', value};
}
