import type {
    PermissionEvaluationRequest, PermissionEvaluationResult, PermissionExplanation, PermissionPair,
    PermissionPairResult, PermissionPolicyTarget, PermissionSourceDecision, PermissionSourceFacts,
    PermissionSourceLoad, PermissionSourceReference,
} from '../../../types/PermissionPolicyTypes';
import type {PermissionSourceDisclosure} from '../../../types/PermissionResolutionTypes';
import {isUuidIdentity, sameUuid} from '../lib/util';
import {assertPermissionPairs, assertPermissionRecipient, PERMISSION_BOOLEAN_ALGEBRA,
    PERMISSION_RESOLUTION_SLOTS, isMandatoryPermissionPair, permissionAudiencePosition, permissionAudienceQualification,
    permissionInheritedPosition, resolvePermissionAllow, resolvePermissionWinner, samePermissionPair, samePermissionPolicyTarget} from './resolution';
import {PERMISSION_AUDIENCES} from './values';

function sameResource(left: PermissionSourceFacts['resource'], right: PermissionSourceFacts['resource']): boolean {
    return left.resourceType === right.resourceType && sameUuid(left.resourceId, right.resourceId);
}

/** Activate real recipient facts only; a header, item ownership or Event ownership creates no Participant. */
function applies(source: PermissionSourceReference, facts: PermissionSourceFacts): boolean {
    const policy = source.policy;
    if (policy.kind === 'owner') return sameUuid(facts.ownerProfileId, facts.recipient.profileId);
    if (policy.kind === 'personal') return sameUuid(policy.profileId, facts.recipient.profileId);
    if (policy.kind === 'group') return facts.recipient.profileId !== null
        && facts.directGroupIds.some(id => sameUuid(id, policy.groupId));
    const qualification = permissionAudienceQualification(policy.audience, facts.recipient);
    return qualification === 'always' || qualification === 'participant' && facts.participant;
}

/** Validate complete local source evidence before ownership or any Allow can shortcut evaluation. */
function validFacts(facts: PermissionSourceFacts): boolean {
    assertPermissionRecipient(facts.recipient);
    assertPermissionPairs(facts.resource.resourceType, []);
    if (facts.ownerProfileId !== null && !isUuidIdentity(facts.ownerProfileId)) return false;
    const seen = new Set<string>();
    // Each source keeps its own real identity. No already-inherited row may be
    // smuggled into local evidence or acquire another specificity through metadata.
    for (const decision of facts.decisions) {
        assertPermissionPairs(facts.resource.resourceType, [decision]);
        const source = decision.source;
        const policy = source.policy;
        const position = policy.kind === 'personal' ? 'personal' : policy.kind === 'group' ? 'group'
            : policy.kind === 'audience' ? permissionAudiencePosition(policy.audience) : null;
        if (!position || source.position !== position || source.origin !== 'local' || source.inheritance !== 'none'
            || !sameResource(source.resource, facts.resource) || !['allow', 'deny'].includes(decision.value)) return false;
        const key = `${JSON.stringify(policy).toLowerCase()}:${decision.capability}:${decision.responsibility}`;
        if (seen.has(key)) return false;
        seen.add(key);
    }
    // Inspection facts are separate from recipient activation. Their presence never
    // adds a source; duplicate cells or invalid values must not become Inherit.
    for (const scope of facts.localPolicies ?? []) {
        assertPermissionPairs(facts.resource.resourceType, scope.decisions);
        if (scope.decisions.some(cell => cell.value !== 'allow' && cell.value !== 'deny')) return false;
    }
    return true;
}

