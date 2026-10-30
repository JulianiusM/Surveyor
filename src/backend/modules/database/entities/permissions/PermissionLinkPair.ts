import {Entity, JoinColumn, ManyToOne, PrimaryColumn} from 'typeorm';
import type {PermissionCapabilityId, PermissionResponsibility} from '../../../../../types/PermissionPolicyTypes';
import {PERMISSION_RESPONSIBILITIES} from '../../../permissions/values';
import {PermissionLink} from './PermissionLink';
import {TrackedBase} from '../abstract/TrackedBase';

/** Fixed definition pairs; applying the link writes ordinary independent personal Allows. */
@Entity('permission_link_pairs')
export class PermissionLinkPair extends TrackedBase {
    @PrimaryColumn('uuid', {name: 'link_id'})
    linkId!: string;

    @PrimaryColumn('varchar', {length: 96, charset: 'utf8mb4', collation: 'utf8mb4_bin'})
    capability!: PermissionCapabilityId;

    @PrimaryColumn('enum', {enum: [...PERMISSION_RESPONSIBILITIES]})
    responsibility!: PermissionResponsibility;

    @ManyToOne(() => PermissionLink, {nullable: false, onDelete: 'CASCADE', onUpdate: 'CASCADE'})
    @JoinColumn({name: 'link_id', foreignKeyConstraintName: 'fk_permission_pair_link'})
    link?: PermissionLink;
}
