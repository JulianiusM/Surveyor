import type {PermissionCompilationDetailedFactsDefinitionsTargetCells} from '../../src/types/TestPermissionTypes';
import type {
    PermissionCompiledInputStorage,
    PermissionCompiledPolicySource,
    PermissionCompiledSourceStorage
} from '../../src/types/PermissionCompiledTypes';
import type {
    PermissionPair, PermissionPolicyTarget, PermissionRecipient, PermissionResourceType, PermissionSourceFacts,
} from '../../src/types/PermissionPolicyTypes';
import type {PermissionStoredDecision} from '../../src/types/PermissionStorageTypes';
import {describe, expect, it} from 'vitest';
import {compilePermissionPolicy, PERMISSION_COMPILED_LAYOUT, PERMISSION_COMPILED_PAIRS, PermissionCompiledFrameError,
    permissionPairIndex, prepareCompiledPermissionMask, preparedPermissionsAllow, readCanonicalPolicy,
    PERMISSION_RUNTIME_CATALOGUE_KEY, PERMISSION_WORD_COUNT, supportedPermissionWords,
    validateCompiledPermissionFrame} from '../../src/backend/modules/permissions/compilation';
import {evaluatePermissionFacts} from '../../src/backend/modules/permissions/evaluation';
import {permissionAudiencePosition} from '../../src/backend/modules/permissions/resolution';
import {getPermissionCapabilities} from '../../src/backend/modules/permissions/catalogue';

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
        expect(PERMISSION_RUNTIME_CATALOGUE_KEY).toMatch(/^[a-f0-9]{64}$/);
        expect(PERMISSION_RUNTIME_CATALOGUE_KEY).not.toBe(PERMISSION_COMPILED_LAYOUT);
        expect(PERMISSION_COMPILED_PAIRS).toHaveLength(184);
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

    it.each(['missing', 1, {}, false, null, undefined])('rejects malformed or absent existence %j before local or Event ownership', exists => {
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

    it('matches the existing detailed resolver across hosts, account branches, precedence and independent pairs', () => {
        let random = 92741;
        const next = () => (random = (Math.imul(random, 1664525) + 1013904223) >>> 0);
        for (const type of ['packing', 'drivers', 'activity', 'survey', 'event'] as const) {
            const pairs = PERMISSION_COMPILED_PAIRS.filter(pair => getPermissionCapabilities(type).includes(pair.capability));
            for (let iteration = 0; iteration < 50; iteration++) {
                const viewed: PermissionRecipient = iteration % 3 === 0 ? {accountKind: 'anonymous', profileId: null}
                    : {accountKind: iteration % 2 ? 'guest' : 'fullAccount', profileId: actor};
                const targets: PermissionPolicyTarget[] = ['everyone', 'profile', 'guest', 'fullAccount', 'participant']
                    .map(audience => ({kind: 'audience', audience}) as PermissionPolicyTarget);
                if (viewed.profileId) targets.push({kind: 'group', groupId: 'group-a'}, {kind: 'group', groupId: 'group-b'},
                    {kind: 'personal', profileId: actor});
                const definitions = targets.map(target => ({target, cells: pairs.filter(() => next() % 9 === 0)
                    .map(pair => ({...pair, value: next() % 2 ? 'allow' as const : 'deny' as const}))}));
                const compiled = definitions.map(entry => ({target: entry.target, compiled: compilePermissionPolicy(type, entry.cells).compiled}));
                const local = {...input(type, compiled), ownerProfileId: iteration % 11 === 0 && viewed.profileId ? actor : owner};
                const participant = iteration % 2 === 0;
                const facts: PermissionSourceFacts = {resource: local.resource, recipient: viewed, ownerProfileId: local.ownerProfileId,
                    participant, personalHeaderExists: viewed.profileId !== null, directGroupIds: viewed.profileId ? ['group-a', 'group-b'] : [],
                    eventSource: null, decisions: definitions.flatMap(entry => entry.cells.map(cell => ({...cell, source: {
                        resource: local.resource, origin: 'local' as const, inheritance: 'none' as const, policy: entry.target,
                        position: entry.target.kind === 'audience' ? permissionAudiencePosition(entry.target.audience) : entry.target.kind}})))};
                const detailed = evaluatePermissionFacts({resource: local.resource, recipient: viewed, context: 'ordinary', pairs},
                    {status: 'complete', facts});
                expect(detailed.status).toBe('complete');
                if (detailed.status !== 'complete') throw new Error('Reference failed');
                const prepared = prepareCompiledPermissionMask({input: local, participant, eventSource: null}, viewed);
                for (const result of detailed.results) expect(preparedPermissionsAllow(prepared, [result])).toBe(result.effectiveValue === 'allow');
                expect(prepared.allowed.every((word, index) => (word & ~supportedPermissionWords(type)[index]!) === 0)).toBe(true);
            }
        }
        expect(permissionPairIndex(read)).toBeGreaterThanOrEqual(0);
    });

    it('matches detailed Event winners across registration, owner, optional acceptance, local ties and both mandatory floors', () => {
        let cases = 0;
        for (const type of ['packing', 'drivers', 'activity', 'survey'] as const) {
            const pairs = PERMISSION_COMPILED_PAIRS.filter(pair => getPermissionCapabilities(type).includes(pair.capability));
            const inherited = pairs.filter(pair => getPermissionCapabilities('event').includes(pair.capability));
            for (const accountKind of ['anonymous', 'guest', 'fullAccount'] as const) {
                const viewed: PermissionRecipient = accountKind === 'anonymous' ? {accountKind, profileId: null} : {accountKind, profileId: actor};
                const targets: PermissionPolicyTarget[] = [
                    ...(['everyone', 'profile', 'guest', 'fullAccount', 'participant'] as const)
                        .map(audience => ({kind: 'audience' as const, audience})),
                    ...(viewed.profileId ? [{kind: 'group' as const, groupId: 'event-a'},
                        {kind: 'group' as const, groupId: 'event-b'}, {kind: 'personal' as const, profileId: actor}] : []),
                ];
                for (const participant of [false, true]) for (const eventOwner of [false, true]) {
                    for (let winner = 0; winner < targets.length; winner++) for (let acceptance = 0; acceptance < 3; acceptance++) {
                        const eventDefinitions = targets.map((target, position) => ({target,
                            cells: inherited.filter((_, index) => position <= winner && (index + position) % 3 !== 0)
                                .map((pair, index) => ({...pair, value: (index + position + acceptance) % 3 === 0 ? 'deny' as const : 'allow' as const}))}));
                        const localDefinitions = targets.map((target, position) => ({target,
                            cells: pairs.filter((_, index) => (index + position + winner) % 5 === 0)
                                .map((pair, index) => ({...pair, value: (index + position) % 2 ? 'allow' as const : 'deny' as const}))}));
                        const compile = (host: typeof type | Extract<PermissionResourceType, 'event'>, entries: typeof eventDefinitions) => entries
                            .map(entry => ({target: entry.target, compiled: compilePermissionPolicy(host, entry.cells).compiled}));
                        const event = {...input('event', compile('event', eventDefinitions)), ownerProfileId: eventOwner && viewed.profileId ? actor : owner};
                        const acceptedPairs = inherited.filter((_, index) => acceptance === 2 || acceptance === 1 && index % 2 === 0);
                        const local = {...input(type, compile(type, localDefinitions)), eventId, acceptedPairs,
                            ownerProfileId: cases % 17 === 0 && viewed.profileId ? actor : owner};
                        const eventFacts = detailedFacts(event, viewed, participant, eventDefinitions);
                        const facts = {...detailedFacts(local, viewed, !participant, localDefinitions), eventSource: {
                            event: {...eventFacts, resource: {...event.resource, resourceType: 'event' as const}, eventSource: null}, acceptedPairs}};
                        const detailed = evaluatePermissionFacts({resource: local.resource, recipient: viewed, context: 'ordinary', pairs},
                            {status: 'complete', facts});
                        if (detailed.status !== 'complete') throw new Error('Complete Event fixture failed detailed evaluation');
                        const prepared = prepareCompiledPermissionMask({input: local, participant: !participant,
                            eventSource: {input: event, participant}}, viewed);
                        for (const result of detailed.results) {
                            const index = permissionPairIndex(result), bit = 1 << (index % 32);
                            expect(((prepared.allowed[Math.floor(index / 32)] ?? 0) & bit) !== 0,
                                JSON.stringify({type, accountKind, participant, eventOwner, winner, acceptance, pair: result.capability,
                                    responsibility: result.responsibility})).toBe(result.effectiveValue === 'allow');
                        }
                        cases++;
                    }
                }
            }
        }
        expect(cases).toBe(1008);
    }, 20_000);
});
