/**
 * Supplies explicit legacy method grants to direct organizer-invoice integration fixtures.
 * The finite predicate view models only caller-selected grants and optional item fallback; its numeric fields
 * are grant counts, not real permission masks. Real persistence and feature admission remain with the case.
 */
import type {PermBundle, PermType, PermView} from "../../src/types/server/PermissionTypes";

/** Supply controlled entity/item grants for the selected item ID; absent item lookups retain only the entity fallback. */
export function createPermissionBundle(
    allowed: PermType[],
    itemAllowed: PermType[] = [],
    itemId = "item-1",
): PermBundle {
    const entity = createPermView(allowed);
    const item = createPermView(itemAllowed, entity);
    const items = new Map<string, PermView>([[itemId, item]]);
    return {
        entity,
        items,

        /** Return the selected item view or a new empty local view with the same entity fallback. */
        item: (id: string) => items.get(id) ?? createPermView([], entity),

        /** Check only the selected item's local grant, without applying its parent fallback. */
        itemHas: (id: string, key: PermType) =>
            (items.get(id) ?? createPermView([], entity)).has(key),

        /** Check the selected item's local grant or its explicitly selected entity fallback keys. */
        itemAllow: (id: string, key: PermType, parentKey?: PermType | PermType[]) =>
            (items.get(id) ?? createPermView([], entity)).allow(key, parentKey),
    };
}

/** Build the finite fixture predicate view; numeric mask fields are grant counts, and only allow consults parent grants. */
function createPermView(allowed: PermType[], parent?: PermView): PermView {
    const view = {
        mask: allowed.length,
        parentMask: parent?.mask ?? 0,

        /** Report membership in this view's supplied local grant list only. */
        has: (key: PermType) => allowed.includes(key),

        /** Accept the requested local key or any chosen parent key, defaulting parent comparison to that same key. */
        allow: (key: PermType, parentKey?: PermType | PermType[]) => {
            const parentKeys = parentKey
                ? Array.isArray(parentKey)
                    ? parentKey
                    : [parentKey]
                : [key];
            return (
                allowed.includes(key) ||
                parentKeys.some((candidate) => parent?.has(candidate))
            );
        },

        /** Require every requested key in the local grant list; an empty request retains Array.every's true result. */
        all: (...keys: PermType[]) => keys.every((key) => allowed.includes(key)),
        bits: Object.fromEntries(allowed.map((key) => [key, true])),
    } as PermView;

    // Install the interface's any predicate with the same local-only scope; no keys produces false.
    view["\u0061ny" as keyof PermView] = ((...keys: PermType[]) =>
        keys.some((key) => allowed.includes(key))) as never;
    return view;
}
