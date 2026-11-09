import {Column} from 'typeorm';
import type {StoredCanonicalPolicyDocument} from '../../../../../types/PermissionTypes';

/** Embeds canonical permission values and their matching compiled storage without separate row identity. */

/** Every policy row atomically stores its canonical value and matching compiled projection.
 * Empty cells and empty vectors represent an empty policy; storage needs no NULL placeholder. */
export class PermissionPolicyColumns {
    @Column('json', {name: 'policy_json'})
    canonical!: StoredCanonicalPolicyDocument;

    @Column('varchar', {name: 'policy_layout', length: 64})
    layout!: string;

    @Column('longblob', {name: 'policy_allow'})
    allow!: Buffer;

    @Column('longblob', {name: 'policy_deny'})
    deny!: Buffer;
}
