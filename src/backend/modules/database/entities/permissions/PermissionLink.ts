/**
 * Maps generic permission-offer definitions used by prepared link management and later qualified application.
 * The actual resource, issuer evidence, token and remaining budget describe the fixed offer.
 * Permission-link operations own current authority, token disclosure, expiry and atomic consumption;
 * these offers remain distinct from Event registration bypass credentials.
 */

import {UUID_COLUMN_OPTIONS} from '../../utils/uuidColumns';
import {Column, Entity, Index} from 'typeorm';
import {PermissionResourceRecord} from '../abstract/permissions';

/**
 * Stores a resource-owned tracked UUID definition with a unique exact token and issuer Profile value.
 * Issuer attribution deliberately has no creator-lifetime foreign key. Null remainingUses means
 * Unlimited, while zero preserves an exhausted finite offer; expiry and revocation are separate
 * current fields and no claimant history is stored.
 */
@Entity('permission_links')
@Index('uk_permission_link_token', ['token'], {unique: true})
@Index('idx_permission_link_resource', ['resourceType', 'resourceId'])
export class PermissionLink extends PermissionResourceRecord {
    @Column({type: 'varchar', length: 64, charset: 'utf8mb4', collation: 'utf8mb4_bin'})
    token!: string;

    // Creator attribution is retained as a value, not a foreign-key lifecycle dependency.
    // Detaching the Profile from a login leaves the distributed link and its fixed operations intact.
    @Column({...UUID_COLUMN_OPTIONS, name: 'issuer_profile_id'})
    issuerProfileId!: string;

    // NULL is Unlimited; zero is retained as an unusable finite offer until an authorized edit.
    @Column('int', {name: 'remaining_uses', unsigned: true, nullable: true, default: 1})
    remainingUses!: number | null;

    @Column('datetime', {name: 'expires_at', nullable: true})
    expiresAt!: Date | null;

    @Column('boolean', {default: false})
    revoked!: boolean;
}
