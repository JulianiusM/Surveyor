/**
 * Protects actionable Activity input and archive diagnostics at the original feature/controller rejection boundaries.
 * Real slot/role admission rejects invalid calendar/time/name inputs before persistence, and the actual API projection
 * retains native exceptions while translating safe finite public reasons.
 * Archive cases independently distinguish a declared problem, unavailable schedule, changed parent and inherited
 * archive context.
 * Minimal scalar plans and direct calls establish early guards, not successful writes, locking, saved assignments or
 * live normalized permission activation.
 */

import type {TestValueFactory} from '../../src/types/tests/TestTypes';
import type {ActivityPlan} from '../../src/backend/modules/database/entities/activity/ActivityPlan';
import {quickAddSlot, addActivityRole} from '../../src/backend/modules/activity/participation/slots';
import {describe, expect, it} from 'vitest';
import {classifyArchiveCommandError} from '../../src/backend/modules/archive/lifecycle';
import {APIError} from '../../src/backend/modules/lib/errors';
import {ApiProblem} from '../../src/backend/modules/api/errors';
import {classifyApiError, validatedProblemBody} from '../../src/backend/modules/api/problem';

/**
 * Await the supplied actual feature operation and retain only an APIError rejection for subsequent native/public
 * assertions.
 * An unexpected error fails the class expectation; a fulfilled operation throws a fixture failure rather than
 * inventing rejection evidence.
 * The caller selects an early-input guard, so no repository or transaction is replaced by this helper.
 */
async function rejection(operation: TestValueFactory<Promise<unknown>>): Promise<APIError> {
    try { await operation(); } catch (error) {
        expect(error).toBeInstanceOf(APIError);
        return error as APIError;
    }
    throw new Error('Expected the Activity operation to reject');
}

/** Trace early Activity/archive feature failures through actual finite public diagnostic projection. */
describe('Actionable controller rejection diagnostics', () => {
    const plan = {id: '11111111-1111-4111-8111-111111111111', startDate: '2030-06-01', endDate: '2030-06-03'} as ActivityPlan;

    /**
     * Trigger date/time guards before persistence and compare native errors with private-data-free localized
     * replies.
     */
    it.each([
        {body: {date: '2030-06-04', title: 'Group talk'}, code: 'ACTIVITY_DATE_OUTSIDE_PLAN', message: 'Date outside range'},
        {body: {date: '2030-06-02', title: 'Group talk', startTime: '15:00', endTime: '14:00'},
            code: 'ACTIVITY_TIME_ORDER_INVALID', message: 'End time must be after start time'},
    ])('identifies $code from the existing Activity creation rule', async ({body, code, message}) => {
        const error = await rejection(() => quickAddSlot(plan, body, {}));
        expect(error).toMatchObject({message, status: 400, data: body, cause: code});
        const problem = classifyApiError(error);
        for (const locale of ['en', 'de']) {
            const response = validatedProblemBody(problem, locale, 'activity-domain-rejection');
            expect(response).toMatchObject({code, status: 400, params: {}});
            expect(response.detail).not.toContain('submitted values');
            expect(response.detail).not.toContain('Group talk');
            expect(response.detail).not.toContain('ACTIVITY_');
        }
    });

    /**
     * Reject the reserved role name through the actual feature and retain its safe reason without submitted
     * prose.
     */
    it('explains a reserved role name without changing the existing native rejection', async () => {
        const body = {name: 'default', description: 'Private entered description'};
        const error = await rejection(() => addActivityRole(plan, body));
        expect(error).toMatchObject({message: 'Missing name', status: 400, data: body, cause: 'ACTIVITY_ROLE_NAME_INVALID'});
        const response = validatedProblemBody(classifyApiError(error), 'de', 'reserved-role');
        expect(response.code).toBe('ACTIVITY_ROLE_NAME_INVALID');
        expect(response.detail).toContain('default');
        expect(response.detail).not.toContain(body.description);
    });

    /**
     * Classify declared, unavailable-schedule, changed-parent and inherited-archive errors as distinct finite
     * outcomes.
     */
    it('retains a schedule-specific archive diagnostic before the existing parent-change fallback', () => {
        const declared = new ApiProblem('RESOURCE_CONFLICT');
        expect(classifyArchiveCommandError(declared, true)).toBe(declared);
        const unavailable = new APIError('Private native schedule details', {}, 409, {cause: 'ARCHIVE_SCHEDULE_UNAVAILABLE'});
        expect(classifyArchiveCommandError(unavailable, true)).toMatchObject({code: 'ARCHIVE_SCHEDULE_UNAVAILABLE', status: 409});
        expect(classifyArchiveCommandError(new APIError('Native changed-parent details', {}, 409), true))
            .toMatchObject({code: 'ENTITY_CONTEXT_CHANGED', status: 409});
        expect(classifyArchiveCommandError(new APIError('Native inherited archive details', {eventId: plan.id}, 409), false))
            .toMatchObject({code: 'ARCHIVE_INHERITED', status: 409});
    });
});
