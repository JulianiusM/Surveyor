/**
 * Owns canonical sparse policy merging and writer-side compilation for local permission persistence.
 * Personal/audience headers and direct Groups retain their separate SQL lifetimes while sharing one
 * validated merge/compile path. Retired canonical decisions survive active projections, Inherit removes
 * an explicit cell, and unchanged valid records avoid writes. Guarded command callers supply current
 * authority, comparisons and held transactions; DBAL owners persist prepared records without deriving
 * business grants. Ordinary reads never invoke this owner to repair or recompile stored projections.
 */

import type {EntityManager} from 'typeorm';
import type {
    CanonicalPolicyDocument,
    PreparedPolicyRecord,
    PermissionCell,
    PermissionPolicyTarget,
    PermissionResourceReference,
    PermissionResourceType,
    PermissionHeaderTarget,
    PermissionHistoricalDecision,
    PermissionStoredDecision
} from '../../../../types/server/PermissionTypes';

import * as admin from '../../database/services/permissions/EntityAdminService';
import * as storage from '../../database/services/permissions/PermissionStorageService';
import {PERMISSION_LOCAL_VALUES} from '../catalogue/values';
import {assertPermissionPairs} from '../evaluation/resolution';
import {
    compilePermissionPolicy, PERMISSION_MAX_COMPILED_BYTES, readCanonicalPolicy, validateCompiledPermissionFrame,
} from '../evaluation/compilation';
import {PermissionCompiledFrameError} from '../errors';
import {permissionPairKey} from '../../../../common/lib/permissionIdentifiers';
import {readStoredPermissionPairs} from '../catalogue/catalogue';

/**
 * Validate retained canonical decisions and project the host's currently active applicable pairs.
 * Use permanent shared pair keys to recover each validated explicit value after catalogue selection.
 * Return supported active decisions without deleting retired evidence from the supplied/storage value;
 * malformed canonical input throws rather than becoming an empty editable policy.
 */
export function readCurrentPermissionDecisions(type: PermissionResourceType,
    decisions: readonly PermissionHistoricalDecision[]): readonly PermissionStoredDecision[] {
    const canonical = readCanonicalPolicy(type, {version: 1, cells: decisions});

    // Key the validated values once, then let the catalogue select current host-applicable pairs.
    const values = new Map(canonical.cells.map(cell => [permissionPairKey(cell.capability, cell.responsibility), cell.value]));
    return readStoredPermissionPairs(type, canonical.cells).map(pair => ({...pair,
        value: values.get(permissionPairKey(pair.capability, pair.responsibility))!}));
}

/**
 * Merge validated sparse changes into the supplied canonical policy for one resource type.
 * Validate all changed pairs/values, keep omitted cells and retained retired evidence, and interpret
 * Inherit as deletion of an explicit stored cell. Return the original current object when nothing changed
 * so writers can identify a no-op; authorization and responsibility comparisons remain with the caller.
 */
export function mergePermissionPolicy(type: PermissionResourceType, current: CanonicalPolicyDocument,
    changes: readonly PermissionCell[]): CanonicalPolicyDocument {
    const canonical = readCanonicalPolicy(type, current);
    assertPermissionPairs(type, changes);
    if (changes.some(cell => !PERMISSION_LOCAL_VALUES.includes(cell.value))) throw new TypeError('Invalid permission value');
    const cells = new Map(canonical.cells.map(cell => [permissionPairKey(cell.capability, cell.responsibility), cell]));
    let changed = false;

    // Only submitted pairs change. Omitted settings, other responsibilities and empty policy identity survive.
    for (const cell of changes) {
        const key = permissionPairKey(cell.capability, cell.responsibility);
        const previous = cells.get(key);
        if (cell.value === 'inherit') {
            if (cells.delete(key)) changed = true;
        } else if (previous?.value !== cell.value) {
            cells.set(key, {capability: cell.capability, responsibility: cell.responsibility, value: cell.value});
            changed = true;
        }
    }
    return changed ? {version: 1, cells: [...cells.values()]} : current;
}

/**
 * Decide whether this stored prepared record's structurally defective compiled frame needs a rebuild.
 * Return true only for the dedicated compiled-frame defect; other failures propagate. A valid frame
 * does not prove canonical/vector equivalence, and this predicate performs neither compilation nor a
 * write. Only an already admitted explicit writer may use the result to rebuild a projection.
 */
function projectionNeedsRebuild(type: PermissionResourceType, record: PreparedPolicyRecord): boolean {
    try {
        validateCompiledPermissionFrame(type, record.compiled);
        return false;
    } catch (error) {
        if (!(error instanceof PermissionCompiledFrameError)) throw error;
        return true;
    }
}

/**
 * Ensure a genuinely missing personal/audience header has a writer-produced empty policy frame.
 * Read through the supplied manager and exact normalized target, returning an existing parent unchanged.
 * Only a missing header compiles/stores an initial empty frame, with optional User attribution. The
 * caller must already own current mutation authority, identity/root locks and the enclosing transaction.
 */
