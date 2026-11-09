/** Resolve detailed effective decisions from complete source facts while keeping protected provenance out of public output. */

import type {
    PermissionFactsIndexer, PermissionEvaluationRequest, PermissionEvaluationResult, PermissionExplanation,
    PermissionPair, PermissionPairResult, PermissionPolicyTarget, PermissionSourceDecision, PermissionSourceFacts,
    PermissionSourceLoad, PermissionSourceReference, PermissionFactsEvaluationInput, PermissionSourceDisclosure,
    PermissionStoredDecision, PermissionEvaluationScope, PermissionEvaluationBudget,
} from '../../../types/PermissionTypes';

import {isUuidIdentity, sameUuid, uuidKey} from '../lib/util';
import {
    assertPermissionPairs, assertPermissionRecipient, PERMISSION_BOOLEAN_ALGEBRA, PERMISSION_RESOLUTION_SLOTS,
    isMandatoryPermissionPair, permissionAudiencePosition, permissionAudienceQualification,
    permissionInheritedPosition, resolvePermissionAllow, resolvePermissionWinner,
} from './resolution';
import {PERMISSION_AUDIENCES} from './values';

import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';

/** Compare resource kind and logical UUID value while retaining physical spelling in source provenance. */
function sameResource(left: PermissionSourceFacts['resource'], right: PermissionSourceFacts['resource']): boolean {
    return left.resourceType === right.resourceType && sameUuid(left.resourceId, right.resourceId);
}

/** Canonical identity is only an in-memory lookup key; original policy spellings remain provenance. */
function policyKey(policy: PermissionPolicyTarget, identities?: Map<string, string>): string {

    // Preserve distinct policy namespaces and reject coercible runtime objects.
    if (policy.kind === 'audience') {
        if (typeof policy.audience !== 'string' || !PERMISSION_AUDIENCES.includes(policy.audience)) {
            throw new Error('Invalid stored audience identity');
        }
        return `audience:${policy.audience}`;
    }
    if (policy.kind !== 'personal' && policy.kind !== 'group') throw new Error('Invalid stored policy identity');
    const id = policy.kind === 'personal' ? policy.profileId : policy.groupId;
    if (typeof id !== 'string' || !id.length) throw new Error('Invalid stored policy subject');
    if (policy.kind === 'personal' && !isUuidIdentity(id)) throw new Error('Invalid stored Profile identity');

    // Normalize each spelling once within the index, retaining original IDs in results.
    let key = identities?.get(id);
    if (key === undefined) {
        key = uuidKey(id);
        identities?.set(id, key);
    }
    return `${policy.kind}:${key}`;
}

/** Use the shared punctuation-safe tuple encoding for in-memory decision indexes. */
function pairKey(pair: PermissionPair): string {
    return permissionPairKey(pair.capability, pair.responsibility);
}

/** Activate real recipient facts only; membership lookup never walks the group roster per decision. */
function applies(source: PermissionSourceReference, facts: PermissionSourceFacts, groups: ReadonlySet<string>,
    identities: Map<string, string>): boolean {
    const policy = source.policy;
    if (policy.kind === 'owner') return sameUuid(facts.ownerProfileId, facts.recipient.profileId);
    if (policy.kind === 'personal') return sameUuid(policy.profileId, facts.recipient.profileId);
    if (policy.kind === 'group') return facts.recipient.profileId !== null
        && typeof policy.groupId === 'string' && policy.groupId.length > 0
        && groups.has(policyKey(policy, identities).slice('group:'.length));
    const qualification = permissionAudienceQualification(policy.audience, facts.recipient);
    return qualification === 'always' || qualification === 'participant' && facts.participant;
}

/** Create empty buckets in the shared semantic order; these arrays contain provenance, never stored ranks. */
function decisionBuckets() {
    return PERMISSION_RESOLUTION_SLOTS.map(() => ({allow: [] as PermissionSourceDecision[], deny: [] as PermissionSourceDecision[]}));
}

