/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Binds independent process-local maintenance tasks to immediate catch-up and configured intervals.
 * The returned starter validates cadence, awaits catch-up and retains at most one unref'ed timer;
 * its close control stops future scheduling without cancelling a running task. Scheduled failures use
 * the supplied reporter, while overlap/coalescing and database safety remain with each task owner.
 * Construction/import schedules no work, and this owner supplies no cross-process lease or durable completion.
 */

import type {HourlyJobTask, HourlyJobFailureReporter, HourlyJobInterval, HourlyJobRun} from '../../../types/server/UtilTypes';

/**
 * Bind one process-local maintenance starter to task, scheduled failure reporter and interval supplier.
 * Starting validates the configured interval and awaits immediate catch-up before retaining one unref'ed
 * timer. Repeated starts still invoke catch-up; overlap/coalescing belongs to task, and startup failure
 * prevents that invocation from registering a timer. The returned close control stops future scheduling,
 * not an already running task, and this helper provides no cross-process lease or persistent completion.
 */
export function createHourlyJob(task: HourlyJobTask, reportFailure: HourlyJobFailureReporter,
    interval: HourlyJobInterval): HourlyJobRun {
    let timer: NodeJS.Timeout | undefined;
    let closed = false;

    /**
     * Invoke this job's task for a timer tick and report its rejection through the supplied failure reporter.
     * The task retains overlap, retries and database safety; this wrapper adds no serialized queue or replay.
     * A later tick remains independently scheduled, and a reporter that itself throws keeps its own failure
     * behavior rather than being converted into successful task completion.
     */
    async function runScheduled(): Promise<void> {
        try { await task(); }
        catch (error) { reportFailure(error); }
    }

    /**
     * Perform one immediate catch-up and register at most one interval for this bound job owner.
     * Refuse a closed starter or an interval outside Node's positive safe timer range before running task.
     * Await task, then keep an existing timer or skip registration if closure occurred while waiting.
     * Repeated invocation does not skip catch-up, and a rejected catch-up propagates to its startup caller.
     */
    async function startHourlyJob(): Promise<void> {
        if (closed) throw new Error('The background job is closed');
        const milliseconds = interval();

        // Node truncates unsupported intervals, so reject them before catch-up or registration.
        if (!Number.isSafeInteger(milliseconds) || milliseconds < 1 || milliseconds > 2_147_483_647) {
            throw new RangeError('Invalid background job interval');
        }
        await task();

        // A second initialization retains catch-up without creating another timer.
        if (timer || closed) return;
        timer = setInterval(runScheduled, milliseconds);
        timer.unref();
    }

    /**
     * Permanently close this bound job starter and clear its scheduled interval, if one exists.
     * Repeated closure is harmless, and later starts refuse. An already running catch-up/timer task
     * continues under its own completion policy; closure supplies neither cancellation nor rollback.
     */
    startHourlyJob.close = (): void => {
        closed = true;
        clearInterval(timer);
        timer = undefined;
    };
    return startHourlyJob;
}
