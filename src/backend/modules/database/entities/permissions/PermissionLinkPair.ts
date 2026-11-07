import {Entity, JoinColumn, ManyToOne, PrimaryColumn} from 'typeorm';
import {PERMISSION_IDENTIFIER_BYTE_LIMITS, permissionIdentifierTransformer} from '../../utils/permissionPolicyEncoding';
import {PermissionLink} from './PermissionLink';
import {TrackedBase} from '../abstract/TrackedBase';

/** Fixed definition pairs; applying the link writes ordinary independent personal Allows. */
@Entity('permission_link_pairs')
export class PermissionLinkPair extends TrackedBase {
    @PrimaryColumn('uuid', {name: 'link_id'})
    linkId!: string;

    @PrimaryColumn('varbinary', {length: PERMISSION_IDENTIFIER_BYTE_LIMITS.capability, transformer: permissionIdentifierTransformer('capability')})
    capability!: string;

    @PrimaryColumn('varbinary', {length: PERMISSION_IDENTIFIER_BYTE_LIMITS.responsibility, transformer: permissionIdentifierTransformer('responsibility')})
    responsibility!: string;

    @ManyToOne(() => PermissionLink, {nullable: false, onDelete: 'CASCADE', onUpdate: 'CASCADE'})
    @JoinColumn({name: 'link_id', foreignKeyConstraintName: 'fk_permission_pair_link'})
    link?: PermissionLink;
}
