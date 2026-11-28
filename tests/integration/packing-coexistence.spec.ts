/**
 * Exercises native and versioned Packing operations together on real transactional locks and foreign keys.
 * Named SQL-dispatch milestones position actual assignment, item and deletion operations in adversarial
 * orders; no query, repository, lock or commit is replaced. The scenarios preserve native shared-root
 * assignment concurrency, missing-item outcomes, unlocked removals and last-writer item behavior while
 * versioned root/item commands overlap. Each schedule releases its own barriers, awaits every started
 * transaction and restores the original logger on failure. Guarded schema setup and drain hooks own the
 * fixture lifetime; observed dispatch identifies scheduling progress, not proof that a lock was acquired.
 */

import type {TestVoidCallback, TestValueConsumer} from '../../src/types/tests/TestTypes';
import type {TestPackingCoexistenceOnQuery, TestPackingCoexistenceMode} from '../../src/types/tests/TestDomainTypes';
import type {EntityManager, Logger} from 'typeorm';
import {captureApiSessionAdmission} from '../../src/backend/modules/api/session';
import {getLockedListAssignment} from '../../src/backend/modules/database/services/lists/ListService';
import {patchPermissionListItem} from '../../src/backend/modules/lists/management/itemCommands';
import {readPermissionListItemEditBaseline} from '../../src/backend/modules/lists/reading';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {randomUUID} from 'node:crypto';
import * as packingController from '../../src/backend/controller/lists/packing';

