/**
 * Owns process-local permission-read admission capacity, the closed-work FIFO and forming-batch member charges.
 * The public reading boundary reserves a single ticket before caller input is retained; ordinary batching additionally
 * charges each member before the evaluator keeps its request. Tickets share the first monotonic deadline, enter the FIFO
 * only after closure and keep one active slot through snapshot completion or deferred late-acquisition cleanup settlement.
 * The separate snapshot owner alone acquires connections and runs transactions; this module copies no source/policy result
 * or grant. Fresh reads and forming batches share these same globals rather than maintaining competing admission queues.
 */

import type {PermissionReadAdmissionSuccess, PermissionReadAdmissionFailure, PermissionReadBatchAdmission} from '../../../../../../types/server/PermissionTypes';
import type {DatabaseManagerAction} from '../../../../../../types/server/UtilTypes';
import settings from '../../../../settings';
import {PermissionReadAdmissionError} from '../../../errors';
import {readAdmittedSnapshot} from './snapshot';

// These shared process counters distinguish admitted active slots, closed FIFO tickets and all still-waiting logical members.
let activePermissionReads = 0;
const waitingPermissionReads = new Set<PermissionReadTicket>();
let waitingPermissionMembers = 0;

/**
 * Retains one fresh read's or forming ordinary batch's complete admission lifetime.
 * Ready settlement and the first monotonic deadline coordinate the shared FIFO, logical member charges and one active slot;
 * connection/transaction work remains with the snapshot owner invoked by run. Fresh waiting charges end at admission,
 * while batch charges remain during pending pool acquisition. Late-acquisition cleanup can retain the slot after the caller receives
 * a timeout. The public batch surface exposes only include/run; the internal export supports the snapshot's type reference.
 */
export class PermissionReadTicket implements PermissionReadBatchAdmission {
    readonly ready: Promise<void>;
    readonly deadline = performance.now() + settings.value.permissionReadWaitMs;
    private resolve!: PermissionReadAdmissionSuccess;
    private reject!: PermissionReadAdmissionFailure;
    private timer?: ReturnType<typeof setTimeout>;
    private active = false;
    private released = false;
    private deferredRelease?: Promise<void>;
    private readonly batch: boolean;
    private closed: boolean;
    private used = false;
    private members = 1;
    private waiting: boolean;

    /**
     * Create a ticket with immediate fresh admission or forming/queued behavior selected by immediate and batch.
     * Field initialization has already captured the first deadline. Charge the first waiting member when needed and retain
     * ready's original resolve/reject callbacks synchronously before any timer or start can settle them. Only an immediate
     * nonbatch starts now; a forming group stays outside FIFO until run closes it, with its original expiry still observable.
     * This constructor allocates no query runner, captures no caller input and performs no source or permission read.
     */
    constructor(immediate: boolean, batch: boolean) {

        // Record mode/closure and charge the first logical member before its owner can retain any request input.
        this.batch = batch;
        this.closed = !batch;
        this.waiting = batch || !immediate;
        if (this.waiting) waitingPermissionMembers++;

        // Capture settlement synchronously so immediate admission and expiry target this same original ready Promise.
        this.ready = new Promise<void>(

            /**
             * Retain this ticket's ready resolver/rejecter before constructor admission can settle either one.
             * The Promise executor runs synchronously and retains no input, connection or alternate ready value.
             * Queue start or expiry selects the outcome later through these exact callbacks.
             */
            (resolve, reject) => {
                this.resolve = resolve;
                this.reject = reject;
            });

        // Formation can expire before its owner closes the batch. Keep the original
        // rejection observable to run(), without an unhandled internal promise.
        void this.ready.catch(() => {});

        // Forming batches wait outside FIFO; only already-closed fresh work can start or queue at construction time.
        if (immediate && !batch) this.start();
        else {
            if (!batch) waitingPermissionReads.add(this);
            this.timer = setTimeout(() => this.expire(), settings.value.permissionReadWaitMs);
        }
    }

