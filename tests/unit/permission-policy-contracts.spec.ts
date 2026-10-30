import {describe, expect, expectTypeOf, it} from 'vitest';
import {getPermissionCapabilities, getPermissionCapability, getPermissionOperation, isPermissionCapabilityApplicable,
    getPermissionManagementResponsibility} from '../../src/backend/modules/permissions/catalogue';
import {PERMISSION_AUDIENCES, PERMISSION_LOCAL_VALUES, PERMISSION_RESPONSIBILITIES} from '../../src/backend/modules/permissions/values';
import {createPermissionCreationDefaults, createPermissionInheritanceDefaults} from '../../src/backend/modules/permissions/defaults';
import {applyPermissionPolicyPatch, getPermissionTaskPreset, preparePermissionBulkChange,
    preparePermissionTaskPreset} from '../../src/backend/modules/permissions/presets';
import {ENTITIES} from '../../src/backend/modules/lib/util';
import type {PermissionCapabilityId, PermissionEffectiveValue, PermissionEvaluationRequest, PermissionEvaluationResult, PermissionLocalValue,
    PermissionOperationAvailability, PermissionPair, PermissionPairResult, PermissionPolicyTarget, PermissionResourceType,
    PermissionRecipient, PermissionSourceLoad} from '../../src/types/PermissionPolicyTypes';
import type {PermissionCell, PermissionListPlanResourceType, PermissionPolicyDraft, PermissionTaskPresetId} from '../../src/types/PermissionDraftTypes';
import type {EntityType} from '../../src/types/UtilTypes';
import {createPermissionPolicyFixture, expectedCommonPermissionCapabilities, expectedPermissionPresets,
    expectedProfileCreationAllows, expectedUnselectedCreationUses,
    settledPermissionResourceTypes} from '../factories/permissionPolicyFactory';

const presetIds = ['basic-reading', 'self-contribution', 'own-item-authoring', 'assignment-coordination'] as const;

/** Compare actual scalar tuples without depending on catalogue or presentation ordering. */
function pairKey(pair: PermissionPair): string {
    return `${pair.capability}:${pair.responsibility}`;
}

/** Read the explicit draft value only; this helper does not calculate an effective permission. */
function explicitCell(draft: PermissionPolicyDraft, capability: PermissionCapabilityId,
    responsibility: PermissionPair['responsibility'] = 'use'): PermissionCell | undefined {
    return draft.cells.find(cell => cell.capability === capability && cell.responsibility === responsibility);
}

