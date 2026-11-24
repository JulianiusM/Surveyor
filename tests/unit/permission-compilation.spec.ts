/**
 * Exercises the permission writer/compiler and pure compiled-mask reader without a datasource or request context.
 * Builds canonical policy cells and independently assembled detailed facts so evaluator equivalence is not proved by
 * decoding its own output.
 * The cases protect permanent pair positions, sparse word extents, malformed-frame refusal and compatible shorter
 * stored frames.
 * Historical pair identities are frozen test evidence; generated values must not silently redefine the expected
 * storage meaning.
 */

import type {PermissionCompilationDetailedFactsDefinitionsTargetCells} from '../../src/types/tests/TestPermissionTypes';
import type {PermissionCompiledInputStorage, PermissionCompiledPolicySource, PermissionCompiledSourceStorage, PermissionPair, PermissionPolicyTarget, PermissionRecipient, PermissionSourceFacts, PermissionStoredDecision} from '../../src/types/server/PermissionTypes';

import {describe, expect, it} from 'vitest';
import {
    compilePermissionPolicy, PERMISSION_COMPILED_LAYOUT, permissionPairIndex, prepareCompiledPermissionMask,
    preparedPermissionsAllow, readCanonicalPolicy, PERMISSION_RUNTIME_CATALOGUE_KEY, PERMISSION_WORD_COUNT,
    supportedPermissionWords, validateCompiledPermissionFrame,
} from '../../src/backend/modules/permissions/evaluation/compilation';
import {PermissionCompiledFrameError} from '../../src/backend/modules/permissions/errors';
import {evaluatePermissionFacts} from '../../src/backend/modules/permissions/evaluation/evaluation';
import {permissionAudiencePosition} from '../../src/backend/modules/permissions/evaluation/resolution';
import historicalPairIdentities from '../fixtures/permissions/permanent-pair-identities-2026-11-05.json';

const actor = 'abcdef00-0000-4000-8000-000000000001';
const owner = 'abcdef00-0000-4000-8000-000000000002';
const rootId = 'abcdef00-0000-4000-8000-000000000003';
const eventId = 'abcdef00-0000-4000-8000-000000000004';
const read: PermissionPair = {capability: 'resource.read', responsibility: 'use'};
const recipient: PermissionRecipient = {accountKind: 'fullAccount', profileId: actor};

/**
 * Build a controlled physical compiled-input envelope for the selected resource kind and supplied policy frames.
 * Use distinct fixed Event/root IDs, an existing non-owner resource and explicit empty association acceptance.
 * This fixture supplies storage facts only; the actual compiled reader must validate frames and resolve the selected
 * recipient.
 */
function input(type: PermissionCompiledInputStorage['resource']['resourceType'] = 'packing',
    policies: readonly PermissionCompiledPolicySource[] = []): PermissionCompiledInputStorage {

    // Create a nonowner source envelope; each case separately supplies any actual Event relationship or acceptance.
    return {resource: {resourceType: type, resourceId: type === 'event' ? eventId : rootId}, exists: true,
        ownerProfileId: owner, eventId: null, policies, acceptedPairs: []};
}

/**
 * Compile the supplied canonical cells with the actual writer for the chosen resource kind.
 * Attach the result to the explicit policy target and return the physical source envelope without decoding its words.
 * Detailed-equivalence expectations use separately assembled cell/source facts rather than reconstructing them from
 * this output.
 */
function policy(target: PermissionPolicyTarget, cells: readonly PermissionStoredDecision[], type = 'packing' as const): PermissionCompiledPolicySource {

    // Compile the authored cells once and attach the supplied target without inventing membership or expected authority.
    return {target, compiled: compilePermissionPolicy(type, cells).compiled};
}

/**
 * Assemble detailed evaluation evidence directly from the supplied authored cells and policy targets.
 * Retain the source resource/owner and selected recipient/participant state, deriving explicit group/header facts and
 * source positions.
 * The helper never decodes writer-produced words or calculates an effective result; the real detailed evaluator
 * remains the comparison consumer.
 */