/** Validate every selected logical Group ID before membership lookup, including groups without cells. */
function directGroupKeys(ids: readonly string[], identities: Map<string, string>): ReadonlySet<string> {

    // An arbitrary iterable is not a complete membership collection. Public
    // caller data must retain the array shape supplied by the source loader.
    if (!Array.isArray(ids)) throw new Error('Invalid stored Group collection');
    const groups = new Set<string>();
    for (const id of ids) {

        // Retained opaque IDs are exact nonempty text, including spaces. A
        // coercible object or empty owner cannot become authority by absence.
        if (typeof id !== 'string' || !id.length) throw new Error('Invalid stored Group identity');
        let key = identities.get(id);
        if (key === undefined) {
            key = uuidKey(id);
            identities.set(id, key);
        }

        // These facts contain logical membership IDs, not physical-parent
        // witnesses. UUID aliases repeat one membership; DBAL proves competing
        // physical parents before it materializes these logical facts.
        groups.add(key);
    }
    return groups;
}

/** Validate every cell while indexing its local policy and active pair once.
 * The index belongs to one synchronous evaluation invocation, never a request cache or transaction marker. */
function indexFacts(facts: PermissionSourceFacts, selected: ReadonlySet<string>) {
    assertPermissionRecipient(facts.recipient);
    assertPermissionPairs(facts.resource.resourceType, []);

    // Public facts may bypass DBAL materialization. Malformed source scalars
    // cannot select an audience or reach the protected-owner shortcut.
    if (typeof facts.resource.resourceId !== 'string' || !facts.resource.resourceId.length
        || typeof facts.participant !== 'boolean' || typeof facts.personalHeaderExists !== 'boolean') {
        throw new Error('Invalid stored source scalars');
    }
    if (facts.ownerProfileId !== null && !isUuidIdentity(facts.ownerProfileId)) throw new Error('Invalid stored owner identity');

    // Source collections retain their declared array shape. An empty iterable
    // must not hide malformed evidence, and optional inspection absence stays absent.
    const localPolicies = facts.localPolicies ?? [];
    if (!Array.isArray(facts.decisions) || !Array.isArray(localPolicies)) throw new Error('Invalid stored source collection');
    const identities = new Map<string, string>();
    const groups = directGroupKeys(facts.directGroupIds, identities);
    const policies = new Map<string, Map<string, PermissionStoredDecision>>();
    const activePairs = new Map<string, ReturnType<typeof decisionBuckets>>();
    const validPairs = new Map<string, Map<string, string>>();
    const policyScopes = new Map<string, PermissionEvaluationScope>();
    const resourceScopes = new Set<PermissionSourceFacts['resource']>();

    // The shared tuple validator still owns applicability. A distinct vocabulary
    // cell needs that check once, while duplicate detection remains per policy.

    /** Validate each distinct vocabulary pair once while checking every cell's explicit value. */
    function validateCell(cell: PermissionStoredDecision): string {
        if (typeof cell.capability !== 'string' || typeof cell.responsibility !== 'string') throw new Error('Invalid stored permission pair');
        let responsibilities = validPairs.get(cell.capability);
        let key = responsibilities?.get(cell.responsibility);
        if (key === undefined) {
            assertPermissionPairs(facts.resource.resourceType, [cell]);
            key = pairKey(cell);
            if (!responsibilities) validPairs.set(cell.capability, responsibilities = new Map());
            responsibilities.set(cell.responsibility, key);
        }
        if (cell.value !== 'allow' && cell.value !== 'deny') throw new Error('Invalid stored explicit value');
        return key;
    }

    // Each source keeps its own real identity. No already-inherited row may be
    // smuggled into local evidence or acquire another specificity through metadata.
    const sourceDecisions: readonly PermissionSourceDecision[] = facts.decisions;
    for (const decision of sourceDecisions) {
        const key = validateCell(decision);
        const source = decision.source;
        const policy = source.policy;
        const position = policy.kind === 'personal' ? 'personal' : policy.kind === 'group' ? 'group'
            : policy.kind === 'audience' ? permissionAudiencePosition(policy.audience) : null;
        if (!position || source.position !== position || source.origin !== 'local' || source.inheritance !== 'none') {
            throw new Error('Invalid stored source identity');
        }
        if (!resourceScopes.has(source.resource)) {
            if (!sameResource(source.resource, facts.resource)) throw new Error('Unrelated stored source');
            resourceScopes.add(source.resource);
        }
        const target = policyKey(policy as PermissionPolicyTarget, identities);
        let scope = policyScopes.get(target);
        if (!scope) {

            // policyKey already folds actual UUIDs. Opaque subjects remain exact
            // for duplicate detection, matching membership and inspection.
            scope = {seen: new Set(), active: applies(source, facts, groups, identities),
                slot: PERMISSION_RESOLUTION_SLOTS.findIndex(candidate => candidate.origin === 'local' && candidate.position === position)};
            policyScopes.set(target, scope);
        }
        if (scope.seen.has(key)) throw new Error('Repeated stored decision');
        scope.seen.add(key);

        // Completeness checks above cover all cells. Only requested pairs need
        // value/provenance indexes; a one-pair check does not build 184 results.
        if (!selected.has(key)) continue;
        let cells = policies.get(target);
        if (!cells) policies.set(target, cells = new Map());
        cells.set(key, decision);
        if (scope.active) {
            let buckets = activePairs.get(key);
            if (!buckets) {
                buckets = decisionBuckets();
                activePairs.set(key, buckets);
            }
            buckets[scope.slot]![decision.value].push(decision);
        }
    }

    // Inspection facts are separate from recipient activation. Their presence never
    // adds a source; duplicate cells or invalid values must not become Inherit.
    const inspections = new Map<string, Map<string, PermissionStoredDecision>>();
    for (const scope of localPolicies) {
        if (!Array.isArray(scope.decisions)) throw new Error('Invalid stored inspection collection');
        const cells = new Map<string, PermissionStoredDecision>();
        const seen = new Set<string>();
        for (const cell of scope.decisions) {
            const key = validateCell(cell);
            if (seen.has(key)) throw new Error('Repeated inspection decision');
            seen.add(key);
            if (selected.has(key)) cells.set(key, cell);
        }

        // Preserve the first explicitly loaded scope just as the former find did;
        // every later scope is nevertheless validated before any authority result.
        const key = policyKey(scope.policy, identities);
        if (!inspections.has(key)) inspections.set(key, cells);
    }
    const localWinners = new Map<string, readonly PermissionSourceDecision[]>();
    const inheritedWinners = new Map<string, readonly PermissionSourceDecision[]>();
    return {facts, groups, policies, activePairs, inspections, localWinners, inheritedWinners,
        protectedOwner: sameUuid(facts.ownerProfileId, facts.recipient.profileId)};
}

