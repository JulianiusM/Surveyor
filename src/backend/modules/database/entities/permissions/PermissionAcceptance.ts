import {Entity, PrimaryColumn} from 'typeorm';
import type {EntityType} from '../../../../../types/UtilTypes';
import {PERMISSION_IDENTIFIER_BYTE_LIMITS, permissionIdentifierTransformer} from '../../utils/permissionPolicyEncoding';
import {TrackedBase} from '../abstract/TrackedBase';

/** Optional exact accepted pairs only; the mandatory positive connection floor is not a row. */
@Entity('permission_acceptances')
export class PermissionAcceptance extends TrackedBase {
    @PrimaryColumn('varchar', {name: 'resource_type', length: 32})
    resourceType!: EntityType;

    @PrimaryColumn('char', {name: 'resource_id', length: 36})
    resourceId!: string;

    @PrimaryColumn('varbinary', {length: PERMISSION_IDENTIFIER_BYTE_LIMITS.capability, transformer: permissionIdentifierTransformer('capability')})
    capability!: string;

    @PrimaryColumn('varbinary', {length: PERMISSION_IDENTIFIER_BYTE_LIMITS.responsibility, transformer: permissionIdentifierTransformer('responsibility')})
    responsibility!: string;
}
