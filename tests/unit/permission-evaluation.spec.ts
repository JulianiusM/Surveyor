import {describe, expect, it} from 'vitest';
import type {PermissionAudience, PermissionEvaluationRequest, PermissionEventSourceFacts, PermissionPair, PermissionPolicyTarget,
    PermissionRecipient, PermissionSourceDecision, PermissionSourceFacts} from '../../src/types/PermissionPolicyTypes';
import {evaluatePermissionFacts, explainPermissionResult} from '../../src/backend/modules/permissions/evaluation';
import {PERMISSION_BOOLEAN_ALGEBRA, resolvePermissionAllow, resolvePermissionWinner} from '../../src/backend/modules/permissions/resolution';
import {preparePermissionBulkChange} from '../../src/backend/modules/permissions/presets';
import {createPermissionPolicyFixture} from '../factories/permissionPolicyFactory';
import type {PermissionSourceDisclosure} from '../../src/types/PermissionResolutionTypes';

const viewer = 'abcdef00-0000-4000-8000-000000000001';
const other = '10000000-0000-4000-8000-000000000002';
const groupA = '10000000-0000-4000-8000-000000000003';
const groupB = '10000000-0000-4000-8000-000000000004';
const rootId = '10000000-0000-4000-8000-000000000005';
const eventId = '10000000-0000-4000-8000-000000000006';
const read: PermissionPair = {capability: 'resource.read', responsibility: 'use'};
const recipient: PermissionRecipient = {accountKind: 'guest', profileId: viewer};

function facts(patch: Partial<PermissionSourceFacts> = {}): PermissionSourceFacts {
    return {resource: {resourceType: 'packing', resourceId: rootId}, recipient, ownerProfileId: other,
        participant: false, personalHeaderExists: false, directGroupIds: [], decisions: [], eventSource: null, ...patch};
}

function cell(policy: PermissionPolicyTarget, value: 'allow' | 'deny', pair = read,
    resource = facts().resource): PermissionSourceDecision {
    const position = policy.kind === 'personal' ? 'personal' : policy.kind === 'group' ? 'group'
        : policy.audience === 'guest' || policy.audience === 'fullAccount' ? 'accountBranch' : policy.audience;
    return {...pair, value, source: {resource, policy, position, origin: 'local', inheritance: 'none'}};
}

function audience(name: PermissionAudience): PermissionPolicyTarget {
    return {kind: 'audience', audience: name};
}

function eventSource(decisions: readonly PermissionSourceDecision[], patch: Partial<PermissionSourceFacts> = {},
    accepted: readonly PermissionPair[] = [read]): PermissionEventSourceFacts {
    const resource = {resourceType: 'event' as const, resourceId: eventId};
    return {event: {...facts(patch), resource, eventSource: null,
        decisions: decisions.map(decision => ({...decision, source: {...decision.source, resource}}))}, acceptedPairs: accepted};
}

function result(input: PermissionSourceFacts, pair = read, extra: Partial<PermissionEvaluationRequest> = {}) {
    const evaluation = evaluatePermissionFacts({resource: input.resource, recipient: input.recipient,
        context: 'ordinary', pairs: [pair], ...extra}, {status: 'complete', facts: input});
    expect(evaluation.status).toBe('complete');
    if (evaluation.status !== 'complete') throw new Error('Expected complete evaluation');
    return evaluation.results[0]!;
}

