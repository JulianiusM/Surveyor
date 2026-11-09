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

/** Persist a required-shift count for one actual Activity plan/role pair.
 * Plan and role lifetimes cascade this input; workload calculation and permission checks remain outside the entity mapping. */

import type {ParentEntityRelation} from '../../../../../types/EntityTypes';

import {Column, Entity, Index, JoinColumn, ManyToOne, RelationId} from 'typeorm';

import {NumericBase} from '../abstract/NumericBase';
import {ActivityPlan} from './ActivityPlan';
import {ActivityRole} from './ActivityRole';

@Entity("activity_plan_requirements", {schema: "surveyor"})
@Index("uk_plan_role", ["entity", "role"], {unique: true})
export class ActivityPlanRequirement extends NumericBase implements ParentEntityRelation {
    @Column("smallint", {name: "required_shifts"})
    requiredShifts!: number;

    @RelationId((a: ActivityPlanRequirement) => a.role)
    roleId!: number;

    @ManyToOne(() => ActivityRole, {

        // A role-specific requirement has no meaning after its role is removed.
        onDelete: "CASCADE",
        onUpdate: "CASCADE",
    })
    @JoinColumn([{name: "role_id", referencedColumnName: "id"}])
    role!: ActivityRole;

    @RelationId((a: ActivityPlanRequirement) => a.entity)
    entityId!: string;

    @ManyToOne(
        () => ActivityPlan,
        {onDelete: "CASCADE", onUpdate: "CASCADE"}
    )
    @JoinColumn([{name: "entity_id", referencedColumnName: "id"}])
    entity!: ActivityPlan;
}
