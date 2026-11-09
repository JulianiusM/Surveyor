import type {EntityManager} from 'typeorm';
import type {
    ExistingPolicyRecord, PermissionCompiledSourceStorage, PermissionPair, PermissionRecipient,
    PermissionResourceType, PermissionHistoricalDecision, PermissionStoredPair,
} from '../../src/types/PermissionTypes';

import {afterAll, afterEach, beforeAll, describe, expect, it, vi} from 'vitest';

let compiler: typeof import('../../src/backend/modules/permissions/compilation');
let catalogue: typeof import('../../src/backend/modules/permissions/catalogue');
let policies: typeof import('../../src/backend/modules/permissions/policies');
let PermissionCompiledFrameError: typeof import('../../src/backend/modules/permissions/PermissionCompiledFrameError').PermissionCompiledFrameError;
const readPolicy = vi.fn<typeof import('../../src/backend/modules/database/services/EntityAdminService').readPermissionPolicyForWrite>();
const writePolicy = vi.fn<typeof import('../../src/backend/modules/database/services/PermissionStorageService').writePreparedPermissionPolicy>();
const read: PermissionPair = {capability: 'resource.read', responsibility: 'use'};
const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: 'abcdef00-0000-4000-8000-000000000001'};
const resource = {resourceType: 'event' as const, resourceId: 'abcdef00-0000-4000-8000-000000000003'};
const oldCells: readonly PermissionHistoricalDecision[] = [
    {...read, value: 'allow'},
    {capability: 'event.attachments.read', responsibility: 'pass', value: 'deny'},
    {capability: 'retired.earlier.read', responsibility: 'historical', value: 'allow'},
];

beforeAll(async () => {
    vi.resetModules();
    vi.doMock('../../src/backend/modules/permissions/catalogue', async importOriginal => {
        const actual = await importOriginal<typeof import('../../src/backend/modules/permissions/catalogue')>();
        const values = await import('../../src/backend/modules/permissions/values.js');
        const {ENTITIES} = await import('../../src/backend/modules/lib/util.js');

        // Change static declaration data only. The real immutable constructor and compiler remain the implementation.
        const current = actual.createPermissionCatalogue({hosts: Object.values(ENTITIES),
            capabilities: Object.entries(actual.PERMISSION_CAPABILITIES).filter(([id]) => id !== 'event.attachments.read')
                .map(([id, definition]) => ({id, owner: definition.owner})),
            responsibilities: values.PERMISSION_RESPONSIBILITIES.map(id => ({id, ...values.PERMISSION_RESPONSIBILITY_DEFINITIONS[id]})),
            pairs: [...actual.PERMISSION_CATALOGUE.allocatedPairs.map(({id, capability, responsibility}) => ({id, capability, responsibility,
                ...(capability === 'event.attachments.read' ? {retired: true as const} : {})})),
                {id: 1001, capability: 'retired.earlier.read', responsibility: 'historical', retired: true}]});
        return {...actual, PERMISSION_CATALOGUE: current,
            getPermissionCapabilities: (type: PermissionResourceType) => current.capabilitiesFor(type),
            getPermissionPairs: (type: PermissionResourceType) => current.pairsFor(type).map(({capability, responsibility}) => ({capability, responsibility})),
            isPermissionPairApplicable: (type: PermissionResourceType, pair: PermissionPair) =>
                current.pair(pair.capability, pair.responsibility) !== undefined && current.capabilitiesFor(type).includes(pair.capability),
            readStoredPermissionPairs: (type: PermissionResourceType, pairs: readonly PermissionStoredPair[]) =>
                current.storedPairs(type, pairs).map(({capability, responsibility}) => ({capability, responsibility})),
        };
    });

    // These cases exercise real canonical compilation and writer dispatch, with
    // persistence outside their unit boundary. Loading unrelated DBAL owners here
    // would construct their entire ORM graph without exercising it.
    vi.doMock('../../src/backend/modules/database/services/EntityAdminService', () => ({
        readPermissionPolicyForWrite: readPolicy,
    }));
    vi.doMock('../../src/backend/modules/database/services/PermissionStorageService', () => ({

        // This fixture supplies the same canonical reference throughout. UUID
        // admission remains covered by real storage integration, not this stub.
        normalizePermissionResource: vi.fn<typeof import('../../src/backend/modules/database/services/PermissionStorageService').normalizePermissionResource>(reference => reference),
        writePreparedPermissionPolicy: writePolicy,
    }));
    catalogue = await import('../../src/backend/modules/permissions/catalogue.js');
    compiler = await import('../../src/backend/modules/permissions/compilation.js');
    policies = await import('../../src/backend/modules/permissions/policies.js');
    ({PermissionCompiledFrameError} = await import('../../src/backend/modules/permissions/PermissionCompiledFrameError.js'));
});

