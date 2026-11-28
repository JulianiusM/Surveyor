/**
 * Exercises Activity recommendation allocation and its pure assignment/warning projection adapters.
 * Independent participants, attendance windows, capacity and saved decisions expose fairness, temporal spread,
 * constrained-slot repair, approved/rejected history, named-role protection and explicit overfill behavior.
 * Projection cases preserve hydrated source rows and saved spelling while canonicalizing transient UUID identities
 * and fingerprints. These inputs invoke the actual allocator and adapters without loading or persisting recommendations.
 */

import {describe, expect, it} from 'vitest';
import {generateFairRecommendations} from '../../src/backend/modules/activity/allocation/fairAssignment';
import {
    mergeParticipants, normalizeRecommendationForPersistence, participantsFromAssignments,
    projectActivityAssignees, toRecommendationInput,
} from '../../src/backend/modules/activity/allocation/autoAssignment';
import {
    buildRecommendationWarnings, collectAssignmentWarnings, toAssignmentCandidate,
} from '../../src/backend/modules/activity/participation/availability';
import {fingerprintRecommendationContext} from '../../src/backend/modules/activity/recommendations/recommendationFingerprint';
import type {ActivityAssignment} from '../../src/backend/modules/database/entities/activity/ActivityAssignment';
import type {
    ActivityAssignmentRecommendation,
} from '../../src/backend/modules/database/entities/activity/ActivityAssignmentRecommendation';
import type {ActivityAssignmentRole} from '../../src/backend/modules/database/entities/activity/ActivityAssignmentRole';
import type {ActivityRole} from '../../src/backend/modules/database/entities/activity/ActivityRole';
import type {Profile} from '../../src/backend/modules/database/entities/user/Profile';
import {
    createActivitySlotFixture, createProfileFixture, createUserFixture, createStayRequirement,
} from '../factories/unitEntityFactory';
import {
    createAutoAssignmentContext, createAutoAssignmentParticipant, createAutoAssignmentSlot,
} from '../factories/activityAutoAssignmentFactory';

/**
 * Exercise real allocation and projection owners with independent scalar scenes, retaining saved history,
 * capacity and named-role boundaries.
 */
