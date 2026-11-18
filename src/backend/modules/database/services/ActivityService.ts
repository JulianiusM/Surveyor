import type {ItemAssignmentCount} from '../../../../types/shared/UtilityTypes';
import type {DatabaseManagerAction} from '../../../../types/server/UtilTypes';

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
 * Owns persistence and source evidence for the Activity root/slot/role/assignment graph and shared text.
 * Controllers and feature operations retain eligibility, warning, allocation, information and admission
 * decisions. Read snapshots and parent-before-child locks expose current evidence on one manager;
 * loaded graph checks reject foreign roots without inventing policy. Requirement and recommendation
 * collections remain with their separate DBAL owners, while this owner supplies their common graph.
 */

import type {AssignmentCandidate, ActivityCreationCompletion, ActivityPropertyPatch, ActivityRoleAssignmentReference, ActivityAssignmentRoleReference, ActivitySlotPosition, ActivityCountString, ActivityParticipantRoleIds, ActivityAssignedQuantityRow, ActivityRoleCapacityRow, ActivityAssignmentSourceReference} from '../../../../types/server/ActivityTypes';
import type {CivilDateWindow} from '../../../../types/shared/CivilDateTypes';

import {Between, EntityManager, Equal, In, Not, Raw} from 'typeorm';

import {toParticipantKey} from '../../../../common/activity/requirements';
import {canonicalUuid, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {generateUniqueId} from '../../lib/identity/generation';
import {AppDataSource} from '../dataSource';
import {ActivityAssignment} from '../entities/activity/ActivityAssignment';
import {ActivityAssignmentRole} from '../entities/activity/ActivityAssignmentRole';
import {ActivityPlan} from '../entities/activity/ActivityPlan';
import {ActivityPlanTextField} from '../entities/activity/ActivityPlanTextField';
import {ActivityRole} from '../entities/activity/ActivityRole';
import {ActivitySlot} from '../entities/activity/ActivitySlot';
import {ActivitySlotRole} from '../entities/activity/ActivitySlotRole';
import {EventRegistration} from '../entities/event/EventRegistration';
import {Event} from '../entities/event/Event';
import {ActivityAssignmentRecommendation} from '../entities/activity/ActivityAssignmentRecommendation';
import * as entityAdminService from './EntityAdminService';
import {preparedRootReference} from './EntityLifecycleService';
import {composedSubquery} from './QueryCompositionService';
import {RootIdentityScopeError} from '../errors';
import { profileReference } from './UserService';

/** Validate only the assignment graph already loaded by a concrete projection or locked source read. */
function assertActivityAssignmentReferences(assignment: ActivityAssignment | null): void {
    if (!assignment) return;

    // Loaded slots and role links must belong to the assignment's plan.
    // Named role membership remains the existing algorithm's responsibility;
    // this finite graph check adds no lookup, lock or owner eligibility rule.
    if (assignment.item && !sameUuid(assignment.entityId, assignment.item.entityId)) throw new RootIdentityScopeError();
    for (const assignmentRole of assignment.activityAssignmentRoles ?? []) {
        if (assignmentRole.role && !sameUuid(assignment.entityId, assignmentRole.role.entityId)) throw new RootIdentityScopeError();
    }
}

/**
 * Transaction ownership stays at the database boundary; the named callback belongs to
 * the caller and performs decisions between these reads and writes. A supplied manager
 * must be reused by every operation so validation never observes a different transaction.
 */
export async function withActivityTransaction<T>(work: DatabaseManagerAction<T>): Promise<T> {

    // Discovery before a lock wait must not pin a repeatable-read snapshot of the old event.
    return AppDataSource.transaction('READ COMMITTED', work);
}

/** A calculation is assembled from one snapshot; workers receive plain values after this read ends. */
export async function withActivityReadSnapshot<T>(work: DatabaseManagerAction<T>): Promise<T> {
    return AppDataSource.transaction('REPEATABLE READ', work);
}

/**
 * Serialize linked-plan writers through their event before acquiring child locks, matching
 * event reassociation's parent-before-child order. Lock sibling roots and commitment rows too:
 * ordinary repository deletion remains simple and waits on these same database row locks.
 * A changed discovery relationship is returned for the shared context feature to reject, never interpreted here.
 */
export async function lockActivityContext(manager: EntityManager, planId: string) {
    const repo = manager.getRepository(ActivityPlan);
    const initial = await repo.findOneBy({id: preparedRootReference(planId)});
    const initialEventId = initial?.eventId ?? null;
    let planIds = [planId];
    if (initialEventId) {
        await manager.getRepository(Event).findOne({where: {id: preparedRootReference(initialEventId)}, lock: {mode: 'pessimistic_write'}});
        const siblings = await repo.find({
            where: {event: preparedRootReference(initialEventId)}, order: {id: 'ASC'}, lock: {mode: 'pessimistic_write'},
        });
        planIds = [...new Set([planId, ...siblings.map((plan) => plan.id)].map(uuidKey))].sort();
    }
    const plan = await lockActivityPlan(manager, planId);

    // Rejecting a concurrent reassociation belongs to the shared context feature. Avoid taking
    // locks in its new event before that decision, which would invert the parent lock order.
    if (plan && ((plan.eventId ?? null) === initialEventId || sameUuid(plan.eventId, initialEventId))) {
        await manager.getRepository(ActivitySlot).find({
            where: {entity: preparedRootReference(planIds)}, select: {id: true}, order: {id: 'ASC'}, lock: {mode: 'pessimistic_write'},
        });
        await manager.getRepository(ActivityAssignment).find({
            where: {entity: preparedRootReference(planIds)}, select: {id: true}, order: {id: 'ASC'}, lock: {mode: 'pessimistic_write'},
        });
        await manager.getRepository(ActivityAssignmentRecommendation).find({
            where: {entity: preparedRootReference(planIds)}, select: {id: true}, order: {id: 'ASC'}, lock: {mode: 'pessimistic_write'},
        });
        if (initialEventId) {
            await manager.getRepository(EventRegistration).find({
                where: {event: preparedRootReference(initialEventId)}, select: {id: true}, order: {id: 'ASC'}, lock: {mode: 'pessimistic_write'},
            });
        }
    }
    return {initialEventId, plan};
}

/** Membership is the saved event relationship, independent of archival or personal overview placement. */
export async function getLinkedActivityPlans(eventId: string, planId: string, manager: EntityManager = AppDataSource.manager) {
    return manager.getRepository(ActivityPlan).find({
        where: {event: preparedRootReference(eventId), id: Not(planId)}, order: {id: 'ASC'},
    });
}

/** Batched assignment data for feature-owned linked-plan collision projections; no eligibility decisions. */
export async function getAssignmentsForPlans(planIds: string[], manager: EntityManager = AppDataSource.manager) {
    if (!planIds.length) return [];
    const assignments = await manager.getRepository(ActivityAssignment).find({
        where: {entity: preparedRootReference(planIds), item: {entity: preparedRootReference(planIds)}},
        relations: {item: true, profile: true}, order: {id: 'ASC'},
    });
    assignments.forEach(assertActivityAssignmentReferences);
    return assignments;
}

/** Root-before-slot lock order is shared with entity relinking and activity date edits. */
export async function lockActivityPlan(manager: EntityManager, planId: string): Promise<ActivityPlan | null> {
    return manager.getRepository(ActivityPlan).findOne({where: {id: preparedRootReference(planId)}, lock: {mode: 'pessimistic_write'}});
}

/** Lock requested child rows after their plan root; absence is returned for the calling feature's interpretation. */
export async function getLockedActivitySlots(manager: EntityManager, ids: string[]): Promise<ActivitySlot[]> {
    if (!ids.length) return [];
    return manager.getRepository(ActivitySlot).find({where: {id: In(ids)}, lock: {mode: 'pessimistic_write'}});
}

/** Read locked signup/role snapshots so capacity and reassignment decisions share one transaction. */
export async function getLockedPlanAssignments(manager: EntityManager, planId: string, itemId?: string): Promise<ActivityAssignment[]> {
    const assignments = await manager.getRepository(ActivityAssignment).find({
        where: {entity: preparedRootReference(planId), item: {entity: preparedRootReference(planId), ...(itemId ? {id: itemId} : {})}},
        relations: {item: true, profile: true, activityAssignmentRoles: {role: true}},
        lock: {mode: 'pessimistic_write'},
    });
    assignments.forEach(assertActivityAssignmentReferences);
    return assignments;
}

/** Return membership data for the event selected from the locked plan, without deciding eligibility. */
export async function getRegisteredProfileIds(manager: EntityManager, eventId: string): Promise<string[]> {
    const registrations = await manager.getRepository(EventRegistration).findBy({event: preparedRootReference(eventId)});
    return registrations.map((registration) => registration.profileId);
}

/** Load configured role limits under the already-held root/slot locks. */
export async function getConfiguredSlotRoles(manager: EntityManager, slotId: string, planId?: string): Promise<ActivitySlotRole[]> {
    const roles = await manager.getRepository(ActivitySlotRole).find({
        where: {item: {id: slotId}}, relations: {role: true}, lock: {mode: 'pessimistic_write'},
    });

    // Actual slot callers already hold its Root and supply that same physical
    // key. Validate loaded role scope without adding a query or Root lock.
    if (planId && roles.some(row => row.role && !sameUuid(row.role.entityId, planId))) throw new RootIdentityScopeError();
    return roles;
}

/** Return a nullable role lookup; callers decide whether a missing role can be created. */
export async function getActivityRoleByName(manager: EntityManager, planId: string, title: string): Promise<ActivityRole | null> {
    return manager.getRepository(ActivityRole).findOneBy({entity: preparedRootReference(planId), title});
}

/** Insert the validated assignment/role link; uniqueness and foreign keys remain database constraints. */
export async function saveActivityAssignmentRole(
    manager: EntityManager, planId: string, itemId: string, profileId: string, roleId: number, assignmentId?: number,
): Promise<void> {
    if (assignmentId === undefined) {
        const repo = manager.getRepository(ActivityAssignment);
        const assignment = await repo.save(repo.create({entity: {id: canonicalUuid(planId)},
            item: {id: canonicalUuid(itemId)}, profile: {id: canonicalUuid(profileId)}}));
        assignmentId = assignment.id;
    }
    const roleRepo = manager.getRepository(ActivityAssignmentRole);
    await roleRepo.save(roleRepo.create({assignment: {id: assignmentId}, role: {id: roleId}}));
}

/** Apply the recommendation feature's complete write set without interpreting its business rules. */
export async function writeAssignmentChanges(
    manager: EntityManager, planId: string, removals: number[], additions: ActivityRoleAssignmentReference[],
): Promise<void> {

    // Admit the finite replacement's UUID references before removing any existing
    // assignments; numeric assignment and role keys keep their native meaning.
    planId = canonicalUuid(planId);
    additions = additions.map(addition => ({...addition, itemId: canonicalUuid(addition.itemId),
        profileId: canonicalUuid(addition.profileId)}));
    if (removals.length) await manager.getRepository(ActivityAssignment).delete(removals);
    if (!additions.length) return;
    for (const addition of additions) {
        await saveActivityAssignmentRole(manager, planId, addition.itemId, addition.profileId, addition.roleId);
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Role & Assignment helpers
// ─────────────────────────────────────────────────────────────────────────────

/** Reuse matching stored roles and persist any missing supplied names.
 * Existing role properties remain intact; new rows retain the supplied default
 * and description values in the caller's manager or the existing transaction. */
export async function ensureRoleId(planId: string, roleNames: string[] | string, isDefault?: boolean, description?: string, manager?: EntityManager): Promise<ActivityRole[]> {

    /** Resolve and save the same plan-scoped role set within one manager. */
    async function persistRoles(manager: EntityManager): Promise<ActivityRole[]> {

        // Normalize only the existing scalar/list calling form, then read roles.
        const repo = manager.getRepository(ActivityRole);
        if (!Array.isArray(roleNames)) {
            roleNames = [roleNames];
        }
        const roles = await repo.findBy({title: In(roleNames), entity: preparedRootReference(planId)});

        // Append missing names without rewriting properties of an existing role.
        for (const name of roleNames) {
            if (roles.some(val => val.title === name)) continue;

            roles.push(repo.create({
                title: name,
                isDefault: isDefault ?? false,
                description: description,
                entity: {id: canonicalUuid(planId)}
            }));
        }

        return await repo.save(roles);
    }
    return manager ? persistRoles(manager) : AppDataSource.transaction(persistRoles);
}

/** Return an existing membership or persist one for the selected slot/profile.
 * Missing slots remain null; the slot supplies its owning plan, while admission,
 * capacity and transaction/concurrency guarantees retain their current callers. */
export async function ensureAssignment(
    itemId: string,
    profileId: string
): Promise<number | null> {

    // Discover the stored slot-to-plan relationship before locating membership.
    const repo = AppDataSource.getRepository(ActivityAssignment);
    const slot = await AppDataSource.getRepository(ActivitySlot).findOne({
        where: {id: itemId},
        relations: {entity: true},
        select: {id: true, entity: {id: true}},
    });
    if (!slot) return null;
    const planId = slot.entity.id;

    // Preserve the existing read-before-create sequence without introducing locks.
    let ass = await repo.findOneBy({
        item: {id: itemId},
        profile: {id: profileId}
    });

    if (ass) {
        return ass.id;
    }

    ass = repo.create({item: {id: canonicalUuid(itemId)}, entity: {id: canonicalUuid(planId)},
        profile: {id: canonicalUuid(profileId)}});

    return (await repo.save(ass)).id
}

/** Read this plan's named roles on the supplied manager, excluding the reserved default role by stored title. */
export async function getAllRoles(planId: string, manager: EntityManager = AppDataSource.manager) {
    return manager.getRepository(ActivityRole).findBy({entity: preparedRootReference(planId), title: Not('default')});
}

/** Replace supplied assignments' role links with the slot feature's validated set of IDs. */
export async function replaceActivityAssignmentRoles(
    manager: EntityManager, assignmentIds: number[], entries: ActivityAssignmentRoleReference[],
): Promise<void> {
    const repo = manager.getRepository(ActivityAssignmentRole);
    if (assignmentIds.length) await repo.delete({assignment: {id: In(assignmentIds)}});
    const rows = entries.map((entry) => repo.create({assignment: {id: entry.assignmentId}, role: {id: entry.roleId}}));
    if (rows.length) await repo.save(rows);
}

/**
 * Insert a caller-supplied Activity identity with native primary-key enforcement.
 * A null or omitted Event creates a standalone plan; a supplied Event UUID receives strict canonical admission.
 * This creation-only owner never replaces an existing plan or retries an identity collision.
 */
export async function createActivityPlan(
    id: string,
    ownerId: string,
    title: string,
    desc: string,
    startDate: string,
    endDate: string,
    eventId?: string | null,
) {
    const repo = AppDataSource.getRepository(ActivityPlan);
    const rootId = canonicalUuid(id);

    const plan = repo.create({
        id: rootId,
        owner: {id: canonicalUuid(ownerId)},
        title,
        description: desc,
        startDate,
        endDate,
        ...(eventId != null ? {event: {id: canonicalUuid(eventId)}} : {}),
    });
    await repo.insert(plan);
}

/**
 * Insert a fresh Activity plan and its initial slots atomically, retaining their creation-only identities.
 * A null or omitted Event means standalone; a supplied Event UUID receives strict canonical admission.
 * Optional completion prepares caller output before this existing transaction commits.
 */
export async function createActivityPlanTx(
    ownerId: string,
    title: string,
    desc: string,
    startDate: string,
    endDate: string,
    slots: Partial<ActivitySlot>[],
    eventId?: string | null,
    headerImg?: string | null,
    complete?: ActivityCreationCompletion,
    manager?: EntityManager,
    id = uuidKey(generateUniqueId()),
) {

    // This owner previously inserted before any plain RR read. Prepare only the
    // new identity before checkout/BEGIN so an FK wait cannot pin an older view.
    id = canonicalUuid(id);

    /** Persist generated root/slot identities and prepare optional caller output on this actual transaction. */
    async function persist(manager: EntityManager) {
            const planRepo = manager.getRepository(ActivityPlan);
            const slotRepo = manager.getRepository(ActivitySlot);

            // The native PK constraint independently refuses a concurrent creator;
            // root insertion still precedes every plain snapshot read and child.
            await planRepo.insert({
                id,
                owner: {id: canonicalUuid(ownerId)},
                title,
                description: desc,
                startDate,
                endDate,
                headerImg,
                ...(eventId != null ? {event: {id: canonicalUuid(eventId)}} : {}),
            });

            if (slots.length) {

                // New slot identities belong to this plan rather than a duplicated
                // source's existing assignments or transient draft identities.
                const slotEntities = slots.map((s) =>
                    slotRepo.create({
                        id: generateUniqueId(),
                        entity: {id: id},
                        title: s.title,
                        description: s.description,
                        day: s.day,
                        pos: s.pos,
                        startTime: s.startTime,
                        endTime: s.endTime,
                        maxAssignees: s.maxAssignees,
                    })
                );
                await slotRepo.insert(slotEntities);
            }

            // The optional caller prepares its result while this existing transaction
            // can still roll back. Persistence order and direct callers are unchanged.
            complete?.(id);
            return id;
    }
    return manager ? persist(manager) : AppDataSource.transaction(persist);
}

/** Read the selected plan and optional Event on the caller's manager. */
export async function getActivityPlanById(id: string, manager: EntityManager = AppDataSource.manager) {
    return await manager.getRepository(ActivityPlan).findOne({
        where: {id: preparedRootReference(id)},
        relations: {
            event: true
        },
    });
}

/** Delete the selected plan on the feature operation's manager. */
export async function deleteActivityPlan(id: string, manager: EntityManager = AppDataSource.manager): Promise<void> {
    await manager.getRepository(ActivityPlan).delete({id: canonicalUuid(id)});
}

/** Discover owned plans with parent/owner relations; administration and participation use their separate predicates. */
export async function getActivityPlansByProfileId(profileId: string) {
    return await AppDataSource.getRepository(ActivityPlan).find({
        where: {owner: {id: profileId}},
        relations: {
            event: true,
            owner: true
        },
    });
}

/** Resolve the shared saved-assignment participation query for overview discovery. */
export async function getActivityPlansByParticipant(profileId: string) {
    return getActivityParticipationQuery(profileId).getMany();
}

/**
 * Build the existing assignment-based participation query without executing it.
 * Overview discovery loads every matching plan; personal visibility adds one plan ID
 * and checks existence using its transaction manager. Sharing this predicate keeps
 * those two entry points consistent without loading an entire overview for a write.
 */
export function getActivityParticipationQuery(profileId: string, manager: EntityManager = AppDataSource.manager) {
    const query = manager.getRepository(ActivityPlan).createQueryBuilder('plan');
    if (!profileId) return query.where('0');

    // EXISTS returns each plan once even when the Profile has several assignments. Canonical UUID columns share
    // ordinary equality; the supplied Profile alias is admitted before it becomes a query parameter.
    return query
        .whereExists(manager.getRepository(ActivityAssignment)
            .createQueryBuilder('ass')
            .where('ass.entity_id = plan.id')
            .andWhere('ass.profile_id = :profileId', {profileId: canonicalUuid(profileId)})
        );
}

/** Store the caller-selected description through the same sparse root writer used by other admitted properties. */
export async function updateActivityPlanDescription(
    planId: string,
    description: string
) {
    await updateActivityPlanProperties(planId, {description});
}

/** Persist an already validated root-property patch in the caller's transaction. */
export async function updateActivityPlanProperties(
    planId: string,
    patch: ActivityPropertyPatch,
    manager: EntityManager = AppDataSource.manager,
): Promise<void> {
    await manager.getRepository(ActivityPlan).update(canonicalUuid(planId), patch);
}

/** Read only: the slot/property feature decides whether an excluded slot makes a proposed range invalid. */
export async function hasActivitySlotsOutsideRange(
    manager: EntityManager, planId: string, startDate: string, endDate: string,
): Promise<boolean> {
    return manager.getRepository(ActivitySlot).createQueryBuilder('slot')
        .where({entity: preparedRootReference(planId), day: Not(Between(startDate, endDate))})
        .getExists();
}

/** Retain existing field order while allowing permission-scoped reads on the caller's held snapshot. */
export async function getActivityPlanTextFields(planId: string, manager: EntityManager = AppDataSource.manager) {
    return await manager.getRepository(ActivityPlanTextField).find({
        where: {entity: preparedRootReference(planId)},
        order: {track: {createdAt: "ASC"}},
    });
}

/** Read one nullable shared text field with its owning root for the caller's scope and method checks. */
export async function getActivityPlanTextFieldById(id: string) {
    return await AppDataSource.getRepository(ActivityPlanTextField).findOne({
        where: {id},
        relations: {
            entity: true
        },
    });
}

/** Select and lock only this actual plan's text field after its caller's graph admission, without hydrating a foreign root. */
export async function getLockedActivityPlanTextField(manager: EntityManager, planId: string, id: string): Promise<ActivityPlanTextField | null> {
    return manager.getRepository(ActivityPlanTextField).findOne({where: {id, entity: preparedRootReference(planId)},
        lock: {mode: 'pessimistic_write'}});
}

/** Allocate and insert one shared text field under the admitted plan, returning its prepared defaults for projection. */
export async function createActivityPlanTextField(planId: string, title: string, text: string, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(ActivityPlanTextField);
    const field = repo.create({
        id: generateUniqueId(),
        entity: {id: canonicalUuid(planId)},
        title,
        text,
    });

    // Preserve the creator's existing returned RelationId without a second metadata-driven lifecycle.
    field.entityId = canonicalUuid(planId);
    await repo.createQueryBuilder().insert().values(field).useTransaction(true).execute();
    return field;
}

/** Persist only supplied text/title columns on the selected manager; omission preserves physical saved values and actor policy remains caller-owned. */
export async function updateActivityPlanTextField(id: string, text: string | undefined, title?: string, manager: EntityManager = AppDataSource.manager) {
    const repo = manager.getRepository(ActivityPlanTextField);
    const updates: Partial<ActivityPlanTextField> = {};
    if (text !== undefined) updates.text = text;
    if (title !== undefined) updates.title = title;
    await repo.update(canonicalUuid(id), updates);
}

/** Delete the already admitted shared field without changing any other plan content. */
export async function deleteActivityPlanTextField(id: string, manager: EntityManager = AppDataSource.manager) {
    await manager.getRepository(ActivityPlanTextField).delete(canonicalUuid(id));
}

/** Persist only the selected header reference; upload validation and filesystem cleanup belong to the image operation. */
export async function updateHeaderImage(id: string, headerImg?: string | null, manager: EntityManager = AppDataSource.manager): Promise<void> {
    await manager.getRepository(ActivityPlan).update(canonicalUuid(id), {headerImg});
}

/** Discover plans through the shared ownership/administrator predicate, independently of effective action grants. */
export async function getManagedPlans(profileId: string) {

    // Ownership and explicit administration assignments define overview membership.
    // The permission engine separately decides which actions each member may perform.
    return entityAdminService.createManagedEntityQuery(AppDataSource.getRepository(ActivityPlan), 'activity', profileId).getMany();
}

// ─────────────────────────────────────────────────────────────────────────────
// Slot CRUD
// ─────────────────────────────────────────────────────────────────────────────

/** Adapt one admitted slot to the common batch persistence path and its established standalone transaction. */
export async function addActivitySlot(planId: string, slot: Partial<ActivitySlot>, profileId: string) {
    await addActivitySlots(planId, [slot], profileId);
}

/** Save supplied slot records for one plan and creator through one manager.
 * Preserve supplied identifiers, dates and positions; the calling feature owns their
 * validation and the caller may already own the surrounding transaction. */
export async function addActivitySlots(planId: string, slots: Partial<ActivitySlot>[], profileId: string, manager?: EntityManager) {

    // Detach role identities and caller fields before the first asynchronous boundary.
    const rootId = canonicalUuid(planId);
    const creatorId = canonicalUuid(profileId);
    const admitted = slots.map(slot => ({...slot, id: slot.id === undefined ? undefined : canonicalUuid(slot.id)}));

    /** Materialize the existing slot projection and save the batch together. */
    async function saveSlots(manager: EntityManager): Promise<void> {

        // Map only the established stored fields and creator relationship.
        const repo = manager.getRepository(ActivitySlot);
        const slotEntities = admitted.map(slot => repo.create({
            id: slot.id === undefined ? generateUniqueId() : slot.id,
            entity: {id: rootId},
            title: slot.title,
            description: slot.description,
            day: slot.day,
            pos: slot.pos,
            startTime: slot.startTime,
            endTime: slot.endTime,
            maxAssignees: slot.maxAssignees,
            profile: {id: creatorId},
        }));

        // Slot additions are create-only, including candidates already allocated by the feature.
        // Public transaction handling reuses held work and otherwise preserves save(array)'s atomicity.
        if (slotEntities.length) await repo.createQueryBuilder().insert().values(slotEntities).useTransaction(true).execute();
    }
    if (manager) await saveSlots(manager);
    else await AppDataSource.transaction(saveSlots);
}

/** Read this plan's deterministically ordered slots and correlated assignment counts on the supplied manager. */
export async function getActivitySlotsFlat(planId: string, manager: EntityManager = AppDataSource.manager,
    window?: Pick<CivilDateWindow, 'startDate' | 'endDate'>) {
    const repo = manager.getRepository(ActivitySlot);

    // The scalar count avoids multiplying slot rows through an assignment join.
    const query = repo
        .createQueryBuilder("s")
        .addSelect((qb) =>
            qb.select("COUNT(*)")
                .from("activity_assignments", "a")
                .where('a.item_id = s.id').andWhere({entity: preparedRootReference(planId)}),
            "assignedCount"
        )
        .where({entity: preparedRootReference(planId)})
        .orderBy("s.day", "ASC")
        .addOrderBy("s.start_time IS NULL", "ASC")
        .addOrderBy("s.start_time", "ASC")
        .addOrderBy("s.pos", "ASC");

    // Restrict SQL before hydration; never load a multi-year schedule just to slice its projection.
    if (window) query.andWhere({day: Between(window.startDate, window.endDate)});
    const {entities: slots, raw} = await query.getRawAndEntities();

    // Raw counts align with the ordered hydrated entities. MariaDB scalar
    // counts arrive as strings; this projection exposes their numeric value.
    return slots.map((slot, i) => ({
        ...slot,
        assignedCount: Number(raw[i].assignedCount),
    })) as (ActivitySlot & ItemAssignmentCount)[];
}

/** Group the scoped ordered slot/count projection by saved day, preserving query order within each group. */
export async function getActivitySlots(planId: string, window?: Pick<CivilDateWindow, 'startDate' | 'endDate'>) {

    // Group stored slots by day while preserving their existing query order.
    const typedSlots = await getActivitySlotsFlat(planId, AppDataSource.manager, window);
    const grouped: Record<string, (ActivitySlot & ItemAssignmentCount)[]> = {};

    for (const slot of typedSlots) {
        const day = slot.day;
        if (!grouped[day]) {
            grouped[day] = [];
        }
        grouped[day].push(slot);
    }

    return grouped;
}

/** Read a nullable slot on the selected manager; callers separately establish its root scope and current authority. */
export async function getActivitySlotById(slotId: string, manager: EntityManager = AppDataSource.manager) {
    return await manager.getRepository(ActivitySlot).findOneBy({id: slotId});
}

/** Read one slot only inside its actual plan on the caller's held context manager; no foreign content is selected. */
export async function getActivityPlanSlot(manager: EntityManager, planId: string, slotId: string): Promise<ActivitySlot | null> {
    return manager.getRepository(ActivitySlot).findOneBy({id: slotId, entity: preparedRootReference(planId)});
}

/** Persist admitted scalar fields, distinguishing a missing slot from an unchanged save.
 * Role-only commands still confirm existence on their supplied transaction manager. */
export async function updateActivitySlot(slotId: string, fields: Partial<ActivitySlot>, manager: EntityManager = AppDataSource.manager): Promise<boolean> {
    const repo = manager.getRepository(ActivitySlot);

    // Build partial update object conditionally
    const updateData: Partial<ActivitySlot> = {};

    if (fields.title !== undefined) updateData.title = fields.title;
    if (fields.description !== undefined) updateData.description = fields.description;
    if (fields.maxAssignees !== undefined) updateData.maxAssignees = fields.maxAssignees;
    if (fields.pos !== undefined) updateData.pos = fields.pos;
    if (fields.startTime !== undefined) updateData.startTime = fields.startTime;
    if (fields.endTime !== undefined) updateData.endTime = fields.endTime;
    if (fields.day !== undefined) updateData.day = fields.day;

    // A role-only edit deliberately supplies no scalar columns. It remains a
    // successful save when the row exists; no synthetic scalar write is needed.
    if (Object.keys(updateData).length === 0) return repo.existsBy({id: slotId});

    const result = await repo.update(canonicalUuid(slotId), updateData);

    // Drivers may report zero changed rows for an identical value. Confirm the
    // row rather than treating an idempotent save as a vanished slot.
    return result.affected === 1 || repo.existsBy({id: slotId});
}

/** Delete the admitted slot through the supplied/default manager, retaining its existing foreign-key dependent cleanup. */
export async function deleteActivitySlot(slotId: string, manager: EntityManager = AppDataSource.manager) {
    await manager.getRepository(ActivitySlot).delete(canonicalUuid(slotId));
}

/** Write the supplied positions for slots still belonging to this plan.
 * Preserve concurrent update dispatch and existing partial-failure behavior;
 * validation and any surrounding operation guarantees remain with the caller. */
export async function reorderActivitySlots(planId: string, order: ActivitySlotPosition[], manager: EntityManager = AppDataSource.manager) {

    // UUID admission completes before any concurrent position update is started.
    order = order.map(entry => ({...entry, slotId: canonicalUuid(entry.slotId)}));

    // Each existing update retains both item and plan predicates before dispatch.
    const repo = manager.getRepository(ActivitySlot);
    await Promise.all(
        order.map((o) =>
            repo.update({id: canonicalUuid(o.slotId), entity: preparedRootReference(planId)}, {pos: o.pos})
        )
    );
}

/** Read the maximum stored position for this plan/day, using zero only when no position exists. */
export async function getLastActivitySlotNumber(planId: string, date: string, manager: EntityManager = AppDataSource.manager) {
    return (await manager.getRepository(ActivitySlot).maximum("pos", {
        entity: preparedRootReference(planId),
        day: date
    })) ?? 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// Role-based assignment wrappers
// ─────────────────────────────────────────────────────────────────────────────

/** Return this Profile's saved slot IDs within the plan and optional civil-day window, preserving stored memberships. */
export async function getActivitySlotAssignments(planId: string, profileId: string,
    window?: Pick<CivilDateWindow, 'startDate' | 'endDate'>) {
    const assignments = await AppDataSource.getRepository(ActivityAssignment).find({
        select: {
            item: true
        },
        where: {entity: preparedRootReference(planId), profile: profileReference(profileId),
            item: {entity: preparedRootReference(planId), ...(window ? {day: Between(window.startDate, window.endDate)} : {})}},
        relations: {
            item: true
        }
    });

    return assignments.map(a => a.item.id);
}

/** Project stored slot commitments by participant for the allocation engines.
 * Reuse the caller's manager and existing role interpretation; this read makes
 * no eligibility, conflict, fairness or assignment decision. */
export async function getParticipantAssignmentsWithSlots(planId: string, manager: EntityManager = AppDataSource.manager): Promise<Record<string, AssignmentCandidate[]>> {

    // Hydrate the same slot/profile/role graph for this plan's assignments.
    const repo = manager.getRepository(ActivityAssignment);
    const assignments = await repo.find({
        where: {entity: preparedRootReference(planId), item: {entity: preparedRootReference(planId)}},
        relations: {item: true, profile: true, activityAssignmentRoles: {role: true}},
    });

    // Validate the loaded assignment graph before indexing participant UUIDs.
    assignments.forEach(assertActivityAssignmentReferences);
    const map: Record<string, AssignmentCandidate[]> = {};
    for (const assignment of assignments) {
        const participantKey = toParticipantKey({profileId: uuidKey(assignment.profile.id)});
        if (!map[participantKey]) map[participantKey] = [];
        map[participantKey].push({
            id: assignment.item.id,
            day: assignment.item.day,
            startTime: assignment.item.startTime,
            endTime: assignment.item.endTime,
            pos: assignment.item.pos,
            isArrivalEvening: assignment.item.isArrivalEvening,
            isDepartureMorning: assignment.item.isDepartureMorning,
            hasNamedRole: assignment.activityAssignmentRoles.some(({role}) => !role.isDefault),
        });
    }

    return map;
}

/** Load a selected signup's existing slot scope before its caller chooses removal authority. */
export async function getActivitySlotAssignmentById(assignId: number) {
    const assignment = await AppDataSource.getRepository(ActivityAssignment).findOne({
        where: {id: assignId},
        relations: {
            item: true
        }
    });

    // The joined slot cannot substitute its Root for the assignment's raw FK.
    assertActivityAssignmentReferences(assignment);
    return assignment;
}

/**
 * Read one numeric assignment only inside the requested plan and its actual item's matching plan FK.
 * Prepared removal selects this bounded identity evidence after current root admission. Return null for
 * absent/foreign handles without loading Profile facts, slot content, namespaces or another root's roster.
 * The existing held graph supplies locks and the feature owns finite authority and nondisclosing failure.
 */
export async function getActivityResourceAssignment(manager: EntityManager, planId: string,
    assignmentId: number): Promise<ActivityAssignmentSourceReference | null> {
    const row = await manager.getRepository(ActivityAssignment).createQueryBuilder('assignment')
        .innerJoin('assignment.item', 'item').select('assignment.id', 'id')
        .addSelect('assignment.entity_id', 'entityId').addSelect('assignment.item_id', 'itemId')
        .addSelect('item.id', 'joinedItemId').addSelect('item.entity_id', 'itemEntityId')
        .where({id: assignmentId, entity: preparedRootReference(planId), item: {entity: preparedRootReference(planId)}})
        .getRawOne<ActivityAssignmentSourceReference>();
    return row ?? null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Aggregates
// ─────────────────────────────────────────────────────────────────────────────

/** Read this plan's raw assignment/profile/role rows on the caller's manager for business projections. */
export async function getActivitySlotAssigneeRows(planId: string, manager: EntityManager = AppDataSource.manager,
    window?: Pick<CivilDateWindow, 'startDate' | 'endDate'>): Promise<ActivityAssignment[]> {

    // Use QueryBuilder to avoid DISTINCT alias issues in MySQL/MariaDB when loading nested relations.
    const query = manager.getRepository(ActivityAssignment)
        .createQueryBuilder('aa')
        .innerJoinAndSelect('aa.item', 'slot')
        .leftJoinAndSelect('aa.profile', 'profile')
        .leftJoinAndSelect('aa.activityAssignmentRoles', 'aar')
        .leftJoinAndSelect('aar.role', 'role')
        .where({entity: preparedRootReference(planId), item: {entity: preparedRootReference(planId)}});
    if (window) query.andWhere({item: {day: Between(window.startDate, window.endDate)}});
    const assignments = await query.getMany();
    assignments.forEach(assertActivityAssignmentReferences);

    return assignments;
}

/**
 * Count distinct profile UUIDs across this plan's assignments and the event
 * registration scope selected by the controller. A null event adds no rows.
 * One scalar query avoids loading names, roles or complete participant records.
 */
export async function countActivityPlanParticipants(planId: string, eventId: string | null): Promise<number> {

    // Project only identity from the two indexed scopes. UNION removes repeated
    // assignments and a registered profile already assigned to this plan.
    const assigned = AppDataSource
        .getRepository(ActivityAssignment)
        .createQueryBuilder("assignment")
        .select("assignment.profile_id", "profileId")
        .setFindOptions({where: {entity: preparedRootReference(planId), item: {entity: preparedRootReference(planId)}}});
    const registered = AppDataSource
        .getRepository(EventRegistration)
        .createQueryBuilder("registration")
        .select("registration.profile_id", "profileId")
        .where({event: eventId === null ? Raw(() => '0') : preparedRootReference(eventId)});

    // Independently built native operators can reuse parameter names. The existing composition owner isolates
    // each branch's bindings before UNION deduplicates assignments/registrations; nullable FKs add no identity.
    const query = AppDataSource.createQueryBuilder().select('COUNT(participants.profileId)', 'count');
    const assignedSource = composedSubquery(query, assigned, 'assignedParticipants');
    const registeredSource = composedSubquery(query, registered, 'registeredParticipants');
    const result = await query.from(`(${assignedSource} UNION ${registeredSource})`, 'participants')
        .getRawOne<ActivityCountString>();
    return Number(result!.count);
}

/** Collect each stored participant's distinct nondefault role identifiers.
 * The caller's manager retains its snapshot; rows without a profile contribute
 * no identity, and eligibility rules remain outside this projection. */
export async function getParticipantRolesForPlan(planId: string, manager: EntityManager = AppDataSource.manager,
    window?: Pick<CivilDateWindow, 'startDate' | 'endDate'>): Promise<ActivityParticipantRoleIds[]> {

    // Read the selected plan's assignments and their existing role relationships.
    const assignments = await manager
        .getRepository(ActivityAssignment)
        .find({
            where: {entity: preparedRootReference(planId),
                item: {entity: preparedRootReference(planId), ...(window ? {day: Between(window.startDate, window.endDate)} : {})}},
            relations: {
                profile: true,

                activityAssignmentRoles: {
                    role: true
                }
            },
        });

    // Validate the loaded assignment graph before building the role index.
    assignments.forEach(assertActivityAssignmentReferences);
    const roleMap = new Map<string, Set<number>>();

    // Preserve profile-key construction and deduplicate named role IDs per person.
    for (const assignment of assignments) {
        let participantKey: string | null = null;
        if (assignment.profile?.id) {
            participantKey = toParticipantKey({profileId: uuidKey(assignment.profile.id)});
        }

        if (!participantKey) continue;

        if (!roleMap.has(participantKey)) {
            roleMap.set(participantKey, new Set());
        }

        for (const assignmentRole of assignment.activityAssignmentRoles || []) {
            if (assignmentRole.role?.id && !assignmentRole.role.isDefault) {
                roleMap.get(participantKey)!.add(Number(assignmentRole.role.id));
            }
        }
    }

    return Array.from(roleMap.entries()).map(([participantKey, roleIds]) => ({
        participantKey,
        roleIds: Array.from(roleIds),
    }));
}

/** Delete the already selected signup on the supplied manager and return native deletion evidence to its feature owner. */
export async function deleteActivitySlotAssignment(assignId: number, manager: EntityManager = AppDataSource.manager) {
    return await manager.getRepository(ActivityAssignment).delete(assignId);
}

/** Read configured slot-role quotas and their distinct named-role assignment counts.
 * The two queries retain their independent read scope; returned rows preserve the
 * quota query's order and the existing zero fallback for absent quantities/counts.
 * Prepared normalized readers request complete actual item-scoped offers and reject
 * foreign-plan roles; omitted complete mode preserves the existing legacy filter. */
export async function getActivitySlotRoles(planId: string, window?: Pick<CivilDateWindow, 'startDate' | 'endDate'>,
    manager: EntityManager = AppDataSource.manager, requireComplete = false) {

    // Avoid TypeORM's DISTINCT subquery on MySQL/MariaDB that can mis-alias primary keys
    // when using Repository.find with nested relations. Use an explicit QueryBuilder instead.
    const qb = manager.getRepository(ActivitySlotRole)
        .createQueryBuilder('sr')
        .innerJoinAndSelect('sr.item', 'slot');

    // Complete projections retain a dangling offered-role row so source validation can refuse it.
    // Existing legacy callers retain their inner join and established filtered result.
    if (requireComplete) qb.leftJoinAndSelect('sr.role', 'role');
    else qb.innerJoinAndSelect('sr.role', 'role');
    qb.innerJoin('slot.entity', 'plan')
        .where({item: {entity: preparedRootReference(planId)}, ...(!requireComplete ? {role: {entity: preparedRootReference(planId)}} : {})});

    if (window) qb.andWhere({item: {day: Between(window.startDate, window.endDate)}});
    const slotRoles = await qb.getMany();

    // A complete normalized projection must refuse actual foreign-role evidence, not hide it through a filter.
    // Legacy callers retain their established selection; this adds no Profile qualification or query.
    if (requireComplete && slotRoles.some(row => !row.role || !sameUuid(row.role.entityId, planId))) throw new RootIdentityScopeError();

    // Count distinct assignments per slot/nondefault role separately from quota
    // rows, so repeated role links do not multiply a slot's displayed occupancy.
    const assignmentQuery = manager
        .getRepository(ActivityAssignmentRole)
        .createQueryBuilder('assignmentRole')
        .innerJoin('assignmentRole.assignment', 'assignment')
        .innerJoin('assignment.item', 'slot')
        .innerJoin('assignmentRole.role', 'assignedRole')
        .where({assignment: {entity: preparedRootReference(planId), item: {entity: preparedRootReference(planId)}},
            role: {entity: preparedRootReference(planId), isDefault: Equal(false)}})
        .select('slot.id', 'slotId')
        .addSelect('assignedRole.id', 'roleId')
        .addSelect('COUNT(DISTINCT assignment.id)', 'assignedQty')
        .groupBy('slot.id')
        .addGroupBy('assignedRole.id');
    if (window) assignmentQuery.andWhere({assignment: {item: {day: Between(window.startDate, window.endDate)}}});
    const assignedRows: Array<ActivityAssignedQuantityRow> = await assignmentQuery.getRawMany();

    // MariaDB counts arrive as text. Key both identifiers before joining these
    // counts to the configured quota rows without loading assignment profiles.
    const assignedBySlotRole = new Map(
        assignedRows.map((row) => [`${uuidKey(row.slotId)}:${row.roleId}`, Number(row.assignedQty)]),
    );

    // Emit configured roles only, grouped by slot. Missing quota/count values
    // keep their established zero presentation without choosing capacity policy.
    const map: Record<string, ActivityRoleCapacityRow[]> = {};
    for (const sr of slotRoles) {
        const slotId = uuidKey(sr.item.id);
        if (!map[slotId]) map[slotId] = [];
        map[slotId].push({
            id: sr.role.id,
            name: sr.role.title,
            maxQty: sr.maxQty ?? 0,
            assignedQty: assignedBySlotRole.get(`${slotId}:${sr.role.id}`) ?? 0,
        });
    }
    return map;
}

/** Save the supplied role links with the existing initial quantity of one.
 * This persistence helper does not replace old links or decide role admission;
 * the caller owns the operation's surrounding authorization and validation. */
export async function addActivitySlotRoles(slotId: string, roles: number[], manager: EntityManager = AppDataSource.manager) {

    // Materialize only this slot's supplied role relationships before saving.
    const repo = manager.getRepository(ActivitySlotRole);
    const entries = roles.map((roleId) =>
        repo.create({item: {id: canonicalUuid(slotId)}, role: {id: roleId}, maxQty: 1})
    );
    await repo.save(entries);
}

/** Replace this slot's selected role links on the supplied transaction or its existing default transaction; callers own plan-role admission.
 * Retained mappings keep their identity and quota, an empty selection removes all
 * mappings, and new links start with the existing quantity of one. */
export async function updateActivitySlotRoles(slotId: string, roles: number[], manager?: EntityManager): Promise<void> {

    /** Compare related role identities for both sides of the replacement on one selected manager. */
    async function replaceRoles(selectedManager: EntityManager): Promise<void> {
        const repo = selectedManager.getRepository(ActivitySlotRole);

        // Read this slot's current mapping rows and related role IDs before
        // calculating either side of the existing replacement operation.
        const currentRoles = await repo.find({

            // The normal mapping read includes the role foreign key required by
            // @RelationId. A partial relation selection omits that identity.
            where: {item: {id: slotId}},
        });

        // The submitted identities name plan roles, never slot-role mapping rows.
        // In particular, an empty selected set deliberately removes every link.
        const selectedRoleIds = new Set(roles);
        const currentRoleIds = new Set(currentRoles.map(row => row.roleId));
        const toDelete = currentRoles.filter(row => !selectedRoleIds.has(row.roleId));
        const toCreate = [...selectedRoleIds].filter(id => !currentRoleIds.has(id));

        // Remove selected mapping rows before creating missing role links on
        // the same manager, retaining the operation's original write order.
        if (toDelete.length > 0) {
            await repo.remove(toDelete);
        }

        // Each new relationship retains its initial quota. Saving the batch
        // completes this transaction without changing existing retained quotas.
        const newRoles: ActivitySlotRole[] = [];
        for (const roleId of toCreate) {
            newRoles.push(repo.create({item: {id: canonicalUuid(slotId)}, role: {id: roleId}, maxQty: 1}));
        }

        await repo.save(newRoles);
    }

    // Legacy callers retain their own transaction; an admitted atomic editor reuses its already held manager.
    if (manager) await replaceRoles(manager);
    else await AppDataSource.transaction(replaceRoles);
}

/** Delete one already selected role link without deciding whether its signup should survive. */
export async function deleteActivityAssignmentRole(manager: EntityManager, id: number): Promise<void> {
    await manager.getRepository(ActivityAssignmentRole).delete(id);
}
