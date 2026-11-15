/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns the reusable Profile attribution branches for persistent records and described items.
 * Assignments and feature items inherit the same profile_id relation and cascading lifecycle metadata.
 * Tracking and identity remain in the Profile-independent base family so importing Profile cannot
 * initialize a class before its superclass. These mappings perform no permission or ownership admission.
 */

import {JoinColumn, ManyToOne, RelationId} from 'typeorm';
import {Profile} from '../user/Profile';
import {NumericBase, UuidBase, NumericDescriptionEntityItem, UuidDescriptionEntityItem} from './tracking';

/**
 * Adds Profile attribution to a tracked numeric record.
 * The actual profile_id foreign key cascades updates and deletion; feature code decides who may create it.
 */
export abstract class NumericProfileBase extends NumericBase {
    @RelationId((a: NumericProfileBase) => a.profile)
    profileId!: string;

    @ManyToOne(() => Profile, {onDelete: "CASCADE", onUpdate: "CASCADE"})
    @JoinColumn({name: "profile_id", referencedColumnName: "id"})
    profile!: Profile;
}

/**
 * Adds Profile attribution to a tracked UUID record.
 * The actual profile_id foreign key cascades updates and deletion; feature code decides who may create it.
 */
export abstract class UuidProfileBase extends UuidBase {
    @RelationId((a: UuidProfileBase) => a.profile)
    profileId!: string;

    @ManyToOne(() => Profile, {onDelete: "CASCADE", onUpdate: "CASCADE"})
    @JoinColumn({name: "profile_id", referencedColumnName: "id"})
    profile!: Profile;
}

/**
 * Attributes a described numeric item to its owning Profile.
 * The relation preserves the common item metadata and deletes dependent items when that Profile is deleted.
 */
export abstract class NumericProfileEntityItem extends NumericDescriptionEntityItem {
    @RelationId((a: NumericProfileEntityItem) => a.profile)
    profileId!: string;

    @ManyToOne(() => Profile, {onDelete: "CASCADE", onUpdate: "CASCADE"})
    @JoinColumn({name: "profile_id", referencedColumnName: "id"})
    profile!: Profile;
}

/**
 * Attributes a described UUID item to its owning Profile.
 * The relation preserves the common item metadata and deletes dependent items when that Profile is deleted.
 */
export abstract class UuidProfileEntityItem extends UuidDescriptionEntityItem {
    @RelationId((a: UuidProfileEntityItem) => a.profile)
    profileId!: string;

    @ManyToOne(() => Profile, {onDelete: "CASCADE", onUpdate: "CASCADE"})
    @JoinColumn({name: "profile_id", referencedColumnName: "id"})
    profile!: Profile;
}