/** Keep all winning equal-origin group Denies, and none of their losing Allows. */
function ordinaryWinners(decisions: readonly PermissionSourceDecision[]): readonly PermissionSourceDecision[] {
    const groups = PERMISSION_RESOLUTION_SLOTS.map(slot => decisions.filter(decision =>
        decision.source.origin === slot.origin && decision.source.position === slot.position));
    const inputs = groups.map(group => ({allow: group.some(cell => cell.value === 'allow'), deny: group.some(cell => cell.value === 'deny')}));
    const winner = resolvePermissionWinner(inputs, PERMISSION_BOOLEAN_ALGEBRA,
        (condition, index, otherwise) => condition ? index : otherwise, -1);
    const value = resolvePermissionAllow(inputs, PERMISSION_BOOLEAN_ALGEBRA) ? 'allow' : 'deny';
    // Provenance follows the same winning class that determines the value, rather
    // than reviving a losing source merely because its recipient qualifies elsewhere.
    return winner < 0 ? [] : groups[winner]!.filter(cell => cell.value === value);
}

function ownerDecision(facts: PermissionSourceFacts, pair: PermissionPair): PermissionSourceDecision {
    return {...pair, value: 'allow', source: {origin: 'local', resource: facts.resource,
        position: 'personal', policy: {kind: 'owner'}, inheritance: 'none'}};
}

/** Resolve the actual root first; only that root's actual owner bypasses local explicit denial. */
function localWinners(facts: PermissionSourceFacts, pair: PermissionPair): readonly PermissionSourceDecision[] {
    if (sameUuid(facts.ownerProfileId, facts.recipient.profileId)) return [ownerDecision(facts, pair)];
    return ordinaryWinners(facts.decisions.filter(cell => samePermissionPair(cell, pair) && applies(cell.source, facts)));
}

/** Import only the Event's winning pair into its approved destination position. */
function eventInputs(facts: PermissionSourceFacts, pair: PermissionPair): readonly PermissionSourceDecision[] {
    const source = facts.eventSource;
    if (!source || facts.recipient.profileId === null) return [];
    const winners = localWinners(source.event, pair);
    // These positive Use inputs are independent of optional selections and ordinary
    // specificity. They never grant content Read, Share, Appoint or Pass.
    const mandatory = isMandatoryPermissionPair(pair);
    if (mandatory) return winners.filter(cell => cell.value === 'allow').map(cell => ({...cell,
        source: {...cell.source, origin: 'event', inheritance: 'mandatoryConnection'}}));
    if (!source.acceptedPairs.some(accepted => samePermissionPair(accepted, pair))) return [];

    // Broad winners require genuine Event registration. Named policies and Event
    // owner inputs enter at named specificity; a group remains at the group level.
    return winners.flatMap(cell => {
        const position = cell.source.position;
        if (!['personal', 'group'].includes(position) && !source.event.participant) return [];
        return [{...cell, source: {...cell.source, origin: 'event' as const,
            position: permissionInheritedPosition(position),
            inheritance: 'optional' as const}}];
    });
}

/** Inspect one explicitly loaded local scope; missing inspection evidence fails rather than inventing Inherit. */
function localSetting(facts: PermissionSourceFacts, pair: PermissionPair, policy?: PermissionPolicyTarget): PermissionPairResult['localSetting'] {
    if (!policy) return null;
    const loaded = facts.localPolicies?.find(scope => samePermissionPolicyTarget(scope.policy, policy));
    const implicitScope = policy.kind === 'audience' && PERMISSION_AUDIENCES.includes(policy.audience)
        || policy.kind === 'personal' && sameUuid(policy.profileId, facts.recipient.profileId)
        || policy.kind === 'group' && facts.directGroupIds.some(id => sameUuid(id, policy.groupId));
    if (!loaded && !implicitScope) throw new Error('Local inspection source is incomplete');
    const cell = loaded ? loaded.decisions.find(cell => samePermissionPair(cell, pair))
        : facts.decisions.find(cell => samePermissionPair(cell, pair) && cell.source.policy.kind !== 'owner' && samePermissionPolicyTarget(cell.source.policy, policy));
    return {policy: {...policy}, value: cell?.value ?? 'inherit'};
}

/** Evaluate a complete admitted source snapshot without business-operation prerequisites or persistence.
 * This is internal authority evidence: callers must project explanations before sending source identities. */
