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
 * Owns the private retained-contribution source, placement and seek contracts.
 * The database readers use exact Profile relationships and bounded positions. Permission delivery and review
 * qualify and project those facts, and the Schedule reader combines dated and undated results with the existing
 * Finance position. The types preserve original source evidence before disclosure.
 */

import type {ObjectLiteral, SelectQueryBuilder} from 'typeorm';
import type {NormalizedPermissionContributionRecordContract, NormalizedPermissionOwnContributionQueryContract} from '../shared/ApiSchemas';
import type {ContributionPagePosition} from './FinanceContributionTypes';
import type {OverviewSource} from './OverviewTypes';
import type {ActivityAssignment} from '../../backend/modules/database/entities/activity/ActivityAssignment';
import type {DriversItem} from '../../backend/modules/database/entities/drivers/DriversItem';
import type {EventRegistration} from '../../backend/modules/database/entities/event/EventRegistration';
import type {PackingAssignment} from '../../backend/modules/database/entities/packing/PackingAssignment';

/** Private actual relationship graphs for the nonfinancial retained-own component; no permission or disclosure inferred. */
export interface ProfileContributionSources {
    readonly packing: readonly PackingAssignment[];
    readonly drivers: readonly DriversItem[];
    readonly activity: readonly ActivityAssignment[];
    readonly registrations: readonly EventRegistration[];
}

/** A seek position for one family of actual nonfinancial relationships on the current Profile. */
export type ProfileContributionPosition = {readonly root?: string} & (
    {readonly kind: 'packing' | 'drivers-passenger' | 'activity' | 'registrations'; readonly after?: number}
    | {readonly kind: 'drivers-offer'; readonly after?: string});

/** Exact title filter and optionally grouped source order for this own-record page. */
export interface ProfileContributionPageFilter {
    readonly q?: string;
    readonly groupBy?: 'entity';
    readonly archived?: NormalizedPermissionOwnContributionQueryContract['archived'];
    readonly archiveEventRead?: SelectQueryBuilder<ObjectLiteral>;
    readonly time?: 'timed' | 'untimed';
    readonly eventPlacement?: ProfileContributionEventPlacement;
}

/** Reuse the ordinary main participation relation when selecting an Event section or standalone records. */
export interface ProfileContributionEventPlacement {
    readonly source: OverviewSource;
    readonly eventId: string | null;
}

/** Resume one admitted Event by its displayed start day and exact identity. */
export interface ProfileContributionEventAnchor {
    readonly id: string;
    readonly startDate: string;
}

/** An independently admitted Event for at least one filtered source family. */
export interface ProfileContributionEventCandidate extends ProfileContributionEventAnchor {
    readonly title: string;
    readonly kind: ProfileContributionPosition['kind'] | 'finance';
}

/** One leg of a root-first seek can start at or strictly beyond the other leg's containing root. */
export interface ProfileContributionRootBound {
    readonly rootId: string;
    readonly inclusive: boolean;
}

/** Exact key within one Drivers list, independent of whether this Profile offered or joined a ride. */
export type ProfileGroupedDriversPosition = {readonly rootId: string} & (
    {readonly kind: 'drivers-offer'; readonly id: string}
    | {readonly kind: 'drivers-passenger'; readonly id: number}
);

/** Exact admitted source selection on the same snapshot before graph hydration. */
export type ProfileContributionSelection =
    | {readonly kind: ProfileContributionPosition['kind']; readonly ids: readonly (number | string)[]}
    | {readonly kind: 'participant'; readonly registrationId: number};

/** Raw relation keys from source-only seeks and Event child selection before feature admission. */
export interface ProfileContributionSourceKey {
    readonly id: string | number;
    readonly rootId?: string;
}

/** Private seek position for the two source families that carry actual schedule dates. */
export interface ProfileScheduledContributionPosition {
    readonly kind: 'registrations' | 'activity';
    readonly day: string;
    readonly timeOrder: number;
    readonly id: number;
}

/** Continue inside the dated Schedule or its following bounded undated entity cards. */
export type ProfileScheduledCommitmentPagePosition =
    | {readonly phase: 'dated'; readonly after: ProfileScheduledContributionPosition}
    | {readonly phase: 'undated'; readonly position: ContributionPagePosition};

/** Dated source window before the Schedule presenter appends any eligible undated groups. */
export interface ProfileScheduledContributionWindow {
    readonly records: NormalizedPermissionContributionRecordContract[];
    readonly next?: ProfileScheduledContributionPosition;
}

/** Bounded source evidence with null day reserved for a defective containing relationship. */
export interface ProfileScheduledContributionRow extends ProfileContributionSourceKey {
    readonly day: string | null;
    readonly timeOrder: string | number;
}

export type ProfileContributionResourceKey = {readonly id: string};
