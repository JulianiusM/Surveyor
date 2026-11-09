import type {
    ActivityParticipantRoleIds, ActivityParticipantSummary, ParticipantStatusAccumulator, RequirementConfiguration,
    SlotAssignmentMap,
} from '../../../types/ActivityTypes';
import type {ParticipantRow} from '../../../types/EventTypes';
import type {ActivityRole} from '../database/entities/activity/ActivityRole';
import {calculateParticipantRequirement, toParticipantKey} from '../../../common/activity/requirements';
import {uuidKey} from '../lib/util';

/** Assemble the existing complete saved participant/workload analysis before any viewer projection.
 * Registrations, committed assignments, configured roles and full requirement inputs retain their shared
 * source semantics. Callers must never supply a permission-filtered roster or return raw configuration. */
export function summarizeActivityParticipants(requirementConfig: RequirementConfiguration,
    eventParticipants: readonly ParticipantRow[], assigneeLists: SlotAssignmentMap, allRoles: readonly ActivityRole[],
    participantRoles: readonly ActivityParticipantRoleIds[], includeNameProvenance = false): ActivityParticipantSummary[] {

    // Record whether a display name was manufactured before its origin is lost.
    // A later genuine assignee name replaces both the text and that provenance.
    const participantStatusMap = new Map<string, ParticipantStatusAccumulator>();

    /** Reuse one accumulator across registration and assignment sources. A real
     * later name replaces a fallback without losing the collected status. */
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

    const participantList = Array.from(participantStatusMap.values())
        .map((status) => {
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

                // Only the new transport needs the origin of this presentation.
                // Standard projections retain their exact established shape.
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

