import {Column, Entity, Index} from 'typeorm';
import {PermissionPolicyColumns, PermissionResourceRecord} from '../abstract/PermissionRecord';

/** One local resource-owned group, independent of any personal or audience header. */
@Entity('permission_groups')
@Index('idx_permission_group_resource', ['resourceType', 'resourceId'])
export class PermissionGroup extends PermissionResourceRecord {
    @Column(() => PermissionPolicyColumns, {prefix: false})
    policyData!: PermissionPolicyColumns;

    @Column('varchar', {length: 255})
    name!: string;
}
