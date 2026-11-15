/**
 * Exercises actual Activity allocation, projected warnings and input fingerprints for linked-plan commitments.
 * Controlled sibling scenes distinguish Required/Free priority fallback from local quotas, attendance, capacity,
 * rejection memory and retained manual work.
 * Independent recommendation orderings protect symmetric overlap detection and local-source release without moving
 * foreign commitments.
 * Fingerprint cases retain schedule/proposal semantics while ignoring display order; no linked plan, assignment or
 * recommendation is persisted.
 */

import type {ActivityAssignmentMode} from '../../src/types/shared/ActivityRequirementTypes';

import type {AutoAssignmentContext, ActivityLinkedPlanContext, AssignmentCandidate} from '../../src/types/server/ActivityTypes';
import {describe, expect, it} from 'vitest';
import {generateFairRecommendations} from '../../src/backend/modules/activity/allocation/fairAssignment';
import {buildRecommendationWarnings} from '../../src/backend/modules/activity/participation/availability';
import {fingerprintRecommendationContext} from '../../src/backend/modules/activity/recommendations/recommendationFingerprint';

import {
    createAutoAssignmentContext, createAutoAssignmentParticipant, createAutoAssignmentSlot,
} from '../factories/activityAutoAssignmentFactory';
import {createParticipantRequirementOverride} from '../factories/unitEntityFactory';
import {createActivitySlotFixture} from '../factories/unitEntityFactory';

const participant = createAutoAssignmentParticipant('1');
const participantKey = 'profile:' + participant.profileId;

/**
 * Build one sibling plan and one foreign commitment for the enclosing fixed participant.
 * The supplied assignment mode and commitment overrides vary priority, times and proposal evidence without
 * contributing foreign role/count anchors to local requirements.
 * Return scalar linked context only; actual allocation/warning/fingerprint owners remain the operations under test.
 */
function linkedContext(mode: ActivityAssignmentMode = 'REQUIRED', overrides: Partial<AssignmentCandidate> = {}): ActivityLinkedPlanContext {
    return {
        plans: [{id: 'sibling', assignmentMode: mode, startDate: '2027-06-01', endDate: '2027-06-02'}],
        commitments: {[participantKey]: [{
                id: 'foreign-slot', planId: 'sibling', assignmentMode: mode,
                day: '2027-06-01', startTime: '09:00:00', endTime: '10:00:00', ...overrides,
            }]},
    };
}

/**
 * Evaluate captured sibling commitments without counting their work toward local requirements or changing
 * foreign assignments.
 */
