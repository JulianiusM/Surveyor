import {Entity, PrimaryColumn} from 'typeorm';
import type {EntityType} from '../../../../../types/UtilTypes';
import type {PermissionCapabilityId, PermissionResponsibility} from '../../../../../types/PermissionPolicyTypes';
import {PERMISSION_RESPONSIBILITIES} from '../../../permissions/values';
import {TrackedBase} from '../abstract/TrackedBase';

/** Optional exact accepted pairs only; the mandatory positive connection floor is not a row. */
@Entity('permission_acceptances')
export class PermissionAcceptance extends TrackedBase {
    @PrimaryColumn('varchar', {name: 'resource_type', length: 32})
    resourceType!: EntityType;

    @PrimaryColumn('char', {name: 'resource_id', length: 36})
    resourceId!: string;

    @PrimaryColumn('varchar', {length: 96, charset: 'utf8mb4', collation: 'utf8mb4_bin'})
    capability!: PermissionCapabilityId;

    @PrimaryColumn('enum', {enum: [...PERMISSION_RESPONSIBILITIES]})
    responsibility!: PermissionResponsibility;
}
