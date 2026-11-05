import type {EntityManager, ObjectLiteral, SelectQueryBuilder} from 'typeorm';
import type {PermissionQuerySelection} from '../../../types/PermissionPolicyTypes';
import type {PermissionQueryEffectiveFacts, PermissionQueryEventFacts, PermissionQueryLocalFacts, PermissionQueryResult,
    PermissionQueryScope, PermissionQuerySemantics, PermissionQueryWord} from '../../../types/PermissionQueryTypes';
import type {PermissionDecisionAlgebra} from '../../../types/PermissionResolutionTypes';
import {applyPermissionQuerySemantics, createPermissionAuthorizationQuery, createPermissionQuery, finishPermissionQuery, readPermissionQueryIntegrity} from '../database/services/PermissionQueryService';
import {PermissionReadAdmissionError, withPermissionReadSnapshot} from '../database/services/PermissionSourceService';
import {getPermissionCapabilities, isPermissionCapabilityApplicable} from './catalogue';
import {PERMISSION_COMPILED_LAYOUT, permissionPairIndex, supportedPermissionWords} from './compilation';
import {assertPermissionPairs, assertPermissionRecipient, capturePermissionRecipient, isMandatoryPermissionPair, permissionRecipientSources,
    resolvePermissionEvent, resolvePermissionInputs, resolvePermissionEffective} from './resolution';
import {PERMISSION_AUDIENCES, PERMISSION_RESPONSIBILITIES} from './values';

/** Describe permission decisions over logical facts; only DBAL knows their physical bindings. */
function permissionQuerySemantics(selection: PermissionQuerySelection): PermissionQuerySemantics {
    const sources = permissionRecipientSources(selection.recipient);
    const grouped = new Map<number, {index: number; required: number; eventApplicable: number; mandatory: number;
        pairs: (PermissionQuerySelection['requiredPairs'][number] & {mask: number})[]}>();
    // A request changes only six finite word values. SQL never creates one resolver/source
    // graph per pair, and every bit retains the compiler's single catalogue position.
    for (const pair of selection.requiredPairs) {
        const index = permissionPairIndex(pair);
        const word = index >>> 5;
        const value = grouped.get(word) ?? {index: word, required: 0, eventApplicable: 0, mandatory: 0, pairs: []};
        const mask = (1 << (index & 31)) >>> 0;
        value.required = (value.required | mask) >>> 0;
        if (isPermissionCapabilityApplicable('event', pair.capability)) value.eventApplicable = (value.eventApplicable | mask) >>> 0;
        if (isMandatoryPermissionPair(pair)) value.mandatory = (value.mandatory | mask) >>> 0;
        value.pairs.push({...pair, mask});
        grouped.set(word, value);
    }
    const words: readonly PermissionQueryWord[] = [...grouped.values()];
    return {
        sources,
        words,
        event<T, Winner>(facts: PermissionQueryEventFacts<T>, algebra: PermissionDecisionAlgebra<T>,
            chooseWinner: (condition: T, position: number, otherwise: Winner) => Winner, empty: Winner) {
            return resolvePermissionEvent(selection.recipient, facts, algebra, chooseWinner, empty);
        },
        inputs<T>(facts: PermissionQueryLocalFacts<T>, algebra: PermissionDecisionAlgebra<T>) {
            return resolvePermissionInputs(selection.recipient, facts, algebra);
        },
        effective<T>(facts: PermissionQueryEffectiveFacts<T>, algebra: PermissionDecisionAlgebra<T>): T {
            return resolvePermissionEffective(facts, algebra);
        },
    };
}

