/**
 * Owns bounded saved identity observations for E2E registration, transfer and deletion assertions.
 * Read actual built account/guest/Profile metadata on the shared admitted connection, independently counting Profile rows so orphaned persistence is visible.
 * Return counts, owner references and token-presence/completeness evidence only; password hashes, secret tokens, ORM objects and cleanup capabilities stay inside callbacks. No identity write or expected outcome is implemented.
 */

import type {E2eCoreKeywordsReadGuestRegistrationCountsForE2EGuestsProfiles, E2eCoreKeywordsReadAccountRegistrationCountsForE2EAccountsProfiles, E2EProfileWorkflowFixture} from '../../../src/types/tests/TestIdentityTypes';
import {createRequire} from 'node:module';
import {DataSource, In} from 'typeorm';
import {withBuiltE2EDatabase} from '../../support/builtE2EDatabase';

/**
 * Observe this workflow fixture's actual saved account/guest existence and captured Profile ownership/token-presence state.
 * Use the guarded built metadata/connection owner and return bounded observations rather than password hashes, token values or ORM relations.
 * This read mutates no identity and supplies no cleanup or connection capability to its caller.
 */
export async function readProfileWorkflowFixtureForE2E(fixture: E2EProfileWorkflowFixture) {

    /**
     * Read the exact captured account, guest and Profile IDs through their built entity metadata.
     * Count surviving owners and select Profile identity/owner references plus migration-token presence only.
     * Return bounded plain observations without exporting reusable secrets or altering fixture rows.
     */
    async function readWorkflow(datasource: DataSource, requireBuilt: ReturnType<typeof createRequire>) {
        const {User} = requireBuilt('./dist/backend/modules/database/entities/user/User.js') as typeof import('../../../src/backend/modules/database/entities/user/User');
        const {Guest} = requireBuilt('./dist/backend/modules/database/entities/user/Guest.js') as typeof import('../../../src/backend/modules/database/entities/user/Guest');
        const {Profile} = requireBuilt('./dist/backend/modules/database/entities/user/Profile.js') as typeof import('../../../src/backend/modules/database/entities/user/Profile');

        // Query only the captured fixture identities; transferred ownership does not change which Profile rows are observed.
        const profiles = await datasource.getRepository(Profile).find({where: {id: In([fixture.account.profileId, fixture.guest.profileId])}});
        const accountCount = await datasource.getRepository(User).countBy({id: fixture.account.id});
        const guestCount = await datasource.getRepository(Guest).countBy({id: fixture.guest.id});

        // Return only observable fixture facts. Browser evidence never carries a
        // password hash, migration token value, guest link token or live repository.
        return {accountCount, guestCount, profiles: profiles.map(

            /**
             * Project one observed Profile into its ID, nullable User/Guest references and migration-token presence flag.
             * Omit the token value, password/contact data and live relations from browser evidence.
             * The mapping changes no ownership and computes no expected migration outcome.
             */
            function profileState(profile) {
                return {id: profile.id, userId: profile.userId ?? null, guestId: profile.guestId ?? null,
                    hasMigrationToken: !!profile.migrationToken};
            })};
    }

    return withBuiltE2EDatabase(readWorkflow);
}

/**
 * Count actual guest and independently named Profile rows for the caller's explicit nonempty unique fixture names.
 * Use built production metadata on the guarded selected E2E schema; independent counts reveal an orphan Profile even when no Guest survives.
 * Return numbers only, rejecting missing names before connection work and performing no insertion, cleanup or credential disclosure.
 */
export async function readGuestRegistrationCountsForE2E(usernames: readonly string[]): Promise<E2eCoreKeywordsReadGuestRegistrationCountsForE2EGuestsProfiles> {
    if (!usernames.length || usernames.some(username => !username)) throw new Error('Guest counts require explicit nonempty test names.');

    /**
     * Count Guest usernames and Profile names independently for the captured fixture-name cohort.
     * Use the already admitted datasource and built entity classes without a surviving-owner join that could hide an orphan.
     * Return only both real counts; the enclosing scenario supplies expected registration outcomes.
     */
    async function readCounts(datasource: DataSource, requireBuilt: ReturnType<typeof createRequire>) {
        const {Guest} = requireBuilt('./dist/backend/modules/database/entities/user/Guest.js') as typeof import('../../../src/backend/modules/database/entities/user/Guest');
        const {Profile} = requireBuilt('./dist/backend/modules/database/entities/user/Profile.js') as typeof import('../../../src/backend/modules/database/entities/user/Profile');

        // Count the related production rows independently. A join to a surviving
        // guest would hide a profile left behind by a rejected guest operation.
        const [guests, profiles] = await Promise.all([
            datasource.getRepository(Guest).countBy({username: In([...usernames])}),
            datasource.getRepository(Profile).countBy({name: In([...usernames])}),
        ]);
        return {guests, profiles};
    }

    return withBuiltE2EDatabase(readCounts);
}

