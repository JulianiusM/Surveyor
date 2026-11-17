/**
 * Builds the Activity plan's complete saved participant/workload analysis before viewer-specific projection.
 * Event registration attendance, committed assignment rows and configured participant roles share one
 * identity-keyed accumulator. The common requirement calculator supplies each participant's actual
 * required/remaining workload, while optional name provenance supports the browser's localized fallback.
 * Controllers and staged readers supply complete coherent inputs; this owner performs no source query,
 * permission filtering, allocation write or new requirement calculation from a visible roster subset.
 */

import type {ActivityParticipantRoleIds, ActivityParticipantSummary, ParticipantStatusAccumulator, RequirementConfiguration, SlotAssignmentMap} from '../../../../types/server/ActivityTypes';
import type {ParticipantRow} from '../../../../types/server/EventTypes';
import type {ActivityRole} from '../../database/entities/activity/ActivityRole';
import {calculateParticipantRequirement, toParticipantKey} from '../../../../common/activity/requirements';
import {uuidKey} from '../../../../common/lib/uuid';

/**
 * Summarize one plan's complete requirement configuration, registration attendance, assignments and roles.
 * Merge Profile identities through shared UUID/participant keys, retaining registration-only identities
 * when no Profile exists. Count committed assignments, enrich only existing participants with configured
 * role IDs/titles and invoke the common requirement calculator for each complete participant input.
 * Return name-sorted summaries, optionally including fallback-name provenance; attendance and workload
 * remain complete source facts. Callers own coherent source selection and later disclosure, and must
 * not substitute a permission-filtered roster or expose the raw requirement configuration.
 */
export function summarizeActivityParticipants(requirementConfig: RequirementConfiguration,
    eventParticipants: readonly ParticipantRow[], assigneeLists: SlotAssignmentMap, allRoles: readonly ActivityRole[],
    participantRoles: readonly ActivityParticipantRoleIds[], includeNameProvenance = false): ActivityParticipantSummary[] {

    // Record whether a display name was manufactured before its origin is lost.
    // A later genuine assignee name replaces both the text and that provenance.
    const participantStatusMap = new Map<string, ParticipantStatusAccumulator>();

    /**
     * Reuse one participant accumulator for the supplied stable key and optional source name/Profile identity.
     * A later nonempty source name updates display text and clears fallback provenance without losing work or roles.
     * New identities start with zero work and empty role sets; missing names use the existing literal fallback.
     * This mutates only the enclosing analysis Map and neither creates a saved participant nor resolves authority.
     */
    const ensureParticipantStatus = (
        participantKey: string,
        profileId: string | null | undefined,
        name?: string | null,
    ): ParticipantStatusAccumulator => {
        const existing = participantStatusMap.get(participantKey);
        if (existing) {

            // Empty source values cannot erase an already known person's name.
            if (name) {
                existing.name = name;
                existing.nameIsFallback = false;
            }
            return existing;
        }

        // Preserve controller wording while retaining its origin for the Vue DTO.
        const created: ParticipantStatusAccumulator = {
            participantKey,
            profileId: profileId ?? undefined,
            name: name || 'Participant',
            nameIsFallback: !name,
            assignedShifts: 0,
            roleIds: new Set<number>(),
            roles: new Set<string>(),
        };
        participantStatusMap.set(participantKey, created);
        return created;
    };

    // Registration attendance establishes the complete Event participant population before assigned outsiders are merged.
    eventParticipants.forEach((participant) => {
        const participantKey = participant.profileId
            ? toParticipantKey({profileId: uuidKey(participant.profileId)})
            : `registration:${participant.id}`;
        const status = ensureParticipantStatus(participantKey, participant.profileId ? uuidKey(participant.profileId) : participant.profileId, participant.name);
        status.arrivalDate = participant.arrivalDate;
        status.departureDate = participant.departureDate;
    });

    Object.values(assigneeLists).flat().forEach((assignee) => {

        // Accumulate recorded work by profile while keeping the default role out of visible named roles.
        const participantKey = toParticipantKey({profileId: uuidKey(assignee.profileId)});
        const status = ensureParticipantStatus(participantKey, uuidKey(assignee.profileId), assignee.name);
        status.assignedShifts += 1;
        assignee.roles.forEach((role) => {
            if (role !== 'default') status.roles.add(role);
        });
    });

    // Configured role evidence enriches existing identities but cannot manufacture another participant.
    const roleTitles = new Map(allRoles.map((role) => [Number(role.id), role.title]));
    participantRoles.forEach(({participantKey, roleIds}) => {

        // Enrich existing participants only; a role record never creates another participant.
        const status = participantStatusMap.get(participantKey);
        if (!status) return;
        roleIds.forEach((roleId) => {
            status.roleIds.add(roleId);
            const title = roleTitles.get(roleId);
            if (title && title !== 'default') status.roles.add(title);
        });
    });

    // The common requirement engine consumes complete attendance/roles once per canonical identity.
    const participantList = Array.from(participantStatusMap.values())
        .map(

            /**
             * Project one complete accumulated participant into the canonical workload summary.
             * Pass its Profile/attendance/role inputs to the sole common requirement calculator, then retain saved work and source.
             * Only includeNameProvenance adds the fallback marker; this mapper computes no requirement from a filtered roster.
             */
            (status) => {
                const requirement = calculateParticipantRequirement(
                    requirementConfig.plan,
                    {
                        profileId: status.profileId,
                        arrivalDate: status.arrivalDate,
                        departureDate: status.departureDate,
                        roleIds: [...status.roleIds],
                        name: status.name,
                    },
                    requirementConfig.roleRequirements,
                    requirementConfig.overrides,
                    requirementConfig.stayRequirements,
                );
                return {
                    participantKey: status.participantKey,
                    name: status.name,

                    // Browser callers explicitly request fallback-name provenance for localized presentation.
                    // Other projections retain their established shape without that optional field.
                    ...(includeNameProvenance ? {nameIsFallback: status.nameIsFallback} : {}),
                    count: status.assignedShifts,
                    assignedShifts: status.assignedShifts,
                    roles: [...status.roles].sort((a, b) => a.localeCompare(b)),
                    roleIds: [...status.roleIds],
                    requiredShifts: requirement.requiredShifts,
                    remainingShifts: Math.max(requirement.requiredShifts - status.assignedShifts, 0),
                    source: requirement.source,
                    attendanceDays: requirement.breakdown.attendanceDays,
                    attendance: status.arrivalDate || status.departureDate
                        ? {arrivalDate: status.arrivalDate, departureDate: status.departureDate}
                        : undefined,
                    assignmentMode: requirementConfig.plan.assignmentMode,
                };
            })
        .sort((a, b) => a.name.localeCompare(b.name));

    return participantList;
}

