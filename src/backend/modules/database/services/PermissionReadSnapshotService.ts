import type {
    PermissionReadAdmissionSuccess, PermissionReadAdmissionFailure, CapturedPermissionRead, PermissionReadCapture,
    PermissionReadBatchAdmission,
} from '../../../../types/PermissionTypes';
import type {DatabaseManagerAction} from '../../../../types/UtilTypes';
import {CannotExecuteNotConnectedError, type EntityManager} from 'typeorm';
import {AppDataSource} from '../dataSource';
import settings from '../../settings';
import {PermissionReadAdmissionError} from './PermissionReadAdmissionError';

/** Own bounded admission, queued capacity and repeatable-read snapshot cleanup for all permission readers. */
let activePermissionReads = 0;
const waitingPermissionReads = new Set<PermissionReadTicket>();
let waitingPermissionMembers = 0;

/** One bounded admission lifetime; a queued timeout never owns a connection or a transaction. */
class PermissionReadTicket implements PermissionReadBatchAdmission {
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

    /** Capture settlement before either starting immediately or joining the bounded FIFO queue. */
    constructor(immediate: boolean, batch: boolean) {
        this.batch = batch;
        this.closed = !batch;
        this.waiting = batch || !immediate;
        if (this.waiting) waitingPermissionMembers++;
        this.ready = new Promise<void>((resolve, reject) => {
            this.resolve = resolve;
            this.reject = reject;
        });

        // Formation can expire before its owner closes the batch. Keep the original
        // rejection observable to run(), without an unhandled internal promise.
        void this.ready.catch(() => {});
        if (immediate && !batch) this.start();
        else {
            if (!batch) waitingPermissionReads.add(this);
            this.timer = setTimeout(() => this.expire(), settings.value.permissionReadWaitMs);
        }
    }

    /** Charge one forming member before the evaluator retains it; younger members inherit the first deadline. */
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

    /** Close before joining the shared FIFO, then retain one slot through transaction completion or late cleanup. */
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

    /** Transfer admission ownership from the queue to an executing snapshot without changing its deadline afterward. */
    start(): void {
        if (!this.closed || this.released || this.active) return;

        // Timer callbacks can be delayed by synchronous work. Expired queued
        // input must not enter the pool merely because capacity became free first.
        if (performance.now() >= this.deadline) {
            this.expire();
            return;
        }
        waitingPermissionReads.delete(this);
        clearTimeout(this.timer);

        // Fresh reads retain their original admission contract. Ordinary batches
        // continue charging their logical members through connection acquisition.
        if (!this.batch) this.clearWaitingMembers();
        this.active = true;
        activePermissionReads++;
        this.resolve();
    }

    /** Reject only waiting work; an acquired slot finishes through its existing transaction owner. */
    private expire(): void {
        if (this.released || this.active) return;
        waitingPermissionReads.delete(this);
        clearTimeout(this.timer);
        this.clearWaitingMembers();
        this.released = true;
        this.reject(new PermissionReadAdmissionError());
    }

    /** The connection is ready; these members now execute instead of consuming waiting capacity. */
    beginSnapshot(): void {
        this.clearWaitingMembers();
    }

    /** Release the logical charge exactly once, independently of the snapshot slot. */
    private clearWaitingMembers(): void {
        if (!this.waiting) return;
        waitingPermissionMembers -= this.members;
        this.waiting = false;
    }

    /** Retain this capacity slot until an already queued pool acquisition settles and releases its runner. */
    deferRelease(cleanup: Promise<void>): void {
        this.deferredRelease = cleanup;
    }

    /** Release queued or executing work once, including synchronous input-capture and connection failures. */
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
        this.released = true;
        clearTimeout(this.timer);
        waitingPermissionReads.delete(this);
        this.clearWaitingMembers();
        if (this.active) activePermissionReads--;
        startWaitingPermissionReads();
    }
}

/** Only closed work enters FIFO; forming groups cannot reserve a snapshot slot ahead of fresh callers. */
function startWaitingPermissionReads(): void {
    for (const ticket of waitingPermissionReads) {
        if (activePermissionReads >= settings.value.permissionReadConcurrency) break;
        ticket.start();
    }
}

