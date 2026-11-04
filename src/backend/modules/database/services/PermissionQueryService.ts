import {deserialize, serialize} from 'node:v8';
import type {EntityManager, ObjectLiteral, SelectQueryBuilder} from 'typeorm';
import type {PermissionExplicitValue, PermissionPair, PermissionPolicyTarget, PermissionQuerySelection, PermissionRecipient, PermissionResourceType} from '../../../../types/PermissionPolicyTypes';
import type {PermissionQueryIntegrity, PermissionQueryIntegrityRow, PermissionQueryScope, PermissionQuerySemantics, PermissionQuerySemanticsFactory} from '../../../../types/PermissionQueryTypes';
import type {PermissionDecisionAlgebra, PermissionSourceSelector} from '../../../../types/PermissionResolutionTypes';
import {UUID_IDENTITY_PATTERN} from '../../lib/util';
import {Event} from '../entities/event/Event';
import {PermissionAcceptance} from '../entities/permissions/PermissionAcceptance';
import {PermissionAudienceDecision} from '../entities/permissions/PermissionAudienceDecision';
import {PermissionAudiencePolicy} from '../entities/permissions/PermissionAudiencePolicy';
import {PermissionGroup} from '../entities/permissions/PermissionGroup';
import {PermissionGroupDecision} from '../entities/permissions/PermissionGroupDecision';
import {PermissionGroupMember} from '../entities/permissions/PermissionGroupMember';
import {PermissionPersonalDecision} from '../entities/permissions/PermissionPersonalDecision';
import {PermissionPersonalPolicy} from '../entities/permissions/PermissionPersonalPolicy';
import {getRootEventColumn, getRootRepository} from './EntityLifecycleService';
import {getEventParticipationQuery, getEventRegistrationSourceQuery} from './EventService';
import {getProfileIdentityQuery} from './UserService';
import {sqlIdentityEqual, sqlIdentityKey, sqlTextEqual, sqlUuidEqual, sqlCoercibleText as resourceKeyText} from '../utils/textComparison';

// Ephemeral query projection only: both explicit values can be present in overlapping
// sources. Neither numeric bit is an effective permission or a persisted policy mask.
const PERMISSION_QUERY_PRESENCE = Object.freeze({allow: 1, deny: 2});

const sqlAlgebra: PermissionDecisionAlgebra<string> = {
    falseValue: '0',
    and: sqlAnd,
    or: sqlOr,
    not: value => value === '0' ? '1' : value === '1' ? '0' : `(NOT ${value})`,
    choose: sqlChoose,
};

/** Render a scalar choice while eliminating known branches before query composition. */
function sqlChoose(condition: string, whenTrue: string, whenFalse: string): string {
    if (condition === '0') return whenFalse;
    if (condition === '1' || whenTrue === whenFalse) return whenTrue;
    return `(CASE WHEN ${condition} THEN ${whenTrue} ELSE ${whenFalse} END)`;
}

/** Fold constant conjunctions so complete catalogue projections retain bounded query size. */
function sqlAnd(left: string, right: string): string {
    if (left === '0' || right === '0') return '0';
    if (left === '1') return right;
    if (right === '1' || left === right) return left;
    return `(${left} AND ${right})`;
}

/** Fold constant disjunctions without choosing permission precedence. */
function sqlOr(left: string, right: string): string {
    if (left === '1' || right === '1') return '1';
    if (left === '0') return right;
    if (right === '0' || left === right) return left;
    return `(${left} OR ${right})`;
}

/** Decode transient source presence inside its physical query owner. */
function presence(column: string, value: PermissionExplicitValue): string {
    return `((${column} & ${PERMISSION_QUERY_PRESENCE[value]}) <> 0)`;
}

/** Name a projected logical decision input without exposing its column layout to the feature. */
function inputColumn(pair: number, position: number, value: PermissionExplicitValue): string {
    return `s${pair}_${position}${value === 'allow' ? 'a' : 'd'}`;
}

