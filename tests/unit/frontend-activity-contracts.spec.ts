import {beforeAll, describe, expect, it, vi} from 'vitest';
import type {ActivityRecommendationDraftRow} from '../../src/types/FrontendActivityRecommendationTypes';
import type {components} from '../../src/types/api/v1';
import {analyzeRequirementDraft, createRequirementDraft, requirementInput, requirementAnalysisInput} from '../../src/frontend/features/activity/requirements';
import {ActivityApi} from '../../src/frontend/features/activity/api';
import {FrontendApi} from '../../src/frontend/app/api';
import {InvalidInputError} from '../../src/frontend/app/transport';
import {prepareFrontendInputContracts} from '../support/frontendContracts';
import {activityCreationWeeks, activityParticipantName} from '../../src/frontend/features/activity/presentation';
import {createTranslator} from '../../src/common/localization/translator';
import {manualRecommendationRows, pairRecommendationRows, reconcileRecommendationRows, recommendationIdentity, recommendationPartners, recommendationRelationship, recommendationReview, revalidateRecommendationGroups, rolelessRecommendationAssignments} from '../../src/frontend/features/activity/recommendationDraft';
import {contractValidator} from '../../src/backend/modules/api/contracts';

describe('Activity legacy identity wire contracts', () => {
    it('uses canonical strings for role catalogs, slot edits and attendance membership', () => {
        const role = contractValidator('ActivityRole');
        expect(role({id: '7', title: 'Kitchen lead', description: null})).toBe(true);
        expect(role({id: 7, title: 'Kitchen lead', description: null})).toBe(false);
        const slot = contractValidator('ActivitySlotPatch');
        expect(slot({roles: ['7']})).toBe(true);
        expect(slot({roles: [7]})).toBe(false);
        expect(slot({roles: ['07']})).toBe(false);

        const attendance = contractValidator('ActivityRequirementAttendance');
        const person = {profileId: null, name: 'Alex', arrivalDate: null, departureDate: null, roleIds: ['7']};
        expect(attendance(person)).toBe(true);
        expect(attendance({...person, roleIds: [7]})).toBe(false);
    });

    it('retains zero requirement counts while rejecting numeric role and override identities', () => {
        const validate = contractValidator('ActivityRequirementsInput');
        const input = {assignmentMode: 'REQUIRED', generalRequiredShifts: 0, roundingMode: 'CEIL', bindingDeadline: null,
            allowOverfillAfterFull: false, allowExternalAssignees: false, allowArrivalDayEvening: true, allowDepartureDayMorning: true,
            roleRequirements: [{roleId: '7', requiredShifts: 0}], stayRequirements: [],
            overrides: [{id: '8', profileId: '22222222-2222-4222-8222-222222222222', roleId: '7', requiredShifts: 0}]};
        expect(validate(input)).toBe(true);
        expect(validate({...input, roleRequirements: [{roleId: 7, requiredShifts: 0}]})).toBe(false);
        expect(validate({...input, overrides: [{...input.overrides[0], id: 8}]})).toBe(false);
    });
});

const planId = '11111111-1111-4111-8111-111111111111';
const profileId = '22222222-2222-4222-8222-222222222222';

function configuration(): components['schemas']['ActivityRequirements'] {
    return {
        plan: {id: planId, assignmentMode: 'REQUIRED', generalRequiredShifts: 2, roundingMode: 'CEIL', bindingDeadline: null,
            startDate: '2030-06-01', endDate: '2030-06-02', allowOverfillAfterFull: false, allowExternalAssignees: false,
            allowArrivalDayEvening: true, allowDepartureDayMorning: true},
        roleRequirements: [], stayRequirements: [{stayDays: 1, requiredShifts: 1}, {stayDays: 2, requiredShifts: 2}], overrides: [],
        allRoles: [{id: '7', title: 'Kitchen lead', description: null}],
        participants: [{participantKey: 'profile:' + profileId, name: 'Alex', roleIds: ['7'], roles: ['Kitchen lead'], requiredShifts: 2,
            assignedShifts: 0, remainingShifts: 2, source: 'general', attendanceDays: 2, attendance: {arrivalDate: null, departureDate: null}, assignmentMode: 'REQUIRED'}],
        capacitySummary: {availableSlots: 2, requiredSlots: 2, difference: 0, configurationComplete: true},
        calculationContext: {participants: [{profileId, name: 'Alex', roleIds: ['7'], arrivalDate: null, departureDate: null}],
            assignedShiftCounts: {['profile:' + profileId]: 0}, slots: [{id: planId, day: '2030-06-01', startTime: null, endTime: null, maxAssignees: 2, roles: []}]},
        overrideTargets: [{key: 'profile:' + profileId, profileId, label: 'Alex', arrivalDate: null, departureDate: null}],
    };
}

