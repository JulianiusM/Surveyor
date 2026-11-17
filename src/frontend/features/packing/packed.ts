/**
 * Owns browser-local Packed checklist identities and storage outcomes for PackingPage.
 * One finite key snapshot per admitted list recognizes historical UUID case aliases through the
 * shared identity owner. Reads preserve conflicting evidence; explicit edits address every known
 * alias without touching unknown keys or server data. Storage failures remain visible so the page
 * retains its current-tab choice and offers deliberate Retry, never automatic preference writes.
 */

import {canonicalUuid, isUuidIdentity} from '../../../common/lib/uuid';
import type {PackingPackedKeySnapshot, PackingPackedRead, PackingPackedStorageReader} from '../../../types/browser/FrontendListTypes';

/**
 * Build the canonical key for one admitted list/item UUID pair. This preserves the established
 * Packed prefix and marker contract while making uppercase request aliases identify the same choice.
 * Malformed identifiers throw before storage access; no actor or server permission state enters a key.
 */
export function packedStorageKey(listId: string, itemId: string): string {
    return `packed_${canonicalUuid(listId)}_${canonicalUuid(itemId)}`;
}

/**
 * Capture existing feature-owned UUID keys once for the current admitted list scope.
 * Read the initial storage extent and inspect each position at most once, retaining exact alias names.
 * Unknown keys remain outside the snapshot. Absent storage, an invalid extent or any enumeration
 * failure returns unavailable evidence; this operation performs no storage mutation or retry.
 */
export function capturePackedKeys(storage: PackingPackedStorageReader | undefined, listId: string): PackingPackedKeySnapshot {
    const canonicalList = canonicalUuid(listId);
    const aliases = new Map<string, string[]>();
    if (!storage) return {listId: canonicalList, aliases, available: false};

    try {

        // The captured finite extent bounds this scope's inventory even if another tab changes storage.
        const extent = storage.length;
        if (!Number.isSafeInteger(extent) || extent < 0) return {listId: canonicalList, aliases, available: false};
        for (let index = 0; index < extent; index++) {
            const key = storage.key(index);
            if (key === null) return {listId: canonicalList, aliases, available: false};
            if (!key.startsWith('packed_')) continue;
            const parts = key.slice('packed_'.length).split('_');
            if (parts.length !== 2 || !isUuidIdentity(parts[0]) || !isUuidIdentity(parts[1])) continue;
            if (canonicalUuid(parts[0]) !== canonicalList) continue;

            // Keep only this list's real UUID aliases, grouped through the same owner used by persistence.
            const item = canonicalUuid(parts[1]);
            const keys = aliases.get(item) ?? [];
            if (!keys.includes(key)) keys.push(key);
            aliases.set(item, keys);
        }
        return {listId: canonicalList, aliases, available: true};
    } catch {

        // A partial inventory cannot safely declare an absent preference or retire every old alias.
        return {listId: canonicalList, aliases, available: false};
    }
}

/**
 * Read canonical and captured historical keys without changing any saved choice.
 * A readable missing key means unchecked; present aliases must agree on the established '1' marker.
 * Conflicting aliases or storage failure return unavailable evidence so PackingPage preserves its
 * current-tab choice and warning. Simple direct callers may omit the optional historical snapshot.
 */
export function readPacked(storage: Pick<Storage, 'getItem'> | undefined, listId: string, itemId: string,
    snapshot?: PackingPackedKeySnapshot): PackingPackedRead {
    if (!storage) return {packed: false, available: false};

    try {

        // An unavailable or unrelated snapshot supplies no authoritative baseline for this list.
        if (snapshot && (!snapshot.available || snapshot.listId !== canonicalUuid(listId))) return {packed: false, available: false};
        const canonicalKey = packedStorageKey(listId, itemId);
        const aliases = snapshot?.aliases.get(canonicalUuid(itemId)) ?? [];
        let selected: boolean | undefined;
        for (const key of new Set([canonicalKey, ...aliases])) {
            const value = storage.getItem(key);
            if (value === null) continue;
            const choice = value === '1';
            if (selected !== undefined && choice !== selected) return {packed: false, available: false};
            selected = choice;
        }
        return {packed: selected ?? false, available: true};
    } catch {

        // Exception text stays private, and a failed read never becomes an unchecked saved preference.
        return {packed: false, available: false};
    }
}

/**
 * Persist one deliberate Packed edit and retire all captured aliases of that same logical preference.
 * Checked writes canonical '1'; unchecked removes canonical and historical keys. Unknown keys remain.
 * A partial failure returns false so the page keeps its selected value pending explicit Retry instead
 * of rereading a surviving alias as a new choice. This operation never makes a server request.
 */
export function writePacked(storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined, listId: string,
    itemId: string, packed: boolean, snapshot?: PackingPackedKeySnapshot): boolean {
    if (!storage) return false;

    try {

        // Refuse mutation when alias discovery is incomplete or belongs to another admitted list.
        if (snapshot && (!snapshot.available || snapshot.listId !== canonicalUuid(listId))) return false;
        const key = packedStorageKey(listId, itemId);
        if (packed) storage.setItem(key, '1');
        else storage.removeItem(key);

        // Remove only recognized captured aliases after writing the explicit canonical choice.
        for (const alias of snapshot?.aliases.get(canonicalUuid(itemId)) ?? []) {
            if (alias !== key) storage.removeItem(alias);
        }
        return true;
    } catch {

        // Even if an earlier storage mutation succeeded, the page must retain its pending local value.
        return false;
    }
}
