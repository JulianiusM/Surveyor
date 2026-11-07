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

import type {CombEntityType, EntityType, EntityItemType, PartialRecord} from './UtilTypes';
import type {Request} from 'express';
import type {PERM} from '../backend/modules/lib/permissions';
import type {User} from '../backend/modules/database/entities/user/User';
import type {Guest} from '../backend/modules/database/entities/user/Guest';
import type {Profile} from '../backend/modules/database/entities/user/Profile';
import type {EntityAdminAssignment} from '../backend/modules/database/entities/permissions/EntityAdminAssignment';
import type {EntityPermissions} from '../backend/modules/database/entities/permissions/EntityPermissions';
import type {EventRegistration} from '../backend/modules/database/entities/event/EventRegistration';
import type {Event} from '../backend/modules/database/entities/event/Event';
import type {EntityManager} from 'typeorm';
import type {EntityPropertyField} from './EntityPropertyTypes';

export type AdministratorProfileReference = {
    id: string;
    profileId: string;
};

/** Existing mask-based storage remains live until the permission cutover. */
export interface LegacyPermissionTarget {
    entityType: CombEntityType;
    entityId: string;
}

export interface LegacyPermissionRow extends LegacyPermissionTarget {
    audience: Audience;
    perms: number;
}

export interface LegacyPermissionDefaults {
    guest?: number;
    participant?: number;
    authenticated?: number;
    public?: number;
}

export type ErrorAdapter = {
    forbidden: () => never;
};

export type PermissionSubjectGetter = (req: Request) => Promise<Subject> | Subject;

export type PermType = keyof typeof PERM;

/** A field's own grant and deliberate any-of parent fallback share one declaration. */
export interface PermissionFieldRule {
    permission: PermType;
    parent?: PermType | PermType[];
}

/** Normalized administrator intent shared by direct and versioned controller adapters. */
export type EntityAdministratorCommand = {
    kind: 'add' | 'update';
    mask?: number;
    createdBy?: number;
} | {kind: 'remove'};

/** Domain evidence; each transport retains its own existing error presentation. */
export type EntityAdministratorOutcome = 'saved' | 'profile-missing' | 'mask-required';

/** Compare a loaded grant without selecting persistence or changing request authority.
 * A real row with a zero mask remains distinct from an absent grant. */
export type EntityAdministratorGrantReview = (mask: number | null, exists: boolean) => void;

export type GetResource = (req: Request) => any;

export type GetAdditional = (req: Request) => any[];

export type EntityGetter = (req: Request) => Promise<EntityDescriptor> | EntityDescriptor;

export type ItemGetter = (req: Request) => Promise<ItemDescriptor[]> | ItemDescriptor[];

export type ItemWithParentGetter = (req: Request) => Promise<ItemSubject> | ItemSubject;

type DescriptorBase = {
    entityId: string;
    ownerId?: string | null;
    eventId?: string | null;
}

export type EntityDescriptor = DescriptorBase & {
    entityType: EntityType;
};

export type ItemDescriptor = DescriptorBase & {
    entityType: EntityItemType;
};

export type ItemSubject = {
    item: ItemDescriptor;
    parent: EntityDescriptor; // parent is the entity
};

export type Subject = { kind: 'entity'; entity: EntityDescriptor } | {
    kind: 'item';
    item: ItemDescriptor;
    parent: EntityDescriptor
};

export type SessionLike = {
    auth?: {
        user?: Partial<User> & { id: number } | null,
        guest?: Partial<Guest> & { id: string } | null
    },
    profile?: Partial<Profile> & { id: string } | null
};

export type PermMeta = {
    key: string,
    bit: number,
    label: string,
}

export type PermPreset = {
    key: string,
    label: string,
    mask: number,
}

export type PermData = PartialRecord<Audience, number>

export type Audience = 'guest' | 'participant' | 'authenticated' | 'public';

/** Engine-provided one-bit candidate filter; the DBAL translates it without inferring policy. */
export interface EntityPermissionQueryScope {
    profileId: string | null;
    audiences: Exclude<Audience, 'participant'>[];
    requiredMask: number;
}

/** Batched legacy storage facts; only the permission engine interprets their masks and membership. */
export interface EntityPermissionInputs {
    individual: EntityAdminAssignment[];
    defaults: EntityPermissions[];
    /** Event IDs are qualified requested cache keys, not physical PK spelling for later writes. */
    registrations: Array<Pick<EventRegistration, 'id'> & {event: Pick<Event, 'id'>}>;
    /** Same requested-key contract as registrations, supplied by the actual Event identity owner. */
    ownedEvents: Array<Pick<Event, 'id'>>;
}

export type SaveOpts = {
    /** Optional caller-owned transaction; omitted by all existing direct callers. */
    manager?: EntityManager;
    /** Form collectors post permission keys; validated versioned commands supply numeric masks. */
    inputFormat?: 'permissionKeys' | 'masks';
    /** Name of the root field in the form body (default: "defaultPerms") */
    fieldBase?: string;
    /**
     * If true, audiences missing from the body are treated as mask 0 (clear).
     * If false (default), missing audiences are left unchanged.
     */
    clearMissing?: boolean;
    /** Which audiences to consider; default covers all. */
    audiences?: Audience[];
};

/** Small caches to avoid repeated calls within a request */
export type PermEngineCaches = {
    participant?: Map<string, boolean>;           // requested Event spelling -> qualified membership
    userPerms?: Map<string, number>;              // `${type}:${id}:${userId}` -> mask
    defaults?: Map<string, Record<string, number>>; // `${type}:${id}` -> defaults map
};

export type PermBundle = {
    entity: PermView,
    items: Map<string, PermView>,
    item: (id: string) => PermView,
    itemHas: (id: string, key: keyof typeof PERM) => boolean,
    itemAllow: (
        id: string,
        key: keyof typeof PERM,
        parentKey?: keyof typeof PERM | (keyof typeof PERM)[]
    ) => boolean,
    toJSON?: () => string,
}

export type PermMetaBundle = {
    permMeta: PermMeta[],
    defaultPerms: PermData,
    presets: PermPreset[],
}

/** Evaluated grants shared by feature controllers and permission bundles. */
export type PermView = {
    mask: number;
    parentMask: number;
    has: (k: keyof typeof PERM) => boolean;              // self only
    allow: (k: keyof typeof PERM, parentKey?: keyof typeof PERM | (keyof typeof PERM)[]) => boolean; // self OR parent
    all: (...keys: (keyof typeof PERM)[]) => boolean;    // all on self
    any: (...keys: (keyof typeof PERM)[]) => boolean;    // any on self
    bits: Record<string, boolean>;                       // quick flags
};

export type EntityAdministratorGrantReviewer = () => Promise<EntityAdministratorCommand | void>;

export type EntityPropertyPermissionEntry = [EntityPropertyField, PermType];

export type EntityAdministratorReviewOrder = 'profile-first' | 'review-first';
