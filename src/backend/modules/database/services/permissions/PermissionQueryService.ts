/**
 * Composes prepared permission source-integrity and authorization relations through TypeORM builders.
 * The feature supplies finite vocabulary, compiler frames and shared logical resolution; this DBAL
 * binds private physical expressions and namespaced parameters to the same candidate snapshot.
 * Complete source inspection precedes disclosure, and neither owner shortcuts nor selected words
 * suppress corrupt source evidence. No route activation or separate permission engine lives here.
 */

import type {PermissionQuerySourceOrigin, PermissionCompiledSourceKind, PermissionExplicitValue, PermissionPolicyTarget, PermissionQuerySelection, PermissionRecipient, PermissionResourceType, PermissionStoredPair, PermissionQueryFrame, PermissionQueryIntegrity, PermissionQueryScope, PermissionQuerySemantics, PermissionQuerySemanticsFactory, PermissionQueryVocabulary, PermissionQueryIntegrityRow, PermissionDecisionAlgebra} from '../../../../../types/server/PermissionTypes';

import {deserialize, serialize} from 'node:v8';
import type {EntityManager, ObjectLiteral, SelectQueryBuilder} from 'typeorm';

import {UUID_IDENTITY_PATTERN} from '../../../../../common/lib/uuid';
import {AppDataSource} from '../../dataSource';
import {Event} from '../../entities/event/Event';
import {PermissionAcceptance} from '../../entities/permissions/PermissionAcceptance';
import {PermissionAudiencePolicy} from '../../entities/permissions/PermissionAudiencePolicy';
import {PermissionGroup} from '../../entities/permissions/PermissionGroup';
import {PermissionGroupMember} from '../../entities/permissions/PermissionGroupMember';
import {PermissionPersonalPolicy} from '../../entities/permissions/PermissionPersonalPolicy';
import {getRootEventColumn, getRootRepository} from '../EntityLifecycleService';
import {getEventParticipationQuery} from '../event/EventService';
import {sqlTextEqual} from '../../utils/textComparison';
import {composedSubquery} from '../QueryCompositionService';
import {encodePermissionIdentifier, permissionPolicySqlWord} from '../../utils/permissionPolicyEncoding';

const MAX_PERMISSION_WORD = '4294967295';
const PERMISSION_CANDIDATE_RELATION = 'permissionSourceCandidates';

