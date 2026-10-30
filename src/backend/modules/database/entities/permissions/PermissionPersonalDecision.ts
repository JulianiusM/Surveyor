import {Column, Entity, JoinColumn, ManyToOne, PrimaryColumn} from 'typeorm';
import type {PermissionCapabilityId, PermissionExplicitValue, PermissionResponsibility} from '../../../../../types/PermissionPolicyTypes';
import {PERMISSION_EXPLICIT_VALUES, PERMISSION_RESPONSIBILITIES} from '../../../permissions/values';
import {TrackedBase} from '../abstract/TrackedBase';
import {PermissionPersonalPolicy} from './PermissionPersonalPolicy';

/** One explicit personal setting; Inherit is absence and never removes its containing header. */
@Entity('permission_personal_decisions')
export class PermissionPersonalDecision extends TrackedBase {
    @PrimaryColumn('int', {name: 'policy_id'})
    policyId!: number;

    @PrimaryColumn('varchar', {length: 96, charset: 'utf8mb4', collation: 'utf8mb4_bin'})
    capability!: PermissionCapabilityId;

    @PrimaryColumn('enum', {enum: [...PERMISSION_RESPONSIBILITIES]})
    responsibility!: PermissionResponsibility;

    @Column('enum', {enum: [...PERMISSION_EXPLICIT_VALUES]})
    value!: PermissionExplicitValue;

    @ManyToOne(() => PermissionPersonalPolicy, {nullable: false, onDelete: 'CASCADE', onUpdate: 'CASCADE'})
    @JoinColumn({name: 'policy_id', foreignKeyConstraintName: 'fk_permission_personal_decision_policy'})
    policy?: PermissionPersonalPolicy;
}
