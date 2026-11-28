/**
 * Runs the existing permission source action on one admitted repeatable-read datasource snapshot.
 * The admission ticket supplies its original monotonic deadline and retains capacity; this owner bounds initial pool
 * acquisition, normalizes only connection-phase failures, and preserves the actual callback transaction boundary.
 * A timed-out queued driver acquisition cannot be cancelled: retain admission until the eventual runner-release attempt
 * settles without invoking action or opening a transaction. Timely admitted transactions keep their normal completion,
 * and awaited runner-release failure can replace an earlier outcome. The reverse ticket reference is type-only.
 */

import type {DatabaseManagerAction} from '../../../../../../types/server/UtilTypes';
import type {PermissionReadTicket} from './admission';
import {CannotExecuteNotConnectedError} from 'typeorm';
import {AppDataSource} from '../../../dataSource';
import {PermissionReadAdmissionError} from '../../../errors';

/**
 * Acquire the existing query runner and execute action only inside this ticket's admitted snapshot lifetime.
 * Check its original monotonic deadline before allocation, then race pool acquisition against the remaining budget. Normalize
 * connection-phase failures to the existing disconnected ORM error while preserving admission timeout identity. A timeout
 * registers late runner cleanup on the ticket and returns promptly without executing action or starting a transaction.
 * For a timely connection, release batch waiting charges, run the actual REPEATABLE READ action and await runner release
 * after settlement. That release can replace an earlier action/acquisition outcome; no timer cancels an executing transaction.
 */
export async function readAdmittedSnapshot<T>(action: DatabaseManagerAction<T>, ticket: PermissionReadTicket): Promise<T> {

    // An elapsed original deadline must refuse even runner allocation; admission has not renewed the caller's budget.
    if (performance.now() >= ticket.deadline) throw new PermissionReadAdmissionError();
    const runner = AppDataSource.createQueryRunner();
    let connectionTimer: ReturnType<typeof setTimeout> | undefined;
    let deferredRelease = false;
    try {

        // Only acquisition failures are normalized here; action errors remain with the actual transaction and final-release owners.
        try {
            const connecting = runner.connect();
            const connected = await Promise.race([
                connecting.then(() => true),
                new Promise<false>(

                    /**
                     * Arrange false settlement at this ticket's remaining original admission budget.
                     * The timer selects a race outcome without cancelling the driver's queued acquisition.
                     * The enclosing snapshot owner clears the timer and retains any eventual runner cleanup.
                     */
                    resolve => {

                        // A late driver acquisition still settles its separate Promise after this timeout wins.
                        connectionTimer = setTimeout(() => resolve(false), Math.max(0, ticket.deadline - performance.now()));
                    }),
            ]);

            if (!connected) {

                // mysql2 cannot cancel its queued acquisition. Retain admission
                // until it settles, then attempt release of its late runner without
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

        // Connection readiness ends remaining batch waiting charges; the active slot spans this actual transaction's settlement.
        ticket.beginSnapshot();
        return await runner.manager.transaction('REPEATABLE READ', action);
    } finally {

        // The manager reuses this runner. Await its release attempt unless deferred; a rejection can replace the earlier outcome.
        if (!deferredRelease) await runner.release();
    }
}
