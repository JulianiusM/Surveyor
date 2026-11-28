/**
 * Maps optional Event-inheritance pair selections belonging to normalized permission storage.
 * Exact capability/responsibility strings use the shared strict byte codec and logical limits.
 * The two mandatory positive connection Uses are evaluated independently and have no optional row.
 */

import {UUID_COLUMN_OPTIONS} from '../../utils/uuidColumns';
import {Entity, PrimaryColumn} from 'typeorm';
import type {EntityType} from '../../../../../types/shared/UtilityTypes';
import {PERMISSION_IDENTIFIER_BYTE_LIMITS, permissionIdentifierTransformer} from '../../utils/permissionPolicyEncoding';
import {TrackedBase} from '../abstract/tracking';

/**
 * Stores a tracked composite key of resource type/UUID and one exact capability/responsibility pair.
 * It introduces no header UUID or copied effective grant. Permission feature operations decide
 * resource scope and association eligibility; DBAL services supply locked reads and persistence
 * for those decisions before the feature interprets or changes the selection.
 */
@Entity('permission_acceptances')
export class PermissionAcceptance extends TrackedBase {
    @PrimaryColumn('varchar', {name: 'resource_type', length: 32})
    resourceType!: EntityType;

    @PrimaryColumn({...UUID_COLUMN_OPTIONS, name: 'resource_id'})
    resourceId!: string;

    @PrimaryColumn('varbinary', {length: PERMISSION_IDENTIFIER_BYTE_LIMITS.capability, transformer: permissionIdentifierTransformer('capability')})
    capability!: string;

    @PrimaryColumn('varbinary', {length: PERMISSION_IDENTIFIER_BYTE_LIMITS.responsibility, transformer: permissionIdentifierTransformer('responsibility')})
    responsibility!: string;
}
