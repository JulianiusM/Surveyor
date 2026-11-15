/**
 * Owns pure identity, collection and arithmetic contracts shared by application features.
 * Browser-safe helpers and backend adapters use the same values without importing ORM, Express,
 * filesystem or private request types. Persistence callbacks remain in the server utility owner.
 */

import type {ApiOperationMap, EntityRootTypeContract} from './ApiSchemas';




export type UrlSpan = {
    start: number;
    end: number;
};

export type MappedUrl = {
    value: string;
    source: UrlSpan[];
    offset: number;
};

export type UtilityIdentityRow = {
    id: string;
};

export type AttendanceDateRange = {
    arrivalDate: string | null;
    departureDate: string | null;
};

export type IdInput = string | number;

export type Maybe<T> = T | null | undefined;

export type PartialRecord<K extends PropertyKey, T> = { [P in K]?: T };

export type UserKey = "user";

export type GuestKey = "guest";

export type WithRequired<T, K extends keyof T> = T & { [P in K]-?: T[P] };

export type UserOrGuestKey = UserKey | GuestKey;

/** Pure money inputs shared by materialized pool totals and allocation. */
export interface InvoiceCostInput {
    status: string;
    amount: string | number;
    correctedAmount?: string | number | null;
}

export interface InvoiceAdjustmentInput {
    amount: string | number;
    subtractFromPool: boolean;
}

export interface InvoiceCostTotals {
    invoiceTotal: number;
    openAmount: number;
    extraAmount: number;
    subtractiveAmount: number;
}

/** Features select eligible rows before applying shared counter arithmetic. */
export interface ListCounterItem {
    id: string;
    maxAssignees?: number | null;
    assignedCount: number;
}

export interface ListCounterAssignee {
    profileId?: string | null;
    name?: string;
}

// Discriminated union for "exactly one party relation"
export type DualParty<L extends string, R extends string> =
    | { kind: L; id: Maybe<IdInput> }
    | { kind: R; id: Maybe<IdInput> };

export type EntityType = EntityRootTypeContract;

export type EntityItemType = (typeof import('../../common/lib/entityIdentity').ENTITY_ITEMS)[keyof typeof import('../../common/lib/entityIdentity').ENTITY_ITEMS];

/** Conventional registry keys preserve each root's exact generated identity without a second name/value list. */
export type EntityTypeRegistry = {[Type in EntityType as Uppercase<Type>]: Type};

export type CombEntityType = EntityType | EntityItemType;

/**
 * Select the existing UUID reference string from one supplied application value for shared indexing/grouping helpers.
 * The helper, rather than this selector contract, owns UUID-value normalization and collision/completeness behavior.
 * Selecting a reference does not validate authority, rewrite a physical database key or create another identity.
 */
export type UuidIdentitySelector<Value> = (value: Value) => string;

/** A persisted item count shared by activity and packing projections. */
export interface ItemAssignmentCount {
    assignedCount: number;
}

/** Event child operations admit only their finite authored host set; a new root type gains no association implicitly. */
export type EventChildType = ApiOperationMap['deleteEventChild']['parameters']['path']['entityType'];
