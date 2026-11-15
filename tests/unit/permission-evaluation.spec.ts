/**
 * Exercises the actual permission fact evaluator, shared winner algebra and protected-attribution presenter without
 * opening storage.
 * Controlled local and Event source facts expose audience/account membership, direct groups, personal precedence,
 * protected owners and mandatory versus optional inheritance.
 * Malformed source collections, identities and scalar cells must fail closed before unrelated Allow; batch cases
 * preserve child-specific selection, inspection and immutable provenance during shared Event evaluation.
 * Disclosure witnesses require synchronous explicit approval for protected source identities while retaining the
 * effective result. These cases test pure interpretation of supplied facts, not database admission, loading or real
 * Profile control.
 */

import type {PermissionExplicitValue, PermissionAudience, PermissionEvaluationRequest, PermissionEventSourceFacts, PermissionPair, PermissionPolicyTarget, PermissionRecipient, PermissionSourceDecision, PermissionSourceFacts, PermissionSourceLoad, PermissionSourceDisclosure} from '../../src/types/server/PermissionTypes';

import {describe, expect, it} from 'vitest';
import {
    evaluatePermissionFacts, evaluatePermissionFactsBatch, explainPermissionResult,
} from '../../src/backend/modules/permissions/evaluation/evaluation';
import {
    PERMISSION_BOOLEAN_ALGEBRA, resolvePermissionAllow, resolvePermissionWinner, visitPermissionPairs,
} from '../../src/backend/modules/permissions/evaluation/resolution';
import {preparePermissionBulkChange} from '../../src/backend/modules/permissions/catalogue/presets';
import {createPermissionPolicyFixture} from '../factories/permissionPolicyFactory';

const viewer = 'abcdef00-0000-4000-8000-000000000001';
const other = '10000000-0000-4000-8000-000000000002';
const groupA = '10000000-0000-4000-8000-000000000003';
const groupB = '10000000-0000-4000-8000-000000000004';
const rootId = '10000000-0000-4000-8000-000000000005';
const eventId = '10000000-0000-4000-8000-000000000006';
const read: PermissionPair = {capability: 'resource.read', responsibility: 'use'};
const recipient: PermissionRecipient = {accountKind: 'guest', profileId: viewer};

/**
 * Build a complete controlled Packing source-fact document with a guest recipient and a distinct resource owner.
 * Apply the requested shallow patch last so each case can change membership, decisions, local inspection or Event
 * association explicitly.
 * The helper provides input only; the production evaluator must validate and interpret it on every invocation.
 */
function facts(patch: Partial<PermissionSourceFacts> = {}): PermissionSourceFacts {
    return {resource: {resourceType: 'packing', resourceId: rootId}, recipient, ownerProfileId: other,
        participant: false, personalHeaderExists: false, directGroupIds: [], decisions: [], eventSource: null, ...patch};
}

/**
 * Construct one explicit source decision for the selected policy/value, requested pair and source resource.
 * Derive the fixture's audience/account/group/personal position and mark its origin local with no inheritance.
 * This supplies authored source metadata without resolving competing values or granting the recipient a relationship.
 */
function cell(policy: PermissionPolicyTarget, value: PermissionExplicitValue, pair = read,
    resource = facts().resource): PermissionSourceDecision {
    const position = policy.kind === 'personal' ? 'personal' : policy.kind === 'group' ? 'group'
        : policy.audience === 'guest' || policy.audience === 'fullAccount' ? 'accountBranch' : policy.audience;
    return {...pair, value, source: {resource, policy, position, origin: 'local', inheritance: 'none'}};
}

/**
 * Construct the selected audience-policy identity used by controlled decision fixtures.
 * Preserve the supplied audience exactly, including deliberately cast invalid runtime values in validation cases.
 * No applicability, membership or effective authority is inferred from this policy header.
 */
function audience(name: PermissionAudience): PermissionPolicyTarget {
    return {kind: 'audience', audience: name};
}

/**
 * Wrap controlled decisions in an independent Event fact document and its selected accepted-pair list.
 * Apply the supplied Event fact patch, replace the resource with the Event identity and rebind each decision's source
 * resource accordingly.
 * Return an unqualified source association; production evaluation owns registration/named-source qualification,
 * mandatory connection behavior and local precedence.
 */
function eventSource(decisions: readonly PermissionSourceDecision[], patch: Partial<PermissionSourceFacts> = {},
    accepted: readonly PermissionPair[] = [read]): PermissionEventSourceFacts {
    const resource = {resourceType: 'event' as const, resourceId: eventId};
    return {event: {...facts(patch), resource, eventSource: null,
        decisions: decisions.map(decision => ({...decision, source: {...decision.source, resource}}))}, acceptedPairs: accepted};
}

/**
 * Run the actual evaluator for one selected pair against the supplied complete source-load envelope.
 * Derive resource and recipient from the input, default to ordinary reading and apply explicit request overrides last.
 * Assert and narrow a complete result before returning its first cell; malformed-source cases call the public
 * evaluator directly to inspect failed outcomes.
 */
function result(input: PermissionSourceFacts, pair = read, extra: Partial<PermissionEvaluationRequest> = {}) {
    const evaluation = evaluatePermissionFacts({resource: input.resource, recipient: input.recipient,
        context: 'ordinary', pairs: [pair], ...extra}, {status: 'complete', facts: input});
    expect(evaluation.status).toBe('complete');
    if (evaluation.status !== 'complete') throw new Error('Expected complete evaluation');
    return evaluation.results[0]!;
}