// Source lookup expressions combine only recipient/source facts, never effective precedence.
/** Append a complete ORM subquery and transport its bound values to the containing facts query. */
function composedSubquery<T extends ObjectLiteral>(facts: SelectQueryBuilder<ObjectLiteral>, source: SelectQueryBuilder<T>, prefix: string): string {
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
    // Rewrite each bound token once, including native spread parameters. Per-key
    // whole-query scans become quadratic for complete multi-chunk selections.
    const bound = sql.replace(/:(\.\.\.)?([A-Za-z0-9_.]+)/g, (match, spread: string | undefined, key: string) => {
        const name = names.get(key);
        return name ? `:${spread ?? ''}${name}` : match;
    });
    return `(${bound})`;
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
    return `(${stored} = ${resourceKeyText(key)} OR ${sqlIdentityEqual(stored, key, ':permissionRootUuidPattern')})`;
}

/** Refuse competing physical root spellings only in the actual candidate and associated-Event scope. */
async function hasAmbiguousRoots(manager: EntityManager, type: PermissionResourceType,
    candidates: SelectQueryBuilder<ObjectLiteral>): Promise<boolean> {
    const roots = getRootRepository(manager, type).createQueryBuilder('selectedRoot').select('1');
    constrainCandidates(roots, candidates, 'selectedRoot.id');
    const companions = getRootRepository(manager, type).createQueryBuilder('companionRoot').select('1');
    companions.where(rootIdentity(companions, 'companionRoot.id', 'selectedRoot.id'))
        .andWhere(`NOT ${sqlTextEqual('companionRoot.id', 'selectedRoot.id')}`);
    if (await roots.andWhere(exists(roots, companions, 'rootAmbiguity')).limit(1).getRawOne()) return true;

    const eventColumn = getRootEventColumn(manager, type);
    if (!eventColumn) return false;
    const children = getRootRepository(manager, type).createQueryBuilder('selectedChild').select('1');
    constrainCandidates(children, candidates, 'selectedChild.id');
    const events = manager.getRepository(Event).createQueryBuilder('associatedEvent').select('COUNT(*)');
    events.where(rootIdentity(events, 'associatedEvent.id', `selectedChild.${manager.dataSource.driver.escape(eventColumn)}`));
    // Count only Events at this real relationship. An unrelated duplicate must
    // never fail a healthy scope, while an owner shortcut cannot select a survivor.
    return !!await children.andWhere(`${composedSubquery(children, events, 'eventAmbiguity')} > 1`).limit(1).getRawOne();
}

/** Read real source-module participation without duplicating its relationship registry. */
function participant(facts: SelectQueryBuilder<ObjectLiteral>, manager: EntityManager,
    id: string | null, recipient: PermissionRecipient, prefix: string): string {
    if (!recipient.profileId || !id) return '0';
    const source = getEventParticipationQuery(recipient.profileId, manager);
    return exists(facts, source.select('1').andWhere(`${source.alias}.id = ${id}`), prefix);
}

/** Project Allow/Deny presence for one exact pair in the selected source class. */
function decision(facts: SelectQueryBuilder<ObjectLiteral>, manager: EntityManager,
    type: PermissionResourceType, id: string, pair: PermissionPair, recipient: PermissionRecipient,
    selector: PermissionSourceSelector, prefix: string): string {
    const key = `${prefix}_${selector.position}`;
    const parameters = {[`${key}_type`]: type, [`${key}_cap`]: pair.capability,
        [`${key}_responsibility`]: pair.responsibility, [`${key}_allow`]: 'allow', [`${key}_deny`]: 'deny',
        [`${key}_profile`]: recipient.profileId, permissionRootUuidPattern: UUID_IDENTITY_PATTERN};
    // Both presence bits survive an overlapping group conflict. This compact
    // projection makes one lookup, without choosing which explicit value wins.
    const query = manager.createQueryBuilder()
        .select(`(${PERMISSION_QUERY_PRESENCE.allow} * COALESCE(MAX(c.value = :${key}_allow), 0)
            + ${PERMISSION_QUERY_PRESENCE.deny} * COALESCE(MAX(c.value = :${key}_deny), 0))`);

    // Personal and group identities are independent of registration and fixed audiences.
    if (selector.target.kind === 'personal') {
        query.from(PermissionPersonalPolicy, 'p').innerJoin(PermissionPersonalDecision, 'c', 'c.policy_id = p.id')
            .where(`LOWER(p.profile_id) = LOWER(:${key}_profile)`);
    } else if (selector.target.kind === 'group') {
        query.from(PermissionGroup, 'p').innerJoin(PermissionGroupDecision, 'c', 'c.group_id = p.id')
            .innerJoin(PermissionGroupMember, 'm', 'm.group_id = p.id')
            .where(`LOWER(m.profile_id) = LOWER(:${key}_profile)`);
    } else if (selector.target.kind === 'audience') {
        query.from(PermissionAudiencePolicy, 'p').innerJoin(PermissionAudienceDecision, 'c', 'c.policy_id = p.id')
            .where(`p.audience = :${key}_audience`, {[`${key}_audience`]: selector.target.audience});
    } else {
        throw new TypeError('Unsupported permission source selector');
    }
    query.andWhere(`p.resource_type = :${key}_type AND ${resourceCandidate('p.resource_id', id)}`)
        .andWhere(`c.capability = :${key}_cap AND c.responsibility = :${key}_responsibility`)
        .setParameters(parameters);
    return composedSubquery(facts, query, key);
}

