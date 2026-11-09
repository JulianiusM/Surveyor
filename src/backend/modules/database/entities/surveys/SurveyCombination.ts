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

/** Persist one Survey's unique weekday/week-of-month choice and its response relation.
 * Shared generated date-choice vocabularies define accepted values; the Survey feature owns voting and interpretation. */

import {Column, Entity, Index, JoinColumn, ManyToOne, OneToMany, RelationId,} from 'typeorm';
import type {WeekDay, WeekInMonth} from '../../../../../types/SurveyTypes';
import {NumericDefaultEntityItem} from '../abstract/NumericDefaultEntityItem';
import {Survey} from './Survey';
import {SurveyResponse} from './SurveyResponse';
import {surveyWeekdays, surveyOccurrences} from '../../../../../common/generated/domainChoices';

@Index("combinations_single_entry", ["weekday", "entity", "nthWeek"], {
    unique: true,
})
@Entity("survey_combinations", {schema: "surveyor"})
export class SurveyCombination extends NumericDefaultEntityItem {
    @Column("simple-enum", {
        name: "WEEKDAY",
        enum: surveyWeekdays,
    })
    weekday: WeekDay;

    @Column("simple-enum", {name: "nth_week", enum: surveyOccurrences})
    nthWeek: WeekInMonth;

    @OneToMany(
        () => SurveyResponse,
        (surveyResponses) => surveyResponses.item
    )
    assignments!: SurveyResponse[];

    @RelationId((a: SurveyCombination) => a.entity)
    entityId!: string;

    @ManyToOne(
        () => Survey,
        {onDelete: "CASCADE", onUpdate: "CASCADE"}
    )
    @JoinColumn([{name: "entity_id", referencedColumnName: "id"}])
    entity!: Survey;
}
