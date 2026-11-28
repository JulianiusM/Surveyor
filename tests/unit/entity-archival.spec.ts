/**
 * Checks archival date eligibility, inherited archive visibility and the scheduled archival facade as distinct
 * responsibilities.
 * Pure policy cases use saved dates and explicit clocks; runner cases replace only persistence to observe sweep
 * coordination without opening a database.
 * The suite protects disabled configuration, coalesced overlapping sweeps, recovery after rejection and unreferenced
 * hourly timer startup.
 * It does not establish real transactional archive writes, permanent deletion or file cleanup; those belong to
 * persistence/workflow fixtures.
 */

import type {TestValueConsumer} from '../../src/types/tests/TestTypes';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
    archiveKey, automaticArchiveCutoff, isEffectivelyArchived, isHiddenInOverview,
} from '../../src/backend/modules/archive/policy';

// These cases exercise pure policy and runner coordination only. Replace the runner's
// persistence boundary so no unit test can connect to or mutate a configured database;
// the integration suite separately exercises the real archival service and its transactions.
const archiveExpiredEntities = vi.hoisted(() => vi.fn());

/** Replace only sweep persistence so actual runner policy cannot reach the configured database. */
vi.mock('../../src/backend/modules/database/services/EntityLifecycleService', () => ({archiveExpiredEntities}));

/** Supply explicit archival settings; the runner suite resets its mutable choices before each case. */
vi.mock('../../src/backend/modules/settings', () => ({default: {value: {
    autoArchiveEnabled: true, autoArchiveAfterDays: 30, maintenanceJobIntervalMs: 3600000,
}}}));
import settings from '../../src/backend/modules/settings';
import {runEntityArchival, startEntityArchivalJob} from '../../src/backend/modules/archive/lifecycle';

/** Check pure UTC cutoff arithmetic and input bounds independently of stored-row eligibility. */
describe('archival calendar policy', () => {

    /** Compare both sides of midnight with ordinary and zero delays for inclusive saved end dates. */
    it('waits until the day after an inclusive end date and the full configured delay', () => {

        // Test either side of UTC midnight: the same ended period becomes eligible only
        // after every configured whole day has elapsed, including with a zero-day delay.
        expect(automaticArchiveCutoff(30, new Date('2026-10-16T23:59:59.999Z'))).toBe('2026-09-15');
        expect(automaticArchiveCutoff(30, new Date('2026-10-17T00:00:00.000Z'))).toBe('2026-09-16');
        expect(automaticArchiveCutoff(0, new Date('2026-09-16T23:59:59.999Z'))).toBe('2026-09-15');
        expect(automaticArchiveCutoff(0, new Date('2026-09-17T00:00:00.000Z'))).toBe('2026-09-16');
    });

    // Leap days, year rollover and explicit timezone offsets must yield the same UTC-date
    // contract used by SQL DATE comparisons, independently of the machine's local timezone.
    it.each([
        ['2024-03-01T00:00:00Z', 0, '2024-02-29'],
        ['2025-03-01T00:00:00Z', 0, '2025-02-28'],
        ['2027-01-01T00:00:00Z', 0, '2026-12-31'],
        ['2026-10-17T02:00:00+02:00', 30, '2026-09-16'],
    ])('uses UTC dates across calendar boundaries (%s)', (now, delay, cutoff) => {
        expect(automaticArchiveCutoff(delay, new Date(now))).toBe(cutoff);
    });

    /** Reject malformed or overflowing delays before any scheduled source operation can start. */
    it.each([-1, 0.5, NaN, Number.MAX_SAFE_INTEGER])('rejects invalid or unrepresentable delay %s', (delay) => {

        // A numerically valid integer can still overflow the database's representable date
        // range. Reject it before a background sweep can send a malformed cutoff to MariaDB.
        expect(() => automaticArchiveCutoff(delay, new Date('2026-09-16T00:00:00Z'))).toThrow();
    });

    /** Distinguish invalid clock input from a valid instant whose cutoff exceeds storage bounds. */
    it('rejects invalid clocks and cutoffs outside SQL DATE storage', () => {
        expect(() => automaticArchiveCutoff(30, new Date('invalid'))).toThrow();
        expect(() => automaticArchiveCutoff(0, new Date('+010000-01-02T00:00:00Z'))).toThrow();
    });
});