/** Keep all winning equal-origin group Denies, and none of their losing Allows. */
function ordinaryWinners(groups: ReturnType<typeof decisionBuckets> | undefined): readonly PermissionSourceDecision[] {
    if (!groups) return [];
    const inputs = groups.map(group => ({allow: group.allow.length > 0, deny: group.deny.length > 0}));
    const winner = resolvePermissionWinner(inputs, PERMISSION_BOOLEAN_ALGEBRA,
        (condition, index, otherwise) => condition ? index : otherwise, -1);
    const value = resolvePermissionAllow(inputs, PERMISSION_BOOLEAN_ALGEBRA) ? 'allow' : 'deny';

    // Provenance follows the same winning class that determines the value, rather
    // than reviving a losing source merely because its recipient qualifies elsewhere.
    return winner < 0 ? [] : groups[winner]![value];
}

/** Construct protected authority only for the already validated actual resource owner. */
function ownerDecision(facts: PermissionSourceFacts, pair: PermissionPair): PermissionSourceDecision {
    return {...pair, value: 'allow', source: {origin: 'local', resource: facts.resource,
        position: 'personal', policy: {kind: 'owner'}, inheritance: 'none'}};
}

/** Resolve the actual root first; only that root's actual owner bypasses local explicit denial. */
function localWinners(index: ReturnType<typeof indexFacts>, pair: PermissionPair): readonly PermissionSourceDecision[] {
    const key = pairKey(pair);
    let winners = index.localWinners.get(key);
    if (!winners) {
        winners = index.protectedOwner ? [ownerDecision(index.facts, pair)] : ordinaryWinners(index.activePairs.get(key));
        index.localWinners.set(key, winners);
    }
    return winners;
}