afterEach(() => {

    // Failed assertions must not leave compiler spies or persistence calls in the
    // next case. The constructor above belongs to this reset module generation.
    vi.restoreAllMocks();
    readPolicy.mockReset();
    writePolicy.mockReset();
});

afterAll(() => {
    vi.doUnmock('../../src/backend/modules/permissions/catalogue');
    vi.doUnmock('../../src/backend/modules/database/services/EntityAdminService');
    vi.doUnmock('../../src/backend/modules/database/services/PermissionStorageService');
    vi.resetModules();
});

/** Reproduce genuine earlier writer bits independently of the current compiler's active field selection. */
function historicalFrame(): ExistingPolicyRecord['compiled'] {
    const allow = Array<number>(32).fill(0);
    allow[0] = 1;
    allow[31] = 1 << 9;
    return {layout: compiler.PERMISSION_COMPILED_LAYOUT, allow, deny: [0, 0, 0, 0, 0, 1 << 23]};
}

function source(): PermissionCompiledSourceStorage {
    return {input: {resource, exists: true, ownerProfileId: 'abcdef00-0000-4000-8000-000000000002', eventId: null,
        policies: [{target: {kind: 'audience', audience: 'everyone'}, compiled: historicalFrame()}], acceptedPairs: []},
    participant: false, eventSource: null};
}

