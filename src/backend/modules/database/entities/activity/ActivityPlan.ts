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
 * Maps the Activity-plan root used by schedule viewing, participant assignment and requirements management.
 * Dates, attendance switches and requirement settings are persisted alongside slots, roles, shared text
 * and recommendation collections. An optional Event relation supplies linked context. Activity feature
 * operations own admission, calculation and relinking decisions; DBAL services supply their queries,
 * transactions and persistence.
 */

import type {ActivityAssignmentMode, RoundingMode} from '../../../../../types/shared/ActivityRequirementTypes';
import {Column, Entity, Index, JoinColumn, ManyToOne, OneToMany, RelationId,} from 'typeorm';

import {DefaultEntity} from '../abstract/resources';
import {Event} from '../event/Event';
import {ActivityAssignment} from './ActivityAssignment';
import {ActivityAssignmentRecommendation} from './ActivityAssignmentRecommendation';
import {ActivityPlanRequirement} from './ActivityPlanRequirement';
import {ActivityPlanRequirementOverride} from './ActivityPlanRequirementOverride';
import {ActivityPlanStayRequirement} from './ActivityPlanStayRequirement';
import {ActivityPlanTextField} from './ActivityPlanTextField';
import {ActivityRole} from './ActivityRole';
import {ActivitySlot} from './ActivitySlot';
import {activityAssignmentModes, activityRoundingModes} from '../../../../../common/generated/domainChoices';

/**
 * Stores a UUID resource root with its own saved date window and assignment configuration.
 * Standalone plans may pause their automatic archive schedule; linked plans derive Event archival
 * without copying its choice. Child collections are ORM relations, not automatically loaded or saved
 * commands, and their individual mappings define cascade behavior.
 */
@Entity("activity_plans", {schema: "surveyor"})

// Match the automatic sweep's eligibility filters and (endDate, id) batch cursor.
// event IS NULL limits the schedule to standalone plans without scanning linked ones.
@Index("idx_activity_plans_auto_archive", ["archivedAt", "autoArchivePaused", "event", "endDate", "id"])
export class ActivityPlan extends DefaultEntity {

    /**
     * Applies only to standalone plans; linked plans follow their event's schedule.
     * Restoring a standalone plan sets this flag so its expired period is not archived
     * again by the next sweep. Date edits preserve it until explicit resumption.
     */
    @Column("boolean", {name: "auto_archive_paused", default: false})
    autoArchivePaused!: boolean;

    @Column("date", {name: "start_date"})
    startDate!: string;

    @Column("date", {name: "end_date"})
    endDate!: string;

    @Column('simple-enum', {name: 'assignment_mode', enum: activityAssignmentModes, default: 'FREE'})
    assignmentMode!: ActivityAssignmentMode;

    @Column('smallint', {name: 'general_required_shifts', nullable: true})
    generalRequiredShifts?: number | null;

    @Column("tinyint", {
        name: "allow_overfill_after_full",
        default: 0
    })
    allowOverfillAfterFull!: boolean;

    @Column("tinyint", {
        name: "allow_external_assignees",
        default: 0
    })
    allowExternalAssignees!: boolean;

    @Column('simple-enum', {name: 'rounding_mode', enum: activityRoundingModes, nullable: true})
    roundingMode?: RoundingMode | null;

    @Column("timestamp", {name: "binding_deadline", nullable: true})
    bindingDeadline?: Date | null;

    @Column("tinyint", {
        name: "allow_arrival_day_evening",
        default: 1
    })
    allowArrivalDayEvening!: boolean;

    @Column("tinyint", {
        name: "allow_departure_day_morning",
        default: 1
    })
    allowDepartureDayMorning!: boolean;

    @OneToMany(
        () => ActivityAssignment,
        (activityAssignments) => activityAssignments.entity
    )
    assignments: ActivityAssignment[];

    @RelationId((r: ActivityPlan) => r.event)
    eventId?: string;

    @ManyToOne(() => Event, {onDelete: "CASCADE", onUpdate: "CASCADE"})
    @JoinColumn([{name: "event_id", referencedColumnName: "id"}])
    event?: Event;

    @OneToMany(() => ActivitySlot, (activitySlots) => activitySlots.entity)
    items: ActivitySlot[];

    @OneToMany(() => ActivityRole, (role) => role.entity)
    roles?: ActivityRole[];

    @OneToMany(
        () => ActivityPlanRequirement,
        (activityPlanRequirements) => activityPlanRequirements.entity
    )
    activityPlanRequirements: ActivityPlanRequirement[];

    @OneToMany(
        () => ActivityPlanRequirementOverride,
        (activityPlanRequirementOverrides) => activityPlanRequirementOverrides.entity
    )
    activityPlanRequirementOverrides: ActivityPlanRequirementOverride[];

    @OneToMany(
        () => ActivityPlanStayRequirement,
        (stayRequirement) => stayRequirement.entity
    )
    activityPlanStayRequirements: ActivityPlanStayRequirement[];

    @OneToMany(
        () => ActivityAssignmentRecommendation,
        (recommendation) => recommendation.entity
    )
    activityAssignmentRecommendations: ActivityAssignmentRecommendation[];

    @OneToMany(() => ActivityPlanTextField, (textField) => textField.entity)
    textFields?: ActivityPlanTextField[];
}
