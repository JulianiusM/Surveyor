import {deserialize, serialize} from 'node:v8';
import type {EntityManager, ObjectLiteral, SelectQueryBuilder} from 'typeorm';
import type {PermissionExplicitValue, PermissionPolicyTarget, PermissionQuerySelection, PermissionRecipient, PermissionResourceType} from '../../../../types/PermissionPolicyTypes';
import type {PermissionQueryFrame, PermissionQueryIntegrity, PermissionQueryScope, PermissionQuerySemantics, PermissionQuerySemanticsFactory, PermissionQueryVocabulary} from '../../../../types/PermissionQueryTypes';
import type {PermissionDecisionAlgebra} from '../../../../types/PermissionResolutionTypes';
import {UUID_IDENTITY_PATTERN} from '../../lib/util';
import {Event} from '../entities/event/Event';
import {PermissionAcceptance} from '../entities/permissions/PermissionAcceptance';
import {PermissionAudiencePolicy} from '../entities/permissions/PermissionAudiencePolicy';
import {PermissionGroup} from '../entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../entities/permissions/PermissionGroupMember';
import {PermissionPersonalPolicy} from '../entities/permissions/PermissionPersonalPolicy';
import {getRootEventColumn, getRootRepository} from './EntityLifecycleService';
import {getEventParticipationQuery, getEventRegistrationSourceQuery} from './EventService';
import {getProfileIdentityQuery} from './UserService';
import {sqlIdentityCandidate, sqlIdentityEqual, sqlIdentityKey, sqlTextEqual, sqlUuidEqual, sqlUuidLowerCandidate} from '../utils/textComparison';
import {composedSubquery} from './QueryCompositionService';

const MAX_PERMISSION_WORD = '4294967295';
const PERMISSION_CANDIDATE_RELATION = 'permissionSourceCandidates';

const sqlAlgebra: PermissionDecisionAlgebra<string> = {
    falseValue: '0',
    and: sqlAnd,
    or: sqlOr,
    not: value => value === '0' ? MAX_PERMISSION_WORD : value === MAX_PERMISSION_WORD ? '0' : `(${MAX_PERMISSION_WORD} ^ ${value})`,
    choose: sqlChoose,
};

/** Choose independently at every word bit, eliminating known branches before ORM composition. */
function sqlChoose(condition: string, whenTrue: string, whenFalse: string): string {
    if (condition === '0') return whenFalse;
    if (condition === MAX_PERMISSION_WORD || whenTrue === whenFalse) return whenTrue;
    return sqlOr(sqlAnd(condition, whenTrue), sqlAnd(sqlAlgebra.not(condition), whenFalse));
}

/** Fold constant conjunctions so complete catalogue projections retain bounded query size. */
function sqlAnd(left: string, right: string): string {
    if (left === '0' || right === '0') return '0';
    if (left === MAX_PERMISSION_WORD) return right;
    if (right === MAX_PERMISSION_WORD || left === right) return left;
    return `(${left} & ${right})`;
}

/** Fold constant disjunctions without choosing permission precedence. */
function sqlOr(left: string, right: string): string {
    if (left === MAX_PERMISSION_WORD || right === MAX_PERMISSION_WORD) return MAX_PERMISSION_WORD;
    if (left === '0') return right;
    if (right === '0' || left === right) return left;
    return `(${left} | ${right})`;
}

/** Lift one database predicate into a bitwise truth value without selecting permission meaning. */
function booleanWord(predicate: string): string {
    return predicate === '0' ? '0' : predicate === '1' ? MAX_PERMISSION_WORD
        : `(CASE WHEN ${predicate} THEN ${MAX_PERMISSION_WORD} ELSE 0 END)`;
}

/** Name a projected logical decision input without exposing its column layout to the feature. */
function inputColumn(position: number, value: PermissionExplicitValue): string {
    return `s${position}${value === 'allow' ? 'a' : 'd'}`;
}

/** Select an embedded numeric field using the generated, finite catalogue word ordinal. */
function policyWord(owner: string, value: PermissionExplicitValue, index: string, words: readonly number[]): string {
    if (words.length === 1) return `${owner}.policyData.${value}${words[0]}`;
    const branches = words.map(word => `WHEN ${word} THEN ${owner}.policyData.${value}${word}`);
    return `(CASE ${index} ${branches.join(' ')} ELSE 0 END)`;
}

/** Capture the private candidate SQL/bindings once in each executed statement, never in a cross-request cache. */
function attachCandidateRelation(query: SelectQueryBuilder<ObjectLiteral>, candidates: SelectQueryBuilder<ObjectLiteral>): void {
    if (query.expressionMap.commonTableExpressions.some(expression => expression.alias === PERMISSION_CANDIDATE_RELATION)) return;
    // Namespace before attaching the generated CTE body. Caller bindings cannot overwrite source
    // parameters, and every nested source probe references this same captured relation.
    query.addCommonTableExpression(composedSubquery(query, candidates, 'candidateScope'), PERMISSION_CANDIDATE_RELATION);
}

/** Build a parameter-free reference to this statement's already captured candidate relation. */
function candidateRelationReference(manager: EntityManager): SelectQueryBuilder<ObjectLiteral> {
    return manager.createQueryBuilder().select('candidateScope.id', 'id').from(PERMISSION_CANDIDATE_RELATION, 'candidateScope');
}

/** Treat a composed ORM source as an existence fact, preserving its private parameter namespace. */
function exists<T extends ObjectLiteral>(facts: SelectQueryBuilder<ObjectLiteral>, source: SelectQueryBuilder<T>, prefix: string): string {
    return `EXISTS ${composedSubquery(facts, source, prefix)}`;
}

/** Apply the same distinct candidate IDs to every source probe and fact relation. */
function constrainCandidates(query: SelectQueryBuilder<ObjectLiteral>, candidates: SelectQueryBuilder<ObjectLiteral>, key: string): void {
    query.innerJoin(composedSubquery(query, candidates, 'candidate'), 'permissionCandidates', `permissionCandidates.id = ${key}`);
}

