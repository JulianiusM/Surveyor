/**
 * Checks allocation executor request ownership when a failed worker is replaced.
 * A controlled EventEmitter replaces only the native Worker boundary, and the compiled-file presence check selects the
 * worker branch.
 * The case awaits the original failure before delivering late retired exit/message events during a replacement
 * request, then observes its matching reply.
 * No worker thread, allocation calculation, persistence or timer-driven generation is exercised by this fixture.
 */
import {afterEach, expect, it, vi} from 'vitest';
import fs from 'node:fs';
import {Worker} from 'node:worker_threads';
import {RecommendationWorkerExecutor} from '../../src/backend/modules/activity/recommendations/recommendationWorkerExecutor';
import type {AutoAssignmentContext} from '../../src/types/server/ActivityTypes';

/**
 * Retain the real EventEmitter behavior while substituting only native Worker construction; the production
 * executor still owns requests and retirement.
 */
vi.mock('node:worker_threads', async () => {
    const {EventEmitter} = await import('node:events');
    return {Worker: vi.fn(

        /**
         * Construct a fresh EventEmitter only for this case's native Worker boundary replacement.
         * Expose an observed postMessage method while letting the test deliver exact error/exit/reply events to each
         * distinct instance.
         * No worker thread, allocator or persistence operation is started, and production executor ownership logic remains
         * under test.
         */
        function createWorkerDouble() {
            return Object.assign(new EventEmitter(), {postMessage: vi.fn()});
        })};
});

/**
 * Restore the file-presence spy after the case; all supplied workers are local EventEmitters rather than native
 * threads.
 */
afterEach(() => vi.restoreAllMocks());

/**
 * Reject and await the first worker request, then require a distinct replacement to ignore retired exit/reply
 * events and settle only its matching reply.
 */
it('ignores retired worker events while a replacement request is pending', async () => {
    vi.spyOn(fs, 'existsSync').mockReturnValue(true);
    const executor = new RecommendationWorkerExecutor();
    const context: AutoAssignmentContext = {plan: {assignmentMode: 'REQUIRED', generalRequiredShifts: 0,
            roundingMode: 'CEIL', startDate: '2030-06-01', endDate: '2030-06-02', allowOverfillAfterFull: false,
            allowArrivalDayEvening: false, allowDepartureDayMorning: false},
        slots: [], participants: [], roleRequirements: [], overrides: [], stayRequirements: [], existingAssignments: {}};

    // Observe the first rejection before asking the executor to start replacement work.
    const first = executor.execute(context);
    const failed = expect(first).rejects.toThrow('worker failed');
    const retired = vi.mocked(Worker).mock.results.at(-1)!.value as Worker;
    retired.emit('error', new Error('worker failed'));
    await failed;

    // A late exit/message from that worker cannot consume the replacement request.
    const second = executor.execute(context);
    const current = vi.mocked(Worker).mock.results.at(-1)!.value as Worker;
    expect(current).not.toBe(retired);
    retired.emit('exit', 1);
    retired.emit('message', {requestId: 2, error: 'obsolete reply'});
    current.emit('message', {requestId: 2, recommendations: []});
    await expect(second).resolves.toEqual([]);
});
