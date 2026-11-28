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
 * Reads and replaces the saved Activity requirement configuration through explicit managers.
 * Bounded editor pages remain distinct from complete calculation inputs; active stay-duration reads
 * and replacement bounds retain history beyond shortened plans. Feature owners choose valid settings,
 * roles, overrides, admission and coordinating locks; this DBAL only maps their selected persistence work.
 */

import {ActivityRequirementScopeError} from '../../errors';
import type {PlanRequirementSettings, RequirementConfiguration, ActivityRequirementSource} from '../../../../../types/server/ActivityTypes';

import type {RequirementOverrideInput, RoleRequirementInput, StayRequirementInput, RequirementPageSection} from '../../../../../types/shared/ActivityRequirementTypes';
import type {
    EntityManager, ObjectLiteral, SelectQueryBuilder,
} from 'typeorm';
import {Between, LessThanOrEqual} from 'typeorm';
import {countInclusiveDays} from '../../../../../common/activity/requirements';
import {AppDataSource} from '../../dataSource';
import {ActivityPlan} from '../../entities/activity/ActivityPlan';
import {ActivityPlanRequirement} from '../../entities/activity/ActivityPlanRequirement';
import {ActivityPlanRequirementOverride} from '../../entities/activity/ActivityPlanRequirementOverride';
import {ActivityPlanStayRequirement} from '../../entities/activity/ActivityPlanStayRequirement';
import {canonicalUuid, sameUuid} from '../../../../../common/lib/uuid';
import {preparedRootReference} from '../EntityLifecycleService';


/** Check already-loaded role scope without resolving an optional general override role. */
function assertRequirementRole(row: ActivityRequirementSource): void {
    if (row.role && !sameUuid(row.entityId, row.role.entityId)) throw new ActivityRequirementScopeError();
}

/** Count and fetch one bounded SQL page without hydrating the complete saved collection. */
async function readRequirementRows<Row extends ObjectLiteral>(query: SelectQueryBuilder<Row>, requestedPage: number) {

    // Counts do not materialize rows. Clamp before applying the SQL offset so an
    // out-of-range request still returns the final existing page deterministically.
    const total = await query.getCount();
    const pages = Math.max(1, Math.ceil(total / 100));
    const page = Math.min(Math.max(1, requestedPage), pages);
    const rows = await query.skip((page - 1) * 100).take(100).getMany();
    return {rows, total, pages, page};
}

/** Read only the selected stored requirement collection; policy and editing rights remain feature-owned.
 * The caller supplies the actual physical plan key from its admitted Root. */
export async function getRequirementPage(planId: string, section: RequirementPageSection, requestedPage: number,
    manager: EntityManager = AppDataSource.manager) {
    const empty = {roleRequirements: [] as ActivityPlanRequirement[], stayRequirements: [] as ActivityPlanStayRequirement[],
        overrides: [] as ActivityPlanRequirementOverride[]};

    // Each branch chooses its actual relation projection, preserving the saved
    // row identities/names while the common page owner bounds every SQL read.
    if (section === 'roles') {
        const query = manager.getRepository(ActivityPlanRequirement).createQueryBuilder('requirement')
            .leftJoinAndSelect('requirement.role', 'role').where({entity: preparedRootReference(planId)})
            .orderBy('requirement.id', 'ASC');
        const result = await readRequirementRows(query, requestedPage);
        for (const row of result.rows) assertRequirementRole(row);
        return {...empty, roleRequirements: result.rows, total: result.total, pages: result.pages, page: result.page};
    }
    if (section === 'overrides') {
        const query = manager.getRepository(ActivityPlanRequirementOverride).createQueryBuilder('requirement')
            .leftJoinAndSelect('requirement.role', 'role').leftJoinAndSelect('requirement.profile', 'profile')
            .where({entity: preparedRootReference(planId)}).orderBy('requirement.id', 'ASC');
        const result = await readRequirementRows(query, requestedPage);
        for (const row of result.rows) {
            assertRequirementRole(row);
        }
        return {...empty, overrides: result.rows, total: result.total, pages: result.pages, page: result.page};
    }
    const query = manager.getRepository(ActivityPlanStayRequirement).createQueryBuilder('requirement')
        .where({entity: preparedRootReference(planId)}).orderBy('requirement.stay_days', 'ASC');
    const result = await readRequirementRows(query, requestedPage);
    return {...empty, stayRequirements: result.rows, total: result.total, pages: result.pages, page: result.page};
}

/** Load the selected plan settings and their stored requirement collections.
 * Reuse the caller's manager, preserve nullable absence and sort the copied stay
 * rows by duration without interpreting their required-shift policy. A nonpersonal
 * configuration read omits the override joins and returns no private rows.
 * The caller supplies the actual physical plan key; this operation does not resolve a request spelling. */
