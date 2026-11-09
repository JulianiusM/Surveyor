/** Compose permission metadata cleanup with actual permanent resource deletion and preserve live or unknown roots. */

import type {EntityManager} from 'typeorm';
import type {ArchiveReference, ArchiveTarget, LockedArchiveContext} from '../../../types/ArchiveTypes';
import type {
    PermissionCleanupAdmission, PermissionCleanupDeletion, PermissionCleanupReference, PermissionCleanupResult,
} from '../../../types/PermissionTypes';
import * as lifecycle from '../database/services/EntityLifecycleService';
import * as storage from '../database/services/PermissionStorageService';
import {createHourlyJob, isEntityType, isUuidIdentity, sameUuid, uuidKey} from '../lib/util';
import settings from '../settings';

let running: Promise<PermissionCleanupResult> | undefined;

/**
 * Remove permission state and the admitted domain root together through their separate persistence owners.
 * Fresh entry returns its domain result after commit. With an active supplied
 * manager, the caller must retain that result until its encompassing transaction
 * commits before performing external completion such as file removal.
 */
export async function deleteRootWithPermissionState<Result = void>(reference: ArchiveReference, remove: PermissionCleanupDeletion<Result>,
    manager?: EntityManager, admit?: PermissionCleanupAdmission): Promise<Result | undefined> {
    if (!reference || !isEntityType(reference.type) || !isUuidIdentity(reference.id)) throw new TypeError('An exact root identity is required');

    /** Retain the current source and cascaded child locks through both cleanup and the actual domain deletion. */
    async function removeLocked(transaction: EntityManager, prepared?: ArchiveTarget | null): Promise<Result | undefined> {

        // Existing Packing/Drivers commands already hold a child-only root lock.
        // Reuse that manager and never acquire its Event afterward.
        const current = prepared === undefined ? await lifecycle.lockTarget(transaction, reference) : prepared;

        // A text primary key's collation can lock a different logical identity.
        // That held row cannot authorize deleting this reference's permission state.
        if (current && !sameUuid(current.id, reference.id)) throw new lifecycle.RootIdentityScopeError();

        // A canonical PK miss does not prove that retained binary text is absent.
        // These plain reads only refuse destructive work; unheld identities never
        // become writable facts, additional locks, or permission persistence here.
        if (!current && await lifecycle.rootIdentityExists(transaction, reference)) throw new lifecycle.RootIdentityScopeError();

        // Managed deletion has no domain action left when its selected Root is
        // already absent. Orphan sweeping owns leftover metadata; invoking a
        // captured delete here could race a fresh canonical creation after this read.
        if (!current) return;
        await lifecycle.resolveRootIdentityIds(transaction, reference.type, [reference.id]);

        // The domain feature qualifies the actual held owner/context. This
        // precedes every child/state clear and grants no authority from cleanup.
        await admit?.(transaction, current);
        if (reference.type === 'event') {
            const eventId = current.id;

            /** A child moved away from this Event retains its independently owned permission state. */
            async function clearCurrentChild(childManager: EntityManager, child: ArchiveReference, root: ArchiveTarget | null): Promise<void> {
                if (!root) return;
                if (!sameUuid(root.id, child.id)) throw new lifecycle.RootIdentityScopeError();
                if (!sameUuid(root.eventId, eventId)) {

                    // A malformed CI alias can still physically cascade with this
                    // Event; it is not evidence that the child moved elsewhere.
                    if (await lifecycle.rootPhysicallyReferencesEvent(childManager, child, eventId)) throw new lifecycle.RootIdentityScopeError();
                    return;
                }

                // A surviving UUID-case companion must retain its shared
                // permission evidence instead of losing it with this child.
                await lifecycle.resolveRootIdentityIds(childManager, child.type, [child.id]);
                await storage.deletePermissionResourceState(childManager, {resourceType: child.type, resourceId: child.id});
            }
            await lifecycle.forEachLockedEventChild(transaction, eventId, clearCurrentChild);
        }

        // Only actual permanent deletion selects this cleanup; archive/restore and
        // creator disappearance do not erase a live resource's permission records.
        await storage.deletePermissionResourceState(transaction, {resourceType: reference.type, resourceId: reference.id});
        const result = await remove(transaction, current);

        // A domain adapter may have captured an earlier physical spelling before
        // this transaction resolved its current Root. Success must mean that the
        // already-held row was removed, otherwise roll back every permission clear.
        // Re-read only that same PK; never select or delete a replacement key here.
        if (await lifecycle.lockTarget(transaction, {type: reference.type, id: current.id})) {
            throw new lifecycle.RootIdentityScopeError();
        }
        return result;
    }
    if (manager?.queryRunner?.isTransactionActive) return removeLocked(manager);

    /** Fresh managed deletion consumes the exact root already resolved and held by its source owner. */
    function removePrepared(transaction: EntityManager, context: LockedArchiveContext): Promise<Result | undefined> {
        return removeLocked(transaction, context.root);
    }
    return lifecycle.withLockedArchiveTarget(reference, removePrepared);
}

