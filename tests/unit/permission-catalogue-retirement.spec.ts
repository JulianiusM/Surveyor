/**
 * Exercises actual permission catalogue construction, compilation, compiled reading and writer dispatch under a
 * controlled later catalogue generation.
 * Static declarations retire one capability's allocated pairs and retain an older high-position pair; independent historical vectors
 * protect permanent identity without making catalogue totals an extension ceiling.
 * Current effective masks ignore retired meanings, while canonical evidence and matching bits survive actual writes
 * and unchanged policies remain untouched.
 * Controlled catalogue declarations use the actual constructor/compiler, persistence callbacks are observed, and
 * module generations/spies are restored; no database storage or live activation is established.
 */

import type {EntityManager} from 'typeorm';
import type {ExistingPolicyRecord, PermissionCompiledSourceStorage, PermissionPair, PermissionRecipient, PermissionResourceType, PermissionHistoricalDecision, PermissionStoredPair} from '../../src/types/server/PermissionTypes';

import {afterAll, afterEach, beforeAll, describe, expect, it, vi} from 'vitest';

let compiler: typeof import('../../src/backend/modules/permissions/evaluation/compilation');
let catalogue: typeof import('../../src/backend/modules/permissions/catalogue/catalogue');
let policies: typeof import('../../src/backend/modules/permissions/management/policies');
let PermissionCompiledFrameError: typeof import('../../src/backend/modules/permissions/errors').PermissionCompiledFrameError;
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

/**
 * Start a fresh isolated module generation, then replace only catalogue declaration data and persistence boundaries.
 * The mock factory retains the real immutable constructor/compiler/writer implementations while adding retirement evidence; later imports bind that exact generation.
 * No datasource, schema or installed policy is created, and the afterAll hook removes every declared mock before resetting modules.
 */
beforeAll(async () => {

    // Clear cached modules before registering the controlled catalogue and persistence boundaries.
    vi.resetModules();

    /**
     * Receive the actual catalogue module through importOriginal and retain its real constructor and immutable lookup implementation.
     * Change only the declaration generation: retire the existing Event capability allocations and append the explicit older retired tuple at 1001.
     * Return actual catalogue-backed lookup adapters; no separate compiler, evaluator or persistence implementation is supplied.
     */
    vi.doMock('../../src/backend/modules/permissions/catalogue/catalogue', async importOriginal => {
        const actual = await importOriginal<typeof import('../../src/backend/modules/permissions/catalogue/catalogue')>();
        const values = await import('../../src/backend/modules/permissions/catalogue/values.js');
        const {ENTITIES} = await import('../../src/common/lib/entityIdentity.js');

        // Change static declaration data only. The real immutable constructor and compiler remain the implementation.
        const current = actual.createPermissionCatalogue({hosts: Object.values(ENTITIES),
            capabilities: Object.entries(actual.PERMISSION_CAPABILITIES).filter(([id]) => id !== 'event.attachments.read')
                .map(([id, definition]) => ({id, owner: definition.owner})),
            responsibilities: values.PERMISSION_RESPONSIBILITIES.map(id => ({id, ...values.PERMISSION_RESPONSIBILITY_DEFINITIONS[id]})),
            pairs: [...actual.PERMISSION_CATALOGUE.allocatedPairs.map(({id, capability, responsibility, retired}) => ({id, capability, responsibility,
                ...(retired || capability === 'event.attachments.read' ? {retired: true as const} : {})})),
                {id: 1001, capability: 'retired.earlier.read', responsibility: 'historical', retired: true}]});
        return {...actual, PERMISSION_CATALOGUE: current,

            /**
             * Read applicable capability IDs from this fixture's real immutable catalogue for the supplied host type.
             * Use the catalogue whose declaration data retires one historical capability; do not reproduce its
             * applicability rules.
             * The real compiler and policy writer consume this replacement lookup without initializing persistence.
             */
            getPermissionCapabilities: (type: PermissionResourceType) => current.capabilitiesFor(type),

            /**
             * Project the selected host's active real catalogue pairs to their capability/responsibility identity
             * fields.
             * Strip allocation metadata while retaining the catalogue's actual applicability and pair ordering.
             * This adapter changes declaration input only; it does not compile a grant or manufacture writer output.
             */
            getPermissionPairs: (type: PermissionResourceType) => current.pairsFor(type).map(({capability, responsibility}) => ({capability, responsibility})),

            /**
             * Check that the supplied pair is active and its capability applies to the selected host in this actual catalogue.
             * Retired allocations remain stored evidence but current.pair deliberately excludes them from this predicate.
             * Return the synchronous applicability decision consumed by production compilation and policy preparation.
             */
            isPermissionPairApplicable: (type: PermissionResourceType, pair: PermissionPair) =>
                current.pair(pair.capability, pair.responsibility) !== undefined && current.capabilitiesFor(type).includes(pair.capability),

            /**
             * Read historical stored pair identities through the fixture's actual immutable catalogue.
             * Project only capability and responsibility from its storedPairs result, retaining its
             * retirement/filtering semantics.
             * The supplied type and pairs remain the production consumer's inputs; no duplicate historical resolver is
             * implemented here.
             */
            readStoredPermissionPairs: (type: PermissionResourceType, pairs: readonly PermissionStoredPair[]) =>
                current.storedPairs(type, pairs).map(({capability, responsibility}) => ({capability, responsibility})),
        };
    });

    // These cases exercise real canonical compilation and writer dispatch, with
    // persistence outside their unit boundary. Loading unrelated DBAL owners here
    // would construct their entire ORM graph without exercising it.

    /**
     * Expose only the observed readPermissionPolicyForWrite callback at this unit persistence boundary.
     * The actual sparse writer receives the independently supplied historical record through that callback.
     * This module factory constructs no ORM graph, grants no transaction authority and performs no read itself.
     */
    vi.doMock('../../src/backend/modules/database/services/EntityAdminService', () => ({
        readPermissionPolicyForWrite: readPolicy,
    }));

    /**
     * Expose the observed prepared-record writer and this fixture's identity-preserving reference stub.
     * The production merge/compiler still chooses the actual prepared data; storage UUID admission has its own real-owner cases.
     * This module factory creates no datasource, policy row or alternate canonical encoder.
     */
    vi.doMock('../../src/backend/modules/database/services/PermissionStorageService', () => ({

        /**
         * Return this fixture's supplied already canonical reference unchanged at the mocked persistence seam.
         * Actual storage admission is deliberately exercised by its separate real-normalizer unit cases.
         * This stub performs no UUID validation, copy, SQL or policy decision and never constructs an expected compiled value.
         */
        normalizePermissionResource: vi.fn<typeof import('../../src/backend/modules/database/services/PermissionStorageService').normalizePermissionResource>(reference => reference),
        writePreparedPermissionPolicy: writePolicy,
    }));

    // Import actual catalogue/compiler/writer/error owners only after all fixture boundaries are registered.
    catalogue = await import('../../src/backend/modules/permissions/catalogue/catalogue.js');
    compiler = await import('../../src/backend/modules/permissions/evaluation/compilation.js');
    policies = await import('../../src/backend/modules/permissions/management/policies.js');
    ({PermissionCompiledFrameError} = await import('../../src/backend/modules/permissions/errors.js'));
});

