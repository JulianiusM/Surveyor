import {Entity, Index, JoinColumn, ManyToOne, PrimaryColumn} from 'typeorm';
import {Profile} from '../user/Profile';
import {TrackedBase} from '../abstract/TrackedBase';
import {PermissionGroup} from './PermissionGroup';

/** Direct membership only: neither nested groups nor copied personal grants are stored. */
@Entity('permission_group_members')
@Index('idx_permission_group_member_profile', ['profileId'])
export class PermissionGroupMember extends TrackedBase {
    @PrimaryColumn('uuid', {name: 'group_id'})
    groupId!: string;

    @PrimaryColumn('uuid', {name: 'profile_id'})
    profileId!: string;

    @ManyToOne(() => PermissionGroup, {nullable: false, onDelete: 'CASCADE', onUpdate: 'CASCADE'})
    @JoinColumn({name: 'group_id', foreignKeyConstraintName: 'fk_permission_member_group'})
    group?: PermissionGroup;

    @ManyToOne(() => Profile, {nullable: false, onDelete: 'CASCADE', onUpdate: 'CASCADE'})
    @JoinColumn({name: 'profile_id', foreignKeyConstraintName: 'fk_permission_member_profile'})
    profile?: Profile;
}
