/**
 * Owns pure detailed normalized-permission evaluation and provenance-limited explanation projection.
 * Source owners supply actual resource/relationship evidence; this layer validates consistency and
 * every supplied decision, indexes requested tuples and resolves them in the shared specificity order.
 * Batch-local indexes/winner reuse end with the invocation rather than becoming a cross-request
 * authority cache. Raw detailed results carry internal source identities, so public callers must
 * use the separately admitted explanation projection. Business-operation prerequisites, real
 * actor authentication and persistence remain outside this facts evaluator.
 */

import type {
    PermissionFactsIndexer,
    PermissionEvaluationRequest,
    PermissionEvaluationResult,
    PermissionExplanation,
    PermissionPair,
    PermissionPairResult,
    PermissionPolicyTarget,
    PermissionSourceDecision,
    PermissionSourceFacts,
    PermissionSourceLoad,
    PermissionSourceReference,
    PermissionFactsEvaluationInput,
    PermissionSourceDisclosure,
    PermissionStoredDecision,
    PermissionEvaluationScope,
    PermissionEvaluationBudget
} from '../../../../types/server/PermissionTypes';

import {isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {
    assertPermissionPairs,
    assertPermissionRecipient,
    PERMISSION_BOOLEAN_ALGEBRA,
    PERMISSION_RESOLUTION_SLOTS,
    isMandatoryPermissionPair,
    permissionAudiencePosition,
    permissionAudienceQualification,
    permissionInheritedPosition,
    resolvePermissionAllow,
    resolvePermissionWinner,
} from './resolution';
import {PERMISSION_AUDIENCES} from '../catalogue/values';

import {permissionPairKey} from '../../../../common/lib/permissionIdentifiers';

/**
 * Compare two supplied source resources by exact kind and application logical identity.
 * UUID case aliases compare through sameUuid, while other admitted opaque text keeps its existing
 * identity behavior. Original physical spellings remain available in provenance; this comparison
 * does not prove a real database relationship or normalize stored keys.
 */
function sameResource(left: PermissionSourceFacts['resource'], right: PermissionSourceFacts['resource']): boolean {
    return left.resourceType === right.resourceType && sameUuid(left.resourceId, right.resourceId);
}

/**
 * Build a namespace-qualified in-memory key for one supplied local policy target.
 * Validate fixed audience names, nonempty personal/Group text and personal Profile UUIDs before
 * using the optional per-invocation spelling cache. UUID normalization never replaces provenance
 * IDs, and opaque subjects retain their exact identity behavior. Malformed targets throw rather
 * than merging unrelated policies into an absent/anonymous scope.
 */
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

/**
 * Encode one supplied capability/responsibility tuple through the shared punctuation-safe key owner.
 * The result indexes decisions within this evaluation invocation without introducing another
 * pair-boundary serialization. Catalogue/value admission remains with the surrounding validators;
 * creating a lookup key neither compiles policy nor evaluates an effective grant.
 */
function pairKey(pair: PermissionPair): string {
    return permissionPairKey(pair.capability, pair.responsibility);
}

/**
 * Test a supplied source reference against actual recipient/participation facts and indexed direct Group membership.
 * Owner/personal policies compare the relevant Profile identity; Group policy requires identified
 * membership, and fixed audiences reuse the shared eligibility qualification. The identities map
 * avoids repeated spelling work. No roster scan, registration inference or policy-value decision
 * is performed by this relationship predicate.
 */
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

/**
 * Create fresh Allow/Deny provenance buckets in the one shared local/Event resolution order.
 * There are no arguments; callers populate only this invocation's requested-pair evidence.
 * The arrays describe transient source classes rather than stored ranks, delegation hierarchy
 * or persistent actor authority.
 */
function decisionBuckets() {
    return PERMISSION_RESOLUTION_SLOTS.map(() => ({allow: [] as PermissionSourceDecision[], deny: [] as PermissionSourceDecision[]}));
}

/**
 * Validate a supplied complete Group-ID array and build its logical membership set using identities as a spelling cache.
 * Nonarrays, nontext and empty IDs throw. Retained opaque nonempty text remains eligible input;
 * UUID aliases collapse to one logical membership. Source DBAL separately proves physical parent
 * identity, so this set never chooses between competing persisted Group rows.
 */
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

/**
 * Validate supplied source facts completely and index only the selected requested tuple keys.
 * Check recipient/resource scalars, memberships, every decision's value/identity/duplicate scope
 * and optional inspection collections before any owner result. Active source buckets and selected
 * local settings are distinct; loading an inspection scope never activates it. Return mutable
 * private lookup/winner state for this synchronous invocation only, with original source spellings
 * retained for provenance rather than caching external caller-owned facts across reads.
 */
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

    /**
     * Validate one stored cell's explicit value and resolve its tuple key within this source index.
     * Each distinct vocabulary tuple uses the shared applicability guard once, while every cell still
     * checks Allow/Deny. Return the shared exact key for policy-specific duplicate detection; malformed
     * evidence throws and no invalid or absent value is converted to Inherit.
     */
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
        // value/provenance indexes; a one-pair check does not build catalogue-sized results.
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

    // Winner memoization belongs to this validated index and ends with its surrounding invocation.
    const localWinners = new Map<string, readonly PermissionSourceDecision[]>();
    const inheritedWinners = new Map<string, readonly PermissionSourceDecision[]>();
    return {facts, groups, policies, activePairs, inspections, localWinners, inheritedWinners,
        protectedOwner: sameUuid(facts.ownerProfileId, facts.recipient.profileId)};
}

