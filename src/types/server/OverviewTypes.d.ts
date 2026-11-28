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
 * Owns private Overview navigation, bounded query results and admitted presentation context.
 * The request and permission delivery owners pass normalized inputs to Overview DBAL and qualify returned
 * membership, placement and parent facts before delivery. Wire context reuses the generated region contract.
 * The stored preference vocabulary and retained dashboard root shape remain internal.
 */

import type {ObjectLiteral, SelectQueryBuilder} from 'typeorm';
import type {OverviewRegionContract} from '../shared/ApiSchemas';
import type {EntityType} from '../shared/UtilityTypes';
import type {ArchiveSnapshotEntry} from './ArchiveTypes';
import type {Entity} from './UserTypes';
import type {ActivityPlan} from '../../backend/modules/database/entities/activity/ActivityPlan';
import type {DriversList} from '../../backend/modules/database/entities/drivers/DriversList';
import type {Event} from '../../backend/modules/database/entities/event/Event';
import type {PackingList} from '../../backend/modules/database/entities/packing/PackingList';
import type {Survey} from '../../backend/modules/database/entities/surveys/Survey';

/** Actual wire card selection belongs to the source/admission owner. */
export type OverviewWirePresentation = Pick<OverviewRegionContract, 'parent' | 'items'>;

/** Preserve the actual supplied card context without intersecting two array method signatures. */
export type OverviewRegionWithCards<Cards extends OverviewWirePresentation> =
    Omit<OverviewRegionContract, 'parent' | 'items'> & Cards;

/**
 * Flat Overview CTE definitions and captured parameters assembled by the database query owner.
 * Each named expression is either an ORM query or its generated fragment; consumers attach the same expressions
 * to their result builder because TypeORM does not support a builder containing nested CTEs. This is private query syntax, not a wire payload.
 */
export interface OverviewSource {
    expressions: {
        alias: string;
        query: SelectQueryBuilder<ObjectLiteral> | string;
    }[];
    parameters: ObjectLiteral;
}

/** Persisted overrides exclude the absence/default state returned by overview reads. */
export type StoredPersonalVisibility = 'HIDDEN' | 'SHOWN';

/**
 * Minimal selected root identity, optional parent and persisted personal override used during bounded Overview loading.
 * A null visibility means no stored override; it is not an instruction to hide the root or proof of read authority.
 * The owning query/mapper combines these facts with the page's lifecycle snapshot before choosing card placement.
 */
export interface OverviewRootRow {
    id: string;
    type: EntityType;
    eventId: string | null;
    visibility: StoredPersonalVisibility | null;
}

/** Saved display fields loaded for selected Overview roots before private card construction and permitted output projection. */
export interface OverviewDisplayRow {
    id: string;
    title: string;
    description: string | null;
    headerImg: string | null;
    ownerId: string;

    /** A non-Survey display query separately records whether its description is readable. */
    descriptionAllowed?: number | string;
}

/** The selected Overview row and its late display hydration, carrying private path and descriptive-read evidence. */
export type OverviewCardRow = OverviewRootRow & OverviewDisplayRow & {
    childCounts?: Pick<OverviewChildCount, 'total' | 'matching'>;
};

/** Independently admitted Event context fields before the shared presenter builds a parent link. */
export type OverviewEventContextRow = Pick<OverviewDisplayRow, 'id' | 'title' | 'ownerId'>;

/** Per-kind Overview counts from the current query source; SQL driver numeric strings remain unnormalized here. */
export interface OverviewTypeCount {
    type: EntityType;
    overviewHidden: number | string;
    total: number | string;
}

/** Eligible linked-root counts grouped by Event for this collection/search, preserving the driver's string-or-number totals. */
export interface OverviewChildCount {
    eventId: string;
    total: number | string;
    matching: number | string;
}

/** Representative/search page totals read on the same Overview source, before the owning reader converts driver counts. */
export type OverviewPageCounts = {
    matchingTotal: number | string;
    cardTotal: number | string;
};

/** Retained ORM-root collection shape for a dashboard; current bounded Overview reads use their separate query projections. */
export type DashboardEntities = {
    surveys: Survey[];
    packingLists: PackingList[];
    activityPlans: ActivityPlan[];
    driversLists: DriversList[];
    events: Event[];
}

/** Canonical Overview collection vocabulary shared by query normalization, versioned delivery and document navigation. */
export type OverviewCollection = OverviewRegionContract['collection'];

/** Canonical Overview region vocabulary, kept identical across server query and browser region contracts. */
export type OverviewRegion = OverviewRegionContract['region'];

/** Validated navigation input. Page size and the acting profile are always server-owned. */
export interface OverviewQuery {
    collection: OverviewCollection;
    region: OverviewRegion;
    q: string;
    type: EntityType | 'all';
    page: number;
    childPage: number;
    eventId?: string;
}

/**
 * Bounded page navigation, counts and paging evidence shared by the Overview storage and presentation owners.
 * Counts come from the admitted SQL source and may differ from the number of cards on the selected page.
 */
export interface OverviewPage {
    query: OverviewQuery;
    collectionTotal: number;
    hiddenTotal: number;
    regionTotal: number;
    matchingTotal: number;
    cardTotal: number;
    childTotal: number;
    types: EntityType[];
    pageSize: number;
    accessPagination?: OverviewRegionContract['accessPagination'];
}

/**
 * Private Overview storage result on the caller's held read snapshot.
 * It carries only bounded page rows, associated lifecycle evidence and independently admitted Event context rows.
 * Presentation must enforce descriptive-field omission and transform private paths into approved card references.
 */
export interface OverviewReadResult extends OverviewPage {
    items: OverviewCardRow[];
    event?: OverviewCardRow;
    archiveSnapshot: Map<string, ArchiveSnapshotEntry>;
    contextEvents: OverviewEventContextRow[];
    accessEntries?: OverviewAccessEntryRow[];
}

/** Ordinary Overview content with projected cards, optional selected Event and bounded Access entries. */
export interface OverviewPresentation extends OverviewPage {
    items: Entity[];
    event?: Entity;
    accessEntries?: OverviewRegionContract['accessEntries'];
}

/** Selected manager-only Overview identity and title, before prepared wire projection. */
export type OverviewAccessEntryRow = Pick<OverviewDisplayRow, 'id' | 'title'> & {type: EntityType};