describe('finite permission catalogue contracts', () => {
    it('uses the application-wide host identity contract for reusable permissions', () => {
        expectTypeOf<PermissionResourceType>().toEqualTypeOf<EntityType>();
    });

    it('keeps the four independent responsibilities and three local values explicit', () => {
        expect(PERMISSION_RESPONSIBILITIES).toEqual(['use', 'share', 'appoint', 'pass']);
        expect(PERMISSION_LOCAL_VALUES).toEqual(['inherit', 'allow', 'deny']);
        expect(PERMISSION_AUDIENCES).toEqual(['everyone', 'profile', 'guest', 'fullAccount', 'participant']);
    });

    it.each([
        ['use', 'share'], ['share', 'appoint'], ['appoint', 'pass'], ['pass', 'pass'],
    ] as const)('requires %s changes to use matching %s management', (responsibility, management) => {
        expect(getPermissionManagementResponsibility(responsibility)).toBe(management);
    });

    it('distinguishes explicit local settings, unavailable effective results and failed source loading in public types', () => {
        expectTypeOf<PermissionEvaluationRequest['localPolicy']>().toEqualTypeOf<PermissionPolicyTarget | undefined>();
        expectTypeOf<PermissionPairResult['localSetting']>().toEqualTypeOf<{
            readonly policy: PermissionPolicyTarget;
            readonly value: PermissionLocalValue;
        } | null>();
        expectTypeOf<PermissionPairResult>().not.toHaveProperty('localValue');
        expectTypeOf<PermissionEffectiveValue>().toEqualTypeOf<'allow' | 'unavailable'>();
        expectTypeOf<PermissionPairResult['winningValue']>().toEqualTypeOf<'allow' | 'deny' | null>();
        expectTypeOf<PermissionOperationAvailability>().not.toHaveProperty('effectiveValue');
        expectTypeOf<PermissionPairResult>().not.toHaveProperty('available');
        expectTypeOf<Extract<PermissionSourceLoad, {status: 'failed'}>>().not.toHaveProperty('facts');
        expectTypeOf<Extract<PermissionEvaluationResult, {status: 'failed'}>>().not.toHaveProperty('results');
        expectTypeOf<Extract<PermissionRecipient, {accountKind: 'anonymous'}>['profileId']>().toEqualTypeOf<null>();
        expectTypeOf<Exclude<PermissionRecipient, {accountKind: 'anonymous'}>['profileId']>().toEqualTypeOf<string>();
    });

    it.each(Object.values(ENTITIES))('keeps shared policy identities valid at %s independently of host operations', resourceType => {
        const capabilities = getPermissionCapabilities(resourceType);
        expect(capabilities.filter(capability => getPermissionCapability(capability).owner === 'common').sort())
            .toEqual([...expectedCommonPermissionCapabilities].sort());
        expect(new Set(capabilities).size).toBe(capabilities.length);
        for (const capability of capabilities) {
            expect(isPermissionCapabilityApplicable(resourceType, capability)).toBe(true);
            expect(getPermissionCapability(capability)).toBeDefined();
        }
    });

    it('interprets valid Event shared rights without inventing Event item or self-assignment operations', () => {
        for (const capability of ['items.add', 'items.own.manage', 'self.contribute'] as const) {
            expect(isPermissionCapabilityApplicable('event', capability)).toBe(true);
            expect(getPermissionOperation('event', capability)).toBeNull();
        }
        for (const capability of ['drivers.assignments.ownOffers.manage', 'activity.assignments.own.manage',
            'activity.sharedText.manage', 'activity.slots.order'] as const) {
            expect(isPermissionCapabilityApplicable('event', capability)).toBe(false);
            expect(getPermissionOperation('event', capability)).toBeNull();
        }
    });

    it('keeps Activity-only information and assignment operations out of list modules', () => {
        for (const resourceType of ['packing', 'drivers'] as const) {
            expect(isPermissionCapabilityApplicable(resourceType, 'activity.sharedText.read')).toBe(false);
            expect(isPermissionCapabilityApplicable(resourceType, 'activity.assignments.ownSlots.manage')).toBe(false);
        }
        expect(isPermissionCapabilityApplicable('activity', 'self.contribute')).toBe(true);
        expect(getPermissionOperation('activity', 'self.contribute')).toBeNull();
        expect(getPermissionOperation('activity', 'activity.assignments.own.manage')).not.toBeNull();
        expect(isPermissionCapabilityApplicable('packing', 'drivers.assignments.ownOffers.manage')).toBe(false);
    });

    it('keeps capacity and ordering module-specific rather than making similarly named actions equivalent', () => {
        for (const [resourceType, capacity, order] of [
            ['packing', 'packing.items.capacity', 'packing.items.order'],
            ['drivers', 'drivers.items.capacity', 'drivers.items.order'],
            ['activity', 'activity.slots.capacity', 'activity.slots.order'],
        ] as const) {
            expect(getPermissionCapability(capacity).owner).toBe(resourceType);
            expect(getPermissionCapability(order).owner).toBe(resourceType);
            for (const other of Object.values(ENTITIES)) {
                expect(isPermissionCapabilityApplicable(other, capacity)).toBe(other === resourceType);
                expect(isPermissionCapabilityApplicable(other, order)).toBe(other === resourceType);
            }
        }
        expect(getPermissionOperation('packing', 'items.own.manage')?.requiredRelationship).toBe('itemOwner');
        expect(getPermissionOperation('drivers', 'drivers.assignments.ownOffers.manage')?.requiredRelationship).toBe('offerOwner');
        expect(getPermissionOperation('activity', 'activity.assignments.ownSlots.manage')?.requiredRelationship).toBe('slotOwner');
    });

    it('rejects unknown and prototype property names instead of accepting record-generated capabilities', () => {
        expect(() => getPermissionCapability('activity.role.123.read' as PermissionCapabilityId)).toThrow(RangeError);
        expect(() => getPermissionCapability('toString' as PermissionCapabilityId)).toThrow(RangeError);
    });

    it.each(['event.deadline.edit', 'event.registrationPolicy.edit', 'event.dietaryPolicy.manage', 'event.finance.manage'])(
        'does not publish the unapproved independent split %s as a policy capability', capability => {
            expect(() => getPermissionCapability(capability as PermissionCapabilityId)).toThrow(RangeError);
            expect(() => getPermissionOperation('event', capability as PermissionCapabilityId)).toThrow(RangeError);
        });

    it('keeps generic Survey validity separate from finite approved creation recipes and invalid runtime input', () => {
        expect([...getPermissionCapabilities('survey')].sort()).toEqual([...expectedCommonPermissionCapabilities].sort());
        expect(isPermissionCapabilityApplicable('survey', 'items.own.manage')).toBe(true);
        expect(isPermissionCapabilityApplicable('survey', 'activity.sharedText.read')).toBe(false);
        expect(getPermissionOperation('survey', 'items.own.manage')).toBeNull();
        expect(() => getPermissionCapabilities('unknown-host' as PermissionResourceType)).toThrow(RangeError);
        expect(() => createPermissionCreationDefaults('survey')).toThrow(RangeError);
        expect(() => getPermissionManagementResponsibility('owner' as PermissionPair['responsibility'])).toThrow(RangeError);
    });

    it('protects published nested catalogue metadata from caller mutation', () => {
        const definition = getPermissionCapability('resource.description.edit');
        const operation = getPermissionOperation('packing', 'resource.description.edit')!;
        expect(Reflect.set(definition, 'label', 'Changed by a caller')).toBe(false);
        expect(Reflect.set(definition.operations, '0', {...operation, resourceType: 'event'})).toBe(false);
        expect(Reflect.set(operation, 'resourceType', 'survey')).toBe(false);
        expect(Reflect.set(operation.contexts, '0', 'initialClaim')).toBe(false);
        expect(Reflect.set(operation.requiredReads[0]!, 'context', 'initialClaim')).toBe(false);
        expect(Reflect.set(operation.requiredReads[0]!.capabilities, '0', 'participants.read')).toBe(false);
        expect(getPermissionOperation('packing', 'resource.description.edit')?.requiredReads).toEqual([
            {context: 'ordinary', capabilities: ['resource.read', 'description.read']},
        ]);
    });
});

