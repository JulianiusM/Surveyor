/**
 * Defines private server lifecycle references, raw locked/snapshot rows, feature-derived archival appearance and DBAL callback seams.
 * The lifecycle service retains actual root/parent identity and transaction boundaries, while the archival feature owns direct/inherited state,
 * personal overview placement, management and independent automatic scheduling. Shared API vocabularies stay generated at their authored owner.
 * These contracts distinguish missing discovery, absent current rows, parent context and actual permission without exposing ORM records to the browser.
 * Automatic-sweep positions retain their complete id/date cursor, and optional pre-lock coordination reuses the existing transaction instead of creating another owner.
 */

import type {UtilityIdentityRow, EntityType} from '../shared/UtilityTypes';
import type {EventAutomaticArchivalInputContract} from '../shared/ApiSchemas';

/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at http://www.apache.org/licenses/LICENSE-2.0
 */

import type {EntityManager, EntityTarget} from 'typeorm';
import type {BaseEntity} from '../../backend/modules/database/entities/abstract/resources';

/**
 * Identify one actual application root by its canonical kind and UUID spelling for lifecycle/overview work.
 * The shared archiveKey compares UUID values while DBAL retains the resolved stored identity for physical predicates.
 * This reference carries no ordinary Read, archival management or personal-visibility authority.
 */
export interface ArchiveReference extends UtilityIdentityRow {
    type: EntityType;
}

/**
 * Select the actual persisted root facts needed by lifecycle, relationship and automatic-archive coordination.
 * Physical id/owner/Event references remain source facts; the raw query uses SQL NULL/0 placeholders where relationship or schedule columns do not exist.
 * The feature interprets timestamps and eligibility without this row becoming a wire DTO or granting mutation permission.
 */
export interface ArchiveTarget extends UtilityIdentityRow {
    ownerId: string;
    eventId: string | null;
    archivedAt: Date | null;
    autoArchivePaused: boolean;
    endDate: string | null;
}

/**
 * Carry discovery evidence and current locked root/parent rows through the existing lifecycle transaction callback.
 * initialEventId distinguishes missing discovery (undefined), a standalone root (null) and its actual saved parent; root may disappear.
 * Parents are acquired in canonical ascending Event-ID order before the root, keyed by uuidKey while values retain physical spelling.
 * The feature rejects deletion/relink or unavailable destinations under these locks; holding them alone supplies no business authority.
 */
export interface LockedArchiveContext {
    initialEventId: string | null | undefined;
    root: ArchiveTarget | null;

    /** Shared uuidKey identities; values retain the loaded row's stored ID. */
    parents: Map<string, ArchiveTarget>;
}

/**
 * Select only the already normalized sparse archival timestamp and automatic-pause fields for lifecycle persistence.
 * Omitted properties preserve their current columns, while archivedAt:null explicitly restores direct archival state.
 * The feature owns admission and intended values on its existing manager; DBAL applies no command or UI interpretation.
 */
export type ArchiveMetadataPatch = Partial<Pick<ArchiveTarget, 'archivedAt' | 'autoArchivePaused'>>;

/**
 * Inspect the current locked root or its exact-primary-key absence using the supplied repeatable-read manager.
 * Return the caller's Result while the short transaction retains that existence/absence fence; failures roll back its writes.
 * The feature owns current source interpretation and authorization, and this callback opens no replacement transaction.
 */
export type LockedRootOperation<Result> = (manager: EntityManager, root: ArchiveTarget | null) => Promise<Result>;

/**
 * Inspect one discovered Event child's actual reference and nullable current row after its primary-row lock.
 * The caller already holds the Event transaction/lock and receives the same manager to interpret concurrent relinking or deletion.
 * The callback supplies no automatic permission, hidden child output or separate commit, and its failure remains transactional.
 */
export type LockedEventChildOperation = (manager: EntityManager, reference: ArchiveReference,
    root: ArchiveTarget | null) => Promise<void>;

/**
 * Pair one requested physical root with its actual optional governing Event row on the source snapshot.
 * The reference identifies the root family; parent:null preserves absent source evidence rather than exposing a second card.
 * Lifecycle and permission features interpret these raw inputs independently before producing admitted public appearance.
 */
export interface ArchiveSnapshotEntry {
    reference: ArchiveReference;
    root: ArchiveTarget;
    parent: ArchiveTarget | null;
}

/**
 * Reuse the generated overview preference vocabulary for default, explicit shown and explicit hidden placement.
 * Shown can retain an archived root in the active section; hidden can collapse an active root without changing its archive timestamp.
 * The acting Profile's preference grants no permission and changes no other viewer's overview.
 */
export type PersonalVisibility = import('../shared/ApiSchemas').OverviewVisibilityInputContract['visibility'];

