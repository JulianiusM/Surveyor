/**
 * Maps local normalized permission Groups used by guarded policy editing and protected inspection.
 * Group home/name and policy value belong to this actual resource; direct membership is separately
 * mapped. Permission operations own current authority, complete-set comparison and lifetime changes.
 */

import {Column, Entity, Index} from 'typeorm';
import {PermissionPolicyColumns} from '../abstract/permissions';
import {PermissionResourceRecord} from '../abstract/permissions';

/**
 * Stores a resource-owned tracked UUID Group with its name and inline canonical/compiled policy.
 * It has no nested-Group or copied-personal-grant relationship. Empty policy cells do not remove
 * the Group's identity, name or independently managed direct membership.
 */
@Entity('permission_groups')
@Index('idx_permission_group_resource', ['resourceType', 'resourceId'])
export class PermissionGroup extends PermissionResourceRecord {
    @Column(() => PermissionPolicyColumns, {prefix: false})
    policyData!: PermissionPolicyColumns;

    @Column('varchar', {length: 255})
    name!: string;
}
