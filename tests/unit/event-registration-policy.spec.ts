/**
 * Exercises early Event deadline-link input admission and the pure registration-capacity predicate.
 * Unsupported use counts must reject before allocating a real link; a minimal account actor and Event identity provide
 * only the fields reached by that guard.
 * Capacity assertions distinguish missing unlimited bounds, zero capacity, reached limits and remaining space with
 * independently stated outcomes.
 * This suite opens no datasource and does not establish successful link persistence, admission after a deadline or
 * concurrent registration locking.
 */

import {describe, expect, it} from 'vitest';
import {createDeadlineBypassLink, eventCapacityReached} from '../../src/backend/modules/event/participation/registration';
import type {Event} from '../../src/backend/modules/database/entities/event/Event';
import type {SessionLike} from '../../src/types/server/PermissionTypes';

/**
 * Protect early Event deadline-link use-count admission and the shared pure capacity predicate.
 * Cases deliberately provide only the minimal account/Event fields reached before unsupported use counts reject.
 * No successful token allocation, datasource initialization or concurrent registration is exercised.
 */
describe('Event registration input policy', () => {

    /**
     * Supply value as each unsupported use count with only a minimal Event identity and full-account actor.
     * Require the actual feature function to reject with status 400 before reaching its link persistence owner.
     * The case establishes early input admission, without substituting a service or proving successful link allocation.
     */
    it.each([0, 1.5, 32768, '2'])
        ('rejects unsupported Uses %j before allocating a link', async value => {

            // Provide only the actor and Event fields needed by the guard before any token allocation.
            const event = {id: 'de26dfbc-f86b-459f-9ffd-31c8459df652'} as Event;
            const session = {auth: {user: {id: 1}}} as SessionLike;

            // Observe the real unsupported-count rejection before its persistence owner can be reached.
            await expect(createDeadlineBypassLink(event, {maxUses: value}, session)).rejects.toMatchObject({status: 400});
        });

    /**
     * Apply the actual shared capacity predicate to absent, zero, reached and spare limits.
     * Literal true/false expectations distinguish unlimited null/undefined from a saved zero closing admission.
     * This check supplies counts directly and performs no registration read, write or locking.
     */
    it('keeps absent capacity unlimited and zero or reached limits full', () => {

        // Absent limits stay unlimited regardless of the supplied count.
        expect(eventCapacityReached(null, 10)).toBe(false);
        expect(eventCapacityReached(undefined, 10)).toBe(false);

        // Zero and reached limits are full; a count below a finite limit is still admitted by this predicate.
        expect(eventCapacityReached(0, 0)).toBe(true);
        expect(eventCapacityReached(1, 1)).toBe(true);
        expect(eventCapacityReached(2, 1)).toBe(false);
    });
});
