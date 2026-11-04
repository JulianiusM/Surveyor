import type {EntityManager, ObjectLiteral, SelectQueryBuilder} from 'typeorm';
import type {PermissionQuerySelection, PermissionSourcePosition} from '../../../types/PermissionPolicyTypes';
import type {PermissionQueryEffectiveFacts, PermissionQueryEventFacts, PermissionQueryLocalFacts, PermissionQueryResult,
    PermissionQueryScope, PermissionQuerySemantics} from '../../../types/PermissionQueryTypes';
import type {PermissionDecisionAlgebra} from '../../../types/PermissionResolutionTypes';
import {applyPermissionQuerySemantics, createPermissionAuthorizationQuery, createPermissionQuery, finishPermissionQuery, readPermissionQueryIntegrity} from '../database/services/PermissionQueryService';
import {withPermissionReadSnapshot} from '../database/services/PermissionSourceService';
import {getPermissionCapabilities, isPermissionCapabilityApplicable} from './catalogue';
import {assertPermissionPairs, assertPermissionRecipient, isMandatoryPermissionPair, permissionInheritedPosition, permissionRecipientSources,
    resolvePermissionAllow, resolvePermissionWinner, PERMISSION_RESOLUTION_SLOTS, PERMISSION_SOURCE_POSITIONS} from './resolution';
import {PERMISSION_AUDIENCES, PERMISSION_RESPONSIBILITIES} from './values';

/** Apply source eligibility to logical facts, independently of their database representation. */
function qualifiedSource<T>(value: T, qualification: 'always' | 'participant' | 'never', participant: T,
    algebra: PermissionDecisionAlgebra<T>): T {
    if (qualification === 'never') return algebra.falseValue;
    return qualification === 'participant' ? algebra.and(participant, value) : value;
}

/** Describe permission decisions over logical facts; only DBAL knows their physical bindings. */
function permissionQuerySemantics(selection: PermissionQuerySelection): PermissionQuerySemantics {
    const sources = permissionRecipientSources(selection.recipient);
    const eventApplicable = selection.requiredPairs.map(pair => isPermissionCapabilityApplicable('event', pair.capability));
    return {
        sources,
        eventApplicable,
        event<T, Winner>(index: number, facts: PermissionQueryEventFacts<T>, algebra: PermissionDecisionAlgebra<T>,
            chooseWinner: (condition: T, position: number, otherwise: Winner) => Winner, empty: Winner) {
            // Event winners are resolved before deciding which source can enter the child.
            const inputs = sources.map((source, position) => ({
                allow: qualifiedSource(facts.decisions[position]!.allow, source.qualification, facts.participant, algebra),
                deny: qualifiedSource(facts.decisions[position]!.deny, source.qualification, facts.participant, algebra),
            }));
            inputs.push({allow: eventApplicable[index] ? facts.owner : algebra.falseValue, deny: algebra.falseValue});
            return {allow: resolvePermissionAllow(inputs, algebra),
                winner: resolvePermissionWinner(inputs, algebra, chooseWinner, empty)};
        },
        inputs<T>(index: number, facts: PermissionQueryLocalFacts<T>, algebra: PermissionDecisionAlgebra<T>) {
            const pair = selection.requiredPairs[index]!;
            /** Qualify only the winning Event class at this exact accepted destination pair. */
            function inherited(position: PermissionSourcePosition, allow: boolean): T {
                if (selection.recipient.profileId === null || isMandatoryPermissionPair(pair)) return algebra.falseValue;
                let winner = algebra.falseValue;
                for (const [source, sourcePosition] of PERMISSION_SOURCE_POSITIONS.entries()) {
                    if (permissionInheritedPosition(sourcePosition) === position) winner = algebra.or(winner, facts.eventWinner(source));
                }
                if (position === 'personal') winner = algebra.or(winner, facts.eventWinner(PERMISSION_SOURCE_POSITIONS.length));
                const value = allow ? facts.eventAllowed : algebra.not(facts.eventAllowed);
                const qualified = algebra.and(winner, value);
                const registered = position === 'participant' ? algebra.and(facts.eventParticipant, qualified) : qualified;
                return algebra.and(facts.accepted, registered);
            }
            // Local explicit values override only the equivalent inherited class.
            const decisions = PERMISSION_RESOLUTION_SLOTS.map(slot => {
                const position = PERMISSION_SOURCE_POSITIONS.indexOf(slot.position);
                return slot.origin === 'event'
                    ? {allow: inherited(slot.position, true), deny: inherited(slot.position, false)}
                    : {allow: qualifiedSource(facts.decisions[position]!.allow, sources[position]!.qualification, facts.participant, algebra),
                        deny: qualifiedSource(facts.decisions[position]!.deny, sources[position]!.qualification, facts.participant, algebra)};
            });
            const mandatory = selection.recipient.profileId !== null && isMandatoryPermissionPair(pair)
                ? facts.eventAllowed : algebra.falseValue;
            return {decisions, mandatory};
        },
        effective<T>(facts: PermissionQueryEffectiveFacts<T>, algebra: PermissionDecisionAlgebra<T>): T {
            const ordinary = resolvePermissionAllow(facts.decisions, algebra);
            return algebra.and(facts.complete, algebra.or(facts.owner, algebra.or(facts.mandatory, ordinary)));
        },
    };
}

