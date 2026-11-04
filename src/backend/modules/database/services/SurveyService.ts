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

import type {EntityManager} from 'typeorm';
import type {BasicEntityPropertyPatch} from '../../../../types/EntityPropertyTypes';
import type {BasePicked, GroupedResponses, SurveyAnswer, WeekDay, WeekInMonth} from '../../../../types/SurveyTypes';
import {generateUniqueId, UUID_IDENTITY_PATTERN, uuidKey} from '../../lib/util';
import {sqlIdentityEqual} from '../utils/textComparison';
import {profileReferencePredicate} from './UserService';
import {AppDataSource} from '../dataSource';
import {Survey} from '../entities/surveys/Survey';
import {SurveyCombination} from '../entities/surveys/SurveyCombination';
import {SurveyResponse} from '../entities/surveys/SurveyResponse';
import {assertRootIdentityVacant, lockResolvedRootIdentity, resolveRootIdentityIds} from './EntityLifecycleService';

// Surveys

export async function getSurveyById(id: string, manager: EntityManager = AppDataSource.manager) {
    const [physical] = await resolveRootIdentityIds(manager, 'survey', [id]);
    return physical ? manager.getRepository(Survey).findOne({where: {id: physical}}) : null;
}

export async function getCombinationsBySurveyId(surveyId: string) {
    return await AppDataSource.getRepository(SurveyCombination).find({
        where: {entity: {id: surveyId}},
        order: {weekday: 'ASC', nthWeek: 'ASC'},
    });
}

/** Persist one generated Survey root and its selected combination rows in the same transaction. */
export async function createSurveyTx(ownerId: string, title: string, desc: string, combinations: {
    weekday: WeekDay,
    week: WeekInMonth,
}[], headerImg?: string | null,): Promise<string> {
    return await AppDataSource.transaction(
        /** Insert the new root first, then materialize combinations without carrying response rows from another survey. */
        async (manager) => {
            const surveyId = uuidKey(generateUniqueId());

            // Child combinations refer to this generated identity only after the
            // root has been inserted; a later failure rolls both sets back together.
            await assertRootIdentityVacant(manager, 'survey', surveyId);
            const survey: Survey = manager.create(Survey, {
                id: surveyId,
                owner: {id: ownerId},
                title,
                description: desc,
                headerImg,
            });
            await manager.getRepository(Survey).insert(survey);

            const plainCombos = combinations.map(c => ({
                entity: {id: surveyId},
                // Survey combinations inherit the generic item title column; keep it deterministic
                // so form-created surveys persist with the same production entity shape as other item lists.
                title: `${c.week} ${c.weekday}`,
                weekday: c.weekday,
                nthWeek: c.week,
            }));

            // Preserve input order and the ORM's empty-array behavior when there
            // are no selected combinations; IDs remain database-generated numeric values.
            const comboEntities = manager.create(SurveyCombination, plainCombos);

            await manager.save(comboEntities);
            return surveyId;
        });
}

export async function addCombination(surveyId: string, weekday: WeekDay, nthWeek: WeekInMonth) {
    const combo = AppDataSource.getRepository(SurveyCombination).create({
        entity: {id: surveyId},
        title: `${nthWeek} ${weekday}`,
        weekday,
        nthWeek,
    });
    await AppDataSource.getRepository(SurveyCombination).save(combo);
    return combo.id;
}

export async function getSurveysByProfileId(profileId: string) {
    return await AppDataSource.getRepository(Survey).find({
        where: {owner: {id: profileId}},
    });
}

export async function getSurveysByParticipant(profileId: string) {
    return getSurveyParticipationQuery(profileId).getMany();
}

/**
 * Any stored response establishes participation, regardless of the selected answer.
 * Reuse this predicate for overview discovery and transaction-scoped visibility writes.
 * General administration ACLs do not apply to surveys; their owner/response model
 * remains distinct from the other entity types.
 */