/**
 * Restore compiler spies and clear both observed persistence callbacks after the current retirement case.
 * Retain the same controlled immutable catalogue generation across these cases while discarding callback calls/results.
 * This hook performs no storage cleanup or rollback because persistence remains outside this unit fixture.
 */
afterEach(() => {

    // Failed assertions must not leave compiler spies or persistence calls in the
    // next case. The constructor above belongs to this reset module generation.
    vi.restoreAllMocks();
    readPolicy.mockReset();
    writePolicy.mockReset();
});

/**
 * Remove the catalogue and two persistence-boundary mocks registered by this retirement fixture.
 * Reset module state afterward so later imports do not retain the controlled retirement generation.
 * This restores test registration state without running a database operation or changing the real static catalogue.
 */
afterAll(() => {
    vi.doUnmock('../../src/backend/modules/permissions/catalogue/catalogue');
    vi.doUnmock('../../src/backend/modules/database/services/EntityAdminService');
    vi.doUnmock('../../src/backend/modules/database/services/PermissionStorageService');

    // Discard the controlled module generation only after every owned mock is removed.
    vi.resetModules();
});

/**
 * Build independently stated earlier writer vectors using the controlled catalogue's fixed storage layout identity.
 * Explicit low/high allow positions and the retired deny position preserve old allocated meaning without invoking the
 * current compiler.
 * Return fresh arrays per call so mutation/privacy assertions can distinguish source evidence from prepared effective
 * masks.
 */
function historicalFrame(): ExistingPolicyRecord['compiled'] {

    // State allocation 1001 as word 31 / bit 9 independently, alongside the current low read bit.
    const allow = Array<number>(32).fill(0);
    allow[0] = 1;
    allow[31] = 1 << 9;

    // Retain the retired Event attachment/pass Deny at permanent allocation 183 and the stable encoding tag.
    return {layout: compiler.PERMISSION_COMPILED_LAYOUT, allow, deny: [0, 0, 0, 0, 0, 1 << 23]};
}