/** Preserve live/unknown resources and remove only metadata whose current root is permanently absent. */
export async function cleanupOrphanPermissionState(batchSize = settings.value.permissionCleanupBatchSize): Promise<PermissionCleanupResult> {
    let removed = 0;
    let preserved = 0;

    /** Interpret stored maintenance references without treating malformed or future kinds as deletion authority. */
    async function inspectReference(reference: PermissionCleanupReference): Promise<void> {
        if (!isEntityType(reference.resourceType) || !isUuidIdentity(reference.resourceId)) {
            preserved++;
            return;
        }
        const rootReference: ArchiveReference = {type: reference.resourceType, id: uuidKey(reference.resourceId)};

        /** The lifecycle DBAL returns a current locked fact; this feature owns the orphan decision. */
        async function removeOrphan(transaction: EntityManager, root: ArchiveTarget | null): Promise<number> {
            if (root) return 0;

            // The canonical absence fence protects current creators. A retained
            // binary-text UUID spelling is only preservation evidence: this plain
            // read neither returns writable root facts nor expands the lock plan.
            if (await lifecycle.rootIdentityExists(transaction, rootReference)) return 0;
            return await storage.deletePermissionResourceState(transaction,
                {resourceType: rootReference.type, resourceId: reference.resourceId}) > 0 ? 1 : 0;
        }

        // The exact PK absence lock remains held on this short RR transaction,
        // fencing a concurrent same-ID creation until cleanup commits or rolls back.
        try {
            removed += await lifecycle.withLockedRootReference(rootReference, removeOrphan);
        } catch (error) {

            // A physical collation alias is unsupported preservation evidence,
            // not authority to delete or a reason to abandon unrelated references.
            // The failed root transaction has already rolled back without mutation.
            if (!(error instanceof lifecycle.RootIdentityScopeError)) throw error;
            preserved++;
        }
    }
    await storage.visitPermissionResourceReferences(inspectReference, batchSize);
    return {removedResources: removed, preservedReferences: preserved};
}

/** Run a full orphan pass once per process; database rechecks also protect concurrent processes. */
export async function runPermissionCleanup(): Promise<number> {

    // Startup, explicit and timer invocations share the same in-flight pass. Each pass
    // still visits every page; the DBAL batch limit bounds memory rather than total work.
    if (running) return (await running).removedResources;
    running = cleanupOrphanPermissionState();
    try {
        const {removedResources: removed, preservedReferences} = await running;
        if (removed) console.log(`[permission-cleanup] Removed metadata for ${removed} deleted resource${removed === 1 ? '' : 's'}.`);
        if (preservedReferences) console.warn(`[permission-cleanup] Preserved ${preservedReferences} unsupported resource reference${preservedReferences === 1 ? '' : 's'} for explicit repair.`);
        return removed;
    } finally {

        // A failed pass remains retryable at the next independent hourly invocation.
        running = undefined;
    }
}

/** Report this worker independently of invoice retention or automatic archival. */
function reportPermissionCleanupFailure(error: unknown): void {
    console.error('[permission-cleanup] Cleanup failed:', error);
}

export const startPermissionCleanupJob = createHourlyJob(runPermissionCleanup, reportPermissionCleanupFailure,
    () => settings.value.maintenanceJobIntervalMs);