/** Freeze derived Event provenance before sharing it among multiple child results. */
function inheritedDecision(cell: PermissionSourceDecision, mandatory: boolean): PermissionSourceDecision {

    // These copies protect the shared derived result even when the public facts
    // API receives mutable caller-owned source/reference objects.
    const source: PermissionSourceReference = Object.freeze({...cell.source,
        resource: Object.freeze({...cell.source.resource}), policy: Object.freeze({...cell.source.policy}),
        origin: 'event' as const, position: mandatory ? cell.source.position : permissionInheritedPosition(cell.source.position),
        inheritance: mandatory ? 'mandatoryConnection' as const : 'optional' as const});
    return Object.freeze({...cell, source});
}

/** Import only the Event's winning pair into its approved destination position. */
function eventInputs(facts: PermissionSourceFacts, pair: PermissionPair, event: ReturnType<typeof indexFacts> | null,
    accepted: ReadonlySet<string>): readonly PermissionSourceDecision[] {
    const source = facts.eventSource;
    if (!source || !event || facts.recipient.profileId === null) return [];
    const key = pairKey(pair);
    if (!isMandatoryPermissionPair(pair) && !accepted.has(key)) return [];
    const previous = event.inheritedWinners.get(key);
    if (previous) return previous;
    const winners = localWinners(event, pair);

    // These positive Use inputs are independent of optional selections and ordinary
    // specificity. They never grant content Read, Share, Appoint or Pass.
    const mandatory = isMandatoryPermissionPair(pair);
    if (mandatory) {
        const inputs = Object.freeze(winners.filter(cell => cell.value === 'allow').map(cell => inheritedDecision(cell, true)));
        event.inheritedWinners.set(key, inputs);
        return inputs;
    }

    // Broad winners require genuine Event registration. Named policies and Event
    // owner inputs enter at named specificity; a group remains at the group level.
    const inputs = winners.flatMap(cell => {
        const position = cell.source.position;
        if (!['personal', 'group'].includes(position) && !source.event.participant) return [];
        return [inheritedDecision(cell, false)];
    });
    Object.freeze(inputs);
    event.inheritedWinners.set(key, inputs);
    return inputs;
}

/** Inspect one explicitly loaded local scope; missing inspection evidence fails rather than inventing Inherit. */
function localSetting(index: ReturnType<typeof indexFacts>, pair: PermissionPair, policy?: PermissionPolicyTarget): PermissionPairResult['localSetting'] {
    if (!policy) return null;
    const facts = index.facts;
    const target = policyKey(policy);
    const loaded = index.inspections.get(target);
    const implicitScope = policy.kind === 'audience' && PERMISSION_AUDIENCES.includes(policy.audience)
        || policy.kind === 'personal' && sameUuid(policy.profileId, facts.recipient.profileId)
        || policy.kind === 'group' && typeof policy.groupId === 'string' && policy.groupId.length > 0
            && index.groups.has(uuidKey(policy.groupId));
    if (!loaded && !implicitScope) throw new Error('Local inspection source is incomplete');
    const cell = (loaded ?? index.policies.get(target))?.get(pairKey(pair));
    return {policy: {...policy}, value: cell?.value ?? 'inherit'};
}