/**
 * Describe feature-derived direct/inherited archival and independent scheduling for one root's supplied snapshot.
 * Owner and governing Event identity remain internal inputs for existing management/link presentation; personal preference is separate.
 * An independently archived child remains archived after parent restoration, and this state does not itself authorize any command.
 */
export interface ArchiveState {

    /** Effective state, combining the root's own timestamp and its event's timestamp. */
    archived: boolean;

    /** A separately archived child stays archived when its event is restored. */
    directArchived: boolean;

    /** Present only while the linked event is archived. */
    inheritedFromEventId: string | null;

    /** The governing event regardless of whether it is archived; null for standalone roots. */
    eventId: string | null;

    /** Used by the archival feature's existing ownership and management checks. */
    ownerId: string;

    /** A durable authorized-manager choice; restoring an independent dated root sets this pause. */
    autoArchivePaused: boolean;

    /** Events and standalone activity plans have independent schedules; linked plans follow their event. */
    hasAutomaticSchedule: boolean;
}

/**
 * Extend the current lifecycle state with separately derived management/action availability and an optional admitted parent link.
 * Actual ownership/legacy feature grants determine canManage, while direct/inherited state and independent scheduling limit each action.
 * Feature operations recheck command authority under their existing locks; these server-derived render flags are never accepted back as authority.
 */
export interface ArchivePresentation extends ArchiveState {

    /** This session has authority over this root's archival, subject to the state-specific actions below. */
    canManage: boolean;

    /** The session may set direct archival, including on a child already archived through its event. */
    canArchive: boolean;

    /** The session may clear existing direct archival and no archived governing event prevents it. */
    canRestore: boolean;

    /** The session may change the independent dated root's automatic-archival pause. */
    canManageAutomation: boolean;

    /** Only provided when the active session may view the governing event. */
    eventUrl?: string;
}

/**
 * Reuse the shared authored automatic-archival input's required paused boolean for existing scheduling changes.
 * Event and standalone Activity controllers already consume this generated contract, whose sole schema lives under common API definitions.
 * The lifecycle feature retains its own Joi admission and independent-schedule guard; the boolean controls pausing rather than the current archive timestamp.
 */
export type ArchiveAutomationPatch = EventAutomaticArchivalInputContract;

/**
 * Bind one finite application root repository to its actual optional Event relationship and independent date/schedule columns.
 * The shared lifecycle DBAL registry uses these descriptors for existing kinds instead of choosing tables from request input.
 * The flags describe schema support only and confer no attachment operation, permission or automatic archive eligibility.
 */
export type RootLifecycleDescriptor = {
    entity: EntityTarget<BaseEntity>;
    linked: boolean;
    dated: boolean;
};

/**
 * Select only the current saved nullable Event FK from the owning root fact contract for relationship comparison.
 * The DBAL reads this field under its existing primary-row lock before deciding whether the association write is a no-op.
 * The row preserves physical relationship evidence and creates no parent access or source-selection authority.
 */
export type RootEventReference = Pick<ArchiveTarget, 'eventId'>;

/**
 * Pair a root's canonical kind/physical identity with its loaded lifecycle row during snapshot assembly.
 * The snapshot owner deduplicates mixed root families and later joins their governing Event facts using this intermediate entry.
 * The historical name supplies no locking guarantee for this read-only pairing and exposes no additional overview card.
 */
export type LockedRootReference = {
    ref: ArchiveReference;
    root: ArchiveTarget;
};

/**
 * Retain the actual root id and non-null end date forming automatic archival's stable ordered continuation position.
 * The eligibility query selects only dated candidates at/before the cutoff; its source date is therefore non-null at capture.
 * Keep both original values for keyset progress while each later candidate transaction independently rechecks current eligibility.
 */
export type RootEndDateRow = {[Field in 'id' | 'endDate']: NonNullable<ArchiveTarget[Field]>};

/**
 * Run the feature's lifecycle/association work on the supplied manager after parent/root acquisition produced context.
 * The feature interprets nullable discovery/current rows, checks actual authority and prepares any result before that transaction commits.
 * Return its T or reject to roll back; the callback itself supplies no retry, new transaction or automatic business approval.
 */
export type ArchiveTargetAction<T> = (manager: EntityManager, context: LockedArchiveContext) => Promise<T>;

/**
 * Enter optional existing actor/reference coordination on the fresh transaction manager before acquiring lifecycle root locks.
 * Invoke the supplied asynchronous acquireRootLocks continuation only after that caller-owned prerequisite is satisfied, returning its same T.
 * This seam cannot retrofit reference discovery into an already root-locked manager or create a separate identity/transaction engine.
 */
export type ArchiveTransactionEntry<T> = (manager: EntityManager, acquireRootLocks: () => Promise<T>) => Promise<T>;