export function getSurveyParticipationQuery(profileId: string, manager: EntityManager = AppDataSource.manager) {
    const query = manager.getRepository(Survey).createQueryBuilder('survey');
    if (!profileId) return query.where('0');
    // A response of any value still establishes participation, but only through
    // the actual Profile/root identities, never a collation-expanded alias.
    return query
        .whereExists(manager.getRepository(SurveyResponse)
            .createQueryBuilder('resp')
            .where(sqlIdentityEqual('resp.entity_id', 'survey.id', ':localParticipationUuidPattern'))
            .andWhere(profileReferencePredicate(manager, 'resp.profile_id', ':userId', ':localParticipationUuidPattern'), {userId: profileId})
            .setParameter('localParticipationUuidPattern', UUID_IDENTITY_PATTERN)
        );
}

/** Delete the selected Survey on the feature operation's manager. */
export async function deleteSurvey(id: string, manager: EntityManager = AppDataSource.manager): Promise<void> {
    await manager.getRepository(Survey).delete({id});
}

// Responses

export async function saveResponse(surveyId: string, profileId: string, combinationId: number, answer: SurveyAnswer) {
    const response = AppDataSource.getRepository(SurveyResponse).create({
        entity: {id: surveyId},
        profile: {id: profileId},
        item: {id: combinationId},
        answer: answer || 'no',
    });
    await AppDataSource.getRepository(SurveyResponse).save(response);
}

export async function deleteResponsesByProfileId(profileId: string, surveyId: string) {
    await AppDataSource.getRepository(SurveyResponse).delete({
        profile: {id: profileId},
        entity: {id: surveyId},
    });
}

export async function getResponsesByProfileId(profileId: string) {
    return await AppDataSource.getRepository(SurveyResponse).find({
        where: {profile: {id: profileId}},
        order: {item: {id: 'ASC'}},
    });
}

/** Read this Survey's response/profile/combination rows and group the existing response projection by profile ID. */
export async function getResponsesSorted(surveyId: string): Promise<GroupedResponses> {
    const repo = AppDataSource.getRepository(SurveyResponse);

    // Hydrate exactly the saved profile and combination relations for this Survey.
    const responses = await repo.find({
        where: {entity: {id: surveyId}},
        relations: {profile: true, item: true},
    });

    // Keep each response's saved identity and answer with its loaded profile
    // name and numeric combination ID before building profile buckets.
    const combined: Array<BasePicked> = [];

    for (const r of responses) {
        const item: BasePicked = {
            id: r.id,
            answer: r.answer,
            combinationId: r.item.id,
            profileId: r.profile.id,
            name: r.profile.name,
        };
        combined.push(item);
    }

    // Group into buckets
    return combined.reduce<GroupedResponses>((acc, item) => {
        const key: string = item.profileId;
        acc[key] ??= [];
        acc[key].push(item);
        return acc;
    }, {});
}

export async function updateHeaderImage(surveyId: string, headerImg?: string | null) {
    await AppDataSource.getRepository(Survey).update(surveyId, {headerImg});
}

/** Lock the survey for a controller-owned property operation; absence is returned without UI policy. */
export async function withSurveyLock<T>(id: string, action: (manager: EntityManager, current: Survey | null) => Promise<T>): Promise<T> {
    async function readLocked(manager: EntityManager): Promise<T> {
        // This existing RC entry may prepare the physical spelling before its
        // current PK lock; the caller still owns absence, ownership and the patch.
        const physical = await lockResolvedRootIdentity(manager, {type: 'survey', id});
        const current = physical ? await manager.getRepository(Survey)
            .findOne({where: {id: physical}, lock: {mode: 'pessimistic_write'}}) : null;
        return action(manager, current);
    }
    return AppDataSource.transaction('READ COMMITTED', readLocked);
}

/** One statement persists the controller-approved patch inside its existing transaction. */
export async function updateSurveyProperties(id: string, patch: BasicEntityPropertyPatch, manager: EntityManager): Promise<void> {
    await manager.getRepository(Survey).update(id, patch);
}
