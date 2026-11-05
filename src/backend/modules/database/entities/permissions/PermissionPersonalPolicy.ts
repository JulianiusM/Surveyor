import {Column, Entity, Index} from 'typeorm';
import type {EntityType} from '../../../../../types/UtilTypes';
import {NumericProfileBase} from '../abstract/Base';
import {PermissionPolicyColumns} from '../abstract/PermissionRecord';

/** Personal policy identity and attribution survive removing the last explicit decision. */
@Entity('permission_personal_policies')
@Index('uk_permission_personal_subject', ['resourceType', 'resourceId', 'profile'], {unique: true})
export class PermissionPersonalPolicy extends NumericProfileBase {
    @Column(() => PermissionPolicyColumns, {prefix: false})
    policyData!: PermissionPolicyColumns;

    @Column('varchar', {name: 'resource_type', length: 32})
    resourceType!: EntityType;

    @Column('char', {name: 'resource_id', length: 36})
    resourceId!: string;

    // Preserve the existing personal-header attribution without changing its meaning or FK behavior.
    @Column('int', {name: 'created_by', nullable: true})
    createdBy?: number | null;
}