/** Bind the application's actual UUID grammar when SQL must also preserve opaque root identities. */
function rootIdentity(query: SelectQueryBuilder<ObjectLiteral>, stored: string, key: string): string {
    query.setParameter('permissionRootUuidPattern', UUID_IDENTITY_PATTERN);
    return sqlIdentityEqual(stored, key, ':permissionRootUuidPattern');
}

/** Retain physical collation aliases for inspection while adding actual UUID-case matches. */
function resourceCandidate(stored: string, key: string): string {
    return sqlIdentityCandidate(stored, key, sqlIdentityEqual(stored, key, ':permissionRootUuidPattern'));
}

/** Refuse competing physical root spellings only in the actual candidate and associated-Event scope. */
function rootIdentityProbes(manager: EntityManager, type: PermissionResourceType,
    candidates: SelectQueryBuilder<ObjectLiteral>): SelectQueryBuilder<ObjectLiteral>[] {
    const roots = getRootRepository(manager, type).createQueryBuilder('selectedRoot').select('1');
    constrainCandidates(roots, candidates, 'selectedRoot.id');
    const companions = getRootRepository(manager, type).createQueryBuilder('companionRoot').select('1');
    companions.where(rootIdentity(companions, 'companionRoot.id', 'selectedRoot.id'))
        .andWhere(`NOT ${sqlTextEqual('companionRoot.id', 'selectedRoot.id')}`);
    const probes = [roots.andWhere(exists(roots, companions, 'rootAmbiguity')).limit(1)];

    const eventColumn = getRootEventColumn(manager, type);
    if (!eventColumn) return probes;
    const children = getRootRepository(manager, type).createQueryBuilder('selectedChild').select('1');
    constrainCandidates(children, candidates, 'selectedChild.id');
    const events = manager.getRepository(Event).createQueryBuilder('associatedEvent').select('COUNT(*)');
    events.where(rootIdentity(events, 'associatedEvent.id', `selectedChild.${manager.dataSource.driver.escape(eventColumn)}`));
    // Count only Events at this real relationship. An unrelated duplicate must
    // never fail a healthy scope, while an owner shortcut cannot select a survivor.
    probes.push(children.andWhere(`${composedSubquery(children, events, 'eventAmbiguity')} > 1`).limit(1));
    return probes;
}

/** Read real source-module participation without duplicating its relationship registry. */
function participant(facts: SelectQueryBuilder<ObjectLiteral>, manager: EntityManager,
    id: string | null, recipient: PermissionRecipient, prefix: string): string {
    if (!recipient.profileId || !id) return '0';
    const source = getEventParticipationQuery(recipient.profileId, manager);
    return exists(facts, source.select('1').andWhere(`${source.alias}.id = ${id}`), prefix);
}

/** Aggregate one physical source family over at most six requested words.
 * Integrity is checked separately, so this relation may narrow decision retrieval without hiding corrupt evidence. */
function decisionRelation(manager: EntityManager, selection: PermissionQuerySelection, semantics: PermissionQuerySemantics,
    kind: PermissionPolicyTarget['kind'], sourceType: PermissionResourceType,
    candidates: SelectQueryBuilder<ObjectLiteral>, wordRelation: string): SelectQueryBuilder<ObjectLiteral> | null {
    const selectors = semantics.sources.map((selector, position) => ({selector, position}))
        .filter(({selector}) => selector.target.kind === kind && selector.qualification !== 'never');
    if (!selectors.length || !semantics.words.some(word => sourceType === selection.resourceType || word.eventApplicable !== 0)) return null;

    // One family scan replaces a correlated lookup for every pair/source class.
    // Logical resource grouping keeps binary UUID spellings equivalent while preserving opaque text exactly.
    const query = manager.createQueryBuilder().select('selectedScopeKeys.sourceKey', 'sourceKey')
        .setParameter('permissionRootUuidPattern', UUID_IDENTITY_PATTERN);
    if (kind === 'personal') {
        query.from(PermissionPersonalPolicy, 'p')
            .where(sqlUuidLowerCandidate('p.profile_id', 'LOWER(:decisionProfile)'), {decisionProfile: selection.recipient.profileId});
    } else if (kind === 'group') {
        query.from(PermissionGroup, 'p')
            .innerJoin(PermissionGroupMember, 'm', 'm.group_id = p.id')
            .where(sqlUuidLowerCandidate('m.profile_id', 'LOWER(:decisionProfile)'), {decisionProfile: selection.recipient.profileId});
    } else {
        query.from(PermissionAudiencePolicy, 'p');
    }
    constrainIntegrityScope(manager, query, selection.resourceType, 'p', sourceType, candidates);
    query.innerJoin(wordRelation, 'selectedWord', sourceType === selection.resourceType ? '1 = 1' : 'selectedWord.eventApplicable <> 0')
        .addSelect('selectedWord.wordIndex', 'wordIndex');
    for (const {selector, position} of selectors) {
        const qualified = selector.target.kind === 'audience' ? `p.audience = :decisionAudience${position}` : '1';
        if (selector.target.kind === 'audience') query.setParameter(`decisionAudience${position}`, selector.target.audience);
        // Groups retain independent Allow/Deny words; equal-specificity Deny is resolved by
        // the shared feature fold after all matching policy rows have contributed.
        for (const value of ['allow', 'deny'] as const) {
            query.addSelect(`BIT_OR(CASE WHEN ${qualified} THEN ${policyWord('p', value, 'selectedWord.wordIndex', semantics.words.map(word => word.index))} ELSE 0 END)`,
                inputColumn(position, value));
        }
    }
    // Complete per-reference inspection has already proved this joined logical key. Reuse
    // it instead of normalizing the same stored resource spelling for every Group/word row.
    return query.groupBy('selectedScopeKeys.sourceKey').addGroupBy('selectedWord.wordIndex');
}

