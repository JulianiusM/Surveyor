import {Column} from 'typeorm';
import type {EntityType} from '../../../../../types/UtilTypes';
import type {CanonicalPolicyDocument} from '../../../../../types/PermissionCompiledTypes';
import {UuidBase} from './TrackedBase';

/** Shared physical identity for resource-owned permission records; it is not a resource registry. */
export abstract class PermissionResourceRecord extends UuidBase {
    // A polymorphic reference is checked against the real root by the locked DBAL operation.
    @Column('varchar', {name: 'resource_type', length: 32})
    resourceType!: EntityType;

    @Column('char', {name: 'resource_id', length: 36})
    resourceId!: string;
}

/** Inline data shared by the three real policy-row families, without another identity or tracking row.
 * Nullable columns expose an interrupted/unprepared record as unavailable derived evidence to the readers.
 * Only the feature writer supplies canonical meaning and a complete matching compiled projection. */
export class PermissionPolicyColumns {
    @Column('json', {name: 'policy_json', nullable: true})
    canonical!: CanonicalPolicyDocument | null;

    @Column('varchar', {name: 'policy_layout', length: 64, nullable: true})
    layout!: string | null;

    @Column('int', {name: 'allow_0', unsigned: true, nullable: true})
    allow0!: number | null;

    @Column('int', {name: 'allow_1', unsigned: true, nullable: true})
    allow1!: number | null;

    @Column('int', {name: 'allow_2', unsigned: true, nullable: true})
    allow2!: number | null;

    @Column('int', {name: 'allow_3', unsigned: true, nullable: true})
    allow3!: number | null;

    @Column('int', {name: 'allow_4', unsigned: true, nullable: true})
    allow4!: number | null;

    @Column('int', {name: 'allow_5', unsigned: true, nullable: true})
    allow5!: number | null;

    @Column('int', {name: 'deny_0', unsigned: true, nullable: true})
    deny0!: number | null;

    @Column('int', {name: 'deny_1', unsigned: true, nullable: true})
    deny1!: number | null;

    @Column('int', {name: 'deny_2', unsigned: true, nullable: true})
    deny2!: number | null;

    @Column('int', {name: 'deny_3', unsigned: true, nullable: true})
    deny3!: number | null;

    @Column('int', {name: 'deny_4', unsigned: true, nullable: true})
    deny4!: number | null;

    @Column('int', {name: 'deny_5', unsigned: true, nullable: true})
    deny5!: number | null;
}
