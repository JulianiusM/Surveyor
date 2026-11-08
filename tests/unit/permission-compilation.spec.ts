import type {PermissionCompilationDetailedFactsDefinitionsTargetCells} from '../../src/types/TestPermissionTypes';
import type {
    PermissionCompiledInputStorage,
    PermissionCompiledPolicySource,
    PermissionCompiledSourceStorage
} from '../../src/types/PermissionCompiledTypes';
import type {
    PermissionPair, PermissionPolicyTarget, PermissionRecipient, PermissionSourceFacts,
} from '../../src/types/PermissionPolicyTypes';
import type {PermissionStoredDecision} from '../../src/types/PermissionStorageTypes';
import {describe, expect, it} from 'vitest';
import {compilePermissionPolicy, PERMISSION_COMPILED_LAYOUT, PermissionCompiledFrameError,
    permissionPairIndex, prepareCompiledPermissionMask, preparedPermissionsAllow, readCanonicalPolicy,
    PERMISSION_RUNTIME_CATALOGUE_KEY, PERMISSION_WORD_COUNT, supportedPermissionWords,
    validateCompiledPermissionFrame} from '../../src/backend/modules/permissions/compilation';
import {evaluatePermissionFacts} from '../../src/backend/modules/permissions/evaluation';
import {permissionAudiencePosition} from '../../src/backend/modules/permissions/resolution';
import historicalPairIdentities from '../fixtures/permissions/permanent-pair-identities-2026-11-05.json';

const actor = 'abcdef00-0000-4000-8000-000000000001';
const owner = 'abcdef00-0000-4000-8000-000000000002';
const rootId = 'abcdef00-0000-4000-8000-000000000003';
const eventId = 'abcdef00-0000-4000-8000-000000000004';
const read: PermissionPair = {capability: 'resource.read', responsibility: 'use'};
const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: actor};

function input(type: PermissionCompiledInputStorage['resource']['resourceType'] = 'packing',
    policies: readonly PermissionCompiledPolicySource[] = []): PermissionCompiledInputStorage {
    return {resource: {resourceType: type, resourceId: type === 'event' ? eventId : rootId}, exists: true,
        ownerProfileId: owner, eventId: null, policies, acceptedPairs: []};
}

function policy(target: PermissionPolicyTarget, cells: readonly PermissionStoredDecision[], type = 'packing' as const): PermissionCompiledPolicySource {
    return {target, compiled: compilePermissionPolicy(type, cells).compiled};
}

/** Build independent detailed evidence from the writer's cells rather than decoding the produced permission words. */
function detailedFacts(source: PermissionCompiledInputStorage, viewed: PermissionRecipient, participant: boolean,
    definitions: readonly PermissionCompilationDetailedFactsDefinitionsTargetCells[]): PermissionSourceFacts {
    return {resource: source.resource, recipient: viewed, ownerProfileId: source.ownerProfileId, participant,
        personalHeaderExists: definitions.some(entry => entry.target.kind === 'personal'),
        directGroupIds: definitions.flatMap(entry => entry.target.kind === 'group' ? [entry.target.groupId] : []),
        eventSource: null, decisions: definitions.flatMap(entry => entry.cells.map(cell => ({...cell, source: {
            resource: source.resource, origin: 'local' as const, inheritance: 'none' as const, policy: entry.target,
            position: entry.target.kind === 'audience' ? permissionAudiencePosition(entry.target.audience) : entry.target.kind}})))};
}