export function evaluatePermissionFacts(request: PermissionEvaluationRequest, load: PermissionSourceLoad): PermissionEvaluationResult {
    assertPermissionRecipient(request.recipient);
    assertPermissionPairs(request.resource.resourceType, request.pairs);
    if (load.status === 'failed') return {status: 'failed', reason: load.reason};
    try {
        const facts = load.facts;
        // Validate the complete source even for owners and unselected inherited
        // pairs. A broken lookup cannot become absence through an early success.
        if (!sameResource(facts.resource, request.resource) || !sameRecipient(facts, request)
            || !validFacts(facts) || facts.eventSource && (!validFacts(facts.eventSource.event)
                || facts.eventSource.event.resource.resourceType !== 'event' || facts.eventSource.event.eventSource !== null
                || !sameRecipient(facts.eventSource.event, request))) return {status: 'failed', reason: 'incomplete'};
        if (facts.eventSource) {
            assertPermissionPairs('event', facts.eventSource.acceptedPairs);
            assertPermissionPairs(facts.resource.resourceType, facts.eventSource.acceptedPairs);
        }
        const results = request.pairs.map(pair => resolvePair(facts, request, pair));
        return {status: 'complete', results};
    } catch {
        return {status: 'failed', reason: 'incomplete'};
    }
}

function sameRecipient(facts: PermissionSourceFacts, request: PermissionEvaluationRequest): boolean {
    return facts.recipient.accountKind === request.recipient.accountKind
        && (facts.recipient.profileId === null ? request.recipient.profileId === null
            : sameUuid(facts.recipient.profileId, request.recipient.profileId));
}

/** Combine ordinary sources with the narrowly independent mandatory positive floor. */
function resolvePair(facts: PermissionSourceFacts, request: PermissionEvaluationRequest, pair: PermissionPair): PermissionPairResult {
    const setting = localSetting(facts, pair, request.localPolicy);
    const protectedOwner = sameUuid(facts.ownerProfileId, facts.recipient.profileId);
    const inherited = eventInputs(facts, pair);
    const mandatory = inherited.filter(cell => cell.source.inheritance === 'mandatoryConnection');
    const active = facts.decisions.filter(cell => samePermissionPair(cell, pair) && applies(cell.source, facts));
    const winners = protectedOwner ? [ownerDecision(facts, pair)] : mandatory.length ? mandatory
        : ordinaryWinners([...active, ...inherited]);
    const winningValue = winners[0]?.value ?? null;
    return {...pair, localSetting: setting, protectedOwner, winningValue,
        effectiveValue: winningValue === 'allow' ? 'allow' : 'unavailable', winners: winners.map(cell => cell.source)};
}

/** Preserve the actual result while withholding all attribution if any winning source is protected.
 * Without an independently admitted disclosure check the safe result is always limited. */
export function explainPermissionResult(result: PermissionPairResult, disclose?: PermissionSourceDisclosure): PermissionExplanation {
    // Admission is a synchronous boolean contract. Runtime misuse must not turn
    // a truthy object or pending asynchronous check into disclosure authority.
    const visible = disclose !== undefined && result.winners.every(source => admittedDisclosure(source, disclose));
    return {capability: result.capability, responsibility: result.responsibility, effectiveValue: result.effectiveValue,
        attribution: visible ? {status: 'visible', sources: result.winners.map(source => ({...source,
            resource: {...source.resource}, policy: {...source.policy}}))} : {status: 'limited'}};
}

/** Keep unsupported asynchronous disclosure evidence limited without leaking an unhandled rejection. */
function admittedDisclosure(source: PermissionSourceReference, disclose: PermissionSourceDisclosure): boolean {
    const admitted: unknown = disclose(source);
    if (admitted && typeof (admitted as PromiseLike<unknown>).then === 'function') {
        // Observe a rejected callback without waiting for it or changing this
        // result. A later resolution cannot authorize the current explanation.
        void Promise.resolve(admitted).catch(() => {});
    }
    return admitted === true;
}