describe('linked activity recommendation allocation', () => {

    /**
     * Preserve one local requirement despite a sibling commitment and choose the literal nonconflicting
     * second-day slot.
     */
    it('avoids sibling commitments without counting their shifts toward the local requirement', () => {
        const context = createAutoAssignmentContext({participants: [participant], linkedPlans: linkedContext()});
        expect(generateFairRecommendations(context)).toEqual([
            expect.objectContaining({itemId: 'slot-b', profileId: participant.profileId}),
        ]);
    });

    /** Prefer the available nonconflicting local slot even when the sibling commitment belongs to a FREE plan. */
    it('chooses an overlap-free placement before Required-over-Free fallback', () => {
        const context = createAutoAssignmentContext({participants: [participant], linkedPlans: linkedContext('FREE')});
        expect(generateFairRecommendations(context)).toEqual([expect.objectContaining({itemId: 'slot-b'})]);
    });

    /**
     * With explicit overfill enabled, prefer the already occupied nonconflicting slot over overlapping the
     * sibling FREE commitment.
     */
    it('uses permitted overlap-free overfill before overlapping a Free commitment', () => {
        const context = createAutoAssignmentContext({
            participants: [participant], linkedPlans: linkedContext('FREE'),
            slots: [createAutoAssignmentSlot('slot-a', '2027-06-01'),
            createAutoAssignmentSlot('slot-b', '2027-06-02', {assignedCount: 1})],
        });
        context.plan.allowOverfillAfterFull = true;
        expect(generateFairRecommendations(context)).toEqual([expect.objectContaining({itemId: 'slot-b'})]);
    });

    /**
     * Permit the sole local REQUIRED target over a FREE sibling reservation while returning a local ASSIGN and
     * retaining the foreign source identity.
     */
    it('places otherwise unresolvable Required work over a Free commitment without moving it', () => {
        const context = createAutoAssignmentContext({
            participants: [participant], slots: [createAutoAssignmentSlot('slot-a', '2027-06-01')],
            linkedPlans: linkedContext('FREE', {recommendationId: 'foreign-review', recommendationStatus: 'PENDING', operation: 'REASSIGN'}),
        });
        expect(generateFairRecommendations(context)).toEqual([
            expect.objectContaining({itemId: 'slot-a', operation: 'ASSIGN', sourceItemId: null}),
        ]);
        expect(context.linkedPlans?.commitments[participantKey][0].id).toBe('foreign-slot');
    });

    /**
     * Refuse overlap with either explicit REQUIRED or unknown sibling assignment mode, rather than treating
     * missing metadata as optional work.
     */
    it.each(['REQUIRED', undefined] as const)('does not relax sibling commitments with mode %s', (mode) => {
        const context = createAutoAssignmentContext({
            participants: [participant], slots: [createAutoAssignmentSlot('slot-a', '2027-06-01')],
            linkedPlans: linkedContext('FREE', {assignmentMode: mode}),
        });
        expect(generateFairRecommendations(context)).toEqual([]);
    });

    /**
     * Keep the explicit capacity, attendance and prior-rejection controls binding even when a FREE sibling
     * overlap could otherwise be relaxed.
     */
    it.each([
        {name: 'capacity', slot: {assignedCount: 1}, participant: {}, history: []},
        {name: 'attendance', slot: {}, participant: {arrivalDate: '2027-06-02'}, history: []},
        {name: 'rejection memory', slot: {}, participant: {}, history: [{itemId: 'slot-a', profileId: participant.profileId, status: 'REJECTED' as const}]},
    ])('preserves $name during priority fallback', (example) => {
        expect(generateFairRecommendations(createAutoAssignmentContext({
            participants: [{...participant, ...example.participant}],
            slots: [createAutoAssignmentSlot('slot-a', '2027-06-01', example.slot)],
            existingRecommendations: example.history, linkedPlans: linkedContext('FREE'),
        }))).toEqual([]);
    });

    /**
     * Refuse another local overlap despite unmet overridden demand and a FREE sibling, retaining the supplied
     * named-role commitment.
     */
    it('keeps same-plan overlaps strict during priority fallback', () => {
        expect(generateFairRecommendations(createAutoAssignmentContext({
            participants: [participant], slots: [createAutoAssignmentSlot('slot-a', '2027-06-01')],
            overrides: [createParticipantRequirementOverride(participant.profileId!, 2)],
            existingAssignments: {[participantKey]: [{
                    id: 'local', day: '2027-06-01', startTime: '09:00', endTime: '10:00', hasNamedRole: true,
                }]}, linkedPlans: linkedContext('FREE'),
        }))).toEqual([]);
    });

    /**
     * Reserve the supplied manual pending target so automatic generation emits no duplicate proposal for that
     * single available pair.
     */
    it('reserves retained manual targets without treating generated pending output as immutable', () => {
        expect(generateFairRecommendations(createAutoAssignmentContext({
            participants: [participant], slots: [createAutoAssignmentSlot('slot-a', '2027-06-01')],
            existingRecommendations: [{itemId: 'slot-a', profileId: participant.profileId, status: 'PENDING', manual: true}],
        }))).toEqual([]);
    });

    /**
     * Admit the supplied touching-time, different-day and incomplete-timebox controls under the established
     * nonconflict rules.
     */
    it.each([
        {endTime: '09:00:00'}, {day: '2027-06-02'}, {startTime: null},
    ])('preserves the established touching/day/incomplete-timebox rules: %j', (overrides) => {
        expect(generateFairRecommendations(createAutoAssignmentContext({
            participants: [participant], slots: [createAutoAssignmentSlot('slot-a', '2027-06-01')],
            linkedPlans: linkedContext('REQUIRED', overrides),
        }))).toHaveLength(1);
    });
});

/**
 * Evaluate whole selected batches against captured assignments, releasing local sources before additions while
 * preserving foreign reservations.
 */