/** Keep inherited/direct archive state, private Overview placement and polymorphic identity separate. */
describe('effective archival and personal placement', () => {
    const archivedAt = new Date('2026-09-01T00:00:00Z');

    /** Interpret the parent and child markers independently without persisting or restoring either resource. */
    it('inherits an event archive and preserves an independent child archive after event restoration', () => {

        // Parent inheritance and a child's own marker are independent inputs. Clearing one
        // must not erase the other; neither operation implies deletion of the underlying root.
        expect(isEffectivelyArchived(null, archivedAt)).toBe(true);
        expect(isEffectivelyArchived(archivedAt, null)).toBe(true);
        expect(isEffectivelyArchived(null, null)).toBe(false);
    });

    // Exercise default placement for both lifecycle states and explicit show/hide for active roots.
    // These choices affect overview placement while default follows the authoritative archive state.
    it.each([
        [false, 'default', false], [true, 'default', true],
        [false, 'hidden', true], [false, 'shown', false],
    ] as const)('places archive=%s with preference=%s in hidden=%s', (archived, visibility, hidden) => {
        expect(isHiddenInOverview(archived, visibility)).toBe(hidden);
    });

    /** Compare equal text IDs across two entity types to protect heterogeneous lifecycle-map joins. */
    it('keeps equal IDs in different domains distinct', () => {

        // Mixed dashboard maps must key by entity kind as well as ID; IDs alone do not
        // describe a polymorphic entity reference, even when production uses random UUIDs.
        expect(archiveKey({type: 'event', id: 'same'})).not.toBe(archiveKey({type: 'activity', id: 'same'}));
    });

    /** Compare upper/lower UUID spelling through the actual shared lifecycle-key owner. */
    it('joins equivalent UUID spellings to the same lifecycle identity', () => {
        const id = '81a4d76b-f872-4a33-b555-dcf98e2a5561';
        expect(archiveKey({type: 'packing', id: id.toUpperCase()})).toBe(archiveKey({type: 'packing', id}));
    });
});

/** Exercise process-level sweep coordination with controlled persistence and timer handles. */
describe('automatic archival runner', () => {

    /** Reset persistence behavior and explicitly restore settings mutated by earlier cases. */
    beforeEach(() => {

        // Each case starts with a successful persistence boundary and valid configuration.
        // Reset mutated settings explicitly because restoring spies does not undo object writes.
        archiveExpiredEntities.mockReset().mockResolvedValue(0);
        settings.value.autoArchiveEnabled = true;
        settings.value.autoArchiveAfterDays = 30;
    });

    /** Restore the replaced interval function and other spies after each controlled runner case. */
    afterEach(() => vi.restoreAllMocks());

    /** Forward one captured cutoff/time to persistence and require disabled automation to bypass that boundary. */
    it('uses one supplied clock and skips writes when disabled', async () => {

        // A captured clock is forwarded unchanged so one sweep cannot gain another eligible
        // date halfway through a run. Disabling automation must bypass persistence entirely.
        const now = new Date('2026-09-16T14:00:00Z');
        await runEntityArchival(now);

        // The archival feature resolves policy into one SQL date before calling the pure DBAL.
        expect(archiveExpiredEntities).toHaveBeenCalledWith('2026-08-16', now);
        settings.value.autoArchiveEnabled = false;
        expect(await runEntityArchival(now)).toBe(0);
        expect(archiveExpiredEntities).toHaveBeenCalledTimes(1);
    });

    /** Reject invalid disabled-job configuration during startup before scheduling or persistence. */
    it('validates delay before scheduling, even when automation is disabled', async () => {

        // Invalid configuration must fail startup deterministically instead of remaining
        // dormant until an operator later enables the job.
        settings.value.autoArchiveEnabled = false;
        settings.value.autoArchiveAfterDays = -1;
        await expect(startEntityArchivalJob()).rejects.toThrow('AUTO_ARCHIVE_AFTER_DAYS');
        expect(archiveExpiredEntities).not.toHaveBeenCalled();
    });

    /** Hold one persistence promise to separate overlapping callers from a later independently started sweep. */
    it('coalesces overlapping sweeps and allows later sweeps', async () => {

        // Hold the first write boundary open without timers or a database. A second caller
        // must share that in-flight result; after resolution, a later call starts fresh work.
        let finish!: TestValueConsumer<number>;
        archiveExpiredEntities.mockImplementationOnce(() => new Promise<number>((resolve) => { finish = resolve; }));
        const first = runEntityArchival();
        const second = runEntityArchival();
        expect(archiveExpiredEntities).toHaveBeenCalledTimes(1);
        finish(0);
        expect(await Promise.all([first, second])).toEqual([0, 0]);
        await runEntityArchival();
        expect(archiveExpiredEntities).toHaveBeenCalledTimes(2);
    });

    /** Reject one persistence call and require the released process guard to permit a subsequent success. */
    it('permits recovery after a failed sweep', async () => {

        // A rejected persistence call must also release the in-flight guard, otherwise one
        // transient database failure would silently disable every later scheduled attempt.
        archiveExpiredEntities.mockRejectedValueOnce(new Error('temporary database error'));
        await expect(runEntityArchival()).rejects.toThrow('temporary database error');
        await expect(runEntityArchival()).resolves.toBe(0);
    });

    /** Substitute the interval handle while observing immediate startup work and the configured hourly delay. */
    it('starts immediately and schedules one unreferenced hourly timer', async () => {

        // Substitute only the timer handle: startup still runs its immediate sweep, but no
        // real interval survives the test. The shared BackgroundJob owner separately
        // covers repeated startup; unref must keep this facade's timer from holding Node open.
        const timer = {unref: vi.fn()} as unknown as NodeJS.Timeout;
        const interval = vi.spyOn(global, 'setInterval').mockReturnValue(timer);
        await startEntityArchivalJob();
        expect(archiveExpiredEntities).toHaveBeenCalledTimes(1);
        expect(interval).toHaveBeenCalledTimes(1);
        expect(interval).toHaveBeenCalledWith(expect.any(Function), 60 * 60 * 1000);
        expect(timer.unref).toHaveBeenCalledOnce();
    });
});