/** Attach one source family once and project its already aggregated pair cells. */
function attachDecisionRelations(facts: SelectQueryBuilder<ObjectLiteral>, manager: EntityManager, selection: PermissionQuerySelection,
    semantics: PermissionQuerySemantics, candidates: SelectQueryBuilder<ObjectLiteral>, sourceType: PermissionResourceType,
    id: string, origin: 'l' | 'e', wordRelation: string): void {
    const families = new Map<string, string>();
    for (const kind of ['audience', 'personal', 'group'] as const) {
        const relation = decisionRelation(manager, selection, semantics, kind, sourceType, candidates, wordRelation);
        if (!relation) continue;
        const alias = `${origin}_${kind}`;
        facts.leftJoin(composedSubquery(facts, relation, alias), alias,
            `${alias}.sourceKey = ${sqlIdentityKey(id, ':permissionRootUuidPattern')} AND ${alias}.wordIndex = requestedWord.wordIndex`);
        families.set(kind, alias);
    }
    // Unqualified sources and inapplicable Event pairs are literal absence, not additional database lookups.
    for (const [position, selector] of semantics.sources.entries()) {
        const alias = families.get(selector.target.kind);
        for (const value of ['allow', 'deny'] as const) {
            facts.addSelect(alias && selector.qualification !== 'never' ? `COALESCE(${alias}.${inputColumn(position, value)}, 0)` : '0',
                `${origin}${inputColumn(position, value)}`);
        }
    }
}

/** Fold only requested optional cells into six numeric words without multiplying rows by all pairs. */
function attachAcceptedPairs(facts: SelectQueryBuilder<ObjectLiteral>, manager: EntityManager, selection: PermissionQuerySelection,
    semantics: PermissionQuerySemantics, candidates: SelectQueryBuilder<ObjectLiteral>, hasEvent: boolean, wordRelation: string): void {
    if (hasEvent) {
        const accepted = manager.getRepository(PermissionAcceptance).createQueryBuilder('cell')
            .select('selectedScopeKeys.sourceKey', 'sourceKey')
            .setParameter('permissionRootUuidPattern', UUID_IDENTITY_PATTERN);
        constrainIntegrityScope(manager, accepted, selection.resourceType, 'cell', selection.resourceType, candidates);
        const words = semantics.words.map(word => {
            // Each branch uses the compiler-supplied bit for one exact requested tuple;
            // every other accepted row contributes zero without altering completeness checks.
            const pairs = word.pairs.map((pair, index) => {
                const capability = `accepted${word.index}_${index}_capability`;
                const responsibility = `accepted${word.index}_${index}_responsibility`;
                accepted.setParameters({[capability]: pair.capability, [responsibility]: pair.responsibility});
                return `WHEN cell.capability = :${capability} AND cell.responsibility = :${responsibility} THEN ${pair.mask}`;
            });
            return `WHEN ${word.index} THEN (CASE ${pairs.join(' ')} ELSE 0 END)`;
        });
        accepted.innerJoin(wordRelation, 'selectedWord', '1 = 1').addSelect('selectedWord.wordIndex', 'wordIndex')
            .addSelect(`BIT_OR(CASE selectedWord.wordIndex ${words.join(' ')} ELSE 0 END)`, 'accepted')
            .groupBy('selectedScopeKeys.sourceKey').addGroupBy('selectedWord.wordIndex');
        facts.leftJoin(composedSubquery(facts, accepted, 'accepted'), 'acceptedWords',
            `acceptedWords.sourceKey = ${sqlIdentityKey('r.id', ':permissionRootUuidPattern')} AND acceptedWords.wordIndex = requestedWord.wordIndex`);
    }
    facts.addSelect(hasEvent ? 'COALESCE(acceptedWords.accepted, 0)' : '0', 'accepted');
}

/** Materialize one source-fact row per candidate and nonempty requested word. */
function buildPermissionQueryFacts(manager: EntityManager, selection: PermissionQuerySelection, prefix: string,
    semantics: PermissionQuerySemantics, candidates: SelectQueryBuilder<ObjectLiteral>, wordRelation: string) {
    const root = 'r';
    const event = 'e';
    const facts = getRootRepository(manager, selection.resourceType).createQueryBuilder(root)
        .select(`${root}.id`, 'id').setParameter('permissionRootUuidPattern', UUID_IDENTITY_PATTERN) as SelectQueryBuilder<ObjectLiteral>;
    constrainCandidates(facts, candidates, `${root}.id`);
    facts.innerJoin(wordRelation, 'requestedWord', '1 = 1').addSelect('requestedWord.wordIndex', 'wordIndex')
        .addSelect('requestedWord.required', 'required').addSelect('requestedWord.eventApplicable', 'eventApplicable')
        .addSelect('requestedWord.mandatory', 'mandatoryPairs');
    const eventColumn = getRootEventColumn(manager, selection.resourceType);
    if (eventColumn) facts.leftJoin(Event, event, rootIdentity(facts, `${event}.id`, `${root}.${manager.dataSource.driver.escape(eventColumn)}`));
    const hasEvent = eventColumn ? `${event}.id IS NOT NULL` : '0';
    const eventIdentity = eventColumn ? sqlUuidEqual(`${root}.${manager.dataSource.driver.escape(eventColumn)}`, `${event}.id`) : '0';
    facts.addSelect(booleanWord(eventColumn ? `(${root}.${manager.dataSource.driver.escape(eventColumn)} IS NULL OR (${hasEvent} AND ${eventIdentity}))` : '1'), 'complete');
    facts.addSelect(booleanWord(selection.recipient.profileId ? sqlUuidEqual(`${root}.owner_id`, `:${prefix}_recipient`) : '0'), 'owner')
        .setParameter(`${prefix}_recipient`, selection.recipient.profileId);
    facts.addSelect(booleanWord(eventColumn && selection.recipient.profileId
        ? sqlUuidEqual(`${event}.owner_id`, `:${prefix}_recipient`) : '0'), 'eventOwner');
    facts.addSelect(booleanWord(eventColumn ? participant(facts, manager, `${event}.id`, selection.recipient, prefix) : '0'), 'eventParticipant');
    facts.addSelect(booleanWord(participant(facts, manager, selection.resourceType === 'event' ? `${root}.id` : eventColumn ? `${event}.id` : null,
        selection.recipient, prefix)), 'rootParticipant');

    // Each physical source family is scanned once per side, regardless of the number of selected pairs.
    attachDecisionRelations(facts, manager, selection, semantics, candidates, selection.resourceType, `${root}.id`, 'l', wordRelation);
    if (eventColumn) attachDecisionRelations(facts, manager, selection, semantics, candidates, 'event', `${event}.id`, 'e', wordRelation);
    else for (const [position] of semantics.sources.entries()) for (const value of ['allow', 'deny'] as const) facts.addSelect('0', `e${inputColumn(position, value)}`);
    attachAcceptedPairs(facts, manager, selection, semantics, candidates, !!eventColumn, wordRelation);
    return facts;
}