describe('information projection and independent reading contexts', () => {
    it.each([
        ['description.read', 'description'], ['activity.sharedText.read', 'activitySharedText'],
    ] as const)('keeps %s readable in an already admitted own-record context without granting ordinary entry', (id, projection) => {
        const definition = getPermissionCapability(id);
        const operation = getPermissionOperation('activity', id)!;
        expect(definition.kind).toBe('information');
        expect(operation.informationProjection).toBe(projection);
        expect(operation.contexts).toEqual(expect.arrayContaining(['ordinary', 'sourceInspection', 'retainedOwn']));
        expect(operation.contexts).not.toContain('initialClaim');
        expect(operation.requiredReads).toContainEqual({context: 'ordinary', capabilities: ['resource.read']});
        expect(operation.requiredReads.some(requirement => requirement.context === 'retainedOwn')).toBe(false);
    });

    it('requires the information being edited and resource Read for ordinary description/shared-text authoring', () => {
        expect(getPermissionOperation('packing', 'resource.description.edit')?.requiredReads).toContainEqual({
            context: 'ordinary', capabilities: ['resource.read', 'description.read'],
        });
        for (const capability of ['activity.sharedText.manage', 'activity.sharedText.edit'] as const) {
            expect(getPermissionOperation('activity', capability)?.requiredReads).toContainEqual({
                context: 'ordinary', capabilities: ['resource.read', 'activity.sharedText.read'],
            });
        }
    });

    it('keeps connection inspection and management separate from ordinary content Read', () => {
        expect(getPermissionOperation('event', 'connections.read')?.contexts).toEqual(['connection']);
        expect(getPermissionOperation('event', 'connections.read')?.informationProjection).toBe('connections');
        expect(getPermissionOperation('event', 'connections.read')?.requiredReads).toEqual([]);
        expect(getPermissionOperation('event', 'connections.manage')?.requiredReads).toEqual([
            {context: 'connection', capabilities: ['connections.read']},
        ]);
    });

    it('separates Event information outputs and preserves Event-specific participant export prerequisites', () => {
        expect(getPermissionOperation('event', 'event.attendance.read')?.informationProjection).toBe('eventAttendance');
        expect(getPermissionOperation('event', 'event.contacts.read')?.informationProjection).toBe('eventContacts');
        expect(getPermissionOperation('event', 'event.dietary.read')?.informationProjection).toBe('eventDietary');
        expect(getPermissionOperation('packing', 'participants.read')?.informationProjection).toBe('participants');
        expect(getPermissionOperation('event', 'resource.export')?.requiredReads).toContainEqual({
            context: 'ordinary', capabilities: ['participants.read'],
        });
        expect(getPermissionOperation('activity', 'resource.export')?.requiredReads).toEqual([
            {context: 'ordinary', capabilities: ['resource.read']},
        ]);
        expect(isPermissionCapabilityApplicable('packing', 'resource.export')).toBe(true);
        expect(getPermissionOperation('packing', 'resource.export')).toBeNull();
    });

    it.each(['event.attendance.read', 'event.contacts.read', 'event.dietary.read'] as const)(
        'keeps embedded %s independent of Event page entry and guaranteed own-record reading', capability => {
            const operation = getPermissionOperation('event', capability)!;
            expect(operation.contexts).toContain('sourceInspection');
            expect(operation.requiredReads.filter(requirement => requirement.context === 'sourceInspection')).toEqual([]);
            expect(operation.requiredReads).toContainEqual({context: 'ordinary', capabilities: ['resource.read']});
            expect(operation.contexts).not.toContain('retainedOwn');
            // Retained own logistics/dietary facts use the independently admitted source
            // relationship. Broad Event information permissions cannot gate that own output.
            expect(operation.contexts).not.toContain('access');
            expect(operation.contexts).not.toContain('initialClaim');
        });
});