/**
 * Select actual provenance rows from the highest explicit class in the supplied decision buckets.
 * The shared winner and Allow folds decide its class/value; Deny wins equal-origin ties, retaining
 * all winning Group Denies without their losing Allows. Missing buckets/no explicit winner return
 * an empty selection. This does not add protected ownership or mandatory inherited floors.
 */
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

/**
 * Construct protected Allow provenance when the supplied facts' owner Profile matches the recipient.
 * Use the facts' original resource spelling and the dedicated owner-policy identity rather than
 * a fabricated saved personal row. Surrounding validation checks complete supplied evidence and
 * owner equality; actual Profile control remains caller-owned. This creates transient provenance
 * only, without reading or writing authority.
 */
function ownerDecision(facts: PermissionSourceFacts, pair: PermissionPair): PermissionSourceDecision {
    return {...pair, value: 'allow', source: {origin: 'local', resource: facts.resource,
        position: 'personal', policy: {kind: 'owner'}, inheritance: 'none'}};
}

/**
 * Resolve one supplied pair's local winner from this invocation-owned source index.
 * Actual protected ownership wins after complete facts validation; otherwise use ordinary source
 * buckets and cache the resulting provenance only within this index. Returned winners preserve
 * source identities and do not imply business-operation prerequisites or persistent grants.
 */
function localWinners(index: ReturnType<typeof indexFacts>, pair: PermissionPair): readonly PermissionSourceDecision[] {
    const key = pairKey(pair);
    let winners = index.localWinners.get(key);
    if (!winners) {
        winners = index.protectedOwner ? [ownerDecision(index.facts, pair)] : ordinaryWinners(index.activePairs.get(key));
        index.localWinners.set(key, winners);
    }
    return winners;
}

/**
 * Copy one actual upstream winning cell into immutable child-inheritance provenance.
 * mandatory keeps its upstream position and marks mandatoryConnection; optional inheritance uses
 * the shared destination specificity. Nested resource/policy identities are copied/frozen so
 * derived Event results can be shared without later caller mutation changing that provenance.
 */
function inheritedDecision(cell: PermissionSourceDecision, mandatory: boolean): PermissionSourceDecision {

    // These copies protect the shared derived result even when the public facts
    // API receives mutable caller-owned source/reference objects.
    const source: PermissionSourceReference = Object.freeze({...cell.source,
        resource: Object.freeze({...cell.source.resource}), policy: Object.freeze({...cell.source.policy}),
        origin: 'event' as const, position: mandatory ? cell.source.position : permissionInheritedPosition(cell.source.position),
        inheritance: mandatory ? 'mandatoryConnection' as const : 'optional' as const});
    return Object.freeze({...cell, source});
}

/**
 * Select one supplied pair's actual winning Event evidence for a child, using its validated Event index and accepted set.
 * Anonymous/no-Event inputs contribute nothing. Mandatory connection pairs import positive winners
 * independently of optional acceptance; other pairs require selection, with broad winners requiring
 * genuine Event participation and narrow winners retaining their position. Cache derived immutable
 * provenance within the Event index only, without creating new membership or saved authority.
 */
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

/**
 * Read one explicitly selected local policy setting from the validated source index for the supplied pair.
 * No selected policy returns null. Loaded inspection evidence or an implicit declared-audience,
 * recipient-personal or direct-Group scope can yield Allow/Deny/Inherit; an unrelated unloaded scope throws incomplete
 * evidence. The returned selected setting remains separate from winners and effective permission.
 */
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

/**
 * Evaluate one request against its supplied complete/failed source load using a fresh validation lifetime.
 * Delegate to the batch owner so repeat calls cannot trust a previously validated mutable facts
 * object. Structural request failures retain their throwing contract; source defects become
 * controlled failed results. Raw winners are internal evidence and require explanation projection
 * before any public output rather than disclosing source identities directly.
 */