describe('shared permission resolution', () => {
    it.each(['local', 'event'] as const)('fails incomplete for a malformed nonnull %s owner before another Allow', origin => {
        const malformed = viewer.replace('a', 'á');
        const input = facts({decisions: [cell(audience('everyone'), 'allow')],
            ...(origin === 'local' ? {ownerProfileId: malformed} : {eventSource: eventSource([], {ownerProfileId: malformed})})});
        expect(evaluatePermissionFacts({resource: input.resource, recipient, context: 'ordinary', pairs: [read]},
            {status: 'complete', facts: input})).toEqual({status: 'failed', reason: 'incomplete'});
    });

    it.each([
        [[{capability: 'activity.sharedText.read', responsibility: 'use'}],
            'The permission cell does not apply to this resource.', 'Invalid permission selection'],
        [[{...read, responsibility: 'owner' as PermissionPair['responsibility']}],
            'The permission cell does not apply to this resource.', 'Invalid permission selection'],
        [[read, read], 'The permission selection contains a repeated cell.', 'Repeated permission selection'],
    ] as const)('rejects invalid tuple selections through draft and effective consumers: %j', (pairs, draftError, effectiveError) => {
        const input = facts();
        const draft = createPermissionPolicyFixture();
        expect(() => preparePermissionBulkChange(draft, 'use', 'allow', pairs)).toThrow(draftError);
        expect(() => evaluatePermissionFacts({resource: input.resource, recipient, context: 'ordinary', pairs},
            {status: 'complete', facts: input})).toThrow(effectiveError);
        expect(draft.cells).toEqual([]);
    });

    it.each([null, undefined])('preserves caller error classes for a missing runtime tuple: %s', missing => {
        const input = facts();
        const pairs = [missing as unknown as PermissionPair];
        expect(() => preparePermissionBulkChange(createPermissionPolicyFixture(), 'use', 'allow', pairs)).toThrow(TypeError);
        expect(() => evaluatePermissionFacts({resource: input.resource, recipient, context: 'ordinary', pairs},
            {status: 'complete', facts: input})).toThrow(RangeError);
    });

    it('selects the higher source and lets equal-origin Deny defeat Allow', () => {
        const inputs = [{allow: true, deny: false}, {allow: true, deny: true}];
        expect(resolvePermissionWinner(inputs, PERMISSION_BOOLEAN_ALGEBRA, (condition, index, otherwise) => condition ? index : otherwise, -1)).toBe(1);
        expect(resolvePermissionAllow(inputs, PERMISSION_BOOLEAN_ALGEBRA)).toBe(false);
    });

    it('keeps compact selection equivalent to winning attribution for every six-position explicit-value combination', () => {
        // Each position may contain neither value, Allow, Deny, or overlapping groups with both.
        for (let combination = 0; combination < 4096; combination++) {
            const inputs = Array.from({length: 6}, (_, position) => {
                const flags = (combination >> (position * 2)) & 3;
                return {allow: (flags & 1) !== 0, deny: (flags & 2) !== 0};
            });
            const winner = resolvePermissionWinner(inputs, PERMISSION_BOOLEAN_ALGEBRA,
                (condition, index, otherwise) => condition ? index : otherwise, -1);
            expect(winner).toBe(inputs.findLastIndex(input => input.allow || input.deny));
            expect(resolvePermissionAllow(inputs, PERMISSION_BOOLEAN_ALGEBRA))
                .toBe(winner >= 0 && inputs[winner]!.allow && !inputs[winner]!.deny);
        }
    });

    it('keeps terminal unavailability distinct from a stored Deny and empty headers', () => {
        expect(result(facts({personalHeaderExists: true}))).toMatchObject({winningValue: null, effectiveValue: 'unavailable', winners: []});
    });

    it.each(['everyone', 'profile', 'guest', 'participant'] as const)('uses applicable %s audience without manufacturing management', name => {
        const input = facts({participant: true, decisions: [cell(audience(name), 'allow')]});
        expect(result(input).effectiveValue).toBe('allow');
        expect(result(input, {...read, responsibility: 'share'}).effectiveValue).toBe('unavailable');
    });

    it('uses current account branch independently of stable personal identity', () => {
        const decisions = [cell(audience('guest'), 'deny'), cell(audience('fullAccount'), 'allow')];
        expect(result(facts({decisions})).winningValue).toBe('deny');
        expect(result(facts({decisions, recipient: {profileId: viewer, accountKind: 'fullAccount'}})).winningValue).toBe('allow');
    });

    it('anonymous uses only local Everyone even with fabricated membership flags', () => {
        const input = facts({recipient: {accountKind: 'anonymous', profileId: null}, participant: true, directGroupIds: [groupA],
            decisions: [cell(audience('everyone'), 'allow'), cell(audience('participant'), 'deny'),
                cell({kind: 'group', groupId: groupA}, 'deny')]});
        expect(result(input).effectiveValue).toBe('allow');
    });

    it('applies actual specificity and direct group membership without nesting', () => {
        const decisions = [cell(audience('everyone'), 'deny'), cell(audience('profile'), 'allow'),
            cell(audience('guest'), 'deny'), cell(audience('participant'), 'allow'),
            cell({kind: 'group', groupId: groupA}, 'deny'), cell({kind: 'personal', profileId: viewer}, 'allow')];
        expect(result(facts({participant: true, directGroupIds: [groupA], decisions})).winningValue).toBe('allow');
        expect(result(facts({participant: true, directGroupIds: [groupA], decisions: decisions.slice(0, -1)})).winningValue).toBe('deny');
    });

    it('denies overlapping equal-origin groups but never a more-specific named Allow', () => {
        const input = facts({directGroupIds: [groupA, groupB], decisions: [cell({kind: 'group', groupId: groupA}, 'allow'),
            cell({kind: 'group', groupId: groupB}, 'deny')]});
        expect(result(input)).toMatchObject({winningValue: 'deny', winners: [{policy: {groupId: groupB}}]});
    });

    it('retains every winning group identity while withholding attribution if any winner is private', () => {
        const resolved = result(facts({directGroupIds: [groupA, groupB], decisions: [
            cell({kind: 'group', groupId: groupA}, 'deny'), cell({kind: 'group', groupId: groupB}, 'deny'),
        ]}));
        expect(resolved.winners.map(source => source.policy)).toEqual([
            {kind: 'group', groupId: groupA}, {kind: 'group', groupId: groupB},
        ]);
        expect(explainPermissionResult(resolved, source => source.policy.kind === 'group' && source.policy.groupId === groupA))
            .toEqual({...read, effectiveValue: 'unavailable', attribution: {status: 'limited'}});
    });

    it('protects only the actual resource owner including UUID casing', () => {
        const input = facts({ownerProfileId: viewer.toUpperCase(), decisions: [cell({kind: 'personal', profileId: viewer}, 'deny')]});
        expect(result(input)).toMatchObject({effectiveValue: 'allow', protectedOwner: true});
    });

    it.each(['packing', 'drivers', 'activity', 'event', 'survey'] as const)('evaluates common semantics at %s independently of operation bindings', type => {
        const resource = {...facts().resource, resourceType: type};
        expect(result(facts({resource, decisions: [cell(audience('everyone'), 'allow', read, resource)]})).effectiveValue).toBe('allow');
    });
});

