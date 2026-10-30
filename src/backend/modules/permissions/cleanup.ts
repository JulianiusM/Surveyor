import type {EntityManager} from 'typeorm';
import type {ArchiveReference, ArchiveTarget} from '../../../types/ArchiveTypes';
import type {PermissionCleanupDeletion, PermissionCleanupReference, PermissionCleanupResult} from '../../../types/PermissionStorageTypes';
import * as lifecycle from '../database/services/EntityLifecycleService';
import * as storage from '../database/services/PermissionStorageService';
import {createHourlyJob, isEntityType, isUuidIdentity, sameUuid} from '../lib/util';

let running: Promise<PermissionCleanupResult> | undefined;

/** Remove permission state and the admitted domain root together through their separate persistence owners. */
export async function deleteRootWithPermissionState(reference: ArchiveReference, remove: PermissionCleanupDeletion,
    manager?: EntityManager): Promise<void> {
    if (!reference || !isEntityType(reference.type) || !isUuidIdentity(reference.id)) throw new TypeError('An exact root identity is required');
    /** Retain the current source and cascaded child locks through both cleanup and the actual domain deletion. */
    async function removeLocked(transaction: EntityManager): Promise<void> {
        // Existing Packing/Drivers commands already hold a child-only root lock.
        // Reuse that manager and never acquire its Event afterward.
        const current = await lifecycle.lockTarget(transaction, reference);
        if (current && reference.type === 'event') {
            const eventId = current.id;
            /** A child moved away from this Event retains its independently owned permission state. */
            async function clearCurrentChild(childManager: EntityManager, child: ArchiveReference, root: ArchiveTarget | null): Promise<void> {
                if (root && sameUuid(root.eventId, eventId)) {
                    await storage.deletePermissionResourceState(childManager, {resourceType: child.type, resourceId: child.id});
                }
            }
            await lifecycle.forEachLockedEventChild(transaction, eventId, clearCurrentChild);
        }
        // Only actual permanent deletion selects this cleanup; archive/restore and
        // creator disappearance do not erase a live resource's permission records.
        await storage.deletePermissionResourceState(transaction, {resourceType: reference.type, resourceId: reference.id});
        await remove(transaction);
    }
    if (manager?.queryRunner?.isTransactionActive) return removeLocked(manager);
    return lifecycle.withLockedArchiveTarget(reference, removeLocked);
}

/** Preserve live/unknown resources and remove only metadata whose current root is permanently absent. */
export async function cleanupOrphanPermissionState(batchSize = 200): Promise<PermissionCleanupResult> {
    let removed = 0;
    let preserved = 0;
    /** Interpret stored maintenance references without treating malformed or future kinds as deletion authority. */
    async function inspectReference(reference: PermissionCleanupReference): Promise<void> {
        if (!isEntityType(reference.resourceType) || !isUuidIdentity(reference.resourceId)) {
            preserved++;
            return;
        }
        const rootReference: ArchiveReference = {type: reference.resourceType, id: reference.resourceId};
        /** The lifecycle DBAL returns a current locked fact; this feature owns the orphan decision. */
        async function removeOrphan(transaction: EntityManager, root: ArchiveTarget | null): Promise<number> {
            if (root) return 0;
            return await storage.deletePermissionResourceState(transaction,
                {resourceType: rootReference.type, resourceId: rootReference.id}) > 0 ? 1 : 0;
        }
        // The exact PK absence lock remains held on this short RR transaction,
        // fencing a concurrent same-ID creation until cleanup commits or rolls back.
        removed += await lifecycle.withLockedRootReference(rootReference, removeOrphan);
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

export const startPermissionCleanupJob = createHourlyJob(runPermissionCleanup, reportPermissionCleanupFailure);