/** Exercise tuple admission and shared precedence independently of source storage or request authorization. */
describe('shared permission resolution', () => {

    /** Place a malformed owner beside an independent Allow to require complete-source validation first. */
    it.each(['local', 'event'] as const)('fails incomplete for a malformed nonnull %s owner before another Allow', origin => {
        const malformed = viewer.replace('a', 'á');
        const input = facts({decisions: [cell(audience('everyone'), 'allow')],
            ...(origin === 'local' ? {ownerProfileId: malformed} : {eventSource: eventSource([], {ownerProfileId: malformed})})});
        expect(evaluatePermissionFacts({resource: input.resource, recipient, context: 'ordinary', pairs: [read]},
            {status: 'complete', facts: input})).toEqual({status: 'failed', reason: 'incomplete'});
    });

    /**
     * Cover three invalid tuple classes in the visitor, with the first also traced through draft and fact
     * consumers.
     */
    it('checks every shared tuple-selection class and one actual draft/effective consumer binding', () => {
        const selections = [
            [[{capability: 'activity.sharedText.read', responsibility: 'use'}],
                'The permission cell does not apply to this resource.', 'Invalid permission selection'],
            [[{...read, responsibility: 'owner' as PermissionPair['responsibility']}],
                'The permission cell does not apply to this resource.', 'Invalid permission selection'],
            [[read, read], 'The permission selection contains a repeated cell.', 'Repeated permission selection'],
        ] as const;
        for (const [index, [pairs, draftError, effectiveError]] of selections.entries()) {
            expect(() => visitPermissionPairs('packing', pairs)).toThrow(effectiveError);
            if (index !== 0) continue;
            const input = facts();
            const draft = createPermissionPolicyFixture();
            expect(() => preparePermissionBulkChange(draft, 'use', 'allow', pairs)).toThrow(draftError);
            expect(() => evaluatePermissionFacts({resource: input.resource, recipient, context: 'ordinary', pairs},
                {status: 'complete', facts: input})).toThrow(effectiveError);
            expect(draft.cells).toEqual([]);
        }
    });

    /**
     * Pass the same missing runtime tuple through draft and effective callers to preserve their error
     * contracts.
     */
    it.each([null])('preserves caller error classes for a missing runtime tuple: %s', missing => {
        const input = facts();
        const pairs = [missing as unknown as PermissionPair];
        expect(() => preparePermissionBulkChange(createPermissionPolicyFixture(), 'use', 'allow', pairs)).toThrow(TypeError);
        expect(() => evaluatePermissionFacts({resource: input.resource, recipient, context: 'ordinary', pairs},
            {status: 'complete', facts: input})).toThrow(RangeError);
    });

    /** Enumerate each of six terminal positions with Allow, Deny and a tie against lower-priority noise. */
    it('resolves every terminal position and tie independently of losing prefix noise', () => {
        const empty = {allow: false, deny: false};
        const absent = Array.from({length: 6}, () => ({...empty}));
        expect(resolvePermissionWinner(absent, PERMISSION_BOOLEAN_ALGEBRA,
            (condition, index, otherwise) => condition ? index : otherwise, -1)).toBe(-1);
        expect(resolvePermissionAllow(absent, PERMISSION_BOOLEAN_ALGEBRA)).toBe(false);

        // Six possible terminal positions times Allow, Deny and an equal-origin
        // tie form the complete basis. Lower Allow/Deny noise must never win.
        for (let position = 0; position < 6; position++) {
            for (const terminal of [{allow: true, deny: false}, {allow: false, deny: true}, {allow: true, deny: true}]) {
                const inputs = Array.from({length: 6}, (_, index) => index === position ? terminal
                    : index < position ? {allow: index % 2 === 0, deny: index % 2 !== 0} : {...empty});
                const winner = resolvePermissionWinner(inputs, PERMISSION_BOOLEAN_ALGEBRA,
                    (condition, index, otherwise) => condition ? index : otherwise, -1);
                expect(winner).toBe(position);
                expect(resolvePermissionAllow(inputs, PERMISSION_BOOLEAN_ALGEBRA)).toBe(terminal.allow && !terminal.deny);
            }
        }
    });

    /** Supply an empty personal header to require unavailable output without inventing a winning Deny. */
    it('keeps terminal unavailability distinct from a stored Deny and empty headers', () => {
        expect(result(facts({personalHeaderExists: true}))).toMatchObject({winningValue: null, effectiveValue: 'unavailable', winners: []});
    });

    /** Activate each supplied audience for Use and check that its grant does not imply Share. */
    it.each(['everyone', 'profile', 'guest', 'participant'] as const)('uses applicable %s audience without manufacturing management', name => {
        const input = facts({participant: true, decisions: [cell(audience(name), 'allow')]});
        expect(result(input).effectiveValue).toBe('allow');
        expect(result(input, {...read, responsibility: 'share'}).effectiveValue).toBe('unavailable');
    });

    /**
     * Reuse one Profile identity across guest/full-account facts while selecting their different audience
     * cells.
     */
    it('uses current account branch independently of stable personal identity', () => {
        const decisions = [cell(audience('guest'), 'deny'), cell(audience('fullAccount'), 'allow')];
        expect(result(facts({decisions})).winningValue).toBe('deny');
        expect(result(facts({decisions, recipient: {profileId: viewer, accountKind: 'fullAccount'}})).winningValue).toBe('allow');
    });

    /** Remove the recipient Profile while supplying membership flags so they cannot activate named audiences. */
    it('anonymous uses only local Everyone even with fabricated membership flags', () => {
        const input = facts({recipient: {accountKind: 'anonymous', profileId: null}, participant: true, directGroupIds: [groupA],
            decisions: [cell(audience('everyone'), 'allow'), cell(audience('participant'), 'deny'),
                cell({kind: 'group', groupId: groupA}, 'deny')]});
        expect(result(input).effectiveValue).toBe('allow');
    });

    /** Remove a personal Allow to expose the directly selected Group Deny beneath it. */
    it('applies actual specificity and direct group membership without nesting', () => {
        const decisions = [cell(audience('everyone'), 'deny'), cell(audience('profile'), 'allow'),
            cell(audience('guest'), 'deny'), cell(audience('participant'), 'allow'),
            cell({kind: 'group', groupId: groupA}, 'deny'), cell({kind: 'personal', profileId: viewer}, 'allow')];
        expect(result(facts({participant: true, directGroupIds: [groupA], decisions})).winningValue).toBe('allow');
        expect(result(facts({participant: true, directGroupIds: [groupA], decisions: decisions.slice(0, -1)})).winningValue).toBe('deny');
    });

    /** Resolve opposing direct Group cells at equal precedence and preserve the denying source identity. */
    it('denies overlapping equal-origin groups and retains the exact winning Group', () => {
        const input = facts({directGroupIds: [groupA, groupB], decisions: [cell({kind: 'group', groupId: groupA}, 'allow'),
            cell({kind: 'group', groupId: groupB}, 'deny')]});
        expect(result(input)).toMatchObject({winningValue: 'deny', winners: [{policy: {groupId: groupB}}]});
    });

    /** Preserve both effective winners but limit the attribution when only one source may be disclosed. */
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

    /** Compare UUID-equivalent owner identity against a local Deny without granting that protection to others. */
    it('protects only the actual resource owner including UUID casing', () => {
        const input = facts({ownerProfileId: viewer.toUpperCase(), decisions: [cell({kind: 'personal', profileId: viewer}, 'deny')]});
        expect(result(input)).toMatchObject({effectiveValue: 'allow', protectedOwner: true});
    });

    /** Evaluate a common pair on each host, including Survey, without requiring a business-operation binding. */
    it('evaluates common semantics at every host independently of operation bindings', () => {
        for (const type of ['packing', 'drivers', 'activity', 'event', 'survey'] as const) {
            const resource = {...facts().resource, resourceType: type};
            expect(result(facts({resource, decisions: [cell(audience('everyone'), 'allow', read, resource)]})).effectiveValue).toBe('allow');
        }
    });
});

