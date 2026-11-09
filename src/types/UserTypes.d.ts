import type {UtilityIdentityRow, EntityType} from './UtilTypes';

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

import type {SelectQueryBuilder, ObjectLiteral, QueryRunner, EntityManager} from 'typeorm';

import type {RegistrationEmailDelivery} from './IdentityTypes';
import type {PreparedIdentityEmail} from './EmailTypes';
import type {PersonalVisibility, ArchivePresentation, ArchiveSnapshotEntry} from './ArchiveTypes';
import type {Request} from 'express';
import type {components} from './api/v1';
import type {Survey} from '../backend/modules/database/entities/surveys/Survey';
import type {PackingList} from '../backend/modules/database/entities/packing/PackingList';
import type {ActivityPlan} from '../backend/modules/database/entities/activity/ActivityPlan';
import type {DriversList} from '../backend/modules/database/entities/drivers/DriversList';
import type {Event} from '../backend/modules/database/entities/event/Event';
import type {Guest} from '../backend/modules/database/entities/user/Guest';
import type {Session} from '../backend/modules/database/entities/session/Session';
import type {Profile} from '../backend/modules/database/entities/user/Profile';

/** Card appearance cannot infer private parent archival or lifecycle authority. */
export type EntityCardAppearance = Partial<Pick<components['schemas']['EntityCard'], 'archived' | 'inheritedArchived' | 'automation'>>;

export interface EntityCardActions {
    capabilities: NonNullable<components['schemas']['EntityCard']['capabilities']>;
}

/** The existing live card producer supplies complete archive and command context. */
export type EntityCardWithActions = components['schemas']['EntityCard']
    & Required<Pick<components['schemas']['EntityCard'], 'archived' | 'inheritedArchived' | 'capabilities'>>;

/** Actual wire card selection belongs to the source/admission owner. */
export type OverviewWirePresentation = Pick<components['schemas']['OverviewRegion'], 'parent' | 'items'>;

/** Preserve the actual supplied card context without intersecting two array method signatures. */
export type OverviewRegionWithCards<Cards extends OverviewWirePresentation> =
    Omit<components['schemas']['OverviewRegion'], 'parent' | 'items'> & Cards;

/** Flat CTE ownership stays private: TypeORM does not support a builder containing nested CTEs. */
export interface OverviewSource {
    expressions: {
        alias: string;
        query: SelectQueryBuilder<ObjectLiteral> | string;
    }[];
    parameters: ObjectLiteral;
}

/** Persisted overrides exclude the absence/default state returned by overview reads. */
export type StoredPersonalVisibility = 'HIDDEN' | 'SHOWN';

export interface OverviewRootRow {
    id: string;
    type: EntityType;
    eventId: string | null;
    visibility: StoredPersonalVisibility | null;
}

export interface OverviewDisplayRow {
    id: string;
    title: string;
    description: string | null;
    headerImg: string | null;
    ownerId: string;
}

export interface OverviewTypeCount {
    type: EntityType;
    overviewHidden: number | string;
    total: number | string;
}

export interface OverviewChildCount {
    eventId: string;
    total: number | string;
    matching: number | string;
}

export type OverviewPageCounts = {
    matchingTotal: number | string;
    cardTotal: number | string;
};

export type ProfileReferenceLockState = {
    runner: QueryRunner;
    facts: ReadonlyMap<string, ProfileReferenceFact>;
};

export type OverviewNavigation = OverviewQuery & {
    open: boolean;
};

export type OverviewNavigationState = Record<string, OverviewNavigation>;

/** Private controller preparation; neither API DTOs nor SMTP details enter DBAL policy. */
export interface PreparedRegistration<Result> {
    results: Record<RegistrationEmailDelivery, Result>;
    emailReceipt: PreparedIdentityEmail | null;
}

export type OverviewVisibilityPatch = {
    visibility: PersonalVisibility;
};

export type RegistrationPreparation<Result> = (manager: EntityManager, session: Request['session']) => Promise<PreparedRegistration<Result>>;

export type IdentityCompletionPreparation<Result> = (manager: EntityManager, session: Request['session']) => Promise<Result>;

export type IdentityCompletionFallback<Result> = () => Result;

export type DocumentFeedbackPreparation<Result> = (session: Request['session']) => Result;

export type ProfileMigrationTokenPreparation<Result> = (result: components['schemas']['ProfileMigrationToken']) => Result | Promise<Result>;

export type ProfileWorkflowNoticeKind = 'migration' | 'deactivation';

export type OidcClaims = {
    sub: string;
    email?: string;
    email_verified?: boolean;
    preferred_username?: string;
    name?: string;

    // add whatever custom claims you mapped in authentik (e.g., groups)
    groups?: string[];
};