beforeAll(() => prepareFrontendInputContracts(['updateActivityRequirements', 'createActivityPlan']));

describe('Activity requirement draft and wire boundaries', () => {
    it('keeps zero duration, role and personal overrides in precedence order', () => {
        const config = configuration();
        config.stayRequirements[1].requiredShifts = 0;
        const draft = createRequirementDraft(config);
        expect(draft.stays[1].value).toBe('0');
        expect(analyzeRequirementDraft(config, draft).participants[0]).toMatchObject({requiredShifts: 0, source: 'general'});
        draft.stays[1].value = '4';
        draft.roles[0].value = '0';
        expect(analyzeRequirementDraft(config, draft).participants[0]).toMatchObject({requiredShifts: 0, source: 'role'});
        draft.overrides.push({key: 0, profileId, roleId: '', value: '0'});
        expect(analyzeRequirementDraft(config, draft).participants[0]).toMatchObject({requiredShifts: 0, source: 'override'});
        expect(requirementInput(draft).overrides).toEqual([{profileId, roleId: null, requiredShifts: 0}]);
    });

    it('keeps wire and draft identities as strings while sharing one numeric engine boundary', () => {
        const config = configuration();
        config.overrides = [{id: '8', profileId, roleId: '7', requiredShifts: 0, profileName: 'Alex'}];
        config.calculationContext.slots[0].roles = [{roleId: '7', maxQty: 1, assignedQty: 0}];
        const original = JSON.stringify(config);
        const draft = createRequirementDraft(config);
        draft.roles[0].value = '1';

        const wire = requirementInput(draft);
        expect(wire.roleRequirements[0].roleId).toBe('7');
        expect(wire.overrides[0]).toMatchObject({id: '8', roleId: '7'});
        const engine = requirementAnalysisInput(config, draft);
        expect(engine.roleRequirements[0].roleId).toBe(7);
        expect(engine.overrides[0]).toMatchObject({id: 8, roleId: 7});
        expect(engine.participants[0].roleIds).toEqual([7]);
        expect(engine.slots[0].roles[0].roleId).toBe(7);
        expect(analyzeRequirementDraft(config, draft).participants[0]).toMatchObject({source: 'override', requiredShifts: 0, roleIds: ['7']});
        expect(JSON.stringify(config)).toBe(original);
    });

    it('recalculates hypothetical open-role coverage from unsaved role settings', () => {
        const config = configuration();
        config.calculationContext.participants[0].roleIds = [];
        config.calculationContext.slots[0].roles = [{roleId: '7', maxQty: 1, assignedQty: 0}];
        const draft = createRequirementDraft(config);
        draft.stays[1].value = '4';
        draft.roles[0].value = '1';
        const result = analyzeRequirementDraft(config, draft);
        expect(result.participants[0]).toMatchObject({requiredShifts: 4, source: 'general'});
        expect(result.capacitySummary).toMatchObject({requiredSlots: 1, availableSlots: 2,
            hypotheticalRoleCoverage: {filledRoleCount: 1, removedRequiredShifts: 3}});
        draft.roles[0].value = '0';
        expect(analyzeRequirementDraft(config, draft).capacitySummary.requiredSlots).toBe(0);
    });

    it('rejects invalid baseline and role counts with their actual typed field before delivery', async () => {
        const request = vi.fn(async () => new Response('{}'));
        const api = new ActivityApi(new FrontendApi(() => true, vi.fn(), request));
        const scope = {context: null, csrfToken: null, epoch: 0, locale: 'en'};
        for (const [kind, value, field, rule] of [
            ['baseline', -1, 'activity.requirements.baseline', 'minimum'],
            ['role', 1.5, 'activity.requirements.roles', 'type'],
        ] as const) {
            const draft = createRequirementDraft(configuration());
            if (kind === 'baseline') draft.generalRequiredShifts = String(value);
            else draft.roles[0].value = String(value);
            const failure = await api.saveRequirements(planId, requirementInput(draft), scope).catch(error => error);
            expect(failure).toBeInstanceOf(InvalidInputError);
            expect(failure.diagnostic).toMatchObject({field: {label: field}, rule,
                ...(kind === 'baseline' ? {limit: 0} : {type: 'integer'})});
            expect(request).not.toHaveBeenCalled();
        }
    });
});

const slotId = '33333333-3333-4333-8333-333333333333';
const otherId = '44444444-4444-4444-8444-444444444444';
const recommendationId = '55555555-5555-4555-8555-555555555555';
const jobId = '66666666-6666-4666-8666-666666666666';
const nextId = '77777777-7777-4777-8777-777777777777';
function workspace(): components['schemas']['ActivityRecommendations'] {
    const slot = {id: slotId, title: 'Breakfast', day: '2030-06-01', startTime: '09:00:00', endTime: '10:00:00'};
    return {recommendations: [{id: recommendationId, item: slot, profile: {id: profileId, name: 'Alex'}, sourceItem: null,
            operation: 'ASSIGN', status: 'PENDING', manual: false}], slots: [slot, {...slot, id: otherId, title: 'Lunch', startTime: '12:00:00', endTime: '13:00:00'}],
        participantOptions: [{key: 'profile:' + profileId, profileId, label: 'Alex', arrivalDate: null, departureDate: null}],
        existingAssignments: [], warnings: [], autoGenerationJob: null};
}

