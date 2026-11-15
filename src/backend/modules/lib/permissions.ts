/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Owns the existing legacy permission-bit catalogue, named presets and form-mask conversions.
 * The active legacy permission engine and shared entity settings consume the same fixed bit positions,
 * creation defaults and metadata projection. These helpers combine/test supplied masks and parse posted
 * selection values; they do not load actors, grant resource authority or implement the staged normalized
 * capability/responsibility model. Event creation retains its explicit participant-roster default, and
 * mechanically generated legacy labels are distinct from a policy decision or a translated feature message.
 */

import type {PermData, PermMeta, PermPreset} from '../../../types/server/PermissionTypes';
import type {CombEntityType} from '../../../types/shared/UtilityTypes';

export const PERM = {
    EDIT_TITLE: 1,
    EDIT_DESC: 1 << 1,
    EDIT_CAPACITY: 1 << 2,
    EDIT_META: 1 << 3,

    ITEM_ADD: 1 << 4,
    ITEM_EDIT: 1 << 5,
    ITEM_EDIT_DESC: 1 << 18,
    ITEM_EDIT_META: 1 << 20,
    ITEM_DELETE: 1 << 6,

    MANAGE_ASSIGNMENTS: 1 << 7,
    MANAGE_REQUIREMENTS: 1 << 8,
    MANAGE_REGISTRATIONS: 1 << 9,
    MANAGE_PERMISSIONS: 1 << 16,

    DATA_EXPORT: 1 << 10,
    DATA_DUPLICATE: 1 << 11,

    ACCESS_REGISTRATION: 1 << 12,
    ACCESS_VIEW: 1 << 13,
    ACCESS_CREATE: 1 << 14,
    ACCESS_ADMIN: 1 << 15,
    ACCESS_PARTICIPANTS: 1 << 17,
    ACCESS_ITEMS: 1 << 19,
} as const;

/**
 * Test whether the supplied numeric mask contains every bit in p using the existing bitwise representation.
 * Return the equality result of mask AND p; p=0 therefore succeeds, and JavaScript's integer bitwise
 * semantics apply. No input validation, actor/resource lookup or prerequisite grant is performed here;
 * the legacy engine owns how the resolved mask was admitted and which bit an operation requires.
 */
export function hasPerm(mask: number, p: number) {
    return (mask & p) === p;
}

/**
 * Compose the established legacy preset groups once from their sole bit catalogue.
 * Full edit/item/management/data/access groups feed ADMIN and ordinary creation defaults.
 * These numeric combinations are selectable settings data; this initialization reads no actor,
 * applies no saved policy and does not map names into the staged normalized permission model.
 */
export const DEFAULT_PERM = (() => {

    // Build independent operation families before their named aggregate/default combinations.
    const FULL_EDIT =
        PERM.EDIT_TITLE | PERM.EDIT_DESC | PERM.EDIT_CAPACITY | PERM.EDIT_META;
    const FULL_ITEM =
        PERM.ITEM_ADD | PERM.ITEM_EDIT | PERM.ITEM_EDIT_DESC | PERM.ITEM_EDIT_META | PERM.ITEM_DELETE;
    const FULL_MANAGE =
        PERM.MANAGE_ASSIGNMENTS | PERM.MANAGE_REQUIREMENTS | PERM.MANAGE_REGISTRATIONS | PERM.MANAGE_PERMISSIONS;
    const FULL_DATA =
        PERM.DATA_EXPORT | PERM.DATA_DUPLICATE;
    const FULL_ACCESS =
        PERM.ACCESS_REGISTRATION | PERM.ACCESS_CREATE | PERM.ACCESS_VIEW | PERM.ACCESS_ADMIN | PERM.ACCESS_PARTICIPANTS | PERM.ACCESS_ITEMS;

    return {
        FULL_EDIT,
        FULL_ITEM,
        FULL_MANAGE,
        FULL_DATA,
        FULL_ACCESS,

        ADMIN: FULL_EDIT | FULL_ITEM | FULL_MANAGE | FULL_DATA | FULL_ACCESS,
        DEFAULT_ENTITY: PERM.ACCESS_REGISTRATION | PERM.ACCESS_VIEW | PERM.ACCESS_CREATE | PERM.ACCESS_ITEMS,
    } as const satisfies Record<string, number>;
})();

/**
 * Return the established initial legacy permission groups for the supplied entity type.
 * All types receive the common public creation mask; Event additionally receives the participant-roster
 * bit in its participant group. Return a new group object without persisting it or implying that an
 * Event's children inherit that special default or that normalized policy authority has been activated.
 */