/** Resolve one local or actual-associated source key without widening its candidate scope. */
function integritySourceKey(manager: EntityManager, type: PermissionResourceType, sourceType: PermissionResourceType, alias: string): string | null {
    if (sourceType === type) return `${alias}.id`;
    const eventColumn = getRootEventColumn(manager, type);
    return eventColumn ? `${alias}.${manager.dataSource.driver.escape(eventColumn)}` : null;
}

/** Restrict a normalized source owner to extant local roots or their actual associated Events. */
function constrainIntegrityScope(manager: EntityManager, query: SelectQueryBuilder<ObjectLiteral>,
    type: PermissionResourceType, policy: string, sourceType: PermissionResourceType,
    candidates: SelectQueryBuilder<ObjectLiteral>): void {
    const keys = integrityLogicalSourceKeys(manager, type, sourceType, candidates);
    if (!keys) {
        query.andWhere('0');
        return;
    }
    query.andWhere(`${policy}.resource_type = :integrityType`, {integrityType: sourceType})
        .innerJoin(composedSubquery(query, keys, 'scopeKeys'), 'selectedScopeKeys',
            resourceCandidate(`${policy}.resource_id`, 'CONVERT(selectedScopeKeys.sourceKey USING utf8mb4)'));
}

/** Join each logical source identity once, retaining opaque bytes and UUID case equivalence.
 * A correlated positive EXISTS can cache under a broader physical collation than the application's
 * candidate rule. A flat relation also exposes the existing resource lookup index to the optimizer. */
function integrityLogicalSourceKeys(manager: EntityManager, type: PermissionResourceType, sourceType: PermissionResourceType,
    candidates: SelectQueryBuilder<ObjectLiteral>): SelectQueryBuilder<ObjectLiteral> | null {
    const roots = getRootRepository(manager, type).createQueryBuilder('scopeRoot');
    const key = integritySourceKey(manager, type, sourceType, 'scopeRoot');
    if (!key) return null;
    roots.select(sqlIdentityKey(key, ':permissionRootUuidPattern'), 'sourceKey').distinct(true)
        .setParameter('permissionRootUuidPattern', UUID_IDENTITY_PATTERN);
    // Repeated children may refer to one Event using different UUID casing. Deduplicate the
    // actual logical key before joining acceptance rows, whose duplicate proof counts raw rows.
    constrainCandidates(roots, candidates, 'scopeRoot.id');
    return roots;
}

/** Inspect recipient identity only where at least one selected Root actually exists. */
function recipientIdentityProbe(manager: EntityManager, type: PermissionResourceType,
    recipient: PermissionRecipient, candidates: SelectQueryBuilder<ObjectLiteral>): SelectQueryBuilder<ObjectLiteral> | null {
    if (!recipient.profileId) return null;
    // Empty scopes remain complete and zero Profiles adds no existence/account
    // requirement. The composed ID-only source keeps its private parameter names.
    const profiles = getProfileIdentityQuery(manager, recipient.profileId).select('1').having('COUNT(*) > 1');
    const scoped = getRootRepository(manager, type).createQueryBuilder('actorIdentityRoot').select('1');
    constrainCandidates(scoped, candidates, 'actorIdentityRoot.id');
    return scoped.where(exists(scoped, profiles, 'recipientIdentity')).limit(1);
}

/** Refuse unrequestable retained identities before any owner or policy shortcut. */
function emptyIdentityProbe(manager: EntityManager, type: PermissionResourceType,
    candidates: SelectQueryBuilder<ObjectLiteral>): SelectQueryBuilder<ObjectLiteral> {
    const eventColumn = getRootEventColumn(manager, type);
    const empty = getRootRepository(manager, type).createQueryBuilder('emptyRoot').select('1');
    constrainCandidates(empty, candidates, 'emptyRoot.id');
    const emptyRelationship = eventColumn ? ` OR CHAR_LENGTH(emptyRoot.${manager.dataSource.driver.escape(eventColumn)}) = 0` : '';
    return empty.where(`(CHAR_LENGTH(emptyRoot.id) = 0${emptyRelationship})`).limit(1);
}

/** Check only the selected Root and its actual associated Event owner vocabulary. */
function ownerIdentityProbe(manager: EntityManager, type: PermissionResourceType,
    candidates: SelectQueryBuilder<ObjectLiteral>): SelectQueryBuilder<ObjectLiteral> {
    const eventColumn = getRootEventColumn(manager, type);
    const owners = getRootRepository(manager, type).createQueryBuilder('integrityOwner').select('1');
    constrainCandidates(owners, candidates, 'integrityOwner.id');
    const invalidOwners = ['(integrityOwner.owner_id IS NOT NULL AND LOWER(integrityOwner.owner_id) NOT REGEXP :ownerUuidPattern)'];
    if (eventColumn) {
        owners.leftJoin(Event, 'integrityOwnerEvent', rootIdentity(owners, 'integrityOwnerEvent.id', `integrityOwner.${manager.dataSource.driver.escape(eventColumn)}`));
        invalidOwners.push('(integrityOwnerEvent.owner_id IS NOT NULL AND LOWER(integrityOwnerEvent.owner_id) NOT REGEXP :ownerUuidPattern)');
    }
    return owners.where(`(${invalidOwners.join(' OR ')})`, {ownerUuidPattern: UUID_IDENTITY_PATTERN}).limit(1);
}

