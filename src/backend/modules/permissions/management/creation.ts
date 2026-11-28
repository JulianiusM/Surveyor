/**
 * Creates prepared Event/Packing/Drivers/Activity roots and final normalized settings on their existing transactions.
 * Original Session generation and all submitted Profile references enter before Event/root/FK locks. The actual
 * native INSERT precedes root binding and retained-state refusal; no namespace probe, policy copy or retry occurs.
 * The finite catalogue initializer also supplies creation/recovery/Duplicate presentation, including unresolved cells.
 */

import type {EntityManager} from 'typeorm';
import type {DeferredDatabaseAction} from '../../../../types/server/UtilTypes';
import type {Event} from '../../database/entities/event/Event';
import type {PermissionCreationRequest, PermissionCreationResourceType, PermissionCreationSettings, PermissionInitialPolicy, PermissionInitialPolicyRecord} from '../../../../types/server/PermissionCreationTypes';
import type {PermissionCell, PermissionListPlanResourceType, PermissionPair, PermissionResourceReference} from '../../../../types/server/PermissionTypes';
import type {EntityCreationResultContract, NormalizedPermissionCreationContextContract,
    NormalizedPermissionCreationSettingsContract} from '../../../../types/shared/ApiSchemas';
import {contractValidator} from '../../api/contracts';
import {requireCurrentApiSession} from '../../api/session';
import {APIError} from '../../lib/errors';
import settings from '../../settings';
import {generateUniqueId} from '../../lib/identity/generation';
import {captureFrontendSessionIdentity} from '../../lib/identity/frontendSession';
import {isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {withListCreationTransaction} from '../../database/services/lists/ListService';
import {withEventTransaction} from '../../database/services/event/EventService';
import {withProfileReferenceLocks} from '../../database/services/UserService';
import * as storage from '../../database/services/permissions/PermissionStorageService';
import {ensurePermissionPolicy} from '../../database/services/permissions/EntityAdminService';
import {getPermissionPairs} from '../catalogue/catalogue';
import {permissionPairPresentation} from '../catalogue/presentation';
import {createPermissionCreationDefaults, createPermissionInheritanceDefaults} from '../catalogue/defaults';
import {PERMISSION_LOCAL_VALUES} from '../catalogue/values';
import {compilePermissionPolicy} from '../evaluation/compilation';
import {assertPermissionPairs, isMandatoryPermissionPair, samePermissionPolicyTarget} from '../evaluation/resolution';
import {assertPermissionAdministrationControl, capturePermissionAdministrationSession, capturePolicyTarget,
    loadPermissionAuthority, permissionAdministrationRecipient, permissionAuthorityAllows} from './administration';
import {assertPermissionGroupName, mergePermissionPolicy} from './policies';

/** Present the same fresh finite initializer used by creation, recovery and Duplicate; omissions remain explicit metadata. */
export function permissionCreationContext(resourceType: PermissionCreationResourceType): NormalizedPermissionCreationContextContract {
    const defaults = createPermissionCreationDefaults(resourceType);
    const inheritance = resourceType === 'event' ? null : createPermissionInheritanceDefaults(resourceType);
    const pairs = getPermissionPairs(resourceType);
    return {resourceType, completeness: defaults.completeness,
        ...(resourceType === 'activity' ? {maxDurationDays: settings.value.activityMaxDurationDays} : {}),
        policies: defaults.policies.map(policy => ({target: {...policy.target}, cells: policy.cells.map(cell => ({...cell}))})),
        unresolved: defaults.unresolved.map(pair => ({...pair})),
        optionalPairs: inheritance?.optionalPairs.map(pair => ({...pair})) ?? [],
        mandatoryPairs: inheritance?.mandatoryPairs.map(pair => ({...pair})) ?? [],
        pairs: pairs.map(pair => ({...permissionPairPresentation(resourceType, pair), editable: true}))};
}

/** Admit symbolic catalogue cells and detach the actual sparse initial settings before any asynchronous lock wait. */
function captureCreationSettings(type: PermissionCreationResourceType,
    input: NormalizedPermissionCreationSettingsContract): PermissionCreationSettings {
    if (!contractValidator('NormalizedPermissionCreationSettings')(input)) throw new TypeError('Invalid creation settings');

    /** Retain explicit Inherit as submitted; the common merge/compiler alone selects final persisted decisions. */
    function cells(values: NormalizedPermissionCreationSettingsContract['policies'][number]['cells']): readonly PermissionCell[] {
        const selected = values.map(cell => ({...cell})) as PermissionCell[];
        assertPermissionPairs(type, selected);
        if (selected.some(cell => !PERMISSION_LOCAL_VALUES.includes(cell.value))) throw new TypeError('Invalid initial cell');
        return selected;
    }

    const policies: PermissionInitialPolicy[] = [];
    for (const policy of input.policies) {
        const target = capturePolicyTarget(policy.target);
        if (target.kind === 'group') throw new TypeError('Creation cannot select an existing Group');
        if (policies.some(candidate => samePermissionPolicyTarget(candidate.target, target))) throw new TypeError('Repeated initial policy');
        policies.push({target, cells: cells(policy.cells)});
    }
    const groups = input.groups.map(group => {

        // New names use ordinary Group semantics and every submitted direct
        // member must enter the complete pre-Event identity lock plan.
        assertPermissionGroupName(group.name);
        const members = group.members.map(member => {
            if (!isUuidIdentity(member)) throw new TypeError('Initial Group member UUID required');
            return uuidKey(member);
        });
        if (new Set(members).size !== members.length) throw new TypeError('Repeated initial Group member');
        return {name: group.name, members, cells: cells(group.cells)};
    });

    // Pair omission and explicit empty select different association drafts.
    const optionalPairs = input.optionalPairs?.map(pair => ({...pair})) as PermissionPair[] | undefined;
    if (optionalPairs !== undefined) {
        if (type === 'event') throw new TypeError('Event creation cannot accept parent Event pairs');
        assertPermissionPairs(type, optionalPairs);
        assertPermissionPairs('event', optionalPairs);
        if (optionalPairs.some(isMandatoryPermissionPair)) throw new TypeError('Mandatory connection inputs are not optional');
    }
    return {policies, groups, ...(optionalPairs === undefined ? {} : {optionalPairs})};
}

/** Compile the final selected starter plus explicit overrides once per new audience/personal header. */
function initialPolicies(type: PermissionCreationResourceType, settings: PermissionCreationSettings): readonly PermissionInitialPolicyRecord[] {
    const policies = createPermissionCreationDefaults(type).policies.map(policy => {
        if (policy.target.kind === 'group') throw new Error('A creation starter cannot select an existing Group');
        return {target: policy.target, canonical: mergePermissionPolicy(type, {version: 1, cells: []}, policy.cells)};
    });
    for (const submitted of settings.policies) {
        const index = policies.findIndex(policy => samePermissionPolicyTarget(policy.target, submitted.target));
        const existing = index < 0 ? {version: 1 as const, cells: []} : policies[index].canonical;
        const merged = mergePermissionPolicy(type, existing, submitted.cells);
        const final = {target: submitted.target, canonical: merged};
        if (index < 0) policies.push(final);
        else policies[index] = final;
    }
    return policies.map(policy => ({target: policy.target, prepared: compilePermissionPolicy(type, policy.canonical.cells)}));
}

/** Write only fresh final policies/Groups/accepted pairs inside the already born, reference-qualified root scope. */
async function initializeResource(manager: EntityManager, resource: PermissionResourceReference,
    settings: PermissionCreationSettings, policies: readonly PermissionInitialPolicyRecord[], creator: number,
    event: Event | null): Promise<void> {
    for (const policy of policies) {
        await ensurePermissionPolicy(manager, resource, policy.target, policy.prepared, creator);
    }
    for (const group of settings.groups) {
        const created = await storage.createPermissionGroup(manager, resource, group.name,
            compilePermissionPolicy(resource.resourceType, mergePermissionPolicy(resource.resourceType, {version: 1, cells: []}, group.cells).cells));
        await storage.replacePermissionGroupMembers(manager, resource, created.id, group.members);
    }
    if (event) {
        const optional = settings.optionalPairs ?? createPermissionInheritanceDefaults(resource.resourceType as PermissionListPlanResourceType).optionalPairs;
        await storage.replacePermissionAcceptedPairs(manager, resource, optional);
    }
}

/** Create root, children and submitted authorized settings atomically, then prepare the caller's receipt before commit. */
export function createPermissionResource(request: PermissionCreationRequest): Promise<EntityCreationResultContract> {
    const type = request.resourceType;
    if (type !== 'packing' && type !== 'drivers' && type !== 'activity' && type !== 'event') throw new TypeError('Unsupported creation host');
    if (type === 'event' && request.eventId !== null) throw new TypeError('An Event cannot have a parent Event');
    const admission = Object.freeze({...request.admission, identity: captureFrontendSessionIdentity(request.admission.identity)});
    const session = capturePermissionAdministrationSession(admission.identity);
    if (!session.auth?.user) throw new APIError('An account is required for creation', {}, 403);
    const settings = captureCreationSettings(type, request.settings);
    const policies = initialPolicies(type, settings);
    const eventId = request.eventId === null ? null : uuidKey(request.eventId);
    if (eventId === null && settings.optionalPairs?.length) throw new TypeError('Standalone creation cannot accept Event pairs');
    const rootId = uuidKey(generateUniqueId());
    const resource: PermissionResourceReference = {resourceType: type, resourceId: rootId};
    const references = [session.profile!.id, ...policies.flatMap(policy => policy.target.kind === 'personal' ? [policy.target.profileId] : []),
        ...settings.groups.flatMap(group => [...group.members])];
    const insert = request.insert;
    const prepare = request.prepare;

    /** Admit current source-owned Session/Profile control before the existing Event/root creation sequence. */
    async function enter(manager: EntityManager, create: DeferredDatabaseAction<EntityCreationResultContract>): Promise<EntityCreationResultContract> {
        await requireCurrentApiSession(manager, admission);
        return withProfileReferenceLocks(manager, references, async facts => {
            assertPermissionAdministrationControl(session, facts);
            return create();
        });
    }

    /** The locked destination supplies current parent consent; actual root INSERT independently enforces creation-only identity. */
    async function createLocked(manager: EntityManager, event: Event | null): Promise<EntityCreationResultContract> {
        if (eventId && !event) throw new APIError('Event not found', {}, 404);
        if (event) {
            if (event.archivedAt) throw new APIError('Event is archived', {}, 403);
            const authority = await loadPermissionAuthority(manager, {resourceType: 'event', resourceId: event.id}, permissionAdministrationRecipient(session));
            if (!permissionAuthorityAllows(authority, {capability: 'connections.read', responsibility: 'use'})
                || !permissionAuthorityAllows(authority, {capability: 'connections.manage', responsibility: 'use'})) {
                throw new APIError('Event connection not allowed', {}, 403);
            }
        }

        // Native birth occurs before any root lookup. A callback cannot bind a
        // different root and accidental retained polymorphic state is never adopted.
        const inserted = await insert(manager, rootId, session.profile!.id, event);
        if (!sameUuid(inserted, rootId)) throw new Error('Creation returned another root');
        if (await storage.hasPermissionResourceState(manager, resource)) throw new APIError('Retained permission state prevents creation', {}, 409);
        return storage.withPermissionWriteResource(manager, resource, async () => {
            await initializeResource(manager, resource, settings, policies, session.auth!.user!.id, event);
            const result = {id: rootId};
            await prepare(result);
            return result;
        });
    }

    // Event creation uses its existing standalone transaction owner. Linked list and plan hosts
    // preserve their optional parent lock through the existing list entry.
    return type === 'event' ? withEventTransaction(createLocked, undefined, enter)
        : withListCreationTransaction(eventId, createLocked, enter);
}