/**
 * Build one Event's controlled compiled source input with an Everyone policy from the independently stated historical
 * frame.
 * Owner/resource identities, absent Event source, empty accepted pairs and nonparticipant state remain explicit for
 * later case overrides.
 * No canonical reader, datasource or effective evaluator manufactures this fixture's expected grants.
 */
function source(): PermissionCompiledSourceStorage {
    return {input: {resource, exists: true, ownerProfileId: 'abcdef00-0000-4000-8000-000000000002', eventId: null,
        policies: [{target: {kind: 'audience', audience: 'everyone'}, compiled: historicalFrame()}], acceptedPairs: []},
    participant: false, eventSource: null};
}

/**
 * Inspect the real catalogue constructor/compiler/read mask and sparse writer under one controlled later module generation.
 * The fixture retires a declared capability and adds a retained allocation at 1001; its explicit extent and historical vectors are test data, not a production ceiling.
 * Persistence callbacks are observed separately from canonical compilation and current authority, and the hooks restore mocks/module generations.
 */
describe('historical catalogue retirement without read-time compilation or storage', () => {

    /**
     * Use the controlled allocation 1001 generation to require its explicit recognized extent of 32 words and 128 bytes while retired high bits have no active meaning.
     * Validate an independent historical frame, prepare a separate real-shaped source and require only the current read grant with no exported compile or persistence callback observed.
     * The directly validated frame must stay unchanged; unallocated bits, overlap, unknown layout and never-allocated canonical identity must each refuse.
     */
    it('keeps old extent and decodes retired bits while only current fields affect the effective mask', () => {

        // The explicit retained allocation 1001 fixes this mocked generation extent; it does not cap future catalogue growth.
        expect(compiler.PERMISSION_WORD_COUNT).toBe(32);
        expect(compiler.PERMISSION_MAX_COMPILED_BYTES).toBe(128);
        expect(compiler.recognizedPermissionWords('event')[31]).toBe(1 << 9);
        expect(compiler.supportedPermissionWords('event')[31]).toBe(0);

        // Observe exported compilation and validate one independently constructed historical frame before preparing a separate source.
        const compile = vi.spyOn(compiler, 'compilePermissionPolicy');
        const original = historicalFrame();
        const before = JSON.stringify(original);
        expect(() => compiler.validateCompiledPermissionFrame('event', original)).not.toThrow();

        // Current authority must ignore recognized retired positions while retaining the explicit current read bit.
        const prepared = compiler.prepareCompiledPermissionMask(source(), recipient);
        expect(prepared.allowed).toEqual([1]);
        expect(prepared.explicitDeny).toEqual([]);
        expect(compiler.preparedPermissionsAllow(prepared, [read])).toBe(true);
        expect(compiler.preparedPermissionsAllow(prepared, [{capability: 'description.read', responsibility: 'use'}])).toBe(false);

        // Check the directly validated original frame and observed compile/write callbacks independently.
        expect(JSON.stringify(original)).toBe(before);
        expect(compile).not.toHaveBeenCalled();
        expect(writePolicy).not.toHaveBeenCalled();

        // Challenge an unallocated neighboring bit, overlapping vectors, incompatible layout and an unknown canonical identity separately.
        const allow = [...original.allow];
        allow[31] = allow[31]! | (1 << 8);
        expect(() => compiler.validateCompiledPermissionFrame('event', {...original, allow})).toThrow(PermissionCompiledFrameError);
        expect(() => compiler.validateCompiledPermissionFrame('event', {...original, deny: [...original.allow]})).toThrow(PermissionCompiledFrameError);
        expect(() => compiler.validateCompiledPermissionFrame('event', {...original, layout: 'unrecognized-format'})).toThrow(PermissionCompiledFrameError);
        expect(() => compiler.readCanonicalPolicy('event', {version: 1,
            cells: [{capability: 'never.allocated', responsibility: 'use', value: 'allow'}]})).toThrow(RangeError);
    });

    /**
     * Pass the independently authored current and retired canonical cells through the real reader and writer compiler.
     * Require complete canonical evidence and exactly the historical frame, then feed the compiled source into the real current-mask owner.
     * Only the current read bit may grant, while the stable encoding identity remains unchanged; persistence is not invoked in this direct compiler case.
     */
    it('retains canonical evidence and its matching historical bits when an actual writer compiles', () => {

        // Keep the canonical source cells independent of the actual compiler result.
        const document = {version: 1, cells: oldCells};
        expect(compiler.readCanonicalPolicy('event', document)).toEqual(document);

        // Compile once and compare canonical evidence plus exact independently stated historical vectors.
        const result = compiler.compilePermissionPolicy('event', oldCells);
        expect(result.canonical).toEqual(document);
        expect(result.compiled).toEqual(historicalFrame());

        // Current mask projection ignores retired bits without changing the stored encoding identity.
        const current = {...source(), input: {...source().input,
            policies: [{target: {kind: 'audience' as const, audience: 'everyone' as const}, compiled: result.compiled}]}};
        expect(compiler.prepareCompiledPermissionMask(current, recipient).allowed).toEqual([1]);
        expect(compiler.PERMISSION_COMPILED_LAYOUT).toBe('surveyor-policy-words/le32/1');
    });

    /**
     * Read a mixed retired/current stored selection through the real controlled catalogue and require only its current pair.
     * Duplicate retired allocations, never-allocated identities and a live foreign-host pair must refuse distinctly.
     * A real-shaped child/Event package then checks the same accepted read under actual participating versus nonparticipating contexts, without reviving retired authority.
     */
    it('ignores retired accepted pairs but refuses unknown, duplicate and currently out-of-scope identities', () => {

        // Distinguish recognized retirement from malformed duplicate, unknown or active foreign-host selections.
        const old = {capability: 'retired.earlier.read', responsibility: 'historical'};
        expect(catalogue.readStoredPermissionPairs('event', [old, read])).toEqual([read]);
        expect(() => catalogue.readStoredPermissionPairs('event', [old, old])).toThrow(RangeError);
        expect(() => catalogue.readStoredPermissionPairs('event', [{capability: 'never.allocated', responsibility: 'use'}])).toThrow(RangeError);
        expect(() => catalogue.readStoredPermissionPairs('survey', [{capability: 'drivers.items.order', responsibility: 'use'}])).toThrow(RangeError);

        // Supply the actual child/Event participation variants separately from the stored-pair decoding checks.
        const child: PermissionCompiledSourceStorage = {...source(), participant: true, input: {...source().input,
            resource: {resourceType: 'packing', resourceId: 'abcdef00-0000-4000-8000-000000000004'},
            eventId: resource.resourceId, policies: [], acceptedPairs: [old, read]},
        eventSource: {input: source().input, participant: true}};
        expect(compiler.preparedPermissionsAllow(compiler.prepareCompiledPermissionMask(child, recipient), [read])).toBe(true);
        expect(compiler.preparedPermissionsAllow(compiler.prepareCompiledPermissionMask({...child, participant: false,
            eventSource: {...child.eventSource!, participant: false}}, recipient), [read])).toBe(false);
    });

    /**
     * Return a genuine historical canonical/compiled record through observed persistence callbacks and invoke the real sparse policy writer.
     * An empty change must compile/write nothing; one unrelated current description Allow must compile and dispatch exactly once.
     * Compare the explicit low word of 17, retained historical words/cells and original canonical input, then evaluate only the current resulting grants; the empty manager fixture owns no real transaction.
     */
    it('leaves an unchanged policy untouched and preserves retired canonical cells on an unrelated actual write', async () => {

        // Expose a retained historical record through observed read/write callbacks, without substituting the production merge/compiler.
        const record: ExistingPolicyRecord = {parent: {kind: 'audience', id: 1}, canonical: {version: 1, cells: oldCells}, compiled: historicalFrame()};
        readPolicy.mockResolvedValue(record);
        writePolicy.mockResolvedValue(undefined);
        const manager = {} as EntityManager;
        const compile = vi.spyOn(compiler, 'compilePermissionPolicy');

        // An unchanged valid policy keeps its original canonical lifetime without compilation or persistence.
        await policies.writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'everyone'}, []);
        expect(compile).not.toHaveBeenCalled();
        expect(writePolicy).not.toHaveBeenCalled();

        // Apply one unrelated current description cell through the actual sparse writer.
        await policies.writePermissionDecisions(manager, resource, {kind: 'audience', audience: 'everyone'},
            [{capability: 'description.read', responsibility: 'use', value: 'allow'}]);
        expect(compile).toHaveBeenCalledTimes(1);
        expect(writePolicy).toHaveBeenCalledTimes(1);

        // Inspect the dispatched prepared record against explicit low/high historical words and canonical cell order.
        const written = writePolicy.mock.calls[0]![2];
        const expected = historicalFrame();
        const allow = [...expected.allow];
        allow[0] = 17;
        expect(written.compiled).toEqual({...expected, allow});
        expect(written.canonical.cells).toEqual([oldCells[0], {capability: 'description.read', responsibility: 'use', value: 'allow'}, ...oldCells.slice(1)]);
        expect(record.canonical.cells).toEqual(oldCells);

        // Only current resulting bits contribute to the effective mask of the written projection.
        const current = {...source(), input: {...source().input,
            policies: [{target: {kind: 'audience' as const, audience: 'everyone' as const}, compiled: written.compiled}]}};
        expect(compiler.prepareCompiledPermissionMask(current, recipient).allowed).toEqual([17]);
    });
});