export async function ensurePermissionPolicy(manager: EntityManager, reference: PermissionResourceReference,
    target: PermissionHeaderTarget, createdBy?: number) {

    // Existing header identity is sufficient for ensure; do not compile an empty replacement for an existing policy.
    const ref = storage.normalizePermissionResource(reference);
    const existing = await admin.readPermissionPolicyForWrite(manager, ref, target, PERMISSION_MAX_COMPILED_BYTES);
    if (existing) return {kind: existing.parent.kind as PermissionHeaderTarget['kind'], id: existing.parent.id as number};
    const initial = compilePermissionPolicy(ref.resourceType, []);
    return admin.ensurePermissionPolicy(manager, ref, target, initial, createdBy);
}

/** Admit the existing Group name rule without changing a nonblank submitted spelling. */
export function assertPermissionGroupName(name: unknown): asserts name is string {
    if (typeof name !== 'string' || !name.trim() || name.length > 255) throw new TypeError('Invalid group name');
}

/**
 * Persist one final merged personal/audience policy through the supplied admitted transaction.
 * Read the exact current canonical record, apply sparse changes, and return for an unchanged valid frame.
 * Otherwise compile the final value once and create or replace its prepared record, avoiding an empty
 * intermediate compile. Authority, comparisons and transaction completion belong to the guarded command.
 */
export async function writePermissionDecisions(manager: EntityManager, reference: PermissionResourceReference,
    target: PermissionHeaderTarget, changes: readonly PermissionCell[]): Promise<void> {

    // Resolve one current canonical value under the caller's manager before deciding whether any write is needed.
    const ref = storage.normalizePermissionResource(reference);
    const existing = await admin.readPermissionPolicyForWrite(manager, ref, target, PERMISSION_MAX_COMPILED_BYTES);
    const current: CanonicalPolicyDocument = existing?.canonical ?? {version: 1, cells: []};
    const merged = mergePermissionPolicy(ref.resourceType, current, changes);
    if (existing && merged === current && !projectionNeedsRebuild(ref.resourceType, existing)) return;

    // Compile the final value once, including creation: do not compile an empty row and immediately replace it.
    const prepared = compilePermissionPolicy(ref.resourceType, merged.cells);
    if (!existing) await admin.ensurePermissionPolicy(manager, ref, target, prepared);
    else await storage.writePreparedPermissionPolicy(manager, existing.parent, prepared);
}

/**
 * Create one empty local Group with its name and writer-compiled empty policy on the Group row.
 * Normalize the supplied resource and delegate persistence to the Group DBAL using the held manager.
 * No extra policy header/payload lifetime is invented; callers own name admission, maintenance authority,
 * membership changes and commit, which are not inferred from an empty decision set.
 */
export async function createPermissionGroup(manager: EntityManager, reference: PermissionResourceReference, name: string) {
    const ref = storage.normalizePermissionResource(reference);
    return storage.createPermissionGroup(manager, ref, name, compilePermissionPolicy(ref.resourceType, []));
}

/**
 * Merge and compile one actual Group's submitted decisions while retaining its independent data.
 * Read the Group policy under the supplied manager, keep unchanged valid frames, and write one final
 * compiled value when changed or structurally incompatible. Name, membership and Group lifetime are
 * untouched by this policy writer; caller-owned admission/comparison must precede persistence.
 */
export async function writePermissionGroupDecisions(manager: EntityManager, reference: PermissionResourceReference,
    groupId: string, changes: readonly PermissionCell[]): Promise<void> {

    // A Group's canonical value shares the writer path while its name, roster and lifetime remain independent.
    const ref = storage.normalizePermissionResource(reference);
    const existing = await storage.readPermissionGroupPolicyForWrite(manager, ref, groupId, PERMISSION_MAX_COMPILED_BYTES);
    const merged = mergePermissionPolicy(ref.resourceType, existing.canonical, changes);
    if (merged === existing.canonical && !projectionNeedsRebuild(ref.resourceType, existing)) return;
    const prepared = compilePermissionPolicy(ref.resourceType, merged.cells);
    await storage.writePreparedPermissionPolicy(manager, existing.parent, prepared);
}

/**
 * Dispatch a policy write to the existing Group or personal/audience merge-and-compile owner.
 * The supplied finite target selects its actual storage lifetime, using groupId only for Group rows.
 * Forward the held manager, normalized resource path and sparse changes without introducing another
 * permission namespace, authority route or compilation implementation.
 */
export async function writePermissionPolicy(manager: EntityManager, reference: PermissionResourceReference,
    target: PermissionPolicyTarget, changes: readonly PermissionCell[]): Promise<void> {
    if (target.kind === 'group') return writePermissionGroupDecisions(manager, reference, target.groupId, changes);
    return writePermissionDecisions(manager, reference, target, changes);
}
