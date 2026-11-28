/**
 * Provides the actual public entry boundary for fresh permission snapshots and forming ordinary-read batches.
 * Existing normalized evaluation, discovery and inspection callers use these entry functions without activating new routes.
 * Retain the disconnected datasource check, reserve bounded admission before synchronous input capture, and delegate one
 * accepted action to its ticket. The admission owner keeps queue/capacity state and the snapshot owner keeps connection/
 * transaction cleanup. Import datasource initialization before admission to preserve the existing module-loading boundary.
 */

import type {CapturedPermissionRead, PermissionReadCapture, PermissionReadBatchAdmission} from '../../../../../../types/server/PermissionTypes';
import type {DatabaseManagerAction} from '../../../../../../types/server/UtilTypes';
import {CannotExecuteNotConnectedError, type EntityManager} from 'typeorm';
import {AppDataSource} from '../../../dataSource';
import {reservePermissionRead} from './admission';

/**
 * Reserve the first ordinary batching member before the evaluator retains its input or settlement callback.
 * Require the actual datasource to be initialized, then create a forming ticket against the shared logical waiting limit.
 * The returned include/run surface retains the first deadline: include charges each later member and run closes the group
 * before FIFO admission. Reservation opens no connection, executes no policy query and cannot activate normalized routes.
 */
export function reservePermissionReadBatch(): PermissionReadBatchAdmission {

    // Refuse disconnected storage before charging the first forming member; no pool acquisition begins here.
    if (!AppDataSource?.isInitialized) throw new CannotExecuteNotConnectedError();
    return reservePermissionRead(true);
}

/**
 * Run the supplied manager-only action on one fresh admitted repeatable-read snapshot.
 * Require initialized storage and reserve bounded shared capacity before requesting a connection; no input capture is supplied
 * by this overload. The caller retains any closed-over data, while the ticket/snapshot owners preserve deadline, transaction
 * completion and late-acquisition cleanup. Return its actual result or failure without cancelling an executing action.
 */
export function withPermissionReadSnapshot<T>(action: DatabaseManagerAction<T>): Promise<T>;

/**
 * Capture Input synchronously after bounded reservation, then pass it with the held manager to action.
 * The supplied capture owns any copying/freezing and runs before the first asynchronous yield; this owner forwards its result
 * unchanged. This owner invokes no capture when storage/capacity refuses, and capture failure releases the ticket
 * without acquiring a connection. Return the actual repeatable-read result under the same snapshot/cleanup contract as point reads.
 */
export function withPermissionReadSnapshot<T, Input>(action: CapturedPermissionRead<T, Input>, capture: PermissionReadCapture<Input>): Promise<T>;

/**
 * Run action on one fresh admitted repeatable-read snapshot, optionally capturing its Input synchronously.
 * Reject disconnected storage first, then reserve capacity before invoking capture and before the first asynchronous yield.
 * Pass the captured value unchanged alongside the held manager; the caller decides what its capture detaches or freezes.
 * A capture exception releases its ticket without acquiring a connection. Ticket/snapshot owners retain FIFO, deadline,
 * transaction and late-acquisition cleanup; neither later permission changes nor admission expiry cancel executing action.
 */
export async function withPermissionReadSnapshot<T, Input>(action: CapturedPermissionRead<T, Input>, capture?: PermissionReadCapture<Input>): Promise<T> {

    // Report disconnected storage through the ORM's existing infrastructure error, before opening a snapshot.
    if (!AppDataSource?.isInitialized) throw new CannotExecuteNotConnectedError();

    // Reserve before optional input allocation. A capture failure releases the synchronous charge before any connection work.
    const ticket = reservePermissionRead();
    let input: Input;
    try {
        input = capture?.() as Input;
    } catch (error) {

        // Capacity was reserved before cloning; capture failure owns no connection.
        ticket.release();
        throw error;
    }

    // The one ticket supplies the held manager; forward the already captured value without rereading caller state after waiting.
    return ticket.run(manager => action(manager, input));
}
