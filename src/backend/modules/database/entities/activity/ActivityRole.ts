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
 * Maps the named roles configured for an Activity plan and used by offers, assignments and requirements.
 * A role's title/description and reserved-default marker are configuration, distinct from slot quotas
 * or a participant holding that role. Activity operations own creation, naming and assignment rules.
 */

import type {ParentEntityRelation} from '../../../../../types/server/EntityTypes';

import {Column, Entity, JoinColumn, ManyToOne, RelationId, Unique,} from 'typeorm';

import {NumericDescriptionEntityItem} from '../abstract/tracking';
import {ActivityPlan} from './ActivityPlan';

/**
 * Stores a numeric described role unique by title within its actual plan.
 * The plan relation cascades deletion and updates; dependent offered/assigned-role mappings define
 * their own role-deletion cascades. isDefault marks the existing reserved role rather than authority.
 */
@Unique("act_roles_name_plan", ["title", "entity"])
@Entity("activity_roles", {schema: "surveyor"})
export class ActivityRole extends NumericDescriptionEntityItem implements ParentEntityRelation {
    @Column("tinyint", {
        name: "is_default",
        default: 0
    })
    isDefault: boolean;

    @RelationId((a: ActivityRole) => a.entity)
    entityId!: string;

    @ManyToOne(
        () => ActivityPlan,
        {onDelete: "CASCADE", onUpdate: "CASCADE"}
    )
    @JoinColumn([{name: "entity_id", referencedColumnName: "id"}])
    entity!: ActivityPlan;
}