/** Distinguish selected Event inheritance, named-source qualification and mandatory positive connection floors. */
describe('Event winner qualification and local equivalence', () => {

    /** Vary registration and accepted pairs around the same broad Event Allow to observe both qualifications. */
    it('imports broad Event winners only for actual registrants and only for the selected pair', () => {
        const source = eventSource([cell(audience('everyone'), 'allow')]);
        expect(result(facts({eventSource: source})).winningValue).toBeNull();
        expect(result(facts({eventSource: {...source, event: {...source.event, participant: true}}})).winningValue).toBe('allow');
        expect(result(facts({eventSource: {...source, acceptedPairs: []}})).winningValue).toBeNull();
    });

    /** Put the named source grant on Share so it cannot qualify an unrelated inherited Use decision. */
    it('does not qualify broad Read using a named grant on a different responsibility', () => {
        const source = eventSource([cell(audience('everyone'), 'allow'), cell({kind: 'personal', profileId: viewer}, 'allow', {...read, responsibility: 'share'})]);
        expect(result(facts({eventSource: source})).effectiveValue).toBe('unavailable');
    });

    /** Contrast a qualifying direct Group Allow with the same source losing to an Event personal Deny. */
    it('imports direct Event groups for unregistered members and never revives their losing Allow', () => {
        const source = eventSource([cell({kind: 'group', groupId: groupA}, 'allow')], {directGroupIds: [groupA]});
        expect(result(facts({eventSource: source})).effectiveValue).toBe('allow');
        const denied = eventSource([...source.event.decisions, cell({kind: 'personal', profileId: viewer}, 'deny')], {directGroupIds: [groupA]});
        expect(result(facts({eventSource: denied}))).toMatchObject({winningValue: 'deny', winners: [{policy: {kind: 'personal'}}]});
    });

    /** Give local and inherited personal cells opposite values to isolate local precedence at equal specificity. */
    it.each(['allow', 'deny'] as const)('local named %s overrides equivalent inherited opposite value', value => {
        const source = eventSource([cell({kind: 'personal', profileId: viewer}, value === 'allow' ? 'deny' : 'allow')]);
        expect(result(facts({eventSource: source, decisions: [cell({kind: 'personal', profileId: viewer}, value)]})).winningValue).toBe(value);
    });

    /** Compare equivalent Group precedence with a more specific inherited personal source. */
    it('local group Allow defeats inherited group Deny but not inherited named Deny', () => {
        const local = cell({kind: 'group', groupId: groupA}, 'allow');
        const group = eventSource([cell({kind: 'group', groupId: groupB}, 'deny')], {directGroupIds: [groupB]});
        expect(result(facts({directGroupIds: [groupA], decisions: [local], eventSource: group})).winningValue).toBe('allow');
        const named = eventSource([cell({kind: 'personal', profileId: viewer}, 'deny')]);
        expect(result(facts({directGroupIds: [groupA], decisions: [local], eventSource: named})).winningValue).toBe('deny');
    });

    /** Treat Event ownership as inherited personal authority while reserving protected ownership for the child. */
    it('Event owner is ordinary inherited named authority and cannot defeat a child named Deny', () => {
        const source = eventSource([], {ownerProfileId: viewer});
        const input = facts({eventSource: source, decisions: [cell({kind: 'personal', profileId: viewer}, 'deny')]});
        expect(result(input)).toMatchObject({winningValue: 'deny', protectedOwner: false});
        expect(result({...input, decisions: []})).toMatchObject({winningValue: 'allow', protectedOwner: false});
    });

    /** Exercise each mandatory positive Use floor alongside negative, optional and anonymous control inputs. */
    it.each(['connections.read', 'connections.manage'] as const)('mandatory positive %s Use survives local Deny without registration or acceptance', capability => {
        const pair = {capability, responsibility: 'use'} as const;
        const source = eventSource([cell(audience('everyone'), 'allow', pair)], {}, []);
        const input = facts({eventSource: source, decisions: [cell({kind: 'personal', profileId: viewer}, 'deny', pair)]});
        expect(result(input, pair)).toMatchObject({effectiveValue: 'allow', winners: [{inheritance: 'mandatoryConnection'}]});
        expect(result(input).effectiveValue).toBe('unavailable');
        expect(result(input, {...pair, responsibility: 'share'}).effectiveValue).toBe('unavailable');
        const optional = eventSource([cell({kind: 'personal', profileId: viewer}, 'deny', pair)], {}, [pair]);
        expect(result(facts({eventSource: optional, decisions: [cell(audience('everyone'), 'allow', pair)]}), pair))
            .toMatchObject({winningValue: 'allow', effectiveValue: 'allow', winners: [{origin: 'local'}]});
        const negative = eventSource([cell(audience('everyone'), 'deny', pair)], {}, []);
        expect(result(facts({eventSource: negative, decisions: [cell(audience('everyone'), 'allow', pair)]}), pair).winningValue).toBe('allow');
        const anonymous = {accountKind: 'anonymous', profileId: null} as const;
        const broad = eventSource([cell(audience('everyone'), 'allow', pair)], {recipient: anonymous}, []);
        expect(result(facts({recipient: anonymous, eventSource: broad}), pair).winningValue).toBeNull();
    });

});