/** Inspect broad registration candidates without allowing a malformed raw FK to disappear. */
function registrationIdentityProbe(manager: EntityManager, type: PermissionResourceType,
    recipient: PermissionRecipient, candidates: SelectQueryBuilder<ObjectLiteral>): SelectQueryBuilder<ObjectLiteral> | null {
    if (!recipient.profileId) return null;
    const keys = integrityLogicalSourceKeys(manager, type, 'event', candidates);
    if (!keys) return null;
    const registration = getEventRegistrationSourceQuery(recipient.profileId, manager, true).select('1');
    const broadKey = 'CONVERT(selectedRegistrationKeys.sourceKey USING utf8mb4)';
    const exactKey = 'CONVERT(exactRegistrationKeys.sourceKey USING utf8mb4)';
    registration.setParameter('permissionRootUuidPattern', UUID_IDENTITY_PATTERN)
        .innerJoin(composedSubquery(registration, keys, 'registrationKeys'), 'selectedRegistrationKeys',
            resourceCandidate('registration.event_id', broadKey))
        .leftJoin(composedSubquery(registration, keys, 'exactRegistrationKeys'), 'exactRegistrationKeys',
            sqlIdentityEqual('registration.event_id', exactKey, ':permissionRootUuidPattern'))
        // Registration storage validates against the whole selected logical Event set, unlike
        // the per-reference policy guard. Keep that any-exact rule in a flat join: a correlated
        // negative proof can reuse a healthy row's result for an accent alias under a CI cache key.
        .andWhere(`(NOT ${sqlUuidEqual('registration.profile_id', ':profileId')}`
            + ' OR exactRegistrationKeys.sourceKey IS NULL)');
    return registration.limit(1);
}

/** Preserve missing associated Events as a separate completeness fact on the candidate snapshot. */
function missingEventProbe(manager: EntityManager, type: PermissionResourceType,
    candidates: SelectQueryBuilder<ObjectLiteral>): SelectQueryBuilder<ObjectLiteral> | null {
    const eventColumn = getRootEventColumn(manager, type);
    if (!eventColumn) return null;
    // This remains a plain read on the existing snapshot, with the same scoped
    // relationship and missing-parent rule as the evaluator's source owner.
    const missingQuery = getRootRepository(manager, type).createQueryBuilder('integrityRoot').select('integrityRoot.id', 'id');
    missingQuery.leftJoin(Event, 'integrityEvent', rootIdentity(missingQuery, 'integrityEvent.id', `integrityRoot.${manager.dataSource.driver.escape(eventColumn)}`))
        .where(`integrityRoot.${manager.dataSource.driver.escape(eventColumn)} IS NOT NULL`)
        .andWhere(`(integrityEvent.id IS NULL OR NOT ${sqlUuidEqual(`integrityRoot.${manager.dataSource.driver.escape(eventColumn)}`, 'integrityEvent.id')})`);
    constrainCandidates(missingQuery, candidates, 'integrityRoot.id');
    return missingQuery.limit(1);
}

/** Build a minimal recipient-scoped parent relation without multiplying headers by their decision cells. */
function integrityParentQuery(manager: EntityManager, kind: PermissionPolicyTarget['kind'] | 'accepted',
    recipient: PermissionRecipient): SelectQueryBuilder<ObjectLiteral> {
    const query = manager.createQueryBuilder().select('1').setParameter('permissionRootUuidPattern', UUID_IDENTITY_PATTERN);
    if (kind === 'accepted') return query.from(PermissionAcceptance, 'cell');
    const policy = kind === 'audience' ? PermissionAudiencePolicy : kind === 'personal' ? PermissionPersonalPolicy : PermissionGroup;
    query.from(policy, 'policy');
    // Canonical/compiled values live on this actual row. No decision child remains to
    // multiply the identity proof or require a second Group FK interpretation.
    if (kind === 'personal') query.andWhere(sqlUuidLowerCandidate('policy.profile_id', 'LOWER(:integrityProfile)'), {integrityProfile: recipient.profileId});
    if (kind === 'group') query.innerJoin(PermissionGroupMember, 'integrityMember', 'integrityMember.group_id = policy.id')
        .andWhere(sqlUuidLowerCandidate('integrityMember.profile_id', 'LOWER(:integrityProfile)'), {integrityProfile: recipient.profileId});
    return query;
}

/** Inspect every stored word, including inactive audiences and bits absent from the requested mask.
 * Layout/applicability are supplied by the feature; DBAL only compares complete physical fields. */
function compiledFrameFailure(query: SelectQueryBuilder<ObjectLiteral>, frame: PermissionQueryFrame): string {
    query.setParameter('expectedPolicyLayout', frame.layout);
    const failures = ['policy.policyData.layout IS NULL', `NOT ${sqlTextEqual('policy.policyData.layout', ':expectedPolicyLayout')}`];
    for (const [word, supported] of frame.supported.entries()) {
        const allow = `policy.policyData.allow${word}`;
        const deny = `policy.policyData.deny${word}`;
        for (const value of [allow, deny]) {
            failures.push(`${value} IS NULL`, `${value} < 0`, `${value} > ${MAX_PERMISSION_WORD}`, `${value} <> FLOOR(${value})`);
        }
        failures.push(`(${allow} & ${deny}) <> 0`, `((${allow} | ${deny}) & ${(0xffffffff ^ supported) >>> 0}) <> 0`);
    }
    return `(${failures.join(' OR ')})`;
}

/** Preserve the original per-reference source refusal, including broad CI aliases of another selected key. */
function sourceReferenceFailure(kind: PermissionPolicyTarget['kind'] | 'accepted', owner: string): string[] {
    const key = 'CONVERT(selectedScopeKeys.sourceKey USING utf8mb4)';
    const failures = [`NOT ${sqlIdentityEqual(`${owner}.resource_id`, key, ':permissionRootUuidPattern')}`,
        `NOT ${sqlTextEqual(`${owner}.resource_type`, ':integrityType')}`];
    if (kind === 'personal') failures.push(`NOT ${sqlUuidEqual('policy.profile_id', ':integrityProfile')}`);
    if (kind === 'group') failures.push('CHAR_LENGTH(policy.id) = 0',
        `NOT ${sqlUuidEqual('integrityMember.profile_id', ':integrityProfile')}`,
        `NOT ${sqlIdentityEqual('integrityMember.group_id', 'policy.id', ':permissionRootUuidPattern')}`);
    return failures;
}

