/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns reusable metadata shared by normalized permission policy and resource-owned records.
 * Policy rows embed canonical decisions together with the writer-produced compiled projection; Group
 * and Link rows inherit the actual resource reference. These definitions preserve existing table fields
 * and row identities; locked DBAL operations validate referenced roots and feature owners decide authority.
 */

import {UUID_COLUMN_OPTIONS} from '../../utils/uuidColumns';
import {Column} from 'typeorm';
import type {EntityType} from '../../../../../types/shared/UtilityTypes';
import type {StoredCanonicalPolicyDocument} from '../../../../../types/server/PermissionTypes';
import {UuidBase} from './tracking';

/**
 * Embeds one policy document and its matching layout/Allow/Deny vectors in the owning row.
 * Writers replace these fields together; an empty policy uses empty cells/vectors rather than NULL
 * or a separate payload identity. Automatic timestamps remain on the containing policy record.
 */
export class PermissionPolicyColumns {
    @Column('json', {name: 'policy_json'})
    canonical!: StoredCanonicalPolicyDocument;

    @Column('varchar', {name: 'policy_layout', length: 64})
    layout!: string;

    @Column('longblob', {name: 'policy_allow'})
    allow!: Buffer;

    @Column('longblob', {name: 'policy_deny'})
    deny!: Buffer;
}

/**
 * Adds the resource type and physical root UUID to a tracked UUID permission record.
 * The reference is polymorphic and is checked against the real locked root by DBAL operations;
 * it is not a new resource registry or an independently authoritative permission relationship.
 */
export abstract class PermissionResourceRecord extends UuidBase {

    // A polymorphic reference is checked against the real root by the locked DBAL operation.
    @Column('varchar', {name: 'resource_type', length: 32})
    resourceType!: EntityType;

    @Column({...UUID_COLUMN_OPTIONS, name: 'resource_id'})
    resourceId!: string;
}
