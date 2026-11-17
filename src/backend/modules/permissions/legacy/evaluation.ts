/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Evaluates the active legacy permission masks for admitted roots, items and resource collections.
 * Current controllers and middleware reuse owner, individual and activated audience bits, combining
 * them by OR while retaining separate subject and parent views. Actor-local caches share loaded inputs
 * within a decision or bundle; collection discovery receives only a necessary-bit prefilter. Callers
 * own current actor/source admission and permitted parent fallbacks. The staged normalized permission
 * model remains separate and is neither activated nor used as a fallback by this evaluator.
 */

import type {Audience, EntityDescriptor, EntityPermissionQueryScope, ItemDescriptor, PermBundle, PermEngineCaches, PermType, PermView, SessionLike, Subject} from '../../../../types/server/PermissionTypes';
import type {EntityManager} from 'typeorm';
import type {CombEntityType} from '../../../../types/shared/UtilityTypes';
import * as entityAdminService from '../../database/services/EntityAdminService';
import {isRegisteredForEvent} from '../../database/services/EventService';
import {ALL_MASK, hasPerm, PERM} from '../../lib/permissions';
import {jsonReplacer, normalizeToArray} from '../../lib/util';
import {sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {getDefaultPerms} from './defaults';

/**
 * Build the actor-specific legacy grant-cache key from subject kind, resource identity and Profile identity.
 * Use shared UUID keys for the two string identities while retaining opaque item spellings. Return a
 * lookup key only, not a physical primary key, comparison token or proof of actor control; the cache
 * must remain scoped to the admitted actor/evaluation that supplied its loaded grant evidence.
 */
function keyUser(t: CombEntityType, id: string, profileId: string) {
    return `${t}:${uuidKey(id)}:${uuidKey(profileId)}`;
}

/**
 * Build a legacy subject/default/result key from the supplied combined kind and UUID-aware resource ID.
 * Preserve non-UUID item identity spelling rather than coercing numeric or opaque references. Batch,
 * archival and permission consumers reuse this key without rewriting the stored row; it neither loads
 * policy nor establishes that two missing/unadmitted source references designate an accessible subject.
 */
export function entityPermissionKey(t: CombEntityType, id: string): string {
    return `${t}:${uuidKey(id)}`;
}

/**
 * Test whether the supplied admitted Session's selected Profile matches the source owner UUID.
 * Both references must be present under the shared UUID equality rule. An effective administrator mask
 * does not substitute for ownership, and this pure predicate does not revalidate current account control
 * or load the root; feature/identity admission must supply the actual actor and source-owned owner fact.
 */
export function isOwner(
    session: SessionLike,
    ownerId?: string | null
): boolean {
    return !!(session.profile && sameUuid(session.profile.id, ownerId));
}

/**
 * Select the legacy nonparticipant audience names activated by loaded Profile account relationships.
 * Public always applies; a Profile User relation activates authenticated, and either User or Guest
 * relation activates the legacy guest channel. This historical guest channel includes full accounts;
 * it is distinct from the staged normalized guest audience, and participation is resolved separately.
 */
function activeAudiences(session: SessionLike): Exclude<Audience, 'participant'>[] {

    // Every actor receives Public; account and Guest relationships activate additional channels.
    // Participation is a separate source lookup and must not be inferred from these identity relations.
    const audiences: Exclude<Audience, 'participant'>[] = ['public'];
    if (session.profile?.user?.id) audiences.push('authenticated');
    if (session.profile?.user?.id || session.profile?.guest?.id) audiences.push('guest');

    return audiences;
}

/**
 * Project one necessary legacy discovery bit and the supplied actor's audience/Profile scope before LIMIT.
 * Reuse the exact audience owner and declared PERM key instead of deriving another account/Guest rule
 * in SQL. Persisted participation remains a source fact, and the normal complete evaluator must still
 * authorize returned candidates; this query scope alone grants neither disclosure nor every method bit.
 */
export function getEntityPermissionQueryScope(session: SessionLike, permission: PermType): EntityPermissionQueryScope {
    return {profileId: session.profile?.id ?? null, audiences: activeAudiences(session), requiredMask: PERM[permission]};
}

/**
 * Combine this subject's legacy owner, individual and active-audience grants into one numeric mask.
 * Matching source ownership yields all declared legacy bits; otherwise OR individual grants and defaults,
 * then activate this subject's own participant default from its associated Event membership. Supplied
 * actor-local caches preserve loaded zeros and the optional manager binds uncached reads to the caller's
 * scope. No parent mask is imported here and no normalized Deny/specificity semantics are introduced.
 */
async function computeMaskFor(
    t: CombEntityType,
    id: string,
    ownerId: string | null | undefined,
    eventId: string | null | undefined,
    session: SessionLike,
    caches?: PermEngineCaches,
    manager?: EntityManager,
): Promise<number> {

    // 0) Owner ⇒ full mask
    if (isOwner(session, ownerId)) return ALL_MASK;

    const profileId = session.profile?.id ?? null;

    // Individual grants accumulate with audience defaults; neither source overrides
    // the other. A missing profile contributes no individual permission lookup.
    let eff = 0;
    eff |= await loadUserPerms(t, id, profileId, caches, manager);

    // Reuse this subject's defaults within the evaluation, including an empty result.
    // An uncached lookup uses the same manager as its individual/participant reads.
    let defaults: Record<string, number> | undefined;
    const kd = entityPermissionKey(t, id);
    if (caches?.defaults?.has(kd)) {
        defaults = caches.defaults.get(kd)!;
    } else {
        defaults = await getDefaultPerms(t, id, manager);
        caches?.defaults?.set?.(kd, defaults);
    }

    for (const audience of activeAudiences(session)) eff |= defaults?.[audience] ?? 0;

    // Participation activates this subject's own participant default. It does not
    // import administrative permissions from the associated event.
    eff |= await loadEventParticipantPerms(eventId, profileId, defaults, caches, manager);

    return eff;
}

/**
 * Load one selected Profile's individual legacy mask for the exact subject and optional manager.
 * Anonymous/no-Profile inputs contribute zero. Reuse an actor-specific cached zero as a completed read;
 * otherwise read the DBAL once and publish only into the caller's supplied cache. This helper adds no
 * audience/owner/parent bits or current Profile-control check beyond its admitted caller's source contract.
 */
async function loadUserPerms(t: CombEntityType, id: string, profileId: string | null, caches?: PermEngineCaches, manager?: EntityManager) {

    // Anonymous sessions cannot have a profile-specific grant. Preserve a cached
    // zero as a loaded result rather than repeatedly querying an absent ACL row.
    if (profileId) {
        const k = keyUser(t, id, profileId);
        if (caches?.userPerms?.has(k)) {
            return caches.userPerms.get(k)!;
        } else {

            // Publish the DBAL result only in this evaluation's caller-owned cache.
            // Passing the manager preserves the locked command's read boundary.
            const u = await entityAdminService.getProfilePerms(t, id, profileId, manager);
            caches?.userPerms?.set?.(k, u);
            return u;
        }
    }
    return 0;
}

/**
 * Resolve Event membership and activate only the evaluated subject's supplied participant mask.
 * Reuse membership by Event UUID within one actor's cache, including false; uncached reads use the shared
 * registration/owner rule and optional manager. A standalone subject or missing participant default
 * contributes zero. Event membership is evidence for this local audience, not inheritance of Event administrative bits.
 */
async function loadEventParticipantPerms(eventId: string | null | undefined, profileId: string | null, defaults?: Record<string, number>, caches?: PermEngineCaches, manager?: EntityManager) {

    // A standalone subject has no event-derived participant audience. For linked
    // subjects, false is a complete cached membership result, not a cache miss.
    if (eventId) {
        const key = uuidKey(eventId);
        let isPart: boolean | undefined = caches?.participant?.get(key);
        if (isPart === undefined) {

            // Use the shared membership owner, including its event-owner rule, in
            // the same transaction as any other uncached permission inputs.
            isPart = await isRegisteredForEvent(profileId || '', eventId, manager);
            caches?.participant?.set?.(key, isPart);
        }

        // Membership alone grants no bit: the evaluated subject must define it.
        if (isPart && defaults?.participant) return defaults.participant;
    }
    return 0;
}

/**
 * Expose the independently computed subject and parent masks through the established legacy view predicates.
 * has/all/any inspect only subject bits; allow may consult an explicitly selected parent key list, using
 * the same key when omitted. Build the per-key boolean presentation from the sole legacy catalogue.
 * This wrapper performs no SQL, admission or grant mutation and does not merge parent rights into the stored subject mask.
 */
function makePermView(mask: number, parentMask: number): PermView {

    // Capture both raw masks; only allow() consults caller-selected parent fallbacks.

    /**
     * Test one declared legacy key against the captured subject mask only.
     * Parent grants never enter has/all/any through this predicate. The enclosing evaluator supplied
     * the numeric mask; this local lookup performs no source access or independent actor admission.
     */
    const selfHas = (k: PermType) => hasPerm(mask, PERM[k]);

    /**
     * Test one declared legacy key against the independently captured parent mask.
     * Only allow's selected fallback keys consume this predicate; parent bits remain separate from
     * the subject mask and establish no authority beyond that caller-selected fallback contract.
     */
    const parentHas = (k: PermType) => hasPerm(parentMask, PERM[k]);

    return {
        mask,
        parentMask,
        has: selfHas,

        /**
         * Test subject key k, then any explicitly permitted parent key when the subject does not allow it.
         * Omitted parentKey retains the same-key fallback; a supplied array keeps its independent choices.
         * This reads only captured masks and cannot introduce another parent or reload changed policy.
         */
        allow: (k, parentKey) => {
            const parentKeys = normalizeToArray(parentKey, [k]) as PermType[];

            return selfHas(k) || parentKeys.some(parentHas);
        },

        /**
         * Require every supplied declared key on the captured subject mask without parent fallback.
         * Empty key lists retain Array.every's true result. Resource/actor admission and the choice of
         * required method keys belong to the caller rather than this local conjunction.
         */
        all: (...keys) => keys.every(selfHas),

        /**
         * Accept any supplied declared key on the captured subject mask without parent fallback.
         * Empty key lists retain Array.some's false result. This disjunction changes no grant and
         * cannot treat a separately evaluated Event or item parent as the current subject.
         */
        any: (...keys) => keys.some(selfHas),
        bits: Object.fromEntries(Object.keys(PERM).map(k => [k, hasPerm(mask, (PERM as any)[k])]))
    };
}

/**
 * Evaluate an admitted root or item into separate legacy subject/parent views using optional shared caches.
 * A root gets no parent mask. An item evaluates its parent independently and may use the parent's Event
 * membership reference when its own is absent, without copying the parent's mask. Forward the optional
 * manager to every uncached input; the caller still owns current actor/source admission and permitted fallback policy.
 */
export async function evaluateSubject(
    subject: Subject,
    session: SessionLike,
    caches?: PermEngineCaches,
    manager?: EntityManager,
): Promise<PermView> {

    // A root has no parent fallback. Item callers receive both masks and select
    // their operation's permitted fallback through PermView rather than merging ACLs.
    if (subject.kind === 'entity') {
        const m = await computeMaskFor(
            subject.entity.entityType,
            subject.entity.entityId,
            subject.entity.ownerId ?? null,
            subject.entity.eventId ?? null,
            session,
            caches, manager
        );
        return makePermView(m, 0);
    } else {

        // Evaluate parent and item independently. An item may use its parent's
        // event membership without inheriting every parent permission bit.
        const parentMask = await computeMaskFor(
            subject.parent.entityType,
            subject.parent.entityId,
            subject.parent.ownerId ?? null,
            subject.parent.eventId ?? null,
            session,
            caches, manager
        );
        const selfMask = await computeMaskFor(
            subject.item.entityType,
            subject.item.entityId,
            subject.item.ownerId ?? null,
            (subject.item.eventId ?? subject.parent.eventId ?? null),
            session,
            caches, manager
        );
        return makePermView(selfMask, parentMask);
    }
}

/**
 * Evaluate distinct loaded root descriptors through one actor-local batch of legacy inputs.
 * Deduplicate type/UUID identities, bulk-load defaults/individual grants and Event membership, and seed
 * negative results as well as returned facts before reusing evaluateSubject. Event ownership counts as
 * ordinary membership without a registration. Return views keyed by the shared identity, with no global
 * cache or implicit child administrative inheritance; the optional manager scopes the batch source reads.
 */
export async function evaluateEntities(entities: EntityDescriptor[], session: SessionLike, manager?: EntityManager): Promise<Map<string, PermView>> {

    // The same root may occur in both dashboard collections or as several children's parent.
    // Deduplicate before loading permission rows so all callers share one result for that root.
    const entitiesByKey = new Map<string, EntityDescriptor>();
    for (const entity of entities) {
        entitiesByKey.set(entityPermissionKey(entity.entityType, entity.entityId), entity);
    }
    const unique = Array.from(entitiesByKey.values());
    const profileId = session.profile?.id;
    const inputs = await entityAdminService.getEntityPermissionInputs(unique, profileId, manager);

    // These caches live only for this evaluation and this session. Never retain profile grants
    // or event membership globally: another viewer or a later request may have different access.
    const caches: Required<PermEngineCaches> = {
        participant: new Map(),
        userPerms: new Map(),
        defaults: new Map(),
    };

    // Seed negative results as well as positive ones. The existing evaluator interprets an
    // absent cache entry as "not loaded" and would otherwise issue one fallback query per card.
    // Defaults use type:id, individual grants add profileId, and participation uses eventId.
    for (const entity of unique) {
        caches.defaults.set(entityPermissionKey(entity.entityType, entity.entityId), {});
        if (profileId) {
            caches.userPerms.set(keyUser(entity.entityType, entity.entityId, profileId), 0);
        }
        if (entity.eventId) {
            caches.participant.set(uuidKey(entity.eventId), false);
        }
    }

    // Overlay only returned rows on the known-empty inputs. The service queries individual
    // grants only when profileId exists, so every row below belongs to that same active profile.
    for (const row of inputs.individual) {
        caches.userPerms.set(keyUser(row.entityType, row.entityId, profileId!), row.perms);
    }

    // One entity can have several audience rows; preserve each named audience for the normal
    // evaluator to combine according to the session rather than combining masks prematurely.
    for (const row of inputs.defaults) {
        caches.defaults.get(entityPermissionKey(row.entityType, row.entityId))![row.audience] = row.perms;
    }

    // Registration rows contribute membership only. The participant grant itself still comes
    // from each evaluated entity's audience defaults, including when multiple children share an event.
    for (const row of inputs.registrations) {
        caches.participant.set(uuidKey(row.event.id), true);
    }

    // Ordinary event membership includes its owner without requiring a registration row.
    // Preserve that same rule in batches, especially when evaluating a separately owned
    // child whose participant audience is governed by this event.
    for (const event of inputs.ownedEvents) {
        caches.participant.set(uuidKey(event.id), true);
    }

    // With every input populated, the ordinary evaluator now consumes these caches without
    // per-card permission queries. Ownership and all grant-combination behavior stay in one place.
    const views = new Map<string, PermView>();
    for (const entity of unique) {
        const view = await evaluateSubject({kind: 'entity', entity}, session, caches);
        views.set(entityPermissionKey(entity.entityType, entity.entityId), view);
    }
    return views;
}

/**
 * Evaluate one loaded root and its item descriptors with caches shared only by this actor's bundle.
 * Retain separate subject/parent masks and item UUID keys. Missing items expose a zero subject view with
 * the explicit parent fallback rather than fabricated individual grants. Return lookup/has/allow and
 * the existing JSON-string serialization control; source completeness, current actor admission and later
 * projection/disclosure remain with the consuming feature owner.
 */
export async function buildPermBundle(
    entity: EntityDescriptor,
    items: ItemDescriptor[],
    session: SessionLike
): Promise<PermBundle> {

    // Share fetched evidence within this bundle only, never across actors or requests.
    const caches: PermEngineCaches = {
        participant: new Map(),
        userPerms: new Map(),
        defaults: new Map(),
    };

    const entityView = await evaluateSubject({kind: 'entity', entity}, session, caches);
    const itemMap = new Map<string, PermView>();

    for (const it of items) {
        const pv = await evaluateSubject({kind: 'item', item: it, parent: entity}, session, caches);
        itemMap.set(uuidKey(it.entityId), pv);
    }

    // A missing item has no individual grants; allow() may still consult its
    // explicit parent fallback, exactly like the ordinary item evaluator.
    const empty = makePermView(0, entityView.mask);

    /**
     * Return the item view for this UUID-aware key or the established zero-subject parent-fallback view.
     * Missing IDs do not create an individual grant or trigger a query. The containing bundle owns
     * the actor-local loaded item set and its independently evaluated entity mask.
     */
    const getItem = (id: string) => itemMap.get(uuidKey(id)) ?? empty;

    const bundle: PermBundle = {
        entity: entityView,
        items: itemMap,
        item: getItem,

        /**
         * Test key only on the selected item's subject mask through the common item lookup.
         * Missing items use the zero-subject view and do not acquire a parent grant through has.
         * All source loading and actor scope were established when the containing bundle was built.
         */
        itemHas: (id: string, key: keyof typeof PERM) => getItem(id).has(key),

        /**
         * Test the selected item's key with the supplied optional legacy parent fallback keys.
         * Reuse the captured item view, including its established missing-item fallback, without
         * evaluating another resource or conflating subject and parent masks.
         */
        itemAllow: (id: string, key: keyof typeof PERM, parentKey?: keyof typeof PERM | (keyof typeof PERM)[]) => getItem(id).allow(key, parentKey),
    };

    /**
     * Serialize this bundle's existing entity view and item Map through the shared tagged-Map replacer.
     * Return the established JSON string, rather than a revived object or a new permission result.
     * Callers retain disclosure and embedding rules; serialization neither saves nor refreshes authority.
     */
    bundle.toJSON = () => JSON.stringify({entity: bundle.entity, items: bundle.items}, jsonReplacer);

    return bundle;
}

/**
 * Test the caller's required legacy subject bits and optional allowed parent fallback on fresh evaluation caches.
 * Use the supplied manager for uncached reads and satisfy a direct subject mask first. Otherwise allow
 * any selected parent mask, defaulting to the same required bits when omitted. Return a boolean without
 * throwing an admission error or retaining authority across requests; callers own subject/current actor facts.
 */
export async function can(
    subject: Subject,
    session: SessionLike,
    requiredPerm: number,
    requiredParentPerm?: number | number[],
    manager?: EntityManager,
): Promise<boolean> {

    // Fresh caches belong to this one decision; a previous request's grants or
    // membership cannot stand in for authorization under the supplied manager.
    const view = await evaluateSubject(subject, session, {
        participant: new Map(),
        userPerms: new Map(),
        defaults: new Map(),
    }, manager);

    // A direct subject grant satisfies the command before any parent fallback.
    if (hasPerm(view.mask, requiredPerm)) return true;

    const parentPerms = normalizeToArray(requiredParentPerm, [requiredPerm]) as number[];

    // Only the caller-selected parent bits can satisfy an item fallback. The
    // default uses the same required bit and preserves ordinary direct callers.
    return 'parentMask' in view && parentPerms.some((perm) => hasPerm(view.parentMask, perm));

}