    /**
     * Charge one additional logical member to this still-forming ordinary batch before its input is retained.
     * Reject a fresh/closed/released/full ticket, an elapsed original monotonic deadline or the shared waiting-member limit with
     * the existing admission error. Expiry retires this ticket; other refusals leave its admitted members unchanged. Successful
     * inclusion increments only this group's count and global waiting charge, without renewing the first deadline or doing I/O.
     */
    include(): void {

        // Only the still-forming ticket can admit another logical member; the original deadline applies to all of them.
        if (!this.batch || this.closed || this.released || this.members >= settings.value.permissionReadBatchSize) {
            throw new PermissionReadAdmissionError();
        }
        if (performance.now() >= this.deadline) {
            this.expire();
            throw new PermissionReadAdmissionError();
        }
        if (waitingPermissionMembers >= settings.value.permissionReadQueueLimit) throw new PermissionReadAdmissionError();

        // Charge queue capacity before the evaluator retains this member's request or settlement callback.
        this.members++;
        waitingPermissionMembers++;
    }

    /**
     * Execute action once after this ticket receives actual shared snapshot capacity.
     * Claim single use before any queue work; close a forming batch and insert it into the FIFO in closure order when still live.
     * Await ready before asking the separate snapshot owner for its held manager/transaction. Always invoke ticket release after
     * completion or rejection; a timed-out pool acquisition defers actual capacity release until its cleanup attempt settles.
     * An expired group retains its original rejection and a repeated run cannot start a second snapshot.
     */
    async run<T>(action: DatabaseManagerAction<T>): Promise<T> {

        // Claim execution once, then close a forming batch before it can become eligible for FIFO admission.
        if (this.used) throw new Error('A permission read admission can execute only once');
        this.used = true;
        if (this.batch) {
            this.closed = true;
            if (!this.released) {
                waitingPermissionReads.add(this);
                startWaitingPermissionReads();
            }
        }

        // Queue settlement owns permission to acquire a connection; completion or failure always releases the ticket.
        try {
            await this.ready;
            return await readAdmittedSnapshot(action, this);
        } finally {
            this.release();
        }
    }

    /**
     * Move this closed, unreleased and inactive ticket from FIFO waiting into one executing capacity slot.
     * Recheck the original monotonic deadline before starting, including delayed timer delivery. Remove its queue/timer state,
     * release a fresh read's logical waiting charge immediately, and retain a batch's members until its connection is ready.
     * Increment active capacity before resolving ready; this method acquires no connection and never renews the deadline.
     */
    start(): void {
        if (!this.closed || this.released || this.active) return;

        // Timer callbacks can be delayed by synchronous work. Expired queued
        // input must not enter the pool merely because capacity became free first.
        if (performance.now() >= this.deadline) {
            this.expire();
            return;
        }

        // Admission ends the FIFO/timer lifetime; the member charge below still distinguishes fresh reads from batches.
        waitingPermissionReads.delete(this);
        clearTimeout(this.timer);

        // Fresh reads retain their original admission contract. Ordinary batches
        // continue charging their logical members through connection acquisition.
        if (!this.batch) this.clearWaitingMembers();
        this.active = true;
        activePermissionReads++;
        this.resolve();
    }

    /**
     * Reject only this ticket's still-waiting lifetime after its original admission deadline.
     * Already active or released tickets are unchanged; otherwise remove FIFO/timer state, release logical member charges,
     * mark released and reject ready with the existing admission error. A forming group may expire before run observes it;
     * the constructor's private catch suppresses an unhandled notification without replacing that rejected ready Promise.
     */
    private expire(): void {

        // Only waiting work can lose admission here; detach its queue/charge before rejecting the original ready Promise.
        if (this.released || this.active) return;
        waitingPermissionReads.delete(this);
        clearTimeout(this.timer);
        this.clearWaitingMembers();
        this.released = true;
        this.reject(new PermissionReadAdmissionError());
    }

    /**
     * Release this ticket's remaining logical waiting charge once its connection is ready for snapshot execution.
     * Fresh tickets already released that charge at start; a batch releases all captured members here through the same idempotent
     * counter helper. This does not release the active snapshot slot, reset its deadline or begin the actual transaction itself.
     */
    beginSnapshot(): void {

        // Fresh admission already cleared its charge; the shared helper releases a still-waiting batch without freeing its active slot.
        this.clearWaitingMembers();
    }

