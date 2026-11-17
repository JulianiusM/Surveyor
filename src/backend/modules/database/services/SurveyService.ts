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
 * Owns Survey root, recurring-choice and response persistence for the standalone ballot feature.
 * Callers supply admitted identities and interpret missing rows; this DBAL returns raw ORM/grouped sources,
 * owns the existing root/child creation transaction and exposes the current-row lock for property updates.
 * Response replacement deliberately remains separate delete/save calls. No administrator policy, HTTP error,
 * output disclosure or disk-file lifecycle is decided here, and historical Survey participation is response-based.
 */

import type {BasePicked, GroupedResponses, SurveyLockAction, MonthlySurveyDate} from '../../../../types/server/SurveyServerTypes';
import type {EntityManager} from 'typeorm';
import type {BasicEntityPropertyPatch} from '../../../../types/server/EntityTypes';
import type {SurveyAnswer, WeekDay, WeekInMonth} from '../../../../types/shared/SurveyTypes';
import {canonicalUuid, uuidKey} from '../../../../common/lib/uuid';
import {generateUniqueId} from '../../lib/identity/generation';

import {AppDataSource} from '../dataSource';
import {Survey} from '../entities/surveys/Survey';
import {SurveyCombination} from '../entities/surveys/SurveyCombination';
import {SurveyResponse} from '../entities/surveys/SurveyResponse';
import {preparedRootReference} from './EntityLifecycleService';

/**
 * Read the selected Survey root using the supplied manager or default datasource manager.
 * Resolve its key through the shared prepared-root reference and return the ORM row or null.
 * No Profile, ballot or owner admission is performed here; lookup failures propagate to the calling feature.
 */
export async function getSurveyById(id: string, manager: EntityManager = AppDataSource.manager) {
    return await manager.getRepository(Survey).findOne({where: {id: preparedRootReference(id)}});
}

/**
 * Read the selected Survey's structural recurring combinations on the caller's manager.
 * Return ORM rows in the database's weekday/occurrence order without loading respondents or Profile records.
 * The caller owns source admission and interpretation of an empty result; this read changes no choices or ballot.
 */
export async function getCombinationsBySurveyId(surveyId: string, manager: EntityManager = AppDataSource.manager) {
    return await manager.getRepository(SurveyCombination).find({
        where: {entity: {id: surveyId}},
        order: {weekday: 'ASC', nthWeek: 'ASC'},
    });
}

/**
 * Insert one generated standalone Survey and its supplied recurring combinations in one owned transaction.
 * Use the supplied owner/title/description/header values, create root before child rows and return its generated UUID.
 * Native insertion failure rolls back that transaction; this DBAL operation neither admits the actor nor copies response rows.
 */