describe('activity recommendation allocation', () => {

    /**
     * Prefer the absent addition-target error over an earlier absent removal target, then verify the
     * removal-only fallback uses its canonical UUID.
     */
    it('reports an absent addition target before absent removal targets in a warning batch', () => {
        const missingAddition = 'ABCD1234-ABCD-4ABC-8ABC-ABCDEF123456';
        const missingRemoval = 'BCDE1234-ABCD-4ABC-8ABC-ABCDEF123456';
        const profileId = 'CDEF1234-ABCD-4ABC-8ABC-ABCDEF123456';
        expect(() => buildRecommendationWarnings({slots: [], recommendations: [
            {itemId: missingRemoval, profileId, operation: 'UNASSIGN'}, {itemId: missingAddition, profileId},
        ]})).toThrow(`Slot ${missingAddition.toLowerCase()} not found for recommendation warnings`);
        expect(() => buildRecommendationWarnings({slots: [], recommendations: [
            {itemId: missingRemoval, profileId, operation: 'UNASSIGN'},
        ]})).toThrow(`Slot ${missingRemoval.toLowerCase()} not found for recommendation warnings`);
    });

    /**
     * Keep physical saved/warning references intact while equivalent UUID spellings produce the same captured
     * allocator-memory fingerprint.
     */
    it('preserves saved warning references while canonicalizing captured recommendation memory and fingerprints', () => {
        const upperSlotId = 'ABCD1234-ABCD-4ABC-8ABC-ABCDEF123456';
        const upperProfileId = 'BCDE1234-ABCD-4ABC-8ABC-ABCDEF123456';
        const slot = Object.assign(createActivitySlotFixture({id: upperSlotId, day: '2027-06-01',
            startTime: '09:00', endTime: '10:00', maxAssignees: 2}), {assignedCount: 1});
        const siblingId = 'EF011234-ABCD-4ABC-8ABC-ABCDEF123456';
        const foreignSlot = createActivitySlotFixture({id: 'F0121234-ABCD-4ABC-8ABC-ABCDEF123456',
            day: slot.day, startTime: '09:30', endTime: '10:30', title: 'Foreign commitment'});
        const sourceSlot = createActivitySlotFixture({id: 'AB121234-ABCD-4ABC-8ABC-ABCDEF123456'});
        const profile = createProfileFixture(createUserFixture(), {id: upperProfileId});
        const proposal = Object.assign({} as ActivityAssignmentRecommendation, {id: 'BC121234-ABCD-4ABC-8ABC-ABCDEF123456',
            entityId: siblingId, item: foreignSlot, sourceItem: sourceSlot, profile, status: 'APPROVED' as const,
            operation: 'REASSIGN' as const});

        // These are actual pure contracts. Database-backed context assembly is
        // covered separately by the historical ORM fixture, without Service mocks.
        const saved = toRecommendationInput(proposal);
        const memory = toRecommendationInput(proposal, 'memory');
        const committed = {...toAssignmentCandidate(foreignSlot), planId: siblingId};
        const reserved = {...committed, recommendationId: proposal.id, sourceItemId: sourceSlot.id};
        const warning = collectAssignmentWarnings(toAssignmentCandidate(slot), {profileId: upperProfileId.toLowerCase()},
            [committed, reserved]).find(warning => warning.type === 'overlap')!;
        expect(warning.conflicts).toEqual([foreignSlot.id, foreignSlot.id]);
        expect(warning.overlapDetails![1]).toMatchObject({id: foreignSlot.id, planId: siblingId,
            recommendationId: proposal.id, sourceItemId: sourceSlot.id});
        expect(slot.id).toBe(upperSlotId);
        expect(foreignSlot.id).toBe('F0121234-ABCD-4ABC-8ABC-ABCDEF123456');
        expect(profile.id).toBe(upperProfileId);

        // Change the hydrated spellings only after capturing memory; the new canonical memory must retain the prior fingerprint.
        const base = createAutoAssignmentContext({existingRecommendations: [memory]});
        const context = {...base, plan: {...base.plan, allowOverfillAfterFull: false,
                allowArrivalDayEvening: true, allowDepartureDayMorning: true}, slots: []};
        const fingerprint = fingerprintRecommendationContext(context);
        foreignSlot.id = foreignSlot.id.toLowerCase();
        sourceSlot.id = sourceSlot.id.toLowerCase();
        profile.id = profile.id.toLowerCase();
        proposal.id = proposal.id.toLowerCase();
        expect(fingerprintRecommendationContext({...context, existingRecommendations: [toRecommendationInput(proposal, 'memory')]}))
            .toBe(fingerprint);
        expect(context.existingRecommendations![0]).toBe(memory);
        expect(saved.itemId).toBe('F0121234-ABCD-4ABC-8ABC-ABCDEF123456');
    });

    /**
     * Merge participant aliases into one canonical key and project uppercase saved assignments without
     * rewriting their original Profile or slot IDs.
     */
    it('merges UUID profile aliases and keys stored uppercase assignments without changing hydrated rows', () => {
        const profileId = 'ABCD1234-ABCD-4ABC-8ABC-ABCDEF123456';
        const slotId = 'BCDE1234-ABCD-4ABC-8ABC-ABCDEF123456';
        const profile = createProfileFixture(createUserFixture(), {id: profileId, name: ''});
        const item = createActivitySlotFixture({id: slotId});
        const row = Object.assign({} as ActivityAssignment, {id: 42, item, profile, activityAssignmentRoles: []});
        expect(projectActivityAssignees([row])).toEqual({[slotId.toLowerCase()]: [
                {id: 42, profileId, name: '', roles: []},
            ]});
        expect(mergeParticipants([{profileId, name: 'First', arrivalDate: '2027-06-01'}], [
            {profileId: profileId.toLowerCase(), name: 'Latest', departureDate: '2027-06-03'},
        ])).toEqual([{profileId: profileId.toLowerCase(), name: 'Latest', arrivalDate: '2027-06-01', departureDate: '2027-06-03'}]);
        expect(participantsFromAssignments({['profile:' + profileId]: []})).toEqual([{profileId: profileId.toLowerCase()}]);
        expect(row.item.id).toBe(slotId);
        expect(row.profile.id).toBe(profileId);
    });

    /**
     * Reject a reassignment whose source and target are the same UUID value despite different case, using the
     * existing 400 source diagnostic.
     */
    it('rejects differently spelled references to the same reassignment source before persistence', () => {
        const itemId = 'ABCD1234-ABCD-4ABC-8ABC-ABCDEF123456';
        expect(() => normalizeRecommendationForPersistence({itemId, sourceItemId: itemId.toLowerCase(),
            profileId: 'BCDE1234-ABCD-4ABC-8ABC-ABCDEF123456', operation: 'REASSIGN'})).toThrowError(
            expect.objectContaining({status: 400, cause: 'ACTIVITY_RECOMMENDATION_SOURCE_INVALID'}),
        );
    });

    /**
     * Retain blank versus absent names, encountered role order and supplied assignment order in the display map
     * without changing hydrated relations.
     */
    it('preserves empty names, role order and saved assignment order in the slot display map', () => {
        const profile = createProfileFixture(createUserFixture(), {id: 'profile-first', name: ''});
        const absentName = Object.assign({} as Profile, {id: 'profile-second'});
        const item = createActivitySlotFixture({id: 'slot-one'});
        const roles = ['Second role', 'First role'].map(title => Object.assign({} as ActivityAssignmentRole, {
            role: Object.assign({} as ActivityRole, {title}),
        }));
        const rows = [
            Object.assign({} as ActivityAssignment, {id: 9, item, profile, activityAssignmentRoles: roles}),
            Object.assign({} as ActivityAssignment, {id: 2, item, profile: absentName, activityAssignmentRoles: []}),
        ];
        expect(projectActivityAssignees(rows)).toEqual({'slot-one': [
                {id: 9, profileId: 'profile-first', name: '', roles: ['Second role', 'First role']},
                {id: 2, profileId: 'profile-second', name: '—', roles: []},
            ]});
        expect(rows[0].profile.name).toBe('');
        expect(rows[0].activityAssignmentRoles).toBe(roles);
    });

    /**
     * Return no FREE-mode proposals before saved stay requirements are needed; the matching REQUIRED-mode
     * control must reject missing requirements.
     */
    it('bypasses all requirement validation and allocation in free mode', () => {

        // Protects FREE mode from spending CPU or inventing recommendations without targets.
        const context = createAutoAssignmentContext({
            plan: {...createAutoAssignmentContext().plan, assignmentMode: 'FREE'},
            stayRequirements: [],
        });

        expect(generateFairRecommendations(context)).toEqual([]);
        expect(() => generateFairRecommendations({...context, plan: {...context.plan, assignmentMode: 'REQUIRED'}}))
            .toThrow('Required mode needs saved stay-duration requirements');
    });

    /**
     * Require deterministic two-person/two-slot coverage from the fixture and omit automatic named-role
     * selections.
     */
    it('fills normal capacity fairly and never emits named role choices', () => {

        // Protects participant fairness while keeping skill-based named roles a manual decision.
        const context = createAutoAssignmentContext();
        const first = generateFairRecommendations(context);
        const second = generateFairRecommendations(context);

        expect(first).toEqual(second);
        expect(first).toHaveLength(2);
        expect(new Set(first.map((recommendation) => recommendation.itemId)).size).toBe(2);
        expect(new Set(first.map((recommendation) => recommendation.profileId)).size).toBe(2);
        expect(first.every((recommendation) => !('roleId' in recommendation))).toBe(true);
    });

    /**
     * Reposition a flexible participant's generated pending choice so the late-arrival participant can occupy
     * the only remaining feasible day.
     */
    it('moves a pending recommendation to repair a constrained empty slot', () => {

        // Protects total fill when retaining an old pending choice would strand a constrained slot.
        const flexible = createAutoAssignmentParticipant('1');
        const dayTwoOnly = createAutoAssignmentParticipant('2', {
            arrivalDate: '2027-06-02',
        });
        const context = createAutoAssignmentContext({
            slots: [
                createAutoAssignmentSlot('slot-a', '2027-06-01'),
                createAutoAssignmentSlot('slot-b', '2027-06-02', {startTime: '13:00:00', endTime: '14:00:00'}),
            ],
            participants: [flexible, dayTwoOnly],
            existingRecommendations: [{
                itemId: 'slot-b',
                profileId: flexible.profileId,
                status: 'PENDING',
            }],
        });

        const recommendations = generateFairRecommendations(context);

        expect(recommendations).toEqual(expect.arrayContaining([
            expect.objectContaining({itemId: 'slot-a', profileId: flexible.profileId}),
            expect.objectContaining({itemId: 'slot-b', profileId: dayTwoOnly.profileId}),
        ]));
    });

    /**
     * Reserve the supplied approved participant/slot and return only the other participant's remaining feasible
     * proposal.
     */
    it('treats approved recommendations as locked while recalculating pending work', () => {

        // Protects organizer decisions from being displaced by a later automatic run.
        const context = createAutoAssignmentContext();
        const approvedParticipant = context.participants[0];
        const otherParticipant = context.participants[1];
        context.existingRecommendations = [{
            itemId: 'slot-a',
            profileId: approvedParticipant.profileId,
            status: 'APPROVED',
        }];

        const recommendations = generateFairRecommendations(context);

        expect(recommendations).toEqual([
            expect.objectContaining({itemId: 'slot-b', profileId: otherParticipant.profileId}),
        ]);
    });

    /**
     * Preserve rejection memory for the sole available participant/slot pair instead of regenerating that
     * suggestion.
     */
    it('does not recreate a recommendation that an organizer rejected', () => {

        // Protects rejection history from being counted as fill and then discarded during persistence.
        const context = createAutoAssignmentContext({
            slots: [createAutoAssignmentSlot('rejected-slot', '2027-06-01')],
            participants: [createAutoAssignmentParticipant('1', {departureDate: '2027-06-01'})],
            existingRecommendations: [{
                itemId: 'rejected-slot',
                profileId: '00000000-0000-4000-8000-000000000001',
                status: 'REJECTED',
            }],
        });

        expect(generateFairRecommendations(context)).toEqual([]);
    });

    /**
     * Compare capped and explicitly overfilled versions of the same scene, requiring normal slot fill before
     * additional participant work.
     */
    it('uses overfill only after all normally fillable capacity is occupied', () => {

        // Protects the explicit overfill flag as a last-resort way to satisfy every participant requirement.
        const fullStay = createAutoAssignmentParticipant('1');
        const dayOneA = createAutoAssignmentParticipant('2', {departureDate: '2027-06-01'});
        const dayOneB = createAutoAssignmentParticipant('3', {departureDate: '2027-06-01'});
        const base = createAutoAssignmentContext({
            participants: [fullStay, dayOneA, dayOneB],
            stayRequirements: [createStayRequirement(1, 1), createStayRequirement(2, 2)],
        });

        const capped = generateFairRecommendations(base);
        const overfilled = generateFairRecommendations({
            ...base,
            plan: {...base.plan, allowOverfillAfterFull: true},
        });

        expect(capped).toHaveLength(2);
        expect(new Set(capped.map((recommendation) => recommendation.itemId))).toEqual(new Set(['slot-a', 'slot-b']));
        expect(overfilled).toHaveLength(4);
        expect(new Set(overfilled.map((recommendation) => recommendation.profileId))).toEqual(
            new Set([fullStay.profileId, dayOneA.profileId, dayOneB.profileId]),
        );
    });

    /** Give both participants one place in the shared two-person slot despite their unequal required totals. */
    it('balances fulfillment ratios before giving a participant their second shift', () => {

        // Protects fairness as the primary tie-breaker even when one participant has a larger target.
        const first = createAutoAssignmentParticipant('1');
        const second = createAutoAssignmentParticipant('2', {departureDate: '2027-06-01'});
        const context = createAutoAssignmentContext({
            slots: [createAutoAssignmentSlot('shared', '2027-06-01', {maxAssignees: 2})],
            participants: [first, second],
            stayRequirements: [createStayRequirement(1, 1), createStayRequirement(2, 2)],
        });

        const recommendations = generateFairRecommendations(context);

        expect(recommendations).toHaveLength(2);
        expect(new Set(recommendations.map((recommendation) => recommendation.profileId)).size).toBe(2);
    });

    /**
     * Require two assignments per participant across the four-day fixture with at least two days separating
     * their selected slots.
     */
    it('spreads each participant shifts across their full attendance window', () => {

        // Protects recommendations from clustering every participant into the earliest chronological slots.
        const slots = Array.from({length: 4}, (_, index) =>
            createAutoAssignmentSlot(`day-${index + 1}`, `2027-06-0${index + 1}`));
        const participants = [createAutoAssignmentParticipant('1'), createAutoAssignmentParticipant('2')]
            .map((participant) => ({...participant, departureDate: '2027-06-04'}));
        const recommendations = generateFairRecommendations(createAutoAssignmentContext({
            plan: {...createAutoAssignmentContext().plan, endDate: '2027-06-04'},
            slots,
            participants,
            stayRequirements: [1, 2, 3, 4].map((stayDays) => createStayRequirement(stayDays, 2)),
        }));

        for (const participant of participants) {
            const days = recommendations
                .filter((recommendation) => recommendation.profileId === participant.profileId)
                .map((recommendation) => slots.find((slot) => slot.id === recommendation.itemId)!.day)
                .sort();
            expect(days).toHaveLength(2);
            expect(Number(days[1].slice(-2)) - Number(days[0].slice(-2))).toBeGreaterThanOrEqual(2);
        }
    });

    /**
     * Treat the supplied first-day commitment as captured work and select the literal final-day slot for the
     * participant's remaining requirement.
     */
    it('uses locked assignments when choosing the next temporal anchor', () => {

        // Protects recalculation from placing a participant's remaining work beside an existing early shift.
        const participant = createAutoAssignmentParticipant('1', {departureDate: '2027-06-04'});
        const slots = Array.from({length: 4}, (_, index) =>
            createAutoAssignmentSlot(`day-${index + 1}`, `2027-06-0${index + 1}`));
        const recommendations = generateFairRecommendations(createAutoAssignmentContext({
            plan: {...createAutoAssignmentContext().plan, endDate: '2027-06-04'},
            slots,
            participants: [participant],
            stayRequirements: [1, 2, 3, 4].map((stayDays) => createStayRequirement(stayDays, 2)),
            existingAssignments: {
                [`profile:${participant.profileId}`]: [{
                    id: 'day-1',
                    day: '2027-06-01',
                    startTime: '09:00:00',
                    endTime: '10:00:00',
                }],
            },
        }));

        expect(recommendations).toEqual([
            expect.objectContaining({itemId: 'day-4', profileId: participant.profileId}),
        ]);
    });

    /**
     * Exclude the supplied existing first-slot commitment and propose only the participant's second-slot
     * requirement.
     */
    it('never recommends a participant for a slot they already hold', () => {

        // Protects regeneration after manual assignment changes from duplicating an existing commitment.
        const participant = createAutoAssignmentParticipant('1');
        const recommendations = generateFairRecommendations(createAutoAssignmentContext({
            participants: [participant],
            stayRequirements: [createStayRequirement(1, 1), createStayRequirement(2, 2)],
            existingAssignments: {
                [`profile:${participant.profileId}`]: [{
                    id: 'slot-a',
                    day: '2027-06-01',
                    startTime: '09:00:00',
                    endTime: '10:00:00',
                }],
            },
        }));

        expect(recommendations).toEqual([
            expect.objectContaining({itemId: 'slot-b', profileId: participant.profileId}),
        ]);
    });

    /**
     * Compare enabled/disabled arrival-evening and departure-morning flags while always excluding the hard
     * arrival-morning/departure-evening boundaries.
     */
    it('uses only allowed arrival and departure boundary slots', () => {

        // Protects hard arrival-morning/departure-evening exclusions and both opt-in boundary settings.
        const participant = createAutoAssignmentParticipant('1', {
            arrivalDate: '2027-06-01',
            departureDate: '2027-06-03',
        });
        const slots = [
            createAutoAssignmentSlot('arrival-morning', '2027-06-01', {startTime: '09:00:00'}),
            createAutoAssignmentSlot('arrival-evening', '2027-06-01', {startTime: '13:00:00', endTime: '14:00:00'}),
            createAutoAssignmentSlot('middle', '2027-06-02', {startTime: '09:00:00'}),
            createAutoAssignmentSlot('departure-morning', '2027-06-03', {startTime: '09:00:00'}),
            createAutoAssignmentSlot('departure-evening', '2027-06-03', {startTime: '13:00:00', endTime: '14:00:00'}),
        ];
        const base = createAutoAssignmentContext({
            plan: {...createAutoAssignmentContext().plan, endDate: '2027-06-03'},
            participants: [participant],
            slots,
            stayRequirements: [1, 2, 3].map((stayDays) => createStayRequirement(stayDays, 5)),
        });

        const enabled = generateFairRecommendations(base);
        const disabled = generateFairRecommendations({
            ...base,
            plan: {
                ...base.plan,
                allowArrivalDayEvening: false,
                allowDepartureDayMorning: false,
            },
        });

        expect(new Set(enabled.map(({itemId}) => itemId))).toEqual(new Set([
            'arrival-evening',
            'middle',
            'departure-morning',
        ]));
        expect(disabled.map(({itemId}) => itemId)).toEqual(['middle']);
    });

    /**
     * Propose moving a roleless flexible commitment to the constrained day and filling its source with the
     * late-arrival participant.
     */
    it('reassigns a roleless committed participant to unlock a constrained slot', () => {

        // Protects augmenting repair that clearly moves an existing default-role assignment before filling its source.
        const flexible = createAutoAssignmentParticipant('1');
        const lateArrival = createAutoAssignmentParticipant('2', {arrivalDate: '2027-06-02'});
        const target = createAutoAssignmentSlot('constrained', '2027-06-01');
        const source = createAutoAssignmentSlot('source', '2027-06-02', {
            startTime: '13:00:00',
            endTime: '14:00:00',
        });
        const recommendations = generateFairRecommendations(createAutoAssignmentContext({
            slots: [target, source],
            participants: [flexible, lateArrival],
            existingAssignments: {
                [`profile:${flexible.profileId}`]: [{...source, hasNamedRole: false}],
            },
        }));

        expect(recommendations).toEqual(expect.arrayContaining([
            expect.objectContaining({
                itemId: target.id,
                profileId: flexible.profileId,
                operation: 'REASSIGN',
                sourceItemId: source.id,
            }),
            expect.objectContaining({
                itemId: source.id,
                profileId: lateArrival.profileId,
                operation: 'ASSIGN',
            }),
        ]));
    });

    /** Keep the same constrained repair unavailable when its only movable source carries a named role. */
    it('does not reassign a committed participant who holds a named role', () => {

        // Protects named-role commitments from being silently destroyed by automatic repair.
        const flexible = createAutoAssignmentParticipant('1');
        const lateArrival = createAutoAssignmentParticipant('2', {arrivalDate: '2027-06-02'});
        const target = createAutoAssignmentSlot('constrained', '2027-06-01');
        const source = createAutoAssignmentSlot('source', '2027-06-02', {
            startTime: '13:00:00',
            endTime: '14:00:00',
        });

        expect(generateFairRecommendations(createAutoAssignmentContext({
            slots: [target, source],
            participants: [flexible, lateArrival],
            existingAssignments: {
                [`profile:${flexible.profileId}`]: [{...source, hasNamedRole: true}],
            },
        }))).toEqual([]);
    });
});