describe('approved local creation defaults', () => {
    it.each(settledPermissionResourceTypes)('covers settled %s starters and exposes unselected semantic-only Use separately', resourceType => {
        const result = createPermissionCreationDefaults(resourceType);
        expect(result.completeness).toBe('partial');
        expect(result.unresolved).toEqual(expectedUnselectedCreationUses[resourceType]
            .map(capability => ({capability, responsibility: 'use'})));
        expect(result.policies.map(policy => policy.target)).toEqual(PERMISSION_AUDIENCES.map(audience => ({kind: 'audience', audience})));

        // Coverage is independent from positive starters: an intentional Inherit must remain
        // distinguishable from a valid shared identity without a selected host Use starter.
        const expectedPairs = getPermissionCapabilities(resourceType).flatMap(capability =>
            PERMISSION_RESPONSIBILITIES.filter(responsibility => responsibility !== 'use'
                || !expectedUnselectedCreationUses[resourceType].includes(capability))
                .map(responsibility => pairKey({capability, responsibility})));
        for (const policy of result.policies) {
            expect(policy.resourceType).toBe(resourceType);
            expect(policy.cells.map(pairKey).sort()).toEqual([...expectedPairs].sort());
            for (const capability of getPermissionCapabilities(resourceType)) {
                if (getPermissionOperation(resourceType, capability)) expect(explicitCell(policy, capability)).toBeDefined();
            }
        }
    });

    it.each(settledPermissionResourceTypes)('uses exactly the approved ordinary Allows on %s', resourceType => {
        const result = createPermissionCreationDefaults(resourceType);
        for (const policy of result.policies) {
            if (policy.target.kind !== 'audience') throw new Error('A creation initializer must select an audience.');
            const expected = policy.target.audience === 'profile' ? expectedProfileCreationAllows[resourceType]
                : policy.target.audience === 'everyone' ? ['description.read'] : [];
            const allowed = policy.cells.filter(cell => cell.value === 'allow');
            expect(allowed.map(cell => cell.capability).sort()).toEqual([...expected].sort());
            expect(allowed.every(cell => cell.responsibility === 'use')).toBe(true);
            expect(policy.cells.some(cell => cell.value === 'deny')).toBe(false);
        }
    });

    it.each(settledPermissionResourceTypes)('leaves management, header and local connection starters Inherit on %s', resourceType => {
        for (const policy of createPermissionCreationDefaults(resourceType).policies) {
            expect(policy.cells.filter(cell => cell.responsibility !== 'use').every(cell => cell.value === 'inherit')).toBe(true);
            for (const capability of ['resource.header.edit', 'connections.read', 'connections.manage'] as const) {
                expect(explicitCell(policy, capability)?.value).toBe('inherit');
            }
        }
    });

    it('keeps unselected Event defaults partial instead of inventing empty complete policies', () => {
        const result = createPermissionCreationDefaults('event');
        expect(result.completeness).toBe('partial');
        expect(result.unresolved).toEqual(expect.arrayContaining([{capability: 'resource.read', responsibility: 'use'}]));
        for (const policy of result.policies) {
            expect(policy.cells).toHaveLength(3);
            expect(policy.cells.map(cell => cell.capability).sort()).toEqual(['connections.manage', 'connections.read', 'resource.header.edit']);
            expect(policy.cells.every(cell => cell.responsibility === 'use' && cell.value === 'inherit')).toBe(true);
            expect(explicitCell(policy, 'resource.read')).toBeUndefined();
        }
    });

    it('returns fresh starter policy/target/cell values for independent creation and retry drafts', () => {
        const first = createPermissionCreationDefaults('packing');
        const profile = first.policies.find(policy => policy.target.kind === 'audience' && policy.target.audience === 'profile')!;
        const read = explicitCell(profile, 'resource.read')!;
        // Even an untyped editor which mutates its local starter cannot alter the next
        // creation/recovery input or the static catalogue shared by another request.
        expect(Reflect.set(read, 'value', 'deny')).toBe(true);
        expect(Reflect.set(profile.target, 'audience', 'guest')).toBe(true);
        const second = createPermissionCreationDefaults('packing');
        const next = second.policies.find(policy => policy.target.kind === 'audience' && policy.target.audience === 'profile')!;
        expect(explicitCell(next, 'resource.read')?.value).toBe('allow');
        expect(next).not.toBe(profile);
        expect(explicitCell(next, 'resource.read')).not.toBe(read);
    });
});

