/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Maps full-account credentials and their Profile collection for local and provider identity workflows.
 * Activation/reset tokens, optional password and exact provider issuer/subject values remain
 * separate credential evidence. The storage hook supplies only a missing display-name fallback;
 * identity operations own verification, activation, recovery, profile selection and Session writes.
 */

import {BeforeInsert, BeforeUpdate, Column, Entity, Index, OneToMany,} from 'typeorm';

import {NumericBase} from '../abstract/tracking';
import {Profile} from './Profile';

/**
 * Stores a tracked numeric account with unique username/email and optional local/provider credentials.
 * Profiles reference this account through their own optional account relation, managed by identity
 * operations. The name hook does not activate an account, trim credentials or rename those Profiles.
 */
@Index("email", ["email"], {unique: true})
@Index("username", ["username"], {unique: true})
@Entity("users", {schema: "surveyor"})
export class User extends NumericBase {
    @Column("varchar", {name: "username", unique: true, length: 50})
    username!: string;

    @Column("varchar", {name: "name", length: 50})
    name!: string;

    @Column("varchar", {name: "email", unique: true, length: 100})
    email!: string;

    @Column("varchar", {name: "PASSWORD", nullable: true, length: 255})
    password?: string | null;

    @Column("tinyint", {
        name: "is_active",
        nullable: true,
        default: 0
    })
    isActive?: boolean | null;

    @Column("varchar", {name: "activation_token", nullable: true, length: 255})
    activationToken?: string | null;

    @Column("datetime", {name: "activation_token_expiration", nullable: true})
    activationTokenExpiration?: Date | null;

    @Column("varchar", {name: "reset_token", nullable: true, length: 255})
    resetToken?: string | null;

    @Column("datetime", {name: "reset_token_expiration", nullable: true})
    resetTokenExpiration?: Date | null;

    @Column('varchar', {name: 'oidc_sub', nullable: true, length: 255})
    oidcSub?: string | null;

    @Column('varchar', {name: 'oidc_issuer', nullable: true, length: 255})
    oidcIssuer?: string | null;

    @OneToMany(() => Profile, (profile) => profile.user)
    profiles: Profile[];

    /**
     * Supply the account's username only when this row has no display name at insert/update time.
     * This hook takes no caller arguments and updates only this.name; a nonempty explicit name,
     * including its whitespace, is retained. It neither changes Profile names nor activates the account.
     */
    @BeforeInsert()
    @BeforeUpdate()
    private ensureName() {

        // Retain a nonempty explicit display name; this hook performs no trimming
        // or account activation and does not update any profile's separate name.
        if (!this.name || this.name === "") {
            this.name = this.username;
        }
    }
}
