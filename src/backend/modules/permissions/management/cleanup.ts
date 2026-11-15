/**
 * Coordinates permission-state retirement with permanent root deletion and an active orphan-maintenance job.
 * Lifecycle DBALs supply held actual root/child facts and absence fences; this feature decides when a
 * resource is permanently absent, preserves malformed/future or physically ambiguous identities, and
 * delegates state removal to its persistence owner. Explicit deletion composes state and domain removal
 * in one transaction, while the server-started sweep visits all pages without granting authority or
 * activating normalized permission routes. Archive/restore and creator disappearance retain live policies.
 */

import type {EntityManager} from 'typeorm';
import type {ArchiveReference, ArchiveTarget, LockedArchiveContext} from '../../../../types/server/ArchiveTypes';
import type {PermissionCleanupAdmission, PermissionCleanupDeletion, PermissionCleanupReference, PermissionCleanupResult} from '../../../../types/server/PermissionTypes';
import * as lifecycle from '../../database/services/EntityLifecycleService';
import {RootIdentityScopeError} from '../../database/errors';
import * as storage from '../../database/services/PermissionStorageService';
import {isEntityType} from '../../../../common/lib/entityIdentity';
import {createHourlyJob} from '../../lib/jobs';
import {isUuidIdentity, sameUuid, uuidKey} from '../../lib/identity/uuid';
import settings from '../../settings';

let running: Promise<PermissionCleanupResult> | undefined;

/**
 * Remove permission state together with an admitted actual permanent domain deletion.
 * Validate the reference, reuse an active supplied manager or acquire the lifecycle owner's managed
 * root/parent/child locks, and run optional feature admission before clearing any state. Verify that the
 * actual held root was deleted or roll back. Fresh managed entry resolves after commit; a supplied outer
 * transaction's caller must await its own commit before external completion such as file removal.
 */