/** Check finite labels by common-encoding bytes, without collation aliases or value interpretation. */
function exactVocabulary(query: SelectQueryBuilder<ObjectLiteral>, column: string, values: readonly string[], parameter: string): string {
    if (!values.length) return '0';
    // Hex transports the feature-supplied labels through any retained column encoding. This
    // is exact byte validation, not policy compilation or a DBAL-owned capability catalogue.
    query.setParameter(parameter, values.map(value => Buffer.from(value, 'utf8').toString('hex').toUpperCase()));
    return `COALESCE(HEX(CONVERT(${column} USING utf8mb4)) IN (:...${parameter}), 0)`;
}

/** Execute independent existence probes in one round trip without dropping any inspected source.
 * Each child remains an ORM-built, separately namespaced query over the same candidate snapshot. */
async function readIntegrityProbes(manager: EntityManager, type: PermissionResourceType,
    probes: readonly SelectQueryBuilder<ObjectLiteral>[], candidates: SelectQueryBuilder<ObjectLiteral>): Promise<boolean[]> {
    if (!probes.length) return [];
    // An aggregate over a zero-or-one seed always returns one scalar row, including an empty
    // candidate/root table. LIMIT bounds the seed read without depending on handwritten SELECT SQL.
    const seed = getRootRepository(manager, type).createQueryBuilder('probeSeed').select('1').limit(1);
    const query = manager.createQueryBuilder().select('COUNT(*)', 'empty');
    attachCandidateRelation(query, candidates);
    query.from(composedSubquery(query, seed, 'seed'), 'scalarSeed');
    for (const [index, probe] of probes.entries()) query.addSelect(exists(query, probe, `integrityProbe${index}`), `failure${index}`);
    const row = await query.getRawOne<Record<string, string | number>>();
    // A missing scalar row is infrastructure failure, never proof that the probes were absent.
    if (!row) throw new Error('Permission integrity probe returned no result');
    return probes.map((_, index) => Number(row[`failure${index}`]) !== 0);
}

/** Project one selected physical family once for both identity and compiled completeness.
 * The union carries private facts only; no canonical JSON, roster or policy body is transferred. */
function integrityFamilyFacts(manager: EntityManager, type: PermissionResourceType, sourceType: PermissionResourceType,
    kind: PermissionPolicyTarget['kind'] | 'accepted', recipient: PermissionRecipient,
    candidates: SelectQueryBuilder<ObjectLiteral>, frame: PermissionQueryFrame,
    vocabulary: PermissionQueryVocabulary): SelectQueryBuilder<ObjectLiteral> {
    const query = integrityParentQuery(manager, kind, recipient);
    const owner = kind === 'accepted' ? 'cell' : 'policy';
    constrainIntegrityScope(manager, query, type, owner, sourceType, candidates);
    const failures = sourceReferenceFailure(kind, owner);
    if (kind === 'audience') failures.push(`NOT ${exactVocabulary(query, 'policy.audience', vocabulary.audiences, 'validAudiences')}`);
    if (kind === 'accepted') failures.push(`NOT ${exactVocabulary(query, 'cell.capability', frame.acceptedCapabilities, 'validAcceptedCapabilities')}`,
        `NOT ${exactVocabulary(query, 'cell.responsibility', vocabulary.responsibilities, 'validResponsibilities')}`);

    // Personal rows in this selected reader all refer to the same admitted Profile after
    // the raw-reference proof. Group IDs instead share one namespace across local/Event sources.
    let logical = 'selectedScopeKeys.sourceKey';
    if (kind === 'group') {
        // A native UUID PK already has one logical spelling. Only this parent uniqueness
        // key can skip UUID-shape work; raw member/resource references are still inspected above.
        logical = `(CASE WHEN COERCIBILITY(policy.id) = 5 THEN BINARY HEX(policy.id)`
            + ` ELSE ${sqlIdentityKey('policy.id', ':permissionRootUuidPattern')} END)`;
    }
    else if (kind === 'audience') logical = `BINARY CONCAT(HEX(selectedScopeKeys.sourceKey), ':', HEX(policy.audience))`;
    else if (kind === 'accepted') logical = `BINARY CONCAT(HEX(selectedScopeKeys.sourceKey), ':', HEX(cell.capability), ':', HEX(cell.responsibility))`;
    return query.select(':sourceKind', 'kind').addSelect(':identityScope', 'identityScope')
        .addSelect(logical, 'logicalId').addSelect(kind === 'accepted' ? 'NULL' : 'HEX(policy.id)', 'physicalId')
        .addSelect(`CASE WHEN ${failures.join(' OR ')} THEN 1 ELSE 0 END`, 'invalidIdentity')
        .addSelect(kind === 'accepted' ? '0' : `CASE WHEN ${compiledFrameFailure(query, frame)} THEN 1 ELSE 0 END`, 'invalidCompiled')
        .setParameters({sourceKind: kind, identityScope: kind === 'group' ? '' : sourceType});
}

/** Inspect every source family once, then reduce complete physical facts to scalar failure flags.
 * Grouping detects duplicate logical parents/acceptances, including competing Group spellings
 * across the local and actual Event source graph. Repeated physical Event reuse remains one identity. */