    /**
     * Remove this ticket's captured member count from shared logical waiting capacity at most once.
     * The waiting flag distinguishes an existing charge from fresh-start/already-released state. Clear it after subtracting the
     * whole group so expiry, snapshot entry and final release share one bookkeeping owner without double-decrementing members.
     * No active slot, timer, connection or request result is settled by this helper.
     */
    private clearWaitingMembers(): void {

        // The flag guards the whole member subtraction, so all expiry/start/final cleanup paths can share it safely.
        if (!this.waiting) return;
        waitingPermissionMembers -= this.members;
        this.waiting = false;
    }

    /**
     * Retain cleanup as this ticket's existing late-pool-acquisition completion boundary.
     * The snapshot owner has already arranged the pending acquisition's eventual runner-release attempt. Store that Promise
     * without cancelling the driver, awaiting here or adding a second transaction; release will retain capacity until it settles,
     * including rejection. This setter supplies no guarantee that the underlying driver's cleanup itself succeeds.
     */
    deferRelease(cleanup: Promise<void>): void {
        this.deferredRelease = cleanup;
    }

    /**
     * Retire this queued or executing ticket once, preserving its separate deferred pool-cleanup lifetime.
     * Return for an already released ticket. When a cleanup Promise exists, detach that slot and arrange this same release after
     * either settlement outcome, leaving active/member charges held meanwhile. Otherwise mark released, clear timer/FIFO/member
     * state, decrement this ticket's active slot when applicable and admit older closed waiting work. This operation repeats no
     * action, rejects no completed result and changes neither policy authority nor the snapshot owner's transaction boundary.
     */
    release(): void {
        if (this.released) return;
        if (this.deferredRelease) {

            // Timed-out callers return promptly, but at most the configured number
            // of unresolved pool acquisitions can remain behind unrelated traffic.
            const cleanup = this.deferredRelease;
            this.deferredRelease = undefined;
            void cleanup.then(() => this.release(), () => this.release());
            return;
        }

        // Actual cleanup settlement releases this ticket's sole charge/slot before the same FIFO offers capacity to successors.
        this.released = true;
        clearTimeout(this.timer);
        waitingPermissionReads.delete(this);
        this.clearWaitingMembers();
        if (this.active) activePermissionReads--;
        startWaitingPermissionReads();
    }
}

/**
 * Offer available configured snapshot slots to existing closed tickets in their native FIFO insertion order.
 * Stop when active capacity reaches the current limit; each ticket's start rechecks its own original deadline and handles
 * expired entries. Forming groups are absent until run closes them, so creation time does not reserve priority over fresh
 * callers. This coordinator owns no input clone, connection, policy lookup or independent timer.
 */
function startWaitingPermissionReads(): void {

    // The Set contains closed work only; start may retire an expired entry while native FIFO iteration continues.
    for (const ticket of waitingPermissionReads) {
        if (activePermissionReads >= settings.value.permissionReadConcurrency) break;
        ticket.start();
    }
}

/**
 * Reserve shared admission synchronously for either a fresh read or a forming ordinary batch.
 * Only a free active slot with no older closed FIFO work permits immediate fresh admission. Forming batches always charge
 * waiting capacity, while a nonimmediate fresh read charges one member; refuse their configured waiting limit before creating
 * the ticket. The ticket then owns deadline/queue settlement, and callers retain datasource checks plus actual input capture.
 */
export function reservePermissionRead(batch = false): PermissionReadTicket {

    // Older closed work keeps FIFO priority; a forming batch still consumes bounded logical waiting capacity.
    const immediate = activePermissionReads < settings.value.permissionReadConcurrency && !waitingPermissionReads.size;
    if ((batch || !immediate) && waitingPermissionMembers >= settings.value.permissionReadQueueLimit) {
        throw new PermissionReadAdmissionError();
    }
    return new PermissionReadTicket(immediate, batch);
}