function detailedFacts(source: PermissionCompiledInputStorage, viewed: PermissionRecipient, participant: boolean,
    definitions: readonly PermissionCompilationDetailedFactsDefinitionsTargetCells[]): PermissionSourceFacts {

    // Build local source/header/Group facts directly from authored definitions, preserving independent detailed-evaluation evidence.
    return {resource: source.resource, recipient: viewed, ownerProfileId: source.ownerProfileId, participant,
        personalHeaderExists: definitions.some(entry => entry.target.kind === 'personal'),
        directGroupIds: definitions.flatMap(entry => entry.target.kind === 'group' ? [entry.target.groupId] : []),
        eventSource: null, decisions: definitions.flatMap(

            /**
             * Expand this authored policy definition into detailed cells carrying its original target.
             * Each nested projection uses the enclosing source identity and no compiled words or expected result.
             * Return all supplied cells so the real detailed evaluator receives independent semantic evidence.
             */
            entry => entry.cells.map(

                /**
                 * Attach exact local provenance to this authored semantic cell without resolving its effective value.
                 * Keep the enclosing definition's target and source resource; audiences use their shared position,
                 * while Group/personal targets retain their own classes. No writer-produced vector is decoded.
                 */
                cell => ({...cell, source: {
                    resource: source.resource, origin: 'local' as const, inheritance: 'none' as const, policy: entry.target,
                    position: entry.target.kind === 'audience' ? permissionAudiencePosition(entry.target.audience) : entry.target.kind}})))};
}

/**
 * Register pure writer/frame/mask cases over explicit canonical cells, physical source envelopes and separately
 * authored detailed facts. Protect literal permanent positions and storage identity, complete
 * malformed-evidence refusal, omitted suffixes and independent per-bit winners. Finite Event
 * source/participation/tie/owner matrices distinguish optional inheritance from the two positive connection
 * floors; no datasource, membership lookup or route admission executes.
 */