/** Reserve capacity synchronously, before cloning a possibly large caller-owned selection. */
function reservePermissionRead(batch = false): PermissionReadTicket {

    // Older closed work keeps FIFO priority; a forming batch still consumes bounded logical waiting capacity.
    const immediate = activePermissionReads < settings.value.permissionReadConcurrency && !waitingPermissionReads.size;
    if ((batch || !immediate) && waitingPermissionMembers >= settings.value.permissionReadQueueLimit) {
        throw new PermissionReadAdmissionError();
    }
    return new PermissionReadTicket(immediate, batch);
}

/** Reserve the first ordinary forming member; the evaluator must close it before requesting a snapshot. */
export function reservePermissionReadBatch(): PermissionReadBatchAdmission {
    if (!AppDataSource?.isInitialized) throw new CannotExecuteNotConnectedError();
    return reservePermissionRead(true);
}

export function withPermissionReadSnapshot<T>(action: DatabaseManagerAction<T>): Promise<T>;
export function withPermissionReadSnapshot<T, Input>(action: CapturedPermissionRead<T, Input>, capture: PermissionReadCapture<Input>): Promise<T>;

/** Keep source queries on one admitted repeatable read, with optional synchronous input capture.
 * Admission is bounded before allocation; accepted input is captured before the first await.
 * Neither an admission timeout nor a later permission change cancels an executing transaction. */
export async function withPermissionReadSnapshot<T, Input>(action: CapturedPermissionRead<T, Input>, capture?: PermissionReadCapture<Input>): Promise<T> {

    // Report disconnected storage through the ORM's existing infrastructure error, before opening a snapshot.
    if (!AppDataSource?.isInitialized) throw new CannotExecuteNotConnectedError();
    const ticket = reservePermissionRead();
    let input: Input;
    try {
        input = capture?.() as Input;
    } catch (error) {

        // Capacity was reserved before cloning; capture failure owns no connection.
        ticket.release();
        throw error;
    }
    return ticket.run(manager => action(manager, input));
}

/** Acquire and release only after admission; connection failure cannot strand a later pool acquisition. */
async function readAdmittedSnapshot<T>(action: DatabaseManagerAction<T>, ticket: PermissionReadTicket): Promise<T> {
    if (performance.now() >= ticket.deadline) throw new PermissionReadAdmissionError();
    const runner = AppDataSource.createQueryRunner();
    let connectionTimer: ReturnType<typeof setTimeout> | undefined;
    let deferredRelease = false;
    try {

        // Pool acquisition can reject before TypeORM wraps a query error. Normalize only that infrastructure
        // phase; callback/programming failures retain their original identity through the ORM transaction owner.
        try {
            const connecting = runner.connect();
            const connected = await Promise.race([
                connecting.then(() => true),
                new Promise<false>(resolve => {

                    // Select timeout without cancelling mysql2's acquisition;
                    // the caller below retains and releases any late connection.
                    connectionTimer = setTimeout(() => resolve(false), Math.max(0, ticket.deadline - performance.now()));
                }),
            ]);
            if (!connected) {

                // mysql2 cannot cancel its queued acquisition. Retain admission
                // until it settles, then release the late connection without
                // running the callback or opening a transaction on that connection.
                deferredRelease = true;
                ticket.deferRelease(connecting.then(() => runner.release(), () => runner.release()));
                throw new PermissionReadAdmissionError();
            }

            // A busy event loop can delay timer delivery; an already elapsed
            // admission deadline must not begin a transaction just because its
            // connection promise settled before that delayed timer callback.
            if (performance.now() > ticket.deadline) throw new PermissionReadAdmissionError();
        } catch (error) {
            if (error instanceof PermissionReadAdmissionError) throw error;
            throw new CannotExecuteNotConnectedError();
        } finally {
            clearTimeout(connectionTimer);
        }
        ticket.beginSnapshot();
        return await runner.manager.transaction('REPEATABLE READ', action);
    } finally {

        // The manager reuses this runner, so this owner releases it after both successful and failed snapshots.
        if (!deferredRelease) await runner.release();
    }
}

