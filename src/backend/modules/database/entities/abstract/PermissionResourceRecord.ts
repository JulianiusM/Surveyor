import {Column} from 'typeorm';
import type {EntityType} from '../../../../../types/UtilTypes';
import {UuidBase} from './UuidBase';

/** Provides UUID identity and qualified root references for permission-owned records. */

/** Shared physical identity for resource-owned permission records; it is not a resource registry. */
export abstract class PermissionResourceRecord extends UuidBase {

    // A polymorphic reference is checked against the real root by the locked DBAL operation.
    @Column('varchar', {name: 'resource_type', length: 32})
    resourceType!: EntityType;

    @Column('char', {name: 'resource_id', length: 36})
    resourceId!: string;
}