function reciprocalWorkspace(): components['schemas']['ActivityRecommendations'] {
    const saved = workspace();
    const people = [{id: profileId, name: 'Alex'}, {id: otherId, name: 'Blair'},
    {id: nextId, name: 'Casey'}, {id: jobId, name: 'Dana'}];
    const ids = [recommendationId, jobId, nextId, '88888888-8888-4888-8888-888888888888'];
    saved.recommendations = [];
    saved.existingAssignments = [];
    saved.participantOptions = [];
    for (const [index, person] of people.entries()) {
        const source = saved.slots[index % 2]!;
        const target = saved.slots[1 - index % 2]!;
        saved.recommendations.push({id: ids[index]!, profile: person, item: target, sourceItem: source,
            status: 'PENDING', operation: 'REASSIGN', manual: true});
        saved.existingAssignments.push({profile: person, item: source, roles: ['default']});
        saved.participantOptions.push({key: 'profile:' + person.id, profileId: person.id, label: person.name,
            arrivalDate: null, departureDate: null});
    }
    return saved;
}

describe('Activity recommendation draft identities and civil presentation', () => {
    it('preserves explicit single moves and known pairs through fresh operation identities', () => {
        const saved = reciprocalWorkspace();
        const previous: ActivityRecommendationDraftRow[] = saved.recommendations.map((value, index) => ({key: String(index), value}));
        pairRecommendationRows(previous[0]!, previous[1]!);
        pairRecommendationRows(previous[2]!, previous[3]!);
        let key = 10;
        function nextKey(): string { return String(++key); }
        const renamed = saved.recommendations.map(value => ({...value, profile: {...value.profile, name: 'Renamed'}}));
        const refreshed = reconcileRecommendationRows(renamed, previous, nextKey);
        expect(recommendationPartners(refreshed, refreshed[2]!).map(row => row.value.profile.id)).toEqual([nextId, jobId]);
        expect(refreshed.map(row => row.key)).toEqual(previous.map(row => row.key));
        expect(recommendationIdentity(renamed[0]!)).toBe(recommendationIdentity(previous[0]!.value));

        // A real save first gives local legs server IDs. Operation identity
        // retains the known pair despite that one-way identity transition.
        const staged: ActivityRecommendationDraftRow[] = previous.map(row => ({key: row.key,
            value: {...row.value, id: undefined}, swapGroup: row.swapGroup}));
        const persisted = reconcileRecommendationRows(renamed, staged, nextKey);
        expect(recommendationPartners(persisted, persisted[2]!).map(row => row.value.profile.id)).toEqual([nextId, jobId]);

        // A missing known leg cannot turn the survivor into another swap merely
        // because a new reverse move would be the only available candidate.
        const replacement = {...renamed[1]!, id: '99999999-9999-4999-8999-999999999999', profile: {id: slotId, name: 'Replacement'}};
        const replaced = reconcileRecommendationRows([renamed[0]!, replacement], refreshed, nextKey);
        expect(replaced[0]!.swapGroup).toBeNull();
        expect(recommendationPartners(replaced, replaced[0]!)).toEqual([replaced[0]]);
        revalidateRecommendationGroups(refreshed, [renamed[0]!, replacement, renamed[2]!, renamed[3]!]);
        expect(refreshed[0]!.swapGroup).toBeNull();
        expect(refreshed[1]!.swapGroup).toBeNull();
        expect(recommendationPartners(refreshed, refreshed[2]!)).toHaveLength(2);

        const singles: ActivityRecommendationDraftRow[] = saved.recommendations.slice(0, 2).map((value, index) => ({key: String(index), value, swapGroup: null}));
        expect(recommendationRelationship(singles, singles[0]!).kind).toBe('single');
        expect(recommendationPartners(singles, singles[1]!)).toEqual([singles[1]]);
        const restored = singles.map(row => ({key: row.key, value: row.value}));
        expect(recommendationRelationship(restored, restored[0]!).kind).toBe('ambiguous');
        const ambiguous = previous.map(row => ({key: row.key, value: row.value}));
        expect(recommendationRelationship(ambiguous, ambiguous[0]!).kind).toBe('ambiguous');
    });

    it('constructs reciprocal roleless swaps and preserves manual/generated rejection provenance', () => {
        const saved = workspace();
        saved.recommendations = [];
        saved.participantOptions.push({key: 'profile:' + otherId, profileId: otherId, label: 'Blair', arrivalDate: null, departureDate: null});
        saved.existingAssignments = [{item: saved.slots[0], profile: {id: profileId, name: 'Alex'}, roles: ['default']},
        {item: saved.slots[1], profile: {id: otherId, name: 'Blair'}, roles: ['default']}];
        const values = manualRecommendationRows(saved, [], {targetSlotId: saved.slots[1].id, operation: 'SWAP', profileId,
            sourceItemId: saved.slots[0].id, swapProfileId: otherId});
        const rows = values.map((value, index) => ({key: String(index), value}));
        expect(values).toHaveLength(2);
        expect(recommendationPartners(rows, rows[0])).toHaveLength(2);
        for (const row of recommendationPartners(rows, rows[0])) row.value.status = 'REJECTED';
        expect(recommendationReview(rows).recommendations).toHaveLength(0);
        rows[0].value.manual = false;
        expect(recommendationReview(rows).recommendations).toMatchObject([{operation: 'REASSIGN', status: 'REJECTED', manual: false}]);
        saved.existingAssignments[0].roles = ['Kitchen lead'];
        expect(rolelessRecommendationAssignments(saved, profileId)).toHaveLength(0);
        expect(() => manualRecommendationRows(saved, [], {targetSlotId: saved.slots[1].id, operation: 'REASSIGN', profileId,
            sourceItemId: saved.slots[0].id, swapProfileId: ''})).toThrow();
    });

    it('keeps raw names and caller-specific fallback identities separate from translated presentation', () => {
        const {t} = createTranslator('de');
        expect(activityParticipantName('Participant', t, false)).toBe('Participant');
        expect(activityParticipantName('Profile #' + otherId, t, false, otherId)).toBe('Profile #' + otherId);
        expect(activityParticipantName('', t, false, otherId)).toBe('');
        expect(activityParticipantName('', t, undefined, otherId)).toBe('');
        expect(activityParticipantName('Participant', t, true)).toBe('Person');
        expect(activityParticipantName('Profile #' + otherId, t, true, otherId)).toBe('Profil #' + otherId);
    });

    it('groups partial weeks and leap-day dates without changing stored civil days', () => {
        expect(activityCreationWeeks('2030-06-03', '2030-06-04')).toEqual([['2030-06-03', '2030-06-04']]);
        expect(activityCreationWeeks('2032-02-28', '2032-03-02')).toEqual([['2032-02-28', '2032-02-29'], ['2032-03-01', '2032-03-02']]);
        expect(activityCreationWeeks('2032-03-02', '2032-03-01')).toEqual([]);
    });
});

