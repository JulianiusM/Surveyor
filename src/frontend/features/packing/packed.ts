/**
 * Owns the Packing feature's browser-local Packed checklist keys and storage outcomes.
 * PackingPage reads and writes these personal checkbox choices without changing assignments or server data.
 * The helpers distinguish a working missing key from unavailable storage, letting the page retain its current-tab
 * choice and show recovery feedback rather than silently treating a storage failure as an unchecked item.
 */

import type {PackingPackedRead} from '../../../types/browser/FrontendListTypes';

/**
 * Build the established local-storage key for one list/item pair supplied by PackingPage.
 * The identifiers are used verbatim to preserve existing saved checkboxes; the returned key contains no actor
 * or server permission state and does not read or write storage.
 */
export function packedStorageKey(listId: string, itemId: string): string {
    return `packed_${listId}_${itemId}`;
}

/**
 * Read the supplied list/item key from an optional browser storage reader.
 * Return packed=true only for the stored marker '1'; a readable missing/other value is an available unchecked
 * result. An absent facility or thrown read returns available=false so the page can preserve its local choice
 * and warning. Storage exception text is deliberately excluded from the returned presentation contract.
 */
export function readPacked(storage: Pick<Storage, 'getItem'> | undefined, listId: string, itemId: string): PackingPackedRead {

    // A rejected browser storage getter arrives as an absent facility. A working
    // getItem returning null is different: it authoritatively means unchecked.
    if (!storage) return {packed: false, available: false};

    try {
        return {packed: storage.getItem(packedStorageKey(listId, itemId)) === '1', available: true};
    } catch {

        // Do not leak browser exception text or silently overwrite a local choice.
        // The caller must keep the unavailable-read warning until recovery succeeds.
        return {packed: false, available: false};
    }
}

/**
 * Persist one explicit checkbox value for the supplied list/item through the optional storage writer.
 * Checked writes the established '1' marker; unchecked removes the key. Return false when the facility is absent
 * or throws so PackingPage can retain the chosen value and offer explicit recovery. This helper performs no
 * server request, background retry or assignment change.
 */
export function writePacked(storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined, listId: string,
    itemId: string, packed: boolean): boolean {

    // Missing browser storage leaves the page's in-memory checkbox as the only current choice.
    if (!storage) return false;

    try {

        // Preserve the key/value and removal contract for both checked and
        // unchecked changes. No server/profile state participates in this operation.
        const key = packedStorageKey(listId, itemId);
        if (packed) storage.setItem(key, '1');
        else storage.removeItem(key);
        return true;
    } catch {

        // A quota/security failure must remain visible even if reads still work.
        // The caller retains the selected value until explicit Retry or departure.
        return false;
    }
}