async function readSelectedSourceIntegrity(manager: EntityManager, type: PermissionResourceType,
    sourceTypes: readonly PermissionResourceType[], recipient: PermissionRecipient,
    candidates: SelectQueryBuilder<ObjectLiteral>, localFrame: PermissionQueryFrame, eventFrame: PermissionQueryFrame,
    vocabulary: PermissionQueryVocabulary): Promise<Pick<PermissionQueryIntegrity, 'invalidIdentity' | 'invalidCompiled'>> {
    const aggregate = manager.createQueryBuilder();
    attachCandidateRelation(aggregate, candidates);
    const sources: string[] = [];
    for (const sourceType of sourceTypes) {
        for (const kind of ['audience', 'personal', 'group', 'accepted'] as const) {
            if ((kind === 'personal' || kind === 'group') && !recipient.profileId) continue;
            const family = integrityFamilyFacts(manager, type, sourceType, kind, recipient, candidateRelationReference(manager),
                sourceType === type ? localFrame : eventFrame, vocabulary);
            sources.push(composedSubquery(aggregate, family, 'integrityFamily'));
        }
    }
    const grouped = manager.createQueryBuilder().select('MAX(f.invalidIdentity)', 'invalidIdentity')
        .addSelect('MAX(f.invalidCompiled)', 'invalidCompiled')
        .addSelect("CASE WHEN f.kind = 'accepted' THEN COUNT(*) > 1 ELSE COUNT(DISTINCT f.physicalId) > 1 END", 'duplicateIdentity')
        .from(`(${sources.join(' UNION ALL ')})`, 'f')
        .groupBy('f.kind').addGroupBy('f.identityScope').addGroupBy('f.logicalId');
    // One final aggregate also returns a row for an empty candidate/family set. Source facts
    // remain on the database side, and a corrupt unrequested/inactive row still makes MAX fail.
    aggregate.select('COALESCE(MAX(g.invalidIdentity OR g.duplicateIdentity), 0)', 'invalidIdentity')
        .addSelect('COALESCE(MAX(g.invalidCompiled), 0)', 'invalidCompiled')
        .from(`(${grouped.getQuery()})`, 'g');
    const row = await aggregate.getRawOne<{invalidIdentity: string | number; invalidCompiled: string | number}>();
    if (!row) throw new Error('Permission source integrity returned no result');
    return {invalidIdentity: Number(row.invalidIdentity) !== 0, invalidCompiled: Number(row.invalidCompiled) !== 0};
}

/**
 * Read complete source identity/relationship/frame facts before a disclosure query.
 * The permission feature supplies finite vocabulary and layout facts; every actual source row
 * is inspected within the explicit candidates and their actual associated Events.
 */
export async function readPermissionQueryIntegrity(manager: EntityManager, type: PermissionResourceType,
    recipient: PermissionRecipient, candidates: SelectQueryBuilder<ObjectLiteral>, localFrame: PermissionQueryFrame,
    eventFrame: PermissionQueryFrame, vocabulary: PermissionQueryVocabulary): Promise<PermissionQueryIntegrity> {
    const selected = candidateRelationReference(manager);
    const probes = [recipientIdentityProbe(manager, type, recipient, selected), emptyIdentityProbe(manager, type, selected),
        ...rootIdentityProbes(manager, type, selected), ownerIdentityProbe(manager, type, selected),
        registrationIdentityProbe(manager, type, recipient, selected)]
        .filter((query): query is SelectQueryBuilder<ObjectLiteral> => query !== null);
    const missing = missingEventProbe(manager, type, selected);
    const failures = await readIntegrityProbes(manager, type, missing ? [...probes, missing] : probes, candidates);
    if (failures.slice(0, probes.length).some(Boolean)) return {missingEvent: false, invalidIdentity: true, invalidCompiled: false};
    const missingEvent = missing !== null && failures[probes.length] === true;
    const sourceTypes: PermissionResourceType[] = getRootEventColumn(manager, type) ? [type, 'event'] : [type];
    const integrity = await readSelectedSourceIntegrity(manager, type, sourceTypes, recipient, candidates, localFrame, eventFrame, vocabulary);
    return {missingEvent, ...integrity};
}

/** Construct a private distinct candidate relation before any permission-source read. */
export function createPermissionQuery(manager: EntityManager, type: PermissionResourceType,
    scope: PermissionQueryScope): SelectQueryBuilder<ObjectLiteral> {
    const query = getRootRepository(manager, type).createQueryBuilder('authorizedRoot');
    const result: unknown = scope(query);
    if (result && typeof (result as PromiseLike<unknown>).then === 'function') {
        // Scope construction must finish before its snapshot is used. Observe a
        // rejected async callback while reporting the contract error synchronously.
        void Promise.resolve(result).catch(() => {});
        throw new TypeError('Permission candidate scope must be synchronous');
    }
    // Projection and pagination belong to the authorized outer query, never candidate discovery.
    const candidates = query.clone().select('authorizedRoot.id', 'id').distinct(true);
    // TypeORM clones its parameter dictionary shallowly. Detach bound data before
    // the first source read; native serialization preserves Date/Buffer/array values
    // and rejects executable/custom function values as construction errors.
    candidates.setParameters(deserialize(serialize(query.getParameters())));
    return candidates;
}

/** Isolate caller bindings before CTE construction can merge its own internal parameter names. */
export function createPermissionAuthorizationQuery(manager: EntityManager, type: PermissionResourceType,
    candidates: SelectQueryBuilder<ObjectLiteral>): SelectQueryBuilder<ObjectLiteral> {
    const query = getRootRepository(manager, type).createQueryBuilder('authorizedRoot').select('authorizedRoot.id', 'id').distinct(true);
    attachCandidateRelation(query, candidates);
    constrainCandidates(query, candidateRelationReference(manager), 'authorizedRoot.id');
    return query;
}

/** Bind logical Event decisions to private source columns and materialize their shared result. */
function projectEventWinners(query: SelectQueryBuilder<ObjectLiteral>, semantics: PermissionQuerySemantics): void {
    const event = semantics.event({
        decisions: semantics.sources.map((_, position) => ({allow: `f.e${inputColumn(position, 'allow')}`,
            deny: `f.e${inputColumn(position, 'deny')}`})),
        owner: 'f.eventOwner', participant: 'f.eventParticipant', applicable: 'f.eventApplicable',
    }, sqlAlgebra, (condition, position, otherwise) => {
        // Each winner is a word mask, rather than one scalar winner for the whole word.
        // The shared ordered resolver still selects a distinct class independently at every bit.
        return otherwise.map((value, index) => sqlChoose(condition, index === position ? MAX_PERMISSION_WORD : '0', value));
    }, Array<string>(semantics.sources.length + 1).fill('0'));
    query.addSelect(event.allow, 'eventAllowed');
    for (const [position, winner] of event.winner.entries()) query.addSelect(winner, `eventWinner${position}`);
}

