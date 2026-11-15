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
 * Maps personal Activity requirement exceptions used by requirement administration and workload analysis.
 * An override identifies a Profile and plan, with an optional role distinguishing a general personal
 * exception from a role-qualified one. The common requirement engine decides which matching input wins.
 */

import type {ParentEntityRelation} from '../../../../../types/server/EntityTypes';

import {Column, Entity, Index, JoinColumn, ManyToOne, RelationId,} from 'typeorm';
import {NumericProfileBase} from '../abstract/profiles';

import {ActivityPlan} from './ActivityPlan';
import {ActivityRole} from './ActivityRole';

/**
 * Stores a numeric Profile-owned override with the saved count and actual plan relation.
 * A null role remains a general exception; deleting a role cascades only rows referencing that role.
 * Profile and plan deletion retain their existing cascades rather than detaching an anonymous override.
 */
@Entity("activity_plan_requirement_overrides", {schema: "surveyor"})
@Index("uk_plan_participant_role", ["entity", "profile", "role"], {unique: true})
export class ActivityPlanRequirementOverride extends NumericProfileBase implements ParentEntityRelation {
    @Column("smallint", {name: "required_shifts"})
    requiredShifts!: number;

    @RelationId((a: ActivityPlanRequirementOverride) => a.entity)
    entityId!: string;

    @ManyToOne(
        () => ActivityPlan,
        {onDelete: "CASCADE", onUpdate: "CASCADE"}
    )
    @JoinColumn([{name: "entity_id", referencedColumnName: "id"}])
    entity!: ActivityPlan;

    @RelationId((override: ActivityPlanRequirementOverride) => override.role)
    roleId?: number | null;

    @ManyToOne(() => ActivityRole, {

        // Remove only role-specific overrides when that role is removed.
        onDelete: "CASCADE",
        onUpdate: "CASCADE",
        nullable: true,
    })
    @JoinColumn([{name: "role_id", referencedColumnName: "id"}])
    role?: ActivityRole | null;
}