/** Materialize scalar source predicates once for every requested pair in an ORM-generated relation. */
function buildPermissionQueryFacts(manager: EntityManager, selection: PermissionQuerySelection, prefix: string,
    semantics: PermissionQuerySemantics, candidates: SelectQueryBuilder<ObjectLiteral>) {
    const root = 'r';
    const event = 'e';
    const facts = getRootRepository(manager, selection.resourceType).createQueryBuilder(root)
        .select(`${root}.id`, 'id') as SelectQueryBuilder<ObjectLiteral>;
    constrainCandidates(facts, candidates, `${root}.id`);
    const eventColumn = getRootEventColumn(manager, selection.resourceType);
    if (eventColumn) facts.leftJoin(Event, event, rootIdentity(facts, `${event}.id`, `${root}.${manager.dataSource.driver.escape(eventColumn)}`));
    const hasEvent = eventColumn ? `${event}.id IS NOT NULL` : '0';
    const eventIdentity = eventColumn ? sqlUuidEqual(`${root}.${manager.dataSource.driver.escape(eventColumn)}`, `${event}.id`) : '0';
    facts.addSelect(eventColumn ? `(${root}.${manager.dataSource.driver.escape(eventColumn)} IS NULL OR (${hasEvent} AND ${eventIdentity}))` : '1', 'complete');
    facts.addSelect(selection.recipient.profileId ? sqlUuidEqual(`${root}.owner_id`, `:${prefix}_recipient`) : '0', 'owner')
        .setParameter(`${prefix}_recipient`, selection.recipient.profileId);
    facts.addSelect(eventColumn && selection.recipient.profileId
        ? sqlUuidEqual(`${event}.owner_id`, `:${prefix}_recipient`) : '0', 'eventOwner');
    facts.addSelect(eventColumn ? participant(facts, manager, `${event}.id`, selection.recipient, prefix) : '0', 'eventParticipant');
    facts.addSelect(participant(facts, manager, selection.resourceType === 'event' ? `${root}.id` : eventColumn ? `${event}.id` : null,
        selection.recipient, prefix), 'rootParticipant');

    // Each local/Event source is indexed by the same exact requested capability and responsibility.
    for (const [index, pair] of selection.requiredPairs.entries()) {
        for (const [positionIndex, selector] of semantics.sources.entries()) {
            facts.addSelect(decision(facts, manager, selection.resourceType, `${root}.id`, pair,
                selection.recipient, selector, `${prefix}_l${index}`), `l${index}_${positionIndex}`);
            facts.addSelect(eventColumn && semantics.eventApplicable[index]
                ? decision(facts, manager, 'event', `${event}.id`, pair, selection.recipient,
                    selector, `${prefix}_e${index}`) : '0', `e${index}_${positionIndex}`);
        }
        const accepted = manager.getRepository(PermissionAcceptance).createQueryBuilder('accepted').select('1')
            .setParameter('permissionRootUuidPattern', UUID_IDENTITY_PATTERN)
            .where(`accepted.resource_type = :${prefix}_type AND ${resourceCandidate('accepted.resource_id', `${root}.id`)}`)
            .andWhere(`accepted.capability = :${prefix}_accepted${index} AND accepted.responsibility = :${prefix}_responsibility${index}`,
                {[`${prefix}_type`]: selection.resourceType, [`${prefix}_accepted${index}`]: pair.capability,
                    [`${prefix}_responsibility${index}`]: pair.responsibility});
        facts.addSelect(eventColumn ? exists(facts, accepted, prefix) : '0', `accepted${index}`);
    }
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
    const roots = getRootRepository(manager, type).createQueryBuilder('integrityRoot').select('1');
    roots.setParameter('permissionRootUuidPattern', UUID_IDENTITY_PATTERN);
    constrainCandidates(roots, candidates, 'integrityRoot.id');
    const key = integritySourceKey(manager, type, sourceType, 'integrityRoot');
    if (!key) {
        query.andWhere('0');
        return;
    }
    roots.where(resourceCandidate(`${policy}.resource_id`, key));
    query.andWhere(`${policy}.resource_type = :integrityType`, {integrityType: sourceType})
        .andWhere(exists(query, roots, 'integrity'));
}