describe('writer-produced permission words', () => {

    /**
     * Require the literal stable encoding tag and a separate runtime catalogue fingerprint, then check the
     * independently fixed Read Use and final attachment Pass positions. Compile three explicit Event cells and
     * compare exact Allow/Deny word literals, including the high retained position and low neighboring deny.
     * These historical witnesses protect bit meaning without setting a maximum future catalogue extent.
     */
    it('retains permanent bit meanings under one storage format with a separate runtime catalogue identity', () => {

        // Inspect independent persisted/runtime identities before comparing actual compilation with literal word positions.
        expect(PERMISSION_COMPILED_LAYOUT).toBe('surveyor-policy-words/le32/1');
        expect(PERMISSION_RUNTIME_CATALOGUE_KEY).not.toBe(PERMISSION_COMPILED_LAYOUT);
        expect(permissionPairIndex({capability: 'resource.read', responsibility: 'use'})).toBe(0);
        expect(permissionPairIndex({capability: 'event.attachments.read', responsibility: 'pass'})).toBe(183);

        // Compile explicit low/high Allow and neighboring Deny cells against the frozen literal expected words.
        const compiled = compilePermissionPolicy('event', [{capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'resource.read', responsibility: 'share', value: 'deny'},
            {capability: 'event.attachments.read', responsibility: 'pass', value: 'allow'}]).compiled;
        expect(compiled.allow).toEqual([1, 0, 0, 0, 0, 8388608]);
        expect(compiled.deny).toEqual([2]);
    });

    /**
     * Compile deliberately reversed Read Share deny and Read Use allow cells, then empty the caller array and
     * require the original sorted canonical result. Require the stable compiled layout and frozen Allow vector,
     * and reject unsupported cell tracking metadata plus duplicate pair decisions through the actual semantic
     * writer. The finite assertions observe detachment, ordering and refusal without claiming that every nested
     * output was independently tested for freezing.
     */
    it('retains finite cells without individual tracking, detaches inputs and orders canonical pairs', () => {
        const cells: PermissionStoredDecision[] = [{...read, responsibility: 'share', value: 'deny'}, {...read, value: 'allow'}];
        const result = compilePermissionPolicy('packing', cells);

        // Mutate the caller collection after compilation and retain the sorted result as the detachment witness.
        cells.splice(0);
        expect(result.canonical).toEqual({version: 1, cells: [{...read, value: 'allow'}, {...read, responsibility: 'share', value: 'deny'}]});
        expect(result.compiled.layout).toBe(PERMISSION_COMPILED_LAYOUT);
        expect(Object.isFrozen(result.compiled.allow)).toBe(true);

        // Challenge unsupported per-cell tracking and duplicate decisions separately from the valid writer result.
        expect(() => readCanonicalPolicy('packing', {version: 1, cells: [{...read, value: 'allow', createdAt: 'old'}]})).toThrow();
        expect(() => compilePermissionPolicy('packing', [{...read, value: 'allow'}, {...read, value: 'deny'}])).toThrow();
    });

    /**
     * Compile an explicit empty Survey policy through the real writer and require version-one empty canonical
     * cells with independently empty Allow and Deny arrays. Require actual frame validation to accept that
     * result rather than treating an existing empty policy as malformed or inventing explicit Inherit cells. No
     * actor, resource existence or effective permission is inferred from this physical writer control.
     */
    it('preserves empty actual policies as valid zero vectors', () => {
        const empty = compilePermissionPolicy('survey', []);
        expect(empty.canonical).toEqual({version: 1, cells: []});
        expect(empty.compiled.allow).toEqual([]);
        expect(empty.compiled.deny).toEqual([]);
        expect(() => validateCompiledPermissionFrame('survey', empty.compiled)).not.toThrow();
    });

    /**
     * Replace a valid Packing frame with each supplied wrong-layout, oversized, overlapping, negative,
     * string-valued, sparse or currently unrecognized-bit variant. Place each whole frame behind an actual
     * owner-shaped input and require PermissionCompiledFrameError before any selected permission can be
     * trusted. The finite corrupt vectors challenge complete source validation; their present extent and
     * unsupported bit do not declare a future catalogue capacity ceiling.
     */
    it('rejects the entire malformed frame even for a protected owner or an unrequested pair', () => {
        const original = compilePermissionPolicy('packing', [{...read, value: 'allow'}]).compiled;

        // Inspect each complete malformed frame despite owner-shaped source facts; no requested subset hides its corruption.
        for (const broken of [{...original, layout: 'different'}, {...original, allow: Array(PERMISSION_WORD_COUNT + 1).fill(0)},
            {...original, deny: [...original.allow]}, {...original, allow: original.allow.map(() => -1)},
            {...original, allow: original.allow.map(String) as unknown as number[]}, {...original, allow: Array(1)},
            {...original, allow: [0, 0, 0, 0, 0, 0x80000000]}]) {
            const source = {...input('packing', [{target: {kind: 'audience' as const, audience: 'everyone' as const}, compiled: broken}]), ownerProfileId: actor};
            expect(() => prepareCompiledPermissionMask({input: source, participant: false, eventSource: null}, recipient))
                .toThrow(PermissionCompiledFrameError);
        }
    });

    /**
     * Admit explicit empty and unequal-length Allow/Deny frames through the actual validator, then prepare a
     * nonowner Packing mask from the independently authored shorter words. Require Read allow, the selected
     * item-management refusal and exact independently trimmed output vectors. Removing the only Allow prefix
     * must then refuse Read, so omitted suffixes contribute zero rather than extending authority.
     */
    it('accepts independent shorter prefixes and treats absent words as Inherit during effective folding', () => {
        const target = {kind: 'audience' as const, audience: 'everyone' as const};
        const empty = {layout: PERMISSION_COMPILED_LAYOUT, allow: [], deny: []};
        expect(() => validateCompiledPermissionFrame('packing', empty)).not.toThrow();
        const short = {layout: PERMISSION_COMPILED_LAYOUT, allow: [1], deny: [0, 1]};
        expect(() => validateCompiledPermissionFrame('packing', short)).not.toThrow();

        // Fold the independently supplied shorter vectors and compare both effective selection and exact compact outputs.
        const source = {input: input('packing', [{target, compiled: short}]), participant: false, eventSource: null};
        const prepared = prepareCompiledPermissionMask(source, recipient);
        expect(preparedPermissionsAllow(prepared, [read])).toBe(true);
        expect(preparedPermissionsAllow(prepared, [{capability: 'items.own.manage', responsibility: 'use'}])).toBe(false);
        expect(prepared.allowed).toEqual([1]);
        expect(prepared.explicitDeny).toEqual([0, 1]);

        // Remove only the Allow prefix to require genuine absence rather than extension from other retained words.
        const inheritedEmpty = {...source, input: {...source.input, policies: [{target, compiled: {...short, allow: []}}]}};
        expect(preparedPermissionsAllow(prepareCompiledPermissionMask(inheritedEmpty, recipient), [read])).toBe(false);
    });

    /**
     * Prepare a linked child with explicit Read/Description acceptance and a participating Event source whose
     * literal profile frame contains only the Read bit. Require inherited Read but no Description allow despite
     * both selections being accepted. This finite pair witness separates accepted inheritance from actual
     * upstream bits without recompiling a stored canonical policy.
     */
    it('resolves a shorter Event frame without extending its authority into absent suffix pairs', () => {
        const target = {kind: 'audience' as const, audience: 'profile' as const};
        const event = input('event', [{target, compiled: {layout: PERMISSION_COMPILED_LAYOUT, allow: [1], deny: []}}]);
        const local = {...input(), eventId, acceptedPairs: [read, {capability: 'description.read' as const, responsibility: 'use' as const}]};
        const prepared = prepareCompiledPermissionMask({input: local, participant: false,
            eventSource: {input: event, participant: true}}, recipient);
        expect(preparedPermissionsAllow(prepared, [read])).toBe(true);
        expect(preparedPermissionsAllow(prepared, [{capability: 'description.read', responsibility: 'use'}])).toBe(false);
    });

    /**
     * Substitute each literal numeric, false or absent exists value into otherwise complete local-owner and
     * linked Event-owner source envelopes. Require TypeError in both positions rather than letting protected
     * ownership bypass the exact exists=true evidence contract. These supplied facts exercise pure input
     * validation and establish no database or actor-control lookup.
     */
    it.each([1, false, undefined])('rejects malformed or absent existence %j before local or Event ownership', exists => {
        const local = {...input(), ownerProfileId: actor};
        const event = {...input('event'), ownerProfileId: actor};
        expect(() => prepareCompiledPermissionMask({input: {...local, exists: exists as boolean},
            participant: false, eventSource: null}, recipient)).toThrow(TypeError);
        expect(() => prepareCompiledPermissionMask({input: {...local, eventId}, participant: false,
            eventSource: {input: {...event, exists: exists as boolean}, participant: false}}, recipient)).toThrow(TypeError);
    });

    /**
     * Supply an opaque trailing-space root key and an opaque trailing-space Group subject carrying an actual
     * writer-produced Read allow. Require the prepared resource spelling to remain exact and the selected Read
     * check to succeed. The Group value is admitted as supplied source evidence; no roster membership, UUID
     * normalization or independent Group-output round trip is asserted here.
     */
    it('keeps opaque resource identities and Group identities exact', () => {
        const source = {...input('packing', [policy({kind: 'group', groupId: 'opaque group '}, [{...read, value: 'allow'}])]),
            resource: {resourceType: 'packing' as const, resourceId: 'opaque root '}};
        const prepared = prepareCompiledPermissionMask({input: source, participant: false, eventSource: null}, recipient);
        expect(prepared.resource.resourceId).toBe('opaque root ');
        expect(preparedPermissionsAllow(prepared, [read])).toBe(true);
    });

    /**
     * Prepare two distinct Group policies giving opposite Read decisions and require their equal-origin deny to
     * win. Then add a more-specific personal allow using the same actor UUID in uppercase and require Read to
     * survive that Group denial. The cases use supplied selected Group sources and a real compiler rather than
     * performing membership admission or sharing an expected effective implementation.
     */
    it('lets same-origin Group Deny win but independent more-specific personal Allow survive', () => {
        const groups = [policy({kind: 'group', groupId: 'a'}, [{...read, value: 'allow'}]),
            policy({kind: 'group', groupId: 'b'}, [{...read, value: 'deny'}])];
        expect(preparedPermissionsAllow(prepareCompiledPermissionMask({input: input('packing', groups), participant: false,
            eventSource: null}, recipient), [read])).toBe(false);

        // Add the independent more-specific personal Allow with a UUID case alias after observing the equal-origin Group denial.
        const personal = policy({kind: 'personal', profileId: actor.toUpperCase()}, [{...read, value: 'allow'}]);
        expect(preparedPermissionsAllow(prepareCompiledPermissionMask({input: input('packing', [...groups, personal]), participant: false,
            eventSource: null}, recipient), [read])).toBe(true);
    });

    /**
     * Give the Event a broad Read/connection-Read allow but a more-specific personal Read deny, while the child
     * has its own Group Read allow and optional Read acceptance. Require the actual winning personal Event
     * denial to defeat the child Group value, preserving the separate positive connection Read Use floor.
     * Connection Read Share remains false: the mandatory positive exception is restricted to the approved Use
     * pair rather than extending delegation.
     */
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

        // Keep the positive connection Use floor separate from ordinary inherited denial and the ungranted Share responsibility.
        expect(preparedPermissionsAllow(prepared, [connection])).toBe(true);
        expect(preparedPermissionsAllow(prepared, [{...connection, responsibility: 'share'}])).toBe(false);
    });

    /**
     * Prepare a linked anonymous viewer against a real compiled Event allow with both supplied participation
     * flags true and optional Read acceptance. Require no inherited Read, then separately require rejection of
     * an invalid accepted responsibility even when the local owner equals an identified recipient. The broad
     * throwing assertion preserves the acceptance boundary without promising a narrower error class or proving
     * current actor admission.
     */
    it('never inherits anonymously and validates accepted selections before owner shortcuts', () => {
        const event = input('event', [{target: {kind: 'audience', audience: 'everyone'},
            compiled: compilePermissionPolicy('event', [{...read, value: 'allow'}]).compiled}]);
        const child = {...input(), eventId, acceptedPairs: [read]};
        const prepared = prepareCompiledPermissionMask({input: child, participant: true,
            eventSource: {input: event, participant: true}}, {accountKind: 'anonymous', profileId: null});
        expect(preparedPermissionsAllow(prepared, [read])).toBe(false);

        // A separate owner-shaped source still must reject invalid accepted pair evidence before an ownership result.
        expect(() => prepareCompiledPermissionMask({input: {...input(), ownerProfileId: actor,
            acceptedPairs: [{...read, responsibility: 'invalid' as PermissionPair['responsibility']}]}, participant: false,
            eventSource: null}, recipient)).toThrow();
    });

    /**
     * Visit every independently frozen historical tuple/ID and derive its expected word/bit coordinate from
     * that fixture rather than the live catalogue. Compile the one Allow on a suitable current host and compare
     * the exact zero-filled word prefix, then independently check its applicability bit for each of the five
     * enumerated hosts. Feature-prefix rules in this historical fixture are finite evidence, not a copied
     * runtime catalogue or a new-host registration mechanism.
     */
    it('preserves each historical literal bit with one applicable host and a complete applicability mask', () => {

        // Take every expected tuple/position from the frozen historical fixture, then test writer allocation and finite host applicability.
        for (const allocated of historicalPairIdentities.pairs) {
            const pair = {capability: allocated.capability, responsibility: allocated.responsibility} as PermissionPair;
            const word = Math.floor(allocated.id / 32), bit = (2 ** (allocated.id % 32)) >>> 0;
            const prefix = pair.capability.split('.')[0]!;
            const applicableHost = (['packing', 'drivers', 'activity', 'survey', 'event'].includes(prefix)
                ? prefix : 'packing') as PermissionCompiledInputStorage['resource']['resourceType'];

            // The replaced, never-released Event allocations are absent from every active host.
            if (allocated.id >= 156 && allocated.id <= 179) {
                for (const type of ['packing', 'drivers', 'activity', 'survey', 'event'] as const) {
                    expect(((supportedPermissionWords(type)[word] ?? 0) & bit) !== 0).toBe(false);
                }
                expect(() => compilePermissionPolicy(applicableHost, [{...pair, value: 'allow'}])).toThrow();
                continue;
            }

            // Bit allocation is host-independent. Preserve every remaining literal once,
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

    /**
     * Compile Group Read/Participants allows and a more-specific personal Description allow/Participants deny
     * into one Packing source. Require the independent literal allowed 0x11 and explicitDeny 0x100 masks,
     * preserving neighboring permanent bits 0, 4 and 8. Feed separately assembled authored cells/provenance to
     * the real detailed evaluator and require matching explicit Read/Description allows and Participants deny;
     * no decoded writer output supplies those facts.
     */
    it('keeps independent same-word winners and denials from clearing neighboring permissions', () => {
        const description: PermissionPair = {capability: 'description.read', responsibility: 'use'};
        const participants: PermissionPair = {capability: 'participants.read', responsibility: 'use'};
        const definitions = [
            {target: {kind: 'group' as const, groupId: 'direct'}, cells: [read, participants].map(pair => ({...pair, value: 'allow' as const}))},
            {target: {kind: 'personal' as const, profileId: actor}, cells: [
                {...description, value: 'allow' as const}, {...participants, value: 'deny' as const},
            ]},
        ];

        // Compile authored policy definitions for the operational word reader without using them to manufacture an expected mask.
        const local = input('packing', definitions.map(

            /**
             * Compile this authored target/cell definition for the operational Packing word reader.
             * Return the target plus the real writer's compiled frame without decoding it into detailed facts.
             * Independent literal masks and original semantic cells remain the two comparison oracles.
             */
            entry => ({target: entry.target,
                compiled: compilePermissionPolicy('packing', entry.cells).compiled})));
        const prepared = prepareCompiledPermissionMask({input: local, participant: false, eventSource: null}, recipient);

        // Permanent IDs 0, 4 and 8 are independently frozen in the historical
        // fixture: Read/Description survive and Participants is denied.
        expect(prepared.allowed).toEqual([0x11]);
        expect(prepared.explicitDeny).toEqual([0x100]);

        // Require independent detailed cell/provenance evaluation to match the literal neighboring-bit outcomes.
        expect(evaluatePermissionFacts({resource: local.resource, recipient, context: 'ordinary', pairs: [read, description, participants]},
            {status: 'complete', facts: detailedFacts(local, recipient, false, definitions)}))
            .toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}, {effectiveValue: 'allow'},
                {winningValue: 'deny', effectiveValue: 'unavailable'}]});
    });

    /**
     * Enumerate seven explicit Event source targets and both Event participation states, choosing the guest
     * branch only for its matching source while local participation deliberately disagrees. Independent
     * position/participation expectations distinguish accepted ordinary Read from both mandatory positive
     * connection Uses, then challenge removed acceptance, local Participant facts and more-specific local
     * personal denies. Separately authored detailed facts must match those literal outcomes. Four explicit
     * child hosts also admit the actual Event owner while anonymous viewers remain excluded, without
     * introducing live authentication or Group membership proof.
     */
    it('checks literal Event winners, opposite participation, local ties and both positive floors', () => {
        const connection: PermissionPair = {capability: 'connections.read', responsibility: 'use'};
        const manage: PermissionPair = {capability: 'connections.manage', responsibility: 'use'};
        const targets: PermissionPolicyTarget[] = [
            {kind: 'audience', audience: 'everyone'}, {kind: 'audience', audience: 'profile'},
            {kind: 'audience', audience: 'guest'}, {kind: 'audience', audience: 'fullAccount'},
            {kind: 'audience', audience: 'participant'}, {kind: 'group', groupId: 'event-group'},
            {kind: 'personal', profileId: actor},
        ];

        // Cross each explicit Event source class with both Event participation states and deliberately opposite child participation.
        for (const [position, target] of targets.entries()) for (const eventParticipant of [false, true]) {
            const viewed: PermissionRecipient = {accountKind: position === 2 ? 'guest' : 'fullAccount', profileId: actor};
            const definitions = [{target, cells: [read, connection, manage].map(pair => ({...pair, value: 'allow' as const}))}];
            const event = input('event', definitions.map(

                /**
                 * Compile this selected Event target's authored cells for the current source/participation row.
                 * Return the real compiled frame with its original target; the independent boolean expectations
                 * and separately assembled detailed facts do not derive their results from those words.
                 */
                entry => ({target: entry.target,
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

                // Removing optional acceptance refuses Read while leaving the independently checked connection floors outside that selection.
                expect(preparedPermissionsAllow(prepareCompiledPermissionMask({...source,
                    input: {...local, acceptedPairs: []}}, viewed), [read])).toBe(false);

                // Use actual child Participant input rather than borrowing the opposite Event registration fact.
                const localParticipant = {...local, acceptedPairs: [], policies: [{
                    target: {kind: 'audience' as const, audience: 'participant' as const},
                    compiled: compilePermissionPolicy(type, [{...read, value: 'allow'}]).compiled,
                }]};
                expect(preparedPermissionsAllow(prepareCompiledPermissionMask({...source, input: localParticipant}, viewed), [read]))
                    .toBe(!eventParticipant);

                // More-specific local personal denial defeats optional Read, while positive connection Uses retain their separate floors.
                const localDeny = {...local, policies: [{target: {kind: 'personal' as const, profileId: actor},
                    compiled: compilePermissionPolicy(type, [read, connection, manage].map(pair => ({...pair, value: 'deny' as const}))).compiled}]};
                const tied = prepareCompiledPermissionMask({...source, input: localDeny}, viewed);
                expect(preparedPermissionsAllow(tied, [read])).toBe(false);
                expect(preparedPermissionsAllow(tied, [connection])).toBe(eventEligible);
                expect(preparedPermissionsAllow(tied, [manage])).toBe(eventEligible);

                // Assemble detailed facts from the original authored cells and compare the independent finite expected outcomes.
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

        // Finally distinguish actual Event ownership from anonymous viewers across the four explicit child hosts.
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
