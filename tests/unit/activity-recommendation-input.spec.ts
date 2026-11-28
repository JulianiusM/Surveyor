/**
 * Protects Activity recommendation review identity, allocator-memory projection and shared warning/overlap
 * acknowledgement inputs.
 * Real normalization and warning owners distinguish UUID value equality from saved-row spelling and opaque
 * identifiers, including source/operation differences and titleless overlap metadata.
 * Independently changed conflict times must invalidate the acknowledgement digest while digest text itself remains
 * case-sensitive.
 * Scalar saved-row/slot fixtures exercise projection and hashing only; no recommendation job, assignment, review or
 * database state is written.
 */

import {describe, expect, it} from 'vitest';
import type {
    ActivityAssignmentRecommendation,
} from '../../src/backend/modules/database/entities/activity/ActivityAssignmentRecommendation';
import {toRecommendationInput} from '../../src/backend/modules/activity/allocation/autoAssignment';
import {
    buildRecommendationWarnings, collectAssignmentWarnings, normalizeRecommendationInput, recommendationInputKey,
} from '../../src/backend/modules/activity/participation/availability';
import {overlapConfirmation, requireOverlapConfirmation} from '../../src/backend/modules/activity/recommendations/recommendations';
import {createActivitySlotFixture} from '../factories/unitEntityFactory';

/**
 * Exercise actual review/memory projections and warning acknowledgement inputs with scalar saved facts, without
 * persisting review or assignment changes.
 */
