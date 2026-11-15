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
 * Maps one Profile's saved answers used by Survey ballot replacement and named results.
 * The API-authored answer vocabulary supplies persisted enum values with the historical storage order.
 * Survey operations validate combination containment and perform their existing replacement sequence.
 */

import {Column, Entity, JoinColumn, ManyToOne, RelationId,} from 'typeorm';
import type {SurveyAnswer} from '../../../../../types/shared/SurveyTypes';
import {DefaultNumericEntityItemAssignment} from '../abstract/resources';
import {Survey} from './Survey';
import {SurveyCombination} from './SurveyCombination';
import {surveyAnswerGroups} from '../../../../../common/generated/domainChoices';

/**
 * Stores a numeric Profile assignment with a numeric combination key and UUID Survey key.
 * Both foreign keys cascade deletion and updates; the saved answer defaults to no.
 * An absent/null answer remains a distinct operation-level concern rather than a newly invented vote.
 */
@Entity("survey_responses", {schema: "surveyor"})
export class SurveyResponse extends DefaultNumericEntityItemAssignment<number> {
    @Column("simple-enum", {
        name: "answer",
        enum: surveyAnswerGroups.storage,
        default: "no",
    })
    answer!: SurveyAnswer;

    @RelationId((a: SurveyResponse) => a.item)
    itemId!: number;

    @ManyToOne(
        () => SurveyCombination,
        {onDelete: "CASCADE", onUpdate: "CASCADE"}
    )
    @JoinColumn([{name: "item_id", referencedColumnName: "id"}])
    item!: SurveyCombination;

    @RelationId((a: SurveyResponse) => a.entity)
    entityId!: string;

    @ManyToOne(
        () => Survey,
        {onDelete: "CASCADE", onUpdate: "CASCADE"}
    )
    @JoinColumn([{name: "entity_id", referencedColumnName: "id"}])
    entity!: Survey;
}