/**
 * Observe account/Profile counts and activation readiness for explicit nonempty unique signup names.
 * Query built production metadata on the selected guarded schema and export only completeness, never activation secrets or password hashes.
 * The scenario independently checks atomic registration; this keyword neither activates accounts nor repairs partial rows.
 */
export async function readAccountRegistrationCountsForE2E(usernames: readonly string[]):
    Promise<E2eCoreKeywordsReadAccountRegistrationCountsForE2EAccountsProfiles> {
    if (!usernames.length || usernames.some(username => !username)) throw new Error('Account counts require explicit nonempty test names.');

    /**
     * Load only the selected accounts' private completeness fields and independently count matching Profile names.
     * Count as activation-ready only an inactive account with password, token and future expiry, then return numeric observations.
     * Secret values stay inside this admitted callback and no account state or expected result is synthesized.
     */
    async function readCounts(datasource: DataSource, requireBuilt: ReturnType<typeof createRequire>) {
        const {User} = requireBuilt('./dist/backend/modules/database/entities/user/User.js') as typeof import('../../../src/backend/modules/database/entities/user/User');
        const {Profile} = requireBuilt('./dist/backend/modules/database/entities/user/Profile.js') as typeof import('../../../src/backend/modules/database/entities/user/Profile');

        // Read completeness and independent Profile count without exporting any selected private credential field.
        const [accounts, profiles] = await Promise.all([
            datasource.getRepository(User).find({where: {username: In([...usernames])},
                select: {password: true, isActive: true, activationToken: true, activationTokenExpiration: true}}),
            datasource.getRepository(Profile).countBy({name: In([...usernames])}),
        ]);

        // Export completeness only. Neither trace/assertion output nor another
        // helper caller receives a reusable token, link or credential hash.
        let activationReady = 0;
        for (const account of accounts) {
            if (!account.isActive && account.password && account.activationToken
                && account.activationTokenExpiration && account.activationTokenExpiration.getTime() > Date.now()) activationReady++;
        }
        return {accounts: accounts.length, profiles, activationReady};
    }

    return withBuiltE2EDatabase(readCounts);
}

/**
 * Observe account, guest and independently named Profile counts together for explicit unique fixture names.
 * Share one admitted built metadata/connection lifetime so retired-identity failure scenarios can detect any persisted branch or orphan.
 * Return counts only; the keyword performs no identity write or schema reset.
 */
export async function readIdentityRegistrationCountsForE2E(usernames: readonly string[]) {
    if (!usernames.length || usernames.some(username => !username)) throw new Error('Identity counts require explicit nonempty test names.');
    return withBuiltE2EDatabase(

        /**
         * Count actual User, Guest and Profile rows independently for the captured explicit name cohort.
         * Use this already admitted datasource and corresponding built classes, preserving all three observations without joining away partial rows.
         * The callback exports no entity, secret, repository or cleanup capability.
         */
        async function readCounts(datasource, requireBuilt) {
            const {User} = requireBuilt('./dist/backend/modules/database/entities/user/User.js') as typeof import('../../../src/backend/modules/database/entities/user/User');
            const {Guest} = requireBuilt('./dist/backend/modules/database/entities/user/Guest.js') as typeof import('../../../src/backend/modules/database/entities/user/Guest');
            const {Profile} = requireBuilt('./dist/backend/modules/database/entities/user/Profile.js') as typeof import('../../../src/backend/modules/database/entities/user/Profile');

            // Independent counts retain partial/orphan evidence that a surviving-owner join could hide.
            const [accounts, guests, profiles] = await Promise.all([
                datasource.getRepository(User).countBy({username: In([...usernames])}),
                datasource.getRepository(Guest).countBy({username: In([...usernames])}),
                datasource.getRepository(Profile).countBy({name: In([...usernames])}),
            ]);
            return {accounts, guests, profiles};
        });
}