/** Detect database-collation matches which exceed the application's UUID-case identity rule. */
function invalidResourceIdentityPredicate(manager: EntityManager, type: PermissionResourceType, sourceType: PermissionResourceType,
    owner: string, candidates: SelectQueryBuilder<ObjectLiteral>, facts: SelectQueryBuilder<ObjectLiteral>): string {
    const root = getRootRepository(manager, type).createQueryBuilder('identityRoot').select('1');
    constrainCandidates(root, candidates, 'identityRoot.id');
    const key = integritySourceKey(manager, type, sourceType, 'identityRoot');
    if (!key) return '0';
    // Compare only the selected actual source. An unrelated opaque case companion
    // must neither make this policy valid nor invalidate a healthy selected root.
    root.setParameter('permissionRootUuidPattern', UUID_IDENTITY_PATTERN)
        .where(resourceCandidate(`${owner}.resource_id`, key))
        .andWhere(`NOT ${sqlIdentityEqual(`${owner}.resource_id`, key, ':permissionRootUuidPattern')}`);
    return exists(facts, root, 'resourceIdentity');
}

/** Inspect recipient identity only where at least one selected Root actually exists. */
async function hasAmbiguousRecipient(manager: EntityManager, type: PermissionResourceType,
    recipient: PermissionRecipient, candidates: SelectQueryBuilder<ObjectLiteral>): Promise<boolean> {
    if (!recipient.profileId) return false;
    // Empty scopes remain complete and zero Profiles adds no existence/account
    // requirement. The composed ID-only source keeps its private parameter names.
    const profiles = getProfileIdentityQuery(manager, recipient.profileId).select('1').having('COUNT(*) > 1');
    const scoped = getRootRepository(manager, type).createQueryBuilder('actorIdentityRoot').select('1');
    constrainCandidates(scoped, candidates, 'actorIdentityRoot.id');
    return !!await scoped.where(exists(scoped, profiles, 'recipientIdentity')).limit(1).getRawOne();
}

/** Refuse unrequestable retained identities before any owner or policy shortcut. */
async function hasEmptyRootIdentity(manager: EntityManager, type: PermissionResourceType,
    candidates: SelectQueryBuilder<ObjectLiteral>): Promise<boolean> {
    const eventColumn = getRootEventColumn(manager, type);
    const empty = getRootRepository(manager, type).createQueryBuilder('emptyRoot').select('1');
    constrainCandidates(empty, candidates, 'emptyRoot.id');
    const emptyRelationship = eventColumn ? ` OR CHAR_LENGTH(emptyRoot.${manager.dataSource.driver.escape(eventColumn)}) = 0` : '';
    return !!await empty.where(`(CHAR_LENGTH(emptyRoot.id) = 0${emptyRelationship})`).limit(1).getRawOne();
}

