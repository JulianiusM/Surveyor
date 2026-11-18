/**
 * Prepares the Activity nonpersonal workload editor on the existing guarded Activity action path.
 * The editor exposes saved role and stay requirements only to current workload managers. Saves compare
 * the complete editable values and reuse the existing role/duration checks and persistence transaction.
 * Oversized plans keep bounded read-only pages. Personal overrides and raw calculation data stay private.
 */

import type {EntityManager} from 'typeorm';
import type {ActivityNonpersonalRequirementInput, ActivityNonpersonalRequirementSection, ActivityNonpersonalRequirementUpdate,
    ActivityPermissionRequirementsBaseline, PermissionActivityContext} from '../../../../types/server/ActivityTypes';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {ApiCommandPreparation} from '../../../../types/shared/ApiTypes';

import {uuidKey} from '../../../../common/lib/uuid';
import {contractValidator} from '../../api/contracts';
import {ApiProblem} from '../../api/errors';
import {comparisonToken, requireComparisonToken} from '../../api/transport';
import {getRequirementConfiguration, getRequirementPage} from '../../database/services/ActivityRequirementService';
import {getAllRoles} from '../../database/services/ActivityService';
import {permissionOperationAllowed} from '../../permissions/reading/reading';
import settings from '../../settings';
import {applyActivityNonpersonalRequirements, isActivityOversized, requireActivityRequirementWork} from '../participation/requirements';
import {withPermissionActivityAction} from './authority';

const editableFields: readonly (keyof ActivityNonpersonalRequirementInput)[] = [
    'assignmentMode', 'generalRequiredShifts', 'roundingMode', 'roleRequirements', 'stayRequirements',
];

/** Capture the complete permitted input, validating shared row formats before converting role IDs for the writer. */
function captureRequirements(input: ActivityNonpersonalRequirementInput): ActivityNonpersonalRequirementUpdate {

    // The legacy form contains deadline, eligibility and personal inputs this operation cannot write.
    if (input === null || typeof input !== 'object' || Object.keys(input).length !== editableFields.length
        || editableFields.some(field => !Object.hasOwn(input, field))) throw new ApiProblem('VALIDATION_FAILED');
    const {assignmentMode, generalRequiredShifts, roundingMode, roleRequirements, stayRequirements} = input;

    // Reuse the finite generated modes and row shapes, then reject ambiguous replacement keys.
    if (!contractValidator('ActivityAssignmentMode')(assignmentMode)
        || (generalRequiredShifts !== null && (!Number.isSafeInteger(generalRequiredShifts) || generalRequiredShifts < 0))
        || (roundingMode !== null && !contractValidator('ActivityRoundingMode')(roundingMode))
        || !Array.isArray(roleRequirements) || !Array.isArray(stayRequirements)
        || !roleRequirements.every(row => contractValidator('ActivityRequirementRole')(row))
        || !stayRequirements.every(row => contractValidator('ActivityRequirementStay')(row))) throw new ApiProblem('VALIDATION_FAILED');
    const roles = roleRequirements.map(row => ({roleId: Number(row.roleId), requiredShifts: row.requiredShifts}));
    const stays = stayRequirements.map(row => ({stayDays: row.stayDays, requiredShifts: row.requiredShifts}));
    if (new Set(roles.map(row => row.roleId)).size !== roles.length
        || new Set(stays.map(row => row.stayDays)).size !== stays.length) throw new ApiProblem('VALIDATION_FAILED');
    return {assignmentMode, generalRequiredShifts, roundingMode, roleRequirements: roles, stayRequirements: stays};
}

