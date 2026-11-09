/** Own canonical policy projection, sparse merging and writer compilation for personal, audience and group storage. */

import type {EntityManager} from 'typeorm';
import type {
    CanonicalPolicyDocument, PreparedPolicyRecord, PermissionCell, PermissionPolicyTarget,
    PermissionResourceReference, PermissionResourceType, PermissionHeaderTarget, PermissionHistoricalDecision,
    PermissionStoredDecision,
} from '../../../types/PermissionTypes';

import * as admin from '../database/services/EntityAdminService';
import * as storage from '../database/services/PermissionStorageService';
import {PERMISSION_LOCAL_VALUES} from './values';
import {assertPermissionPairs} from './resolution';
import {
    compilePermissionPolicy, PERMISSION_MAX_COMPILED_BYTES, readCanonicalPolicy, validateCompiledPermissionFrame,
} from './compilation';
import {PermissionCompiledFrameError} from './PermissionCompiledFrameError';
import {permissionPairKey} from '../../../common/lib/permissionIdentifiers';
import {readStoredPermissionPairs} from './catalogue';

/** Validate retained policy evidence and project its currently active cells for administration and inspection.
 * Retired cells remain in storage; every caller receives the same supported decisions and canonical validation. */
export function readCurrentPermissionDecisions(type: PermissionResourceType,
    decisions: readonly PermissionHistoricalDecision[]): readonly PermissionStoredDecision[] {
    const canonical = readCanonicalPolicy(type, {version: 1, cells: decisions});

    // Key the validated values once, then let the catalogue select current host-applicable pairs.
    const values = new Map(canonical.cells.map(cell => [permissionPairKey(cell.capability, cell.responsibility), cell.value]));
    return readStoredPermissionPairs(type, canonical.cells).map(pair => ({...pair,
        value: values.get(permissionPairKey(pair.capability, pair.responsibility))!}));
}

/** Merge a sparse submission into the current canonical value, without retaining individual-cell history.
 * Authorization/comparison belongs to the admitted command; this helper never grants it from submitted data. */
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

/** A valid unchanged projection needs no write; an explicit writer can rebuild an incompatible projection. */
function projectionNeedsRebuild(type: PermissionResourceType, record: PreparedPolicyRecord): boolean {
    try {
        validateCompiledPermissionFrame(type, record.compiled);
        return false;
    } catch (error) {
        if (!(error instanceof PermissionCompiledFrameError)) throw error;
        return true;
    }
}

/** Create a genuinely missing personal/audience row with a writer-produced empty frame.
 * The caller already owns the shared identity/root transaction and actual mutation authority. */
export async function ensurePermissionPolicy(manager: EntityManager, reference: PermissionResourceReference,
    target: PermissionHeaderTarget, createdBy?: number) {
    const ref = storage.normalizePermissionResource(reference);
    const existing = await admin.readPermissionPolicyForWrite(manager, ref, target, PERMISSION_MAX_COMPILED_BYTES);
    if (existing) return {kind: existing.parent.kind as PermissionHeaderTarget['kind'], id: existing.parent.id as number};
    const initial = compilePermissionPolicy(ref.resourceType, []);
    return admin.ensurePermissionPolicy(manager, ref, target, initial, createdBy);
}

/** Persist one final changed policy under current locks; compilation stays outside the data-only DBAL.
 * Guarded commands still own current authorization and responsibility-level comparisons. */
export async function writePermissionDecisions(manager: EntityManager, reference: PermissionResourceReference,
    target: PermissionHeaderTarget, changes: readonly PermissionCell[]): Promise<void> {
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

/** Create an empty local Group directly on its existing SQL row, with no extra payload/header record. */
export async function createPermissionGroup(manager: EntityManager, reference: PermissionResourceReference, name: string) {
    const ref = storage.normalizePermissionResource(reference);
    return storage.createPermissionGroup(manager, ref, name, compilePermissionPolicy(ref.resourceType, []));
}

/** Apply one Group's submitted decisions while preserving its independent membership/name/lifetime data. */
export async function writePermissionGroupDecisions(manager: EntityManager, reference: PermissionResourceReference,
    groupId: string, changes: readonly PermissionCell[]): Promise<void> {
    const ref = storage.normalizePermissionResource(reference);
    const existing = await storage.readPermissionGroupPolicyForWrite(manager, ref, groupId, PERMISSION_MAX_COMPILED_BYTES);
    const merged = mergePermissionPolicy(ref.resourceType, existing.canonical, changes);
    if (merged === existing.canonical && !projectionNeedsRebuild(ref.resourceType, existing)) return;
    const prepared = compilePermissionPolicy(ref.resourceType, merged.cells);
    await storage.writePreparedPermissionPolicy(manager, existing.parent, prepared);
}

/** Dispatch actual finite policy families through one merge/compile owner; no new permission target is invented. */
export async function writePermissionPolicy(manager: EntityManager, reference: PermissionResourceReference,
    target: PermissionPolicyTarget, changes: readonly PermissionCell[]): Promise<void> {
    if (target.kind === 'group') return writePermissionGroupDecisions(manager, reference, target.groupId, changes);
    return writePermissionDecisions(manager, reference, target, changes);
}
