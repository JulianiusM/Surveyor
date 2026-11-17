/**
 * Owns isolated built-schema account/guest fixtures for real password-reset and Profile migration/deletion journeys.
 * The shared built E2E database owner admits the selected schema and supplies compiled production metadata; these feature callbacks insert only their captured identities and attempt exact-row cleanup in finally.
 * Scenarios receive bounded credentials/handles rather than a datasource or repositories. No seed account, SMTP provider, installed database or schema reset is changed here.
 */

import {generateUniqueId} from '../../../src/backend/modules/lib/identity/generation';
import type {TestCredentialWorkflowExercise, TestE2eCoreKeywordsAccountContact, E2EProfileWorkflowFixture} from '../../../src/types/tests/TestIdentityTypes';
import type {TestValueCallback} from '../../../src/types/tests/TestTypes';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import bcrypt from 'bcryptjs';
import {DataSource, In} from 'typeorm';
import {createE2EPasswordResetAccount} from '../../factories/e2eCoreFactory';
import {withBuiltE2EDatabase} from '../../support/builtE2EDatabase';

/**
 * Exercise the supplied credential workflow against one isolated real account with the selected existing password and reset token.
 * Use the guarded built-schema connection and production entity metadata; seed only this fixture's account/Profile without changing the shared configured login or sending SMTP.
 * Pass HTTP credentials/token to exercise and attempt exact-row cleanup in finally. Cleanup failures propagate; no repository or connection is returned to the scenario.
 */
export async function withPasswordResetAccountForE2E(
    exercise: TestCredentialWorkflowExercise,
    existingPassword = 'Previous-password!A1',
): Promise<void> {

    /**
     * Create this invocation's isolated password-reset account/Profile on the already admitted built datasource.
     * Hash the supplied existing password, retain the actual inserted User ID and await the caller's username/password/token workflow.
     * Finally delete only that User's Profile rows before its User; any insertion, exercise or cleanup error remains a real fixture failure.
     */
    async function exerciseAccount(datasource: DataSource, requireBuilt: ReturnType<typeof createRequire>): Promise<void> {
        const {User} = requireBuilt('./dist/backend/modules/database/entities/user/User.js') as typeof import('../../../src/backend/modules/database/entities/user/User');
        const {Profile} = requireBuilt('./dist/backend/modules/database/entities/user/Profile.js') as typeof import('../../../src/backend/modules/database/entities/user/Profile');
        let userId: number | undefined;

        try {

            // Persist only this factory's isolated account/profile after the wrapper
            // has checked the actual database selected by the test configuration.
            // Direct fixture insertion can represent an existing credential;
            // it never claims that current registration admits that password.
            const password = existingPassword;
            const fixture = createE2EPasswordResetAccount(await bcrypt.hash(password, 10));
            const user = await datasource.getRepository(User).save(fixture.user);
            userId = user.id;

            // Allocate this new Profile explicitly and let its native primary key reject a collision.
            await datasource.getRepository(Profile).insert({...fixture.profile, id: generateUniqueId(), user});
            await exercise(user.username, password, fixture.user.resetToken!);
        } finally {
            if (userId !== undefined) {

                // User deletion detaches profiles in the application, so remove this fixture's
                // own profile explicitly before its account rather than leaving an orphan.
                await datasource.getRepository(Profile).delete({user: {id: userId}});
                await datasource.getRepository(User).delete(userId);
            }
        }
    }

    await withBuiltE2EDatabase(exerciseAccount);
}

/**
 * Exercise account/guest document and migration journeys with independent disposable identities on the admitted built schema.
 * Select ordinary or absent account contact, create a real guest and provide only captured actor handles/credentials to the asynchronous exercise.
 * Attempt cleanup of exact captured Profile, Guest and User IDs after the workflow, including ownership changes; this supplies no provider, SMTP delivery or installed-data authority.
 */
export async function withProfileWorkflowFixtureForE2E(
    exercise: TestValueCallback<E2EProfileWorkflowFixture, Promise<void>>,
    accountContact: TestE2eCoreKeywordsAccountContact = 'ordinary',
): Promise<void> {

    /**
     * Create one unique active account/default Profile and one actual guest/Profile on the admitted datasource.
     * Capture every created identifier before invoking the supplied workflow with its account and guest login handles.
     * Finally remove only those captured Profiles, Guest and User in that order, retaining native failure rather than assuming transferred identities still have their original owners.
     */
    async function exerciseWorkflow(datasource: DataSource, requireBuilt: ReturnType<typeof createRequire>): Promise<void> {
        const {User} = requireBuilt('./dist/backend/modules/database/entities/user/User.js') as typeof import('../../../src/backend/modules/database/entities/user/User');
        const {Profile} = requireBuilt('./dist/backend/modules/database/entities/user/Profile.js') as typeof import('../../../src/backend/modules/database/entities/user/Profile');
        const {Guest} = requireBuilt('./dist/backend/modules/database/entities/user/Guest.js') as typeof import('../../../src/backend/modules/database/entities/user/Guest');
        const userService = requireBuilt('./dist/backend/modules/database/services/UserService.js') as typeof import('../../../src/backend/modules/database/services/UserService');
        const suffix = randomUUID().slice(0, 8);
        const password = 'Profile-workflow-password!A1';
        let userId: number | undefined;
        let guestId: string | undefined;
        const profileIds: string[] = [];

        try {

            // Use a unique account rather than mutating the shared seeded identity.
            // Direct account deletion skips mail for this existing empty-contact case.
            const user = await datasource.getRepository(User).save({username: `workflow-${suffix}`, name: `Workflow ${suffix}`,
                email: accountContact === 'absent' ? '' : `workflow-${suffix}@example.invalid`,
                password: await bcrypt.hash(password, 10), isActive: true});
            userId = user.id;

            // The workflow needs only the allocated ID; create-only persistence must succeed before cleanup owns it.
            const profileId = generateUniqueId();
            await datasource.getRepository(Profile).insert({id: profileId, name: user.name, defaultForOwner: true, user});
            profileIds.push(profileId);
            const guest = await userService.createGuest(`Guest workflow ${suffix}`, null, datasource.manager);
            guestId = guest.id;
            profileIds.push(guest.profile.id);
            await exercise({account: {id: user.id, username: user.username, password, profileId},
                guest: {id: guest.id, username: guest.username, profileId: guest.profile.id,
                    loginPath: `/guest/${guest.id}/login/${guest.token}`}});
        } finally {

            // Profile deletion/deactivation retains historical rows, and a transfer
            // may replace their owner. Exact captured IDs keep cleanup bounded.
            if (profileIds.length) await datasource.getRepository(Profile).delete({id: In(profileIds)});
            if (guestId !== undefined) await datasource.getRepository(Guest).delete(guestId);
            if (userId !== undefined) await datasource.getRepository(User).delete(userId);
        }
    }

    await withBuiltE2EDatabase(exerciseWorkflow);
}
