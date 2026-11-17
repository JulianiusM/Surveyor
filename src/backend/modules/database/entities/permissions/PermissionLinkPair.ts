/**
 * Maps the immutable capability/responsibility selection carried by a generic permission offer.
 * The shared strict byte codec preserves exact symbolic identities and existing code-point limits.
 * Application writes ordinary personal decisions through its guarded owner; this table is no grant overlay.
 */

import {Entity, JoinColumn, ManyToOne, PrimaryColumn} from 'typeorm';
import {UUID_COLUMN_OPTIONS} from '../../utils/uuidColumns';
import {PERMISSION_IDENTIFIER_BYTE_LIMITS, permissionIdentifierTransformer} from '../../utils/permissionPolicyEncoding';
import {PermissionLink} from './PermissionLink';
import {TrackedBase} from '../abstract/tracking';

/**
 * Stores a tracked composite link/capability/responsibility key referencing the actual link definition.
 * The link foreign key cascades changes and deletion, independently of issuer Profile lifetime.
 * No recipient identity, claim history or effective permission result belongs in this row.
 */
@Entity('permission_link_pairs')
export class PermissionLinkPair extends TrackedBase {
    @PrimaryColumn({...UUID_COLUMN_OPTIONS, name: 'link_id'})
    linkId!: string;

    @PrimaryColumn('varbinary', {length: PERMISSION_IDENTIFIER_BYTE_LIMITS.capability, transformer: permissionIdentifierTransformer('capability')})
    capability!: string;

    @PrimaryColumn('varbinary', {length: PERMISSION_IDENTIFIER_BYTE_LIMITS.responsibility, transformer: permissionIdentifierTransformer('responsibility')})
    responsibility!: string;

    @ManyToOne(() => PermissionLink, {nullable: false, onDelete: 'CASCADE', onUpdate: 'CASCADE'})
    @JoinColumn({name: 'link_id', foreignKeyConstraintName: 'fk_permission_pair_link'})
    link?: PermissionLink;
}
