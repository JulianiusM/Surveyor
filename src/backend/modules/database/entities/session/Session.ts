/** Map the connect-typeorm Session store's expiry, serialized state and soft-destruction marker.
 * The existing Session adapter owns renewal/destruction completion; application entities do not mutate Session lifecycle through this mapping. */

import {ISession} from 'connect-typeorm';
import {Column, DeleteDateColumn, Entity, Index, PrimaryColumn} from 'typeorm';

@Entity()
export class Session implements ISession {
    @Index()
    @Column('bigint')
    public expiredAt = Date.now();

    @PrimaryColumn('varchar', {length: 255})
    public id = '';

    @Column('text')
    public json = '';

    @DeleteDateColumn()
    public destroyedAt?: Date;
}