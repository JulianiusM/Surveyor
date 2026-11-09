import {Column, Entity, Index, JoinColumn, ManyToOne, RelationId} from 'typeorm';
import type {EntityType} from '../../../../../types/UtilTypes';
import {NumericBase} from '../abstract/NumericBase';
import {PermissionPolicyColumns} from '../abstract/PermissionPolicyColumns';
import {Profile} from '../user/Profile';

/** Personal policy identity and attribution survive removing the last explicit decision. */
@Entity('permission_personal_policies')
@Index('uk_permission_personal_subject', ['resourceType', 'resourceId', 'profile'], {unique: true})
export class PermissionPersonalPolicy extends NumericBase {
    @RelationId((policy: PermissionPersonalPolicy) => policy.profile)
    profileId!: string;

    // A personal policy has no subject-less lifetime; Profile deletion removes its row.
    @ManyToOne(() => Profile, {nullable: false, onDelete: 'CASCADE', onUpdate: 'CASCADE'})
    @JoinColumn({name: 'profile_id', referencedColumnName: 'id'})
    profile!: Profile;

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