describe('Activity recommendation review and allocation identity', () => {

    /**
     * Retain saved row identity for review, omit it entirely from allocator memory and ignore a regenerated row
     * ID in that memory projection.
     */
    it('retains saved review identity while keeping allocation memory independent of row identity', () => {
        const recommendation = {
            id: 'saved-review-row', item: {id: 'slot'}, profile: {id: 'person'},
            status: 'APPROVED', operation: 'ASSIGN', sourceItem: null, manual: false, hidden: false,
        } as ActivityAssignmentRecommendation;

        const saved = toRecommendationInput(recommendation);
        const memory = toRecommendationInput(recommendation, 'memory');
        const {id, ...content} = saved;

        expect(id).toBe(recommendation.id);
        expect(Object.hasOwn(memory, 'id')).toBe(false);
        expect(memory).toEqual(content);
        expect(memory.sourceItemId).toBeNull();
        expect(toRecommendationInput({...recommendation, id: 'regenerated-review-row'}, 'memory')).toEqual(memory);
    });

    /**
     * Canonicalize UUID reference components only in canonical mode while preserving the original input, saved
     * row ID and opaque non-UUID spelling.
     */
    it('normalizes reference components once without replacing saved row spelling or opaque identifiers', () => {
        const input = {id: 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA', itemId: 'BBBBBBBB-BBBB-4BBB-8BBB-BBBBBBBBBBBB',
            profileId: 'CCCCCCCC-CCCC-4CCC-8CCC-CCCCCCCCCCCC', sourceItemId: 'DDDDDDDD-DDDD-4DDD-8DDD-DDDDDDDDDDDD',
            operation: 'REASSIGN' as const};
        const result = normalizeRecommendationInput(input, 'canonical');

        expect(normalizeRecommendationInput(input)).toMatchObject(input);
        expect(result).toMatchObject({id: input.id, itemId: input.itemId.toLowerCase(),
            profileId: input.profileId.toLowerCase(), sourceItemId: input.sourceItemId.toLowerCase()});
        expect(input.itemId).toBe('BBBBBBBB-BBBB-4BBB-8BBB-BBBBBBBBBBBB');
        expect(normalizeRecommendationInput({itemId: 'Slot-A', profileId: 'Person-B'}))
            .toMatchObject({itemId: 'Slot-A', profileId: 'Person-B'});
    });

    /**
     * Equate UUID case aliases but distinguish changed operation/source and differently cased opaque
     * identifiers in the operation key.
     */
    it('keys equivalent UUID operations together while preserving operation, source and opaque identity distinctions', () => {
        const input = {itemId: 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA',
            profileId: 'BBBBBBBB-BBBB-4BBB-8BBB-BBBBBBBBBBBB', sourceItemId: 'CCCCCCCC-CCCC-4CCC-8CCC-CCCCCCCCCCCC',
            operation: 'REASSIGN' as const};
        const lower = {...input, itemId: input.itemId.toLowerCase(), profileId: input.profileId.toLowerCase(),
            sourceItemId: input.sourceItemId.toLowerCase()};

        expect(recommendationInputKey(input)).toBe(recommendationInputKey(lower));
        expect(recommendationInputKey({...lower, operation: 'ASSIGN'})).not.toBe(recommendationInputKey(input));
        expect(recommendationInputKey({...lower, sourceItemId: lower.itemId})).not.toBe(recommendationInputKey(input));
        expect(recommendationInputKey({itemId: 'Slot-A', profileId: 'Person-B'}))
            .not.toBe(recommendationInputKey({itemId: 'slot-a', profileId: 'Person-B'}));
    });

    /**
     * Resolve lowercase references against uppercase saved slots, release the local source, retain the target
     * capacity warning and preserve source spelling.
     */
    it('projects mixed stored slot spellings through the same release, overlap and capacity identities', () => {
        const sourceId = 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA';
        const targetId = 'BBBBBBBB-BBBB-4BBB-8BBB-BBBBBBBBBBBB';
        const profileId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
        const source = createActivitySlotFixture({id: sourceId, day: '2027-06-01', startTime: '09:00', endTime: '10:00'});
        const target = createActivitySlotFixture({...source, id: targetId});
        const results = buildRecommendationWarnings({slots: [source, target], recommendations: [
                {itemId: targetId.toLowerCase(), sourceItemId: sourceId.toLowerCase(), profileId, operation: 'REASSIGN'},
            ], existingAssignments: {[`profile:${profileId}`]: [source]}, slotCapacities: {[targetId.toLowerCase()]: 0}});

        expect(results[0].warnings).toEqual([{type: 'over_capacity'}]);
        expect(results[0].recommendation.itemId).toBe(targetId.toLowerCase());
        expect(collectAssignmentWarnings({...source, id: sourceId.toLowerCase()}, {profileId}, [source])).toEqual([]);
        expect(source.id).toBe(sourceId);
        expect(target.id).toBe(targetId);
    });

    /**
     * Preserve saved/manual recommendation references and titleless overlap provenance for either operation
     * while leaving all supplied slot IDs intact.
     */
    it('preserves uppercase saved and manual warning identities with titleless conflict metadata', () => {
        const profileId = 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA';
        const sourceId = 'BBBBBBBB-BBBB-4BBB-8BBB-BBBBBBBBBBBB';
        const targetId = 'CCCCCCCC-CCCC-4CCC-8CCC-CCCCCCCCCCCC';
        const conflictId = 'EEEEEEEE-EEEE-4EEE-8EEE-EEEEEEEEEEEE';
        const source = createActivitySlotFixture({id: sourceId, day: '2030-06-01', startTime: '09:00', endTime: '10:00'});
        const target = createActivitySlotFixture({id: targetId, day: source.day, startTime: '12:00', endTime: '13:00'});

        // Stored overlap references intentionally contain no display title.
        // The mounted consumer must resolve its own admitted slot label by ID.
        const conflict = {id: conflictId, day: source.day, startTime: '08:00', endTime: '14:00'};
        const saved = {id: 'saved-review', itemId: sourceId, profileId, operation: 'ASSIGN' as const,
            status: 'PENDING' as const, manual: false};
        const manual = {itemId: targetId, sourceItemId: sourceId, profileId, operation: 'REASSIGN' as const, manual: true};
        for (const recommendation of [saved, manual]) {
            const [result] = buildRecommendationWarnings({slots: [source, target], recommendations: [recommendation],
                existingAssignments: {['profile:' + profileId.toLowerCase()]: [source, conflict]}});
            expect(result!.recommendation).toMatchObject(recommendation);
            expect(result!.warnings).toEqual([{type: 'overlap', conflicts: [conflictId], overlapDetails: [conflict],
                overlapTarget: expect.objectContaining({id: recommendation.itemId, day: source.day,
                    startTime: recommendation.operation === 'ASSIGN' ? '09:00' : '12:00',
                    endTime: recommendation.operation === 'ASSIGN' ? '10:00' : '13:00'})}]);
            expect(result!.warnings[0]!.overlapDetails![0]).not.toHaveProperty('title');
        }
        expect([source.id, target.id, conflict.id]).toEqual([sourceId, targetId, conflictId]);
    });

    /**
     * Keep a digest stable under UUID case aliases, reject a differently cased digest and require changed
     * conflict times to change acknowledgement evidence.
     */
    it('binds overlap acknowledgement to UUID identity while keeping the opaque digest case-sensitive', () => {
        const planId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
        const slotId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
        const foreignPlanId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
        const profileId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
        const foreignSlotId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
        const rowId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
        const results = [{recommendation: {itemId: slotId, profileId, manual: true}, warnings: [{
                type: 'overlap' as const, confirmable: true,
                overlapTarget: {id: slotId, planId, day: '2027-06-01', startTime: '09:00', endTime: '10:00'},
                overlapDetails: [{id: foreignSlotId, planId: foreignPlanId, recommendationId: rowId,
                    sourceItemId: slotId, operation: 'REASSIGN' as const, day: '2027-06-01',
                    startTime: '09:00', endTime: '10:00'}],
            }]}];
        let uppercase = JSON.stringify(results);
        for (const id of [planId, slotId, foreignPlanId, profileId, foreignSlotId, rowId]) {
            uppercase = uppercase.replaceAll(id, id.toUpperCase());
        }
        const digest = overlapConfirmation(planId, results)!;

        // UUID references share value identity; the resulting bearer-like digest remains exact opaque text.
        expect(digest).toMatch(/^[a-f0-9]{64}$/);
        expect(overlapConfirmation(planId.toUpperCase(), JSON.parse(uppercase))).toBe(digest);
        expect(() => requireOverlapConfirmation(digest, digest)).not.toThrow();
        expect(() => requireOverlapConfirmation(digest, digest.toUpperCase())).toThrow();
        expect(overlapConfirmation(planId, [{...results[0], warnings: [{...results[0].warnings[0],
                overlapDetails: [{...results[0].warnings[0].overlapDetails[0], endTime: '11:00'}]}]}])).not.toBe(digest);
    });
});
