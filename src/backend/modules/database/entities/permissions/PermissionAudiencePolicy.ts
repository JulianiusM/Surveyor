/**
 * Maps normalized fixed-audience policy storage used by prepared permission readers and guarded writers.
 * The actual audience/resource identity owns canonical decisions and matching compiled fields inline.
 * Evaluation, inheritance and coherent activation remain with their permission feature owners.
 */

import {UUID_COLUMN_OPTIONS} from '../../utils/uuidColumns';
import {Column, Entity, Index} from 'typeorm';
import type {EntityType} from '../../../../../types/shared/UtilityTypes';
import type {PermissionAudience} from '../../../../../types/server/PermissionTypes';
import {PERMISSION_AUDIENCES} from '../../../permissions/catalogue/values';
import {NumericBase} from '../abstract/tracking';
import {PermissionPolicyColumns} from '../abstract/permissions';

/**
 * Stores a numeric policy row unique by resource type, resource UUID and fixed audience.
 * Writers replace the embedded canonical/layout/Allow/Deny fields together, including empty policies;
 * this mapping supplies their inline storage rather than enforcing transaction boundaries itself.
 * It is independent of both personal subjects and the still-active legacy audience mask table.
 */
@Entity('permission_audience_policies')
@Index('uk_permission_audience_subject', ['resourceType', 'resourceId', 'audience'], {unique: true})
export class PermissionAudiencePolicy extends NumericBase {
    @Column(() => PermissionPolicyColumns, {prefix: false})
    policyData!: PermissionPolicyColumns;

    @Column('varchar', {name: 'resource_type', length: 32})
    resourceType!: EntityType;

    @Column({...UUID_COLUMN_OPTIONS, name: 'resource_id'})
    resourceId!: string;

    @Column('enum', {enum: [...PERMISSION_AUDIENCES]})
    audience!: PermissionAudience;
}