describe('Activity creation generated field diagnostics', () => {
    it('identifies root and second-day slot field limits before delivering creation', async () => {
        const request = vi.fn(async () => new Response('{}'));
        const api = new ActivityApi(new FrontendApi(() => true, vi.fn(), request));
        const scope = {context: null, csrfToken: null, epoch: 0, locale: 'en'};
        for (const field of ['title', 'description', 'slot-title', 'slot-description', 'slot-capacity'] as const) {
            const input: components['schemas']['ActivityCreateInput'] = {
                title: 'Weekend duties', description: '', startDate: '2030-06-01', endDate: '2030-06-02', eventId: null,
                defaultPermissions: {participant: 1, guest: 0, authenticated: 0, public: 0},
                slots: [{id: slotId, day: '2030-06-01', position: 0, title: 'Breakfast', description: '', startTime: null, endTime: null, maxAssignees: 1},
                    {id: otherId, day: '2030-06-02', position: 0, title: 'Lunch', description: '', startTime: null, endTime: null, maxAssignees: 1}],
            };
            if (field === 'title') input.title = 'x'.repeat(256);
            else if (field === 'description') input.description = 'x'.repeat(16001);
            else if (field === 'slot-title') input.slots[1].title = 'x'.repeat(256);
            else if (field === 'slot-description') input.slots[1].description = 'x'.repeat(16001);
            else input.slots[1].maxAssignees = 0;
            const failure = await api.createActivity(input, null, scope).catch(error => error);
            expect(failure).toBeInstanceOf(InvalidInputError);
            const label = field.endsWith('title') ? 'packing.title' : field.endsWith('description') ? 'packing.description' : 'activity.maxParticipants';
            expect(failure.diagnostic).toMatchObject({field: {label,
                ...(field.startsWith('slot-') ? {row: {label: 'validation.slot', number: 1, day: '2030-06-02'}} : {})},
                rule: field === 'slot-capacity' ? 'minimum' : 'maxLength',
                limit: field === 'slot-capacity' ? 1 : field.endsWith('title') ? 255 : 16000});
            expect(request).not.toHaveBeenCalled();
        }
    });
});