/** Check only the selected Root and its actual associated Event owner vocabulary. */
async function hasInvalidOwnerIdentity(manager: EntityManager, type: PermissionResourceType,
    candidates: SelectQueryBuilder<ObjectLiteral>): Promise<boolean> {
    const eventColumn = getRootEventColumn(manager, type);
    const owners = getRootRepository(manager, type).createQueryBuilder('integrityOwner').select('1');
    constrainCandidates(owners, candidates, 'integrityOwner.id');
    const invalidOwners = ['(integrityOwner.owner_id IS NOT NULL AND LOWER(integrityOwner.owner_id) NOT REGEXP :ownerUuidPattern)'];
    if (eventColumn) {
        owners.leftJoin(Event, 'integrityOwnerEvent', rootIdentity(owners, 'integrityOwnerEvent.id', `integrityOwner.${manager.dataSource.driver.escape(eventColumn)}`));
        invalidOwners.push('(integrityOwnerEvent.owner_id IS NOT NULL AND LOWER(integrityOwnerEvent.owner_id) NOT REGEXP :ownerUuidPattern)');
    }
    return !!await owners.where(`(${invalidOwners.join(' OR ')})`, {ownerUuidPattern: UUID_IDENTITY_PATTERN}).limit(1).getRawOne();
}

/** Inspect broad registration candidates without allowing a malformed raw FK to disappear. */
async function hasInvalidRegistrationIdentity(manager: EntityManager, type: PermissionResourceType,
    recipient: PermissionRecipient, candidates: SelectQueryBuilder<ObjectLiteral>): Promise<boolean> {
    const eventColumn = getRootEventColumn(manager, type);
    if (!recipient.profileId || type !== 'event' && !eventColumn) return false;
    const registration = getEventRegistrationSourceQuery(recipient.profileId, manager, true).select('1');
    const roots = getRootRepository(manager, type).createQueryBuilder('registrationRoot').select('1');
    roots.setParameter('permissionRootUuidPattern', UUID_IDENTITY_PATTERN);
    constrainCandidates(roots, candidates, 'registrationRoot.id');
    const eventKey = type === 'event' ? 'registrationRoot.id' : `registrationRoot.${manager.dataSource.driver.escape(eventColumn!)}`;
    roots.where(resourceCandidate('registration.event_id', eventKey));
    const exact = roots.clone();
    exact.where(rootIdentity(exact, 'registration.event_id', eventKey));
    registration.andWhere(exists(registration, roots, 'registrationScope'))
        .andWhere(`(NOT ${sqlUuidEqual('registration.profile_id', ':profileId')} OR NOT ${exists(registration, exact, 'registrationIdentity')})`);
    return !!await registration.limit(1).getRawOne();
}

/** Preserve missing associated Events as a separate completeness fact on the candidate snapshot. */
async function hasMissingAssociatedEvent(manager: EntityManager, type: PermissionResourceType,
    candidates: SelectQueryBuilder<ObjectLiteral>): Promise<boolean> {
    const eventColumn = getRootEventColumn(manager, type);
    if (!eventColumn) return false;
    // This remains a plain read on the existing snapshot, with the same scoped
    // relationship and missing-parent rule as the evaluator's source owner.
    const missingQuery = getRootRepository(manager, type).createQueryBuilder('integrityRoot').select('integrityRoot.id', 'id');
    missingQuery.leftJoin(Event, 'integrityEvent', rootIdentity(missingQuery, 'integrityEvent.id', `integrityRoot.${manager.dataSource.driver.escape(eventColumn)}`))
        .where(`integrityRoot.${manager.dataSource.driver.escape(eventColumn)} IS NOT NULL`)
        .andWhere(`(integrityEvent.id IS NULL OR NOT ${sqlUuidEqual(`integrityRoot.${manager.dataSource.driver.escape(eventColumn)}`, 'integrityEvent.id')})`);
    constrainCandidates(missingQuery, candidates, 'integrityRoot.id');
    return !!await missingQuery.limit(1).getRawOne();
}

