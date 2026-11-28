/**
 * Owns Packing/Drivers item creation and sparse persistence shared by direct, legacy-versioned and prepared normalized commands.
 * Adapters supply already admitted fields and, for versioned commands, the actual held item/manager.
 * Preserve raw numeric drafts, unchanged-value detection, direct vanished-row errors and Packing's
 * separate Everyone acknowledgement. Existing DBAL writers retain sparse-column behavior and dependent
 * assignments; this owner creates no authority, transaction, response or new numeric interpretation.
 */

import type {ListItemCreationFields, ListItemCreationOptions, ListItemPatchContext, ListItemPatches, ListType} from '../../../../types/server/ListTypes';
import type {PackingItem} from '../../database/entities/packing/PackingItem';
import type {DriversItem} from '../../database/entities/drivers/DriversItem';

import * as packing from '../../database/services/lists/PackingService';
import * as drivers from '../../database/services/lists/DriverService';
import {APIError} from '../../lib/errors';
import {generateUniqueId} from '../../lib/identity/generation';

/**
 * Persist an admitted sparse item patch using its feature's existing direct or held-manager semantics.
 * Direct edits always issue their original write; versioned edits compare submitted fields with the
 * locked item and skip unchanged values. Packing's direct Everyone operation keeps its raw flag update
 * and vanished-row acknowledgement. Raw number-control strings pass unchanged to the established DBAL,
 * whose database rounding/range behavior remains authoritative; capacity changes never remove people.
 */
export async function applyListItemPatch<Type extends ListType>(type: Type, itemId: string,
    fields: ListItemPatches[Type], context: ListItemPatchContext<Type>): Promise<boolean> {
    if (type !== 'packing' && type !== 'drivers') throw new TypeError('Unsupported list item source');
    const changed = context.kind === 'direct'
        || Object.entries(fields).some(([key, value]) => (Reflect.get(context.item, key) ?? null) !== value);
    if (!changed) return false;

    // The direct Everyone collector deliberately forwards even an omitted/raw flag to its old column update.
    if (type === 'packing' && context.kind === 'direct' && 'acknowledgeMissing' in context && context.acknowledgeMissing) {
        await packing.togglePackingItemRequiredByAll(itemId, (fields as ListItemPatches['packing']).requiredByAll!);
        return true;
    }

    // Keep the single transport-to-persistence assertion here. It changes no scalar and adds no converter.
    const manager = context.kind === 'versioned' ? context.manager : undefined;
    const saved = type === 'packing'
        ? await packing.updatePackingItem(itemId, {...fields} as Partial<PackingItem>, manager)
        : await drivers.updateDriversItem(itemId, {...fields} as Partial<DriversItem>, manager);
    if (!saved && context.kind === 'direct') throw new APIError('Unknown error while saving', context.body, 500);
    return true;
}

/**
 * Create one admitted new item using the existing family's position/default behavior and actual creator Profile.
 * Allocate the create-only candidate before the established position lookup. Packing direct Quick Add
 * retains an omitted position/default zero; its ordered variant uses the next stored position. Drivers
 * retains a supplied precomputed position or its own numeric last-position fallback. Persistence receives
 * unchanged fields and the optional existing manager; this writer neither grants Add nor starts a new outer transaction.
 */
export async function createListItem(type: ListType, listId: string, fields: ListItemCreationFields[ListType],
    profileId: string, options: ListItemCreationOptions): Promise<string> {
    if (type !== 'packing' && type !== 'drivers') throw new TypeError('Unsupported list item source');
    const itemId = generateUniqueId();

    // Keep the original family's distinct position calculation; direct Packing never adopts Drivers' fallback.
    if (type === 'packing') {
        const pos = options.transport === 'versioned'
            ? Math.max(0, await packing.getLastPackingItemNumber(listId, options.manager)) + 1 : undefined;
        await packing.createPackingItem(listId, {...fields, id: itemId, ...(pos !== undefined ? {pos} : {})}, profileId, options.manager);
    } else {
        const pos = options.position ?? (Number(await drivers.getLastDriversItemNumber(listId, options.manager)) || 0) + 1;
        await drivers.createDriversItem(listId, profileId, {...fields, id: itemId, pos}, options.manager);
    }
    return itemId;
}
