/**
 * Coordinates permission-state retirement with permanent root deletion and an active orphan-maintenance job.
 * Lifecycle DBALs supply held actual root/child facts and absence fences; this feature decides when a
 * resource is permanently absent, preserves malformed/future or physically ambiguous identities, and
 * delegates state removal to its persistence owner. Explicit deletion composes state and domain removal
 * in one transaction, while the server-started sweep visits all pages without granting authority or
 * activating normalized permission routes. Archive/restore and creator disappearance retain live policies.
 */

import type {EntityManager} from 'typeorm';
import type {ArchiveReference, ArchiveTarget, LockedArchiveContext, PermissionArchiveReference} from '../../../../types/server/ArchiveTypes';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {PermissionCleanupAdmission, PermissionCleanupChildAdmission, PermissionCleanupDeletion,
    PermissionCleanupReference, PermissionCleanupResult, PermissionRootDeletionOptions, SessionLike} from '../../../../types/server/PermissionTypes';
import * as lifecycle from '../../database/services/EntityLifecycleService';
import {RootIdentityScopeError} from '../../database/errors';
import * as storage from '../../database/services/permissions/PermissionStorageService';
import {isEntityType} from '../../../../common/lib/entityIdentity';
import {createHourlyJob} from '../../lib/jobs';
import {isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import settings from '../../settings';
import {ApiProblem} from '../../api/errors';
import {loadPermissionAuthority, permissionAuthorityReadContext, withPermissionOperationAuthority} from './administration';
import {permissionOperationAllowed, permissionOperationBlockedReason, permissionOperationGrantDenial} from '../reading/reading';

let running: Promise<PermissionCleanupResult> | undefined;

/**
 * Authorize a permanent normalized deletion on the existing Session, Profile and root transaction.
 * The host can qualify its own saved association before the shared Read and Delete check. For Event
 * cascades, every actual child must independently allow local Delete and current ordinary Read before
 * the existing lifecycle writer clears any records. The returned result is committed before delivery.
 */
export function deletePermissionRoot<Result>(reference: PermissionArchiveReference, input: SessionLike | ApiSessionAdmissionEvidence,
    remove: PermissionCleanupDeletion<Result>, options?: PermissionRootDeletionOptions): Promise<Result | undefined> {
    const resource = {resourceType: reference.type, resourceId: reference.id} as const;
    const admit = options?.admit;
    const concealUnreadable = options?.concealUnreadable;
    const begin = options?.begin;
    return withPermissionOperationAuthority(resource, input, [], async function deleteHeldRoot(manager, context) {

        // Preserve any host-specific context before selecting the root's catalogue operation.
        await admit?.(manager, context);
        const rootRead = permissionAuthorityReadContext(context);
        const denial = permissionOperationGrantDenial(rootRead, 'resource.delete');
        if (denial === 'read' && concealUnreadable) throw new ApiProblem('NOT_FOUND');
        if (denial || permissionOperationBlockedReason(rootRead, 'resource.delete')) throw new ApiProblem('FORBIDDEN');

        /** Check ordinary child Read and only local Delete from the same complete, held source. */
        async function admitChild(childManager: EntityManager, current: ArchiveTarget, child: ArchiveReference): Promise<void> {
            const childResource = {resourceType: child.type, resourceId: current.id};
            const authority = await loadPermissionAuthority(childManager, childResource, context.recipient,
                [{capability: 'resource.delete', responsibility: 'use'}]);
            const read = permissionAuthorityReadContext({...context, resource: childResource, authority});
            if (!permissionOperationAllowed(read, 'resource.delete')) throw new ApiProblem('FORBIDDEN');
        }

        // The domain and cleanup writers use the exact same held manager and physical root.
        begin?.();
        return deleteRootWithPermissionState({type: reference.type, id: context.resource.resourceId}, remove,
            manager, undefined, admitChild, context.write.root!);
    });
}

/**
 * Remove permission state together with an admitted actual permanent domain deletion.
 * Validate the reference, reuse an active supplied manager or acquire the lifecycle owner's managed
 * root/parent/child locks, and run feature admission before clearing any state. Event cascades require
 * explicit admission for every affected child under its current lock. Verify that the
 * actual held root was deleted or roll back. Fresh managed entry resolves after commit; a supplied outer
 * transaction's caller must await its own commit before external completion such as file removal.
 */
export async function deleteRootWithPermissionState<Result = void>(reference: ArchiveReference, remove: PermissionCleanupDeletion<Result>,
    manager?: EntityManager, admit?: PermissionCleanupAdmission, admitEventChild?: PermissionCleanupChildAdmission,
    lockedRoot?: ArchiveTarget): Promise<Result | undefined> {
    if (!reference || !isEntityType(reference.type) || !isUuidIdentity(reference.id)) throw new TypeError('An exact root identity is required');

    /**
     * Compose state cleanup and the domain remove callback while retaining this transaction's actual root locks.
     * Use the supplied prepared root or child-only lock path without acquiring an Event parent afterward.
     * Refuse logical/physical identity aliases, skip wholly absent roots, and qualify the held root before
     * clearing Event-child/local state. After remove, recheck the same held primary key; a surviving row
     * refuses the transaction so a stale captured deletion cannot commit an unmatched permission clear.
     */
    async function removeLocked(transaction: EntityManager, prepared?: ArchiveTarget | null): Promise<Result | undefined> {

        // A normalized command supplies its already held root. Other callers acquire the same row here.
        const current = prepared === undefined ? await lifecycle.lockTarget(transaction, reference) : prepared;

        // Only this held root can authorize deleting the reference's permission state.
        if (current && !sameUuid(current.id, reference.id)) throw new RootIdentityScopeError();

        // Managed deletion has no domain action left when its selected Root is
        // already absent. Orphan sweeping owns leftover metadata; invoking a
        // captured delete or rereading for an old spelling could race a fresh canonical creation.
        if (!current) return;
        await lifecycle.resolveRootIdentityIds(transaction, reference.type, [reference.id]);

        // The domain feature qualifies the actual held owner/context. This
        // precedes every child/state clear and grants no authority from cleanup.
        await admit?.(transaction, current);
        if (reference.type === 'event') {
            const eventId = current.id;
            const children: ArchiveReference[] = [];

            /**
             * Admit one actual cascading child before the transaction can remove any permission state.
             * A child that moved away retains its state. Ambiguous roots or physical-only matches refuse deletion.
             */
            async function admitCurrentChild(childManager: EntityManager, child: ArchiveReference, root: ArchiveTarget | null): Promise<void> {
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
                if (!admitEventChild) throw new Error('Event cascade requires explicit child deletion admission');
                await admitEventChild(childManager, root, child);
                children.push(child);
            }
            await lifecycle.forEachLockedEventChild(transaction, eventId, admitCurrentChild);

            // Every cascading child remains locked. Clear their state only after the complete set admitted.
            for (const child of children) {
                await storage.deletePermissionResourceState(transaction, {resourceType: child.type, resourceId: child.id});
            }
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
    if (manager?.queryRunner?.isTransactionActive) return removeLocked(manager, lockedRoot);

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