/** Evaluate a complete admitted source snapshot without business-operation prerequisites or persistence.
 * This is internal authority evidence: callers must project explanations before sending source identities. */
export function evaluatePermissionFacts(request: PermissionEvaluationRequest, load: PermissionSourceLoad): PermissionEvaluationResult {

    // A public standalone call always starts a fresh validation lifetime, even
    // when its caller mutates and resubmits the same facts object later.
    return evaluatePermissionFactsBatch([{request, load}])[0]!;
}

/** Evaluate one captured batch synchronously, sharing only its immutable loaded source indexes.
 * Request-specific inspection and accepted pairs remain local; no compiled authority survives this call. */
export function evaluatePermissionFactsBatch(entries: readonly PermissionFactsEvaluationInput[]): readonly PermissionEvaluationResult[] {
    const indexes = new Map<PermissionSourceFacts, ReturnType<typeof indexFacts>>();
    const invalidSources = new Set<PermissionSourceFacts>();
    const uses = new Map<PermissionSourceFacts, PermissionEvaluationBudget>();
    const selected = new Set<string>();
    for (const {request} of entries) {
        assertPermissionRecipient(request.recipient);
        assertPermissionPairs(request.resource.resourceType, request.pairs);
        for (const pair of request.pairs) selected.add(pairKey(pair));
    }

    // Count only structural object references, before inspecting their content.
    // A malformed load/getter is still an ordinary controlled source failure;
    // request validation above retains its existing throwing contract.
    const malformed = new Set<number>();

    /** Capture one entry's source roles without moving malformed access outside controlled failure. */
    function retainSources(entry: PermissionFactsEvaluationInput, index: number): PermissionSourceFacts[] {
        const sources: PermissionSourceFacts[] = [];
        try {
            if (entry.load.status !== 'complete') return sources;
            const facts = entry.load.facts;
            const event = facts?.eventSource?.event;
            const pairs = entry.request.pairs.map(pairKey);

            // Retain the requested mask for each role, including an Event shared
            // by children with different selections. No source content is trusted here.
            for (const source of [facts, event]) {
                if (!source || typeof source !== 'object') continue;
                let usage = uses.get(source);
                if (!usage) uses.set(source, usage = {remaining: 0, selected: new Set()});
                usage.remaining++;
                for (const key of pairs) usage.selected.add(key);
                sources.push(source);
            }
        } catch {
            malformed.add(index);
        }
        return sources;
    }
    const references = entries.map(retainSources);

    // The same Event can supply many children. Its complete validation and local
    // pair winners are retained until their last use; single-use local indexes
    // stay ephemeral instead of accumulating for a thousand-resource batch.

    /** Share validated source indexes only until the final dependent entry in this invocation finishes. */
    function indexed(facts: PermissionSourceFacts): ReturnType<typeof indexFacts> {
        if (invalidSources.has(facts)) throw new Error('Incomplete shared permission source');
        let index = indexes.get(facts);
        if (!index) {
            const usage = uses.get(facts);
            try {
                index = indexFacts(facts, usage?.selected ?? selected);
                if (usage && usage.remaining > 1) indexes.set(facts, index);
            } catch (error) {

                // A malformed Event remains failure for every child, without
                // repeatedly validating its entire large source collection.
                if (usage && usage.remaining > 1) invalidSources.add(facts);
                throw error;
            }
        }
        return index;
    }
    return entries.map((entry, position) => {
        try {
            return malformed.has(position) ? {status: 'failed' as const, reason: 'incomplete' as const}
                : evaluateEntry(entry.request, entry.load, indexed);
        } finally {

            // Releasing a source drops indexes, failed-source memoization and
            // its requested-pair set together. Result provenance remains intact.
            for (const source of references[position]!) {
                const usage = uses.get(source)!;
                if (--usage.remaining) continue;
                indexes.delete(source);
                invalidSources.delete(source);
                usage.selected.clear();
                uses.delete(source);
            }
        }
    });
}