describe('recommendation schedule projection', () => {
    const first = createActivitySlotFixture({id: 'first', day: '2027-06-01', startTime: '09:00', endTime: '10:00'});
    const second = createActivitySlotFixture({id: 'second', day: first.day, startTime: first.startTime, endTime: first.endTime});
    const source = {id: first.id, day: first.day, startTime: first.startTime, endTime: first.endTime};

    /** Require overlap warnings on both selected same-time targets in either submitted order. */
    it('reports overlapping targets symmetrically regardless of review order', () => {
        const recommendations = [
            {itemId: first.id, profileId: participant.profileId},
            {itemId: second.id, profileId: participant.profileId},
        ];
        for (const batch of [recommendations, [...recommendations].reverse()]) {
            const results = buildRecommendationWarnings({slots: [first, second], recommendations: batch});
            expect(results).toHaveLength(2);
            for (const result of results) expect(result.warnings).toContainEqual(expect.objectContaining({type: 'overlap'}));
        }
    });

    /**
     * Remove the captured local source before evaluating the other target so either batch order remains
     * warning-free and within capacity.
     */
    it('releases selected sources before checking moves and removals', () => {
        const recommendations = [
            {itemId: first.id, profileId: participant.profileId, operation: 'UNASSIGN' as const},
            {itemId: second.id, profileId: participant.profileId},
        ];
        for (const batch of [recommendations, [...recommendations].reverse()]) {
            const results = buildRecommendationWarnings({
                slots: [first, second], recommendations: batch, existingAssignments: {[participantKey]: [source]},
                slotCapacities: {[first.id]: 0, [second.id]: 1},
            });
            expect(results.every((result) => result.warnings.length === 0)).toBe(true);
        }
    });

    /** Move a local source but retain the sibling commitment as an explicit overlap with the selected target. */
    it('never releases a foreign commitment because a local proposal moves or removes its own source', () => {
        const results = buildRecommendationWarnings({
            slots: [first, second],
            recommendations: [{itemId: second.id, sourceItemId: first.id, profileId: participant.profileId, operation: 'REASSIGN'}],
            existingAssignments: {[participantKey]: [source]}, linkedAssignments: linkedContext('FREE').commitments,
        });
        expect(results[0].warnings).toContainEqual(expect.objectContaining({
            type: 'overlap', conflicts: ['foreign-slot'],
            overlapTarget: expect.objectContaining({id: second.id}),
        }));
    });
});

/**
 * Capture semantic sibling schedule/proposal inputs in fingerprints without coupling freshness to collection
 * display order.
 */
describe('linked recommendation input freshness', () => {

    /**
     * Change each listed sibling input to require a new fingerprint, retain generated local pending-memory
     * equivalence and ignore reordered source collections.
     */
    it('fingerprints sibling priority, timeboxes, membership and active proposal state independently of display order', () => {
        const original = createAutoAssignmentContext({linkedPlans: linkedContext('FREE')}) as AutoAssignmentContext;
        const originalFingerprint = fingerprintRecommendationContext(original);
        const alternatives = [
            linkedContext('REQUIRED'), linkedContext('FREE', {endTime: '11:00'}),
            linkedContext('FREE', {recommendationId: 'proposal', recommendationStatus: 'PENDING'}),
            linkedContext('FREE', {recommendationId: 'proposal', recommendationStatus: 'APPROVED'}),
            {plans: [], commitments: {}},
        ];
        for (const linkedPlans of alternatives) {
            expect(fingerprintRecommendationContext({...original, linkedPlans})).not.toBe(originalFingerprint);
        }

        // Local pending generated output is excluded from fresh-input identity; display order likewise cannot create a new input generation.
        const pending = {...original, existingRecommendations: [{itemId: 'slot-a', profileId: participant.profileId, status: 'PENDING' as const}]};
        expect(fingerprintRecommendationContext(pending)).toBe(originalFingerprint);
        const base = linkedContext('FREE');
        const twoPlans = {...base, plans: [base.plans[0]!, {...base.plans[0]!, id: 'second-plan'}], commitments: {
            [participantKey]: [base.commitments[participantKey]![0]!, {...base.commitments[participantKey]![0]!,
                id: 'second-commitment', planId: 'second-plan'}],
            'profile:00000000-0000-4000-8000-000000000002': [{...base.commitments[participantKey]![0]!, id: 'third-commitment'}],
        }};
        const reordered = {...twoPlans, plans: [...twoPlans.plans].reverse(), commitments:
            Object.fromEntries(Object.entries(twoPlans.commitments).reverse().map(([key, values]) => [key, [...values].reverse()]))};
        expect(fingerprintRecommendationContext({...original, linkedPlans: reordered}))
            .toBe(fingerprintRecommendationContext({...original, linkedPlans: twoPlans}));
    });
});