describe('Event winner qualification and local equivalence', () => {
    it('imports broad Event winners only for actual registrants and only for the selected pair', () => {
        const source = eventSource([cell(audience('everyone'), 'allow')]);
        expect(result(facts({eventSource: source})).winningValue).toBeNull();
        expect(result(facts({eventSource: {...source, event: {...source.event, participant: true}}})).winningValue).toBe('allow');
        expect(result(facts({eventSource: {...source, acceptedPairs: []}})).winningValue).toBeNull();
    });

    it('does not qualify broad Read using a named grant on a different responsibility', () => {
        const source = eventSource([cell(audience('everyone'), 'allow'), cell({kind: 'personal', profileId: viewer}, 'allow', {...read, responsibility: 'share'})]);
        expect(result(facts({eventSource: source})).effectiveValue).toBe('unavailable');
    });

    it('imports direct Event groups for unregistered members and never revives their losing Allow', () => {
        const source = eventSource([cell({kind: 'group', groupId: groupA}, 'allow')], {directGroupIds: [groupA]});
        expect(result(facts({eventSource: source})).effectiveValue).toBe('allow');
        const denied = eventSource([...source.event.decisions, cell({kind: 'personal', profileId: viewer}, 'deny')], {directGroupIds: [groupA]});
        expect(result(facts({eventSource: denied}))).toMatchObject({winningValue: 'deny', winners: [{policy: {kind: 'personal'}}]});
    });

    it.each(['allow', 'deny'] as const)('local named %s overrides equivalent inherited opposite value', value => {
        const source = eventSource([cell({kind: 'personal', profileId: viewer}, value === 'allow' ? 'deny' : 'allow')]);
        expect(result(facts({eventSource: source, decisions: [cell({kind: 'personal', profileId: viewer}, value)]})).winningValue).toBe(value);
    });

    it('local group Allow defeats inherited group Deny but not inherited named Deny', () => {
        const local = cell({kind: 'group', groupId: groupA}, 'allow');
        const group = eventSource([cell({kind: 'group', groupId: groupB}, 'deny')], {directGroupIds: [groupB]});
        expect(result(facts({directGroupIds: [groupA], decisions: [local], eventSource: group})).winningValue).toBe('allow');
        const named = eventSource([cell({kind: 'personal', profileId: viewer}, 'deny')]);
        expect(result(facts({directGroupIds: [groupA], decisions: [local], eventSource: named})).winningValue).toBe('deny');
    });

    it('Event owner is ordinary inherited named authority and cannot defeat a child named Deny', () => {
        const source = eventSource([], {ownerProfileId: viewer});
        const input = facts({eventSource: source, decisions: [cell({kind: 'personal', profileId: viewer}, 'deny')]});
        expect(result(input)).toMatchObject({winningValue: 'deny', protectedOwner: false});
        expect(result({...input, decisions: []})).toMatchObject({winningValue: 'allow', protectedOwner: false});
    });

    it.each(['connections.read', 'connections.manage'] as const)('mandatory positive %s Use survives local Deny without registration or acceptance', capability => {
        const pair = {capability, responsibility: 'use'} as const;
        const source = eventSource([cell(audience('everyone'), 'allow', pair)], {}, []);
        const input = facts({eventSource: source, decisions: [cell({kind: 'personal', profileId: viewer}, 'deny', pair)]});
        expect(result(input, pair)).toMatchObject({effectiveValue: 'allow', winners: [{inheritance: 'mandatoryConnection'}]});
        expect(result(input).effectiveValue).toBe('unavailable');
        expect(result(input, {...pair, responsibility: 'share'}).effectiveValue).toBe('unavailable');
    });

    it('mandatory negative Event result adds no denial and anonymous receives no Event input', () => {
        const pair = {capability: 'connections.read', responsibility: 'use'} as const;
        const source = eventSource([cell(audience('everyone'), 'deny', pair)], {}, []);
        expect(result(facts({eventSource: source, decisions: [cell(audience('everyone'), 'allow', pair)]}), pair).winningValue).toBe('allow');
        const anonymous = {accountKind: 'anonymous', profileId: null} as const;
        const broad = eventSource([cell(audience('everyone'), 'allow', pair)], {recipient: anonymous}, []);
        expect(result(facts({recipient: anonymous, eventSource: broad}), pair).winningValue).toBeNull();
    });

    it.each(['connections.read', 'connections.manage'] as const)('keeps saved optional %s Use selections positive-only too', capability => {
        const pair = {capability, responsibility: 'use'} as const;
        const source = eventSource([cell({kind: 'personal', profileId: viewer}, 'deny', pair)], {}, [pair]);
        const input = facts({eventSource: source, decisions: [cell(audience('everyone'), 'allow', pair)]});
        expect(result(input, pair)).toMatchObject({winningValue: 'allow', effectiveValue: 'allow', winners: [{origin: 'local'}]});
    });
});

