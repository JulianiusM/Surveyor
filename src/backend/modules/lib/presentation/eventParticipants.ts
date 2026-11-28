/**
 * Projects loaded Event registration rows for the Event roster, Finance and Activity.
 * The single projection keeps name, contact and dietary fallbacks consistent across
 * these consumers. Callers load and admit the relevant source before projecting it.
 */

import type {EventRegistration} from '../../database/entities/event/EventRegistration';
import type {ParticipantRow} from '../../../../types/server/EventTypes';

/**
 * Project already loaded Event registrations into the shared business participant-row contract.
 * Preserve input order and registration/Profile identity while selecting the existing Profile/account/
 * Guest name and contact fallbacks. Trim only selected names, retain date values and nullable dietary
 * absence, and perform no query or disclosure check; callers must admit the loaded relationships first.
 */
export function projectEventParticipants(rows: readonly EventRegistration[]): ParticipantRow[] {

    // Names prefer the profile's explicit name; only names are trimmed. Contact
    // and dietary absence retain their existing marker/null representation.
    return rows.map((r): ParticipantRow => ({
        id: r.id,
        profileId: r.profile.id ?? null,
        name: r.profile.name?.trim() || r.profile.user?.name?.trim() || r.profile.user?.username || r.profile.guest?.username || '—',
        email: r.profile.user?.email || r.profile.guest?.email || '—',
        arrivalDate: r.arrivalDate,
        departureDate: r.departureDate,
        dietaryChoices: r.dietaryChoices ?? null,
    }));
}