/** Bind local/Event facts without teaching the permission feature this relation's aliases or encoding. */
function projectDecisionInputs(query: SelectQueryBuilder<ObjectLiteral>, semantics: PermissionQuerySemantics): number {
    const inputs = semantics.inputs({
        decisions: semantics.sources.map((_, position) => ({allow: `w.l${inputColumn(position, 'allow')}`,
            deny: `w.l${inputColumn(position, 'deny')}`})),
        participant: 'w.rootParticipant', accepted: 'w.accepted', eventAllowed: 'w.eventAllowed',
        eventParticipant: 'w.eventParticipant', mandatoryPairs: 'w.mandatoryPairs', eventWinner: position => `w.eventWinner${position}`,
    }, sqlAlgebra);
    query.addSelect(inputs.mandatory, 'mandatory');
    const width = inputs.decisions.length;
    // Missing positions remain absence; every actual feature-produced input still occupies
    // its original resolver slot. This is physical projection reuse, not a second resolution algorithm.
    for (let slot = 0; slot < width; slot++) {
        query.addSelect(inputs.decisions[slot]!.allow, inputColumn(slot, 'allow'))
            .addSelect(inputs.decisions[slot]!.deny, inputColumn(slot, 'deny'));
    }
    return width;
}

/** Compose ORM relations from feature-owned semantics; physical expressions remain inside DBAL. */
function applyPermissionQuerySelection(manager: EntityManager, query: SelectQueryBuilder<ObjectLiteral>,
    selection: PermissionQuerySelection, semantics: PermissionQuerySemantics, candidates: SelectQueryBuilder<ObjectLiteral>): void {
    // Distinct names keep composed selections and recipients isolated on the same host query.
    const prefix = `permission${query.expressionMap.commonTableExpressions.length}`;
    const factsName = `${prefix}_facts`;
    const winnersName = `${prefix}_winners`;
    const inputsName = `${prefix}_inputs`;
    const wordsName = `${prefix}_words`;
    const seedName = `${prefix}_seed`;
    // At most six rows describe the request regardless of pair count. The seed is private,
    // side-effect free and also makes an empty candidate namespace produce no authorization.
    const seed = getRootRepository(manager, selection.resourceType).createQueryBuilder('wordSeed').select('1', 'seed').limit(1);
    query.addCommonTableExpression(seed, seedName);
    const wordRows = semantics.words.map(word => manager.createQueryBuilder().from(seedName, 'wordSeed')
        .select(String(word.index), 'wordIndex').addSelect(':required', 'required').addSelect(':eventApplicable', 'eventApplicable')
        .addSelect(':mandatory', 'mandatory').setParameters({required: word.required, eventApplicable: word.eventApplicable, mandatory: word.mandatory}));
    query.addCommonTableExpression(wordRows.map(row => composedSubquery(query, row, wordsName)).join(' UNION ALL '), wordsName);
    const facts = buildPermissionQueryFacts(manager, selection, prefix, semantics, candidates, wordsName);
    const winners = manager.createQueryBuilder().select('f.*').from(factsName, 'f');
    projectEventWinners(winners, semantics);
    query.addCommonTableExpression(facts, factsName).addCommonTableExpression(winners, winnersName);
    // Qualified source inputs are projected once, so the shared finite resolver
    // references small columns rather than repeatedly expanding source qualification.
    const inputs = manager.createQueryBuilder().select('w.id', 'id')
        .addSelect('w.wordIndex', 'wordIndex').addSelect('w.required', 'required')
        .addSelect('w.complete', 'complete').addSelect('w.owner', 'owner').from(winnersName, 'w');
    const width = projectDecisionInputs(inputs, semantics);
    query.addCommonTableExpression(inputs, inputsName);

    // The caller's remaining predicates, aggregates and LIMIT consume only authorized roots.
    const authorized = manager.createQueryBuilder().select('1').from(inputsName, 'i')
        .where(`i.id = ${query.alias}.id`);
    const allowed = semantics.effective({
        decisions: Array.from({length: width}, (_, slot) => ({allow: `i.${inputColumn(slot, 'allow')}`,
            deny: `i.${inputColumn(slot, 'deny')}`})),
        complete: 'i.complete', owner: 'COALESCE(i.owner, 0)', mandatory: 'i.mandatory',
    }, sqlAlgebra);
    authorized.andWhere(`((${allowed}) & i.required) = i.required`)
        .groupBy('i.id').having(`COUNT(DISTINCT i.wordIndex) = ${semantics.words.length}`);
    query.andWhere(`EXISTS (${authorized.getQuery()})`).setParameters(authorized.getParameters());
}

/** Compile fixed-width words while retaining every requested bit and recipient conjunction. */
export function applyPermissionQuerySemantics(manager: EntityManager, query: SelectQueryBuilder<ObjectLiteral>,
    selection: PermissionQuerySelection, createSemantics: PermissionQuerySemanticsFactory,
    candidates: SelectQueryBuilder<ObjectLiteral>): void {
    // Six fixed global words replace unbounded pair-height source expansion. Every requested
    // bit must pass its word subset check before the final distinct-word count can admit a root.
    attachCandidateRelation(query, candidates);
    applyPermissionQuerySelection(manager, query, selection, createSemantics(selection), candidateRelationReference(manager));
}

/** Expose only roots in the private authorized relation, isolating its bound parameters from later filters. */
export function finishPermissionQuery(manager: EntityManager, type: PermissionResourceType,
    authorized: SelectQueryBuilder<ObjectLiteral>): SelectQueryBuilder<ObjectLiteral> {
    const query = getRootRepository(manager, type).createQueryBuilder('authorizedRoot');
    // A generated derived relation retains its CTEs and predicates even when a consumer
    // replaces WHERE or uses OR. Namespace every inner binding before exposing the builder.
    query.innerJoin(composedSubquery(query, authorized, 'admission'), 'permissionAdmitted', 'permissionAdmitted.id = authorizedRoot.id');
    return query;
}