export type UserInfo = {
    id: string;
    username: string;
    email: string;
    name: string;
}

export type DashboardEntities = {
    surveys: Survey[];
    packingLists: PackingList[];
    activityPlans: ActivityPlan[];
    driversLists: DriversList[];
    events: Event[];
}

export type EntityBase = {
    id: string;
    title: string;
    ownerId: string;
    eventId?: string | null;
    description?: string | null;
    headerImg?: string | null;
}

export type Entity = EntityBase & {
    url: string;
    type: EntityType;
    imageUrl?: string | null;

    /** Opaque image identity for clients that refresh an unchanged image URL. */
    imageVersion?: string | null;

    /**
     * Shared server-derived lifecycle and permitted actions for an entity card.
     * Optional because the card contract is also used on pages without archival controls;
     * those callers do not need to load feature state merely to render a normal link.
     */
    archive?: ArchivePresentation;

    /**
     * Present only in the acting profile's overview, never in shared event cards.
     * The controller reads one preference for all appearances of this type/ID pair.
     */
    visibility?: PersonalVisibility;

    /**
     * Final overview placement computed from authoritative archival and the private preference.
     * Overview projections consume this result rather than reproducing visibility rules. An omitted value
     * leaves ordinary card collections unpartitioned instead of inferring user preferences.
     */
    overviewHidden?: boolean;

    /** Eligible linked-card counts belong to this collection/region, never all event attachments. */
    overview?: {total: number; matching: number; url?: string};

    /** Optional parent context is supplied only after checking the event's ACCESS_VIEW permission. */
    eventContext?: {title: string; url: string};
}

export type OverviewCollection = 'participant' | 'owner';

export type OverviewRegion = 'main' | 'hidden';

/** Personal placement remains distinct from the target's shared lifecycle and capabilities. */
export interface PersonalVisibilityResult {
    archive: ArchivePresentation | undefined;
    visibility: PersonalVisibility;
    overviewHidden: boolean;
}

/** Prepare an adapter's receipt on the visibility write's connection before its final commit. */
export interface PersonalVisibilityCompletion<Result> {
    prepare(manager: EntityManager, result: PersonalVisibilityResult): Result | Promise<Result>;
}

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
 * Bounded database read projection. Lifecycle and placement share the page's read snapshot;
 * parent context still requires controller authorization before any title/link is rendered.
 * Maps contain only returned roots and their necessary parent events, never the full overview.
 */
export interface OverviewReadResult {
    query: OverviewQuery;
    items: Entity[];
    event?: Entity;
    collectionTotal: number;
    hiddenTotal: number;
    regionTotal: number;
    matchingTotal: number;
    cardTotal: number;
    childTotal: number;
    types: EntityType[];
    pageSize: number;
    archiveSnapshot: Map<string, ArchiveSnapshotEntry>;
    visibility: Map<string, PersonalVisibility>;
    contextEvents: Entity[];
}

/**
 * Shared controller projection for one bounded Overview region. The versioned adapter
 * selects its permitted cards, counts and paging availability from this existing result.
 */
export interface OverviewRegionView extends OverviewQuery {
    id: string;
    title: string;
    queryPrefix: string;
    items: Entity[];
    parent?: Entity;
    totalEntities: number;
    hiddenEntities: number;
    regionEntities: number;
    matchingEntities: number;
    totalCards: number;
    totalChildren: number;
    availableTypes: EntityType[];
    pageSize: number;
    canonicalUrl: string;
    backUrl: string;
    clearUrl: string;
    previousUrl?: string;
    nextUrl?: string;
    loaded: boolean;
    searchFields: Array<{name: string; value: string}>;
}

export type GuestLinkData = Guest & { link: string }

/** Shared document admission; attached roots are checked before standalone guest entry. */
export type EntityViewAdmission = 'render' | 'guest' | 'event-registration-required';

/** Minimal current identity references retained by an operation before its resource/FK locks. */
export interface ProfileReferenceFact {
    readonly id: string;
    readonly userId: number | null;
    readonly guestId: string | null;
}

/** Mechanical reference-scope failures are interpreted by the owning feature, not by DBAL. */
export type ProfileReferenceScopeFailure = 'missing-profile' | 'unplanned-owner' | 'unplanned-profile' | 'ambiguous-profile' | 'ambiguous-owner';

export type IdentitySessionAction<Result> = (manager: EntityManager, session: Session | null) => Promise<Result>;

export type MigrationProfileAction<Result> = (manager: EntityManager, profile: Profile | null) => Promise<Result>;

export type ProfileReferenceAction<Result> = (facts: readonly ProfileReferenceFact[]) => Promise<Result>;