describe('enabled finite new-association inheritance defaults', () => {
    it.each(settledPermissionResourceTypes)('accepts exact current shared Event sources on %s without module proxies', resourceType => {
        const defaults = createPermissionInheritanceDefaults(resourceType);
        const mandatory = [{capability: 'connections.read', responsibility: 'use'},
            {capability: 'connections.manage', responsibility: 'use'}] as const;
        const mandatoryKeys = mandatory.map(pairKey);
        // This oracle is authored from the finite shared contract and independent
        // responsibility choices, not the production catalogue or initializer recipe.
        const expected = expectedCommonPermissionCapabilities.flatMap(capability =>
            (['use', 'share', 'appoint', 'pass'] as const).map(responsibility => ({capability, responsibility})))
            .filter(pair => !mandatoryKeys.includes(pairKey(pair)));

        expect(defaults.resourceType).toBe(resourceType);
        expect(defaults.sourceResourceType).toBe('event');
        expect(defaults.mandatoryPairs).toEqual(mandatory);
        expect(defaults.optionalPairs.map(pairKey).sort()).toEqual(expected.map(pairKey).sort());
        expect(defaults.optionalPairs).toHaveLength(70);
        expect(new Set(defaults.optionalPairs.map(pairKey)).size).toBe(70);
        expect(defaults.optionalPairs.some(pair => mandatoryKeys.includes(pairKey(pair)))).toBe(false);
        for (const pair of [...defaults.optionalPairs, ...defaults.mandatoryPairs]) {
            expect(getPermissionCapability(pair.capability).owner).toBe('common');
            expect(isPermissionCapabilityApplicable('event', pair.capability)).toBe(true);
            expect(isPermissionCapabilityApplicable(resourceType, pair.capability)).toBe(true);
            expect(pair).not.toHaveProperty('value');
        }
        expect(defaults.optionalPairs).toContainEqual({capability: 'items.own.manage', responsibility: 'use'});
        expect(defaults.optionalPairs).toContainEqual({capability: 'assignments.others.manage', responsibility: 'pass'});
    });

    it('keeps local policies and independent retry selections isolated from optional deselection', () => {
        const initial = createPermissionInheritanceDefaults('packing');
        const localBefore = createPermissionCreationDefaults('packing');
        expect(Reflect.set(initial.optionalPairs[0]!, 'responsibility', 'pass')).toBe(true);
        expect(Reflect.set(initial.mandatoryPairs[0]!, 'capability', 'resource.read')).toBe(true);
        const next = createPermissionInheritanceDefaults('packing');
        expect(next.optionalPairs[0]).toEqual({capability: 'resource.read', responsibility: 'use'});
        expect(next.mandatoryPairs[0]).toEqual({capability: 'connections.read', responsibility: 'use'});
        expect(next.optionalPairs).not.toBe(initial.optionalPairs);
        expect(next.mandatoryPairs[0]).not.toBe(initial.mandatoryPairs[0]);
        expect(createPermissionCreationDefaults('packing')).toEqual(localBefore);
    });

    it('refuses unsupported new-association hosts instead of treating them as existing-association conversion', () => {
        expect(() => createPermissionInheritanceDefaults('event' as PermissionListPlanResourceType)).toThrow(RangeError);
        expect(() => createPermissionInheritanceDefaults('survey' as PermissionListPlanResourceType)).toThrow(RangeError);
    });
});

