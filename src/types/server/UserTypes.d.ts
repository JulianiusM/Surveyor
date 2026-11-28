
/**
 * Owns private identity-workflow, Overview-query and entity-card preparation contracts for server callers.
 * Wire card/region fields reuse canonical API definitions; actual retained-own relationship graphs,
 * raw ORM/query rows and retained document cards remain
 * separate from delivered projections. Identity callbacks carry staged Session or locked Profile evidence on the
 * existing transaction, while response/mail preparation and current-actor decisions stay with their feature owners.
 * These declarations add neither authority, a second Session store nor a public account/ORM representation.
 */

import type {EntityCardContract, EntityAdministratorProfileOptionContract, NormalizedPermissionContributionRecordContract,
    NormalizedPermissionOwnContributionQueryContract, OverviewRegionContract, ProfileMigrationTokenContract} from '../shared/ApiSchemas';
import type {UtilityIdentityRow, EntityType} from '../shared/UtilityTypes';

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
import type {ContributionPagePosition} from './FinanceContributionTypes';
import type {PreparedIdentityEmail} from './EmailTypes';
import type {PersonalVisibility, ArchivePresentation, ArchiveSnapshotEntry} from './ArchiveTypes';
import type {Request} from 'express';

import type {Survey} from '../../backend/modules/database/entities/surveys/Survey';
import type {PackingList} from '../../backend/modules/database/entities/packing/PackingList';
import type {ActivityPlan} from '../../backend/modules/database/entities/activity/ActivityPlan';
import type {DriversList} from '../../backend/modules/database/entities/drivers/DriversList';
import type {Event} from '../../backend/modules/database/entities/event/Event';
import type {Guest} from '../../backend/modules/database/entities/user/Guest';
import type {Session} from '../../backend/modules/database/entities/session/Session';
import type {Profile} from '../../backend/modules/database/entities/user/Profile';
import type {PackingAssignment} from '../../backend/modules/database/entities/packing/PackingAssignment';
import type {DriversItem} from '../../backend/modules/database/entities/drivers/DriversItem';
import type {ActivityAssignment} from '../../backend/modules/database/entities/activity/ActivityAssignment';
import type {EventRegistration} from '../../backend/modules/database/entities/event/EventRegistration';

/** Minimal account-only prefix result; no address, credential or loaded account object crosses this DBAL projection. */
export type PermissionProfileCandidateSource = Pick<EntityAdministratorProfileOptionContract, 'profileId' | 'name' | 'username'>;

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

/** Card appearance cannot infer private parent archival or lifecycle authority. */
export type EntityCardAppearance = Partial<Pick<EntityCardContract, 'archived' | 'inheritedArchived' | 'automation'>>;

/** Canonical admitted card capabilities supplied by its existing producer, without copying the wire action shape. */
export interface EntityCardActions {
    capabilities: NonNullable<EntityCardContract['capabilities']>;
}

/** The existing live card producer supplies complete archive and command context. */
export type EntityCardWithActions = EntityCardContract
    & Required<Pick<EntityCardContract, 'archived' | 'inheritedArchived' | 'capabilities'>>;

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
}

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

/**
 * Process-local evidence for the exact Profile-reference scope held on one transaction runner.
 * facts retains current minimal Profile/owner identities; the runner ties those facts to their live lock lifetime.
 * The DBAL registry validates this scope and removes it on callback exit; this shape is neither saved state nor authorization.
 */
export type ProfileReferenceLockState = {
    runner: QueryRunner;
    facts: ReadonlyMap<string, ProfileReferenceFact>;
};

/**
 * Precommit registration preparation containing a result for each possible later email-delivery outcome.
 * emailReceipt holds already prepared external delivery work, or null when none was requested; the controller
 * settles delivery after commit and selects the corresponding result. Neither this response choice nor SMTP work belongs to DBAL policy.
 */
export interface PreparedRegistration<Result> {
    results: Record<RegistrationEmailDelivery, Result>;
    emailReceipt: PreparedIdentityEmail | null;
}

/**
 * Prepare registration persistence, staged Session changes and every response/mail variant on the supplied transaction manager.
 * Return PreparedRegistration before commit; rejection rejects the business operation, while actual mail delivery
 * remains a later external boundary and must not reject or replay a completed registration.
 */
export type RegistrationPreparation<Result> = (manager: EntityManager, session: Request['session']) => Promise<PreparedRegistration<Result>>;

/**
 * Prepare one admitted identity operation using the locked transaction manager and isolated staged Session.
 * Return its completion result before any required staged Session write and final commit; rejection preserves
 * the original request state instead of allowing Express autosave to publish rolled-back identity changes.
 */
export type IdentityCompletionPreparation<Result> = (manager: EntityManager, session: Request['session']) => Promise<Result>;

