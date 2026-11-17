/**
 * Maps normalized personal policy storage for guarded permission edits and prepared reader evidence.
 * A real Profile subject and typed resource identity own canonical and compiled policy together.
 * Interpretation, comparison and activation remain with permission operations rather than ORM loading.
 */

import {UUID_COLUMN_OPTIONS} from '../../utils/uuidColumns';
import {Column, Entity, Index, JoinColumn, ManyToOne, RelationId} from 'typeorm';
import type {EntityType} from '../../../../../types/shared/UtilityTypes';
import {NumericBase} from '../abstract/tracking';
import {PermissionPolicyColumns} from '../abstract/permissions';
import {Profile} from '../user/Profile';

/**
 * Stores a numeric policy row unique by resource type/UUID and its required Profile subject.
 * Deleting that Profile cascades the row; an empty policy still retains its existing header identity
 * and optional creator attribution. Canonical and derived fields share the inline policy embedding.
 */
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

    @Column({...UUID_COLUMN_OPTIONS, name: 'resource_id'})
    resourceId!: string;

    // Preserve the existing personal-header attribution without changing its meaning or FK behavior.
    @Column('int', {name: 'created_by', nullable: true})
    createdBy?: number | null;
}