/** Build one minimal DISTINCT header/cell source without yet limiting its identity inspection. */
function integrityVocabularyQuery(manager: EntityManager, kind: PermissionPolicyTarget['kind'] | 'accepted',
    recipient: PermissionRecipient): SelectQueryBuilder<ObjectLiteral> {
    const query = manager.createQueryBuilder().select('cell.capability', 'capability').setParameter('permissionRootUuidPattern', UUID_IDENTITY_PATTERN)
        .addSelect('cell.responsibility', 'responsibility').addSelect('HEX(cell.capability)', 'capabilityBytes').distinct(true);
    if (kind === 'accepted') {
        return query.from(PermissionAcceptance, 'cell').addSelect('NULL', 'value').addSelect('NULL', 'audience')
            .addSelect('cell.resource_type', 'storedResourceType').addSelect('HEX(cell.resource_type)', 'resourceTypeBytes');
    }
    const policy = kind === 'audience' ? PermissionAudiencePolicy : kind === 'personal' ? PermissionPersonalPolicy : PermissionGroup;
    const cell = kind === 'audience' ? PermissionAudienceDecision : kind === 'personal' ? PermissionPersonalDecision : PermissionGroupDecision;
    // Empty headers remain facts. Byte keys prevent database DISTINCT from
    // hiding malformed case/trailing variants before the feature validates them.
    query.from(policy, 'policy').leftJoin(cell, 'cell', `${kind === 'group' ? 'cell.group_id' : 'cell.policy_id'} = policy.id`)
        .addSelect('cell.value', 'value').addSelect(kind === 'audience' ? 'policy.audience' : 'NULL', 'audience')
        .addSelect('policy.resource_type', 'storedResourceType').addSelect('HEX(policy.resource_type)', 'resourceTypeBytes');
    if (kind === 'personal') query.andWhere('LOWER(policy.profile_id) = LOWER(:integrityProfile)', {integrityProfile: recipient.profileId});
    if (kind === 'group') query.innerJoin(PermissionGroupMember, 'integrityMember', 'integrityMember.group_id = policy.id')
        .andWhere('LOWER(integrityMember.profile_id) = LOWER(:integrityProfile)', {integrityProfile: recipient.profileId});
    return query;
}

/** Check logical header uniqueness independently of the bounded vocabulary result. */
async function hasDuplicateIntegrityHeader(query: SelectQueryBuilder<ObjectLiteral>, kind: PermissionPolicyTarget['kind'] | 'accepted',
    owner: string): Promise<boolean> {
    if (kind === 'group') return false;
    // Clone before replacing projection/grouping; the later transfer query must
    // retain its original DISTINCT byte keys, columns and source constraints.
    const duplicate = query.clone().select('1').distinct(false)
        .groupBy(sqlIdentityKey(`${owner}.resource_id`, ':permissionRootUuidPattern'));
    if (kind === 'accepted') duplicate.addGroupBy('HEX(cell.capability)').addGroupBy('cell.responsibility').having('COUNT(*) > 1');
    else duplicate.addGroupBy(kind === 'audience' ? 'policy.audience' : 'LOWER(policy.profile_id)').having('COUNT(DISTINCT policy.id) > 1');
    return !!await duplicate.limit(1).getRawOne();
}

/** Preserve real Profile/group references when probing one scoped source before vocabulary transfer. */
async function hasInvalidIntegrityReference(manager: EntityManager, type: PermissionResourceType, sourceType: PermissionResourceType,
    query: SelectQueryBuilder<ObjectLiteral>, candidates: SelectQueryBuilder<ObjectLiteral>,
    kind: PermissionPolicyTarget['kind'] | 'accepted', owner: string): Promise<boolean> {
    const failures = [invalidResourceIdentityPredicate(manager, type, sourceType, owner, candidates, query)];
    // Recipient activation is separate from integrity: the raw references must
    // match even when a broad physical join happened to hydrate a valid target.
    if (kind === 'personal') failures.push(`NOT ${sqlUuidEqual('policy.profile_id', ':integrityProfile')}`);
    if (kind === 'group') failures.push(`(cell.group_id IS NOT NULL AND NOT ${sqlUuidEqual('cell.group_id', 'policy.id')})`,
        `NOT ${sqlUuidEqual('integrityMember.profile_id', ':integrityProfile')}`,
        `NOT ${sqlUuidEqual('integrityMember.group_id', 'policy.id')}`);
    return !!await query.clone().select('1').distinct(false).andWhere(`(${failures.join(' OR ')})`).limit(1).getRawOne();
}

