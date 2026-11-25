/** Describes the two permission source tables only for disposable migration and comparison fixtures. */

import type {Audience} from '../../../src/types/server/PermissionTypes';
import type {CombEntityType} from '../../../src/types/shared/UtilityTypes';
import {Column, Entity, Index, Unique} from 'typeorm';
import {NumericProfileBase} from '../../../src/backend/modules/database/entities/abstract/profiles';
import {NumericBase} from '../../../src/backend/modules/database/entities/abstract/tracking';
import {UUID_COLUMN_OPTIONS} from '../../../src/backend/modules/database/utils/uuidColumns';

@Entity('entity_permissions')
@Index('uk_entity_perm_audience', ['entityType', 'entityId', 'audience'], {unique: true})
export class EntityPermissions extends NumericBase {
    @Column('varchar', {name: 'entity_type', length: 32})
    entityType!: CombEntityType;

    @Column({...UUID_COLUMN_OPTIONS, name: 'entity_id'})
    entityId!: string;

    @Column('enum', {name: 'audience', enum: ['participant', 'guest', 'authenticated', 'public']})
    audience!: Audience;

    @Column('int', {name: 'perms', unsigned: true, default: 0})
    perms!: number;
}

@Entity('entity_admin_assignments')
@Unique('uk_entity_admin_assignment_user', ['entityType', 'entityId', 'profile'])
export class EntityAdminAssignment extends NumericProfileBase {
    @Column('varchar', {name: 'entity_type', length: 32})
    entityType!: CombEntityType;

    @Column({...UUID_COLUMN_OPTIONS, name: 'entity_id'})
    entityId!: string;

    @Column('int', {name: 'perms', unsigned: true, default: 0})
    perms!: number;

    @Column('int', {name: 'created_by', nullable: true})
    createdBy?: number | null;
}

export const predecessorPermissionEntities = [EntityPermissions, EntityAdminAssignment] as const;