import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {PackingAssignment} from '../../src/backend/modules/database/entities/packing/PackingAssignment';
import {PackingList} from '../../src/backend/modules/database/entities/packing/PackingList';
import * as packingService from '../../src/backend/modules/database/services/lists/PackingService';
import * as lifecycleService from '../../src/backend/modules/database/services/EntityLifecycleService';
import {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {createPackingListWithItem, persistIntegrationPermissionSession, persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {
    closeIntegrationDatabase, drainIntegrationDatabaseFixtures, initializeIntegrationDatabase,
    withIntegrationDatabaseFixture,
} from '../support/database';
import {isSharedLockQuery} from '../support/queryScheduling';

let owner: Profile;
let participant: Profile;

/**
 * Create one externally released promise for a concrete database scheduling observation.
 * The returned release resolves the same promise idempotently; callers must release owned fixture holds
 * in finally and await all real operations. This helper owns no timer, query, lock or automatic retry.
 */
function milestone() {
    let release!: TestVoidCallback;
    const promise = new Promise<void>(

        /**
         * Capture the resolver for the newly constructed scheduling promise in its enclosing milestone.
         * Promise construction calls this synchronously, making release available before the helper returns.
         * The callback does not resolve early or report database progress without an explicit caller signal.
         */
        function captureRelease(resolve) { release = resolve; });
    return {promise, release};
}

/**
 * Await a supplied scheduling promise, using description to identify a missing real SQL observation.
 * A separate three-second rejection leaves time for finally to release locks before the existing case
 * budget expires. Always clear the owned timer; the helper never cancels the underlying database work.
 */
async function waitForMilestone(signal: ReturnType<typeof milestone>, description: string): Promise<void> {
    let timeout: ReturnType<typeof setTimeout> | undefined;

    /**
     * Connect the milestone's settlement to this wait promise and install its owned failure timer.
     * Resolve/reject are the current wait's continuations; the enclosing finally clears the timer on either
     * outcome. The original signal and database operation retain their independent lifetime and verdict.
     */
    function wait(resolve: TestVoidCallback, reject: TestValueConsumer<Error>) {

        // Fail before Vitest's ordinary five-second test deadline so finally can
        // release fixture locks and await all real transactions before teardown.
        timeout = setTimeout(

            /**
             * Reject the scheduling wait with the specific observation that never arrived before its fixture timer.
             * The enclosing case then releases its held barrier and awaits real transactions in finally.
             * This callback neither releases a database lock itself nor changes Vitest's existing case budget.
             */
            function missingMilestone() { reject(new Error(`Missing lock milestone: ${description}`)); }, 3000);
        signal.promise.then(resolve, reject);
    }
    try {
        await new Promise<void>(wait);
    } finally {
        if (timeout !== undefined) clearTimeout(timeout);
    }
}

/**
 * Install a temporary forwarding TypeORM logger and return its exact restoration callback.
 * Invoke onQuery for dispatched SQL with positional parameters only, while forwarding every original
 * argument to the prior logger. No query is intercepted or delayed; cases own restoration after all work
 * settles, and observation means dispatch rather than successful execution or acquired lock.
 */
function observePackingQueries(onQuery: TestPackingCoexistenceOnQuery) {

    // Observe only the real driver's dispatch notifications and retain its existing diagnostic delivery.
    const original = AppDataSource.logger;
    const observer: Logger = {

        /**
         * Observe SQL dispatch and expose positional values to the schedule's milestone detector.
         * Named parameter objects remain absent from that detector, while the original logger still receives
         * the untouched query, parameters and runner. Database execution and errors remain entirely TypeORM-owned.
         */
        logQuery(query, parameters, runner) {

            // TypeORM also permits named parameter objects. Only its positional
            // INSERT values identify our milestones; the original logger receives
            // every original argument regardless of parameter representation.
            onQuery(query, Array.isArray(parameters) ? parameters : undefined);
            original.logQuery(query, parameters, runner);
        },

        /**
         * Forward the actual SQL error, query, parameters and runner to the previously installed logger.
         * The observer adds no synthetic success, retry or error suppression and does not invoke scheduling
         * milestones for an error notification. Original logging behavior remains part of the fixture boundary.
         */
        logQueryError(error, query, parameters, runner) { original.logQueryError(error, query, parameters, runner); },

        /**
         * Forward TypeORM's actual elapsed time, slow query, values and runner to the prior logger.
         * This method does not delay the operation or substitute a timing assertion for the real lock schedule.
         * The temporary observer preserves the surrounding datasource's slow-query reporting behavior.
         */
        logQuerySlow(time, query, parameters, runner) { original.logQuerySlow(time, query, parameters, runner); },

        /**
         * Forward schema-build messages and their runner to the original datasource logger unchanged.
         * Schema preparation remains guarded by the shared fixture owner, outside the milestone detector.
         * No schema work is created, suppressed or treated as evidence of an assignment transaction here.
         */
        logSchemaBuild(message, runner) { original.logSchemaBuild(message, runner); },

        /**
         * Forward migration messages and their runner to the logger captured before observation began.
         * The observer executes no migration and does not reinterpret a message as successful schema preparation.
         * This preserves logging behavior if TypeORM emits such a notification during the owned fixture lifetime.
         */
        logMigration(message, runner) { original.logMigration(message, runner); },

        /**
         * Forward TypeORM's supplied log level, message and runner to the captured original logger.
         * Generic logging has no scheduling side effect and cannot release a query milestone by itself.
         * The observer retains normal diagnostic reporting while cases inspect real persistence separately.
         */
        log(level, message, runner) { original.log(level, message, runner); },
    };

    // Publish this temporary observer only after its forwarding methods are complete; the case owns restoration.
    AppDataSource.logger = observer;

    /**
     * Restore exactly the datasource logger captured before this query observer was installed.
     * The owning case invokes this only after releasing barriers and awaiting every started transaction,
     * including failure paths. This callback closes observation; it does not cancel SQL or close the datasource.
     */
    return function restoreLogger() { AppDataSource.logger = original; };
}

/**
 * Recognize Packing-list lock SQL for the requested read or write milestone mode.
 * Read detection delegates to the existing shared-lock spelling matcher; write detection retains FOR UPDATE.
 * The result describes dispatched SQL text only and cannot establish that a competing lock was acquired.
 */
function isRootLock(query: string, mode: TestPackingCoexistenceMode): boolean {
    return query.includes('`packing_lists`') && (mode === 'read' ? isSharedLockQuery(query) : query.includes('FOR UPDATE'));
}

/**
 * Recognize a Packing assignment INSERT whose positional values include the selected item ID.
 * Query and parameters come from the real forwarding logger; absent or nonmatching values do not signal.
 * This is a fixture scheduling discriminator, without replacing insertion, uniqueness or foreign-key checks.
 */
function isAssignmentInsert(query: string, parameters: unknown[] | undefined, itemId: string): boolean {
    return query.startsWith('INSERT INTO') && query.includes('`packing_assignments`') && Boolean(parameters?.includes(itemId));
}

/**
 * Start a real READ COMMITTED transaction holding the prepared participant Profile exclusively.
 * Signal acquired only after the ORM returns that locked row, then wait for the supplied release barrier.
 * The resulting promise settles with transaction completion; the owning case must release/await it even
 * when another observation fails, preserving the actual assignment foreign-key wait.
 */
function holdParticipantLock(acquired: ReturnType<typeof milestone>, release: ReturnType<typeof milestone>): Promise<void> {

    /**
     * Acquire this fixture participant's real pessimistic write lock on the supplied transaction manager.
     * Assert the Profile exists before publishing acquisition, then retain the transaction until release.
     * The enclosing datasource transaction owns commit/rollback; no substitute lock or artificial insert is used.
     */
    async function holdProfile(manager: EntityManager) {
        const row = await manager.getRepository(Profile).findOne({where: {id: participant.id}, lock: {mode: 'pessimistic_write'}});
        expect(row).not.toBeNull();

        // Publish actual Profile-lock acquisition only after the ORM query returns, then wait without committing.
        acquired.release();
        await release.promise;
    }
    return AppDataSource.transaction('READ COMMITTED', holdProfile);
}

/**
 * Initialize the guarded disposable schema and persist distinct owner and participant account Profiles.
 * Cases allocate their own lists, assignments and barriers after this shared actor preparation.
 * The tracked setup wrapper retains actual completion and failures under the unchanged hook budget.
 */
async function prepareNativeIntegrationFixture(): Promise<void> {
    await initializeIntegrationDatabase();
    owner = await persistIntegrationProfile({name: 'Packing coexistence owner'});
    participant = await persistIntegrationProfile({name: 'Packing coexistence participant'});
}
beforeAll(

    /**
     * Run the named guarded schema/account setup through the tracked integration fixture owner.
     * Await its real completion under the existing setup budget before any lock schedule allocates resources.
     * No logger observer or held transaction is shared across cases by this hook.
     */
    async () => { await withIntegrationDatabaseFixture(prepareNativeIntegrationFixture)(); }, 120_000);
beforeEach(drainIntegrationDatabaseFixtures);
afterEach(drainIntegrationDatabaseFixtures);
afterAll(

    /**
     * Await all tracked coexistence work before closing this file's datasource.
     * Each schedule first releases its own holds and settles started transactions; drain keeps a runner
     * deadline from closing connections under unfinished SQL and does not replace the original test outcome.
     */
    async () => {
        await drainIntegrationDatabaseFixtures();
        await closeIntegrationDatabase();
    });

describe('native and versioned Packing lock coexistence',

    /**
     * Group adversarial real-database schedules covering native and versioned Packing lock compatibility.
     * Each case owns its transactions, SQL observer and barriers rather than depending on another case's order.
     * The group changes no isolation level, test timeout, retry policy or production lock implementation.
     */
    function packingCoexistence() {
        it('commits a native assignment before an overlapping versioned root/item command without a deadlock', withIntegrationDatabaseFixture(

            /**
             * Hold the participant Profile so a native assignment waits at its actual foreign-key insertion.
             * Start the versioned item edit after that dispatch, then release the Profile and await both real writers.
             * Require the assignment and edit to persist together; finally releases/settles every owned promise
             * and restores observation even if a scheduling assertion or production operation rejects.
             */
            async function nativeFirst() {
                const [id, item] = await createPackingListWithItem(owner.id);
                const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
                const baseline = await readPermissionListItemEditBaseline('packing', id, item.id, admission);
                const profileLocked = milestone();
                const releaseProfile = milestone();
                const nativeInsertDispatched = milestone();
                const versionedRootDispatched = milestone();
                const pending: Promise<unknown>[] = [];

                /**
                 * Release the native-insert and versioned-root milestones for matching dispatched SQL in this case.
                 * The selected item ID distinguishes the native insertion; root write SQL identifies the competing edit.
                 * Neither observation claims lock acquisition or prevents normal query execution/logging.
                 */
                function observeNativeFirst(query: string, parameters: unknown[] | undefined) {
                    if (isAssignmentInsert(query, parameters, item.id)) nativeInsertDispatched.release();
                    if (isRootLock(query, 'write')) versionedRootDispatched.release();
                }
                const restoreLogger = observePackingQueries(observeNativeFirst);

                try {
                    pending.push(holdParticipantLock(profileLocked, releaseProfile));
                    await waitForMilestone(profileLocked, 'fixture profile lock');

                    // Start the native operation against its real root/item locks while the separate Profile hold delays insertion.
                    const native = packingController.getAssignmentAccessMapping().assign({itemId: item.id}, participant.id);
                    pending.push(native);
                    await waitForMilestone(nativeInsertDispatched, 'native FK insertion after root/item locks');

                    // Native is held at its actual FK insertion. V1 reaches root X while
                    // native retains root S/item X, then proceeds only after native commits.
                    const versioned = patchPermissionListItem('packing', id, item.id, {description: 'Native-first update'},
                        baseline.editToken, admission);
                    pending.push(versioned);
                    await waitForMilestone(versionedRootDispatched, 'versioned root write lock');
                    releaseProfile.release();
                    await Promise.all(pending);

                    expect(await packingService.getPackingAssignmentCounts(id)).toEqual({[item.id]: 1});
                    expect(await packingService.getPackingItemById(item.id)).toMatchObject({description: 'Native-first update'});
                } finally {
                    releaseProfile.release();
                    await Promise.allSettled(pending);
                    restoreLogger();
                }
            }));

        it('holds native assignment before its item lock until the versioned root/item command commits', withIntegrationDatabaseFixture(

            /**
             * Hold the real item row before starting a versioned command that already acquires the root exclusively.
             * Observe native assignment queuing at its shared root before releasing the item and awaiting both writers.
             * Persisted assignment count and description must survive the schedule; finally releases the hold,
             * settles all started operations and restores logging without cancelling real database work.
             */
            async function versionedFirst() {
                const [id, item] = await createPackingListWithItem(owner.id);
                const admission = captureApiSessionAdmission(await persistIntegrationPermissionSession(owner));
                const baseline = await readPermissionListItemEditBaseline('packing', id, item.id, admission);
                const fixtureItemLocked = milestone();
                const releaseItem = milestone();
                const versionedItemDispatched = milestone();
                const nativeRootDispatched = milestone();
                const pending: Promise<unknown>[] = [];

                /**
                 * Lock this case's actual Packing item through the shared production assignment snapshot owner.
                 * Publish fixture acquisition, then hold the supplied READ COMMITTED transaction until releaseItem resolves.
                 * No assignment is inserted here; the competing native and versioned operations remain production calls.
                 */
                async function holdItem(manager: EntityManager) {
                    await getLockedListAssignment('packing', manager, item.id, owner.id);
                    fixtureItemLocked.release();
                    await releaseItem.promise;
                }
                let versionedStarted = false;

                /**
                 * Observe the versioned item's write-lock dispatch only after that command has been started.
                 * Independently observe native shared-root SQL so the case can release its held item in the intended order.
                 * The callbacks expose dispatch progress only and retain the original query/logger behavior.
                 */
                function observeVersionedFirst(query: string) {
                    if (versionedStarted && query.includes('`packing_items`') && query.includes('FOR UPDATE')) versionedItemDispatched.release();
                    if (isRootLock(query, 'read')) nativeRootDispatched.release();
                }
                const restoreLogger = observePackingQueries(observeVersionedFirst);
                try {
                    pending.push(AppDataSource.transaction('READ COMMITTED', holdItem));
                    await waitForMilestone(fixtureItemLocked, 'fixture item lock');

                    // The real v1 command holds root X while its item query waits on
                    // the fixture. Native must queue at root S, leaving the item available.
                    versionedStarted = true;
                    const versioned = patchPermissionListItem('packing', id, item.id, {description: 'Versioned-first update'},
                        baseline.editToken, admission);
                    pending.push(versioned);
                    await waitForMilestone(versionedItemDispatched, 'versioned item lock after root lock');
                    const native = packingController.getAssignmentAccessMapping().assign({itemId: item.id}, participant.id);
                    pending.push(native);
                    await waitForMilestone(nativeRootDispatched, 'native shared root lock before item');
                    releaseItem.release();
                    await Promise.all(pending);

                    expect(await packingService.getPackingAssignmentCounts(id)).toEqual({[item.id]: 1});
                    expect(await packingService.getPackingItemById(item.id)).toMatchObject({description: 'Versioned-first update'});
                } finally {
                    releaseItem.release();
                    await Promise.allSettled(pending);
                    restoreLogger();
                }
            }));

        it('retains concurrent native assignments on different items of the same list', withIntegrationDatabaseFixture(

            /**
             * Create two items on one list and hold the shared participant Profile to delay both native inserts.
             * Require each insertion dispatch before releasing that Profile, proving neither was serialized behind
             * an exclusive root lock. Await both transactions and reload one assignment per item; cleanup releases
             * and settles pending operations before restoring the logger on every path.
             */
            async function concurrentNativeItems() {
                const [id, first] = await createPackingListWithItem(owner.id);
                const secondId = randomUUID();
                await packingService.createPackingItem(id, {id: secondId, title: 'Second parallel item', maxAssignees: 1}, owner.id);
                const profileLocked = milestone();
                const releaseProfile = milestone();
                const firstInsertDispatched = milestone();
                const secondInsertDispatched = milestone();
                const pending: Promise<unknown>[] = [];

                /**
                 * Signal separate milestones when each selected item's actual native INSERT is dispatched.
                 * The shared logger's positional values distinguish first and second items without replacing either write.
                 * These signals allow the case to detect unwanted root serialization while final ORM reads decide outcomes.
                 */
                function observeParallelAssignments(query: string, parameters: unknown[] | undefined) {
                    if (isAssignmentInsert(query, parameters, first.id)) firstInsertDispatched.release();
                    if (isAssignmentInsert(query, parameters, secondId)) secondInsertDispatched.release();
                }
                const restoreLogger = observePackingQueries(observeParallelAssignments);
                try {
                    pending.push(holdParticipantLock(profileLocked, releaseProfile));
                    await waitForMilestone(profileLocked, 'fixture profile lock');
                    pending.push(packingController.getAssignmentAccessMapping().assign({itemId: first.id}, participant.id));
                    await waitForMilestone(firstInsertDispatched, 'first native insertion');
                    pending.push(packingController.getAssignmentAccessMapping().assign({itemId: secondId}, participant.id));

                    // Both insertions reach the real shared profile FK before release.
                    // An exclusive list lock would prevent the second milestone entirely.
                    await waitForMilestone(secondInsertDispatched, 'second insertion while first still holds root/item locks');
                    releaseProfile.release();
                    await Promise.all(pending);
                    expect(await packingService.getPackingAssignmentCounts(id)).toEqual({[first.id]: 1, [secondId]: 1});
                } finally {
                    releaseProfile.release();
                    await Promise.allSettled(pending);
                    restoreLogger();
                }
            }));

        for (const target of ['item', 'list'] as const) {
            it(`keeps the missing-item outcome when the ${target} is deleted after root discovery`, withIntegrationDatabaseFixture(

                /**
                 * Exercise an absent item, then hold the discovered root while deleting the selected item or list.
                 * Attach both native outcome handlers immediately, wait for its shared-root dispatch and release deletion.
                 * Require the established missing-item rejection and empty persisted item/assignment state; finally
                 * settles deletion and assignment promises before restoring the observer, including failure paths.
                 */
                async function deletionDuringDiscovery() {
                    await expect(packingController.getAssignmentAccessMapping().assign({itemId: randomUUID()}, participant.id))
                        .rejects.toMatchObject({message: 'Packing item not found', status: 404});
                    const [id, item] = await createPackingListWithItem(owner.id);
                    const rootLocked = milestone();
                    const nativeRootDispatched = milestone();
                    const permitDeletion = milestone();
                    const pending: Promise<unknown>[] = [];

                    /**
                     * Acquire this list's real root write lock, signal acquisition and wait for the competing discovery.
                     * After permitDeletion, delete only the case-selected item or whole list on the same manager.
                     * The enclosing real transaction owns commit/rollback and its retained promise remains awaited in finally.
                     */
                    async function deleteLockedTarget(manager: EntityManager) {
                        await manager.getRepository(PackingList).findOne({where: {id}, lock: {mode: 'pessimistic_write'}});
                        rootLocked.release();
                        await permitDeletion.promise;
                        if (target === 'item') await packingService.deletePackingItem(item.id, manager);
                        else await packingService.deletePackingList(id, manager);
                    }

                    /**
                     * Signal when the native operation dispatches its shared Packing-root lock after item discovery.
                     * The case uses that milestone to release a separately held deletion transaction.
                     * This observer makes no database mutation and cannot treat dispatch as successful lock acquisition.
                     */
                    function observeDiscoveredRoot(query: string) {
                        if (isRootLock(query, 'read')) nativeRootDispatched.release();
                    }
                    const restoreLogger = observePackingQueries(observeDiscoveredRoot);
                    try {
                        pending.push(AppDataSource.transaction('READ COMMITTED', deleteLockedTarget));
                        await waitForMilestone(rootLocked, 'fixture root lock');
                        const native = packingController.getAssignmentAccessMapping().assign({itemId: item.id}, participant.id);

                        // Handle the expected rejection immediately while the fixture still
                        // holds its root. Otherwise a fast controller rejection could become
                        // unhandled before the orchestrator reaches its final assertion.
                        const outcome = native.then(

                            /**
                             * Capture the native assignment's actual fulfillment immediately as an explicit fulfilled outcome.
                             * This handler returns observation data without starting another write or changing the original operation.
                             * The surrounding case expects rejection and will fail if this fulfilled alternative is observed.
                             */
                            function assignmentSucceeded() { return {status: 'fulfilled'} as const; },

                            /**
                             * Capture the native assignment's original rejection value immediately in an explicit rejected outcome.
                             * Preserve the error object for the later missing-item assertion, avoiding an unhandled interim rejection.
                             * The handler does not retry, suppress the assertion or convert the expected failure into persisted success.
                             */
                            function assignmentRejected(error: unknown) { return {status: 'rejected', error} as const; },
                        );
                        pending.push(outcome);
                        await waitForMilestone(nativeRootDispatched, 'native root read after item discovery');
                        permitDeletion.release();
                        await Promise.all(pending);
                        expect(await outcome).toMatchObject({status: 'rejected', error: {message: 'Packing item not found', status: 404}});
                        expect(await packingService.getPackingItemById(item.id)).toBeNull();
                        expect(await packingService.getPackingAssignmentCounts(id)).toEqual({});
                    } finally {
                        permitDeletion.release();
                        await Promise.allSettled(pending);
                        restoreLogger();
                    }
                }));
        }

        it('retains native unlocked self-removal and administrator removal while a versioned item snapshot is held', withIntegrationDatabaseFixture(

            /**
             * Seed two real assignments and retain a versioned locked item snapshot while native removals execute.
             * Self-removal and administrator removal must clear the actual rows without introducing an item-lock wait.
             * The enclosing transaction and final independent count protect the existing removal schedule and persistence.
             */
            async function retainRemovalSchedule() {
                const [id, item] = await createPackingListWithItem(owner.id);
                await AppDataSource.getRepository(PackingAssignment).save([
                    {entity: {id}, item: {id: item.id}, profile: {id: participant.id}},
                    {entity: {id}, item: {id: item.id}, profile: {id: owner.id}},
                ]);
                const ownerAssignment = (await packingService.getPackingAssignmentCounts(id))[item.id];
                expect(ownerAssignment).toBe(2);

                await lifecycleService.withLockedArchiveTarget({type: 'packing', id},

                    /**
                     * Read the real locked item/count snapshot on the supplied lifecycle manager, then invoke native removals.
                     * The first removes the participant's own assignment; the second uses the remaining saved assignment ID.
                     * Reload inside that manager to require zero rows while the snapshot lock is still held.
                     */
                    async function observeRemoval(manager) {
                        const snapshot = await getLockedListAssignment('packing', manager, item.id, participant.id);
                        expect(snapshot.count).toBe(2);
                        await packingController.getAssignmentAccessMapping().unassign({itemId: item.id}, participant.id);
                        const remaining = await packingService.getPackingAssignmentById(
                            (await manager.getRepository(PackingAssignment).findOneByOrFail({profile: {id: owner.id}, item: {id: item.id}})).id,
                            manager);
                        await packingController.deleteAssignment(String(remaining!.id));
                        expect(await manager.getRepository(PackingAssignment).countBy({item: {id: item.id}})).toBe(0);
                    });
                expect(await packingService.getPackingAssignmentCounts(id)).toEqual({});
            }));

        it('keeps a native item overwrite after the versioned item transaction without deleting assignments', withIntegrationDatabaseFixture(

            /**
             * Hold a real versioned item transaction before starting the native title overwrite.
             * Release the first writer, await both and require the native last title while preserving the assignment.
             * A race guard detects bypass of the held item; finally releases the barrier and settles every started
             * writer rather than abandoning transaction cleanup after an assertion or deadline failure.
             */
            async function serializeNativeItemWrite() {
                const [id, item] = await createPackingListWithItem(owner.id);
                await packingController.getAssignmentAccessMapping().assign({itemId: item.id}, participant.id);
                const itemLocked = milestone();
                const releaseVersioned = milestone();
                const versioned = lifecycleService.withLockedArchiveTarget({type: 'packing', id},

                    /**
                     * Acquire the real item snapshot within the supplied root lifecycle transaction, then signal itemLocked.
                     * Wait for releaseVersioned before writing this case's versioned title through the actual DBAL owner.
                     * The outer transaction retains commit/rollback and supplies the competing native writer's real wait.
                     */
                    async function saveVersionedItem(manager) {
                        await getLockedListAssignment('packing', manager, item.id, owner.id);
                        itemLocked.release();
                        await releaseVersioned.promise;
                        await packingService.updatePackingItem(item.id, {title: 'Versioned item'}, manager);
                    });

                // Retain both writer promises so a failed schedule guard still releases and settles their real transactions.
                let native: ReturnType<typeof packingController.updateItemAttr> | undefined;
                try {
                    await Promise.race([itemLocked.promise, versioned.then(

                        /**
                         * Reject the schedule if the real versioned writer finishes before publishing its held-item milestone.
                         * This completion branch races the milestone only to expose a bypass; it does not manufacture lock acquisition
                         * or cancel either writer. The owning case's finally releases the barrier and settles every started transaction.
                         */
                        () => { throw new Error('Versioned writer bypassed the held item'); })]);
                    native = packingController.updateItemAttr(item.id, {field: 'title', value: 'Native last writer'});
                    releaseVersioned.release();
                    await Promise.all([native, versioned]);
                    expect(await packingService.getPackingItemById(item.id)).toMatchObject({title: 'Native last writer'});
                    expect(await packingService.getPackingAssignmentCounts(id)).toEqual({[item.id]: 1});
                } finally {
                    releaseVersioned.release();
                    await Promise.allSettled([versioned, ...(native ? [native] : [])]);
                }
            }));
    });