describe('historical catalogue retirement without read-time compilation or storage', () => {
    it('keeps old extent and decodes retired bits while only current fields affect the effective mask', () => {
        expect(compiler.PERMISSION_WORD_COUNT).toBe(32);
        expect(compiler.PERMISSION_MAX_COMPILED_BYTES).toBe(128);
        expect(compiler.recognizedPermissionWords('event')[31]).toBe(1 << 9);
        expect(compiler.supportedPermissionWords('event')[31]).toBe(0);
        const compile = vi.spyOn(compiler, 'compilePermissionPolicy');
        const original = historicalFrame();
        const before = JSON.stringify(original);
        expect(() => compiler.validateCompiledPermissionFrame('event', original)).not.toThrow();
        const prepared = compiler.prepareCompiledPermissionMask(source(), recipient);
        expect(prepared.allowed).toEqual([1]);
        expect(prepared.explicitDeny).toEqual([]);
        expect(compiler.preparedPermissionsAllow(prepared, [read])).toBe(true);
        expect(compiler.preparedPermissionsAllow(prepared, [{capability: 'description.read', responsibility: 'use'}])).toBe(false);
        expect(JSON.stringify(original)).toBe(before);
        expect(compile).not.toHaveBeenCalled();
        expect(writePolicy).not.toHaveBeenCalled();
        const allow = [...original.allow];
        allow[31] = allow[31]! | (1 << 8);
        expect(() => compiler.validateCompiledPermissionFrame('event', {...original, allow})).toThrow(PermissionCompiledFrameError);
        expect(() => compiler.validateCompiledPermissionFrame('event', {...original, deny: [...original.allow]})).toThrow(PermissionCompiledFrameError);
        expect(() => compiler.validateCompiledPermissionFrame('event', {...original, layout: 'unrecognized-format'})).toThrow(PermissionCompiledFrameError);
        expect(() => compiler.readCanonicalPolicy('event', {version: 1,
            cells: [{capability: 'never.allocated', responsibility: 'use', value: 'allow'}]})).toThrow(RangeError);
    });

    it('retains canonical evidence and its matching historical bits when an actual writer compiles', () => {
        const document = {version: 1, cells: oldCells};
        expect(compiler.readCanonicalPolicy('event', document)).toEqual(document);
        const result = compiler.compilePermissionPolicy('event', oldCells);
        expect(result.canonical).toEqual(document);
        expect(result.compiled).toEqual(historicalFrame());
        const current = {...source(), input: {...source().input,
            policies: [{target: {kind: 'audience' as const, audience: 'everyone' as const}, compiled: result.compiled}]}};
        expect(compiler.prepareCompiledPermissionMask(current, recipient).allowed).toEqual([1]);
        expect(compiler.PERMISSION_COMPILED_LAYOUT).toBe('surveyor-policy-words/le32/1');
    });

    it('ignores retired accepted pairs but refuses unknown, duplicate and currently out-of-scope identities', () => {
        const old = {capability: 'retired.earlier.read', responsibility: 'historical'};
        expect(catalogue.readStoredPermissionPairs('event', [old, read])).toEqual([read]);
        expect(() => catalogue.readStoredPermissionPairs('event', [old, old])).toThrow(RangeError);
        expect(() => catalogue.readStoredPermissionPairs('event', [{capability: 'never.allocated', responsibility: 'use'}])).toThrow(RangeError);
        expect(() => catalogue.readStoredPermissionPairs('survey', [{capability: 'drivers.items.order', responsibility: 'use'}])).toThrow(RangeError);
        const child: PermissionCompiledSourceStorage = {...source(), participant: true, input: {...source().input,
            resource: {resourceType: 'packing', resourceId: 'abcdef00-0000-4000-8000-000000000004'},
            eventId: resource.resourceId, policies: [], acceptedPairs: [old, read]},
        eventSource: {input: source().input, participant: true}};
        expect(compiler.preparedPermissionsAllow(compiler.prepareCompiledPermissionMask(child, recipient), [read])).toBe(true);
        expect(compiler.preparedPermissionsAllow(compiler.prepareCompiledPermissionMask({...child, participant: false,
            eventSource: {...child.eventSource!, participant: false}}, recipient), [read])).toBe(false);
    });

    it('leaves an unchanged policy untouched and preserves retired canonical cells on an unrelated actual write', async () => {
        const record: ExistingPolicyRecord = {parent: {kind: 'audience', id: 1}, canonical: {version: 1, cells: oldCells}, compiled: historicalFrame()};
        readPolicy.mockResolvedValue(record);
        writePolicy.mockResolvedValue(undefined);
        const manager = {} as EntityManager;
        const compile = vi.spyOn(compiler, 'compilePermissionPolicy');
        await policies.writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'everyone'}, []);
        expect(compile).not.toHaveBeenCalled();
        expect(writePolicy).not.toHaveBeenCalled();
        await policies.writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'everyone'},
            [{capability: 'description.read', responsibility: 'use', value: 'allow'}]);
        expect(compile).toHaveBeenCalledTimes(1);
        expect(writePolicy).toHaveBeenCalledTimes(1);
        const written = writePolicy.mock.calls[0]![2];
        const expected = historicalFrame();
        const allow = [...expected.allow];
        allow[0] = 17;
        expect(written.compiled).toEqual({...expected, allow});
        expect(written.canonical.cells).toEqual([oldCells[0], {capability: 'description.read', responsibility: 'use', value: 'allow'}, ...oldCells.slice(1)]);
        expect(record.canonical.cells).toEqual(oldCells);
        const current = {...source(), input: {...source().input,
            policies: [{target: {kind: 'audience' as const, audience: 'everyone' as const}, compiled: written.compiled}]}};
        expect(compiler.prepareCompiledPermissionMask(current, recipient).allowed).toEqual([17]);
    });
});