describe('writer-produced permission words', () => {
    it('retains permanent bit meanings under one storage format with a separate runtime catalogue identity', () => {
        expect(PERMISSION_COMPILED_LAYOUT).toBe('surveyor-policy-words/le32/1');
        expect(PERMISSION_RUNTIME_CATALOGUE_KEY).not.toBe(PERMISSION_COMPILED_LAYOUT);
        expect(permissionPairIndex({capability: 'resource.read', responsibility: 'use'})).toBe(0);
        expect(permissionPairIndex({capability: 'event.attachments.read', responsibility: 'pass'})).toBe(183);
        const compiled = compilePermissionPolicy('event', [{capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'resource.read', responsibility: 'share', value: 'deny'},
            {capability: 'event.attachments.read', responsibility: 'pass', value: 'allow'}]).compiled;
        expect(compiled.allow).toEqual([1, 0, 0, 0, 0, 8388608]);
        expect(compiled.deny).toEqual([2]);
    });

    it('retains finite cells without individual tracking, detaches inputs and orders canonical pairs', () => {
        const cells: PermissionStoredDecision[] = [{...read, responsibility: 'share', value: 'deny'}, {...read, value: 'allow'}];
        const result = compilePermissionPolicy('packing', cells);
        cells.splice(0);
        expect(result.canonical).toEqual({version: 1, cells: [{...read, value: 'allow'}, {...read, responsibility: 'share', value: 'deny'}]});
        expect(result.compiled.layout).toBe(PERMISSION_COMPILED_LAYOUT);
        expect(Object.isFrozen(result.compiled.allow)).toBe(true);
        expect(() => readCanonicalPolicy('packing', {version: 1, cells: [{...read, value: 'allow', createdAt: 'old'}]})).toThrow();
        expect(() => compilePermissionPolicy('packing', [{...read, value: 'allow'}, {...read, value: 'deny'}])).toThrow();
    });

    it('preserves empty actual policies as valid zero vectors', () => {
        const empty = compilePermissionPolicy('survey', []);
        expect(empty.canonical).toEqual({version: 1, cells: []});
        expect(empty.compiled.allow).toEqual([]);
        expect(empty.compiled.deny).toEqual([]);
        expect(() => validateCompiledPermissionFrame('survey', empty.compiled)).not.toThrow();
    });

    it('rejects the entire malformed frame even for a protected owner or an unrequested pair', () => {
        const original = compilePermissionPolicy('packing', [{...read, value: 'allow'}]).compiled;
        for (const broken of [{...original, layout: 'different'}, {...original, allow: Array(PERMISSION_WORD_COUNT + 1).fill(0)},
            {...original, deny: [...original.allow]}, {...original, allow: original.allow.map(() => -1)},
            {...original, allow: original.allow.map(String) as unknown as number[]}, {...original, allow: Array(1)},
            {...original, allow: [0, 0, 0, 0, 0, 0x80000000]}]) {
            const source = {...input('packing', [{target: {kind: 'audience' as const, audience: 'everyone' as const}, compiled: broken}]), ownerProfileId: actor};
            expect(() => prepareCompiledPermissionMask({input: source, participant: false, eventSource: null}, recipient))
                .toThrow(PermissionCompiledFrameError);
        }
    });

    it('accepts independent shorter prefixes and treats absent words as Inherit during effective folding', () => {
        const target = {kind: 'audience' as const, audience: 'everyone' as const};
        const empty = {layout: PERMISSION_COMPILED_LAYOUT, allow: [], deny: []};
        expect(() => validateCompiledPermissionFrame('packing', empty)).not.toThrow();
        const short = {layout: PERMISSION_COMPILED_LAYOUT, allow: [1], deny: [0, 1]};
        expect(() => validateCompiledPermissionFrame('packing', short)).not.toThrow();
        const source = {input: input('packing', [{target, compiled: short}]), participant: false, eventSource: null};
        const prepared = prepareCompiledPermissionMask(source, recipient);
        expect(preparedPermissionsAllow(prepared, [read])).toBe(true);
        expect(preparedPermissionsAllow(prepared, [{capability: 'items.own.manage', responsibility: 'use'}])).toBe(false);
        expect(prepared.allowed).toEqual([1]);
        expect(prepared.explicitDeny).toEqual([0, 1]);
        const inheritedEmpty = {...source, input: {...source.input, policies: [{target, compiled: {...short, allow: []}}]}};
        expect(preparedPermissionsAllow(prepareCompiledPermissionMask(inheritedEmpty, recipient), [read])).toBe(false);
    });

    it('resolves a shorter Event frame without extending its authority into absent suffix pairs', () => {
        const target = {kind: 'audience' as const, audience: 'profile' as const};
        const event = input('event', [{target, compiled: {layout: PERMISSION_COMPILED_LAYOUT, allow: [1], deny: []}}]);
        const local = {...input(), eventId, acceptedPairs: [read, {capability: 'description.read' as const, responsibility: 'use' as const}]};
        const prepared = prepareCompiledPermissionMask({input: local, participant: false,
            eventSource: {input: event, participant: true}}, recipient);
        expect(preparedPermissionsAllow(prepared, [read])).toBe(true);
        expect(preparedPermissionsAllow(prepared, [{capability: 'description.read', responsibility: 'use'}])).toBe(false);
    });

    it.each([1, false, undefined])('rejects malformed or absent existence %j before local or Event ownership', exists => {
        const local = {...input(), ownerProfileId: actor};
        const event = {...input('event'), ownerProfileId: actor};
        expect(() => prepareCompiledPermissionMask({input: {...local, exists: exists as boolean},
            participant: false, eventSource: null}, recipient)).toThrow(TypeError);
        expect(() => prepareCompiledPermissionMask({input: {...local, eventId}, participant: false,
            eventSource: {input: {...event, exists: exists as boolean}, participant: false}}, recipient)).toThrow(TypeError);
    });

    it('keeps opaque resource identities and Group identities exact', () => {
        const source = {...input('packing', [policy({kind: 'group', groupId: 'opaque group '}, [{...read, value: 'allow'}])]),
            resource: {resourceType: 'packing' as const, resourceId: 'opaque root '}};
        const prepared = prepareCompiledPermissionMask({input: source, participant: false, eventSource: null}, recipient);
        expect(prepared.resource.resourceId).toBe('opaque root ');
        expect(preparedPermissionsAllow(prepared, [read])).toBe(true);
    });

    it('lets same-origin Group Deny win but independent more-specific personal Allow survive', () => {
        const groups = [policy({kind: 'group', groupId: 'a'}, [{...read, value: 'allow'}]),
            policy({kind: 'group', groupId: 'b'}, [{...read, value: 'deny'}])];
        expect(preparedPermissionsAllow(prepareCompiledPermissionMask({input: input('packing', groups), participant: false,
            eventSource: null}, recipient), [read])).toBe(false);
        const personal = policy({kind: 'personal', profileId: actor.toUpperCase()}, [{...read, value: 'allow'}]);
        expect(preparedPermissionsAllow(prepareCompiledPermissionMask({input: input('packing', [...groups, personal]), participant: false,
            eventSource: null}, recipient), [read])).toBe(true);
    });

    it('qualifies upstream winning classes before child inheritance and adds only the two positive floors', () => {
        const connection: PermissionPair = {capability: 'connections.read', responsibility: 'use'};
        const event = input('event', [
            {target: {kind: 'audience', audience: 'everyone'}, compiled: compilePermissionPolicy('event',
                [{...read, value: 'allow'}, {...connection, value: 'allow'}]).compiled},
            {target: {kind: 'personal', profileId: actor}, compiled: compilePermissionPolicy('event', [{...read, value: 'deny'}]).compiled},
        ]);
        const child = {...input('packing', [policy({kind: 'group', groupId: 'child'}, [{...read, value: 'allow'}])]),
            eventId, acceptedPairs: [read]};
        const source: PermissionCompiledSourceStorage = {input: child, participant: false, eventSource: {input: event, participant: false}};
        const prepared = prepareCompiledPermissionMask(source, recipient);
        expect(preparedPermissionsAllow(prepared, [read])).toBe(false);
        expect(preparedPermissionsAllow(prepared, [connection])).toBe(true);
        expect(preparedPermissionsAllow(prepared, [{...connection, responsibility: 'share'}])).toBe(false);
    });

    it('never inherits anonymously and validates accepted selections before owner shortcuts', () => {
        const event = input('event', [{target: {kind: 'audience', audience: 'everyone'},
            compiled: compilePermissionPolicy('event', [{...read, value: 'allow'}]).compiled}]);
        const child = {...input(), eventId, acceptedPairs: [read]};
        const prepared = prepareCompiledPermissionMask({input: child, participant: true,
            eventSource: {input: event, participant: true}}, {accountKind: 'anonymous', profileId: null});
        expect(preparedPermissionsAllow(prepared, [read])).toBe(false);
        expect(() => prepareCompiledPermissionMask({input: {...input(), ownerProfileId: actor,
            acceptedPairs: [{...read, responsibility: 'invalid' as PermissionPair['responsibility']}]}, participant: false,
            eventSource: null}, recipient)).toThrow();
    });

    it('preserves each historical literal bit with one applicable host and a complete applicability mask', () => {
        for (const allocated of historicalPairIdentities.pairs) {
            const pair = {capability: allocated.capability, responsibility: allocated.responsibility} as PermissionPair;
            const word = Math.floor(allocated.id / 32), bit = (2 ** (allocated.id % 32)) >>> 0;
            const prefix = pair.capability.split('.')[0]!;
            const applicableHost = (['packing', 'drivers', 'activity', 'survey', 'event'].includes(prefix)
                ? prefix : 'packing') as PermissionCompiledInputStorage['resource']['resourceType'];
            // Bit allocation is host-independent. Preserve every literal once,
            // then check each host's separately constructed applicability mask.
            const expected = Array<number>(word + 1).fill(0);
            expected[word] = bit;
            const compiled = compilePermissionPolicy(applicableHost, [{...pair, value: 'allow'}]).compiled;
            expect(compiled.allow).toEqual(expected);
            expect(compiled.deny).toEqual([]);
            for (const type of ['packing', 'drivers', 'activity', 'survey', 'event'] as const) {
                // Historical feature-prefixed capabilities belong only to that
                // host; the other historical capabilities are shared.
                const applicable = !['packing', 'drivers', 'activity', 'survey', 'event'].includes(prefix) || prefix === type;
                expect(((supportedPermissionWords(type)[word] ?? 0) & bit) !== 0).toBe(applicable);
            }
        }
    });

    it('keeps independent same-word winners and denials from clearing neighboring permissions', () => {
        const description: PermissionPair = {capability: 'description.read', responsibility: 'use'};
        const participants: PermissionPair = {capability: 'participants.read', responsibility: 'use'};
        const definitions = [
            {target: {kind: 'group' as const, groupId: 'direct'}, cells: [read, participants].map(pair => ({...pair, value: 'allow' as const}))},
            {target: {kind: 'personal' as const, profileId: actor}, cells: [
                {...description, value: 'allow' as const}, {...participants, value: 'deny' as const},
            ]},
        ];
        const local = input('packing', definitions.map(entry => ({target: entry.target,
            compiled: compilePermissionPolicy('packing', entry.cells).compiled})));
        const prepared = prepareCompiledPermissionMask({input: local, participant: false, eventSource: null}, recipient);
        // Permanent IDs 0, 4 and 8 are independently frozen in the historical
        // fixture: Read/Description survive and Participants is denied.
        expect(prepared.allowed).toEqual([0x11]);
        expect(prepared.explicitDeny).toEqual([0x100]);
        expect(evaluatePermissionFacts({resource: local.resource, recipient, context: 'ordinary', pairs: [read, description, participants]},
            {status: 'complete', facts: detailedFacts(local, recipient, false, definitions)}))
            .toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}, {effectiveValue: 'allow'},
                {winningValue: 'deny', effectiveValue: 'unavailable'}]});
    });

    it('checks literal Event winners, opposite participation, local ties and both positive floors', () => {
        const connection: PermissionPair = {capability: 'connections.read', responsibility: 'use'};
        const manage: PermissionPair = {capability: 'connections.manage', responsibility: 'use'};
        const targets: PermissionPolicyTarget[] = [
            {kind: 'audience', audience: 'everyone'}, {kind: 'audience', audience: 'profile'},
            {kind: 'audience', audience: 'guest'}, {kind: 'audience', audience: 'fullAccount'},
            {kind: 'audience', audience: 'participant'}, {kind: 'group', groupId: 'event-group'},
            {kind: 'personal', profileId: actor},
        ];
        for (const [position, target] of targets.entries()) for (const eventParticipant of [false, true]) {
            const viewed: PermissionRecipient = {accountKind: position === 2 ? 'guest' : 'fullAccount', profileId: actor};
            const definitions = [{target, cells: [read, connection, manage].map(pair => ({...pair, value: 'allow' as const}))}];
            const event = input('event', definitions.map(entry => ({target: entry.target,
                compiled: compilePermissionPolicy('event', entry.cells).compiled})));
            // Local and Event participation disagree. Broad inherited winners
            // require Event registration; named/group winners do not.
            const expected = position >= 5 || eventParticipant;
            const eventEligible = position !== 4 || eventParticipant;
            for (const type of ['packing'] as const) {
                const local = {...input(type), eventId, acceptedPairs: [read]};
                const source = {input: local, participant: !eventParticipant, eventSource: {input: event, participant: eventParticipant}};
                const prepared = prepareCompiledPermissionMask(source, viewed);
                expect(preparedPermissionsAllow(prepared, [read])).toBe(expected);
                expect(preparedPermissionsAllow(prepared, [connection])).toBe(eventEligible);
                expect(preparedPermissionsAllow(prepared, [manage])).toBe(eventEligible);
                expect(preparedPermissionsAllow(prepareCompiledPermissionMask({...source,
                    input: {...local, acceptedPairs: []}}, viewed), [read])).toBe(false);
                const localParticipant = {...local, acceptedPairs: [], policies: [{
                    target: {kind: 'audience' as const, audience: 'participant' as const},
                    compiled: compilePermissionPolicy(type, [{...read, value: 'allow'}]).compiled,
                }]};
                expect(preparedPermissionsAllow(prepareCompiledPermissionMask({...source, input: localParticipant}, viewed), [read]))
                    .toBe(!eventParticipant);
                const localDeny = {...local, policies: [{target: {kind: 'personal' as const, profileId: actor},
                    compiled: compilePermissionPolicy(type, [read, connection, manage].map(pair => ({...pair, value: 'deny' as const}))).compiled}]};
                const tied = prepareCompiledPermissionMask({...source, input: localDeny}, viewed);
                expect(preparedPermissionsAllow(tied, [read])).toBe(false);
                expect(preparedPermissionsAllow(tied, [connection])).toBe(eventEligible);
                expect(preparedPermissionsAllow(tied, [manage])).toBe(eventEligible);
                const eventFacts = {...detailedFacts(event, viewed, eventParticipant, definitions),
                    resource: {...event.resource, resourceType: 'event' as const}, eventSource: null};
                expect(evaluatePermissionFacts({resource: local.resource, recipient: viewed,
                    context: 'ordinary', pairs: [read, connection, manage]}, {status: 'complete', facts: {
                    ...detailedFacts(local, viewed, !eventParticipant, []), eventSource: {event: eventFacts, acceptedPairs: [read]}}}))
                    .toMatchObject({status: 'complete', results: [
                        {effectiveValue: expected ? 'allow' : 'unavailable'},
                        {effectiveValue: eventEligible ? 'allow' : 'unavailable'},
                        {effectiveValue: eventEligible ? 'allow' : 'unavailable'},
                    ]});
            }
        }
        const owned = {...input('event'), ownerProfileId: actor};
        for (const type of ['packing', 'drivers', 'activity', 'survey'] as const) {
            const child = {...input(type), eventId, acceptedPairs: [read]};
            expect(preparedPermissionsAllow(prepareCompiledPermissionMask({input: child, participant: false,
                eventSource: {input: owned, participant: false}}, recipient), [read]), type).toBe(true);
            expect(preparedPermissionsAllow(prepareCompiledPermissionMask({input: child, participant: true,
                eventSource: {input: owned, participant: true}}, {accountKind: 'anonymous', profileId: null}), [read]), type).toBe(false);
        }
    });
});