/** Validate the complete selected source vocabulary without turning unsupported evidence into absence. */
async function sourcesComplete(manager: EntityManager, selection: PermissionQuerySelection,
    candidates: SelectQueryBuilder<ObjectLiteral>): Promise<boolean> {
    // One more row than the finite valid vocabulary makes expanded corrupt input detectable.
    const capabilityCount = Math.max(getPermissionCapabilities(selection.resourceType).length, getPermissionCapabilities('event').length);
    const vocabularyLimit = (capabilityCount * PERMISSION_RESPONSIBILITIES.length * 2 + 1) * PERMISSION_AUDIENCES.length + 1;
    const integrity = await readPermissionQueryIntegrity(manager, selection.resourceType, selection.recipient, vocabularyLimit, candidates);
    if (integrity.missingEvent || integrity.invalidIdentity) return false;
    for (const row of integrity.rows) {
        try {
            if (row.storedResourceType !== row.resourceType) return false;
            if (row.audience !== null && !PERMISSION_AUDIENCES.includes(row.audience as typeof PERMISSION_AUDIENCES[number])) return false;
            if (row.kind === 'decision' && row.capability === null && row.responsibility === null && row.value === null) continue;
            if (!isPermissionCapabilityApplicable(row.resourceType, row.capability as PermissionQuerySelection['requiredPairs'][number]['capability'])
                || !PERMISSION_RESPONSIBILITIES.includes(row.responsibility as typeof PERMISSION_RESPONSIBILITIES[number])
                || row.value !== null && row.value !== 'allow' && row.value !== 'deny'
                || row.kind === 'accepted' && !isPermissionCapabilityApplicable('event', row.capability as PermissionQuerySelection['requiredPairs'][number]['capability'])) return false;
        } catch {
            return false;
        }
    }
    return true;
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
    // Caller-owned arrays/recipients may remain mutable despite readonly declarations.
    // Capture only scalar selection values before the first asynchronous source read.
    const selections = requested.map(selection => ({...selection, recipient: {...selection.recipient},
        requiredPairs: selection.requiredPairs.map(pair => ({...pair}))}));
    return withPermissionReadSnapshot<PermissionQueryResult<T>>(async manager => {
        const candidates = createPermissionQuery(manager, type, scope);
        for (const selection of selections) {
            if (!await sourcesComplete(manager, selection, candidates)) return {status: 'failed', reason: 'incomplete'};
        }
        // Every recipient's complete selection constrains the private authorized relation.
        const authorized = createPermissionAuthorizationQuery(manager, type, candidates);
        for (const selection of selections) {
            applyPermissionQuerySemantics(manager, authorized, selection, permissionQuerySemantics, candidates);
        }
        const value = await action(finishPermissionQuery(manager, type, authorized), manager);
        return {status: 'complete', value};
    }).catch(error => {
        // A failed source read never becomes empty results; consumer programming errors stay visible.
        if (error && typeof error === 'object' && ('driverError' in error || error.name === 'CannotExecuteNotConnectedError')) {
            return {status: 'failed', reason: 'unavailable'} as const;
        }
        throw error;
    });
}
