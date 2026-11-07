import {Column} from 'typeorm';
import type {EntityType} from '../../../../../types/UtilTypes';
import type {StoredCanonicalPolicyDocument} from '../../../../../types/PermissionCompiledTypes';
import {UuidBase} from './TrackedBase';

/** Shared physical identity for resource-owned permission records; it is not a resource registry. */
export abstract class PermissionResourceRecord extends UuidBase {
    // A polymorphic reference is checked against the real root by the locked DBAL operation.
    @Column('varchar', {name: 'resource_type', length: 32})
    resourceType!: EntityType;

    @Column('char', {name: 'resource_id', length: 36})
    resourceId!: string;
}

/** Every policy row atomically stores its canonical value and matching compiled projection.
 * Empty cells and empty vectors represent an empty policy; storage needs no NULL placeholder. */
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