/** Validate request/source agreement before resolving from invocation-owned indexes. */
function evaluateEntry(request: PermissionEvaluationRequest, load: PermissionSourceLoad,
    indexed: PermissionFactsIndexer<ReturnType<typeof indexFacts>>): PermissionEvaluationResult {
    assertPermissionRecipient(request.recipient);
    assertPermissionPairs(request.resource.resourceType, request.pairs);
    try {
        const status = load.status;
        if (status === 'failed') return {status: 'failed', reason: load.reason};
        if (status !== 'complete') throw new Error('Invalid permission source status');
        const facts = load.facts;
        const eventSource = facts.eventSource;

        // Absence is explicitly null. Falsey or unsupported association values
        // cannot bypass complete Event evidence before an independent Allow.
        if (eventSource !== null && typeof eventSource !== 'object') throw new Error('Invalid stored Event source');

        // Validate the complete source even for owners and unselected inherited
        // pairs. A broken lookup cannot become absence through an early success.
        if (!sameResource(facts.resource, request.resource) || !sameRecipient(facts, request)
            || eventSource !== null && (
                eventSource.event.resource.resourceType !== 'event' || eventSource.event.eventSource !== null
                || !sameRecipient(eventSource.event, request))) return {status: 'failed', reason: 'incomplete'};
        const index = indexed(facts);
        const event = eventSource !== null ? indexed(eventSource.event) : null;
        const accepted = new Set<string>();
        if (eventSource !== null) {
            if (!Array.isArray(eventSource.acceptedPairs)) throw new Error('Invalid stored acceptance collection');
            assertPermissionPairs('event', eventSource.acceptedPairs);
            assertPermissionPairs(facts.resource.resourceType, eventSource.acceptedPairs);
            for (const pair of eventSource.acceptedPairs) accepted.add(pairKey(pair));
        }
        const results = request.pairs.map(pair => resolvePair(index, event, accepted, request, pair));
        return {status: 'complete', results};
    } catch {
        return {status: 'failed', reason: 'incomplete'};
    }
}

/** Require exact account branch and logical Profile agreement between a request and its loaded facts. */
function sameRecipient(facts: PermissionSourceFacts, request: PermissionEvaluationRequest): boolean {
    return facts.recipient.accountKind === request.recipient.accountKind
        && (facts.recipient.profileId === null ? request.recipient.profileId === null
            : sameUuid(facts.recipient.profileId, request.recipient.profileId));
}

/** Combine ordinary sources with the narrowly independent mandatory positive floor. */
function resolvePair(index: ReturnType<typeof indexFacts>, event: ReturnType<typeof indexFacts> | null,
    accepted: ReadonlySet<string>, request: PermissionEvaluationRequest, pair: PermissionPair): PermissionPairResult {
    const facts = index.facts;
    const setting = localSetting(index, pair, request.localPolicy);
    const protectedOwner = index.protectedOwner;
    const inherited = eventInputs(facts, pair, event, accepted);
    const mandatory = inherited.filter(cell => cell.source.inheritance === 'mandatoryConnection');
    let winners: readonly PermissionSourceDecision[];
    if (protectedOwner) winners = [ownerDecision(facts, pair)];
    else if (mandatory.length) winners = mandatory;
    else {
        const local = index.activePairs.get(pairKey(pair));

        // Copy only the bounded slot array. Local buckets remain shared; Event
        // buckets are collected once, including large equal-origin group ties.
        const buckets = local ? [...local] : decisionBuckets();
        const eventBuckets = decisionBuckets();
        for (const cell of inherited) {
            const slot = PERMISSION_RESOLUTION_SLOTS.findIndex(candidate => candidate.origin === 'event' && candidate.position === cell.source.position);
            eventBuckets[slot]![cell.value].push(cell);
        }
        for (const [slot, bucket] of eventBuckets.entries()) {
            if (bucket.allow.length || bucket.deny.length) buckets[slot] = bucket;
        }
        winners = ordinaryWinners(buckets);
    }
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
