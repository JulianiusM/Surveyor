/** Pure saved recommendation scenes shared by draft-contract and mounted editor tests. */
import type {components} from '../../src/types/api/v1';

const profileId = '22222222-2222-4222-8222-222222222222';
const slotId = '33333333-3333-4333-8333-333333333333';
const otherId = '44444444-4444-4444-8444-444444444444';
const recommendationId = '55555555-5555-4555-8555-555555555555';
const jobId = '66666666-6666-4666-8666-666666666666';
const nextId = '77777777-7777-4777-8777-777777777777';

/** Build independent saved slots and one pending assignment with stable fixture identities. */
export function workspace(): components['schemas']['ActivityRecommendations'] {
    const slot = {id: slotId, title: 'Breakfast', day: '2030-06-01', startTime: '09:00:00', endTime: '10:00:00'};
    return {recommendations: [{id: recommendationId, item: slot, profile: {id: profileId, name: 'Alex'}, sourceItem: null,
            operation: 'ASSIGN', status: 'PENDING', manual: false}], slots: [slot, {...slot, id: otherId, title: 'Lunch', startTime: '12:00:00', endTime: '13:00:00'}],
        participantOptions: [{key: 'profile:' + profileId, profileId, label: 'Alex', arrivalDate: null, departureDate: null}],
        existingAssignments: [], warnings: [], autoGenerationJob: null};
}

/** Four saved moves share endpoints but belong to two independently authored
 * swaps. Their wire representation deliberately contains no pairing metadata. */
export function reciprocalWorkspace(): components['schemas']['ActivityRecommendations'] {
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