export function getInitialPerms(entityType: CombEntityType): PermData {

    // Preserve the Event exception without inferring that its children inherit it.
    if (entityType == "event") {
        return {public: DEFAULT_PERM.DEFAULT_ENTITY, participant: PERM.ACCESS_PARTICIPANTS}
    }
    return {public: DEFAULT_PERM.DEFAULT_ENTITY};
}

/**
 * Collect every declared legacy bit for callers needing the complete existing mask domain.
 * The reduction retains the catalogue's numeric representation without reserving new positions.
 * Possessing this constant supplies no actor authority or normalized capability allocation.
 */
export const ALL_MASK = Object.values(PERM).reduce((m, v) => m | (v as number), 0);

/**
 * Build the legacy metadata display label from a symbolic preset/permission key.
 * Lowercase the supplied text, replace underscores with spaces and capitalize word starts, retaining
 * the existing mechanical English fallback. This transformation reads no wording catalogue and cannot
 * interpret a label as a permission identity, validate a key or grant any corresponding authority.
 */
export function labelFromKey(k: string) {
    return k
        .toLowerCase()
        .replaceAll('_', ' ')
        .replace(/\b\w/g, c => c.toUpperCase()); // EDIT_META -> Edit Meta
}

/**
 * Project each fixed legacy permission into its symbolic key, bit and mechanical display label.
 * Return fresh metadata entries in catalogue enumeration order for existing settings consumers.
 * The projection does not evaluate a recipient, load saved policy or manufacture additional bits;
 * callers may select wire fields rather than expose these presentation labels in every transport.
 */
export function getPermMeta(): PermMeta[] {
    return Object.entries(PERM).map(([key, bit]) => ({
        key,
        bit,
        label: labelFromKey(key),

    }));
}

/**
 * Project named legacy preset combinations into key, mechanical label and numeric mask entries.
 * Use the same DEFAULT_PERM owner consumed by creation/settings rather than repeating bit composition.
 * Return presentation metadata only; selecting a preset still requires the caller's current command
 * admission, and a preset name is not an authenticated role or normalized policy target.
 */
export function getPresets(): PermPreset[] {
    return Object.entries(DEFAULT_PERM).map(([k, mask]) => ({
        key: k,
        label: labelFromKey(k), // "Full Edit", "Manager", ...
        mask,
    }));
}

/**
 * Combine the supplied key array through the selected legacy bit map, defaulting to PERM.
 * Absent/nonarray collections yield zero and missing keys contribute zero through the existing bitwise
 * collector. Return the combined mask without parsing form scalar semantics, preserving unknown bits
 * from actual supplied map values and leaving actor authority/range validation to the caller.
 */
export function toMask(keys: string[] | undefined, perms: Record<string, number> = PERM) {

    // Unknown keys are zero, so this collector never manufactures an authority bit.
    if (!keys || !Array.isArray(keys)) return 0;
    return keys.reduce((m, k) => m | (perms[k] ?? 0), 0);
}

/**
 * Parse one posted selection value while preserving omission versus an explicit empty legacy mask.
 * Undefined returns undefined so a caller can leave storage unchanged. Arrays keep string elements;
 * other nonempty/non-null values use their string form, then only numeric map entries contribute bits.
 * Null/empty or unrecognized selections yield zero. This parser performs no actor admission or policy write.
 */
export function toMaskFromBodyValue(val: unknown, permMap: Record<string, number>): number | undefined {

    // Absence preserves an existing setting; explicit empty/null selections instead produce a clearing zero mask.
    if (val === undefined) return undefined; // key not present → leave unchanged
    let arr: string[] = [];
    if (Array.isArray(val)) {
        arr = val.filter((v): v is string => typeof v === 'string');
    } else if (!(val == null || val === '')) {
        arr = [String(val)];
    }

    // Form normalization cannot select arbitrary bits outside the caller's numeric permission map.
    let mask = 0;
    for (const k of arr) {
        const bit = permMap[k];
        if (typeof bit === 'number') mask |= bit;
    }
    return mask;
}

/**
 * Read one named mask from the existing legacy preset owner with zero for an unknown runtime key.
 * The declared key type guides ordinary callers, while the fallback preserves previous decoded-form
 * behavior. This lookup neither expands an arbitrary name into new bits nor establishes that the
 * current actor may apply the resulting preset to a resource.
 */
export function getPresetMask(key: keyof typeof DEFAULT_PERM): number {
    return DEFAULT_PERM[key] ?? 0;
}
