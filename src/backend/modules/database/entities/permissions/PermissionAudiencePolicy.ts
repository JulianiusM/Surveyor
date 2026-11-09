import {Column, Entity, Index} from 'typeorm';
import type {EntityType} from '../../../../../types/UtilTypes';
import type {PermissionAudience} from '../../../../../types/PermissionTypes';
import {PERMISSION_AUDIENCES} from '../../../permissions/values';
import {NumericBase} from '../abstract/NumericBase';
import {PermissionPolicyColumns} from '../abstract/PermissionPolicyColumns';

/** Target audience identity is separate from personal policies and the live legacy mask table. */
@Entity('permission_audience_policies')
@Index('uk_permission_audience_subject', ['resourceType', 'resourceId', 'audience'], {unique: true})
export class PermissionAudiencePolicy extends NumericBase {
    @Column(() => PermissionPolicyColumns, {prefix: false})
    policyData!: PermissionPolicyColumns;

    @Column('varchar', {name: 'resource_type', length: 32})
    resourceType!: EntityType;

    @Column('char', {name: 'resource_id', length: 36})
    resourceId!: string;

    @Column('enum', {enum: [...PERMISSION_AUDIENCES]})
    audience!: PermissionAudience;
}