describe('finite manual task presets', () => {
    for (const resourceType of settledPermissionResourceTypes) {
        it.each(presetIds)('keeps the complete %s task on ' + resourceType, id => {
            expect(getPermissionTaskPreset(resourceType, id).capabilities).toEqual(expectedPermissionPresets[resourceType][id]);
        });
    }

    it('blocks a complete fixed preset when one declared Use cell cannot be edited', () => {
        const draft = createPermissionPolicyFixture('activity', [{capability: 'items.add', responsibility: 'use', value: 'deny'}]);
        const before = structuredClone(draft);
        const result = preparePermissionTaskPreset(draft, 'own-item-authoring', [
            {capability: 'resource.read', responsibility: 'use'},
            {capability: 'description.read', responsibility: 'use'},
            {capability: 'items.add', responsibility: 'use'},
            {capability: 'items.own.manage', responsibility: 'use'},
            // Management of shared-text Read is not its missing ordinary Use cell.
            {capability: 'activity.sharedText.read', responsibility: 'share'},
        ]);
        expect(result).toEqual({status: 'blocked', blocked: [{capability: 'activity.sharedText.read', responsibility: 'use'}]});
        expect('patch' in result).toBe(false);
        expect(draft).toEqual(before);
    });

    it('sets only declared Use cells and preserves unrelated Deny and management decisions', () => {
        const draft = createPermissionPolicyFixture('packing', [
            {capability: 'resource.read', responsibility: 'use', value: 'deny'},
            {capability: 'resource.read', responsibility: 'share', value: 'deny'},
            {capability: 'items.add', responsibility: 'use', value: 'allow'},
            {capability: 'items.own.manage', responsibility: 'pass', value: 'allow'},
        ]);
        const result = preparePermissionTaskPreset(draft, 'basic-reading', [
            {capability: 'resource.read', responsibility: 'use'}, {capability: 'description.read', responsibility: 'use'},
        ]);
        expect(result.status).toBe('ready');
        if (result.status !== 'ready') throw new Error('The complete editable reading task must be prepared.');
        const next = applyPermissionPolicyPatch(draft, result.patch);
        expect(result.patch.changes).toEqual([
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'description.read', responsibility: 'use', value: 'allow'},
        ]);
        expect(explicitCell(next, 'resource.read', 'share')?.value).toBe('deny');
        expect(explicitCell(next, 'items.add')?.value).toBe('allow');
        expect(explicitCell(next, 'items.own.manage', 'pass')?.value).toBe('allow');
        expect(explicitCell(draft, 'resource.read')?.value).toBe('deny');
    });

    it('does not restore retired or unspecified Event manual presets', () => {
        expect(() => getPermissionTaskPreset('packing', 'ADMIN' as PermissionTaskPresetId)).toThrow(RangeError);
        expect(() => getPermissionTaskPreset('event', 'basic-reading')).toThrow(RangeError);
    });
});

