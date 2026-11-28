/**
 * Delivers committed Personal policy changes to their exact current Profile contacts. The reviewed Save
 * supplies the previously held controller facts. Delivery has no access-change history or retry store.
 */

import type {EntityManager} from 'typeorm';
import type {ProfileReferenceFact} from '../../../../types/server/UserTypes';
import {sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {getProfilePermissionNoticeContacts, getProfilesByIds} from '../../database/services/UserService';
import {sendPersonalPermissionChangeEmail} from '../../email';
import {errorCategory} from '../../lib/presentation/errorDiagnostics';

/** Capture the stored display name while the admitted Save still holds that acting Profile. */
export async function capturePersonalPolicyNoticeActorName(manager: EntityManager, actorId: string): Promise<string | undefined> {
    try {
        const [actor] = await getProfilesByIds([actorId], manager);
        return actor?.name;
    } catch (error) {
        reportPermissionNoticeFailure(error);
        return undefined;
    }
}

/** Serve only explicitly changed Profiles after rechecking their actual current owner and contact. */
export async function notifyCommittedPersonalPolicyChanges(actorName: string, recipients: readonly ProfileReferenceFact[],
    changedAt: string): Promise<void> {
    try {
        const current = await getProfilePermissionNoticeContacts(recipients.map(profile => profile.id));
        const byId = new Map(current.map(contact => [uuidKey(contact.id), contact]));

        // A transfer or detachment after Save can make the old action unsuitable for the current controller.
        // Original contact data stays with the mail owner. SMTP begins after the Save's transaction releases.
        for (const before of recipients) {
            const contact = byId.get(uuidKey(before.id));
            if (!contact?.email || !sameProfileControl(before, contact)) continue;
            void sendPersonalPermissionChangeEmail({name: contact.name, address: contact.email}, actorName, changedAt)
                .catch(reportPermissionNoticeFailure);
        }
    } catch (error) {
        reportPermissionNoticeFailure(error);
    }
}

/** Match the exact current controlling account branch before submitting private mail. */
function sameProfileControl(before: ProfileReferenceFact, current: ProfileReferenceFact): boolean {
    if (before.userId !== null) return current.userId === before.userId;
    return current.userId === null && before.guestId !== null && sameUuid(before.guestId, current.guestId);
}

/** Report a bounded background delivery failure while keeping the committed Save result independent. */
function reportPermissionNoticeFailure(error: unknown): void {
    console.error('[permission-mail]', {category: errorCategory(error)});
}
