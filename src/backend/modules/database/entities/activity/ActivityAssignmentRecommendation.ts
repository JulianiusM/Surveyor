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

import type {RecommendationStatus, RecommendationOperation} from '../../../../../types/ActivityTypes';

import {Column, Entity, JoinColumn, ManyToOne, RelationId} from 'typeorm';
import {DefaultUuidEntityItemAssignment} from '../abstract/DefaultUuidEntityItemAssignment';
import {ActivityPlan} from './ActivityPlan';
import {ActivitySlot} from './ActivitySlot';
export const RECOMMENDATION_STATUS: RecommendationStatus[] = ["PENDING", "APPROVED", "APPLIED", "REJECTED"];
export const RECOMMENDATION_OPERATION: RecommendationOperation[] = ["ASSIGN", "REASSIGN", "UNASSIGN"];

@Entity("activity_assignment_recommendations", {schema: "surveyor"})
export class ActivityAssignmentRecommendation extends DefaultUuidEntityItemAssignment {
    @Column("simple-enum", {name: "status", enum: RECOMMENDATION_STATUS, default: "PENDING"})
    status!: RecommendationStatus;

    @Column("simple-enum", {
        name: "operation",
        enum: RECOMMENDATION_OPERATION,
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