/** Validate all supplied facts before Allow, keep inspection separate and redact protected winner provenance. */
describe('accurate inspection, failure and protected attribution', () => {

    /** Reject scalar Group collections on either source even when the recipient owns the resource. */
    it.each([
        ['local', 'string', 'x'], ['event', 'string', 'x'],
    ] as const)('refuses %s Group IDs supplied as a %s before owner Allow', (origin, _label, ids) => {
        const malformed = {ownerProfileId: viewer, directGroupIds: ids as unknown as readonly string[]};
        const input = facts({ownerProfileId: viewer,
            ...(origin === 'local' ? malformed : {eventSource: eventSource([], malformed)})});
        expect(evaluatePermissionFacts({resource: input.resource, recipient, context: 'ordinary', pairs: [read]},
            {status: 'complete', facts: input})).toEqual({status: 'failed', reason: 'incomplete'});
    });

    const sourceCollections = ['decisions', 'localPolicies', 'inspection decisions'] as const;
    const sourceCollectionCases = [
        ...sourceCollections.flatMap(collection => ['local', 'event'].map(origin => ({collection, origin, representation: 'empty string'}))),
        {collection: 'decisions', origin: 'local', representation: 'custom iterable'},
    ];

    /**
     * Supply non-array collections to require fail-closed validation before independent owner or audience
     * Allow.
     */
    it.each(sourceCollectionCases)('refuses $origin $collection supplied as $representation before Allow', ({collection, origin, representation}) => {
        const ownerProfileId = representation === 'empty string' ? viewer : other;
        const decisions = [cell(audience('everyone'), 'allow')];
        const base = origin === 'local' ? facts({ownerProfileId, participant: true, decisions})
            : eventSource(decisions, {ownerProfileId, participant: true}).event;
        const scope = {policy: {kind: 'personal', profileId: viewer} as const, decisions: [{...read, value: 'allow' as const}]};
        const items = collection === 'decisions' ? base.decisions : collection === 'localPolicies' ? [scope] : scope.decisions;
        const value = representation === 'empty string' ? '' : {

            /**
             * Expose the selected real fixture items through a custom iterable that deliberately is not an Array.
             * Return the items' ordinary iterator so runtime source admission must reject the collection shape despite
             * valid iterable contents.
             * This malformed input must not gain an Allow from owner or audience evidence before complete facts
             * validation.
             */
            [Symbol.iterator]: () => items[Symbol.iterator]()};
        const patch = collection === 'inspection decisions' ? {localPolicies: [{...scope, decisions: value}]} : {[collection]: value};
        const malformed = {...base, ...patch} as unknown as PermissionSourceFacts;
        const input = origin === 'local' ? malformed : facts({ownerProfileId, eventSource: {
            event: malformed as PermissionEventSourceFacts['event'], acceptedPairs: [read],
        }});
        expect(evaluatePermissionFacts({resource: input.resource, recipient, context: 'ordinary', pairs: [read],
            localPolicy: {kind: 'personal', profileId: viewer}}, {status: 'complete', facts: input}))
            .toEqual({status: 'failed', reason: 'incomplete'});
    });

    /** Reject string/Set acceptance collections instead of treating their iteration as selected inherited pairs. */
    it.each([
        ['empty string', ''], ['Set', new Set([read])],
    ] as const)('refuses accepted pairs supplied as %s before optional Event Allow', (_label, acceptedPairs) => {
        const source = eventSource([cell({kind: 'personal', profileId: viewer}, 'allow')]);
        const input = facts({eventSource: {...source, acceptedPairs: acceptedPairs as unknown as readonly PermissionPair[]}});
        expect(evaluatePermissionFacts({resource: input.resource, recipient, context: 'ordinary', pairs: [read]},
            {status: 'complete', facts: input})).toEqual({status: 'failed', reason: 'incomplete'});
    });

    /** Keep null and undefined optional inspection absence valid without manufacturing explicit local cells. */
    it('preserves both optional local inspection absence spellings', () => {
        for (const absence of [undefined, null]) {
            const patch = {ownerProfileId: viewer, localPolicies: absence} as unknown as Partial<PermissionSourceFacts>;
            for (const input of [facts(patch), facts({ownerProfileId: viewer, eventSource: eventSource([], patch)})]) {
                expect(result(input, read, {localPolicy: {kind: 'personal', profileId: viewer}}))
                    .toMatchObject({effectiveValue: 'allow', localSetting: {value: 'inherit'}});
            }
        }
    });

    /** Reject an unsupported audience even when its inspection header has no decisions; retain a valid control. */
    it.each(['local', 'event'] as const)('validates an empty %s inspection audience header before owner Allow', origin => {
        const patch = {ownerProfileId: viewer, localPolicies: [{policy: audience('unsupported' as PermissionAudience), decisions: []}]};
        const input = origin === 'local' ? facts(patch) : facts({ownerProfileId: viewer, eventSource: eventSource([], patch)});
        expect(evaluatePermissionFacts({resource: input.resource, recipient, context: 'ordinary', pairs: [read]},
            {status: 'complete', facts: input})).toEqual({status: 'failed', reason: 'incomplete'});

        const valid = {...patch, localPolicies: [{policy: audience('everyone'), decisions: []}]};
        const restored = origin === 'local' ? facts(valid) : facts({ownerProfileId: viewer, eventSource: eventSource([], valid)});
        expect(result(restored, read, {localPolicy: audience('everyone')}))
            .toMatchObject({effectiveValue: 'allow', localSetting: {value: 'inherit'}});
    });

    const personalSubjectCases = ['local', 'event'].flatMap(origin => ['decision', 'empty inspection'].flatMap(location =>
        [viewer].map(ownerProfileId => ({origin, location, ownerProfileId}))));

    /** Put an opaque personal subject in decisions or inspection to require UUID validation before Allow. */
    it.each(personalSubjectCases)('refuses opaque personal subjects in a $origin $location before independent Allow', ({origin, location, ownerProfileId}) => {
        const policy = {kind: 'personal', profileId: 'not-a-profile'} as const;
        const patch = {ownerProfileId, participant: true, decisions: [cell(audience('everyone'), 'allow'),
            ...(location === 'decision' ? [cell(policy, 'allow')] : [])],
            ...(location === 'empty inspection' ? {localPolicies: [{policy, decisions: []}]} : {})};
        const input = origin === 'local' ? facts(patch) : facts({ownerProfileId, eventSource: eventSource(patch.decisions, patch)});
        expect(evaluatePermissionFacts({resource: input.resource, recipient, context: 'ordinary', pairs: [read]},
            {status: 'complete', facts: input})).toEqual({status: 'failed', reason: 'incomplete'});
    });

    /**
     * Inspect another valid Profile's stored cell without making that personal policy applicable to the
     * recipient.
     */
    it.each(['local', 'event'] as const)('preserves another valid Profile UUID in $origin inspection without activating it', origin => {
        const policy = {kind: 'personal', profileId: 'ABCDEF12-1234-4123-8123-ABCDEF123456'} as const;
        const patch = {decisions: [cell(audience('everyone'), 'allow')],
            localPolicies: [{policy, decisions: [{...read, value: 'deny' as const}]}]};
        const input = origin === 'local' ? facts(patch) : eventSource(patch.decisions, patch).event;
        expect(result(input, read, {localPolicy: {kind: 'personal', profileId: policy.profileId.toLowerCase()}}))
            .toMatchObject({effectiveValue: 'allow', localSetting: {value: 'deny'}});
    });

    /** Cross the load-envelope type boundary to reject unsupported success tags for owners and other recipients. */
    it.each(['success', undefined])('refuses unsupported source success status: %s', status => {
        for (const ownerProfileId of [viewer, other]) {
            const input = facts({ownerProfileId, decisions: [cell(audience('everyone'), 'allow')]});
            const load = {status, facts: input} as unknown as PermissionSourceLoad;
            expect(evaluatePermissionFacts({resource: input.resource, recipient, context: 'ordinary', pairs: [read]}, load))
                .toEqual({status: 'failed', reason: 'incomplete'});
        }
    });

    /** Distinguish the supported null Event absence from false and undefined runtime associations. */
    it.each([false, undefined])('refuses a malformed absent Event association: %s', source => {
        for (const ownerProfileId of [viewer, other]) {
            const input = facts({ownerProfileId, decisions: [cell(audience('everyone'), 'allow')],
                eventSource: source as unknown as PermissionSourceFacts['eventSource']});
            expect(evaluatePermissionFacts({resource: input.resource, recipient, context: 'ordinary', pairs: [read]},
                {status: 'complete', facts: input})).toEqual({status: 'failed', reason: 'incomplete'});
        }
    });

    /** Keep valid no-Event facts usable and propagate each supplied declared source-failure reason unchanged. */
    it('preserves valid null Event absence and declared failed-load reasons', () => {
        const input = facts({decisions: [cell(audience('everyone'), 'allow')], eventSource: null});
        expect(result(input).effectiveValue).toBe('allow');
        for (const reason of ['incomplete', 'unavailable'] as const) {
            expect(evaluatePermissionFacts({resource: input.resource, recipient, context: 'ordinary', pairs: [read]},
                {status: 'failed', resource: input.resource, reason})).toEqual({status: 'failed', reason});
        }
    });

    /** Corrupt source identity, membership, header or duplicate-cell data before independent Allow controls. */
    it.each(['local', 'event'] as const)('refuses malformed %s source scalars before owner or audience Allow', origin => {
        for (const ownerProfileId of [viewer]) {
            const base = origin === 'local' ? facts({ownerProfileId, participant: true,
                decisions: [cell(audience('participant'), 'allow')]})
                : eventSource([cell(audience('participant'), 'allow')], {ownerProfileId, participant: true}).event;
            const duplicate = cell(audience('everyone'), 'deny', read, base.resource);
            for (const patch of [{resource: {...base.resource, resourceId: ''}},
                {participant: 'invalid'}, {personalHeaderExists: 'invalid'}, {decisions: [duplicate, duplicate]}]) {
                const malformed = {...base, ...patch} as unknown as PermissionSourceFacts;
                const input = origin === 'local' ? malformed : facts({eventSource: {
                    event: malformed as PermissionEventSourceFacts['event'], acceptedPairs: [read],
                }});
                expect(evaluatePermissionFacts({resource: input.resource, recipient, context: 'ordinary', pairs: [read]},
                    {status: 'complete', facts: input})).toEqual({status: 'failed', reason: 'incomplete'});
            }
        }
    });

    /** Reject empty, null and coercible-object Group identities instead of accepting textual substitutes. */
    it.each(['local', 'event'] as const)('refuses invalid selected %s Group IDs before an owner Allow', origin => {
        for (const id of ['', null, {

            /**
             * Return a valid Group identifier when this deliberately nonprimitive identity is coerced to text.
             * The fixture tests that runtime validation rejects the original object rather than accepting its
             * convincing string representation.
             * No Group membership or lookup is supplied by this conversion method.
             */
            toString: () => groupA}]) {
            const invalid = {directGroupIds: [id as unknown as string]};
            const input = facts({ownerProfileId: viewer,
                ...(origin === 'local' ? invalid : {eventSource: eventSource([], invalid)})});
            expect(evaluatePermissionFacts({resource: input.resource, recipient, context: 'ordinary', pairs: [read]},
                {status: 'complete', facts: input})).toEqual({status: 'failed', reason: 'incomplete'});
        }
    });

    /** Repeat one logical Group UUID in membership while assigning distinct pairs to its case variants. */
    it.each(['local', 'event'] as const)('accepts repeated %s logical Group UUIDs with different casing', origin => {
        const lower = 'abcdef12-1234-4123-8123-abcdef123456';
        const upper = lower.toUpperCase();
        const share = {...read, responsibility: 'share'} as const;
        const decisions = [cell({kind: 'group', groupId: lower}, 'allow'), cell({kind: 'group', groupId: upper}, 'allow', share)];
        const source = {directGroupIds: [lower, upper], decisions};
        const input = facts(origin === 'local' ? source : {eventSource: eventSource(decisions, source, [read, share])});
        const evaluated = evaluatePermissionFacts({resource: input.resource, recipient, context: 'ordinary', pairs: [read, share]},
            {status: 'complete', facts: input});
        expect(evaluated).toMatchObject({status: 'complete', results: [{effectiveValue: 'allow'}, {effectiveValue: 'allow'}]});
    });

    /** Allow repeated membership references for each supplied nonempty identity without duplicating its winner. */
    it('accepts harmless repeated UUID and opaque Group IDs without inventing distinct membership', () => {
        for (const id of [groupA, 'opaque:Case', ' ']) {
            expect(result(facts({directGroupIds: [id, id], decisions: [cell({kind: 'group', groupId: id}, 'allow')]})))
                .toMatchObject({effectiveValue: 'allow', winners: [{policy: {kind: 'group', groupId: id}}]});
        }
    });

    /** Mutate an unrequested cell between public calls so prior validation cannot authorize corrupted facts. */
    it('revalidates the same caller-owned facts on later public calls, including unrequested corruption', () => {
        const decisions = [cell(audience('everyone'), 'allow')];
        const input = facts({decisions});
        expect(result(input).effectiveValue).toBe('allow');

        // Mutation between invocations must never hit an earlier validation or
        // winner cache, even when the newly malformed cell was not requested.
        decisions.push({...cell(audience('profile'), 'allow', {...read, responsibility: 'share'}),
            value: 'invalid' as 'allow'});
        expect(evaluatePermissionFacts({resource: input.resource, recipient, pairs: [read], context: 'ordinary'},
            {status: 'complete', facts: input})).toEqual({status: 'failed', reason: 'incomplete'});
    });

    /**
     * Follow a valid pair with a coercible responsibility object to expose validation reuse across runtime
     * types.
     */
    it('does not let a cached valid pair admit a nonprimitive runtime responsibility with the same text', () => {
        const malformed = {...cell(audience('profile'), 'allow'),
            responsibility: {

                /**
                 * Return the valid responsibility text use from a deliberately nonprimitive responsibility object.
                 * This adversarial value must not reuse a cached primitive pair's admission merely because textual
                 * coercion matches.
                 * The production evaluator still owns complete facts validation and the expected incomplete failure.
                 */
                toString: () => 'use'} as unknown as PermissionPair['responsibility']};
        const input = facts({decisions: [cell(audience('everyone'), 'allow'), malformed]});
        expect(evaluatePermissionFacts({resource: input.resource, recipient, pairs: [read], context: 'ordinary'},
            {status: 'complete', facts: input})).toEqual({status: 'failed', reason: 'incomplete'});
    });

    /**
     * Reuse one Event source across four child inputs, then probe child-specific results and provenance
     * isolation.
     */
    it('shares Event evaluation without sharing child selection, local precedence or inspected policy', () => {
        const source = eventSource([cell({kind: 'group', groupId: groupA}, 'allow')], {directGroupIds: [groupA]});
        const accepted = facts({eventSource: source});
        const unselected = facts({eventSource: {...source, acceptedPairs: []}});
        const denied = facts({eventSource: source, directGroupIds: [groupB],
            decisions: [cell({kind: 'group', groupId: groupB}, 'deny')]});
        const inputs = [accepted, unselected, denied, accepted];
        const results = evaluatePermissionFactsBatch(inputs.map((input, index) => ({
            request: {resource: input.resource, recipient, context: 'access', pairs: [read],
                localPolicy: index === 2 ? {kind: 'group', groupId: groupB} : {kind: 'personal', profileId: viewer}},
            load: {status: 'complete', facts: input},
        })));
        expect(results.map(evaluation => evaluation.status === 'complete' ? evaluation.results[0]!.winningValue : 'failed'))
            .toEqual(['allow', null, 'deny', 'allow']);
        expect(results[2]).toMatchObject({results: [{localSetting: {policy: {kind: 'group', groupId: groupB}, value: 'deny'},
            winners: [{origin: 'local', policy: {groupId: groupB}}]}]});
        expect(results[3]).toMatchObject({results: [{localSetting: {policy: {kind: 'personal', profileId: viewer}, value: 'inherit'},
            winners: [{origin: 'event', policy: {groupId: groupA}}]}]});
        const first = results[0]!;
        if (first.status !== 'complete') throw new Error('Expected complete first child');

        // A consumer cannot mutate the first result's shared derived provenance
        // and thereby change another child's source attribution.
        Reflect.set(first.results[0]!.winners[0]!.policy, 'groupId', groupB);
        expect(results[3]).toMatchObject({results: [{winners: [{policy: {groupId: groupA}}]}]});
    });

    /** Corrupt an unrequested Event cell so child ownership or deselection cannot bypass source validation. */
    it('keeps a malformed shared Event incomplete for every child including owners and unselected inheritance', () => {
        const malformed = {...cell(audience('everyone'), 'allow', {...read, responsibility: 'share'}), value: 'invalid' as 'allow'};
        const source = eventSource([cell(audience('everyone'), 'allow'), malformed]);
        const inputs = [facts({eventSource: source}), facts({eventSource: {...source, acceptedPairs: []}, ownerProfileId: viewer}),
            facts({eventSource: source, decisions: [cell(audience('everyone'), 'allow')]})];
        const results = evaluatePermissionFactsBatch(inputs.map(input => ({request: {
            resource: input.resource, recipient, pairs: [read], context: 'ordinary'}, load: {status: 'complete', facts: input}})));
        expect(results).toEqual(inputs.map(() => ({status: 'failed', reason: 'incomplete'})));
    });

    /**
     * Interleave healthy facts with null and a throwing accessor, then repeat healthy input after both
     * failures.
     */
    it('contains malformed source access without disrupting later reuse of healthy batch facts', () => {
        const healthy = facts({decisions: [cell(audience('everyone'), 'allow')]});
        const unreadable = {...facts(),

            /**
             * Throw while the evaluator reads this controlled source association.
             * The accessor supplies no Event facts; it witnesses containment of malformed runtime property access
             * and must not prevent later healthy inputs in the same batch from being evaluated.
             */
            get eventSource(): PermissionSourceFacts['eventSource'] {
                throw new Error('Malformed runtime source access');
            },
        };
        const inputs = [healthy, null as unknown as PermissionSourceFacts, unreadable, healthy];
        const request = {resource: healthy.resource, recipient, context: 'ordinary' as const, pairs: [read]};
        const results = evaluatePermissionFactsBatch(inputs.map(input => ({request, load: {status: 'complete', facts: input}})));
        expect(results).toMatchObject([
            {status: 'complete', results: [{effectiveValue: 'allow'}]}, {status: 'failed', reason: 'incomplete'},
            {status: 'failed', reason: 'incomplete'}, {status: 'complete', results: [{effectiveValue: 'allow'}]},
        ]);
        expect(evaluatePermissionFacts(request, {status: 'complete', facts: unreadable}))
            .toEqual({status: 'failed', reason: 'incomplete'});
    });

    /**
     * Resolve two pairs with different winning Group sets while selecting a case-equivalent inspection
     * identity.
     */
    it('preserves every equal-origin group winner, UUID case and inspection independently of request masks', () => {
        const groups = Array.from({length: 4}, (_, index) => `abcdef00-0000-4000-8000-${String(index + 10).padStart(12, '0')}`);
        const share = {...read, responsibility: 'share'} as const;
        const decisions = groups.flatMap((groupId, index) => [cell({kind: 'group', groupId}, index < 2 ? 'allow' : 'deny'),
            cell({kind: 'group', groupId}, 'allow', share)]);
        const input = facts({directGroupIds: groups.map(id => id.toUpperCase()), decisions});
        const evaluation = evaluatePermissionFacts({resource: input.resource, recipient, context: 'access', pairs: [read, share],
            localPolicy: {kind: 'group', groupId: groups[3]!.toUpperCase()}}, {status: 'complete', facts: input});
        expect(evaluation).toMatchObject({status: 'complete', results: [
            {...read, winningValue: 'deny', localSetting: {value: 'deny'}, winners: [
                {policy: {groupId: groups[2]}}, {policy: {groupId: groups[3]}},
            ]}, {...share, winningValue: 'allow', localSetting: {value: 'allow'}},
        ]});
        if (evaluation.status !== 'complete') throw new Error('Expected complete grouped evaluation');
        expect(evaluation.results[0]!.winners.map(source => source.policy)).toEqual([
            {kind: 'group', groupId: groups[2]}, {kind: 'group', groupId: groups[3]},
        ]);
        expect(evaluation.results[1]!.winners.map(source => source.policy)).toEqual(groups.map(groupId => ({kind: 'group', groupId})));
        expect(explainPermissionResult(evaluation.results[0]!)).toMatchObject({attribution: {status: 'limited'}});
    });

    /**
     * Give case-distinct opaque Groups the same pair to require exact membership, inspection and winner
     * identity.
     */
    it.each(['allow', 'deny'] as const)('keeps distinct opaque group IDs exact when their same-pair values are allow and %s', lowerValue => {
        const upper = 'opaque:Case';
        const lower = 'opaque:case';
        const input = facts({directGroupIds: [upper, lower], decisions: [
            cell({kind: 'group', groupId: upper}, 'allow'), cell({kind: 'group', groupId: lower}, lowerValue),
        ]});
        const evaluated = result(input, read, {localPolicy: {kind: 'group', groupId: upper}});
        expect(evaluated).toMatchObject({winningValue: lowerValue, localSetting: {value: 'allow'}});
        expect(evaluated.winners.map(source => source.policy)).toEqual(lowerValue === 'allow'
            ? [{kind: 'group', groupId: upper}, {kind: 'group', groupId: lower}]
            : [{kind: 'group', groupId: lower}]);
    });

    /** Reject duplicate cells for one logical Group, whether exact opaque text or case-varied UUID. */
    it.each([
        ['opaque:Case', 'opaque:Case'], ['abcdef12-1234-4123-8123-abcdef123456', 'ABCDEF12-1234-4123-8123-ABCDEF123456'],
    ])('still refuses duplicate cells for the same opaque or UUID group identity: %s / %s', (first, second) => {
        const input = facts({directGroupIds: [first, second], decisions: [
            cell({kind: 'group', groupId: first}, 'allow'), cell({kind: 'group', groupId: second}, 'allow'),
        ]});
        expect(evaluatePermissionFacts({resource: input.resource, recipient, context: 'ordinary', pairs: [read]},
            {status: 'complete', facts: input})).toEqual({status: 'failed', reason: 'incomplete'});
    });

    /** Select a UUID-equivalent inspection header without turning its stored Allow into effective authority. */
    it.each(['personal', 'group'] as const)('matches inspected %s policy UUID casing without activating its decisions', kind => {
        const policyId = 'abcdef12-1234-4123-8123-abcdef123456';
        const policy: PermissionPolicyTarget = kind === 'personal' ? {kind, profileId: policyId} : {kind, groupId: policyId};
        const selected: PermissionPolicyTarget = kind === 'personal'
            ? {kind, profileId: policyId.toUpperCase()} : {kind, groupId: policyId.toUpperCase()};
        const input = facts({localPolicies: [{policy, decisions: [{...read, value: 'allow'}]}]});
        expect(result(input, read, {localPolicy: selected})).toMatchObject({
            localSetting: {policy: selected, value: 'allow'}, effectiveValue: 'unavailable'});
    });

    /** Inspect the recipient's absent local personal cell while an Event owner source supplies effective Allow. */
    it('distinguishes explicit selected local Inherit from an inherited effective Allow', () => {
        const input = facts({eventSource: eventSource([], {ownerProfileId: viewer})});
        expect(result(input, read, {localPolicy: {kind: 'personal', profileId: viewer}})).toMatchObject({
            localSetting: {policy: {kind: 'personal', profileId: viewer}, value: 'inherit'}, effectiveValue: 'allow'});
    });

    /**
     * Request another personal policy without inspection evidence and require incomplete instead of invented
     * Inherit.
     */
    it('does not invent Inherit for an unrelated local policy that was never loaded', () => {
        const input = facts();
        expect(evaluatePermissionFacts({resource: input.resource, recipient, pairs: [read], context: 'access',
            localPolicy: {kind: 'personal', profileId: other}}, {status: 'complete', facts: input})).toEqual({status: 'failed', reason: 'incomplete'});
    });

    /** Compare protected attribution with explicit synchronous source disclosure for the same effective result. */
    it('withholds hidden group identities while preserving the exact effective result', () => {
        const resolved = result(facts({directGroupIds: [groupA], decisions: [cell({kind: 'group', groupId: groupA}, 'allow')]}));
        const limited = explainPermissionResult(resolved);
        expect(limited).toEqual({...read, effectiveValue: 'allow', attribution: {status: 'limited'}});
        expect(JSON.stringify(limited)).not.toContain(groupA);
        expect(explainPermissionResult(resolved, () => true)).toMatchObject({attribution: {status: 'visible', sources: [{policy: {groupId: groupA}}]}});
    });

    /** Cross the disclosure callback type boundary with truthy nonboolean and asynchronous approvals. */
    it.each([
        {name: 'an object',

            /**
             * Return a truthy object instead of the synchronous boolean true required for source disclosure.
             * The object deliberately resembles an approval while violating the runtime callback contract.
             * The case requires protected Group attribution to remain limited without changing the effective permission
             * result.
             */
            check: () => ({admitted: true})},
        {name: 'an asynchronous approval',

            /**
             * Resolve asynchronously to true instead of returning synchronous boolean approval.
             * This deliberately invalid disclosure callback must not expose a protected source while its promise is
             * truthy.
             * The evaluator's attribution boundary remains under test, independently of the already determined effective
             * result.
             */
            check: async () => true},
        {name: 'a rejected asynchronous check',

            /**
             * Reject an asynchronous disclosure check with a controlled diagnostic error.
             * This invalid callback exercises safe limited attribution and handling of its rejected promise.
             * The case yields to queued reactions after asserting that no protected Group identity escaped.
             */
            check: async () => { throw new Error('Disclosure check failed'); }},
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
