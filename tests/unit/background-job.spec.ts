/**
 * Checks the configured background-job owner used by independent application maintenance tasks.
 * Fake timers and controlled task promises expose immediate catch-up, one unreferenced interval, disposal during
 * startup and recovery after scheduled rejection.
 * The cases distinguish a startup failure from later reported failures and ensure invalid cadence never dispatches
 * work.
 * Every created job is closed and timer mocks restored; the suite starts no application service or database job.
 */

import type {HourlyJobRun} from '../../src/types/server/UtilTypes';
import type {TestVoidCallback} from '../../src/types/tests/TestTypes';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {createHourlyJob} from '../../src/backend/modules/lib/jobs';

const jobs: HourlyJobRun[] = [];

/**
 * Close every starter registered by the preceding case before restoring mocked timer functions and real time.
 * Splicing the shared array empties this fixture ownership list even if no scheduled tick ran.
 * This hook performs no production task, database teardown or task-result validation.
 */
afterEach(() => {

    // Retire the registered job owners while their actual fake timer functions are still installed.
    for (const job of jobs.splice(0)) job.close();

    // Restore spied functions before switching this fixture back to real time.
    vi.restoreAllMocks();
    vi.useRealTimers();
});

/**
 * Inspect the actual shared maintenance starter under fake time and controlled task completion.
 * Cases distinguish immediate catch-up, one unreferenced interval, startup rejection and permanent closure.
 * Each created starter is registered for cleanup; no real maintenance task, datasource or application server runs.
 */
describe('shared configured background job owner', () => {

    /**
     * Start the same real job twice with a resolved task and an explicit 1234-ms interval supplier.
     * Require two immediate calls but one unreferenced timer, then one scheduled call after advancing fake time.
     * Repeated closure must prevent later ticks and reject another start without reporting a scheduled failure.
     */
    it('catches up on each start, schedules one unreferenced timer and disposes it', async () => {

        // Observe interval registration independently from task calls while fake time controls scheduled dispatch.
        vi.useFakeTimers();
        const register = vi.spyOn(global, 'setInterval');
        const task = vi.fn().mockResolvedValue(undefined);
        const report = vi.fn();
        const job = createHourlyJob(task, report, () => 1234);
        jobs.push(job);

        // Every deliberate start catches up immediately, while repeated starts share one retained timer.
        await job();
        await job();
        expect(task).toHaveBeenCalledTimes(2);
        expect(register).toHaveBeenCalledOnce();
        expect(register).toHaveBeenCalledWith(expect.any(Function), 1234);
        expect(register.mock.results[0]!.value.hasRef()).toBe(false);

        // Advance one cadence for the scheduled call, then close twice and verify permanent disposal.
        await vi.advanceTimersByTimeAsync(1234);
        expect(task).toHaveBeenCalledTimes(3);
        job.close();
        job.close();
        await vi.advanceTimersByTimeAsync(2468);
        expect(task).toHaveBeenCalledTimes(3);
        expect(report).not.toHaveBeenCalled();
        await expect(job()).rejects.toThrow('closed');
    });

    /**
     * Make the first immediate task reject with a captured Error, then allow a fresh start to succeed.
     * Require no interval after startup rejection and the exact later scheduled error passed to its reporter.
     * A subsequent tick still runs under the one retained interval, proving task failure does not disable scheduling.
     */
    it('does not register after startup failure and reports scheduled failures without disabling later runs', async () => {

        // Prepare a captured startup failure before allocating the real bound job.
        vi.useFakeTimers();
        const register = vi.spyOn(global, 'setInterval');
        const failure = new Error('maintenance failure');
        const task = vi.fn().mockRejectedValueOnce(failure).mockResolvedValue(undefined);
        const report = vi.fn();
        const job = createHourlyJob(task, report, () => 20);
        jobs.push(job);

        // Startup refusal must leave no timer; a later successful start may register its one interval.
        await expect(job()).rejects.toBe(failure);
        expect(register).not.toHaveBeenCalled();
        await job();
        task.mockRejectedValueOnce(failure);

        // A scheduled rejection is reported without removing the interval needed by the following tick.
        await vi.advanceTimersByTimeAsync(20);
        expect(report).toHaveBeenCalledExactlyOnceWith(failure);
        await vi.advanceTimersByTimeAsync(20);
        expect(task).toHaveBeenCalledTimes(4);
        expect(register).toHaveBeenCalledOnce();
    });

    /**
     * Hold the immediate task on an owned Promise and close the starter before releasing that task.
     * Require the in-progress start to finish normally without installing any interval after closure.
     * The barrier controls task completion only; closure neither cancels that Promise nor fabricates a task result.
     */
    it('never installs a timer when disposed during immediate catch-up', async () => {

        // Retain the immediate task until this case explicitly resolves its completion barrier.
        vi.useFakeTimers();
        const register = vi.spyOn(global, 'setInterval');
        let finish!: TestVoidCallback;
        const pending = new Promise<void>(

            /**
             * Retain this task Promise resolver as finish without completing catch-up during construction.
             * The owning case closes its starter first and then explicitly calls this resolver.
             * This executor creates no timer, task rejection or application maintenance operation.
             */
            resolve => { finish = resolve; });
        const job = createHourlyJob(() => pending, vi.fn(), () => 20);
        jobs.push(job);
        const starting = job();

        // Close during the pending catch-up before releasing and observing its real completion.
        job.close();
        finish();
        await starting;
        expect(register).not.toHaveBeenCalled();
    });

    /**
     * Use interval as a zero, fractional or out-of-Node-range cadence from the real starter supplier.
     * Require the exact invalid-interval category before the task runs and leave no fake timer registered.
     * These explicit unsupported inputs protect admission without widening task or framework execution budgets.
     */
    it.each([0, 1.5, 2147483648])('rejects an unsupported configured interval %s before running work', async interval => {

        // Select each explicit unsupported cadence under fake time before starting its bound job.
        vi.useFakeTimers();
        const task = vi.fn();
        const job = createHourlyJob(task, vi.fn(), () => interval);
        jobs.push(job);

        // Invalid cadence must refuse before task execution or timer registration.
        await expect(job()).rejects.toThrow('interval');
        expect(task).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });
});
