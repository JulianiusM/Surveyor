/**
 * Maps the connect-typeorm Session store used by HTTP identity admission and renewal/destruction.
 * Expiry, serialized state and the soft-destruction marker remain adapter-owned lifecycle fields.
 * Application domain entities do not select actors or mutate Session completion through this mapping.
 */

import {ISession} from 'connect-typeorm';
import {Column, DeleteDateColumn, Entity, Index, PrimaryColumn} from 'typeorm';

/**
 * Stores the Session adapter's string primary key, serialized JSON and expiry timestamp.
 * The indexed expiry and optional deletion timestamp support the existing store's maintenance.
 * Property defaults initialize a new in-memory row; they do not establish an authenticated actor.
 */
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