export async function deleteRootWithPermissionState<Result = void>(reference: ArchiveReference, remove: PermissionCleanupDeletion<Result>,
    manager?: EntityManager, admit?: PermissionCleanupAdmission): Promise<Result | undefined> {
    if (!reference || !isEntityType(reference.type) || !isUuidIdentity(reference.id)) throw new TypeError('An exact root identity is required');

    /**
     * Compose state cleanup and the domain remove callback while retaining this transaction's actual root locks.
     * Use the supplied prepared root or child-only lock path without acquiring an Event parent afterward.
     * Refuse logical/physical identity aliases, skip wholly absent roots, and qualify the held root before
     * clearing Event-child/local state. After remove, recheck the same held primary key; a surviving row
     * refuses the transaction so a stale captured deletion cannot commit an unmatched permission clear.
     */
    async function removeLocked(transaction: EntityManager, prepared?: ArchiveTarget | null): Promise<Result | undefined> {

        // Existing Packing/Drivers commands already hold a child-only root lock.
        // Reuse that manager and never acquire its Event afterward.
        const current = prepared === undefined ? await lifecycle.lockTarget(transaction, reference) : prepared;

        // A text primary key's collation can lock a different logical identity.
        // That held row cannot authorize deleting this reference's permission state.
        if (current && !sameUuid(current.id, reference.id)) throw new RootIdentityScopeError();

        // A canonical PK miss does not prove that retained binary text is absent.
        // These plain reads only refuse destructive work; unheld identities never
        // become writable facts, additional locks, or permission persistence here.
        if (!current && await lifecycle.rootIdentityExists(transaction, reference)) throw new RootIdentityScopeError();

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

            /**
             * Clear one Event child's state only when its currently held root actually belongs to this Event.
             * The lifecycle callback supplies the child manager/reference/root. Legitimately moved children keep
             * their independent policies; collation aliases that still physically cascade, or surviving same-logical
             * UUID companions, refuse deletion. No new parent lock or authority is inferred from this cleanup callback.
             */
            async function clearCurrentChild(childManager: EntityManager, child: ArchiveReference, root: ArchiveTarget | null): Promise<void> {
                if (!root) return;
                if (!sameUuid(root.id, child.id)) throw new RootIdentityScopeError();
                if (!sameUuid(root.eventId, eventId)) {

                    // A malformed CI alias can still physically cascade with this
                    // Event; it is not evidence that the child moved elsewhere.
                    if (await lifecycle.rootPhysicallyReferencesEvent(childManager, child, eventId)) throw new RootIdentityScopeError();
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
            throw new RootIdentityScopeError();
        }
        return result;
    }
    if (manager?.queryRunner?.isTransactionActive) return removeLocked(manager);

    /**
     * Adapt the lifecycle owner's already held root context to the shared composed deletion path.
     * Forward the transaction and exact resolved root, including proven absence, without resolving another
     * authority snapshot or taking a child-first then parent lock path. Transaction completion and outer
     * external cleanup retain the contracts of the managed lifecycle entry and removeLocked.
     */
    function removePrepared(transaction: EntityManager, context: LockedArchiveContext): Promise<Result | undefined> {
        return removeLocked(transaction, context.root);
    }
    return lifecycle.withLockedArchiveTarget(reference, removePrepared);
}

/**
 * Visit every stored resource-reference page and retire state only for permanently absent actual roots.
 * The positive configured batch size bounds page memory, not the total pass. Short lifecycle transactions
 * hold canonical absence fences and preserve live/retained identities. Return removed resource-scope count
 * and unsupported-reference count; the latter counts malformed/future references and scope refusals,
 * not every live or retained resource. Infrastructure failure propagates instead of being called absence.
 */
export async function cleanupOrphanPermissionState(batchSize = settings.value.permissionCleanupBatchSize): Promise<PermissionCleanupResult> {
    let removed = 0;
    let preserved = 0;

    /**
     * Process one maintenance reference without treating unsupported identity evidence as deletion authority.
     * Count malformed/future kinds as preserved; for valid references acquire the lifecycle root/absence
     * transaction and delegate the orphan decision. Scope errors are preserved and isolated after rollback,
     * while other failures abort the pass. Removed counts increment once per scope with deleted state.
     */
    async function inspectReference(reference: PermissionCleanupReference): Promise<void> {
        if (!isEntityType(reference.resourceType) || !isUuidIdentity(reference.resourceId)) {
            preserved++;
            return;
        }
        const rootReference: ArchiveReference = {type: reference.resourceType, id: uuidKey(reference.resourceId)};

        /**
         * Decide orphan retirement from the lifecycle owner's currently locked root or absence fact.
         * An existing root returns zero. For canonical absence, separately preserve retained binary UUID spellings
         * before deleting the exact stored reference's permission state. The absence fence stays held through
         * commit, protecting a concurrent same-ID creator; the plain preservation read grants no writable root fact.
         */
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
            if (!(error instanceof RootIdentityScopeError)) throw error;
            preserved++;
        }
    }
    await storage.visitPermissionResourceReferences(inspectReference, batchSize);
    return {removedResources: removed, preservedReferences: preserved};
}

/**
 * Run a complete orphan sweep, coalescing concurrent startup/explicit/timer calls within this process.
 * Await an existing in-flight pass rather than overlap it; otherwise log removed/unsupported counts and
 * return removed scope count. Always clear the in-flight reference after completion or failure, allowing
 * a later independent invocation to retry. Cross-process safety comes from database rechecks, not this promise.
 */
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

/**
 * Report a scheduled permission-cleanup failure through this job's own console error channel.
 * Retain the original error object and distinguish this maintenance task from invoice retention or
 * automatic archive work. Reporting does not retry, mark a failed sweep successful or alter its next
 * independently scheduled invocation; immediate startup failure remains the job starter's rejection.
 */
function reportPermissionCleanupFailure(error: unknown): void {
    console.error('[permission-cleanup] Cleanup failed:', error);
}

/**
 * Bind the permission orphan task to its independent process-local maintenance starter.
 * The server invokes this callable for immediate catch-up and one unref'ed configured interval; importing
 * the owner constructs no timer. Scheduled failures use this task's reporter, in-flight sweeps coalesce,
 * and the shared starter's close method stops later scheduling without cancelling an existing sweep.
 */
export const startPermissionCleanupJob = createHourlyJob(runPermissionCleanup, reportPermissionCleanupFailure,
    () => settings.value.maintenanceJobIntervalMs);