/** Synchronous no-write completion used to omit superseded document feedback, without adopting another request's actor. */
export type IdentityCompletionFallback<Result> = () => Result;

/** Prepare/consume document feedback on its originating staged Session; the completion owner persists any admitted change. */
export type DocumentFeedbackPreparation<Result> = (session: Request['session']) => Result;

/**
 * Prepare the transport result from an issued migration token on its existing precommit workflow.
 * The callback may return synchronously or await preparation; its failure propagates through the issuance owner,
 * and an uncertain outcome must not trigger automatic reissuance of this one-use capability.
 */
export type ProfileMigrationTokenPreparation<Result> = (result: ProfileMigrationTokenContract) => Result | Promise<Result>;

/** Existing Profile workflow notice families used to select complete localized completion messages. */
export type ProfileWorkflowNoticeKind = 'migration' | 'deactivation';

/**
 * Provider claim subset accepted by the private OIDC provisioning/linking feature after provider transport validation.
 * Exact subject identifies the issuer binding; optional account/display/email fields feed its existing fallback
 * policy. Declaring optional email verification or groups does not itself enable trusted email linking or grant roles.
 */
export type OidcClaims = {
    sub: string;
    email?: string;
    email_verified?: boolean;
    preferred_username?: string;
    name?: string;

    /** Retained optional provider claim; the current provisioning owner does not derive grants from it. */
    groups?: string[];
};

/** Retained ORM-root collection shape for a dashboard; current bounded Overview reads use their separate query projections. */
export type DashboardEntities = {
    surveys: Survey[];
    packingLists: PackingList[];
    activityPlans: ActivityPlan[];
    driversLists: DriversList[];
    events: Event[];
}

/**
 * Private common root facts used by direct controllers, guest admission and card construction.
 * Keep owner and optional parent/image/content scalars without importing a full ORM entity into these consumers;
 * possession of these facts does not admit disclosure or a mutation, and API adapters use their canonical output contracts.
 */
export type EntityBase = {
    id: string;
    title: string;
    ownerId: string;
    eventId?: string | null;
    description?: string | null;
    headerImg?: string | null;
}

/**
 * Server document-card representation combining saved root facts, its route and optional admitted presentation context.
 * Lifecycle, personal placement and parent/collection details are supplied by their owning read paths rather than
 * inferred by card rendering. Canonical wire cards are projected separately, so this private representation is not a second API definition.
 */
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
    accessEntries?: OverviewRegionContract['accessEntries'];
    accessPagination?: OverviewRegionContract['accessPagination'];
}

/** Selected manager-only Overview identity and title, before prepared wire projection. */
export type OverviewAccessEntryRow = Pick<OverviewDisplayRow, 'id' | 'title'> & {type: EntityType};

/** Private Guest ORM record with its prepared recovery/entry link for existing mail rendering, never a public identity payload. */
export type GuestLinkData = Guest & { link: string }

/** Minimal current identity references retained by an operation before its resource/FK locks. */
export interface ProfileReferenceFact {
    readonly id: string;
    readonly userId: number | null;
    readonly guestId: string | null;
}

/** Current contact for one already selected Profile, including its current ownership for delivery revalidation. */
export interface ProfilePermissionNoticeContact extends ProfileReferenceFact {
    readonly name: string;
    readonly email: string | null;
}

/** Mechanical reference-scope failures are interpreted by the owning feature, not by DBAL. */
export type ProfileReferenceScopeFailure = 'missing-profile' | 'unplanned-owner' | 'unplanned-profile' | 'ambiguous-profile' | 'ambiguous-owner';

/**
 * Identity operation invoked after the DBAL locks the selected persisted Session row on its existing transaction.
 * Reuse manager for dependent work and interpret a missing row in the feature/store owner; the ORM row is distinct
 * from an Express staged Session. Fulfillment/rejection remains part of the enclosing transaction.
 */
export type IdentitySessionAction<Result> = (manager: EntityManager, session: Session | null) => Promise<Result>;

/** A reviewed transfer retains this Session first and anchors its snapshot with the store read after identity locks. */
export interface IdentitySessionTransactionEntry {
    readonly id: string;
    readonly validate: IdentitySessionAction<void>;
}

/** Feature operation under the existing migration-Profile transaction; the nullable locked row still needs current ownership/token admission. */
export type MigrationProfileAction<Result> = (manager: EntityManager, profile: Profile | null) => Promise<Result>;

/**
 * Command body receiving the current minimal Profile facts after complete owner/Profile reference locking.
 * The caller retains the same transaction/manager and must not commit, restart, nest or mutate Profiles through
 * this reference scope; the existing identity owner remains responsible for Profile edits and transaction completion.
 */
export type ProfileReferenceAction<Result> = (facts: readonly ProfileReferenceFact[]) => Promise<Result>;