const sqlAlgebra: PermissionDecisionAlgebra<string> = {
    falseValue: '0',
    and: sqlAnd,
    or: sqlOr,

    /** Complement one unsigned decision word, folding constants before emitting its physical XOR expression. */
    not: value => value === '0' ? MAX_PERMISSION_WORD : value === MAX_PERMISSION_WORD ? '0' : `(${MAX_PERMISSION_WORD} ^ ${value})`,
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

/** Decode the selected logical word without creating one physical column per catalogue extent. */
function policyWord(owner: string, value: PermissionExplicitValue, index: string, words: readonly number[]): string {

    // A singleton selection keeps a constant byte offset; wider selections share the same decoder.
    return permissionPolicySqlWord(owner, value, words.length === 1 ? words[0]! : index);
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

/** Read real source-module participation without duplicating its relationship registry. */
function participant(facts: SelectQueryBuilder<ObjectLiteral>, manager: EntityManager,
    id: string | null, recipient: PermissionRecipient, prefix: string): string {
    if (!recipient.profileId || !id) return '0';
    const source = getEventParticipationQuery(recipient.profileId, manager);
    return exists(facts, source.select('1').andWhere(`${source.alias}.id = ${id}`), prefix);
}

/** Aggregate one physical source family over the requested nonempty logical words.
 * Integrity is checked separately, so this relation may narrow decision retrieval without hiding corrupt evidence. */
function decisionRelation(manager: EntityManager, selection: PermissionQuerySelection, semantics: PermissionQuerySemantics,
    kind: PermissionPolicyTarget['kind'], sourceType: PermissionResourceType,
    candidates: SelectQueryBuilder<ObjectLiteral>, wordRelation: string): SelectQueryBuilder<ObjectLiteral> | null {
    const selectors = semantics.sources.map((selector, position) => ({selector, position}))
        .filter(({selector}) => selector.target.kind === kind && selector.qualification !== 'never');
    if (!selectors.length || !semantics.words.some(word => sourceType === selection.resourceType || word.eventApplicable !== 0)) return null;

    // One family scan replaces a correlated lookup for every pair/source class.
    // Logical resource grouping uses the same normalized UUID key as source selection.
    const query = manager.createQueryBuilder().select('selectedScopeKeys.sourceKey', 'sourceKey');
    if (kind === 'personal') {
        query.from(PermissionPersonalPolicy, 'p')
            .where("(p.profile_id = :decisionProfile)", {decisionProfile: selection.recipient.profileId});
    } else if (kind === 'group') {
        query.from(PermissionGroup, 'p')
            .innerJoin(PermissionGroupMember, 'm', 'm.group_id = p.id')
            .where("(m.profile_id = :decisionProfile)", {decisionProfile: selection.recipient.profileId});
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
    id: string, origin: PermissionQuerySourceOrigin, wordRelation: string): void {
    const families = new Map<string, string>();
    for (const kind of ['audience', 'personal', 'group'] as const) {
        const relation = decisionRelation(manager, selection, semantics, kind, sourceType, candidates, wordRelation);
        if (!relation) continue;
        const alias = `${origin}_${kind}`;
        facts.leftJoin(composedSubquery(facts, relation, alias), alias,
            `${alias}.sourceKey = ${id} AND ${alias}.wordIndex = requestedWord.wordIndex`);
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

/** Fold requested optional cells into their logical words without multiplying rows by all catalogue pairs. */
function attachAcceptedPairs(facts: SelectQueryBuilder<ObjectLiteral>, manager: EntityManager, selection: PermissionQuerySelection,
    semantics: PermissionQuerySemantics, candidates: SelectQueryBuilder<ObjectLiteral>, hasEvent: boolean, wordRelation: string): void {
    if (hasEvent) {
        const accepted = manager.getRepository(PermissionAcceptance).createQueryBuilder('cell')
            .select('selectedScopeKeys.sourceKey', 'sourceKey');
        constrainIntegrityScope(manager, accepted, selection.resourceType, 'cell', selection.resourceType, candidates);
        const words = semantics.words.map(word => {

            // Each branch uses the compiler-supplied bit for one exact requested tuple;
            // every other accepted row contributes zero without altering completeness checks.
            const pairs = word.pairs.map((pair, index) => {
                const capability = `accepted${word.index}_${index}_capability`;
                const responsibility = `accepted${word.index}_${index}_responsibility`;
                accepted.setParameters({[capability]: encodePermissionIdentifier(pair.capability, 'capability'),
                    [responsibility]: encodePermissionIdentifier(pair.responsibility, 'responsibility')});
                return `WHEN cell.capability = :${capability} AND cell.responsibility = :${responsibility} THEN ${pair.mask}`;
            });
            return `WHEN ${word.index} THEN (CASE ${pairs.join(' ')} ELSE 0 END)`;
        });
        accepted.innerJoin(wordRelation, 'selectedWord', '1 = 1').addSelect('selectedWord.wordIndex', 'wordIndex')
            .addSelect(`BIT_OR(CASE selectedWord.wordIndex ${words.join(' ')} ELSE 0 END)`, 'accepted')
            .groupBy('selectedScopeKeys.sourceKey').addGroupBy('selectedWord.wordIndex');
        facts.leftJoin(composedSubquery(facts, accepted, 'accepted'), 'acceptedWords',
            `acceptedWords.sourceKey = r.id AND acceptedWords.wordIndex = requestedWord.wordIndex`);
    }
    facts.addSelect(hasEvent ? 'COALESCE(acceptedWords.accepted, 0)' : '0', 'accepted');
}

/** Materialize one source-fact row per candidate and nonempty requested word. */
function buildPermissionQueryFacts(manager: EntityManager, selection: PermissionQuerySelection, prefix: string,
    semantics: PermissionQuerySemantics, candidates: SelectQueryBuilder<ObjectLiteral>, wordRelation: string) {
    const root = 'r';
    const event = 'e';
    const facts = getRootRepository(manager, selection.resourceType).createQueryBuilder(root)
        .select(`${root}.id`, 'id') as SelectQueryBuilder<ObjectLiteral>;
    constrainCandidates(facts, candidates, `${root}.id`);
    facts.innerJoin(wordRelation, 'requestedWord', '1 = 1').addSelect('requestedWord.wordIndex', 'wordIndex')
        .addSelect('requestedWord.required', 'required').addSelect('requestedWord.eventApplicable', 'eventApplicable')
        .addSelect('requestedWord.mandatory', 'mandatoryPairs');
    const eventColumn = getRootEventColumn(manager, selection.resourceType);
    if (eventColumn) facts.leftJoin(Event, event, `(${event}.id = ${root}.${manager.dataSource.driver.escape(eventColumn)})`);
    const hasEvent = eventColumn ? `${event}.id IS NOT NULL` : '0';
    const eventIdentity = eventColumn ? `(${root}.${manager.dataSource.driver.escape(eventColumn)} = ${event}.id)` : '0';
    facts.addSelect(booleanWord(eventColumn ? `(${root}.${manager.dataSource.driver.escape(eventColumn)} IS NULL OR (${hasEvent} AND ${eventIdentity}))` : '1'), 'complete');
    facts.addSelect(booleanWord(selection.recipient.profileId ? `(${root}.owner_id = :${prefix}_recipient)` : '0'), 'owner')
        .setParameter(`${prefix}_recipient`, selection.recipient.profileId);
    facts.addSelect(booleanWord(eventColumn && selection.recipient.profileId
        ? `(${event}.owner_id = :${prefix}_recipient)` : '0'), 'eventOwner');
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
            `${policy}.resource_id = selectedScopeKeys.sourceKey`);
}

/** Join each canonical UUID source once using the existing resource lookup index. */
function integrityLogicalSourceKeys(manager: EntityManager, type: PermissionResourceType, sourceType: PermissionResourceType,
    candidates: SelectQueryBuilder<ObjectLiteral>): SelectQueryBuilder<ObjectLiteral> | null {
    const roots = getRootRepository(manager, type).createQueryBuilder('scopeRoot');
    const key = integritySourceKey(manager, type, sourceType, 'scopeRoot');
    if (!key) return null;
    roots.select(key, 'sourceKey').distinct(true);

    // Repeated children can refer to one Event. Keep that source once in the joined relation.
    constrainCandidates(roots, candidates, 'scopeRoot.id');
    return roots;
}

/** Validate declared UUID evidence, using text grammar rather than a binary-regexp engine operand. */
function uuidSpellingFailure(expression: string, pattern: string): string {
    return `LOWER(CONVERT(${expression} USING utf8mb4)) COLLATE utf8mb4_bin NOT REGEXP ${pattern}`;
}

/** Refuse malformed selected UUIDs before any owner or policy shortcut. */
function rootUuidProbe(manager: EntityManager, type: PermissionResourceType,
    candidates: SelectQueryBuilder<ObjectLiteral>): SelectQueryBuilder<ObjectLiteral> {
    const eventColumn = getRootEventColumn(manager, type);
    const roots = getRootRepository(manager, type).createQueryBuilder('uuidRoot').select('1');
    constrainCandidates(roots, candidates, 'uuidRoot.id');
    const invalid = [uuidSpellingFailure('uuidRoot.id', ':sourceUuidPattern')];
    if (eventColumn) {
        const event = `uuidRoot.${manager.dataSource.driver.escape(eventColumn)}`;
        invalid.push(`(${event} IS NOT NULL AND ${uuidSpellingFailure(event, ':sourceUuidPattern')})`);
    }
    return roots.where(`(${invalid.join(' OR ')})`, {sourceUuidPattern: UUID_IDENTITY_PATTERN}).limit(1);
}

/** Check only the selected Root and its actual associated Event owner vocabulary. */
function ownerIdentityProbe(manager: EntityManager, type: PermissionResourceType,
    candidates: SelectQueryBuilder<ObjectLiteral>): SelectQueryBuilder<ObjectLiteral> {
    const eventColumn = getRootEventColumn(manager, type);
    const owners = getRootRepository(manager, type).createQueryBuilder('integrityOwner').select('1');
    constrainCandidates(owners, candidates, 'integrityOwner.id');
    const invalidOwners = [`(integrityOwner.owner_id IS NOT NULL AND ${uuidSpellingFailure('integrityOwner.owner_id', ':ownerUuidPattern')})`];
    if (eventColumn) {
        owners.leftJoin(Event, 'integrityOwnerEvent', `(integrityOwnerEvent.id = integrityOwner.${manager.dataSource.driver.escape(eventColumn)})`);
        invalidOwners.push(`(integrityOwnerEvent.owner_id IS NOT NULL AND ${uuidSpellingFailure('integrityOwnerEvent.owner_id', ':ownerUuidPattern')})`);
    }
    return owners.where(`(${invalidOwners.join(' OR ')})`, {ownerUuidPattern: UUID_IDENTITY_PATTERN}).limit(1);
}

/** Preserve missing associated Events as a separate completeness fact on the candidate snapshot. */
function missingEventProbe(manager: EntityManager, type: PermissionResourceType,
    candidates: SelectQueryBuilder<ObjectLiteral>): SelectQueryBuilder<ObjectLiteral> | null {
    const eventColumn = getRootEventColumn(manager, type);
    if (!eventColumn) return null;

    // This remains a plain read on the existing snapshot, with the same scoped
    // relationship and missing-parent rule as the evaluator's source owner.
    const missingQuery = getRootRepository(manager, type).createQueryBuilder('integrityRoot').select('integrityRoot.id', 'id');
    missingQuery.leftJoin(Event, 'integrityEvent', `(integrityEvent.id = integrityRoot.${manager.dataSource.driver.escape(eventColumn)})`)
        .where(`integrityRoot.${manager.dataSource.driver.escape(eventColumn)} IS NOT NULL`)
        .andWhere('integrityEvent.id IS NULL');
    constrainCandidates(missingQuery, candidates, 'integrityRoot.id');
    return missingQuery.limit(1);
}

/** Build a minimal recipient-scoped parent relation without multiplying headers by their decision cells. */
function integrityParentQuery(manager: EntityManager, kind: PermissionCompiledSourceKind,
    recipient: PermissionRecipient): SelectQueryBuilder<ObjectLiteral> {
    const query = manager.createQueryBuilder().select('1');
    if (kind === 'accepted') return query.from(PermissionAcceptance, 'cell');
    const policy = kind === 'audience' ? PermissionAudiencePolicy : kind === 'personal' ? PermissionPersonalPolicy : PermissionGroup;
    query.from(policy, 'policy');

    // Canonical/compiled values live on this actual row. No decision child remains to
    // multiply the identity proof or require a second Group FK interpretation.
    if (kind === 'personal') query.andWhere("(policy.profile_id = :integrityProfile)", {integrityProfile: recipient.profileId});
    if (kind === 'group') query.innerJoin(PermissionGroupMember, 'integrityMember', 'integrityMember.group_id = policy.id')
        .andWhere("(integrityMember.profile_id = :integrityProfile)", {integrityProfile: recipient.profileId});
    return query;
}

/** Inspect the complete physical vectors, including inactive audiences and unrequested bits.
 * The feature supplies the supported extent and masks; this owner only decodes and compares bytes. */
function compiledFrameFailure(query: SelectQueryBuilder<ObjectLiteral>, frame: PermissionQueryFrame): string {
    query.setParameter('expectedPolicyLayout', frame.layout);
    const maximumBytes = frame.supported.length * 4;
    const failures = ['policy.policyData.layout IS NULL', `NOT ${sqlTextEqual('policy.policyData.layout', ':expectedPolicyLayout')}`,
        'policy.policyData.allow IS NULL', 'policy.policyData.deny IS NULL',
        `OCTET_LENGTH(policy.policyData.allow) > ${maximumBytes}`, `OCTET_LENGTH(policy.policyData.deny) > ${maximumBytes}`];

    // Missing suffix bytes are zero. A partial final word is decoded identically to the normal getter.
    // Unknown extent, overlapping values and out-of-scope bits stay explicit unavailable evidence.
    for (const [word, supported] of frame.recognized.entries()) {
        const allow = permissionPolicySqlWord('policy', 'allow', word);
        const deny = permissionPolicySqlWord('policy', 'deny', word);
        failures.push(`(${allow} & ${deny}) <> 0`, `((${allow} | ${deny}) & ${(0xffffffff ^ supported) >>> 0}) <> 0`);
    }
    return `(${failures.join(' OR ')})`;
}

/** Retain exact resource kinds and declared Group UUID grammar after native reference joins. */
function sourceReferenceFailure(kind: PermissionCompiledSourceKind, owner: string): string[] {
    const failures = [`NOT ${sqlTextEqual(`${owner}.resource_type`, ':integrityType')}`];
    if (kind === 'group') failures.push(uuidSpellingFailure('policy.id', ':integrityGroupUuidPattern'));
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

/** Validate supported pairs exactly; independent capability/role sets would admit an unsupported cross-product. */
function exactPairVocabulary(query: SelectQueryBuilder<ObjectLiteral>, pairs: readonly PermissionStoredPair[]): string {
    if (!pairs.length) return '0';

    // Compare actual stored bytes, avoiding character conversion that could replace malformed UTF-8.
    // Hex components cannot contain the separator and preserve the exact pair identity.
    query.setParameter('validAcceptedPairs', pairs.map(pair => encodePermissionIdentifier(pair.capability, 'capability').toString('hex').toUpperCase()
        + ':' + encodePermissionIdentifier(pair.responsibility, 'responsibility').toString('hex').toUpperCase()));
    return "COALESCE(CONCAT(HEX(cell.capability), ':', HEX(cell.responsibility)) IN (:...validAcceptedPairs), 0)";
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
    kind: PermissionCompiledSourceKind, recipient: PermissionRecipient,
    candidates: SelectQueryBuilder<ObjectLiteral>, frame: PermissionQueryFrame,
    vocabulary: PermissionQueryVocabulary): SelectQueryBuilder<ObjectLiteral> {
    const query = integrityParentQuery(manager, kind, recipient);
    if (kind === 'group') query.setParameter('integrityGroupUuidPattern', UUID_IDENTITY_PATTERN);
    const owner = kind === 'accepted' ? 'cell' : 'policy';
    constrainIntegrityScope(manager, query, type, owner, sourceType, candidates);
    const failures = sourceReferenceFailure(kind, owner);
    if (kind === 'audience') failures.push(`NOT ${exactVocabulary(query, 'policy.audience', vocabulary.audiences, 'validAudiences')}`);
    if (kind === 'accepted') failures.push(`NOT ${exactPairVocabulary(query, frame.acceptedPairs)}`);

    // Native keys enforce owner uniqueness; complete row validation still precedes disclosure.
    return query.select(`CASE WHEN ${failures.join(' OR ')} THEN 1 ELSE 0 END`, 'invalidIdentity')
        .addSelect(kind === 'accepted' ? '0' : `CASE WHEN ${compiledFrameFailure(query, frame)} THEN 1 ELSE 0 END`, 'invalidCompiled');
}

/** Inspect every selected source family and reduce its complete validation to scalar flags. */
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

    // Include every selected source, including inactive audiences and unrequested corrupt words.
    // An empty source set still returns one row; source bodies remain inside the database.
    aggregate.select('COALESCE(MAX(f.invalidIdentity), 0)', 'invalidIdentity')
        .addSelect('COALESCE(MAX(f.invalidCompiled), 0)', 'invalidCompiled')
        .from(`(${sources.join(' UNION ALL ')})`, 'f');
    const row = await aggregate.getRawOne<PermissionQueryIntegrityRow>();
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
    const probes = [rootUuidProbe(manager, type, selected), ownerIdentityProbe(manager, type, selected)];
    const missing = missingEventProbe(manager, type, selected);
    const failures = await readIntegrityProbes(manager, type, missing ? [...probes, missing] : probes, candidates);
    if (failures.slice(0, probes.length).some(Boolean)) return {missingEvent: false, invalidIdentity: true, invalidCompiled: false};
    const missingEvent = missing !== null && failures[probes.length] === true;
    const sourceTypes: PermissionResourceType[] = getRootEventColumn(manager, type) ? [type, 'event'] : [type];
    const integrity = await readSelectedSourceIntegrity(manager, type, sourceTypes, recipient, candidates, localFrame, eventFrame, vocabulary);
    return {missingEvent, ...integrity};
}

/** Capture a private distinct candidate relation synchronously, without opening a database snapshot or executing SQL. */
export function createPermissionQuery(type: PermissionResourceType,
    scope: PermissionQueryScope): SelectQueryBuilder<ObjectLiteral> {

    // The unbound manager supplies metadata only. The admitted transaction later executes
    // this detached syntax, so mutable caller scope never survives an admission await.
    const manager = AppDataSource.manager;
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
    }, sqlAlgebra,

    /** Select this resolver position independently at each word bit, retaining each prior winner where its condition is false. */
    (condition, position, otherwise) => {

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

    // One row describes each requested word regardless of its pair count. The seed is private,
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
    if (selection.match === 'any') {
        authorized.andWhere(`((${allowed}) & i.required) <> 0`);
    } else {
        authorized.andWhere(`((${allowed}) & i.required) = i.required`)
            .groupBy('i.id').having(`COUNT(DISTINCT i.wordIndex) = ${semantics.words.length}`);
    }
    query.andWhere(`EXISTS (${authorized.getQuery()})`).setParameters(authorized.getParameters());
}

/** Compose logical words for one selection; composed recipient selections remain conjoined. */
export function applyPermissionQuerySemantics(manager: EntityManager, query: SelectQueryBuilder<ObjectLiteral>,
    selection: PermissionQuerySelection, createSemantics: PermissionQuerySemanticsFactory,
    candidates: SelectQueryBuilder<ObjectLiteral>): void {

    // One row per requested word avoids pair-height source expansion without fixing catalogue capacity.
    // Default selections require all requested bits. Access discovery admits one matching management bit.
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