export function evaluatePermissionFacts(request: PermissionEvaluationRequest, load: PermissionSourceLoad): PermissionEvaluationResult {

    // A public standalone call always starts a fresh validation lifetime, even
    // when its caller mutates and resubmits the same facts object later.
    return evaluatePermissionFactsBatch([{request, load}])[0]!;
}

/**
 * Evaluate supplied requests/loads synchronously with bounded invocation-owned source index reuse.
 * Validate every request first, gather the requested tuple unions and reference-use counts, then
 * share validated multiuse source indexes until their last dependent entry. Malformed loads/getters
 * become incomplete results; structural request errors still throw. Results retain request order,
 * and final-use cleanup drops successful/failed indexes and masks without a cross-request cache.
 */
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

    /**
     * Record one entry's local/Event source object roles and requested tuple union before trusting their contents.
     * index identifies the result position to mark when load/getter access is malformed. Complete
     * object references increment usage counts for later bounded index sharing; failed loads contribute
     * none. This bookkeeping catches access failures without turning them into uncaught request errors.
     */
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

    /**
     * Return a validated index for the supplied source facts within this batch's remaining-use lifetime.
     * Reuse multiuse successful indexes, memoize their validation failure, and build single-use indexes
     * ephemerally. Selected tuples come from that source's accumulated roles. Any validation error
     * propagates to controlled entry failure rather than allowing an owner shortcut or partial source.
     */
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

/**
 * Resolve one structurally validated request/load using the supplied invocation-owned facts indexer.
 * Propagate a declared failed load; otherwise verify resource/recipient agreement, nonrecursive
 * Event evidence and accepted pair applicability before resolving requested tuples. Source access/
 * consistency errors become failed:incomplete, while request validation remains outside that catch.
 * Actual database association identity was proved by the source owner, not queried again here.
 */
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

/**
 * Check account branch and Profile identity agreement between supplied facts and request.
 * Anonymous Profile null must match exactly; identified UUID values use the application equality
 * owner. This consistency check neither authenticates the actor nor selects a different account
 * branch when source evidence disagrees.
 */
function sameRecipient(facts: PermissionSourceFacts, request: PermissionEvaluationRequest): boolean {
    return facts.recipient.accountKind === request.recipient.accountKind
        && (facts.recipient.profileId === null ? request.recipient.profileId === null
            : sameUuid(facts.recipient.profileId, request.recipient.profileId));
}

/**
 * Resolve one pair from validated local/Event indexes, accepted inputs and optional selected local setting.
 * Protected actual ownership takes precedence, followed by independent positive connection floors;
 * ordinary local/inherited buckets otherwise use shared ordering/tie semantics. Return selected
 * setting, winning value and internal source references separately from effective Allow/unavailable.
 * No losing provenance, operation-admission claim or persistent actor result is introduced.
 */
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

/**
 * Project one detailed result with attribution only when every winning source passes an independent disclosure callback.
 * Without disclose, attribution is limited while capability/responsibility/effective value remain
 * accurate. Admitted source identities are copied for output; a single protected winner withholds
 * all attribution. This projection does not grant the underlying operation or invent disclosure
 * authority from the effective result itself.
 */
export function explainPermissionResult(result: PermissionPairResult, disclose?: PermissionSourceDisclosure): PermissionExplanation {

    // Admission is a synchronous boolean contract. Runtime misuse must not turn
    // a truthy object or pending asynchronous check into disclosure authority.
    const visible = disclose !== undefined && result.winners.every(source => admittedDisclosure(source, disclose));
    return {capability: result.capability, responsibility: result.responsibility, effectiveValue: result.effectiveValue,
        attribution: visible ? {status: 'visible', sources: result.winners.map(source => ({...source,
            resource: {...source.resource}, policy: {...source.policy}}))} : {status: 'limited'}};
}

/**
 * Apply the supplied disclosure callback to one winning source and admit only the literal synchronous true result.
 * Truthy objects and asynchronous decisions remain limited. Observe any returned promise rejection
 * without waiting or allowing later resolution to change current disclosure. Callback exceptions
 * retain their existing propagation behavior; no asynchronous result becomes authority by truthiness.
 */
function admittedDisclosure(source: PermissionSourceReference, disclose: PermissionSourceDisclosure): boolean {
    const admitted: unknown = disclose(source);
    if (admitted && typeof (admitted as PromiseLike<unknown>).then === 'function') {

        // Observe a rejected callback without waiting for it or changing this
        // result. A later resolution cannot authorize the current explanation.
        void Promise.resolve(admitted).catch(() => {});
    }
    return admitted === true;
}
