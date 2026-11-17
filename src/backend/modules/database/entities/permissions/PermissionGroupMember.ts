/**
 * Maps direct Profile membership in normalized local permission Groups.
 * Membership contributes live source evidence; it is distinct from a personal policy, nested Group
 * or enrollment in a business activity. Guarded permission operations decide membership changes.
 */

import {Entity, Index, JoinColumn, ManyToOne, PrimaryColumn} from 'typeorm';
import {UUID_COLUMN_OPTIONS} from '../../utils/uuidColumns';
import {Profile} from '../user/Profile';
import {TrackedBase} from '../abstract/tracking';
import {PermissionGroup} from './PermissionGroup';

/**
 * Stores a tracked composite Group/Profile key with real foreign keys and cascading lifetimes.
 * The Profile index supports direct-subject lookup. Neither membership creation nor row loading
 * grants business participation or reconstructs an effective permission mask.
 */
@Entity('permission_group_members')
@Index('idx_permission_group_member_profile', ['profileId'])
export class PermissionGroupMember extends TrackedBase {
    @PrimaryColumn({...UUID_COLUMN_OPTIONS, name: 'group_id'})
    groupId!: string;

    @PrimaryColumn({...UUID_COLUMN_OPTIONS, name: 'profile_id'})
    profileId!: string;

    @ManyToOne(() => PermissionGroup, {nullable: false, onDelete: 'CASCADE', onUpdate: 'CASCADE'})
    @JoinColumn({name: 'group_id', foreignKeyConstraintName: 'fk_permission_member_group'})
    group?: PermissionGroup;

    @ManyToOne(() => Profile, {nullable: false, onDelete: 'CASCADE', onUpdate: 'CASCADE'})
    @JoinColumn({name: 'profile_id', foreignKeyConstraintName: 'fk_permission_member_profile'})
    profile?: Profile;
}