/** Validate the complete selected source vocabulary without turning unsupported evidence into absence. */
async function sourcesComplete(manager: EntityManager, selection: PermissionQuerySelection,
    candidates: SelectQueryBuilder<ObjectLiteral>): Promise<'complete' | 'incomplete' | 'unavailable'> {
    // Vocabulary and applicability remain feature-owned. The DBAL inspects every actual
    // selected row in one aggregate rather than transferring/scanning each family again.
    const frame = (type: PermissionQuerySelection['resourceType']) => ({layout: PERMISSION_COMPILED_LAYOUT, supported: supportedPermissionWords(type),
        acceptedCapabilities: getPermissionCapabilities(type).filter(capability => isPermissionCapabilityApplicable('event', capability))});
    const integrity = await readPermissionQueryIntegrity(manager, selection.resourceType, selection.recipient, candidates,
        frame(selection.resourceType), frame('event'), {audiences: PERMISSION_AUDIENCES, responsibilities: PERMISSION_RESPONSIBILITIES});
    if (integrity.missingEvent || integrity.invalidIdentity) return 'incomplete';
    if (integrity.invalidCompiled) return 'unavailable';
    return 'complete';
}

/**
 * Authorize an explicit candidate scope before exposing result matching, counts or pagination.
 * Scope construction has no execution methods. The result query consumes a private authorized
 * relation, so ordinary where/orWhere calls cannot remove its permission or candidate constraints.
 */
export async function withPermissionQuery<T>(input: PermissionQuerySelection | readonly PermissionQuerySelection[],
    scope: PermissionQueryScope,
    action: (query: SelectQueryBuilder<ObjectLiteral>, manager: EntityManager) => Promise<T>): Promise<PermissionQueryResult<T>> {
    const requested: readonly PermissionQuerySelection[] = Array.isArray(input) ? input : [input as PermissionQuerySelection];
    if (!requested.length) throw new TypeError('Permission query requires at least one selection');
    const type = requested[0]!.resourceType;
    // Every composed recipient and pair set shares the same explicit root candidate scope.
    for (const selection of requested) {
        assertPermissionRecipient(selection.recipient);
        assertPermissionPairs(selection.resourceType, selection.requiredPairs);
        if (!selection.requiredPairs.length || selection.resourceType !== type) throw new TypeError('Permission query selections require pairs on one root kind');
    }
    return withPermissionReadSnapshot(async (manager, selections): Promise<PermissionQueryResult<T>> => {
        const candidates = createPermissionQuery(manager, type, scope);
        const completeProfiles = new Set<string | null>();
        for (const selection of selections) {
            // Integrity inspects all source vocabulary independently of masks and account kind.
            // Reuse only this exact Profile lookup on this candidate snapshot; no authority or
            // source result survives the call, and different raw Profile spellings stay distinct.
            if (completeProfiles.has(selection.recipient.profileId)) continue;
            const complete = await sourcesComplete(manager, selection, candidates);
            if (complete !== 'complete') return {status: 'failed', reason: complete};
            completeProfiles.add(selection.recipient.profileId);
        }
        // Every recipient's complete selection constrains the private authorized relation.
        const authorized = createPermissionAuthorizationQuery(manager, type, candidates);
        for (const selection of selections) {
            applyPermissionQuerySemantics(manager, authorized, selection, permissionQuerySemantics, candidates);
        }
        const value = await action(finishPermissionQuery(manager, type, authorized), manager);
        return {status: 'complete', value};
    }, () => {
        // Admission reserves capacity before copying potentially large selections, while capture
        // remains synchronous so later caller mutations cannot change the admitted snapshot scope.
        return requested.map(selection => ({resourceType: selection.resourceType, context: selection.context,
            recipient: capturePermissionRecipient(selection.recipient),
            requiredPairs: selection.requiredPairs.map(pair => ({capability: pair.capability, responsibility: pair.responsibility}))}));
    }).catch(error => {
        // A failed source read never becomes empty results; consumer programming errors stay visible.
        if (error instanceof PermissionReadAdmissionError || error && typeof error === 'object'
            && ('driverError' in error || error.name === 'CannotExecuteNotConnectedError')) {
            return {status: 'failed', reason: 'unavailable'} as const;
        }
        throw error;
    });
}
