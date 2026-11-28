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
 * Maps saved Activity recommendation review state used by generation, manual staging and Apply.
 * The row retains the proposed operation, original move source, review status and explicit pairing evidence.
 * Calculation, conflict checks and conversion into committed assignments remain with recommendation operations.
 */

import type {RecommendationStatus, RecommendationOperation} from '../../../../../types/server/ActivityTypes';

import {Column, Entity, JoinColumn, ManyToOne, RelationId} from 'typeorm';
import {DefaultUuidEntityItemAssignment} from '../abstract/resources';
import {ActivityPlan} from './ActivityPlan';
import {ActivitySlot} from './ActivitySlot';
import {activityRecommendationOperations, activityRecommendationStatuses} from '../../../../../common/generated/domainChoices';

/**
 * Stores a UUID proposal attributed to its plan, target slot and Profile, with an optional source slot.
 * Pending/approved/rejected/applied state does not itself change assignments. pairingKnown and swapGroup
 * distinguish reviewed pairing intent from coincidentally reciprocal moves; nullable source remains meaningful.
 */
@Entity("activity_assignment_recommendations", {schema: "surveyor"})
export class ActivityAssignmentRecommendation extends DefaultUuidEntityItemAssignment {
    @Column("simple-enum", {name: "status", enum: activityRecommendationStatuses, default: "PENDING"})
    status!: RecommendationStatus;

    @Column("simple-enum", {
        name: "operation",
        enum: activityRecommendationOperations,
        default: "ASSIGN",
    })
    operation!: RecommendationOperation;

    @Column({name: "is_manual", type: "boolean", default: false})
    manual!: boolean;

    /** Existing rows have no reviewed pairing intent; reciprocal endpoints cannot backfill it. */
    @Column({name: 'pairing_known', type: 'boolean', default: false})
    pairingKnown!: boolean;

    /** Exact reviewed group identity, or null for an explicitly independent operation. */
    @Column({type: 'varchar', name: 'swap_group', length: 128, nullable: true, charset: 'utf8mb4', collation: 'utf8mb4_bin'})
    swapGroup?: string | null;

    @Column({name: "is_hidden", type: "boolean", default: false})
    hidden!: boolean;

    @RelationId((a: ActivityAssignmentRecommendation) => a.item)
    itemId!: string;

    @ManyToOne(
        () => ActivitySlot,
        {onDelete: "CASCADE", onUpdate: "CASCADE"}
    )
    @JoinColumn([{name: "item_id", referencedColumnName: "id"}])
    item!: ActivitySlot;

    @RelationId((a: ActivityAssignmentRecommendation) => a.sourceItem)
    sourceItemId?: string | null;

    @ManyToOne(
        () => ActivitySlot,
        {nullable: true, onDelete: "CASCADE", onUpdate: "CASCADE"}
    )
    @JoinColumn([{name: "source_item_id", referencedColumnName: "id"}])
    sourceItem?: ActivitySlot | null;

    @RelationId((a: ActivityAssignmentRecommendation) => a.entity)
    entityId!: string;

    @ManyToOne(
        () => ActivityPlan,
        {onDelete: "CASCADE", onUpdate: "CASCADE"}
    )
    @JoinColumn([{name: "entity_id", referencedColumnName: "id"}])
    entity!: ActivityPlan;
}