export async function getRequirementConfiguration(
    planId: string,
    manager: EntityManager = AppDataSource.manager,
    includeStayRequirements = true,
    includeOverrides = true,
): Promise<RequirementConfiguration | null> {

    // Hydrate the existing settings and role rows. Only the callers that consume private overrides join them.
    const planRepo = manager.getRepository(ActivityPlan);
    const query = planRepo.createQueryBuilder('plan').setFindOptions({
        where: {id: preparedRootReference(planId)},
        select: {
            id: true,
            assignmentMode: true,
            generalRequiredShifts: true,
            roundingMode: true,
            startDate: true,
            endDate: true,
            bindingDeadline: true,
            allowOverfillAfterFull: true,
            allowExternalAssignees: true,
            allowArrivalDayEvening: true,
            allowDepartureDayMorning: true
        },
        take: 1,
    })

        // Keep optional collections in LEFT JOIN conditions. Canonical FK equality preserves optional
        // requirements/overrides without requiring either collection or changing the settings projection.
        .leftJoinAndSelect('plan.activityPlanRequirements', 'requirements',
            'requirements.entity_id = plan.id')
        .leftJoinAndSelect('requirements.role', 'requirementRole');
    if (includeOverrides) query.leftJoinAndSelect('plan.activityPlanRequirementOverrides', 'overrides',
            'overrides.entity_id = plan.id')
        .leftJoinAndSelect('overrides.role', 'overrideRole')
        .leftJoinAndSelect('overrides.profile', 'profile');
    const plan = await query.getOne();

    // Absence remains a nullable DBAL result; the caller chooses its outcome.
    if (!plan) return null;
    for (const row of plan.activityPlanRequirements) assertRequirementRole(row);
    const overrides = includeOverrides ? plan.activityPlanRequirementOverrides : [];
    for (const row of overrides) assertRequirementRole(row);

    // Saved values outside a shortened range are retained historical inputs,
    // not part of its current configuration. Bound SQL before hydrating rows.
    const stayRequirements = includeStayRequirements
        ? await manager.getRepository(ActivityPlanStayRequirement).find({
            where: {entity: preparedRootReference(plan.id), stayDays: Between(1, countInclusiveDays(plan.startDate, plan.endDate))},
            order: {stayDays: 'ASC'},
        }) : [];

    return {
        plan,
        roleRequirements: plan.activityPlanRequirements,
        overrides,
        stayRequirements,
    };
}

/** Replace all stored role requirements in this helper's standalone transaction.
 * An empty supplied collection clears the plan's rows; validation belongs to the
 * calling feature and no additional locks or business defaults are introduced here. */
export async function replaceRoleRequirements(planId: string, requirements: RoleRequirementInput[]): Promise<void> {

    // Admit the scope before clearing its collection, even for an empty replacement.
    planId = canonicalUuid(planId);

    /** Delete and recreate only this plan's role requirement rows atomically. */
    await AppDataSource.transaction(async (manager) => {

        // Clear the old set first, including the deliberate empty-set operation.
        const repo = manager.getRepository(ActivityPlanRequirement);
        await repo.delete({entity: preparedRootReference(planId)});

        if (!requirements.length) return;

        // Preserve the feature-supplied role IDs and required-shift values.
        const rows = requirements.map((req) =>
            repo.create({
                entity: {id: planId},
                role: {id: req.roleId},
                requiredShifts: req.requiredShifts,
            })
        );
        await repo.save(rows);
    });
}

/** Replace the plan's stored participant/role override rows atomically.
 * Preserve submitted row IDs and existing nullable role/profile mapping; caller
 * validation and the separately scoped requirement workflow remain unchanged. */
export async function replaceRequirementOverrides(planId: string, overrides: RequirementOverrideInput[]): Promise<void> {

    // Capture every supplied Profile UUID before DELETE so failed admission cannot
    // leave partial replacement work on an enclosing caller-owned manager.
    planId = canonicalUuid(planId);
    overrides = overrides.map(override => ({...override, profileId: canonicalUuid(override.profileId)}));

    /** Clear and recreate only the selected plan's override collection. */
    await AppDataSource.transaction(async (manager) => {

        // Empty input intentionally commits the deletion without creating rows.
        const repo = manager.getRepository(ActivityPlanRequirementOverride);
        await repo.delete({entity: {id: planId}});

        if (!overrides.length) return;

        // Materialize the same validated row identities and relationship values.
        const rows = overrides.map((override) =>
            repo.create({
                id: override.id,
                entity: {id: planId},
                role: override.roleId ? {id: override.roleId} : undefined,
                profile: {id: canonicalUuid(override.profileId)},
                requiredShifts: override.requiredShifts,
            })
        );

        await repo.save(rows);
    });
}