describe('scoped bulk and sparse local draft changes', () => {
    it('allows a shared Event policy cell even when that host has no current operation binding', () => {
        const draft = createPermissionPolicyFixture('event', [
            {capability: 'items.own.manage', responsibility: 'share', value: 'deny'},
        ]);
        const {patch} = preparePermissionBulkChange(draft, 'use', 'allow', [
            {capability: 'items.own.manage', responsibility: 'use'},
        ]);
        expect(patch.changes).toEqual([{capability: 'items.own.manage', responsibility: 'use', value: 'allow'}]);
        const next = applyPermissionPolicyPatch(draft, patch);
        expect(explicitCell(next, 'items.own.manage')?.value).toBe('allow');
        expect(explicitCell(next, 'items.own.manage', 'share')?.value).toBe('deny');
        expect(getPermissionOperation('event', 'items.own.manage')).toBeNull();
        expect(explicitCell(draft, 'items.own.manage')).toBeUndefined();
    });

    it.each(PERMISSION_LOCAL_VALUES)('changes only the chosen editable responsibility to %s', value => {
        const draft = createPermissionPolicyFixture('packing', [
            {capability: 'resource.read', responsibility: 'use', value: 'deny'},
            {capability: 'resource.read', responsibility: 'share', value: 'allow'},
            {capability: 'description.read', responsibility: 'share', value: 'deny'},
            {capability: 'items.add', responsibility: 'share', value: 'allow'},
            {capability: 'items.add', responsibility: 'pass', value: 'deny'},
        ]);
        const {patch, excluded} = preparePermissionBulkChange(draft, 'share', value, [
            {capability: 'resource.read', responsibility: 'share'},
            {capability: 'description.read', responsibility: 'share'},
            {capability: 'items.add', responsibility: 'use'},
        ]);
        expect(patch.changes).toEqual([
            {capability: 'resource.read', responsibility: 'share', value},
            {capability: 'description.read', responsibility: 'share', value},
        ]);
        expect(excluded).toContainEqual({capability: 'items.add', responsibility: 'share'});
        expect(excluded).toHaveLength(getPermissionCapabilities('packing').length - 2);
        const next = applyPermissionPolicyPatch(draft, patch);
        expect(explicitCell(next, 'resource.read')?.value).toBe('deny');
        expect(explicitCell(next, 'items.add', 'share')?.value).toBe('allow');
        expect(explicitCell(next, 'items.add', 'pass')?.value).toBe('deny');
    });

    it('reports all selected-responsibility cells as excluded when none are editable', () => {
        const draft = createPermissionPolicyFixture('drivers');
        const result = preparePermissionBulkChange(draft, 'use', 'deny', []);
        expect(result.patch.changes).toEqual([]);
        expect(result.excluded).toHaveLength(getPermissionCapabilities('drivers').length);
        expect(result.excluded.every(pair => pair.responsibility === 'use')).toBe(true);
        expect(applyPermissionPolicyPatch(draft, result.patch)).toEqual(draft);
    });

    it.each([
        {kind: 'audience', audience: 'profile'},
        {kind: 'personal', profileId: 'profile-a'},
        {kind: 'group', groupId: 'group-a'},
    ] satisfies PermissionPolicyTarget[])('keeps sparse Inherit on the selected $kind policy without erasing its header', target => {
        const draft = createPermissionPolicyFixture('packing', [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'description.read', responsibility: 'use', value: 'deny'},
        ], target);
        const result = applyPermissionPolicyPatch(draft, {resourceType: 'packing', target: {...target},
            changes: [{capability: 'resource.read', responsibility: 'use', value: 'inherit'}]});
        expect(result.target).toEqual(target);
        expect(explicitCell(result, 'resource.read')?.value).toBe('inherit');
        expect(explicitCell(result, 'description.read')?.value).toBe('deny');
        expect(draft.cells[0]?.value).toBe('allow');
    });

    it('rejects cross-policy and cross-resource patches without mutating the original draft', () => {
        const draft = createPermissionPolicyFixture('packing', [], {kind: 'personal', profileId: 'profile-a'});
        const changes: PermissionCell[] = [{capability: 'resource.read', responsibility: 'use', value: 'allow'}];
        expect(() => applyPermissionPolicyPatch(draft, {resourceType: 'packing',
            target: {kind: 'personal', profileId: 'profile-b'}, changes})).toThrow(RangeError);
        expect(() => applyPermissionPolicyPatch(draft, {resourceType: 'drivers', target: draft.target, changes})).toThrow(RangeError);
        expect(draft.cells).toEqual([]);
    });

    it.each(['personal', 'group'] as const)('compares actual %s and resource UUIDs through the shared identity owner', kind => {
        const resourceId = 'aabbccdd-1234-5678-9012-aabbccddeeff';
        const subjectId = '11223344-aabb-ccdd-eeff-123456789abc';
        const target: PermissionPolicyTarget = kind === 'personal'
            ? {kind, profileId: subjectId} : {kind, groupId: subjectId};
        const changedTarget: PermissionPolicyTarget = kind === 'personal'
            ? {kind, profileId: subjectId.toUpperCase()} : {kind, groupId: subjectId.toUpperCase()};
        const draft = createPermissionPolicyFixture('packing', [], target, resourceId);
        const before = structuredClone(draft);
        const next = applyPermissionPolicyPatch(draft, {resourceType: 'packing', resourceId: resourceId.toUpperCase(),
            target: changedTarget, changes: [{capability: 'resource.read', responsibility: 'use', value: 'allow'}]});
        expect(explicitCell(next, 'resource.read')?.value).toBe('allow');
        expect(next.resourceId).toBe(resourceId);
        expect(next.target).toEqual(target);
        expect(draft).toEqual(before);
    });

    it('does not case-fold opaque creation-selection text while comparing UUID identities', () => {
        const draft = createPermissionPolicyFixture('packing', [], {kind: 'personal', profileId: 'Profile-A'}, 'Root-A');
        const changes: PermissionCell[] = [{capability: 'resource.read', responsibility: 'use', value: 'allow'}];
        expect(() => applyPermissionPolicyPatch(draft, {resourceType: 'packing', resourceId: 'Root-A',
            target: {kind: 'personal', profileId: 'profile-a'}, changes})).toThrow(RangeError);
        expect(() => applyPermissionPolicyPatch(draft, {resourceType: 'packing', resourceId: 'root-a',
            target: draft.target, changes})).toThrow(RangeError);
    });

    it('binds prepared preset/bulk patches to the exact existing root and keeps creation scope distinct', () => {
        const draft = createPermissionPolicyFixture('packing', [], {kind: 'audience', audience: 'profile'}, 'root-a');
        const editable: PermissionPair[] = [{capability: 'resource.read', responsibility: 'use'},
            {capability: 'description.read', responsibility: 'use'}];
        const task = preparePermissionTaskPreset(draft, 'basic-reading', editable);
        if (task.status !== 'ready') throw new Error('The complete editable reading task must be prepared.');
        const bulk = preparePermissionBulkChange(draft, 'use', 'deny', editable);
        expect(task.patch.resourceId).toBe('root-a');
        expect(bulk.patch.resourceId).toBe('root-a');
        expect(applyPermissionPolicyPatch(draft, task.patch).resourceId).toBe('root-a');
        expect(() => applyPermissionPolicyPatch({...draft, resourceId: 'root-b'}, task.patch)).toThrow(RangeError);
        expect(() => applyPermissionPolicyPatch(createPermissionPolicyFixture(), task.patch)).toThrow(RangeError);
        const creationPatch = preparePermissionBulkChange(createPermissionPolicyFixture(), 'use', 'deny', editable).patch;
        expect(() => applyPermissionPolicyPatch(draft, creationPatch)).toThrow(RangeError);
    });

    it('rejects contradictory repeated tuples and inapplicable changes as a whole', () => {
        const draft = createPermissionPolicyFixture();
        expect(() => applyPermissionPolicyPatch(draft, {resourceType: 'packing', target: draft.target, changes: [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'resource.read', responsibility: 'use', value: 'deny'},
        ]})).toThrow(RangeError);
        expect(() => applyPermissionPolicyPatch(draft, {resourceType: 'packing', target: draft.target, changes: [
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
            {capability: 'activity.sharedText.read', responsibility: 'use', value: 'allow'},
        ]})).toThrow(RangeError);
        expect(draft.cells).toEqual([]);
    });

    it('prepares generic Survey policy cells without adopting a creation recipe or business operation', () => {
        const draft = createPermissionPolicyFixture('survey');
        const editable = [{capability: 'resource.read', responsibility: 'use'}] as const;
        const prepared = preparePermissionBulkChange(draft, 'use', 'allow', editable);
        expect(prepared.patch.resourceType).toBe('survey');
        expect(applyPermissionPolicyPatch(draft, prepared.patch).cells).toEqual([
            {capability: 'resource.read', responsibility: 'use', value: 'allow'},
        ]);
        expect(getPermissionOperation('survey', 'items.own.manage')).toBeNull();
    });

    it('rejects an unknown root instead of treating the absence of cells as valid scope', () => {
        const draft = createPermissionPolicyFixture('unknown-host' as PermissionResourceType);
        expect(() => preparePermissionBulkChange(draft, 'use', 'allow', [])).toThrow(RangeError);
        expect(() => applyPermissionPolicyPatch(draft, {resourceType: draft.resourceType, target: draft.target, changes: []})).toThrow(RangeError);
    });

    it.each([
        {kind: 'audience', audience: 'administrators'},
        {kind: 'personal', profileId: ''},
        {kind: 'group', groupId: ''},
        {kind: 'owner'},
    ])('rejects an invalid selected policy without preparing a partial bulk patch: %j', target => {
        const draft = createPermissionPolicyFixture('packing', [], target as PermissionPolicyTarget);
        expect(() => preparePermissionBulkChange(draft, 'use', 'allow', [])).toThrow(RangeError);
        expect(draft.cells).toEqual([]);
    });

    it('rejects an empty present root identity while keeping undefined reserved for creation', () => {
        const draft = createPermissionPolicyFixture('packing', [], {kind: 'audience', audience: 'profile'}, '');
        expect(() => preparePermissionBulkChange(draft, 'use', 'allow', [])).toThrow(RangeError);
        expect(preparePermissionBulkChange(createPermissionPolicyFixture(), 'use', 'allow', []).patch.resourceId).toBeUndefined();
    });
});
