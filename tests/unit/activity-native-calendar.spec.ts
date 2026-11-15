/**
 * Compares shared civil-calendar arithmetic with actual Activity/Event presentation across real Node timezone
 * settings.
 * One isolated child loads production modules and evaluates UTC, Berlin and Los Angeles dates around DST, an ordinary
 * period and an early-year boundary.
 * Independently stated week/day/label results distinguish civil dates from instant timestamps, and observed offsets
 * establish that multiple effective zones were exercised.
 * The bounded child owns timezone changes without mutating Vitest workers or opening a database; this suite does not
 * render a Vue component or initialize HTTP.
 */

import type {ActivityNativeCalendarCalendarComparisonsZoneStartDate} from '../../src/types/tests/TestDomainTypes';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {describe, expect, it} from 'vitest';

/**
 * Run real shared calendar and Activity/Event presentation modules once in an isolated ts-node child.
 * The embedded script varies only the child's TZ and returns observed civil weeks, labels, timestamps and effective
 * offsets for independent expectations.
 * Propagate launch/nonzero failures and decode successful JSON; the existing child budget bounds a stuck comparison
 * without changing worker timezone or opening persistence.
 */
function calendarComparisons() {
    const script = `
        const {addCivilDays, civilDateWeeks} = require('./src/common/lib/civilDate');
        const {activityCreationWeeks, activityDateLabel, activityDayLabel} = require('./src/frontend/features/activity/presentation');
        const {formatEventCivilDate, formatEventDate, formatEventTimestamp} = require('./src/frontend/features/event/presentation');
        const results = [];
        for (const zone of ['UTC', 'Europe/Berlin', 'America/Los_Angeles']) {
            process.env.TZ = zone;
            if (addCivilDays('2027-03-28', 1) !== '2027-03-29' || addCivilDays('2027-11-01', -1) !== '2027-10-31') {
                throw new Error('Calculation-day stepping changed across the real DST zone: ' + zone);
            }
            for (const [startDate, endDate] of [
                ['2027-03-20', '2027-03-31'],
                ['2027-10-23', '2027-11-03'],
                ['2030-06-01', '2030-06-02'],
                ['1000-01-01', '1000-01-02'],
            ]) {
                results.push({zone, startDate, endDate, offset: new Date('2027-03-31T00:00:00Z').getTimezoneOffset(),
                    projection: civilDateWeeks(startDate, endDate),
                    creation: activityCreationWeeks(startDate, endDate),
                    activityDate: activityDateLabel('2030-06-01', 'en'), activityDay: activityDayLabel('2030-06-01', 'en'),
                    eventFull: formatEventCivilDate('2030-06-01', 'en'), eventDate: formatEventDate('2030-06-01', 'de'),
                    timestamp: formatEventTimestamp('2030-06-01T00:00:00Z', 'en')});
            }
        }
        process.stdout.write(JSON.stringify(results));
    `;

    // The child loads normal production modules without opening a database or
    // HTTP application. Synthetic civil dates exercise actual presentation logic.
    const result = spawnSync(process.execPath, ['--require', 'ts-node/register/transpile-only', '-e', script], {
        cwd: resolve('.'), encoding: 'utf8', timeout: 30_000,
        env: {...process.env, TS_NODE_PROJECT: resolve('tsconfig.server.json'), TZ: 'UTC', DOTENV_CONFIG_QUIET: 'true'},
    });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(result.stderr || 'Calendar comparison process failed.');
    return JSON.parse(result.stdout) as Array<ActivityNativeCalendarCalendarComparisonsZoneStartDate>;
}

/**
 * Compare real timezone-sensitive presentation with independently stated civil weeks and labels from one
 * isolated source-module child.
 */
describe('civil calendar and timestamp presentation', () => {

    /**
     * Inspect twelve zone/date observations, literal clipped Monday weeks and localized labels, then
     * distinguish civil dates from viewer-zone timestamps.
     */
    it('keeps common weeks and Vue creation identical across real timezone/DST transitions and instant boundaries', () => {
        const results = calendarComparisons();
        expect(results).toHaveLength(12);

        // Keep expected grouping independent of production stepping, including both DST windows and an early-year Monday boundary.
        const expectedWeeks = {
            '2027-03-20': [
                {start: '2027-03-15', days: ['2027-03-20', '2027-03-21']},
                {start: '2027-03-22', days: ['2027-03-22', '2027-03-23', '2027-03-24', '2027-03-25', '2027-03-26', '2027-03-27', '2027-03-28']},
                {start: '2027-03-29', days: ['2027-03-29', '2027-03-30', '2027-03-31']},
            ],
            '2027-10-23': [
                {start: '2027-10-18', days: ['2027-10-23', '2027-10-24']},
                {start: '2027-10-25', days: ['2027-10-25', '2027-10-26', '2027-10-27', '2027-10-28', '2027-10-29', '2027-10-30', '2027-10-31']},
                {start: '2027-11-01', days: ['2027-11-01', '2027-11-02', '2027-11-03']},
            ],
            '2030-06-01': [{start: '2030-05-27', days: ['2030-06-01', '2030-06-02']}],
            '1000-01-01': [{start: '0999-12-30', days: ['1000-01-01', '1000-01-02']}],
        };

        // Check shared arithmetic and browser presentation against the same literal civil oracle in every effective child timezone.
        for (const result of results) {
            expect(result.projection.length, result.zone + ' ' + result.startDate).toBeGreaterThan(0);
            expect(result.projection, result.zone + ' ' + result.startDate + ' ' + result.endDate)
                .toEqual(expectedWeeks[result.startDate as keyof typeof expectedWeeks]);
            expect(result.creation).toEqual(result.projection.map(week => week.days));
            expect(result.activityDate).toBe('6/1/2030');
            expect(result.activityDay).toBe('Sat');
            expect(result.eventFull).toBe('Saturday, June 1, 2030');
            expect(result.eventDate).toBe('1.6.2030');
        }

        // Distinct effective offsets establish that this compares real local
        // Date behavior, rather than repeated executions in one UTC zone.
        expect(new Set(results.map(result => result.offset)).size).toBe(3);

        // The civil week begins Monday independently of the viewer timezone.
        const negative = results.find(result => result.zone === 'America/Los_Angeles' && result.startDate === '2030-06-01')!;
        expect(negative.projection).toEqual([{start: '2030-05-27', days: ['2030-06-01', '2030-06-02']}]);

        // Timestamp presentation remains an instant in the viewer's real zone.
        expect(negative.timestamp).toContain('5/31/2030');
        expect(results.find(result => result.zone === 'Europe/Berlin')!.timestamp).toContain('6/1/2030');
    }, 40_000);
});
