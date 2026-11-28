
/**
 * Owns private account, Guest and Profile workflow contracts and shared server card preparation facts.
 * Identity callbacks carry staged Session or locked Profile evidence on the existing transaction. The feature
 * owners prepare responses and mail, and decide current actor authority. Shared card facts reuse canonical
 * API shapes where they cross the wire. These types supply no authority or public account representation.
 */

import type {EntityCardContract, EntityAdministratorProfileOptionContract, ProfileMigrationTokenContract} from '../shared/ApiSchemas';
import type {EntityType} from '../shared/UtilityTypes';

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

import type {QueryRunner, EntityManager} from 'typeorm';

import type {RegistrationEmailDelivery} from './IdentityTypes';
import type {PreparedIdentityEmail} from './EmailTypes';
import type {PersonalVisibility, ArchivePresentation} from './ArchiveTypes';
import type {Request} from 'express';

import type {Guest} from '../../backend/modules/database/entities/user/Guest';
import type {Session} from '../../backend/modules/database/entities/session/Session';
import type {Profile} from '../../backend/modules/database/entities/user/Profile';

/** Minimal account-only prefix result; no address, credential or loaded account object crosses this DBAL projection. */
export type PermissionProfileCandidateSource = Pick<EntityAdministratorProfileOptionContract, 'profileId' | 'name' | 'username'>;

/** Card appearance cannot infer private parent archival or lifecycle authority. */
export type EntityCardAppearance = Partial<Pick<EntityCardContract, 'archived' | 'inheritedArchived' | 'automation'>>;

/** Canonical admitted card capabilities supplied by its existing producer, without copying the wire action shape. */
export interface EntityCardActions {
    capabilities: NonNullable<EntityCardContract['capabilities']>;
}

/** The existing live card producer supplies complete archive and command context. */
export type EntityCardWithActions = EntityCardContract
    & Required<Pick<EntityCardContract, 'archived' | 'inheritedArchived' | 'capabilities'>>;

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
