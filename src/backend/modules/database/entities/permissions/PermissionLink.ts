import {Column, Entity, Index} from 'typeorm';
import {PermissionResourceRecord} from '../abstract/PermissionResourceRecord';

/** A fixed offer definition and current budget; it contains no claimant history. */
@Entity('permission_links')
@Index('uk_permission_link_token', ['token'], {unique: true})
@Index('idx_permission_link_resource', ['resourceType', 'resourceId'])
export class PermissionLink extends PermissionResourceRecord {
    @Column({type: 'varchar', length: 64, charset: 'utf8mb4', collation: 'utf8mb4_bin'})
    token!: string;

    // Creator attribution is retained as a value, not a foreign-key lifecycle dependency.
    // Profile deletion cannot erase or mutate the fixed operations in a distributed link.
    @Column('uuid', {name: 'issuer_profile_id'})
    issuerProfileId!: string;

    // NULL is Unlimited; zero is retained as an unusable finite offer until an authorized edit.
    @Column('int', {name: 'remaining_uses', unsigned: true, nullable: true, default: 1})
    remainingUses!: number | null;

    @Column('datetime', {name: 'expires_at', nullable: true})
    expiresAt!: Date | null;

    @Column('boolean', {default: false})
    revoked!: boolean;
}
