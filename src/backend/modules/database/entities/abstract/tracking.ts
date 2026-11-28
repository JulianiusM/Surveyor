/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns the database entity families for timestamps, generated identities and basic item metadata.
 * ORM entities use these inheritance branches when creating roots, profiles and dependent items.
 * This owner intentionally has no Profile import: identity metadata must initialize before Profile itself.
 * Ownership, concrete relationships and business rules belong to their separate entity and feature owners.
 */

import {Column, CreateDateColumn, PrimaryColumn, PrimaryGeneratedColumn, UpdateDateColumn} from 'typeorm';
import {UUID_COLUMN_OPTIONS} from '../../utils/uuidColumns';

/**
 * Embeds automatic creation and last-update timestamps in persistent records.
 * TypeORM owns both values; embedding without a prefix preserves existing physical column names.
 */
export class ModifyTracking {
    @CreateDateColumn({type: "timestamp", name: "created_at"})
    createdAt: Date;

    @UpdateDateColumn({type: "timestamp", name: "updated_at"})
    updatedAt: Date;
}

/**
 * Supplies the shared timestamp embedding inherited by application records.
 * It introduces no identifier or deletion behavior; concrete identity bases add those independently.
 */
export abstract class TrackedBase {
    @Column(() => ModifyTracking, {prefix: false})
    track: ModifyTracking;
}

/**
 * Supplies a generated integer identifier and ordinary row timestamps.
 * Numeric policy headers, users and dependent records inherit it without changing their existing keys.
 */
export abstract class NumericBase extends TrackedBase {
    @PrimaryGeneratedColumn({type: "int", name: "id"})
    id!: number;
}

/**
 * Supplies a plain canonical UUID primary key and ordinary row timestamps.
 * Profiles, guests and resource roots reuse this metadata without acquiring ownership relationships.
 * Their creation DBAL owners allocate IDs through the shared generator before INSERT; TypeORM never
 * substitutes an engine-specific UUID type or generates an identity while hydrating an entity.
 */
export abstract class UuidBase extends TrackedBase {
    @PrimaryColumn({...UUID_COLUMN_OPTIONS, name: 'id'})
    id!: string;
}

/**
 * Supplies the common title and timestamp fields of resource items.
 * It deliberately leaves identity, description and Profile attribution to the appropriate item family.
 */
export abstract class BaseEntityItem extends TrackedBase {
    @Column("varchar", {name: "title", length: 255})
    title!: string;
}

/**
 * Adds generated integer identity to titled tracked items.
 * Use this branch for items whose existing database keys are numeric; it has no Profile relationship.
 */
export abstract class NumericEntityItem extends BaseEntityItem {
    @PrimaryGeneratedColumn({type: "int", name: "id"})
    id!: number;
}

/**
 * Adds a plain canonical UUID primary key to titled tracked items.
 * Creation owners supply IDs explicitly through the shared generator, retaining ordinary title and
 * timestamp behavior without a constructor initializer, listener or driver-dependent generated column.
 */
export abstract class UuidEntityItem extends BaseEntityItem {
    @PrimaryColumn({...UUID_COLUMN_OPTIONS, name: 'id'})
    id!: string;
}

/**
 * Adds optional long-form descriptive content to a numeric titled item.
 * The nullable text column preserves absent descriptions independently of later Profile attribution.
 */
export abstract class NumericDescriptionEntityItem extends NumericEntityItem {
    @Column("text", {name: "description", nullable: true})
    description?: string | null;
}

/**
 * Adds optional long-form descriptive content to a UUID titled item.
 * The nullable text column preserves absent descriptions independently of later Profile attribution.
 */
export abstract class UuidDescriptionEntityItem extends UuidEntityItem {
    @Column("text", {name: "description", nullable: true})
    description?: string | null;
}
