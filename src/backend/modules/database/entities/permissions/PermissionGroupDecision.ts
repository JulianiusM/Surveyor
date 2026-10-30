import {Column, Entity, JoinColumn, ManyToOne, PrimaryColumn} from 'typeorm';
import type {PermissionCapabilityId, PermissionExplicitValue, PermissionResponsibility} from '../../../../../types/PermissionPolicyTypes';
import {PERMISSION_EXPLICIT_VALUES, PERMISSION_RESPONSIBILITIES} from '../../../permissions/values';
import {PermissionGroup} from './PermissionGroup';
import {TrackedBase} from '../abstract/TrackedBase';

/** Group decisions stay attached to the group, never copied into its members' policies. */
@Entity('permission_group_decisions')
export class PermissionGroupDecision extends TrackedBase {
    @PrimaryColumn('uuid', {name: 'group_id'})
    groupId!: string;

    @PrimaryColumn('varchar', {length: 96, charset: 'utf8mb4', collation: 'utf8mb4_bin'})
    capability!: PermissionCapabilityId;

    @PrimaryColumn('enum', {enum: [...PERMISSION_RESPONSIBILITIES]})
    responsibility!: PermissionResponsibility;

    @Column('enum', {enum: [...PERMISSION_EXPLICIT_VALUES]})
    value!: PermissionExplicitValue;

    @ManyToOne(() => PermissionGroup, {nullable: false, onDelete: 'CASCADE', onUpdate: 'CASCADE'})
    @JoinColumn({name: 'group_id', foreignKeyConstraintName: 'fk_permission_group_decision_group'})
    group?: PermissionGroup;
}