export async function createSurveyTx(ownerId: string, title: string, desc: string, combinations: MonthlySurveyDate[], headerImg?: string | null,): Promise<string> {
    return await AppDataSource.transaction(

        /** Insert the new root first, then materialize combinations without carrying response rows from another survey. */
        async (manager) => {
            const surveyId = uuidKey(generateUniqueId());

            // Child combinations refer to this generated identity only after the
            // root has been inserted; a later failure rolls both sets back together.

            const survey: Survey = manager.create(Survey, {
                id: surveyId,
                owner: {id: canonicalUuid(ownerId)},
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

/**
 * Insert one recurring weekday/occurrence for the selected Survey using the existing generated item title.
 * Return its saved numeric combination ID and let native uniqueness/FK failures propagate.
 * The feature owns selection admission and translates an existing-choice rejection; this operation performs no racy precheck.
 */
export async function addCombination(surveyId: string, weekday: WeekDay, nthWeek: WeekInMonth) {
    const combo = AppDataSource.getRepository(SurveyCombination).create({
        entity: {id: canonicalUuid(surveyId)},
        title: `${nthWeek} ${weekday}`,
        weekday,
        nthWeek,
    });
    await AppDataSource.getRepository(SurveyCombination).save(combo);
    return combo.id;
}

/**
 * Read Survey roots whose stored owner relation matches the supplied Profile ID.
 * Return the ORM collection without loading ballots, deriving general administrator grants or filtering a presentation.
 * This discovery query is separate from response-based participation and performs no mutation.
 */
export async function getSurveysByProfileId(profileId: string) {
    return await AppDataSource.getRepository(Survey).find({
        where: {owner: {id: profileId}},
    });
}

/**
 * Execute the shared response-based participation query for the supplied Profile.
 * Return its matching Survey roots; an answer of any value can establish the relation.
 * This read selects no active actor or output fields, and the owning caller still admits disclosure.
 */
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

    // A response of any value still establishes participation through its canonical Profile/root FKs.
    return query
        .whereExists(manager.getRepository(SurveyResponse)
            .createQueryBuilder('resp')
            .where('resp.entity_id = survey.id')
            .andWhere('resp.profile_id = :userId', {userId: canonicalUuid(profileId)})
        );
}

/**
 * Delete the selected Survey root through the supplied manager or default manager.
 * Retain native FK/cascade behavior and propagate persistence failure.
 * The feature owns current-owner admission, permission-state composition and later header-file cleanup.
 */
export async function deleteSurvey(id: string, manager: EntityManager = AppDataSource.manager): Promise<void> {
    await manager.getRepository(Survey).delete({id: canonicalUuid(id)});
}

// Responses

/**
 * Save one answer for the supplied Survey, Profile and numeric combination through the existing repository.
 * A falsy answer retains the established No fallback; return only after that individual save completes.
 * The feature validates the full ballot first and owns delete/save ordering; this call adds no whole-ballot transaction.
 */
export async function saveResponse(surveyId: string, profileId: string, combinationId: number, answer: SurveyAnswer) {
    const response = AppDataSource.getRepository(SurveyResponse).create({
        entity: {id: canonicalUuid(surveyId)},
        profile: {id: canonicalUuid(profileId)},
        item: {id: combinationId},
        answer: answer || 'no',
    });
    await AppDataSource.getRepository(SurveyResponse).save(response);
}

/**
 * Delete only the supplied Profile's response rows within the selected Survey.
 * Keep that scoped repository operation separate from later replacement saves, preserving native failure behavior.
 * This mechanical deletion does not authorize ballot changes or remove other Profiles' answers.
 */
export async function deleteResponsesByProfileId(profileId: string, surveyId: string) {
    await AppDataSource.getRepository(SurveyResponse).delete({
        profile: {id: canonicalUuid(profileId)},
        entity: {id: canonicalUuid(surveyId)},
    });
}

/**
 * Read the supplied Profile's saved responses ordered by combination ID.
 * Return raw response rows without grouping names, restricting to one Survey or admitting respondent disclosure.
 * The caller supplies the appropriate discovery/presentation scope and handles query failure.
 */
export async function getResponsesByProfileId(profileId: string) {
    return await AppDataSource.getRepository(SurveyResponse).find({
        where: {profile: {id: profileId}},
        order: {item: {id: 'ASC'}},
    });
}

/**
 * Read one Survey's response/Profile/combination relations and project saved answer identities and names.
 * Group projected rows by Profile ID in repository encounter order; no additional sort is imposed on those buckets.
 * Return the private grouped source for an admitted caller, without selecting current-user answers or deciding output permission.
 */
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

/**
 * Persist the selected Survey's supplied image reference through its existing repository update.
 * Null/undefined keep their native update semantics; this operation neither validates bytes nor removes disk files.
 * The image-swap and feature owners retain admission, prior-reference selection and best-effort cleanup.
 */
export async function updateHeaderImage(surveyId: string, headerImg?: string | null) {
    await AppDataSource.getRepository(Survey).update(canonicalUuid(surveyId), {headerImg});
}

/**
 * Own one READ COMMITTED transaction and retain the selected Survey row's write lock when it exists.
 * Invoke action on that same manager with its nullable current row and return the callback result after transaction completion.
 * The feature decides absence/ownership and may reject; DBAL performs no HTTP/UI policy or response preparation itself.
 */
export async function withSurveyLock<T>(id: string, action: SurveyLockAction<T>): Promise<T> {

    /** Read the nullable current row under this transaction's lock before invoking feature-owned decisions on the same manager. */
    async function readLocked(manager: EntityManager): Promise<T> {
        const current = await manager.getRepository(Survey).findOne({where: {id: preparedRootReference(id)}, lock: {mode: 'pessimistic_write'}});
        return action(manager, current);
    }
    return AppDataSource.transaction('READ COMMITTED', readLocked);
}

/**
 * Persist the feature-admitted sparse root-property patch on its supplied transaction manager.
 * Execute one update for the selected Survey and propagate the native result failure.
 * Field admission, current ownership and missing-root decisions remain with the feature under its existing lock.
 */
export async function updateSurveyProperties(id: string, patch: BasicEntityPropertyPatch, manager: EntityManager): Promise<void> {
    await manager.getRepository(Survey).update(canonicalUuid(id), patch);
}