/** Inspect all source identities before returning their bounded logical vocabulary to the feature. */
async function readIntegrityVocabulary(manager: EntityManager, type: PermissionResourceType, sourceType: PermissionResourceType,
    recipient: PermissionRecipient, vocabularyLimit: number,
    candidates: SelectQueryBuilder<ObjectLiteral>): Promise<Pick<PermissionQueryIntegrity, 'invalidIdentity' | 'rows'>> {
    const rows: PermissionQueryIntegrityRow[] = [];
    for (const kind of ['audience', 'personal', 'group', 'accepted'] as const) {
        if ((kind === 'personal' || kind === 'group') && !recipient.profileId) continue;
        const query = integrityVocabularyQuery(manager, kind, recipient);
        const owner = kind === 'accepted' ? 'cell' : 'policy';
        constrainIntegrityScope(manager, query, type, owner, sourceType, candidates);
        if (await hasDuplicateIntegrityHeader(query, kind, owner)
            || await hasInvalidIntegrityReference(manager, type, sourceType, query, candidates, kind, owner)) {
            return {invalidIdentity: true, rows};
        }
        // DISTINCT caps transfer by vocabulary size. Private byte projections
        // distinguish rows only inside SQL and never escape this DBAL owner.
        const found = await query.limit(vocabularyLimit).getRawMany<Omit<PermissionQueryIntegrityRow, 'resourceType' | 'kind'>>();
        rows.push(...found.map(row => ({resourceType: sourceType, storedResourceType: row.storedResourceType,
            capability: row.capability, responsibility: row.responsibility, value: row.value, audience: row.audience,
            kind: kind === 'accepted' ? 'accepted' as const : 'decision' as const})));
    }
    return {invalidIdentity: false, rows};
}

/**
 * Read bounded distinct vocabulary and relationship integrity before a disclosure query.
 * This projects source facts only; the permission feature validates catalogue semantics.
 * Every probe is constrained to the explicit candidate roots and their actual associated Events.
 */
export async function readPermissionQueryIntegrity(manager: EntityManager, type: PermissionResourceType,
    recipient: PermissionRecipient, vocabularyLimit: number, candidates: SelectQueryBuilder<ObjectLiteral>): Promise<PermissionQueryIntegrity> {
    if (!Number.isSafeInteger(vocabularyLimit) || vocabularyLimit < 1) throw new RangeError('A bounded vocabulary read is required');
    // Keep the existing early-refusal sequence on one snapshot: no owner grant
    // or later vocabulary query may hide a malformed prerequisite source.
    if (await hasAmbiguousRecipient(manager, type, recipient, candidates)
        || await hasEmptyRootIdentity(manager, type, candidates)
        || await hasAmbiguousRoots(manager, type, candidates)
        || await hasInvalidOwnerIdentity(manager, type, candidates)
        || await hasInvalidRegistrationIdentity(manager, type, recipient, candidates)) {
        return {missingEvent: false, invalidIdentity: true, rows: []};
    }
    const missingEvent = await hasMissingAssociatedEvent(manager, type, candidates);

    // DISTINCT caps transfer at vocabulary size rather than at the number of resources or members.
    // Unsupported application keys remain explicit evidence for the feature to reject.
    const rows: PermissionQueryIntegrityRow[] = [];
    const sourceTypes: PermissionResourceType[] = getRootEventColumn(manager, type) ? [type, 'event'] : [type];
    for (const sourceType of sourceTypes) {
        const vocabulary = await readIntegrityVocabulary(manager, type, sourceType, recipient, vocabularyLimit, candidates);
        rows.push(...vocabulary.rows);
        if (vocabulary.invalidIdentity) return {missingEvent, invalidIdentity: true, rows};
    }
    return {missingEvent, invalidIdentity: false, rows};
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
    constrainCandidates(query, candidates, 'authorizedRoot.id');
    return query;
}

/** Bind logical Event decisions to private source columns and materialize their shared result. */
function projectEventWinners(query: SelectQueryBuilder<ObjectLiteral>, selection: PermissionQuerySelection,
    semantics: PermissionQuerySemantics): void {
    for (const [index] of selection.requiredPairs.entries()) {
        const event = semantics.event(index, {
            decisions: semantics.sources.map((_, position) => ({allow: presence(`f.e${index}_${position}`, 'allow'),
                deny: presence(`f.e${index}_${position}`, 'deny')})),
            owner: 'COALESCE(f.eventOwner, 0)', participant: 'f.eventParticipant',
        }, sqlAlgebra, (condition, position, otherwise) => sqlChoose(condition, String(position), otherwise), '-1');
        query.addSelect(event.allow, `v${index}`).addSelect(event.winner, `p${index}`);
    }
}