describe('accurate inspection, failure and protected attribution', () => {
    it.each(['personal', 'group'] as const)('matches inspected %s policy UUID casing without activating its decisions', kind => {
        const policyId = 'abcdef12-1234-4123-8123-abcdef123456';
        const policy: PermissionPolicyTarget = kind === 'personal' ? {kind, profileId: policyId} : {kind, groupId: policyId};
        const selected: PermissionPolicyTarget = kind === 'personal'
            ? {kind, profileId: policyId.toUpperCase()} : {kind, groupId: policyId.toUpperCase()};
        const input = facts({localPolicies: [{policy, decisions: [{...read, value: 'allow'}]}]});
        expect(result(input, read, {localPolicy: selected})).toMatchObject({
            localSetting: {policy: selected, value: 'allow'}, effectiveValue: 'unavailable'});
    });

    it('distinguishes explicit selected local Inherit from an inherited effective Allow', () => {
        const input = facts({eventSource: eventSource([], {ownerProfileId: viewer})});
        expect(result(input, read, {localPolicy: {kind: 'personal', profileId: viewer}})).toMatchObject({
            localSetting: {policy: {kind: 'personal', profileId: viewer}, value: 'inherit'}, effectiveValue: 'allow'});
    });

    it('keeps nonrecipient inspected policies out of active effective sources', () => {
        const policy = {kind: 'personal', profileId: other} as const;
        const input = facts({localPolicies: [{policy, decisions: [{...read, value: 'allow'}]}]});
        expect(result(input, read, {localPolicy: policy})).toMatchObject({localSetting: {value: 'allow'}, effectiveValue: 'unavailable'});
    });

    it('does not invent Inherit for an unrelated local policy that was never loaded', () => {
        const input = facts();
        expect(evaluatePermissionFacts({resource: input.resource, recipient, pairs: [read], context: 'access',
            localPolicy: {kind: 'personal', profileId: other}}, {status: 'complete', facts: input})).toEqual({status: 'failed', reason: 'incomplete'});
    });

    it('fails malformed source facts even for a protected owner', () => {
        const invalid = cell(audience('everyone'), 'deny');
        const input = facts({ownerProfileId: viewer, decisions: [invalid, invalid]});
        expect(evaluatePermissionFacts({resource: input.resource, recipient, pairs: [read], context: 'ordinary'},
            {status: 'complete', facts: input})).toEqual({status: 'failed', reason: 'incomplete'});
    });

    it('propagates failed source loads rather than treating them as absent', () => {
        expect(evaluatePermissionFacts({resource: facts().resource, recipient, pairs: [read], context: 'ordinary'},
            {status: 'failed', resource: facts().resource, reason: 'unavailable'})).toEqual({status: 'failed', reason: 'unavailable'});
    });

    it('withholds hidden group identities while preserving the exact effective result', () => {
        const resolved = result(facts({directGroupIds: [groupA], decisions: [cell({kind: 'group', groupId: groupA}, 'allow')]}));
        const limited = explainPermissionResult(resolved);
        expect(limited).toEqual({...read, effectiveValue: 'allow', attribution: {status: 'limited'}});
        expect(JSON.stringify(limited)).not.toContain(groupA);
        expect(explainPermissionResult(resolved, () => true)).toMatchObject({attribution: {status: 'visible', sources: [{policy: {groupId: groupA}}]}});
    });

    it.each([
        {name: 'an object', check: () => ({admitted: true})},
        {name: 'an asynchronous approval', check: async () => true},
        {name: 'a rejected asynchronous check', check: async () => { throw new Error('Disclosure check failed'); }},
    ])('withholds protected attribution when runtime disclosure returns $name', async ({check}) => {
        const resolved = result(facts({directGroupIds: [groupA], decisions: [cell({kind: 'group', groupId: groupA}, 'allow')]}));
        // Deliberately cross the typed boundary as an incorrectly implemented
        // runtime caller; only actual synchronous true may disclose the source.
        const explanation = explainPermissionResult(resolved, check as unknown as PermissionSourceDisclosure);
        expect(explanation).toEqual({...read, effectiveValue: 'allow', attribution: {status: 'limited'}});
        expect(JSON.stringify(explanation)).not.toContain(groupA);
        await Promise.resolve();
    });
});
