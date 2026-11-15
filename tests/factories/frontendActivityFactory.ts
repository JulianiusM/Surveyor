/**
 * Builds saved Activity recommendation responses shared by pure draft-contract and mounted review-editor tests.
 * Stable people/slot/recommendation identities expose selection, reciprocal moves and independent pairing without
 * invoking the allocator.
 * The reciprocal scene deliberately contains no draft-only pairing metadata, so tests cannot infer intent merely from
 * reversed endpoints.
 * These are generated wire-contract values; no slot, assignment, job or recommendation is persisted.
 */
import type {ActivityRecommendationsContract} from '../../src/types/shared/ApiSchemas';



const profileId = '22222222-2222-4222-8222-222222222222';
const slotId = '33333333-3333-4333-8333-333333333333';
const otherId = '44444444-4444-4444-8444-444444444444';
const recommendationId = '55555555-5555-4555-8555-555555555555';
const jobId = '66666666-6666-4666-8666-666666666666';
const nextId = '77777777-7777-4777-8777-777777777777';

/**
 * Create a fresh generated recommendation response with two stable slots and one pending assignment proposal.
 * Supply one participant option and explicit empty assignments/warnings/job state for draft and mounted-review
 * consumers.
 * No allocator, pairing rule or persistence operation produces these controlled wire inputs.
 */
export function workspace(): ActivityRecommendationsContract {
    const slot = {id: slotId, title: 'Breakfast', day: '2030-06-01', startTime: '09:00:00', endTime: '10:00:00'};
    return {recommendations: [{id: recommendationId, item: slot, profile: {id: profileId, name: 'Alex'}, sourceItem: null,
            operation: 'ASSIGN', status: 'PENDING', manual: false}], slots: [slot, {...slot, id: otherId, title: 'Lunch', startTime: '12:00:00', endTime: '13:00:00'}],
        participantOptions: [{key: 'profile:' + profileId, profileId, label: 'Alex', arrivalDate: null, departureDate: null}],
        existingAssignments: [], warnings: [], autoGenerationJob: null};
}

/**
 * Create four saved reassignment proposals with reversed endpoints but no draft-only pairing metadata.
 * Rebuild participant options and existing source assignments for four stable people, alternating the two slots.
 * Return fresh controlled wire data so production draft pairing cannot infer two independent swap groups solely from
 * endpoint symmetry.
 */
export function reciprocalWorkspace(): ActivityRecommendationsContract {
    const saved = workspace();

    // Rebuild saved sources and targets independently so pairing tests cannot inherit draft-only metadata.
    const people = [{id: profileId, name: 'Alex'}, {id: otherId, name: 'Blair'},
    {id: nextId, name: 'Casey'}, {id: jobId, name: 'Dana'}];
    const ids = [recommendationId, jobId, nextId, '88888888-8888-4888-8888-888888888888'];
    saved.recommendations = [];
    saved.existingAssignments = [];
    saved.participantOptions = [];

    // Alternate source slots for two reciprocal pairs while retaining each person's saved assignment.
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