/** Bind local/Event facts without teaching the permission feature this relation's aliases or encoding. */
function projectDecisionInputs(query: SelectQueryBuilder<ObjectLiteral>, selection: PermissionQuerySelection,
    semantics: PermissionQuerySemantics): number[] {
    const widths: number[] = [];
    for (const [index] of selection.requiredPairs.entries()) {
        const inputs = semantics.inputs(index, {
            decisions: semantics.sources.map((_, position) => ({allow: presence(`w.l${index}_${position}`, 'allow'),
                deny: presence(`w.l${index}_${position}`, 'deny')})),
            participant: 'w.rootParticipant', accepted: `w.accepted${index}`, eventAllowed: `w.v${index}`,
            eventParticipant: 'w.eventParticipant', eventWinner: position => `(w.p${index} = ${position})`,
        }, sqlAlgebra);
        query.addSelect(inputs.mandatory, `mandatory${index}`);
        for (const [slot, input] of inputs.decisions.entries()) {
            query.addSelect(input.allow, inputColumn(index, slot, 'allow'))
                .addSelect(input.deny, inputColumn(index, slot, 'deny'));
        }
        widths.push(inputs.decisions.length);
    }
    return widths;
}

/** Compose ORM relations from feature-owned semantics; physical expressions remain inside DBAL. */
function applyPermissionQueryChunk(manager: EntityManager, query: SelectQueryBuilder<ObjectLiteral>,
    selection: PermissionQuerySelection, semantics: PermissionQuerySemantics, candidates: SelectQueryBuilder<ObjectLiteral>): void {
    // Distinct names keep composed selections and recipients isolated on the same host query.
    const prefix = `permission${query.expressionMap.commonTableExpressions.length}`;
    const factsName = `${prefix}_facts`;
    const winnersName = `${prefix}_winners`;
    const inputsName = `${prefix}_inputs`;
    const facts = buildPermissionQueryFacts(manager, selection, prefix, semantics, candidates);
    const winners = manager.createQueryBuilder().select('f.*').from(factsName, 'f');
    projectEventWinners(winners, selection, semantics);
    query.addCommonTableExpression(facts, factsName).addCommonTableExpression(winners, winnersName);
    // Qualified source inputs are projected once, so the shared finite resolver
    // references small columns rather than repeatedly expanding source qualification.
    const inputs = manager.createQueryBuilder().select('w.id', 'id')
        .addSelect('w.complete', 'complete').addSelect('w.owner', 'owner').from(winnersName, 'w');
    const widths = projectDecisionInputs(inputs, selection, semantics);
    query.addCommonTableExpression(inputs, inputsName);

    // The caller's remaining predicates, aggregates and LIMIT consume only authorized roots.
    const authorized = manager.createQueryBuilder().select('1').from(inputsName, 'i')
        .where(`i.id = ${query.alias}.id`);
    for (const [index, width] of widths.entries()) {
        authorized.andWhere(semantics.effective({
            decisions: Array.from({length: width}, (_, slot) => ({allow: `i.${inputColumn(index, slot, 'allow')}`,
                deny: `i.${inputColumn(index, slot, 'deny')}`})),
            complete: 'i.complete', owner: 'COALESCE(i.owner, 0)', mandatory: `i.mandatory${index}`,
        }, sqlAlgebra));
    }
    query.andWhere(`EXISTS (${authorized.getQuery()})`).setParameters(authorized.getParameters());
}

/** Bound private relation width while retaining every requested pair and recipient conjunction. */
export function applyPermissionQuerySemantics(manager: EntityManager, query: SelectQueryBuilder<ObjectLiteral>,
    selection: PermissionQuerySelection, createSemantics: PermissionQuerySemanticsFactory,
    candidates: SelectQueryBuilder<ObjectLiteral>): void {
    // Projection width is a physical query budget, not a permission rule. No
    // consumer sees the individual chunks or can remove their conjunctions.
    for (let offset = 0; offset < selection.requiredPairs.length; offset += 20) {
        const chunk = {...selection, requiredPairs: selection.requiredPairs.slice(offset, offset + 20)};
        applyPermissionQueryChunk(manager, query, chunk, createSemantics(chunk), candidates);
    }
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

