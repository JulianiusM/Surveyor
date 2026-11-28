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
 * Maps titled shared-text fields shown and edited within an Activity plan.
 * Field identity and title describe structure, while nullable text stores content; those parts have
 * separate feature permission checks. This owner supplies persistence metadata, not editor admission.
 */

import type {ParentEntityRelation} from '../../../../../types/server/EntityTypes';

import {Column, Entity, JoinColumn, ManyToOne, RelationId} from 'typeorm';

import {UuidEntityItem} from '../abstract/tracking';
import {ActivityPlan} from './ActivityPlan';

/**
 * Stores a UUID titled field with optional text and one actual Activity-plan foreign key.
 * Removing the plan cascades its fields. Empty text and absent stored text are interpreted by the
 * reading/presentation owners without creating a second shared-text store.
 */
@Entity("activity_plan_text_fields", {schema: "surveyor"})
export class ActivityPlanTextField extends UuidEntityItem implements ParentEntityRelation {
    @Column("text", {name: "text", nullable: true})
    text?: string | null;

    @RelationId((a: ActivityPlanTextField) => a.entity)
    entityId!: string;

    @ManyToOne(
        () => ActivityPlan,
        {onDelete: "CASCADE", onUpdate: "CASCADE"}
    )
    @JoinColumn([{name: "entity_id", referencedColumnName: "id"}])
    entity!: ActivityPlan;
}
