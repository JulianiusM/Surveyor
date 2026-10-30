import {Column, Entity, JoinColumn, ManyToOne, PrimaryColumn} from 'typeorm';
import type {PermissionCapabilityId, PermissionExplicitValue, PermissionResponsibility} from '../../../../../types/PermissionPolicyTypes';
import {PERMISSION_EXPLICIT_VALUES, PERMISSION_RESPONSIBILITIES} from '../../../permissions/values';
import {TrackedBase} from '../abstract/TrackedBase';
import {PermissionAudiencePolicy} from './PermissionAudiencePolicy';

/** Explicit audience settings belong to their own numeric header namespace. */
@Entity('permission_audience_decisions')
export class PermissionAudienceDecision extends TrackedBase {
    @PrimaryColumn('int', {name: 'policy_id'})
    policyId!: number;

    @PrimaryColumn('varchar', {length: 96, charset: 'utf8mb4', collation: 'utf8mb4_bin'})
    capability!: PermissionCapabilityId;

    @PrimaryColumn('enum', {enum: [...PERMISSION_RESPONSIBILITIES]})
    responsibility!: PermissionResponsibility;

    @Column('enum', {enum: [...PERMISSION_EXPLICIT_VALUES]})
    value!: PermissionExplicitValue;

    @ManyToOne(() => PermissionAudiencePolicy, {nullable: false, onDelete: 'CASCADE', onUpdate: 'CASCADE'})
    @JoinColumn({name: 'policy_id', foreignKeyConstraintName: 'fk_permission_audience_decision_policy'})
    policy?: PermissionAudiencePolicy;
}
