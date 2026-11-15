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
 * Maps Activity role-specific required-shift inputs used by saved requirement analysis and editing.
 * The plan/role pair selects one configured count; participant overrides and stay-duration rules have
 * separate owners. Calculations resolve precedence and feature operations validate the submitted scope.
 */

import type {ParentEntityRelation} from '../../../../../types/server/EntityTypes';

import {Column, Entity, Index, JoinColumn, ManyToOne, RelationId} from 'typeorm';

import {NumericBase} from '../abstract/tracking';
import {ActivityPlan} from './ActivityPlan';
import {ActivityRole} from './ActivityRole';

/**
 * Stores one numeric required-shift count, unique for the actual plan and role pair.
 * Both relations cascade so removing a plan or role removes its meaningless requirement input.
 * The mapping does not combine multiple roles or recalculate anyone's saved assignments.
 */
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