/** Select the finite manager projection from current storage and issue a token only for a full editable view. */
async function prepareRequirementsBaseline(manager: EntityManager, context: PermissionActivityContext,
    page = 1, section: ActivityNonpersonalRequirementSection = 'stays'): Promise<ActivityPermissionRequirementsBaseline> {
    const {plan: locked, session} = context;

    // A bounded page cannot stand in for the complete sets in a Save. Avoid hydrating override or calculation inputs.
    const storedPage = isActivityOversized(locked) ? await getRequirementPage(locked.id, section, page, manager) : undefined;
    const source = storedPage ?? await getRequirementConfiguration(locked.id, manager, true, false);
    if (!source) throw new ApiProblem('NOT_FOUND');
    const plan = 'plan' in source ? source.plan : locked;
    const roles = storedPage ? storedPage.roleRequirements.flatMap(row => row.role ? [row.role] : []) : await getAllRoles(plan.id, manager);

    // Stable semantic keys make comparisons independent of storage row identities and enumeration order.
    const roleRequirements = [...source.roleRequirements].sort((a, b) => a.roleId - b.roleId)
        .map(row => ({roleId: String(row.roleId), requiredShifts: row.requiredShifts}));
    const stayRequirements = source.stayRequirements.map(row => ({stayDays: row.stayDays, requiredShifts: row.requiredShifts}));
    const values = {assignmentMode: plan.assignmentMode, generalRequiredShifts: plan.generalRequiredShifts ?? null,
        roundingMode: plan.roundingMode ?? null, roleRequirements, stayRequirements};
    const resource = {id: uuidKey(plan.id), startDate: plan.startDate, endDate: plan.endDate};
    const availableRoles = roles.map(role => ({id: String(role.id), title: role.title}));
    if (storedPage) return {plan: resource, values, roles: availableRoles, paging: {readOnly: true, section,
        page: storedPage.page, pages: storedPage.pages, total: storedPage.total, pageSize: 100,
        maxDurationDays: settings.value.activityMaxDurationDays}};
    return {plan: resource, values, roles: availableRoles,
        editToken: comparisonToken('activity-requirements', resource.id, session, {resource, ...values})};
}

/** Read admitted workload configuration or one read-only oversized page under the current Activity snapshot. */
export function readPermissionActivityRequirements(planId: string, evidence: ApiSessionAdmissionEvidence,
    page = 1, section: ActivityNonpersonalRequirementSection = 'stays'): Promise<ActivityPermissionRequirementsBaseline> {
    if (!Number.isSafeInteger(page) || page < 1 || (section !== 'stays' && section !== 'roles')) throw new ApiProblem('VALIDATION_FAILED');
    return withPermissionActivityAction(planId, evidence,

    /** Require the workload capability before selecting saved configuration or role labels. */
    async function readRequirements(manager, context) {
        if (!permissionOperationAllowed(context.read, 'activity.requirements.manage')) throw new ApiProblem('FORBIDDEN');
        return prepareRequirementsBaseline(manager, context, page, section);
    });
}

/** Replace both complete nonpersonal collections and settings atomically under current workload authority. */
export function savePermissionActivityRequirements(planId: string, input: ActivityNonpersonalRequirementInput,
    editToken: string | undefined, evidence: ApiSessionAdmissionEvidence,
    prepare?: ApiCommandPreparation<ActivityPermissionRequirementsBaseline>): Promise<ActivityPermissionRequirementsBaseline> {
    const values = captureRequirements(input);
    return withPermissionActivityAction(planId, evidence,

    /** Compare fresh values on the held manager, then complete the response before the transaction commits. */
    async function saveRequirements(manager, context) {
        if (!permissionOperationAllowed(context.read, 'activity.requirements.manage')) throw new ApiProblem('FORBIDDEN');
        requireActivityRequirementWork(context.plan);
        const current = await prepareRequirementsBaseline(manager, context);
        requireComparisonToken(editToken, current.editToken!);

        // Reuse the actual workload writer and return a new baseline from freshly read committed-intent values.
        await applyActivityNonpersonalRequirements(manager, context.plan, values);
        const result = await prepareRequirementsBaseline(manager, context);
        prepare?.(result);
        return result;
    });
}