/** Replace the feature-selected active configuration on its manager or the existing
 * standalone transaction, retaining omitted settings and out-of-range stay history.
 * Undefined overrides leave that collection untouched. An empty array clears it. */
export async function replaceRequirements(
    planId: string,
    roleRequirements: RoleRequirementInput[],
    overrides: RequirementOverrideInput[] | undefined,
    planSettings?: PlanRequirementSettings,
    stayRequirements: StayRequirementInput[] = [],
    manager?: EntityManager,
    stayReplacementThrough?: number,
): Promise<void> {

    // Admit the entire finite UUID scope before any collection is cleared. Numeric
    // role/override IDs and saved settings retain their existing representation.
    planId = canonicalUuid(planId);
    overrides = overrides?.map(override => ({...override, profileId: canonicalUuid(override.profileId)}));

    // The calling feature supplies validated, reconciled rows under its plan lock. This callback
    // only maps those rows to persistence and participates in that same transaction.

    /** Replace feature-validated requirement collections on this transaction.
     * Omitted settings remain stored; empty collections intentionally clear their previous rows. */
    async function persistRequirements(manager: EntityManager): Promise<void> {
        const roleRepo = manager.getRepository(ActivityPlanRequirement);
        const overrideRepo = manager.getRepository(ActivityPlanRequirementOverride);
        const stayRepo = manager.getRepository(ActivityPlanStayRequirement);
        const planRepo = manager.getRepository(ActivityPlan);

        // Omitted settings are deliberately excluded from the SQL patch. Validation and
        // defaults have already been decided by the calling feature; omission preserves storage.
        const planPatch: PlanRequirementSettings = {};

        if (planSettings?.assignmentMode !== undefined) {
            planPatch.assignmentMode = planSettings.assignmentMode;
        }
        if (planSettings?.generalRequiredShifts !== undefined) {
            planPatch.generalRequiredShifts = planSettings.generalRequiredShifts;
        }
        if (planSettings?.roundingMode !== undefined) {
            planPatch.roundingMode = planSettings.roundingMode;
        }
        if (planSettings?.bindingDeadline !== undefined) {
            planPatch.bindingDeadline = planSettings.bindingDeadline;
        }
        if (planSettings?.allowOverfillAfterFull !== undefined) {
            planPatch.allowOverfillAfterFull = planSettings.allowOverfillAfterFull;
        }
        if (planSettings?.allowExternalAssignees !== undefined) {
            planPatch.allowExternalAssignees = planSettings.allowExternalAssignees;
        }
        if (planSettings?.allowArrivalDayEvening !== undefined) {
            planPatch.allowArrivalDayEvening = planSettings.allowArrivalDayEvening;
        }
        if (planSettings?.allowDepartureDayMorning !== undefined) {
            planPatch.allowDepartureDayMorning = planSettings.allowDepartureDayMorning;
        }

        // Replace active inputs in their existing sequential order. An explicit
        // duration boundary retains values outside a shortened saved plan; the
        // feature supplied that boundary while holding its operation lock.
        await roleRepo.delete({entity: {id: planId}});
        if (overrides !== undefined) await overrideRepo.delete({entity: {id: planId}});
        await stayRepo.delete({entity: {id: planId},
            ...(stayReplacementThrough === undefined ? {} : {stayDays: LessThanOrEqual(stayReplacementThrough)})});

        if (Object.keys(planPatch).length) {
            await planRepo.update({id: planId}, planPatch);
        }

        // Empty active sets retain their deletion, while saved durations outside
        // the supplied replacement scope remain available for a later expansion.
        if (roleRequirements.length) {
            const roleRows = roleRequirements.map((req) =>
                roleRepo.create({
                    entity: {id: planId},
                    role: {id: req.roleId},
                    requiredShifts: req.requiredShifts,
                })
            );
            await roleRepo.save(roleRows);
        }

        if (overrides?.length) {
            const overrideRows = overrides.map((override) =>
                overrideRepo.create({
                    id: override.id,
                    entity: {id: planId},
                    role: override.roleId ? {id: override.roleId} : undefined,
                    profile: {id: canonicalUuid(override.profileId)},
                    requiredShifts: override.requiredShifts,
                })
            );
            await overrideRepo.save(overrideRows);
        }

        if (stayRequirements.length) {
            const stayRows = stayRequirements.map((requirement) =>
                stayRepo.create({
                    entity: {id: planId},
                    stayDays: requirement.stayDays,
                    requiredShifts: requirement.requiredShifts,
                })
            );
            await stayRepo.save(stayRows);
        }
    }
    if (manager) await persistRequirements(manager);
    else await AppDataSource.transaction(persistRequirements);
}
