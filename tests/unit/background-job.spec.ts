import type {HourlyJobRun} from '../../src/types/UtilTypes';
import type {TestVoidCallback} from '../../src/types/TestTypes';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {createHourlyJob} from '../../src/backend/modules/lib/util';

const jobs: HourlyJobRun[] = [];

afterEach(() => {
    for (const job of jobs.splice(0)) job.close();
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe('shared configured background job owner', () => {
    it('catches up on each start, schedules one unreferenced timer and disposes it', async () => {
        vi.useFakeTimers();
        const register = vi.spyOn(global, 'setInterval');
        const task = vi.fn().mockResolvedValue(undefined);
        const report = vi.fn();
        const job = createHourlyJob(task, report, () => 1234);
        jobs.push(job);
        await job();
        await job();
        expect(task).toHaveBeenCalledTimes(2);
        expect(register).toHaveBeenCalledOnce();
        expect(register).toHaveBeenCalledWith(expect.any(Function), 1234);
        expect(register.mock.results[0]!.value.hasRef()).toBe(false);
        await vi.advanceTimersByTimeAsync(1234);
        expect(task).toHaveBeenCalledTimes(3);
        job.close();
        job.close();
        await vi.advanceTimersByTimeAsync(2468);
        expect(task).toHaveBeenCalledTimes(3);
        expect(report).not.toHaveBeenCalled();
        await expect(job()).rejects.toThrow('closed');
    });

    it('does not register after startup failure and reports scheduled failures without disabling later runs', async () => {
        vi.useFakeTimers();
        const register = vi.spyOn(global, 'setInterval');
        const failure = new Error('maintenance failure');
        const task = vi.fn().mockRejectedValueOnce(failure).mockResolvedValue(undefined);
        const report = vi.fn();
        const job = createHourlyJob(task, report, () => 20);
        jobs.push(job);
        await expect(job()).rejects.toBe(failure);
        expect(register).not.toHaveBeenCalled();
        await job();
        task.mockRejectedValueOnce(failure);
        await vi.advanceTimersByTimeAsync(20);
        expect(report).toHaveBeenCalledExactlyOnceWith(failure);
        await vi.advanceTimersByTimeAsync(20);
        expect(task).toHaveBeenCalledTimes(4);
        expect(register).toHaveBeenCalledOnce();
    });

    it('never installs a timer when disposed during immediate catch-up', async () => {
        vi.useFakeTimers();
        const register = vi.spyOn(global, 'setInterval');
        let finish!: TestVoidCallback;
        const pending = new Promise<void>(resolve => { finish = resolve; });
        const job = createHourlyJob(() => pending, vi.fn(), () => 20);
        jobs.push(job);
        const starting = job();
        job.close();
        finish();
        await starting;
        expect(register).not.toHaveBeenCalled();
    });

    it.each([0, 1.5, Infinity, 2147483648])('rejects an unsupported configured interval %s before running work', async interval => {
        vi.useFakeTimers();
        const task = vi.fn();
        const job = createHourlyJob(task, vi.fn(), () => interval);
        jobs.push(job);
        await expect(job()).rejects.toThrow('interval');
        expect(task).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });
});
