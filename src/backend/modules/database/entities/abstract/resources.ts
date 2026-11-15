/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns shared database bases for resource roots, their item collections and Profile assignments.
 * Activity plans, Packing lists and Drivers lists select the UUID or numeric item branch appropriate
 * to their existing physical schema. Concrete entities provide relationship decorators and collections;
 * these bases supply common metadata/contracts without implementing feature admission or persistence operations.
 */

import {Column, JoinColumn, ManyToOne, RelationId} from 'typeorm';
import type {EntityBase} from '../../../../../types/server/UserTypes';
import type {EntityItemAssignment, DefaultRelationEntity, DefaultItemAssignmentRelationEntity, DefaultItemRelationEntity} from '../../../../../types/server/EntityTypes';
import {Profile} from '../user/Profile';
import {UuidBase, BaseEntityItem} from './tracking';
import {NumericProfileBase, UuidProfileBase, NumericProfileEntityItem, UuidProfileEntityItem} from './profiles';

/**
 * Defines a UUID resource root with title, description, header image and direct archive state.
 * The owner Profile relation retains its cascading lifecycle; linked Event archival is derived by readers
 * rather than copied into this row. Feature operations own authority, writes and restore behavior.
 */
export abstract class BaseEntity extends UuidBase implements EntityBase {

    /**
     * The root's own archival timestamp; NULL means no direct archival.
     * A linked event's archival is derived when read instead of copied here, so
     * restoring that event does not erase a child's independent archive choice.
     * This is ordinary metadata, not a TypeORM soft-delete column: archived roots
     * remain available to the existing queries, permissions and direct-page routes.
     */
    @Column("datetime", {name: "archived_at", nullable: true})
    archivedAt!: Date | null;

    @Column("varchar", {name: "title", length: 255})
    title!: string;

    @Column("text", {name: "description", nullable: true})
    description?: string | null;

    @Column("varchar", {name: "header_img", length: 255, nullable: true})
    headerImg?: string | null;

    @RelationId((a: BaseEntity) => a.owner)
    ownerId!: string;

    @ManyToOne(() => Profile, {
        onDelete: "CASCADE",
        onUpdate: "CASCADE",
    })
    @JoinColumn([{name: "owner_id", referencedColumnName: "id"}])
    owner!: Profile;
}

/**
 * Connects resource-root metadata with the shared item and assignment collection contract.
 * Concrete list and plan entities supply the ORM relationships; this base does not load or mutate collections.
 */
export abstract class DefaultEntity extends BaseEntity implements DefaultRelationEntity {
    abstract assignments: EntityItemAssignment[];
    abstract items: BaseEntityItem[];
}

/**
 * Connects a Profile-owned numeric item with its resource root and assignments.
 * Concrete entities supply the physical foreign keys and collection decorators while shared operations
 * use the abstract relation names to work across compatible list features.
 */
export abstract class NumericDefaultEntityItem extends NumericProfileEntityItem implements DefaultItemRelationEntity {
    abstract assignments: EntityItemAssignment[];
    abstract entity: BaseEntity;
    abstract entityId: string;
}

/**
 * Connects a Profile-owned UUID item with its resource root and assignments.
 * Concrete entities supply the physical foreign keys and collection decorators while shared operations
 * use the abstract relation names to work across compatible list and Activity features.
 */
export abstract class UuidDefaultEntityItem extends UuidProfileEntityItem implements DefaultItemRelationEntity {
    abstract assignments: EntityItemAssignment[];
    abstract entity: BaseEntity;
    abstract entityId: string;
}

/**
 * Defines the common root/item references of a numeric Profile assignment.
 * ItemId preserves the concrete item key type; subclasses provide the actual root/item relationships
 * and deletion behavior rather than introducing a second shared persistence implementation.
 */
export abstract class DefaultNumericEntityItemAssignment<ItemId extends string | number = string>
    extends NumericProfileBase implements DefaultItemAssignmentRelationEntity<ItemId> {
    abstract entity: BaseEntity;
    abstract entityId: string;
    abstract item: BaseEntityItem;
    abstract itemId: ItemId;
}

/**
 * Defines the common root/item references of a UUID Profile assignment.
 * ItemId preserves the concrete item key type; subclasses provide the actual root/item relationships
 * and deletion behavior rather than introducing a second shared persistence implementation.
 */
export abstract class DefaultUuidEntityItemAssignment<ItemId extends string | number = string>
    extends UuidProfileBase implements DefaultItemAssignmentRelationEntity<ItemId> {
    abstract entity: BaseEntity;
    abstract entityId: string;
    abstract item: BaseEntityItem;
    abstract itemId: ItemId;
}
