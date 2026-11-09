/** Allocation worker retirement must not settle a replacement worker's requests. */
import {afterEach, expect, it, vi} from 'vitest';
import fs from 'node:fs';
import {Worker} from 'node:worker_threads';
import {RecommendationWorkerExecutor} from '../../src/backend/modules/activity/recommendationWorkerExecutor';
import type {AutoAssignmentContext} from '../../src/types/ActivityTypes';

vi.mock('node:worker_threads', async () => {
    const {EventEmitter} = await import('node:events');
    return {Worker: vi.fn(function createWorkerDouble() {
        return Object.assign(new EventEmitter(), {postMessage: vi.fn()});
    })};
});

afterEach(() => vi.restoreAllMocks());

it('ignores retired worker events while a replacement request is pending', async () => {
    vi.spyOn(fs, 'existsSync').mockReturnValue(true);
    const executor = new RecommendationWorkerExecutor();
    const context: AutoAssignmentContext = {plan: {assignmentMode: 'REQUIRED', generalRequiredShifts: 0,
            roundingMode: 'CEIL', startDate: '2030-06-01', endDate: '2030-06-02', allowOverfillAfterFull: false,
            allowArrivalDayEvening: false, allowDepartureDayMorning: false},
        slots: [], participants: [], roleRequirements: [], overrides: [], stayRequirements: [], existingAssignments: {}};

    // Observe the first rejection before allowing the coordinator to start replacement work.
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
